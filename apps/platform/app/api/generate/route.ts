import {getDb} from "@/lib/local/pg";
import { createHash } from "node:crypto";
import {testedCapability,geminiProtocol} from "@/lib/channel-capabilities";
import { approvedRoute, supportedImageParams } from "@/lib/providers/approved-images";
import { customerGenerationError, mapProviderError } from "@/lib/errors";
import { moderatePrompt } from "@/lib/moderation";
import { logEvent } from "@/lib/audit";
import { isSafeUserPath } from "@/lib/storage-path";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  MAX_VIDEO_SECONDS,
  maxRefImages,
  type ModelKey,
  type RefKind,
  type RefRole,
} from "@/lib/models";
import type { InputImage } from "@/lib/providers";
import { computeCost } from "@/lib/cost";
import { matchesParameter, type ParameterKey } from "@/lib/model-param-limits";
import { createGenerationJob } from "@/lib/local/create-generation-job";
import { resolveModels } from "@/lib/local/model-registry";
import {
  cheapestTier,
  concurrencyLimit,
  freeModelAllowed,
  GATE_LABEL,
  isFreeTier,
  isUltraResolution,
  modelGate,
  planAllows,
} from "@/lib/plans";
import { LocalHttpProvider } from "@/lib/providers/local-http";
import { mockEnabled } from "@/lib/providers";
import {
  finalizeFailure,
  finalizeSuccess,
  type JobRow,
} from "@/lib/jobs";

type Ref = { path?: string; jobId?: string; role?: RefRole };

export async function POST(request: NextRequest) {
  const response = await generate(request);
  const payload = await response.clone().json().catch(() => null);
  if (!payload || typeof payload.error !== "string") return response;
  payload.error = customerGenerationError(payload.error, response.status);
  return NextResponse.json(payload, { status: response.status, headers: response.headers });
}

async function generate(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let body: {
    model?: string;
    quoteOnly?: boolean;
    expectedCredits?: number;
    prompt?: string;
    inputRefs?: Ref[];
    params?: {
      seconds?: number;
      aspect_ratio?: string;
      resolution?: string;
      quality?: string;
      image_size?: string;
      count?: number;
      generate_audio?: boolean;
      character_orientation?: string;
      multiPrompt?: { prompt?: unknown; seconds?: unknown }[];
      upscale_factor?: number;
    };
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body) ||
      (body.prompt != null && typeof body.prompt !== "string") ||
      (body.params != null && (typeof body.params !== "object" || Array.isArray(body.params))) ||
      (body.inputRefs != null && (!Array.isArray(body.inputRefs) || body.inputRefs.some((ref) =>
        !ref || typeof ref !== "object" || Array.isArray(ref) ||
        (ref.path != null && typeof ref.path !== "string") ||
        (ref.jobId != null && typeof ref.jobId !== "string"))))) {
    return NextResponse.json({ error: "Invalid JSON parameters" }, { status: 400 });
  }
  const model = body.model as ModelKey;
  const entry = (await resolveModels()).get(model);
  const def = entry?.def;
  if (!def || !approvedRoute(entry,user.id) || !entry.enabled || entry.archived || !entry.provider_key || !entry.route_available) {
    return NextResponse.json({ error: "该模型暂时不可用，请稍后再试或联系客服" }, { status: 400 });
  }

  const prompt = body.quoteOnly === true ? "quote" : (body.prompt ?? "").trim() || (def.upscaler ? "Upscale" : "");
  if (!prompt) return NextResponse.json({ error: "Enter a prompt" }, { status: 400 });

  // Content policy screening — runs BEFORE the job insert and spend, so a
  // blocked prompt never charges credits and never reaches a provider.
  const screened = moderatePrompt(prompt);
  if (!screened.ok) {
    void logEvent(createAdminClient(), {
      level: "warn",
      category: "moderation",
      summary: `Prompt blocked (${screened.category}) at generate`,
      userId: user.id,
      detail: { category: screened.category, prompt: prompt.slice(0, 500), model },
    });
    return NextResponse.json({ error: screened.message, policy: true }, { status: 400 });
  }

  // ---- Sanitize params server-side against the model's verified spec ----
  const p = { ...entry.params, ...body.params };
  const restricted = Object.entries(entry.effectiveLimits ?? {});
  const outsideLimits = (parameter: string) => NextResponse.json({
    error: "模型不支持当前参数或素材组合，请调整后重试。", parameter,
  }, { status: 400 });
  for (const [key, choices] of restricted) {
    const supplied = body.params?.[key as ParameterKey];
    if (supplied !== undefined && !matchesParameter(key, choices, supplied)) return outsideLimits(key);
    if (!choices.length) {
      delete p[key as ParameterKey];
      continue;
    }
    const value = supplied ?? p[key as ParameterKey];
    const selected = choices.find((choice) => matchesParameter(key, [choice], value)) ?? choices[0];
    if (key === "count" || key === "seconds") p[key] = Number(selected);
    else if (key === "aspect_ratio" || key === "resolution") p[key] = String(selected);
  }
  const parameterSpec = (key: "aspect_ratio" | "resolution", fallback?: { options: readonly string[]; default: string }) => {
    const choices = entry.effectiveLimits?.[key];
    if (choices?.length === 0) return undefined;
    if (choices?.length && (!entry.builtin || !fallback)) return { options: choices.map(String), default: String(choices[0]) };
    const value = p[key];
    if (choices && fallback && value !== undefined) {
      const native = fallback.options.find((choice) => matchesParameter(key, [choice], value));
      if (native) p[key] = native;
      else if (body.params?.[key] === undefined) {
        const defaultChoice = fallback.options.find((choice) => matchesParameter(key, choices, choice));
        if (!defaultChoice) return undefined;
        p[key] = defaultChoice;
      }
    }
    return fallback;
  };
  const params: Record<string, unknown> = {};

  if (def.upscaler) {
    // Topaz upscalers: factor + (video) input duration for per-second billing.
    const factor = Number(p.upscale_factor ?? 2);
    if (!Number.isFinite(factor) || factor < 1 || factor > 8) {
      return NextResponse.json({ error: "Invalid upscale factor" }, { status: 400 });
    }
    params.upscale_factor = factor;
    if (def.type === "image") {
      // Output-megapixel tier drives Topaz's per-image price.
      const spec = def.imageParams;
      if (spec?.resolution) {
        const v = p.resolution ?? spec.resolution.default;
        if (!spec.resolution.options.includes(v)) {
          return NextResponse.json({ error: "Invalid output tier" }, { status: 400 });
        }
        params.resolution = v;
      }
    }
    if (def.type === "video") {
      const spec = def.videoParams!;
      const secs = Math.ceil(Number(p.seconds ?? 0));
      if (!Number.isFinite(secs) || secs < 1 || secs > 30) {
        return NextResponse.json(
          { error: "Video upscales are limited to 30 seconds" },
          { status: 400 },
        );
      }
      params.seconds = secs;
      const v = p.resolution ?? spec.resolution!.default;
      if (!spec.resolution!.options.includes(v)) {
        return NextResponse.json({ error: "Invalid output resolution" }, { status: 400 });
      }
      params.resolution = v;
    }
  } else if (def.type === "image") {
    const spec = def.imageParams;
    const count = Math.floor(Number(p.count ?? 1));
    const maxBatch = !entry.builtin && entry.effectiveLimits?.count?.length ? Math.max(...entry.effectiveLimits.count.map(Number)) : spec?.maxBatch ?? 1;
    if (!Number.isFinite(count) || count < 1 || count > maxBatch) {
      return NextResponse.json({ error: "Invalid batch size" }, { status: 400 });
    }
    params.count = count;

    const aspectRatio = parameterSpec("aspect_ratio", spec?.aspectRatio);
    if (aspectRatio) {
      const v = p.aspect_ratio ?? aspectRatio.default;
      if (!aspectRatio.options.includes(v)) {
        return NextResponse.json({ error: "Invalid aspect ratio" }, { status: 400 });
      }
      params.aspect_ratio = v;
    }
    if (spec?.imageSize) {
      const v = p.image_size ?? spec.imageSize.default;
      if (!spec.imageSize.options.includes(v)) {
        return NextResponse.json({ error: "Invalid image size" }, { status: 400 });
      }
      params.image_size = v;
    }
    const resolution = parameterSpec("resolution", spec?.resolution);
    if (resolution) {
      const v = p.resolution ?? resolution.default;
      if (!resolution.options.includes(v)) {
        return NextResponse.json({ error: "Invalid resolution" }, { status: 400 });
      }
      params.resolution = v;
    }
    if (spec?.quality) {
      const v = p.quality ?? spec.quality.default;
      if (!spec.quality.options.includes(v)) {
        return NextResponse.json({ error: "Invalid quality" }, { status: 400 });
      }
      params.quality = v;
    }
  } else {
    const spec = def.videoParams;
    if (!spec) return NextResponse.json({ error: "Model misconfigured" }, { status: 500 });

    if (def.billByReferenceVideo) {
      // Output length follows the reference clip — billed below from the
      // trusted source duration, never a client number.
      params.seconds = 0;
    } else {
      const seconds = Number(p.seconds ?? spec.defaultDuration);
      const durations = !entry.builtin && entry.effectiveLimits?.seconds?.length ? entry.effectiveLimits.seconds.map(Number) : spec.durations;
      if (!durations.includes(seconds) || seconds > MAX_VIDEO_SECONDS) {
        return NextResponse.json({ error: "Invalid duration" }, { status: 400 });
      }
      params.seconds = seconds;
    }

    const aspectRatio = parameterSpec("aspect_ratio", spec.aspectRatio);
    if (aspectRatio) {
      const v = p.aspect_ratio ?? aspectRatio.default;
      if (!aspectRatio.options.includes(v)) {
        return NextResponse.json({ error: "Invalid aspect ratio" }, { status: 400 });
      }
      params.aspect_ratio = v;
    }
    const resolution = parameterSpec("resolution", spec.resolution);
    if (resolution) {
      const v = p.resolution ?? resolution.default;
      if (!resolution.options.includes(v)) {
        return NextResponse.json({ error: "Invalid resolution" }, { status: 400 });
      }
      params.resolution = v;
    }
    if (spec.audioToggle) {
      params.generate_audio = p.generate_audio !== false; // default true
    }
    if (spec.orientation) {
      const v = String(p.character_orientation ?? spec.orientation.default);
      if (!spec.orientation.options.includes(v)) {
        return NextResponse.json({ error: "Invalid orientation" }, { status: 400 });
      }
      params.character_orientation = v;
    }

    // Kling v3 native multi-shot (multi_prompt). Validated hard: 2–6 shots,
    // per-shot 1–15s, durations must sum to the billed total.
    if (p.multiPrompt != null) {
      if (!spec.supportsMultiPrompt) {
        return NextResponse.json(
          { error: "This model does not support multi-shot" },
          { status: 400 },
        );
      }
      const shots = p.multiPrompt as { prompt?: unknown; seconds?: unknown }[];
      if (!Array.isArray(shots) || shots.length < 2 || shots.length > 6) {
        return NextResponse.json({ error: "Multi-shot needs 2–6 shots" }, { status: 400 });
      }
      const clean: { prompt: string; duration: number }[] = [];
      for (const s of shots) {
        const text = typeof s.prompt === "string" ? s.prompt.trim() : "";
        const secs = Number(s.seconds);
        if (!text || text.length > 2500 || !Number.isInteger(secs) || secs < 1 || secs > 15) {
          return NextResponse.json({ error: "Invalid shot in multi-shot list" }, { status: 400 });
        }
        clean.push({ prompt: text, duration: secs });
      }
      const sum = clean.reduce((a, s) => a + s.duration, 0);
      if (sum !== params.seconds) {
        return NextResponse.json(
          { error: "Shot durations must add up to the total duration" },
          { status: 400 },
        );
      }
      // CRITICAL: multi_prompt shots REPLACE the top-level prompt at the
      // provider (fal.ts deletes payload.prompt), so the earlier moderatePrompt
      // gate is bypassed unless we screen every shot + their concatenation.
      const joined = clean.map((s) => s.prompt).join(" ");
      for (const cand of [...clean.map((s) => s.prompt), joined]) {
        const sm = moderatePrompt(cand);
        if (!sm.ok) {
          void logEvent(createAdminClient(), {
            level: "warn",
            category: "moderation",
            summary: `Multi-shot prompt blocked (${sm.category})`,
            userId: user.id,
            detail: { category: sm.category, text: cand.slice(0, 500), model },
          });
          return NextResponse.json({ error: sm.message, policy: true }, { status: 400 });
        }
      }
      params.multi_prompt = clean;
    }
  }

  const admin = createAdminClient();

  // Admin pass-through: raw fal-cost credits, no retail markup.
  const { data: me } = await admin
    .from("profiles")
    .select("role, admin_passthrough, plan, comp_plan, payment_past_due, suspended")
    .eq("id", user.id)
    .single();
  const passthrough = me?.admin_passthrough === true;
  // Comp access (admin-granted) acts as the plan when there's no subscription.
  const plan = (me?.plan ?? me?.comp_plan) as string | null;

  // Suspended accounts (AUP violation / provider directive) can't generate.
  if (me?.suspended) {
    return NextResponse.json(
      { error: "Your account is suspended. Contact support via /legal/report if you believe this is a mistake." },
      { status: 403 },
    );
  }

  // Free tier = the no-paid-plan floor (plan 'free' or null). New signups land
  // here with FREE_GRANT_CREDITS. They can generate, but only within the free
  // allow-list (enforced below). A truly comp-less admin is never free.
  const free = me?.role !== "admin" && isFreeTier(plan);

  // Failed renewal: a PAID subscription is behind on payment. Block ALL
  // generation until the customer re-pays. (Free tier has no renewal.)
  if (me?.role !== "admin" && me?.plan && me?.plan !== "free" && me?.payment_past_due) {
    return NextResponse.json(
      {
        error:
          "Your last payment didn't go through. Update your payment method in billing to keep generating.",
        billing: "past_due",
      },
      { status: 402 },
    );
  }

  // ---- FREE-TIER gating: a subset of image models + ONE video clip, all at
  // the lowest quality, no batch. Everything else deep-links to upgrade. Server
  // is authoritative — the UI locks are cosmetic.
  if (free) {
    if (!freeModelAllowed(model, def)) {
      const what = def.upscaler
        ? "Upscaling is"
        : def.type === "video"
          ? "Video generation is"
          : "This model is";
      return NextResponse.json(
        { error: `${what} a paid feature — upgrade to unlock every model.`, upgrade: "plus" },
        { status: 403 },
      );
    }
    // Clamp to the lowest tier + single image (never trust the client): free
    // always runs at base quality, charged at base cost.
    params.count = 1;
    const spec = def.type === "image" ? def.imageParams : def.videoParams;
    const tiers: Array<[string, readonly string[] | undefined]> = [
      ["resolution", spec?.resolution?.options],
      ["image_size", def.imageParams?.imageSize?.options],
      ["quality", def.imageParams?.quality?.options],
    ];
    for (const [key, opts] of tiers) {
      if (params[key] != null && opts) {
        const cheap = cheapestTier(opts, def.costMultipliers as Record<string, number> | undefined);
        if (cheap) params[key] = cheap;
      }
    }
  }

  // ---- PAID tier gating (Starter = standard images only; Plus+ unlocks the
  // rest). Admins + free tier skip this (free is handled above).
  if (me?.role !== "admin" && !free) {
    const gate = modelGate(def);
    if (gate && !planAllows(plan, gate)) {
      return NextResponse.json(
        { error: `${GATE_LABEL[gate]} requires the Plus plan — upgrade to unlock.`, upgrade: "plus" },
        { status: 403 },
      );
    }
    if (def.type === "image" && Number(params.count ?? 1) > 1 && !planAllows(plan, "batch")) {
      return NextResponse.json(
        { error: "Batch generations require the Plus plan — upgrade to unlock.", upgrade: "plus" },
        { status: 403 },
      );
    }
    if (
      (isUltraResolution(params.resolution as string) ||
        // Seedream/flux/etc. expose 4K through `image_size` (e.g. "auto_4K").
        isUltraResolution(String(params.image_size ?? "").replace(/^auto_/, "")) ||
        (def.type === "image" && ["high", "auto"].includes(String(params.quality ?? "")) && def.falSlug.startsWith("openai/"))) &&
      !planAllows(plan, "4k")
    ) {
      return NextResponse.json(
        { error: "4K / max-quality renders require the Plus plan — upgrade to unlock.", upgrade: "plus" },
        { status: 403 },
      );
    }
  }

  // ---- Per-plan concurrency: how many generations may run AT ONCE (an image
  // batch of N counts as N units). Admins are uncapped for testing.
  if (me?.role !== "admin") {
    const limit = concurrencyLimit(plan);
    const newUnits =
      def.type === "image" && !def.upscaler ? Number(params.count ?? 1) : 1;
    const { data: active } = await admin
      .from("jobs")
      .select("params")
      .eq("user_id", user.id)
      .in("status", ["queued", "processing"])
      // Zombie jobs (poller died, finalize never ran) must not block a user
      // forever — anything older than 30min no longer counts against the cap.
      .gte("created_at", new Date(Date.now() - 30 * 60 * 1000).toISOString());
    const inFlight = (active ?? []).reduce((a: number, j: Record<string, any>) => {
      const c = Number((j.params as Record<string, unknown> | null)?.count);
      return a + (Number.isFinite(c) && c > 0 ? c : 1);
    }, 0);
    if (inFlight + newUnits > limit) {
      const wait = inFlight > 0
        ? ` and ${inFlight === 1 ? "one is" : `${inFlight} are`} still cooking — wait a moment`
        : "";
      // Pitch the tier that actually raises the limit: starter -> Plus (4
      // lanes), plus -> Pro (10 lanes), pro -> nothing to sell.
      const target = plan === "starter" ? "plus" : plan === "plus" ? "pro" : null;
      const tail =
        target === "plus"
          ? " — or upgrade to Plus for 4 parallel lanes"
          : target === "pro"
            ? " — or upgrade to Pro for 10 parallel lanes"
            : "";
      return NextResponse.json(
        {
          error: `Your plan runs up to ${limit} generation${limit === 1 ? "" : "s"} at a time${wait}${tail}.`,
          upgrade: target,
        },
        { status: 429 },
      );
    }
  }

  for (const [key, choices] of restricted) {
    if (choices.length && params[key] !== undefined &&
        !(def.billByReferenceVideo && key === "seconds") &&
        !matchesParameter(key, choices, params[key])) return outsideLimits(key);
  }
  const spec=entry.access?.rates?.[params.resolution+"|"+params.aspect_ratio]??entry.access?.rates?.[String(params.resolution)];
  const cost0 = spec&&!passthrough ? spec.credits*Number(def.type==="video"?params.seconds:params.count??1) : computeCost(
    model,
    {
      ...(params as Parameters<typeof computeCost>[1]),
      // computeCost's audio discount keys off `audio`; the provider param is
      // `generate_audio` — keep charge and preview in lockstep.
      audio: params.generate_audio as boolean | undefined,
    },
    { passthrough, definition: def },
  );

  // Stop before storage, job admission, spend and dispatch. Reference-duration
  // pricing cannot be quoted without a trusted media duration.
  if (def.type==="image" && entry.base_url?.startsWith("https:") && !geminiProtocol(entry.access?.protocol) && !supportedImageParams(params))
    return NextResponse.json({error:"该图片线路仅支持单张 1K，请检查比例与参数。"},{status:400});
  if (body.quoteOnly === true) {
    if (def.billByReferenceVideo || def.upscaler || !Number.isSafeInteger(cost0) || cost0 < 0 || cost0 > 2147483647)
      return NextResponse.json({ error: "暂时无法可靠预估积分，请稍后重试。" }, { status: 422 });
    return NextResponse.json({ credits: cost0, units: def.type === "image" ? params.count : params.seconds });
  }

  // ---- Input references. Never trust a client URL (SSRF): accept only
  //  - a storage PATH the user uploaded (re-signed server-side), or
  //  - the id of the user's OWN succeeded IMAGE job (URL comes from our DB).
  const refs = Array.isArray(body.inputRefs) ? body.inputRefs : [];
  const specInputs = def.videoParams;
  if(entry.access?.protocol && def.type==="video" && refs.some(r=>r.role==="end") && !refs.some(r=>r.role==="start"))
    return NextResponse.json({error:"尾帧必须同时指定首帧"},{status:400});
  if (refs.some(r => (r.role === "start" || r.role === "end") && !specInputs?.refRoles.includes(r.role)))
    return NextResponse.json({error:"该线路不支持所选首帧或尾帧，请改选模型或移除素材。"},{status:400});
  const maxRefs = specInputs ? specInputs.refRoles.filter(r=>r==="start"||r==="end").length +
    (specInputs.maxReferenceImages ?? 0)+(specInputs.maxReferenceVideos ?? 0)+(specInputs.maxReferenceAudios ?? 0)+(specInputs.maxElements ?? 0) : def.upscaler ? maxRefImages(model) : def.imageParams?.maxRefImages ?? 0;
  if (!specInputs && refs.some(r=>r.role != null && r.role !== "reference")) return NextResponse.json({error:"图片模型仅支持普通参考图"},{status:400});
  if (refs.length > maxRefs) {
    return NextResponse.json(
      { error: maxRefs ? `该线路最多支持 ${maxRefs} 张参考图，请移除多余图片。` : "当前线路不支持参考图，请切换模型或移除图片。" },
      { status: 400 },
    );
  }

  // Resolve every ref to a trusted URL + server-derived KIND (never trust the
  // client's kind): upload paths carry the sniffed extension; history jobs
  // carry their type.
  const EXT_KIND: Record<string, RefKind> = {
    png: "image", jpg: "image", webp: "image",
    mp4: "video", mov: "video", webm: "video",
    mp3: "audio", wav: "audio", m4a: "audio",
  };
  let trustedUpscaleSeconds: number | null = null;
  const inputImages: InputImage[] = [];
  for (const ref of refs) {
    const role: RefRole = ref.role ?? "reference";
    let url: string;
    let kind: RefKind;
    if (ref.path && !ref.jobId) {
      const path = ref.path.trim();
      // Reject traversal — startsWith alone lets `${uid}/inputs/../../${victim}`
      // escape the caller's prefix into another user's objects (IDOR).
      if (!isSafeUserPath(path, user.id, "inputs/")) {
        return NextResponse.json({ error: "Invalid input media" }, { status: 400 });
      }
      const ext = path.split(".").pop()?.toLowerCase() ?? "";
      const k = EXT_KIND[ext];
      if (!k) return NextResponse.json({ error: "Unsupported media" }, { status: 400 });
      const signed = await admin.storage
        .from("generations")
        .createSignedUrl(path, 60 * 60);
      if (signed.error || !signed.data) {
        return NextResponse.json({ error: "Input media not found" }, { status: 400 });
      }
      url = signed.data.signedUrl;
      kind = k;
    } else if (ref.jobId && !ref.path) {
      const { data: src } = await admin
        .from("jobs")
        .select("user_id, status, type, output_media_url, params")
        .eq("id", ref.jobId.trim())
        .single();
      if (
        !src ||
        src.user_id !== user.id ||
        src.status !== "succeeded" ||
        !src.output_media_url
      ) {
        return NextResponse.json({ error: "Invalid reference" }, { status: 400 });
      }
      url = src.output_media_url as string;
      kind = src.type === "video" ? "video" : "image";
      // Trusted duration for video-length billing (upscale + motion-control) —
      // never the client's number.
      if ((def.upscaler || def.billByReferenceVideo) && def.type === "video" && src.type === "video") {
        const sp = src.params as Record<string, unknown> | null;
        const srcSecs = Number(sp?.seconds);
        if (Number.isFinite(srcSecs) && srcSecs > 0) trustedUpscaleSeconds = srcSecs;
      }
    } else {
      return NextResponse.json({ error: "Invalid reference" }, { status: 400 });
    }
    inputImages.push({ url, role, kind });
  }

  // Output-follows-clip billing (video upscale + kling motion-control): bill
  // the trusted source duration (or, for uploads where we can't verify, the
  // 30s cap — never the client's unverified `seconds`).
  let cost = cost0;
  if ((def.upscaler || def.billByReferenceVideo) && def.type === "video") {
    const billed = trustedUpscaleSeconds != null
      ? Math.max(1, Math.min(30, Math.ceil(trustedUpscaleSeconds)))
      : 30;
    const allowedSeconds = entry.effectiveLimits?.seconds;
    if (allowedSeconds?.length && !matchesParameter("seconds", allowedSeconds, billed)) return outsideLimits("seconds");
    params.seconds = billed;
    cost = computeCost(
      model,
      { seconds: billed, resolution: params.resolution as string | undefined },
      { passthrough, definition: def },
    );
  }

  // Validate roles/kinds against the model's verified spec.
  if (def.upscaler) {
    const want = def.type === "video" ? "video" : "image";
    if (inputImages.length !== 1 || inputImages[0].kind !== want) {
      return NextResponse.json(
        { error: `Pick one ${want} to upscale` },
        { status: 400 },
      );
    }
  } else if (def.type === "image") {
    if (inputImages.some((r) => r.kind !== "image")) {
      return NextResponse.json(
        { error: `${def.label} accepts image references only` },
        { status: 400 },
      );
    }
  } else {
    const spec = def.videoParams!;
    for (const r of inputImages) {
      if (!spec.refRoles.includes(r.role)) {
        return NextResponse.json(
          { error: `${def.label} doesn't accept "${r.role}" media` },
          { status: 400 },
        );
      }
      if (r.kind !== "image" && r.role !== "reference") {
        return NextResponse.json(
          { error: "Video/audio can only be used as a reference" },
          { status: 400 },
        );
      }
      if (r.role === "element" && r.kind !== "image") {
        return NextResponse.json(
          { error: "Elements must be images" },
          { status: 400 },
        );
      }
      if (r.kind === "video" && (spec.maxReferenceVideos ?? 0) === 0) {
        return NextResponse.json(
          { error: `${def.label} doesn't accept video references` },
          { status: 400 },
        );
      }
      if (r.kind === "audio" && (spec.maxReferenceAudios ?? 0) === 0) {
        return NextResponse.json(
          { error: `${def.label} doesn't accept audio references` },
          { status: 400 },
        );
      }
    }
    const imgs = inputImages.filter((r) => r.kind === "image");
    const vids = inputImages.filter((r) => r.kind === "video");
    const auds = inputImages.filter((r) => r.kind === "audio");
    if (imgs.filter((r) => r.role === "start").length > 1)
      return NextResponse.json({ error: "Only one start frame" }, { status: 400 });
    if (imgs.filter((r) => r.role === "end").length > 1)
      return NextResponse.json({ error: "Only one end frame" }, { status: 400 });
    if (imgs.filter((r) => r.role === "reference").length > (spec.maxReferenceImages ?? 0))
      return NextResponse.json(
        { error: `At most ${spec.maxReferenceImages ?? 0} reference images` },
        { status: 400 },
      );
    const elementCount = imgs.filter((r) => r.role === "element").length;
    if (elementCount > (spec.maxElements ?? 0))
      return NextResponse.json(
        { error: `At most ${spec.maxElements ?? 0} elements` },
        { status: 400 },
      );
    // Kling's elements param lives on the i2v endpoint — a start frame is
    // required alongside them (fal-verified 2026-07-08). Motion-control has
    // its own required-inputs check below.
    if (
      elementCount > 0 &&
      !def.falMotionControl &&
      !imgs.some((r) => r.role === "start")
    )
      return NextResponse.json(
        { error: "Add a start frame to use elements with this model" },
        { status: 400 },
      );
    // Motion-control needs exactly its two anchors: one reference image
    // (start slot) and one motion clip.
    if (def.falMotionControl) {
      if (imgs.filter((r) => r.role === "start").length !== 1 || vids.length !== 1)
        return NextResponse.json(
          { error: "Motion Control needs one reference image and one motion video" },
          { status: 400 },
        );
    }
    if (vids.length > (spec.maxReferenceVideos ?? 0))
      return NextResponse.json(
        { error: `At most ${spec.maxReferenceVideos ?? 0} reference videos` },
        { status: 400 },
      );
    if (auds.length > (spec.maxReferenceAudios ?? 0))
      return NextResponse.json(
        { error: `At most ${spec.maxReferenceAudios ?? 0} audio references` },
        { status: 400 },
      );
    // fal: audio requires at least one image or video reference.
    if (auds.length > 0 && imgs.length === 0 && vids.length === 0)
      return NextResponse.json(
        { error: "Audio references need at least one image or video" },
        { status: 400 },
      );
    // Pure start/end (image-to-video) needs a start frame with an end frame.
    const usesReference =
      inputImages.some((r) => r.role === "reference") ||
      inputImages.some((r) => r.kind !== "image");
    if (
      !usesReference &&
      imgs.some((r) => r.role === "end") &&
      !imgs.some((r) => r.role === "start")
    )
      return NextResponse.json(
        { error: "Add a start frame to use an end frame" },
        { status: 400 },
      );
  }

  // Pre-check balance for a friendly 402 (the spend RPC re-checks atomically).
  const { data: profile } = await admin
    .from("profiles")
    .select("credit_balance")
    .eq("id", user.id)
    .single();
  if (!profile) return NextResponse.json({ error: "Profile not found" }, { status: 400 });

  // Ops circuit breaker: when the provider account is exhausted/locked, pause
  // generation for customers (admins pass through so the owner can test/fix).
  if (me?.role !== "admin") {
    const { data: paused } = await admin
      .from("app_flags")
      .select("value")
      .eq("key", "provider_paused")
      .maybeSingle();
    if (paused) {
      return NextResponse.json(
        {
          error:
            "Generation is briefly paused while we scale capacity — nothing was charged. Try again soon.",
        },
        { status: 503 },
      );
    }
  }

  if (!Number.isSafeInteger(cost) || cost < 0 || cost > 2147483647) {
    return NextResponse.json({ error: "当前参数的积分价格超出范围，请调整参数" }, { status: 400 });
  }
  if (body.expectedCredits !== undefined && body.expectedCredits !== cost) {
    return NextResponse.json({error:"预计积分已变化，请重新确认后再生成。"}, {status:409});
  }
  if (profile.credit_balance < cost) {
    return NextResponse.json(
      { error: "Insufficient credits", need: cost, have: profile.credit_balance },
      { status: 402 },
    );
  }

  const providerName = entry.base_url?.startsWith("https:")
    ? (["127.0.0.1","localhost"].includes(new URL(entry.base_url).hostname) ? "mock" : "openai")
    : mockEnabled() ? "mock" : def.provider;
  let job: JobRow;
  try {
    // Reuse the atomic job insertion and credit transaction for repeated delivery.
    const attempt = request.headers.get("Idempotency-Key");
    const order = await createGenerationJob({
      id: attempt && attempt.length <= 128
        ? createHash("sha256").update(JSON.stringify([user.id,attempt])).digest("hex").slice(0,32)
        : crypto.randomUUID(),
      user_id: user.id,
      type: def.type,
      model,
      provider: providerName,
      connection:entry.access,unitCost:spec?.cost,
      prompt,
      params:entry.access?.protocol ? {...params,outputRule:spec?.width?{width:spec.width,height:spec.height}:{}}:params,
      input_media_url: inputImages[0]?.url ?? null,
      credits_cost: cost,
      description: `${def.type} · ${def.label}`,
    });
    job = order.job;
    if (!order.created) {
      if (job.model !== model || job.prompt !== prompt) return NextResponse.json({error:"Invalid repeated request"},{status:409});
      return NextResponse.json({ jobId: job.id, status: job.status,
        ...(job.status === "failed" && {error: mapProviderError(job.error ?? "Submit failed")}) });
    }
  } catch (error) {
    if (error instanceof Error && error.message === "image_connection_changed") return NextResponse.json({error:"该模型已不可用，请重新选择模型。"},{status:409});
    if (error instanceof Error && error.message === "insufficient_credits") {
      return NextResponse.json({ error: "Insufficient credits" }, { status: 402 });
    }
    console.error("generate: could not create and charge job", error);
    return NextResponse.json({ error: "Could not create job" }, { status: 500 });
  }

  // Concurrency re-check AFTER our own row exists: the pre-check above is
  // check-then-insert (parallel requests can all pass it), so recount with
  // this job included and self-cancel + refund when the cap is exceeded.
  // Worst case two racers both cancel — never an over-provisioned lane.
  if (me?.role !== "admin") {
    const limit = concurrencyLimit(plan);
    const { data: nowActive } = await admin
      .from("jobs")
      .select("params")
      .eq("user_id", user.id)
      .in("status", ["queued", "processing"])
      .gte("created_at", new Date(Date.now() - 30 * 60 * 1000).toISOString());
    const units = (nowActive ?? []).reduce((a: number, j: Record<string, any>) => {
      const c = Number((j.params as Record<string, unknown> | null)?.count);
      return a + (Number.isFinite(c) && c > 0 ? c : 1);
    }, 0);
    if (units > limit) {
      await finalizeFailure(admin, job, "concurrency_limit");
      const target = plan === "starter" ? "plus" : plan === "plus" ? "pro" : null;
      return NextResponse.json(
        {
          error: `Your plan runs up to ${limit} generation${limit === 1 ? "" : "s"} at a time — this one was cancelled and refunded. Try again in a moment${target === "plus" ? ", or upgrade to Plus for 4 parallel lanes" : target === "pro" ? ", or upgrade to Pro for 10 parallel lanes" : ""}.`,
          upgrade: target,
        },
        { status: 429 },
      );
    }
  }

  let receivedImage=false;
  const recordOutcome=async (issue?:string)=>{
    if(!entry.access || !entry.base_url?.startsWith("https:"))return;
    const updated={...entry.access,real:issue?entry.access.real:true,lastIssue:issue,
      tested:!issue && !inputImages.length ? testedCapability(def.type,params) : entry.access.tested};
    await getDb().then(db=>db.query("update app_settings set value=$2,updated_at=now() where key=$1 and value::jsonb=$3::jsonb",
      ["image_access:"+model,JSON.stringify(updated),JSON.stringify(entry.access)]))
      .catch(()=>console.error("生图验证记录写入失败",job.id));
  };
  try {
    const provider = new LocalHttpProvider(entry.base_url, def.type, entry.provider_key, entry.upstream_model, entry.route_id, user.id);
    const submit = await provider.submit({
      model,
      type: def.type,
      prompt,
      params,
      inputImages,
    });

    if (submit.status === "succeeded" && submit.outputUrl) {
      receivedImage=def.type==="image";
      const finished = await finalizeSuccess(
        admin,
        job,
        submit.outputUrls ?? submit.outputUrl,
      );
      if (finished.status==="succeeded") await recordOutcome();else await recordOutcome(finished.error??"原件未通过校验");
      return NextResponse.json({ jobId: job.id, status: finished.status });
    }
    if (submit.status === "failed") {
      const reason = submit.error ?? "Submit failed";
      await finalizeFailure(admin, job, reason);
      return NextResponse.json({
        jobId: job.id,
        status: "failed",
        error: mapProviderError(reason),
      });
    }
    // processing (async — fal / mock video)
    await admin
      .from("jobs")
      .update({ status: "processing", provider_request_id: submit.providerRequestId ?? null })
      .eq("id", job.id)
      .eq("status", "queued");
    return NextResponse.json({ jobId: job.id, status: "processing" });
  } catch (e) {
    const reason = (e as Error).message;
    if(entry.access) await recordOutcome(receivedImage || /图片下载|下载 TokenFree|读取 TokenFree 图片/.test(reason) ? "上游已出图，但平台取图或保存失败，请核对原任务" :
      /401/.test(reason) ? "Key 无效或已失效" : /403/.test(reason) ? "模型或分组无权限" :
      /连接|超时|未确认|HTTP 5/.test(reason) ? "网络错误或请求未确认，请先核对账单" : "接口或返回格式不兼容");
    console.error("generate: provider submit threw", { jobId: job.id, model, reason });
    await finalizeFailure(admin, job, reason);
    return NextResponse.json({
      jobId: job.id,
      status: "failed",
      error: mapProviderError(reason),
    });
  }
}
