import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/billing";
import { PLANS, planRank, type PlanKey } from "@/lib/plans";

export const runtime = "nodejs";
// Sequential Stripe status check per annual subscriber — allow the full window
// so a growing base can't time out mid-sweep and silently drop drips.
export const maxDuration = 300;

// Annual credit drip (Vercel Cron, daily): Stripe emits ONE invoice per year
// for annual subscriptions, but the product promises the monthly grant every
// month. Month 1 lands with invoice.paid; this cron delivers months 2–12,
// exactly-once via deterministic billing_events ids
// (`annual:{subId}:{periodStartEpoch}:{monthIndex}`).
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = createAdminClient();
  const stripe = getStripe();

  const { data: annuals, error } = await admin
    .from("profiles")
    .select("id, plan, plan_snapshot, plan_period_start, stripe_subscription_id")
    .eq("plan_interval", "year")
    .not("plan_period_start", "is", null)
    .not("stripe_subscription_id", "is", null);
  if (error) {
    console.error("annual-grants query failed:", error.message);
    return NextResponse.json({ error: "Query failed" }, { status: 500 });
  }

  let grantsMade = 0;
  let usersChecked = 0;

  for (const p of annuals ?? []) {
    usersChecked++;
    // Grant the LOWER of the snapshot (plan paid at the annual purchase) and
    // the profile's current plan. Upgrade: snapshot stays low → still grant the
    // low tier (no retroactive raise). Downgrade: current is lower → grant the
    // lower tier (a mid-year downgrade must not keep dripping the old higher
    // tier — the plan_snapshot re-anchors only on real period boundaries).
    const snap = (p.plan_snapshot ?? p.plan) as PlanKey | null;
    const cur = (p.plan ?? p.plan_snapshot) as PlanKey | null;
    const plan = (
      snap && cur ? (planRank(snap) <= planRank(cur) ? snap : cur) : (snap ?? cur)
    ) as PlanKey;
    const credits = PLANS[plan]?.creditsMonthly ?? 0;
    if (credits <= 0) continue;

    const start = new Date(p.plan_period_start as string);
    const startEpoch = Math.floor(start.getTime() / 1000);
    const now = new Date();

    // Full calendar months elapsed since the period start (month 1 was the
    // invoice grant; the drip covers indexes 1..11 = months 2..12).
    let elapsed = 0;
    const cursor = new Date(start);
    for (;;) {
      cursor.setMonth(cursor.getMonth() + 1);
      if (cursor <= now) elapsed++;
      else break;
      if (elapsed >= 11) break;
    }
    if (elapsed < 1) continue;

    // One live-status check per user with due months — canceled/unpaid
    // subscriptions stop dripping (and get their drip fields cleared).
    let active = true;
    try {
      const sub = await stripe.subscriptions.retrieve(p.stripe_subscription_id as string);
      active = sub.status === "active" || sub.status === "trialing";
      if (sub.status === "canceled") {
        await admin
          .from("profiles")
          .update({ plan_interval: null, plan_period_start: null, stripe_subscription_id: null })
          .eq("id", p.id);
      }
    } catch (e) {
      console.error("annual-grants stripe check failed:", (e as Error).message);
      continue; // transient — retry tomorrow
    }
    if (!active) continue;

    for (let monthIndex = 1; monthIndex <= elapsed; monthIndex++) {
      const claimId = `annual:${p.stripe_subscription_id}:${startEpoch}:${monthIndex}`;
      const { error: claimErr } = await admin
        .from("billing_events")
        .insert({ id: claimId, type: "annual_drip" });
      if (claimErr) {
        if (claimErr.code === "23505") continue; // already granted
        console.error("annual-grants claim failed:", claimErr.message);
        continue; // transient — retry tomorrow
      }
      const { error: grantErr } = await admin.rpc("grant_credits", {
        p_user: p.id,
        p_amount: credits,
        p_description: `${plan} annual — month ${monthIndex + 1} credits`,
      });
      if (grantErr) {
        // Release the claim so tomorrow's run retries this month.
        console.error("annual-grants grant failed:", grantErr.message);
        await admin.from("billing_events").delete().eq("id", claimId);
        continue;
      }
      grantsMade++;
    }
  }

  return NextResponse.json({ ok: true, usersChecked, grantsMade });
}
