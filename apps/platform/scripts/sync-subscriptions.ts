// One-off backfill: sync profiles.plan / plan_cancels_at from Stripe's live
// subscription state. Needed for cancellations that happened before the
// customer.subscription.updated webhook handler existed.
// Usage: source .env.local; npx tsx scripts/sync-subscriptions.ts
import Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";

async function main() {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  const admin = createAdminClient();

  const { data: profiles, error } = await admin
    .from("profiles")
    .select("id, email, plan, plan_cancels_at, stripe_customer_id")
    .not("stripe_customer_id", "is", null);
  if (error) throw error;

  for (const p of profiles ?? []) {
    const subs = await stripe.subscriptions.list({
      customer: p.stripe_customer_id!,
      status: "all",
      limit: 10,
    });
    const active = subs.data.find((s) =>
      ["active", "trialing", "past_due"].includes(s.status),
    );

    let plan: string | null = null;
    let cancelsAt: string | null = null;
    if (active) {
      plan = (active.metadata?.plan as string) ?? p.plan;
      if (active.cancel_at_period_end || active.cancel_at) {
        const ts =
          active.cancel_at ?? active.items.data[0]?.current_period_end ?? null;
        cancelsAt = ts ? new Date(ts * 1000).toISOString() : null;
      }
    }

    if (plan !== p.plan || cancelsAt !== p.plan_cancels_at) {
      const { error: upErr } = await admin
        .from("profiles")
        .update({ plan, plan_cancels_at: cancelsAt })
        .eq("id", p.id);
      if (upErr) {
        console.error(`${p.email}: update failed — ${upErr.message}`);
        continue;
      }
      console.log(
        `${p.email}: plan ${p.plan ?? "none"} -> ${plan ?? "none"}, cancels_at ${p.plan_cancels_at ?? "—"} -> ${cancelsAt ?? "—"}`,
      );
    } else {
      console.log(`${p.email}: already in sync (${plan ?? "no plan"})`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
