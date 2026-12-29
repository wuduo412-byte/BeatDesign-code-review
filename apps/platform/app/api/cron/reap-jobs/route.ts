import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { finalizeFailure, processJob, type JobRow } from "@/lib/jobs";

// SCHEDULE: vercel.json runs this DAILY because the account is on Hobby, which
// forbids sub-daily crons. That is not the intended cadence — GRACE_MIN/DEAD_MIN
// are written for a ~5-minute loop. On Vercel Pro change vercel.json to
// "*/5 * * * *"; until then a stranded job can stay charged for up to 24h
// (it is still refunded, and the provider is polled first so completed work is
// recovered rather than binned).
export const runtime = "nodejs";
export const maxDuration = 300;

// Job reaper (Vercel Cron, frequent — REQUIRES Vercel Pro for sub-daily crons).
// Async jobs (all real fal video + image batches) are charged at submit and
// only finalized when a browser polls /api/jobs/[id]. If the user closes the
// tab (or the poll dies) the job is stranded in 'processing' forever — the
// credits are spent, no output exists, and nothing refunds. This is the safety
// net: it advances stranded jobs to a terminal state server-side.
//
// - GRACE: skip jobs younger than GRACE_MIN so we never race a live client poll.
// - RETRY window: poll the provider for jobs between GRACE_MIN and DEAD_MIN.
// - DEAD: past DEAD_MIN, force-fail + refund (matches the 30-min zombie window
//   the concurrency check already uses).
const GRACE_MIN = 3;
const DEAD_MIN = 30;
const BATCH = 100; // cap work per run; the next run picks up the rest

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = createAdminClient();
  const now = Date.now();
  const graceCutoff = new Date(now - GRACE_MIN * 60_000).toISOString();
  const deadCutoff = new Date(now - DEAD_MIN * 60_000).toISOString();
  // Leave headroom before maxDuration so a big backlog can't be cut off
  // mid-write. Drain in BATCH pages until empty or the time budget is spent —
  // so even a once-daily (Hobby) run clears the whole stranded backlog.
  const DEADLINE = now + 250_000; // ~250s of the 300s budget

  let finalized = 0;
  let forcedFailed = 0;
  let scanned = 0;
  for (;;) {
    const { data: rows, error } = await admin
      .from("jobs")
      .select("*")
      .in("status", ["queued", "processing"])
      .lt("created_at", graceCutoff)
      .order("created_at", { ascending: true })
      .limit(BATCH);
    if (error) {
      console.error("reap-jobs query failed:", error.message);
      return NextResponse.json({ error: "Query failed" }, { status: 500 });
    }
    const batch = (rows ?? []) as JobRow[];
    scanned += batch.length;
    for (const j of batch) {
      try {
        // ALWAYS ask the provider first when the job actually reached it. The
        // browser poll is the only other finalizer and it dies with the tab, so
        // most rows land here already past DEAD_MIN — blind-failing them
        // refunded the user for work fal had completed AND billed us for, and
        // threw the finished video away. Poll, then only force-fail what the
        // provider still can't account for.
        if (j.provider_request_id) {
          const after = await processJob(admin, j);
          if (after.status === "succeeded" || after.status === "failed") {
            finalized++;
            continue;
          }
        }
        if (j.created_at < deadCutoff) {
          await finalizeFailure(
            admin,
            j,
            "Generation timed out — credits refunded. Try again in a moment.",
          );
          forcedFailed++;
          continue;
        }
      } catch (e) {
        console.error(`reap-jobs: job ${j.id} failed to process:`, (e as Error).message);
      }
    }
    // Stop when the page wasn't full (backlog drained) or the time budget is up.
    // Note: jobs still within the retry window stay queued/processing and will
    // re-select next page — but they're > graceCutoff filtered, and processJob
    // leaves them non-terminal, so guard against an infinite loop by breaking
    // once a page yields no terminal transitions AND all are pre-dead.
    if (batch.length < BATCH || Date.now() > DEADLINE) break;
    // If the whole page was within-window (nothing force-failed/finalized),
    // there's no progress to make this run — avoid spinning.
    if (batch.every((j) => j.created_at >= deadCutoff)) break;
  }

  // Recover charged-but-unrefunded failures: if the refund RPC failed AFTER the
  // status flip (transient DB error), the job is terminal 'failed' with credits
  // spent and no 'refund' ledger row — the main scan (queued/processing only)
  // never re-selects it. refund_credits is now spend-gated + idempotent, so
  // retrying is safe. Bound to the last 2 days.
  const recoverFrom = new Date(now - 2 * 24 * 60 * 60_000).toISOString();
  let refundRecovered = 0;
  const { data: failed } = await admin
    .from("jobs")
    .select("id, user_id, model, credits_cost")
    .eq("status", "failed")
    .gt("credits_cost", 0)
    .gte("created_at", recoverFrom)
    .limit(BATCH);
  if (failed && failed.length) {
    const ids = failed.map((j: Record<string, any>) => j.id as string);
    const { data: ledger } = await admin
      .from("credit_ledger")
      .select("job_id, reason")
      .in("job_id", ids);
    const refunded = new Set(
      (ledger ?? []).filter((l: Record<string, any>) => l.reason === "refund").map((l: Record<string, any>) => l.job_id),
    );
    const spent = new Set(
      (ledger ?? []).filter((l: Record<string, any>) => l.reason === "spend").map((l: Record<string, any>) => l.job_id),
    );
    for (const j of failed) {
      // Only jobs that were actually charged but never refunded.
      if (refunded.has(j.id) || !spent.has(j.id)) continue;
      const { error: rerr } = await admin.rpc("refund_credits", {
        p_user: j.user_id,
        p_amount: j.credits_cost,
        p_model: j.model,
        p_job: j.id,
        p_description: "refund: failed generation (reaper recovery)",
      });
      if (!rerr) refundRecovered++;
      else console.error(`reap-jobs: refund recovery failed for ${j.id}:`, rerr.message);
    }
  }

  return NextResponse.json({
    ok: true,
    scanned,
    finalized,
    forcedFailed,
    refundRecovered,
  });
}
