import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe, planFromPriceId, PLANS, type PlanKey } from "@/lib/billing";
import { logEvent } from "@/lib/audit";

// Resolve a subscription's plan+credits from its live price id (source of
// truth); fall back to the (possibly stale) metadata only if unmapped.
function resolveSub(sub: Stripe.Subscription): { plan: string | null; credits: number } {
  const priceId = sub.items?.data?.[0]?.price?.id;
  const byPrice = planFromPriceId(priceId);
  if (byPrice) return byPrice;
  return {
    plan: sub.metadata?.plan ?? null,
    credits: Number(sub.metadata?.monthly_credits ?? 0),
  };
}

export const runtime = "nodejs";
// Give the handler the full window: it makes 1-3 sequential Stripe API calls
// between claiming the event and granting, and must never be killed mid-flight.
export const maxDuration = 60;

// Stripe → credits. Signature-verified; exactly-once via billing_events.
// Grant rules:
//  - checkout.session.completed (mode=payment)  -> grant the top-up credits
//  - invoice.paid                               -> grant the plan's monthly
//    credits (fires on subscription create AND every renewal)
//  - customer.subscription.deleted              -> clear profiles.plan
export async function POST(request: NextRequest) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Not configured" }, { status: 500 });
  }
  const sig = request.headers.get("stripe-signature");
  if (!sig) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    const payload = await request.text();
    event = stripe.webhooks.constructEvent(payload, sig, secret);
  } catch (e) {
    console.error("stripe webhook signature failed:", (e as Error).message);
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }

  const admin = createAdminClient();

  // Exactly-once: claim the event id; a duplicate delivery stops here.
  // ONLY a unique violation means duplicate — any other error (network, 5xx)
  // must 500 so Stripe retries instead of silently dropping the event.
  const { error: dupErr } = await admin
    .from("billing_events")
    .insert({ id: event.id, type: event.type });
  if (dupErr) {
    if (dupErr.code === "23505") {
      return NextResponse.json({ received: true, duplicate: true });
    }
    console.error("billing_events claim failed:", dupErr.message);
    return NextResponse.json({ error: "Claim failed" }, { status: 500 });
  }

  // Once we've irreversibly granted credits in this delivery, we must NOT
  // release the exactly-once claim on a later error — a retry would double-grant.
  let granted = false;
  async function grant(userId: string, credits: number, description: string) {
    const { error } = await admin.rpc("grant_credits", {
      p_user: userId,
      p_amount: credits,
      p_description: description,
    });
    if (error) throw new Error(`grant failed: ${error.message}`);
    granted = true;
  }

  // Claw back credits when a payment is reversed (operator refund or customer
  // chargeback). Maps the charge → the user and → how many credits it granted
  // (top-up pack or a subscription period's monthly credits), then debits them
  // (floored at 0 — spent credits can't go negative). Exactly-once via the
  // billing_events claim on this event id.
  async function clawback(charge: Stripe.Charge, opts: { revokePlan: boolean }) {
    const customerId =
      typeof charge.customer === "string" ? charge.customer : charge.customer?.id;
    if (!customerId) {
      console.error("clawback: charge has no customer", charge.id);
      return;
    }
    const { data: prof } = await admin
      .from("profiles")
      .select("id")
      .eq("stripe_customer_id", customerId)
      .maybeSingle();
    const userId = prof?.id as string | undefined;
    if (!userId) {
      console.error("clawback: no profile for customer", customerId);
      return;
    }

    // How many credits did this charge grant?
    let credits = 0;
    const piId =
      typeof charge.payment_intent === "string"
        ? charge.payment_intent
        : charge.payment_intent?.id;
    if (piId) {
      const sessions = await stripe.checkout.sessions.list({ payment_intent: piId, limit: 1 });
      const s = sessions.data[0];
      if (s?.metadata?.kind === "topup") {
        credits = Number(s.metadata.credits ?? 0);
      } else if (s?.metadata?.plan && PLANS[s.metadata.plan as PlanKey]) {
        credits = PLANS[s.metadata.plan as PlanKey].creditsMonthly;
      }
    }
    // Subscription renewal charge (no checkout session): reverse the plan's
    // monthly credits resolved from the live subscription price.
    const chargeInvoice = (charge as unknown as { invoice?: string | { id: string } }).invoice;
    const invId = typeof chargeInvoice === "string" ? chargeInvoice : chargeInvoice?.id;
    let subId: string | undefined;
    if (invId) {
      try {
        const inv = (await stripe.invoices.retrieve(invId)) as unknown as {
          subscription?: string | { id: string };
          parent?: { subscription_details?: { subscription?: string | { id: string } } };
        };
        const subRef = inv.parent?.subscription_details?.subscription ?? inv.subscription;
        subId = typeof subRef === "string" ? subRef : subRef?.id;
        if (credits === 0 && subId) {
          const sub = await stripe.subscriptions.retrieve(subId);
          credits = resolveSub(sub).credits;
        }
      } catch (e) {
        console.error("clawback: invoice/sub lookup failed", (e as Error).message);
      }
    }

    if (credits > 0) {
      const { error } = await admin.rpc("reverse_credits", {
        p_user: userId,
        p_amount: credits,
        p_description: `stripe:${event.id} ${opts.revokePlan ? "dispute" : "refund"} claw-back`,
      });
      if (error) throw new Error(`reverse failed: ${error.message}`);
      granted = true; // irreversible ledger change — keep the exactly-once claim
    }
    // Tear down the subscription entitlement on ANY reversed subscription
    // charge — a refunded/disputed renewal must stop the annual-drip cron and
    // pull access, exactly like subscription.deleted. (Top-ups have no subId,
    // so they only claw back credits.) A dispute additionally blocks the acct.
    if (subId) {
      await admin
        .from("profiles")
        .update({
          plan: null,
          plan_interval: null,
          plan_period_start: null,
          plan_snapshot: null,
          plan_cancels_at: null,
          stripe_subscription_id: null,
          payment_past_due: opts.revokePlan ? true : false,
        })
        .eq("id", userId);
      granted = true;
    } else if (opts.revokePlan) {
      // A disputed TOP-UP has no subId. Clawing back the pack's credits is
      // right; nulling the plan is not — that cancelled a fully-paid
      // subscription and, for annual plans, permanently killed the credit drip
      // (the cron selects on plan_interval/plan_period_start). Flag the account
      // for review instead and leave the paid entitlement alone.
      await admin
        .from("profiles")
        .update({ payment_past_due: true })
        .eq("id", userId);
      granted = true;
    }
    await logEvent(admin, {
      level: "warn",
      category: "billing",
      summary: `${opts.revokePlan ? "Dispute" : "Refund"} clawback — reversed ${credits} credits`,
      userId,
      detail: { charge: charge.id, credits, subId: subId ?? null },
    });
  }

  try {
    switch (event.type) {
      // async_payment_succeeded fires when a delayed method (bank debit) finally
      // clears — the original completed event was 'unpaid' and granted nothing,
      // so this settles it. Same body: the session is now payment_status='paid'.
      case "checkout.session.async_payment_succeeded":
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const userId = session.metadata?.user_id;
        if (!userId) break;
        // Only act once the money has actually settled. Card/wallet pay lands
        // as 'paid' here; delayed-notification methods (bank debit) land as
        // 'unpaid' and must NOT grant until async_payment_succeeded.
        const settled =
          session.payment_status === "paid" ||
          session.payment_status === "no_payment_required";
        // Self-heal: bind the resolved Stripe customer to the profile (closes
        // the concurrent-checkout duplicate-customer race that can otherwise
        // leave the profile pointing at an empty customer / broken portal).
        const custId =
          typeof session.customer === "string" ? session.customer : session.customer?.id;
        if (custId) {
          await admin
            .from("profiles")
            .update({ stripe_customer_id: custId })
            .eq("id", userId);
        }
        if (settled && session.mode === "payment" && session.metadata?.kind === "topup") {
          const credits = Number(session.metadata.credits ?? 0);
          if (credits > 0) {
            await grant(userId, credits, `stripe:${event.id} credit top-up`);
          }
        }
        if (settled && session.mode === "subscription" && session.metadata?.plan) {
          await admin
            .from("profiles")
            .update({ plan: session.metadata.plan, payment_past_due: false })
            .eq("id", userId);
        }
        break;
      }

      case "invoice.paid": {
        const invoice = event.data.object as Stripe.Invoice;
        // ONLY grant monthly credits on genuine billing-period boundaries:
        //  - subscription_create = the initial purchase
        //  - subscription_cycle  = a renewal
        // Stripe ALSO fires invoice.paid for mid-cycle plan changes
        // (billing_reason 'subscription_update', carrying a proration amount).
        // Granting on those lets a user farm a full month of credits on every
        // plan switch (portal update-confirm always_invoice). Sync the plan on
        // those, but never grant.
        const reason = (invoice as unknown as { billing_reason?: string }).billing_reason;
        const isPeriodBoundary =
          reason === "subscription_create" || reason === "subscription_cycle";
        // API 2025+ nests the subscription under invoice.parent; older payloads
        // used invoice.subscription. Support both.
        const loose = invoice as unknown as {
          subscription?: string | { id: string };
          parent?: { subscription_details?: { subscription?: string | { id: string } } };
        };
        const subRef =
          loose.parent?.subscription_details?.subscription ?? loose.subscription;
        const subId = typeof subRef === "string" ? subRef : subRef?.id;
        if (!subId) break;
        const sub = await stripe.subscriptions.retrieve(subId);
        const userId = sub.metadata?.user_id;
        // Plan + credits from the LIVE price id, not stale metadata (portal
        // plan-switches update the price but never the metadata).
        const { plan, credits } = resolveSub(sub);
        if (userId && plan) {
          const item = sub.items.data[0] as unknown as {
            price?: { recurring?: { interval?: string } };
            current_period_start?: number;
          };
          const interval = item?.price?.recurring?.interval === "year" ? "year" : "month";
          const periodStart =
            item?.current_period_start ??
            (sub as unknown as { current_period_start?: number }).current_period_start;

          // A monthly -> annual switch bills a FULL new year up front, but
          // Stripe labels it 'subscription_update', not a period boundary. The
          // customer paid $278 and used to receive nothing, while
          // plan_interval still flipped to 'year' — leaving the drip anchored
          // to the old monthly period. Treat an interval CHANGE as a boundary:
          // read the stored interval first and compare.
          const { data: before } = await admin
            .from("profiles")
            .select("plan_interval")
            .eq("id", userId)
            .single();
          const intervalChanged = !!before?.plan_interval && before.plan_interval !== interval;
          const isBoundary = isPeriodBoundary || intervalChanged;

          if (isBoundary && credits > 0) {
            await grant(userId, credits, `stripe:${event.id} ${plan} ${interval}ly credits`);
          }
          // Sync subscription state on every paid invoice. A paid invoice means
          // the money settled, so clear any past-due block. plan_snapshot (the
          // plan actually PAID at this period) is only re-anchored on a real
          // period boundary — the annual drip grants from it, so a mid-year
          // upgrade must NOT retroactively raise the remaining monthly drips.
          const invCust =
            typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
          await admin
            .from("profiles")
            .update({
              plan,
              plan_interval: interval,
              stripe_subscription_id: sub.id,
              payment_past_due: false,
              ...(invCust ? { stripe_customer_id: invCust } : {}),
              ...(isBoundary
                ? {
                    plan_snapshot: plan,
                    plan_period_start: periodStart
                      ? new Date(periodStart * 1000).toISOString()
                      : new Date().toISOString(),
                  }
                : {}),
            })
            .eq("id", userId);
        }
        break;
      }

      case "customer.subscription.updated": {
        const sub = event.data.object as Stripe.Subscription;
        const userId = sub.metadata?.user_id;
        if (!userId) break;
        // Scheduled cancellation (portal "cancel at period end") — record the
        // end date; un-cancelling clears it. Period end lives on the item in
        // newer API versions.
        const loose = sub as unknown as {
          cancel_at?: number | null;
          cancel_at_period_end?: boolean;
          items?: { data?: Array<{ current_period_end?: number }> };
          current_period_end?: number;
        };
        const endTs =
          loose.cancel_at ??
          loose.items?.data?.[0]?.current_period_end ??
          loose.current_period_end;
        const cancelsAt =
          loose.cancel_at_period_end && endTs
            ? new Date(endTs * 1000).toISOString()
            : null;
        // Payment-state gating. We KEEP the plan record during 'past_due' (so
        // the subscription id + customer survive and the user can re-pay in the
        // portal) but set payment_past_due=true, which the generate gate blocks
        // on — a failed renewal stops ALL generation until payment succeeds.
        // Once retries are exhausted ('unpaid'/'incomplete_expired') the plan is
        // nulled outright. subscription.deleted clears the rest.
        const status = sub.status;
        const hasAccess =
          status === "active" || status === "trialing" || status === "past_due";
        // A failed/behind payment: block generation until it clears.
        const pastDue = status === "past_due" || status === "unpaid";
        // Sync the plan from the live price id so a portal upgrade/downgrade
        // reflects immediately (not just on the next invoice).
        const { plan: livePlan } = resolveSub(sub);
        const patch: Record<string, unknown> = {
          plan_cancels_at: cancelsAt,
          payment_past_due: pastDue,
        };
        if (!hasAccess) patch.plan = null; // lapsed payment — pull gated access
        else if (livePlan) patch.plan = livePlan; // active — reflect the live tier
        await admin.from("profiles").update(patch).eq("id", userId);
        break;
      }

      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const userId = sub.metadata?.user_id;
        if (userId) {
          await admin
            .from("profiles")
            .update({
              plan: null,
              plan_cancels_at: null,
              plan_interval: null,
              plan_period_start: null,
              stripe_subscription_id: null,
              payment_past_due: false,
            })
            .eq("id", userId);
        }
        break;
      }

      case "charge.refunded": {
        const charge = event.data.object as Stripe.Charge;
        // Only claw back on a FULL refund — partial refunds are handled
        // manually (rare; avoids double-counting across multiple partials).
        if (!charge.refunded) break;
        await clawback(charge, { revokePlan: false });
        break;
      }

      case "charge.dispute.created": {
        const dispute = event.data.object as Stripe.Dispute;
        const chargeId =
          typeof dispute.charge === "string" ? dispute.charge : dispute.charge?.id;
        if (!chargeId) break;
        const charge = await stripe.charges.retrieve(chargeId);
        await clawback(charge, { revokePlan: true });
        break;
      }
    }
  } catch (e) {
    console.error("stripe webhook handler error:", (e as Error).message);
    if (granted) {
      // Credits were already granted this delivery — keep the exactly-once
      // claim and ACK so Stripe does NOT retry (a retry would double-grant).
      // Any failed post-grant step (e.g. profiles.update) self-heals on the
      // next subscription.updated / invoice.paid.
      return NextResponse.json({ received: true, partial: true });
    }
    // Nothing irreversible happened — release the claim and 500 so Stripe
    // retries the whole delivery.
    await admin.from("billing_events").delete().eq("id", event.id);
    return NextResponse.json({ error: "Handler failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
