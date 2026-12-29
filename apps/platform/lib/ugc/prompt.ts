// UGC Lab prompt engine: UgcDraft → exact /api/generate request.
// Deterministic and pure — the raw prompt is never shown to users.
//
// The compiled structure is the reverse-engineered Higgsfield Marketing
// Studio anatomy (14-page prompt dump + fal's official Seedance guide):
//   Scene prose → Dialogue with "(a–bs)" timestamped beats → Camera: →
//   Lighting: → Style: → SFX: → Ambient: → integrity tail.
// Reference media are addressed as @Image1/@Image2… — fal's documented
// reference-to-video syntax; lib/providers/fal.ts sends image_urls in
// inputRefs order (start→references→end), so token numbering is ours to
// control: avatar first, then product shots.

import { computeCost } from "@/lib/cost";
import { modelDef } from "@/lib/models";
import { hookById } from "@/lib/ugc/hooks";
import { settingById } from "@/lib/ugc/settings";
import { formatById, toneById } from "@/lib/ugc/formats";
import type { CompiledUgc, UgcDraft } from "@/lib/ugc/types";

// One hidden engine (same one Higgsfield credits for ALL Marketing Studio
// formats). Draft previews run the fast variant at 480p.
export const UGC_MODEL = "seedance-2" as const;
export const UGC_PREVIEW_MODEL = "seedance-2-fast" as const;
export const UGC_MODEL_LABEL = "Creator Engine";

export const UGC_DURATIONS = [6, 8, 10, 12, 15] as const;
export const UGC_QUALITIES = ["480p", "720p", "1080p", "4k"] as const;
export const UGC_ASPECTS = ["9:16", "1:1", "16:9"] as const;
export const UGC_PREVIEW_SECONDS = 6;

// Ad styles — compile to different opener/style/audio blocks.
export const UGC_STYLES = [
  { id: "ugc", label: "UGC", blurb: "Authentic creator, phone-shot" },
  { id: "commercial", label: "Commercial", blurb: "Polished TV-style product ad" },
] as const;

// Registry-derived reference caps (avatar consumes one image slot).
const SPEC = modelDef(UGC_MODEL).videoParams!;
export const UGC_MAX_PRODUCT_IMAGES = 4; // more angles = fidelity; alpha cap
export const UGC_MAX_REF_IMAGES = SPEC.maxReferenceImages ?? 6;

const clean = (s: string) => s.trim().replace(/\s+/g, " ");

export function buildUgcPrompt(draft: UgcDraft, seconds: number): string {
  const hook = hookById(draft.hookId);
  const setting = settingById(hook.impliesSetting ?? draft.settingId);
  const format = formatById(draft.formatId);
  const tone = toneById(draft.toneId);
  const product = clean(draft.productName) || "the product";

  // @Image numbering follows inputRefs order: avatar (if any) then products.
  const hasAvatar = !!draft.avatar;
  const productTags = draft.products
    .slice(0, UGC_MAX_PRODUCT_IMAGES)
    .map((_, i) => `@Image${(hasAvatar ? 2 : 1) + i}`);
  const productTag = productTags[0] ?? "the product";

  const sceneAction = hook.scene
    .replaceAll("{product}", product)
    .replaceAll("{productTag}", productTag);

  const commercial = draft.style === "commercial";
  const creator = hasAvatar
    ? `the ${commercial ? "on-camera presenter" : "creator"} matching @Image1 — keep their exact face, hair and style`
    : commercial
      ? "a polished, camera-ready presenter"
      : "a relatable, natural-looking young creator";

  const lines: string[] = [];

  // ---- Scene ----
  lines.push(
    commercial
      ? `Polished commercial product ad with a premium broadcast look — ${creator}, in ${setting.prose}. ${sceneAction}. ${format.handling} — confident delivery, clean deliberate staging, the product always hero-lit.`
      : `Authentic UGC ${format.label.toLowerCase()} ad, shot on a phone with natural handheld micro-shake — ${creator}, in ${setting.prose}. ${sceneAction}. ${format.handling} — real un-retouched skin, casual imperfect framing, feels real and unpolished.`,
  );

  // ---- Dialogue (timestamped beats — quoted lines lip-sync natively) ----
  const spoken: string[] = [];
  let t = 0;
  for (const beat of draft.script) {
    const from = t;
    t += beat.seconds;
    const action = beat.action ? ` [${clean(beat.action)}]` : "";
    const line = clean(beat.line);
    spoken.push(`(${from}–${Math.min(t, seconds)}s) ${line ? `"${line}"` : "[no dialogue]"}${action}`);
  }
  lines.push(
    commercial
      ? `The presenter looks directly into the camera and speaks in a clear, friendly, professional commercial tone: ${spoken.join(" ")}`
      : `The creator looks directly into the camera and speaks in a ${tone.delivery} UGC tone: ${spoken.join(" ")}`,
  );

  // ---- Sections ----
  lines.push(
    commercial
      ? `Camera: ${hook.camera} Steady, controlled framing with slow deliberate push-ins and a clean macro product insert; medium close-up while speaking — the recording device is never visible in frame.`
      : `Camera: ${hook.camera} Medium close-up while speaking, camera held steady during dialogue with only subtle organic drift — the recording device is never visible in frame.`,
  );
  lines.push(`Lighting: ${setting.lighting}`);
  lines.push(
    commercial
      ? `Style: premium commercial cinematography, crisp digital cinema look, controlled high-key lighting, sharp focus, vibrant accurate colors, polished color grade, photorealistic, ${draft.aspect === "9:16" ? "9:16 vertical" : `${draft.aspect} aspect ratio`}, ${seconds} seconds.`
      : `Style: authentic UGC iPhone aesthetic, slight grain, natural skin texture with visible pores, photorealistic, ${draft.aspect === "9:16" ? "9:16 vertical" : `${draft.aspect} aspect ratio`}, ${seconds} seconds.`,
  );
  lines.push(`SFX: ${hook.sfx}`);
  lines.push(`Ambient: ${setting.ambient}`);

  // ---- Integrity tail (their #1 visible failure mode is warped labels) ----
  const productIntegrity =
    productTags.length > 0
      ? `The product (${productTags.join(", ")}) keeps its exact shape, label, colors and proportions from the reference — never warped, always readable, natural hand grip. `
      : "";
  const music = commercial
    ? " A subtle, upbeat royalty-free music bed sits low under the voice."
    : tone.music
      ? ""
      : " No background music — natural device-mic room tone only.";
  lines.push(
    `${productIntegrity}Only one ${commercial ? "presenter" : "creator"} visible, no duplicates, no identity drift. No subtitles, no on-screen text, no logos except the product's own, no watermarks.${music}`,
  );

  return lines.join("\n");
}

export function compileUgc(
  draft: UgcDraft,
  opts?: { passthrough?: boolean; preview?: boolean },
): CompiledUgc {
  const preview = opts?.preview === true;
  const model = preview ? UGC_PREVIEW_MODEL : UGC_MODEL;
  const spec = modelDef(model).videoParams!;
  const warnings: string[] = [];

  // ---- Duration / quality ----
  let seconds = preview ? Math.min(UGC_PREVIEW_SECONDS, draft.seconds) : draft.seconds;
  if (!spec.durations.includes(seconds)) {
    seconds = spec.durations.reduce((a, b) =>
      Math.abs(b - seconds) < Math.abs(a - seconds) ? b : a,
    );
    warnings.push(`Duration adjusted to ${seconds}s`);
  }
  const resolution = preview
    ? "480p"
    : spec.resolution!.options.includes(draft.quality)
      ? draft.quality
      : spec.resolution!.default;

  // ---- Script timing ----
  const scriptSum = draft.script.reduce((a, b) => a + b.seconds, 0);
  if (draft.script.length > 0 && scriptSum !== seconds && !preview) {
    warnings.push(`Script beats total ${scriptSum}s — the ad is ${seconds}s`);
  }

  // ---- Prompt: engine-built, unless the user edited the populated box ----
  const prompt =
    draft.promptEdited && draft.promptText.trim()
      ? draft.promptText.trim()
      : buildUgcPrompt(draft, seconds);

  // ---- Refs: avatar FIRST (=@Image1), then products (model-capped) ----
  const inputRefs: CompiledUgc["inputRefs"] = [];
  if (draft.avatar) {
    inputRefs.push(
      draft.avatar.jobId
        ? { jobId: draft.avatar.jobId, role: "reference" }
        : { path: draft.avatar.path, role: "reference" },
    );
  }
  const productBudget = Math.min(
    UGC_MAX_PRODUCT_IMAGES,
    UGC_MAX_REF_IMAGES - (draft.avatar ? 1 : 0),
  );
  if (draft.products.length > productBudget) {
    warnings.push(`Product shots trimmed to the engine's limit (${productBudget})`);
  }
  for (const r of draft.products.slice(0, productBudget)) {
    inputRefs.push(r.jobId ? { jobId: r.jobId, role: "reference" } : { path: r.path, role: "reference" });
  }

  const params: CompiledUgc["params"] = {
    seconds,
    aspect_ratio: draft.aspect,
    resolution,
    generate_audio: true,
  };

  const cost = computeCost(
    model,
    { seconds, resolution, audio: true },
    { passthrough: opts?.passthrough },
  );

  const ready =
    draft.products.length > 0 && draft.script.some((b) => b.line.trim().length > 0);
  if (draft.products.length === 0) warnings.push("Add at least one product photo");

  return { model, prompt, params, inputRefs, cost, warnings, ready };
}
