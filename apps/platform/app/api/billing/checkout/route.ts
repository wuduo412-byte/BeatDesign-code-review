import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getStripe,
  PLANS,
  TOPUPS,
  priceIdFor,
  priceIdForPack,
  type Interval,
  type PackKey,
  type PlanKey,
} from "@/lib/billing";
import { planAllows } from "@/lib/plans";

export const runtime = "nodejs";

// Creates a Stripe Checkout session for a subscription plan or a credit top-up
// and returns its URL. Credits are granted ONLY by the webhook after payment.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let body: { plan?: PlanKey; interval?: Interval; pack?: PackKey; test?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const stripe = getStripe();
  const admin = createAdminClient();
  const origin = request.nextUrl.origin;

  // Reuse (or create) the Stripe customer for this user.
  const { data: profile } = await admin
    .from("profiles")
    .select("stripe_customer_id, email, plan, comp_plan, role")
    .eq("id", user.id)
    .single();
  let customerId = profile?.stripe_customer_id as string | null;
  if (!customerId) {
    const customer = await stripe.customers.create(
      {
        email: profile?.email ?? user.email ?? undefined,
        metadata: { user_id: user.id },
      },
      // Idempotency: two concurrent checkouts (double-click / two tabs) collapse
      // to ONE Stripe customer instead of creating duplicates and leaving the
      // profile pointing at an empty one (broken portal). Webhook also self-heals.
      { idempotencyKey: `cust_${user.id}` },
    );
    customerId = customer.id;
    await admin
      .from("profiles")
      .update({ stripe_customer_id: customerId })
      .eq("id", user.id);
  }

  try {
    // Admin-only: $1 test subscription (kept from live-E2E testing) so the
    // owner can exercise the full checkout/webhook loop for a dollar.
    if (body.test) {
      if (profile?.role !== "admin") {
        return NextResponse.json({ error: "Not allowed" }, { status: 403 });
      }
      const price = process.env.STRIPE_PRICE_TEST_MONTHLY;
      if (!price) {
        return NextResponse.json({ error: "Test price not configured" }, { status: 500 });
      }
      if (profile?.plan) {
        const portal = await stripe.billingPortal.sessions.create({
          customer: customerId,
          return_url: `${origin}/settings`,
        });
        return NextResponse.json({ url: portal.url, portal: true });
      }
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer: customerId,
        line_items: [{ price, quantity: 1 }],
        subscription_data: {
          metadata: { user_id: user.id, plan: "starter", monthly_credits: "400" },
        },
        metadata: { user_id: user.id, kind: "subscription", plan: "starter" },
        success_url: `${origin}/settings?billing=success`,
        cancel_url: `${origin}/settings?billing=cancelled`,
      });
      return NextResponse.json({ url: session.url });
    }

    if (body.plan) {
      const plan = body.plan;
      const interval: Interval = body.interval === "annual" ? "annual" : "monthly";
      if (!PLANS[plan]) return NextResponse.json({ error: "Unknown plan" }, { status: 400 });

      const price = priceIdFor(plan, interval);
      if (!price) return NextResponse.json({ error: "Plan not configured" }, { status: 500 });

      // Already subscribed: Stripe forbids a second subscription, so switch the
      // existing one. Deep-link the portal STRAIGHT to the update-confirm (pay)
      // screen for the new price rather than dumping the user on the manage page.
      if (profile?.plan) {
        const subs = await stripe.subscriptions.list({
          customer: customerId,
          status: "active",
          limit: 1,
        });
        const sub = subs.data[0];
        const item = sub?.items.data[0];
        if (sub && item && item.price.id !== price) {
          const portal = await stripe.billingPortal.sessions.create({
            customer: customerId,
            return_url: `${origin}/settings?billing=success`,
            flow_data: {
              type: "subscription_update_confirm",
              subscription_update_confirm: {
                subscription: sub.id,
                items: [{ id: item.id, price }],
              },
            },
          });
          return NextResponse.json({ url: portal.url, portal: true });
        }
        // No active sub found, or already on this exact price → generic manage.
        const portal = await stripe.billingPortal.sessions.create({
          customer: customerId,
          return_url: `${origin}/plans`,
        });
        return NextResponse.json({ url: portal.url, portal: true });
      }

      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        customer: customerId,
        line_items: [{ price, quantity: 1 }],
        allow_promotion_codes: true,
        subscription_data: {
          metadata: {
            user_id: user.id,
            plan,
            monthly_credits: String(PLANS[plan].creditsMonthly),
          },
        },
        metadata: { user_id: user.id, kind: "subscription", plan },
        success_url: `${origin}/explore?welcome=1`,
        cancel_url: `${origin}/plans?billing=cancelled`,
      });
      return NextResponse.json({ url: session.url });
    }

    if (body.pack) {
      const pack = body.pack;
      if (!TOPUPS[pack]) return NextResponse.json({ error: "Unknown pack" }, { status: 400 });
      if (
        profile?.role !== "admin" &&
        !planAllows(profile?.plan ?? profile?.comp_plan, "topups")
      ) {
        return NextResponse.json(
          { error: "Credit top-ups require the Plus plan — upgrade to unlock.", upgrade: "plus" },
          { status: 403 },
        );
      }
      const price = priceIdForPack(pack);
      if (!price) return NextResponse.json({ error: "Pack not configured" }, { status: 500 });

      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        customer: customerId,
        line_items: [{ price, quantity: 1 }],
        metadata: {
          user_id: user.id,
          kind: "topup",
          credits: String(TOPUPS[pack].credits),
        },
        success_url: `${origin}/settings?billing=success`,
        cancel_url: `${origin}/plans?billing=cancelled`,
      });
      return NextResponse.json({ url: session.url });
    }

    return NextResponse.json({ error: "Nothing to buy" }, { status: 400 });
  } catch (e) {
    console.error("checkout error:", (e as Error).message);
    return NextResponse.json({ error: "Could not start checkout" }, { status: 500 });
  }
}
