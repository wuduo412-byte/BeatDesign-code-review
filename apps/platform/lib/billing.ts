import Stripe from "stripe";
import { PLANS, type Interval, type PackKey, type PlanKey } from "@/lib/plans";

export { PLANS, TOPUPS } from "@/lib/plans";
export type { Interval, PackKey, PlanKey } from "@/lib/plans";

// Server-side Stripe client. NEVER import into client components — client code
// reads the marketing config from lib/plans.ts instead.
let _stripe: Stripe | null = null;
export function getStripe(): Stripe {
  if (!_stripe) _stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);
  return _stripe;
}

// Stripe price ids resolved by scripts/stripe-setup.ts into env.
export function priceIdFor(plan: PlanKey, interval: Interval): string | undefined {
  const key = `STRIPE_PRICE_${plan.toUpperCase()}_${interval.toUpperCase()}`;
  return process.env[key];
}
export function priceIdForPack(pack: PackKey): string | undefined {
  return process.env[`STRIPE_PRICE_TOPUP_${pack.toUpperCase()}`];
}

// Reverse map: Stripe price id → plan (+ monthly credits). This is the SOURCE
// OF TRUTH for what a subscription actually is — subscription.metadata is
// written once at checkout and goes stale if the customer switches plans in the
// Stripe portal, so webhooks must resolve the plan from the live price id here.
export function planFromPriceId(
  priceId: string | null | undefined,
): { plan: PlanKey; credits: number } | null {
  if (!priceId) return null;
  for (const plan of Object.keys(PLANS) as PlanKey[]) {
    for (const interval of ["monthly", "annual"] as Interval[]) {
      if (priceIdFor(plan, interval) === priceId) {
        return { plan, credits: PLANS[plan].creditsMonthly };
      }
    }
  }
  return null;
}
