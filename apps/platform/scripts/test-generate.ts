// Integration test against LIVE Supabase: verifies the atomic credit RPCs
// (spend/refund) + finalizeSuccess/finalizeFailure. Wipes the test account's
// jobs/ledger at start and end, so point it at a DEDICATED test account with
// no real data. Run with env sourced from .env.local:
//   npx tsx scripts/test-generate.ts <test-account-email>   (or TEST_USER_EMAIL)
import { createAdminClient } from "@/lib/supabase/admin";
import { computeCost } from "@/lib/cost";
import { getProvider } from "@/lib/providers";
import { finalizeFailure, finalizeSuccess, type JobRow } from "@/lib/jobs";

const EMAIL = process.argv[2] ?? process.env.TEST_USER_EMAIL;
if (!EMAIL) {
  console.error(
    "Usage: npx tsx scripts/test-generate.ts <test-account-email>\n" +
      "       (or set TEST_USER_EMAIL). WARNING: wipes that account's jobs,\n" +
      "       credit ledger and balance. Never use a real customer account.",
  );
  process.exit(1);
}
const admin = createAdminClient();

function assert(cond: unknown, msg: string) {
  if (!cond) {
    console.error("  ✗ " + msg);
    throw new Error(msg);
  }
  console.log("  ✓ " + msg);
}

async function balanceOf(userId: string): Promise<number> {
  const { data } = await admin
    .from("profiles")
    .select("credit_balance")
    .eq("id", userId)
    .single();
  return data!.credit_balance as number;
}

async function wipe(userId: string) {
  await admin.from("credit_ledger").delete().eq("user_id", userId);
  await admin.from("jobs").delete().eq("user_id", userId);
  await admin.from("profiles").update({ credit_balance: 0 }).eq("id", userId);
}

async function insertJob(userId: string, model: string): Promise<JobRow> {
  const cost = computeCost(model as never, { count: 1 });
  const { data } = await admin
    .from("jobs")
    .insert({
      user_id: userId, type: "image", model, provider: "mock", status: "queued",
      prompt: "TEST integration", params: { count: 1 }, credits_cost: cost,
    })
    .select()
    .single();
  return data as JobRow;
}

async function main() {
  const { data: prof } = await admin
    .from("profiles").select("id").eq("email", EMAIL).single();
  assert(prof, `found profile for ${EMAIL}`);
  const userId = prof!.id as string;

  await wipe(userId);
  assert((await balanceOf(userId)) === 0, "baseline: balance 0");

  await admin.rpc("grant_credits", { p_user: userId, p_amount: 100, p_description: "TEST grant" });
  assert((await balanceOf(userId)) === 100, "grant of 100 applied");

  const jobIds: string[] = [];

  // --- success path (image, cost 4) ---
  const okJob = await insertJob(userId, "nano-banana-2");
  jobIds.push(okJob.id);
  const { error: spendErr } = await admin.rpc("spend_credits", {
    p_user: userId, p_amount: okJob.credits_cost, p_model: okJob.model, p_job: okJob.id, p_description: "TEST spend",
  });
  assert(!spendErr, "spend_credits succeeded");
  assert((await balanceOf(userId)) === 96, "balance debited by 4 -> 96");
  const submit = await getProvider(okJob.model).submit({
    model: okJob.model, type: "image", prompt: "x", params: { count: 1 },
  });
  assert(submit.status === "succeeded" && !!submit.outputUrl, "mock image submit succeeded");
  const done = await finalizeSuccess(admin, okJob, submit.outputUrl!);
  assert(done.status === "succeeded" && !!done.output_media_url, "job finalized succeeded with output");

  // guard (review fix #2): a succeeded job must NOT be flippable to failed+refund
  await finalizeFailure(admin, okJob, "TEST illegal flip");
  const { data: okAfter } = await admin.from("jobs").select("status").eq("id", okJob.id).single();
  assert(okAfter!.status === "succeeded", "succeeded job stayed succeeded (no flip)");
  assert((await balanceOf(userId)) === 96, "succeeded job was NOT spuriously refunded");

  // --- failure path (spend then refund) ---
  const failJob = await insertJob(userId, "nano-banana-2");
  jobIds.push(failJob.id);
  await admin.rpc("spend_credits", {
    p_user: userId, p_amount: failJob.credits_cost, p_model: failJob.model, p_job: failJob.id, p_description: "TEST spend",
  });
  assert((await balanceOf(userId)) === 92, "balance debited again -> 92");
  const failed = await finalizeFailure(admin, failJob, "TEST forced failure");
  assert(failed.status === "failed", "job marked failed");
  assert((await balanceOf(userId)) === 96, "failed job refunded -> 96");

  // idempotent refund guard
  await finalizeFailure(admin, failJob, "TEST forced failure");
  assert((await balanceOf(userId)) === 96, "second finalizeFailure did not double-refund");

  // ledger sanity (by job_id, so refund row is included regardless of its description)
  const { data: ledger } = await admin
    .from("credit_ledger").select("reason").in("job_id", jobIds);
  const spends = ledger!.filter((r: Record<string, any>) => r.reason === "spend").length;
  const refunds = ledger!.filter((r: Record<string, any>) => r.reason === "refund").length;
  assert(spends === 2 && refunds === 1, `ledger: 2 spends + 1 refund (got ${spends}/${refunds})`);

  // --- cleanup ---
  await wipe(userId);
  assert((await balanceOf(userId)) === 0, "cleaned: balance back to 0");
  const { data: jobsLeft } = await admin.from("jobs").select("id").eq("user_id", userId);
  const { data: ledgerLeft } = await admin.from("credit_ledger").select("id").eq("user_id", userId);
  assert((jobsLeft ?? []).length === 0 && (ledgerLeft ?? []).length === 0, "no jobs/ledger left");

  console.log("\n✅ Credit RPCs + finalize verified against live DB; account reset to 0.");
}

main().catch((e) => {
  console.error("FAILED:", e.message);
  process.exit(1);
});
