// One-time LIVE Stripe setup. Idempotent: reuses whatever already exists.
//  - finds the Starter/Plus/Pro products (already created by the owner)
//  - ensures each has a monthly + annual recurring USD price (creates missing
//    ones with the placeholder amounts from lib/billing.ts)
//  - ensures one-time top-up products/prices
//  - ensures a webhook endpoint for the production app + a portal configuration
//  - APPENDS the resolved ids/secrets to .env.local (never printed in full)
// Run: set -a; source .env.local; set +a; npx tsx scripts/stripe-setup.ts
import fs from "node:fs";
import { getStripe, PLANS, TOPUPS, priceIdFor, type PlanKey, type PackKey } from "@/lib/billing";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL;
if (!APP_URL || APP_URL.includes("localhost")) {
  console.error("Set NEXT_PUBLIC_APP_URL to your production URL before running this script.");
  process.exit(1);
}
const stripe = getStripe();
const envLines: string[] = [];
const mask = (s: string) => s.slice(0, 8) + "…" + s.slice(-4);

async function findProduct(name: string) {
  const list = await stripe.products.list({ active: true, limit: 100 });
  return list.data.find((p) => p.name.toLowerCase() === name.toLowerCase());
}

async function ensurePlanPrices(key: PlanKey) {
  const cfg = PLANS[key];
  let product = await findProduct(cfg.name);
  if (!product) {
    product = await stripe.products.create({
      name: cfg.name,
      description: `${cfg.creditsMonthly} credits per month`,
    });
    console.log(`created product ${cfg.name}`);
  }
  const prices = await stripe.prices.list({ product: product.id, active: true, limit: 100 });
  // Match on interval AND amount — repricing must mint a new price object,
  // never silently reuse an old amount.
  const byInterval = (interval: "month" | "year", cents: number) =>
    prices.data.find(
      (p) => p.recurring?.interval === interval && p.currency === "usd" && p.unit_amount === cents,
    );

  // Keep the $1 live-test price (admin "Test subscribe" button) addressable.
  if (key === "starter") {
    const test = prices.data.find(
      (p) => p.recurring?.interval === "month" && p.unit_amount === 100,
    );
    if (test) envLines.push(`STRIPE_PRICE_TEST_MONTHLY=${test.id}`);
  }

  let monthly = byInterval("month", cfg.monthly.amount * 100);
  if (!monthly) {
    monthly = await stripe.prices.create({
      product: product.id,
      currency: "usd",
      unit_amount: cfg.monthly.amount * 100,
      recurring: { interval: "month" },
      nickname: `${cfg.name} monthly`,
    });
    console.log(`created ${key} monthly price`);
  }
  let annual = byInterval("year", cfg.annual.amount * 100);
  if (!annual) {
    annual = await stripe.prices.create({
      product: product.id,
      currency: "usd",
      unit_amount: cfg.annual.amount * 100,
      recurring: { interval: "year" },
      nickname: `${cfg.name} annual`,
    });
    console.log(`created ${key} annual price`);
  }
  envLines.push(`STRIPE_PRICE_${key.toUpperCase()}_MONTHLY=${monthly.id}`);
  envLines.push(`STRIPE_PRICE_${key.toUpperCase()}_ANNUAL=${annual.id}`);
  console.log(`${cfg.name}: product ${product.id} monthly ${monthly.id} annual ${annual.id}`);
}

async function ensureTopup(key: PackKey) {
  const cfg = TOPUPS[key];
  const name = `Credit top-up · ${cfg.name}`;
  let product = await findProduct(name);
  if (!product) {
    product = await stripe.products.create({ name, description: `${cfg.credits} credits, one-time` });
    console.log(`created product ${name}`);
  }
  const prices = await stripe.prices.list({ product: product.id, active: true, limit: 10 });
  let price = prices.data.find(
    (p) => !p.recurring && p.currency === "usd" && p.unit_amount === cfg.amount * 100,
  );
  if (!price) {
    price = await stripe.prices.create({
      product: product.id,
      currency: "usd",
      unit_amount: cfg.amount * 100,
      nickname: name,
    });
    console.log(`created top-up price ${key}`);
  }
  envLines.push(`STRIPE_PRICE_TOPUP_${key.toUpperCase()}=${price.id}`);
  console.log(`${name}: ${price.id}`);
}

async function ensureWebhook() {
  const url = `${APP_URL}/api/webhooks/stripe`;
  const hooks = await stripe.webhookEndpoints.list({ limit: 100 });
  const existing = hooks.data.find((w) => w.url === url);
  if (existing) {
    console.log(`webhook already exists (${existing.id}) — signing secret not retrievable; delete it in the dashboard and re-run if you need a fresh secret.`);
    return;
  }
  const hook = await stripe.webhookEndpoints.create({
    url,
    enabled_events: [
      "checkout.session.completed",
      "checkout.session.async_payment_succeeded", // delayed methods (bank debit)
      "invoice.paid",
      "customer.subscription.updated",
      "customer.subscription.deleted",
      // Credit claw-back on a reversed payment (operator refund / chargeback).
      "charge.refunded",
      "charge.dispute.created",
    ],
    description: "APPNAME credit grants",
  });
  envLines.push(`STRIPE_WEBHOOK_SECRET=${hook.secret}`);
  console.log(`created webhook ${hook.id} secret ${mask(hook.secret!)}`);
}

// Build the subscription_update product list from the resolved plan prices so
// the portal (and the deep-linked update-confirm/pay flow) can switch plans.
async function planUpdateProducts() {
  const out: { product: string; prices: string[] }[] = [];
  for (const plan of ["starter", "plus", "pro"] as PlanKey[]) {
    const prices = [priceIdFor(plan, "monthly"), priceIdFor(plan, "annual")].filter(
      Boolean,
    ) as string[];
    if (!prices.length) continue;
    const price = await stripe.prices.retrieve(prices[0]);
    out.push({ product: price.product as string, prices });
  }
  return out;
}

async function ensurePortalConfig() {
  const products = await planUpdateProducts();
  const features = {
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    customer_update: { enabled: true, allowed_updates: ["email" as const] },
    subscription_cancel: { enabled: true, mode: "at_period_end" as const },
    // Lets the portal + subscription_update_confirm flow change plans and pay.
    subscription_update: {
      enabled: true,
      default_allowed_updates: ["price" as const],
      proration_behavior: "always_invoice" as const,
      products,
    },
  };
  const configs = await stripe.billingPortal.configurations.list({ limit: 5 });
  if (configs.data.length > 0) {
    const id = configs.data[0].id;
    await stripe.billingPortal.configurations.update(id, { features });
    console.log(`updated portal configuration ${id} (subscription_update enabled)`);
    return;
  }
  const c = await stripe.billingPortal.configurations.create({
    business_profile: { headline: "Manage your subscription" },
    features,
  });
  console.log(`created portal configuration ${c.id}`);
}

async function main() {
  for (const k of ["starter", "plus", "pro"] as PlanKey[]) await ensurePlanPrices(k);
  for (const k of ["small", "medium", "large"] as PackKey[]) await ensureTopup(k);
  await ensureWebhook();
  await ensurePortalConfig();

  if (envLines.length) {
    fs.appendFileSync(".env.local", `\n# --- Stripe ids (stripe-setup.ts) ---\n${envLines.join("\n")}\n`);
    console.log(`\nappended ${envLines.length} env lines to .env.local:`);
    for (const l of envLines) console.log("  " + l.split("=")[0]);
  }
  console.log("\n✅ Stripe setup complete.");
}

main().catch((e) => {
  console.error("SETUP FAILED:", e.message);
  process.exit(1);
});
