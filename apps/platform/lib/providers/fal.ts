import { fal } from "@fal-ai/client";
import type { ModelDef } from "@/lib/models";
import type {
  GenInput,
  GenStatusResult,
  GenSubmitResult,
  Provider,
} from "./types";

let configured = false;
function ensureConfig() {
  if (!configured) {
    fal.config({ credentials: process.env.FAL_KEY });
    configured = true;
  }
}

// fal's ApiError carries the useful message in body.detail (e.g. the content
// checker rejection); e.message alone is just "Unprocessable Entity".
// NEVER stringify the detail array: pydantic's `input` echo carries the user's
// full prompt and signed storage URLs — extract only the msg + type fields.
//
// `type` is fal's machine-readable error id (content_policy_violation,
// image_too_large…) and is what their docs say to branch on — msg wording is
// explicitly not a stable contract. Keep it alongside the message so
// mapProviderError classifies on the id, not on provider prose.
function falDetailMessage(detail: unknown): string | null {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const msgs = detail
      .map((d) => {
        if (!d || typeof d !== "object") return null;
        const o = d as { msg?: unknown; type?: unknown; ctx?: { extra_info?: { reason?: unknown } } };
        if (!("msg" in o)) return null;
        const reason = o.ctx?.extra_info?.reason;
        const tag = [o.type, reason].filter(Boolean).join("/");
        return tag ? `${tag}: ${String(o.msg)}` : String(o.msg);
      })
      .filter(Boolean);
    if (msgs.length) return msgs.join("; ");
  }
  return null;
}

function falErrorMessage(e: unknown): string {
  const err = e as { message?: string; body?: { detail?: unknown } };
  return falDetailMessage(err?.body?.detail) ?? err?.message ?? "Provider error";
}

// fal output shapes vary by model; collect every result URL we recognise.
function extractUrls(data: unknown): string[] {
  const d = data as {
    video?: { url?: string } | Array<{ url?: string }>;
    image?: { url?: string };
    images?: Array<{ url?: string }>;
  } | null;
  if (!d) return [];
  const urls: string[] = [];
  if (!Array.isArray(d.video) && d.video?.url) urls.push(d.video.url);
  if (Array.isArray(d.video)) for (const v of d.video) if (v?.url) urls.push(v.url);
  if (Array.isArray(d.images)) for (const i of d.images) if (i?.url) urls.push(i.url);
  if (d.image?.url) urls.push(d.image.url);
  return urls;
}

// Async provider using fal's queue API. Bound to ONE endpoint slug (text-to vs
// image-input is chosen by getProvider/providerForJob so submit + status agree).
export class FalProvider implements Provider {
  constructor(
    private slug: string,
    private def: ModelDef,
  ) {}

  // Map GenInput -> the fal endpoint payload. Field names + types verified
  // against fal's official model API pages (see memory/fal-docs.md).
  private buildInput(input: GenInput): Record<string, unknown> {
    const p = input.params;
    const refs = input.inputImages ?? [];

    // Topaz upscalers: promptless — one media URL + factor (+ output tier
    // handled by pricing only; fal derives output size from factor).
    if (this.def.upscaler) {
      const media = refs[0];
      const field = this.def.falImageInputField ?? "image_url";
      const payload: Record<string, unknown> = { [field]: media?.url };
      const factor = Number(p.upscale_factor ?? 2);
      payload.upscale_factor = Math.min(8, Math.max(1, factor));
      return payload;
    }

    // Kling v3 motion-control: fixed shape — the reference image + the motion
    // clip + orientation; output length follows the clip (no duration param).
    if (this.def.falMotionControl) {
      const image = refs.find((r) => r.role === "start" && r.kind === "image");
      const video = refs.find((r) => r.kind === "video");
      const element = refs.find((r) => r.role === "element");
      const payload: Record<string, unknown> = {
        image_url: image?.url,
        video_url: video?.url,
        character_orientation: p.character_orientation ?? "video",
        keep_original_sound: p.generate_audio !== false,
      };
      if (input.prompt) payload.prompt = input.prompt;
      if (element) payload.elements = [{ frontal_image_url: element.url }];
      return payload;
    }

    const payload: Record<string, unknown> = { prompt: input.prompt };
    const useReferenceEndpoint =
      refs.some((r) => r.role === "reference") ||
      refs.some((r) => r.kind !== "image");
    const elements = refs.filter((r) => r.role === "element");
    const media = refs.filter((r) => r.role !== "element");

    // Kling v3 named elements: image sets addressed as @Element1..N in the
    // prompt (client rewrites tags in order; fal-verified 2026-07-08).
    if (elements.length) {
      payload.elements = elements.map((r) => ({ frontal_image_url: r.url }));
    }

    if (media.length > 0) {
      if (this.def.type === "video" && useReferenceEndpoint) {
        // Reference-to-video: kind-split lists (images: start first, end
        // last; plus video_urls / audio_urls). Grok names the image list
        // reference_image_urls — the registry carries the field name.
        const images = media.filter((r) => r.kind === "image");
        const ordered = [
          ...images.filter((r) => r.role === "start"),
          ...images.filter((r) => r.role === "reference"),
          ...images.filter((r) => r.role === "end"),
        ];
        const listField = this.def.falReferenceImagesField ?? "image_urls";
        if (ordered.length) payload[listField] = ordered.map((r) => r.url);
        const videos = media.filter((r) => r.kind === "video");
        if (videos.length) payload.video_urls = videos.map((r) => r.url);
        const audios = media.filter((r) => r.kind === "audio");
        if (audios.length) payload.audio_urls = audios.map((r) => r.url);
      } else if (this.def.type === "video") {
        // image-to-video: start (+ optional end) frames.
        const start = media.find((r) => r.role === "start") ?? media[0];
        const end = media.find((r) => r.role === "end");
        const field = this.def.falImageInputField ?? "image_url";
        payload[field] = start.url;
        if (end) payload.end_image_url = end.url;
      } else {
        // Image edit endpoints: most take an image_urls array, but some
        // (ideogram/v4, z-image) require a SINGULAR image_url string — honor
        // the registry's falImageInputField exactly like the video/upscaler
        // branches do (fal docs verified 2026-07-07).
        const field = this.def.falImageInputField ?? "image_urls";
        if (field === "image_url") {
          payload.image_url = refs[0].url; // singular models cap refs at 1
        } else {
          payload[field] = refs.map((r) => r.url);
        }
      }
    }

    if (this.def.type === "video") {
      const spec = this.def.videoParams;
      // duration is a string enum on most fal video models; Gemini Omni Flash
      // types it as an integer (registry flag; both fal-verified).
      if (p.seconds != null) {
        payload.duration = this.def.falNumericDuration ? p.seconds : String(p.seconds);
      }
      // Kling/grok i2v derive aspect from the start image and reject the
      // param; reference-to-video endpoints still accept it.
      const omitAspect =
        refs.length > 0 && !useReferenceEndpoint && this.def.falOmitAspectOnImageInput;
      if (p.aspect_ratio && spec?.aspectRatio && !omitAspect) {
        payload.aspect_ratio = p.aspect_ratio;
      }
      if (p.resolution && spec?.resolution) payload.resolution = p.resolution;
      if (p.generate_audio != null && spec?.audioToggle) {
        payload.generate_audio = p.generate_audio;
      }
      // Kling v3 multi-shot: multi_prompt replaces the flat prompt entirely.
      if (p.multi_prompt?.length && spec?.supportsMultiPrompt) {
        payload.multi_prompt = p.multi_prompt.map((s) => ({
          prompt: s.prompt,
          duration: s.duration,
        }));
        payload.shot_type = "customize";
        delete payload.prompt;
      }
    } else {
      const spec = this.def.imageParams;
      // Some endpoints (flux-2-max) have no num_images — only send when batching exists.
      if (p.count != null && (spec?.maxBatch ?? 1) > 1) payload.num_images = p.count;
      if (p.aspect_ratio && spec?.aspectRatio) payload.aspect_ratio = p.aspect_ratio;
      if (p.image_size && spec?.imageSize) payload.image_size = p.image_size;
      if (p.resolution && spec?.resolution) payload.resolution = p.resolution;
      // Ideogram names its tier "rendering_speed"; everyone else "quality".
      if (p.quality && spec?.quality) {
        payload[this.def.falQualityParam ?? "quality"] = p.quality;
      }
    }
    return payload;
  }

  async submit(input: GenInput): Promise<GenSubmitResult> {
    ensureConfig();
    try {
      const sub = (await fal.queue.submit(this.slug, {
        input: this.buildInput(input),
      })) as { request_id: string; response_url?: string };
      // Persist fal's AUTHORITATIVE result URL as the request id and poll it
      // directly — the JS client rebuilds queue URLs wrongly for endpoints with
      // a sub-path (e.g. bytedance/seedance-2.0/fast/image-to-video).
      const pollUrl = sub.response_url ?? sub.request_id;
      return { providerRequestId: pollUrl, status: "processing" };
    } catch (e) {
      return { status: "failed", error: falErrorMessage(e) };
    }
  }

  // requestId here is fal's response_url (see submit). Poll status + result via it.
  async status(requestId: string): Promise<GenStatusResult> {
    const headers = { Authorization: `Key ${process.env.FAL_KEY}` };
    try {
      const sres = await fetch(`${requestId}/status`, { headers });
      const sdata = (await sres.json().catch(() => null)) as { status?: string } | null;
      if (sdata?.status !== "COMPLETED") {
        return { status: "processing" }; // IN_QUEUE / IN_PROGRESS
      }

      const rres = await fetch(requestId, { headers });
      const rdata = (await rres.json().catch(() => null)) as
        | { detail?: unknown }
        | null;
      if (!rres.ok) {
        return {
          status: "failed",
          error: falDetailMessage(rdata?.detail) ?? `HTTP ${rres.status}`,
        };
      }

      const urls = extractUrls(rdata);
      if (urls.length === 0) {
        return { status: "failed", error: "No output URL in fal result" };
      }
      return { status: "succeeded", outputUrl: urls[0], outputUrls: urls };
    } catch (e) {
      return { status: "failed", error: (e as Error).message };
    }
  }
}
