import { customerGenerationError } from "@/lib/errors";
import { NextResponse, type NextRequest } from "next/server";

export const maxDuration = 120; // storeOutput copies provider bytes; don't hang a poll
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { processJob, type JobRow } from "@/lib/jobs";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
  const { id } = await params;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "请先登录后再查看任务" }, { status: 401 });

  const admin = createAdminClient();
  const { data } = await admin.from("jobs").select("*").eq("id", id).single();
  const job = data as JobRow | null;
  if (!job || job.user_id !== user.id || job.hidden_at) {
    return NextResponse.json({ error: "任务不存在，或你没有访问权限" }, { status: 404 });
  }

  // Advance async jobs (fal / mock video) toward a terminal state on read.
  // A storeOutput/finalize throw must not crash the poll into a 500 — report
  // the job as still processing and let the next tick retry.
  let updated = job;
  let statusUnavailable = false;
  if (job.status === "processing") {
    try {
      updated = await processJob(admin, job);
    } catch (e) {
      statusUnavailable = true;
      console.error("processJob failed (will retry on next poll)", id, e);
    }
  }

  const outputs =
    (updated.params as { outputs?: string[] } | null)?.outputs ??
    (updated.output_media_url ? [updated.output_media_url] : []);

  return NextResponse.json({
    id: updated.id,
    status: updated.status,
    ...(statusUnavailable ? { statusUnavailable } : {}),
    type: updated.type,
    model: updated.model,
    sample: updated.provider === "mock",
    outputUrl: updated.output_media_url,
    outputs,
    // Allow-list mapping: raw provider text (pydantic JSON, account state,
    // storage internals) stays in the DB for debugging, never leaves it.
    error: updated.error ? customerGenerationError(updated.error) : updated.error,
    creditsCost: updated.credits_cost,
  });
  } catch (e: any) {
    try {
      const fs = await import("node:fs");
      fs.appendFileSync(
        ".localdata/errors.log",
        `[jobs GET] ${new Date().toISOString()} ${String(e?.stack ?? e)}\n`,
      );
    } catch {}
    return NextResponse.json({ error: "暂时无法读取任务，请稍后重试" }, { status: 500 });
  }
}

// Hide customer history while retaining the task and its accounting records.
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "请先登录后再查看任务" }, { status: 401 });

  const admin = createAdminClient();
  const { data: job } = await admin
    .from("jobs")
    .select("id, user_id, hidden_at")
    .eq("id", id)
    .single();
  if (!job || job.user_id !== user.id) {
    return NextResponse.json({ error: "任务不存在，或你没有访问权限" }, { status: 404 });
  }

  if (job.hidden_at) return NextResponse.json({ ok: true });
  const { error } = await admin.from("jobs").update({ hidden_at: new Date().toISOString() }).eq("id", id);
  if (error) {
    return NextResponse.json({ error: "Could not delete" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
