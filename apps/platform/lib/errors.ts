// Central error copy. Raw provider errors stay in the DB (jobs.error) for
// debugging; the client only ever sees allow-listed copy. Server egress
// (jobs poll route + generate route) runs mapProviderError so raw upstream
// text — pydantic validation JSON, fal account state, storage internals —
// can never reach a customer in any format.

const MODEL_UNAVAILABLE = "该模型暂时不可用，请稍后再试或联系客服";
const GENERIC_FAILED = "生成失败，已扣积分会退回。请重试或换一个模型。";
const CONTENT_FILTER = "内容未通过审核，请调整提示词或参考素材。已扣积分会退回。";
// Seedance (ByteDance) runs a face/likeness check on every uploaded image and
// refuses anything its detector reads as a real person — including photoreal
// AI portraits. It is NOT retryable with the same image (fal: 422, retryable
// false), so "try again" would be wrong advice: name the cause and the way out.
const LIKENESS_BLOCKED = "此模型暂不支持含真人的参考素材，请更换模型或素材。";
const CAPACITY = "生成服务暂时繁忙，请稍后重试。已扣积分会退回。";
const TIMEOUT = "上游生成超时，请稍后重试。已扣积分会退回。";
const BAD_INPUT = "模型不支持当前参数或素材组合，请调整后重试。";

// Every customer-safe string this module can emit. Membership is the primary
// idempotence test: substring markers drift the moment copy is reworded (a
// message saying "credits WERE refunded" silently missed a "credits refunded"
// marker and degraded to the generic line on the client's second pass), so the
// exact set is the source of truth.
const OUR_COPY: readonly string[] = [
  MODEL_UNAVAILABLE,
  GENERIC_FAILED,
  CONTENT_FILTER,
  LIKENESS_BLOCKED,
  CAPACITY,
  TIMEOUT,
  BAD_INPUT,
];

// Allow-list mapper: classify raw provider/internal errors into fixed,
// customer-safe copy. Unrecognized text becomes GENERIC_FAILED — raw strings
// NEVER pass through. Idempotent: our own copy maps to itself, so re-running
// on already-clean messages (client-side, or errors persisted in
// localStorage/DB by older code) is safe.
export function mapProviderError(raw?: string | null): string {
  if (!raw) return GENERIC_FAILED;
  // Exact match on our own copy — reword-proof.
  if (OUR_COPY.includes(raw) || raw === "该线路不支持所选首帧或尾帧，请改选模型或移除素材。") return raw;
  const r = raw.toLowerCase();
  if (/no enabled key for the selected provider|configured local provider is unavailable|local providers require a local http endpoint/.test(r)) return MODEL_UNAVAILABLE;
  // Legacy safety net for copy persisted by older builds.

  // Likeness rejection is a SUBSET of content_policy_violation — check it
  // first so it gets the specific "your image was refused" copy rather than
  // the generic content-filter line.
  if (
    r.includes("likeness") ||
    r.includes("real people") ||
    r.includes("real person") ||
    r.includes("partner_validation")
  ) {
    return LIKENESS_BLOCKED;
  }
  if (
    r.includes("content checker") ||
    r.includes("flagged") ||
    r.includes("nsfw") ||
    r.includes("moderation") ||
    r.includes("content_policy") ||
    r.includes("safety") ||
    r.includes("private information")
  ) {
    return CONTENT_FILTER;
  }
  if (isProviderBalanceError(raw)) return CAPACITY;
  // Provider rate-limit / overload (fal 429 under our shared account at scale).
  if (
    r.includes("429") ||
    r.includes("rate limit") ||
    r.includes("too many requests") ||
    r.includes("overloaded") ||
    r.includes("try again later")
  ) {
    return CAPACITY;
  }
  if (r.includes("timeout") || r.includes("timed out")) return TIMEOUT;
  // Endpoint validation rejections (fal pydantic 422s and similar shapes).
  if (
    r.includes("field required") ||
    r.includes('"loc"') ||
    r.startsWith("[{") ||
    r.includes("unprocessable") ||
    r.includes("validation error") ||
    r.includes("input should be")
  ) {
    return BAD_INPUT;
  }
  return GENERIC_FAILED;
}

// Client-side alias: studios run poll results (and errors persisted before
// server-side mapping existed) through the same allow-list.
export function friendlyJobError(raw?: string | null): string {
  return mapProviderError(raw);
}

// Our fal account ran dry / got locked. An ops problem, never a user problem.
export function isProviderBalanceError(raw?: string | null): boolean {
  if (!raw) return false;
  const r = raw.toLowerCase();
  return (
    r.includes("exhausted balance") ||
    r.includes("user is locked") ||
    r.includes("insufficient balance") ||
    r.includes("top up your balance")
  );
}

// Legacy scrub-list (deny-list). Kept only for surfaces that intentionally
// show semi-raw text to ADMINS; customer egress must use mapProviderError.
export function sanitizeProviderError(raw: string): string {
  if (isProviderBalanceError(raw)) {
    return "Generation is briefly unavailable — try again in a few minutes.";
  }
  return raw
    .replace(/fal\.ai\S*/gi, "the provider")
    .replace(/\bfal\b/gi, "the provider")
    // Provider/model endpoint slugs fal echoes in 422 validation errors —
    // scrub the namespaces so internal routing never reaches a customer.
    .replace(
      /\b(bytedance|openai|ideogram|xai|fal-ai)\/[\w./-]+/gi,
      "the model",
    );
}

export function customerGenerationError(raw: string, status?: number) {
  if (status === 400 && /^(该线路最多支持 \d+ 张参考图，请移除多余图片。|当前线路不支持参考图，请切换模型或移除图片。|图片模型仅支持普通参考图|该图片线路仅支持单张 1K，请检查比例与参数。)$/.test(raw)) return raw;
  if (OUR_COPY.includes(raw) || raw === "预计积分已变化，请重新确认后再生成。" || raw === "暂时无法可靠预估积分，请稍后重试。") return raw;
  if (status === 401 && /^not signed in$/i.test(raw)) return "请先登录后再生成";
  if (status === 403 && /paid feature|requires? the plus plan/i.test(raw)) return "当前套餐不支持此模型或参数。可激活 Plus 套餐，或换用可用模型。";
  if (status === 402 || /insufficient credits/i.test(raw)) return "积分余额不足，请充值后再试";
  if (/does not belong|not yours|forbidden|not found|invalid storage path|invalid upload path|unauthori[sz]ed asset/i.test(raw)) return "素材或任务不存在，或你没有访问权限";
  if (/unknown model|model.+disabled|no enabled key|key.+deleted|invalid api key|configuration|provider.+\b(?:401|403)\b/i.test(raw)) return MODEL_UNAVAILABLE;
  if (/unsupported|doesn.t accept|accepts at most|invalid (?:batch|aspect|duration|resolution|quality|output|upscale)|invalid json/i.test(raw)) return BAD_INPUT;
  if (/enter a prompt|prompt is required/i.test(raw)) return "请输入提示词";
  if (/upload consent|consent agreement/i.test(raw)) return "请先确认素材上传协议";
  if (status === 429) return "当前生成任务较多，请稍后再试";
  return mapProviderError(raw);
}
