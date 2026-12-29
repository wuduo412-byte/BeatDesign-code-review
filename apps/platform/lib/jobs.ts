// Server-only by convention: imported only by route handlers (uses the admin client).
import {verifyMedia} from "./local/media-check";
import {readFile} from "node:fs/promises";
import { isProviderBalanceError } from "@/lib/errors";
import type { DbClient } from "@/lib/db-client";
import {testedCapability} from "@/lib/channel-capabilities";
import {readLocalJobRoute} from "@/lib/providers/local-http";
import { providerForJob } from "@/lib/providers";
import { logEvent } from "@/lib/audit";
import type { ModelKey, ModelType } from "@/lib/models";

// Only a non-terminal job may transition; blocks any terminal->terminal overwrite.
const NON_TERMINAL: JobStatus[] = ["queued", "processing"];

export type JobStatus = "queued" | "processing" | "succeeded" | "failed";

export interface JobRow {
  id: string;
  user_id: string;
  type: ModelType;
  model: ModelKey;
  provider: string;
  status: JobStatus;
  prompt: string | null;
  params: Record<string, unknown>;
  input_media_url: string | null;
  output_media_url: string | null;
  credits_cost: number;
  provider_request_id: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
  hidden_at?: string | null;
}

const BUCKET = "generations";
const SIGNED_URL_TTL = 60 * 60 * 24 * 7; // 7 days

function extFor(contentType: string): string {
  if (contentType.includes("png")) return "png";
  if (contentType.includes("jpeg") || contentType.includes("jpg")) return "jpg";
  if (contentType.includes("webp")) return "webp";
  if (contentType.includes("mp4")) return "mp4";
  if (contentType.includes("svg")) return "svg";
  return "bin";
}

// Turn a provider output URL into something we can persist + display.
//  - mock / local ("/...") -> stored as-is (no round-trip).
//  - data: URL (base64, if a provider returns one) -> decoded + uploaded.
//  - real remote URL (fal) -> downloaded and re-uploaded to the private bucket.
// The last two return a signed URL (Phase 7 real path).
async function storeOutput(
  admin: DbClient,
  job: JobRow,
  outputUrl: string,
  index = 0,
): Promise<string> {
  let contentType: string;
  let bytes: Uint8Array;

  if (outputUrl.startsWith("/")) {
    if(!job.params.outputRule)return outputUrl;
    if(!/^\/mock\/[a-zA-Z0-9_-]+\.(png|jpg|webp|mp4)$/.test(outputUrl))throw Error("模拟原件地址异常");
    bytes=await readFile("public"+outputUrl);
    contentType=outputUrl.endsWith(".mp4")?"video/mp4":"image/"+outputUrl.split(".").pop()?.replace("jpg","jpeg");
  } else if (outputUrl.startsWith("data:")) {
    const m = outputUrl.match(/^data:([^;]+);base64,([\s\S]*)$/);
    if (!m) throw Error("原件数据无效");
    contentType = m[1];
    bytes = new Uint8Array(Buffer.from(m[2], "base64"));
  } else if (/^https?:\/\//i.test(outputUrl)) {
    if(job.params.outputRule)throw Error("原件地址未经渠道校验");
    const res = await fetch(outputUrl);
    if (!res.ok) throw new Error(`Failed to fetch provider output (${res.status})`);
    contentType = res.headers.get("content-type") ?? "application/octet-stream";
    bytes = new Uint8Array(await res.arrayBuffer());
  } else {
    return outputUrl;
  }

  if(job.params.outputRule)job.params.actualMedia=await verifyMedia(bytes,contentType,job.type,job.params);
  const suffix = index > 0 ? `-${index}` : "";
  const path = `${job.user_id}/${job.id}${suffix}.${extFor(contentType)}`;
  const up = await admin.storage
    .from(BUCKET)
    .upload(path, bytes, { contentType, upsert: true });
  if (up.error) throw new Error(`Storage upload failed: ${up.error.message}`);

  const signed = await admin.storage
    .from(BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL);
  if (signed.error || !signed.data) {
    throw new Error(`Signed URL failed: ${signed.error?.message}`);
  }
  return signed.data.signedUrl;
}

export async function finalizeSuccess(
  admin: DbClient,
  job: JobRow,
  providerOutputUrls: string | string[],
): Promise<JobRow> {
  const urls = Array.isArray(providerOutputUrls)
    ? providerOutputUrls
    : [providerOutputUrls];
  // Store every output (batch); the first becomes output_media_url, the full
  // signed list is kept in params.outputs for the result panel.
  const stored: string[] = [];
  for (let i = 0; i < urls.length; i++) {
    try {stored.push(await storeOutput(admin, job, urls[i], i));}
    catch(e){if(!job.params.outputRule)throw e;
      const message=e instanceof Error&&/^(原件规格不符|无法完整解码)/.test(e.message)?e.message:"上游已返回，原件校验或保存失败";
      return finalizeFailure(admin,job,message);
    }
  }
  const newParams = { ...(job.params ?? {}), outputs: stored };
  // Guard: only a non-terminal job may become succeeded (never clobber a terminal one).
  const { data } = await admin
    .from("jobs")
    .update({
      status: "succeeded",
      output_media_url: stored[0],
      params: newParams,
      error: null,
    })
    .eq("id", job.id)
    .in("status", NON_TERMINAL)
    .select();

  if (data && data.length > 0) return data[0] as JobRow;

  // Already terminal 鈥?return the current row rather than overwriting it.
  const { data: current } = await admin.from("jobs").select("*").eq("id", job.id).single();
  return (current as JobRow) ?? { ...job, status: "succeeded", output_media_url: stored[0] };
}

// Mark failed and refund 鈥?exactly once (never charge a failed job).
export async function finalizeFailure(
  admin: DbClient,
  job: JobRow,
  error: string,
): Promise<JobRow> {
  // Only a non-terminal job may fail 鈥?blocks double-refund AND flipping a
  // succeeded job to failed. Refund runs exactly once (only if a row transitioned).
  const { data: updated } = await admin
    .from("jobs")
    .update({ status: "failed", error })
    .eq("id", job.id)
    .in("status", NON_TERMINAL)
    .select();

  // Ops circuit breaker: our provider account ran dry 鈥?pause generation for
  // everyone (admins bypass) so customers never see provider billing errors.
  if (isProviderBalanceError(error)) {
    console.error("PROVIDER BALANCE EXHAUSTED 鈥?pausing generation:", error);
    await admin
      .from("app_flags")
      .upsert({ key: "provider_paused", value: error.slice(0, 200), updated_at: new Date().toISOString() });
    await logEvent(admin, {
      level: "error",
      category: "system",
      summary: "Provider balance exhausted 鈥?generation paused for all users",
      detail: error,
    });
  }

  // Persist the RAW failure for admin audit only if a row actually transitioned
  // (avoids logging duplicate finalizes). Customers still get friendly copy.
  if (updated && updated.length > 0) {
    await logEvent(admin, {
      level: "error",
      category: "generation",
      summary: `${job.type}/${job.model} failed`,
      userId: job.user_id,
      jobId: job.id,
      detail: error,
    });
  }

  if (updated && updated.length > 0 && job.credits_cost > 0) {
    const { error: refundErr } = await admin.rpc("refund_credits", {
      p_user: job.user_id,
      p_amount: job.credits_cost,
      p_model: job.model,
      p_job: job.id,
      p_description: "refund: failed generation",
    });
    // A failed refund = user charged for nothing. The status is already
    // terminal (idempotency), so we can't just retry blindly; surface it
    // loudly for reconciliation. refund_credits is idempotent per job.
    if (refundErr) {
      console.error(
        `REFUND FAILED for job ${job.id} (user ${job.user_id}, ${job.credits_cost}cr): ${refundErr.message}`,
      );
      await logEvent(admin, {
        level: "error",
        category: "billing",
        summary: `Refund FAILED 鈥?user charged ${job.credits_cost}cr for a failed job (needs reconciliation)`,
        userId: job.user_id,
        jobId: job.id,
        detail: refundErr.message,
      });
    }
  }
  return { ...job, status: "failed", error };
}

// Poll a processing job's provider and finalize if terminal. Idempotent.
export async function processJob(
  admin: DbClient,
  job: JobRow,
): Promise<JobRow> {
  if (job.status !== "processing" || !job.provider_request_id) return job;

  // Poll with the provider the job was SUBMITTED with (not the current env),
  // re-selecting the same fal endpoint from whether it had an input image.
  const provider = providerForJob(job);
  const res = await provider.status(job.provider_request_id);

  if (res.status === "succeeded" && res.outputUrl) {
    const finished=await finalizeSuccess(admin, job, res.outputUrls ?? res.outputUrl);
    const route=readLocalJobRoute(job.provider_request_id);
    if(route?.videoModel && finished.status==="succeeded"){
      const tested=testedCapability("video",job.params);
      // A late response must not certify a replacement connection.
      await import("@/lib/local/pg").then(async ({getDb})=>(await getDb()).query(
        "update app_settings set value=((value::jsonb-'lastIssue')||$2::jsonb)::text,updated_at=now() "+
        "where key=$1 and value::jsonb->>'keyId'=$3 and value::jsonb->>'upstream'=$4 and value::jsonb->>'baseUrl'=$5 "+
        "and value::jsonb->>'protocol'='xai-video' and coalesce(value::jsonb->>'credentialVersion','initial')=$6",
        ["image_access:"+job.model,JSON.stringify({real:true,tested}),route.keyId,route.videoModel,route.baseUrl,route.credentialVersion]
      )).catch(()=>console.error("视频验证状态更新失败",job.id));
    }
    return finished;
  }
  if (res.status === "failed") {
    return finalizeFailure(admin, job, res.error ?? "Generation failed");
  }
  return job; // still processing
}
