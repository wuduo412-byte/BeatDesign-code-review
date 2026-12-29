// Central model registry — the ONLY place model config lives.
//
// v1: EVERY model runs through fal.ai (incl. GPT Image 2 under the `openai/`
// endpoint prefix). Endpoint IDs + param schemas verified against fal's official
// model API pages (see memory/fal-docs.md), 2026-07-01/02.
//
// Cost in credits (see lib/cost.ts):
//   image  = creditsPerUnit * batch * multiplier(resolution|quality)
//   video  = creditsPerUnit * seconds * multiplier(resolution)
// Alpha starting grant: 1000 credits per user (see lib/config.ts).

export type ModelType = "image" | "video";
export type ProviderKey = "fal" | "mock";
export type Unit = "image" | "second";
export type ProviderLogo =
  | "openai" | "gemini" | "bytedance" | "kling"
  | "bfl" | "ideogram" | "xai" | "tongyi" | "topaz";

export interface SelectSpec {
  options: readonly string[];
  default: string;
}

// Image models — which fal params the model accepts (verified per /api page).
export interface ImageParamSpec {
  aspectRatio?: SelectSpec; // nano models
  imageSize?: SelectSpec; // gpt-image (presets, NOT aspect_ratio)
  resolution?: SelectSpec; // nano models (0.5K–4K)
  quality?: SelectSpec; // gpt-image (auto/low/medium/high)
  maxBatch: number; // num_images cap (alpha)
  maxRefImages: number; // image_urls cap on the /edit endpoint (alpha)
}

export type RefRole = "start" | "end" | "reference" | "element";
export type RefKind = "image" | "video" | "audio";

// Video models.
export interface VideoParamSpec {
  durations: readonly number[]; // seconds options (server-capped at MAX_VIDEO_SECONDS)
  defaultDuration: number;
  aspectRatio?: SelectSpec;
  resolution?: SelectSpec; // seedance 480p/720p; kling pro is fixed 1080p
  audioToggle: boolean; // generate_audio supported
  // Kling: audio changes price (audio-off ≈ 33% cheaper). Factor applied by
  // computeCost when generate_audio=false. Omit when audio is free (seedance).
  audioOffCostFactor?: number;
  // Kling v3: native multi-shot via multi_prompt [{prompt, duration}] +
  // shot_type "customize" (verified fal schema 2026-07-03). Seedance does
  // multi-shot with time-range prompt syntax instead — no param needed.
  supportsMultiPrompt?: boolean;
  // Which media roles the model accepts (verified vs fal docs):
  //  - kling i2v: start_image_url + optional end_image_url  -> ["start","end"]
  //  - seedance: i2v (start/end) OR reference-to-video
  //    (image_urls ≤9, video_urls ≤3, audio_urls ≤3) -> ["start","end","reference"]
  refRoles: readonly RefRole[];
  maxReferenceImages?: number; // "reference" role images (alpha cap)
  maxReferenceVideos?: number; // reference videos (MP4/MOV, seedance r2v)
  maxReferenceAudios?: number; // reference audio (MP3/WAV, seedance r2v)
  // Kling v3 named elements (characters/objects): image refs with role
  // "element", addressed in the prompt as @Element1..N. The i2v endpoint owns
  // the param, so elements require a start frame (fal-verified 2026-07-08).
  maxElements?: number;
  // Kling motion-control: whether the output character's pose follows the
  // reference "video" or the reference "image" (character_orientation).
  orientation?: SelectSpec;
}

export interface ModelDef {
  label: string;
  tagline: string;
  type: ModelType;
  provider: "fal";
  logo: ProviderLogo;
  falSlug: string; // text-to endpoint
  falSlugImageInput?: string; // image-edit / image-to-video endpoint
  falSlugReference?: string; // multi-reference endpoint (seedance reference-to-video)
  falImageInputField?: "image_url" | "image_urls" | "start_image_url" | "video_url";
  // Kling i2v derives aspect from the start image and rejects the param.
  falOmitAspectOnImageInput?: boolean;
  // Ideogram calls its quality tier "rendering_speed"; default field is "quality".
  falQualityParam?: string;
  // Gemini Omni Flash types duration as an INTEGER (3-10); seedance/kling take
  // string enums. When set, the provider sends a number instead of String().
  falNumericDuration?: boolean;
  // Reference-to-video list field name (grok uses reference_image_urls).
  falReferenceImagesField?: string;
  // Kling v3 motion-control: image_url + video_url + character_orientation,
  // billed by the reference clip's length (no duration param).
  falMotionControl?: boolean;
  // Output length follows the reference video: bill its trusted duration
  // (30s cap for unverifiable uploads) — same pattern as the video upscaler.
  billByReferenceVideo?: boolean;
  // ByteDance runs a face/likeness check on every uploaded image and refuses
  // anything its detector reads as a real person — photoreal AI portraits
  // included (fal: content_policy_violation / partner_validation_failed, 422,
  // not retryable). fal exposes no flag to relax it; sensitivity is set per
  // partner, which is why other platforms running the same model differ.
  // The studios warn before spending when a reference is attached.
  strictLikenessFilter?: boolean;
  // Topaz upscalers: promptless, single input media, Plus-gated.
  upscaler?: boolean;
  // Marketing chip in pickers/menus — reserved for a few top models.
  badge?: "new" | "exclusive";
  unit: Unit;
  creditsPerUnit: number;
  // Real fal list price per unit (USD) at the base tier — powers the admin
  // pass-through display/charge (true cost, no markup). Multiplied by the same
  // costMultipliers as credits.
  rawUsdPerUnit?: number;
  // Multiplies cost, keyed by the selected resolution/quality value.
  costMultipliers?: Record<string, number>;
  supportsImageInput: boolean;
  imageParams?: ImageParamSpec;
  videoParams?: VideoParamSpec;
}

const NANO_ASPECTS: SelectSpec = {
  options: ["auto", "21:9", "16:9", "3:2", "4:3", "5:4", "1:1", "4:5", "3:4", "2:3", "9:16"],
  default: "1:1",
};

const SEEDANCE_ASPECTS: SelectSpec = {
  options: ["auto", "21:9", "16:9", "4:3", "1:1", "3:4", "9:16"],
  default: "16:9",
};

export const MODELS = {
  // ---- IMAGE (cost per image) ----
  "nano-banana-2": {
    label: "Nano Banana 2",
    tagline: "Sharp results at flash speed",
    type: "image",
    provider: "fal",
    logo: "gemini",
    falSlug: "fal-ai/nano-banana-2",
    falSlugImageInput: "fal-ai/nano-banana-2/edit",
    falImageInputField: "image_urls",
    unit: "image",
    creditsPerUnit: 11, // real ~$0.08/img @1K
    rawUsdPerUnit: 0.08,
    costMultipliers: { "0.5K": 0.75, "1K": 1, "2K": 1.5, "4K": 2 },
    supportsImageInput: true,
    imageParams: {
      aspectRatio: NANO_ASPECTS,
      resolution: { options: ["0.5K", "1K", "2K", "4K"], default: "1K" },
      maxBatch: 4,
      maxRefImages: 6, // fal allows up to 14; alpha cap
    },
  },
  "nano-banana-pro": {
    label: "Nano Banana Pro",
    tagline: "Best-in-class 4K detail",
    type: "image",
    provider: "fal",
    logo: "gemini",
    badge: "exclusive",
    falSlug: "fal-ai/nano-banana-pro",
    falSlugImageInput: "fal-ai/nano-banana-pro/edit",
    falImageInputField: "image_urls",
    unit: "image",
    creditsPerUnit: 20, // real ~$0.15/img @1K, $0.30 @4K
    rawUsdPerUnit: 0.15,
    costMultipliers: { "1K": 1, "2K": 1.5, "4K": 2 },
    supportsImageInput: true,
    imageParams: {
      aspectRatio: NANO_ASPECTS,
      resolution: { options: ["1K", "2K", "4K"], default: "1K" },
      maxBatch: 4,
      maxRefImages: 6,
    },
  },
  "gpt-image-2": {
    label: "GPT Image 2",
    tagline: "Near-perfect text rendering",
    type: "image",
    provider: "fal",
    logo: "openai",
    falSlug: "openai/gpt-image-2",
    falSlugImageInput: "openai/gpt-image-2/edit",
    falImageInputField: "image_urls",
    badge: "exclusive",
    unit: "image",
    creditsPerUnit: 25, // medium quality baseline; quality multiplies
    rawUsdPerUnit: 0.19,
    costMultipliers: { low: 0.5, medium: 1, high: 1.7, auto: 1.7 },
    supportsImageInput: true,
    imageParams: {
      imageSize: {
        options: [
          "auto",
          "square_hd",
          "square",
          "portrait_4_3",
          "portrait_16_9",
          "landscape_4_3",
          "landscape_16_9",
        ],
        default: "auto",
      },
      quality: { options: ["auto", "low", "medium", "high"], default: "medium" },
      maxBatch: 4,
      maxRefImages: 6,
    },
  },


  // ---- New image flagships (fal-verified 2026-07-03; see memory/fal-docs.md) ----
  "seedream-5": {
    label: "Seedream 5.0",
    tagline: "Reasoning + web-aware images",
    type: "image",
    provider: "fal",
    logo: "bytedance",
    falSlug: "fal-ai/bytedance/seedream/v5/lite/text-to-image",
    falSlugImageInput: "fal-ai/bytedance/seedream/v5/lite/edit",
    falImageInputField: "image_urls",
    unit: "image",
    creditsPerUnit: 5, // real $0.035/img flat
    rawUsdPerUnit: 0.035,
    supportsImageInput: true,
    imageParams: {
      imageSize: {
        options: ["auto_2K", "auto_3K", "auto_4K", "square_hd", "landscape_4_3", "landscape_16_9", "portrait_4_3", "portrait_16_9"],
        default: "auto_2K",
      },
      maxBatch: 4,
      maxRefImages: 6, // fal allows 10; app cap
    },
  },
  "seedream-5-pro": {
    label: "Seedream 5.0 Pro",
    tagline: "Flagship layouts, native text in 14 languages",
    type: "image",
    provider: "fal",
    logo: "bytedance",
    badge: "new",
    falSlug: "bytedance/seedream/v5/pro/text-to-image",
    // No edit/image-to-image variant on fal (verified 2026-07-08).
    unit: "image",
    creditsPerUnit: 10, // real $0.0675/img ≤1536x1536 (fal, 2026-07-08)
    rawUsdPerUnit: 0.0675,
    supportsImageInput: false,
    imageParams: {
      // auto_2K jumps to the $0.135 tier — excluded so the flat per-image
      // price stays honest (every listed size is within the 1536² tier).
      imageSize: {
        options: ["auto_1K", "square_hd", "square", "landscape_4_3", "landscape_16_9", "portrait_4_3", "portrait_16_9"],
        default: "auto_1K",
      },
      maxBatch: 4,
      maxRefImages: 0,
    },
  },
  "flux-2-max": {
    label: "FLUX.2 Max",
    tagline: "State-of-the-art photorealism",
    type: "image",
    provider: "fal",
    logo: "bfl",
    falSlug: "fal-ai/flux-2-max",
    falSlugImageInput: "fal-ai/flux-2-max/edit",
    falImageInputField: "image_urls",
    unit: "image",
    creditsPerUnit: 10, // real $0.07 first MP
    rawUsdPerUnit: 0.07,
    supportsImageInput: true,
    imageParams: {
      imageSize: {
        options: ["landscape_4_3", "landscape_16_9", "square_hd", "square", "portrait_4_3", "portrait_16_9"],
        default: "landscape_4_3",
      },
      maxBatch: 1, // endpoint has no num_images
      maxRefImages: 6,
    },
  },
  "ideogram-4": {
    label: "Ideogram 4.0",
    tagline: "Unmatched text + typography",
    type: "image",
    provider: "fal",
    logo: "ideogram",
    falSlug: "ideogram/v4",
    falSlugImageInput: "ideogram/v4/image-to-image",
    falImageInputField: "image_url",
    falQualityParam: "rendering_speed",
    badge: "exclusive",
    unit: "image",
    creditsPerUnit: 9, // real $0.06/MP BALANCED
    rawUsdPerUnit: 0.06,
    costMultipliers: { TURBO: 0.5, BALANCED: 1, QUALITY: 1.7 },
    supportsImageInput: true,
    imageParams: {
      imageSize: {
        options: ["square_hd", "square", "landscape_4_3", "landscape_16_9", "portrait_4_3", "portrait_16_9"],
        default: "square_hd",
      },
      quality: { options: ["TURBO", "BALANCED", "QUALITY"], default: "BALANCED" },
      maxBatch: 4,
      maxRefImages: 1, // i2i takes a single image_url
    },
  },
  "grok-imagine": {
    label: "Grok Imagine",
    tagline: "xAI's aesthetic photorealism",
    type: "image",
    provider: "fal",
    logo: "xai",
    falSlug: "xai/grok-imagine-image/quality/text-to-image",
    falSlugImageInput: "xai/grok-imagine-image/quality/edit",
    falImageInputField: "image_urls",
    unit: "image",
    creditsPerUnit: 7, // real $0.05 @1k, $0.07 @2k
    rawUsdPerUnit: 0.05,
    costMultipliers: { "1k": 1, "2k": 1.4 },
    supportsImageInput: true,
    imageParams: {
      aspectRatio: {
        options: ["1:1", "16:9", "4:3", "3:2", "2:3", "3:4", "9:16"],
        default: "1:1",
      },
      resolution: { options: ["1k", "2k"], default: "1k" },
      maxBatch: 4,
      maxRefImages: 3,
    },
  },
  "z-image": {
    label: "Z-Image Turbo",
    tagline: "Instant drafts for half a cent",
    type: "image",
    provider: "fal",
    logo: "tongyi",
    falSlug: "fal-ai/z-image/turbo",
    falSlugImageInput: "fal-ai/z-image/turbo/image-to-image",
    falImageInputField: "image_url", // SINGULAR — endpoint schema, fal docs 2026-07-07
    unit: "image",
    creditsPerUnit: 1, // real $0.005/MP
    rawUsdPerUnit: 0.005,
    supportsImageInput: true,
    imageParams: {
      imageSize: {
        options: ["landscape_4_3", "landscape_16_9", "square_hd", "square", "portrait_4_3", "portrait_16_9"],
        default: "landscape_4_3",
      },
      maxBatch: 4,
      maxRefImages: 1,
    },
  },

  // ---- Upscalers (Topaz via fal; promptless, Plus-gated) ----
  "topaz-image": {
    label: "Topaz Image",
    tagline: "Pro photo upscaling up to 8x",
    type: "image",
    provider: "fal",
    logo: "topaz",
    falSlug: "fal-ai/topaz/upscale/image",
    falImageInputField: "image_url",
    unit: "image",
    creditsPerUnit: 11, // real $0.08/img ≤24MP output; $0.16 ≤48MP; $0.32 ≤96MP
    rawUsdPerUnit: 0.08,
    costMultipliers: { "24mp": 1, "48mp": 2, "96mp": 4 },
    supportsImageInput: true,
    upscaler: true,
    imageParams: {
      resolution: { options: ["24mp", "48mp", "96mp"], default: "24mp" },
      maxBatch: 1,
      maxRefImages: 1,
    },
  },
  "topaz-video": {
    label: "Topaz Video",
    tagline: "Cinema-grade video upscaling",
    type: "video",
    provider: "fal",
    logo: "topaz",
    falSlug: "fal-ai/topaz/upscale/video",
    falImageInputField: "video_url",
    unit: "second",
    creditsPerUnit: 3, // real $0.02/s at 1080p output
    rawUsdPerUnit: 0.02,
    costMultipliers: { "720p": 0.5, "1080p": 1, "4k": 4 },
    supportsImageInput: true,
    upscaler: true,
    videoParams: {
      durations: [], // input-length driven, not user-picked
      defaultDuration: 5,
      resolution: { options: ["720p", "1080p", "4k"], default: "1080p" },
      audioToggle: false,
      refRoles: ["start"],
    },
  },

  // ---- VIDEO (cost per second) ----
  "seedance-2-fast": {
    label: "Seedance 2.0 Fast",
    tagline: "High-quality video in seconds",
    type: "video",
    provider: "fal",
    logo: "bytedance",
    falSlug: "bytedance/seedance-2.0/fast/text-to-video",
    falSlugImageInput: "bytedance/seedance-2.0/fast/image-to-video",
    falSlugReference: "bytedance/seedance-2.0/fast/reference-to-video",
    strictLikenessFilter: true,
    falImageInputField: "image_url",
    unit: "second",
    creditsPerUnit: 32, // real $0.2419/s @720p (fal, 2026-07-03)
    rawUsdPerUnit: 0.2419,
    costMultipliers: { "480p": 0.6, "720p": 1 },
    supportsImageInput: true,
    videoParams: {
      durations: [4, 5, 6, 7, 8, 9, 10, 11, 12],
      defaultDuration: 5,
      aspectRatio: SEEDANCE_ASPECTS,
      resolution: { options: ["480p", "720p"], default: "720p" },
      audioToggle: true,
      refRoles: ["start", "end", "reference"],
      maxReferenceImages: 6, // fal allows up to 9; alpha cap
      maxReferenceVideos: 3,
      maxReferenceAudios: 3,
    },
  },
  "seedance-2-mini": {
    label: "Seedance 2.0 Mini",
    tagline: "The Seedance look at the lowest cost",
    type: "video",
    provider: "fal",
    logo: "bytedance",
    falSlug: "bytedance/seedance-2.0/mini/text-to-video",
    falSlugImageInput: "bytedance/seedance-2.0/mini/image-to-video",
    falSlugReference: "bytedance/seedance-2.0/mini/reference-to-video",
    strictLikenessFilter: true,
    falImageInputField: "image_url",
    unit: "second",
    creditsPerUnit: 21, // real $0.1547/s @720p (fal, 2026-07-08)
    rawUsdPerUnit: 0.1547,
    costMultipliers: { "480p": 0.47, "720p": 1 },
    supportsImageInput: true,
    badge: "new",
    videoParams: {
      durations: [4, 5, 6, 7, 8, 9, 10, 11, 12],
      defaultDuration: 5,
      aspectRatio: SEEDANCE_ASPECTS,
      resolution: { options: ["480p", "720p"], default: "720p" },
      audioToggle: true,
      refRoles: ["start", "end", "reference"],
      maxReferenceImages: 6,
      maxReferenceVideos: 3,
      maxReferenceAudios: 3,
    },
  },
  "seedance-2": {
    label: "Seedance 2.0",
    tagline: "Cinematic clips up to 4K",
    type: "video",
    provider: "fal",
    logo: "bytedance",
    badge: "exclusive",
    falSlug: "bytedance/seedance-2.0/text-to-video",
    falSlugImageInput: "bytedance/seedance-2.0/image-to-video",
    falSlugReference: "bytedance/seedance-2.0/reference-to-video",
    strictLikenessFilter: true,
    falImageInputField: "image_url",
    unit: "second",
    creditsPerUnit: 40, // real $0.3034/s @720p (fal, 2026-07-03)
    rawUsdPerUnit: 0.3034,
    // 4k verified on fal's i2v schema 2026-07-06 (~$1.55/s ⇒ ×5.1 vs 720p).
    costMultipliers: { "480p": 0.45, "720p": 1, "1080p": 2.25, "4k": 5.1 },
    supportsImageInput: true,
    videoParams: {
      durations: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
      defaultDuration: 5,
      aspectRatio: SEEDANCE_ASPECTS,
      resolution: { options: ["480p", "720p", "1080p", "4k"], default: "720p" },
      audioToggle: true,
      refRoles: ["start", "end", "reference"],
      maxReferenceImages: 6,
      maxReferenceVideos: 3,
      maxReferenceAudios: 3,
    },
  },
  "gemini-flash": {
    label: "Gemini Omni Flash",
    tagline: "Grounded motion with synced audio",
    type: "video",
    provider: "fal",
    logo: "gemini",
    falSlug: "google/gemini-omni-flash",
    // Start frame -> /image-to-video (singular image_url); reference images ->
    // /reference-to-video (image_urls + inline <IMAGE_REF_n>). Both fal-verified
    // 2026-07-08. The /edit variant (video-to-video instructions) is a separate
    // product surface — not wired into the studio picker.
    falSlugImageInput: "google/gemini-omni-flash/image-to-video",
    falSlugReference: "google/gemini-omni-flash/reference-to-video",
    falImageInputField: "image_url",
    falNumericDuration: true, // duration: integer 3-10, not a string enum
    unit: "second",
    creditsPerUnit: 17, // real ~$0.125/s @720p (fal, 2026-07-08)
    rawUsdPerUnit: 0.125,
    supportsImageInput: true,
    badge: "new",
    videoParams: {
      durations: [3, 4, 5, 6, 7, 8, 9, 10],
      defaultDuration: 6,
      aspectRatio: { options: ["16:9", "9:16"], default: "16:9" },
      // Audio is native and always on — the endpoint has no generate_audio.
      audioToggle: false,
      refRoles: ["start", "reference"],
      maxReferenceImages: 4,
    },
  },
  "kling-3": {
    label: "Kling 3.0",
    tagline: "Pro-grade motion with audio",
    type: "video",
    provider: "fal",
    logo: "kling",
    falSlug: "fal-ai/kling-video/v3/pro/text-to-video",
    falSlugImageInput: "fal-ai/kling-video/v3/pro/image-to-video",
    falImageInputField: "start_image_url",
    falOmitAspectOnImageInput: true,
    unit: "second",
    creditsPerUnit: 24, // real $0.168/s audio-on, $0.112/s audio-off (fal, 2026-07-03)
    rawUsdPerUnit: 0.168,
    supportsImageInput: true,
    videoParams: {
      durations: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
      defaultDuration: 5,
      aspectRatio: { options: ["16:9", "9:16", "1:1"], default: "16:9" },
      audioToggle: true, // generate_audio, default true (fal docs)
      audioOffCostFactor: 0.67,
      supportsMultiPrompt: true,
      refRoles: ["start", "end", "element"], // + named elements (i2v endpoint)
      maxElements: 3,
    },
  },
  "kling-3-standard": {
    label: "Kling 3.0 Standard",
    tagline: "The Kling look for 25% less",
    type: "video",
    provider: "fal",
    logo: "kling",
    falSlug: "fal-ai/kling-video/v3/standard/text-to-video",
    falSlugImageInput: "fal-ai/kling-video/v3/standard/image-to-video",
    falImageInputField: "start_image_url",
    falOmitAspectOnImageInput: true, // i2v schema has no aspect_ratio (fal, 2026-07-08)
    unit: "second",
    creditsPerUnit: 18, // real $0.126/s audio-on, $0.084/s audio-off (fal, 2026-07-08)
    rawUsdPerUnit: 0.126,
    supportsImageInput: true,
    badge: "new",
    videoParams: {
      durations: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
      defaultDuration: 5,
      aspectRatio: { options: ["16:9", "9:16", "1:1"], default: "16:9" },
      audioToggle: true,
      audioOffCostFactor: 0.67,
      supportsMultiPrompt: true,
      refRoles: ["start", "end", "element"],
      maxElements: 3,
    },
  },
  "kling-3-motion": {
    label: "Kling Motion Control",
    tagline: "Your image moves like the reference clip",
    type: "video",
    provider: "fal",
    logo: "kling",
    // One endpoint for every submission: image_url (characters/scene) +
    // video_url (motion reference) + character_orientation; output length
    // follows the clip, so there is no duration param (fal, 2026-07-08).
    falSlug: "fal-ai/kling-video/v3/pro/motion-control",
    falSlugImageInput: "fal-ai/kling-video/v3/pro/motion-control",
    falImageInputField: "image_url",
    falMotionControl: true,
    billByReferenceVideo: true,
    unit: "second",
    creditsPerUnit: 24, // real $0.168/s (fal, 2026-07-08)
    rawUsdPerUnit: 0.168,
    supportsImageInput: true,
    badge: "new",
    videoParams: {
      durations: [], // output = reference clip length (billed, 30s cap)
      defaultDuration: 5,
      audioToggle: true, // maps to keep_original_sound
      refRoles: ["start", "reference", "element"],
      maxReferenceImages: 0,
      maxReferenceVideos: 1, // the motion reference clip
      maxElements: 1, // optional facial-consistency element
      orientation: { options: ["video", "image"], default: "video" },
    },
  },
  "grok-video": {
    label: "Grok Imagine Video",
    tagline: "Native-audio clips from xAI",
    type: "video",
    provider: "fal",
    logo: "xai",
    falSlug: "xai/grok-imagine-video/text-to-video",
    // Start frames use the newer v1.5 i2v (up to 1080p, aspect derived from
    // the image); multi-image references use reference-to-video, whose list
    // field is reference_image_urls (all fal-verified 2026-07-08).
    falSlugImageInput: "xai/grok-imagine-video/v1.5/image-to-video",
    falSlugReference: "xai/grok-imagine-video/reference-to-video",
    falImageInputField: "image_url",
    falReferenceImagesField: "reference_image_urls",
    falOmitAspectOnImageInput: true,
    falNumericDuration: true, // duration: integer
    unit: "second",
    creditsPerUnit: 10, // real $0.07/s @720p, $0.05/s @480p (fal, 2026-07-08)
    rawUsdPerUnit: 0.07,
    costMultipliers: { "480p": 0.72, "720p": 1 },
    supportsImageInput: true,
    badge: "new",
    videoParams: {
      durations: [2, 3, 4, 5, 6, 7, 8, 9, 10],
      defaultDuration: 6,
      aspectRatio: {
        options: ["16:9", "4:3", "3:2", "1:1", "2:3", "3:4", "9:16"],
        default: "16:9",
      },
      // v1.5 i2v also offers 1080p, but fal doesn't publish its price —
      // capped at 720p until verified so the credit quote stays honest.
      resolution: { options: ["480p", "720p"], default: "720p" },
      audioToggle: false, // audio is native, no toggle param
      refRoles: ["start", "reference"],
      maxReferenceImages: 4,
    },
  },
} satisfies Record<string, ModelDef>;

export type ModelKey = keyof typeof MODELS;

export const MODEL_KEYS = Object.keys(MODELS) as ModelKey[];

// Studio pickers exclude upscalers — those live in their own /upscale tab.
export const IMAGE_MODELS = MODEL_KEYS.filter(
  (k) => MODELS[k].type === "image" && !modelDef(k).upscaler,
);
export const VIDEO_MODELS = MODEL_KEYS.filter(
  (k) => MODELS[k].type === "video" && !modelDef(k).upscaler,
);
export const UPSCALE_MODELS = MODEL_KEYS.filter((k) => modelDef(k).upscaler);

// Hard guardrail, enforced server-side (fal caps both models at 15s).
export const MAX_VIDEO_SECONDS = 15;

// Widened lookup — `satisfies` keeps MODELS entries as exact literal types, so
// optional spec fields don't exist on every union member without this.
export function modelDef(key: ModelKey): ModelDef {
  return MODELS[key] as ModelDef;
}

// Guard for keys loaded from persisted state (localStorage flows/film docs).
// The registry churns; a doc saved against a removed/renamed key must NOT crash
// a render. `isModelKey` is a type guard; `coerceModelKey` falls back safely.
export function isModelKey(key: unknown): key is ModelKey {
  return typeof key === "string" && key in MODELS;
}

export function coerceModelKey(
  key: unknown,
  fallback: ModelKey = IMAGE_MODELS[0],
): ModelKey {
  return isModelKey(key) ? key : fallback;
}

// How many input/reference media items a model accepts in the app (alpha caps).
export function maxRefImages(key: ModelKey): number {
  const def = modelDef(key);
  if (!def.supportsImageInput) return 0;
  if (def.type === "image") return def.imageParams?.maxRefImages ?? 1;
  const spec = def.videoParams;
  if (!spec) return 0;
  // start + end slots, plus the reference/element pools when the model has them.
  const slots = spec.refRoles.filter((r) => r !== "reference" && r !== "element").length;
  const pools =
    (spec.refRoles.includes("reference")
      ? (spec.maxReferenceImages ?? 0) +
        (spec.maxReferenceVideos ?? 0) +
        (spec.maxReferenceAudios ?? 0)
      : 0) + (spec.refRoles.includes("element") ? (spec.maxElements ?? 0) : 0);
  return slots + pools;
}

// Which media kinds a model accepts as references.
export function acceptedRefKinds(key: ModelKey): readonly RefKind[] {
  const def = modelDef(key);
  if (!def.supportsImageInput) return [];
  if (def.type === "image") return ["image"];
  const spec = def.videoParams;
  if (!spec) return [];
  const kinds: RefKind[] = ["image"];
  if ((spec.maxReferenceVideos ?? 0) > 0) kinds.push("video");
  if ((spec.maxReferenceAudios ?? 0) > 0) kinds.push("audio");
  return kinds;
}
