// Client-safe plan/top-up marketing config + tier entitlements (NO stripe
// import — the server-side Stripe client lives in lib/billing.ts).
//
// Margin model (2026-07-03 fal pricing, worst-case credit cost-basis ≈ $0.009
// after the per-model markup in lib/models.ts creditsPerUnit):
//   starter  $9 / 400 cr  = $0.0225/cr → ~54% gross (image-only tier)
//   plus    $29 / 1800 cr = $0.0161/cr → ~40% gross
//   pro     $79 / 5500 cr = $0.0144/cr → ~34% gross
//   top-ups $0.0153–0.020/cr → 38–52% gross
// All post-Stripe (2.9% + $0.30) at these price points. Breakage adds on top.
// Annual = ~20% off monthly, same monthly credit grant.
//
// NOTE fal billing reality (verified 2026-07-03): 5xx failures are never
// billed by fal, but 422-class failures (content filter, no_media_generated)
// MAY bill GPU time — so we refund users on failure as product behavior but
// never promise "failed runs are free" in marketing.

export type PlanKey = "starter" | "plus" | "pro";
export type Interval = "monthly" | "annual";
export type PackKey = "small" | "medium" | "large";

export const PLANS: Record<
  PlanKey,
  {
    name: string;
    creditsMonthly: number;
    monthly: { amount: number; compareAt: number }; // USD
    annual: { amount: number; compareAt: number }; // USD per year
    blurb: string;
    features: string[];
    excluded: string[]; // shown crossed out, Higgsfield-style
    badge?: string;
    highlight?: boolean;
  }
> = {
  starter: {
    name: "Starter",
    creditsMonthly: 400,
    monthly: { amount: 9, compareAt: 15 },
    annual: { amount: 86, compareAt: 144 },
    blurb: "Taste the studio — images only",
    badge: "Special offer",
    features: [
      "400 fresh credits every month",
      "≈ 36 Nano Banana 2 images",
      "All standard image models",
      "1 generation at a time",
      "Real cost shown before every spend",
      "Gallery + history included",
    ],
    excluded: [
      "Video generation",
      "GPT Image 2 + 4K renders",
      "Upscale & batch",
      "Credit top-ups",
    ],
  },
  plus: {
    name: "Plus",
    creditsMonthly: 1800,
    monthly: { amount: 29, compareAt: 45 },
    annual: { amount: 278, compareAt: 468 },
    blurb: "The full studio — video unlocked",
    badge: "Best value",
    highlight: true,
    features: [
      "1,800 fresh credits every month",
      "≈ 9 cinematic videos or 160 images",
      "ALL video models (Seedance, Kling)",
      // Film Studio + UGC Lab are parked for launch (lib/config COMING_SOON) —
      // never sell a plan on a feature the buyer cannot open.
      "Flows — node workflows + AI agent",
      "GPT Image 2 + 4K renders",
      "Upscale (Topaz) + batch generations",
      "Up to 4 generations running at once",
      "Credit top-ups unlocked",
    ],
    excluded: ["Priority queue"],
  },
  pro: {
    name: "Pro",
    creditsMonthly: 5500,
    monthly: { amount: 79, compareAt: 129 },
    annual: { amount: 758, compareAt: 1260 },
    blurb: "For serious volume",
    badge: "Creators' pick",
    features: [
      "5,500 fresh credits every month",
      "≈ 27 cinematic videos or 500 images",
      "Everything in Plus",
      "Up to 10 generations running at once",
      "Priority queue",
      "Best per-credit rate",
      "Early access to new models",
    ],
    excluded: [],
  },
};

// Credits DO NOT EXPIRE (product decision — consumer-friendly, reinforces the
// "upfront, no dark patterns" brand). The old freshness sweep is disabled in
// app/api/cron/expire-credits. Published $/credit peg for the transparency
// pitch: 1 credit = $0.01 (USD_PER_CREDIT in lib/config).

export const TOPUPS: Record<
  PackKey,
  { name: string; credits: number; amount: number; compareAt: number; badge?: string }
> = {
  small: { name: "450 credits", credits: 450, amount: 9, compareAt: 14 },
  medium: {
    name: "1,100 credits",
    credits: 1100,
    amount: 19,
    compareAt: 29,
    badge: "Most popular",
  },
  large: {
    name: "3,200 credits",
    credits: 3200,
    amount: 49,
    compareAt: 79,
    badge: "Best value",
  },
};

// ---- Tier entitlements ----------------------------------------------------
// Starter = standard image models only. Plus unlocks the heavy compute.
// Server enforcement: /api/generate + /api/billing/checkout. UI shows locked
// states that deep-link to /plans.

export type GateFeature =
  | "video"
  | "gpt-image"
  | "4k"
  | "upscale"
  | "batch"
  | "topups";

const PLAN_RANK: Record<string, number> = { starter: 0, plus: 1, pro: 2 };

// Minimum rank per gated feature (all Plus today; Pro-only gates are a
// one-line change here).
const FEATURE_MIN_RANK: Record<GateFeature, number> = {
  video: 1,
  "gpt-image": 1,
  "4k": 1,
  upscale: 1,
  batch: 1,
  topups: 1,
};

export const GATE_LABEL: Record<GateFeature, string> = {
  video: "Video generation",
  "gpt-image": "GPT Image 2",
  "4k": "4K renders",
  upscale: "Upscale",
  batch: "Batch generations",
  topups: "Credit top-ups",
};

export function planRank(plan: string | null | undefined): number {
  if (!plan) return -1;
  return PLAN_RANK[plan] ?? -1;
}

export function planAllows(
  plan: string | null | undefined,
  feature: GateFeature,
): boolean {
  return planRank(plan) >= FEATURE_MIN_RANK[feature];
}

// How many generations may run AT ONCE (in-flight jobs; an image batch of N
// counts as N). Enforced server-side in /api/generate.
const PLAN_CONCURRENCY: Record<string, number> = { starter: 1, plus: 4, pro: 10 };

export function concurrencyLimit(plan: string | null | undefined): number {
  if (!plan) return 1;
  return PLAN_CONCURRENCY[plan] ?? 1;
}

// Which gate (if any) a model itself sits behind. Video models and GPT Image
// are Plus+; upscalers are Plus+; other image models are open to every plan.
export function modelGate(def: {
  type: string;
  upscaler?: boolean;
  falSlug: string;
}): GateFeature | null {
  if (def.upscaler) return "upscale";
  if (def.type === "video") return "video";
  if (def.falSlug.startsWith("openai/")) return "gpt-image";
  return null;
}

// 4K-tier resolution values (nano-style "4K", generic "4k").
export function isUltraResolution(v: string | undefined | null): boolean {
  return v === "4K" || v === "4k";
}

// ---- FREE TIER -----------------------------------------------------------
// Every new signup starts here (plan='free') with FREE_GRANT_CREDITS. It's a
// taste of the product: IMAGES ONLY — a subset of image models at the lowest
// quality, no video/batch/4K/upscale/top-ups. Everything else shows locked in
// the UI and deep-links to /plans. Server-enforced in /api/generate.
export const FREE_GRANT_CREDITS = 50;

// Image models a free user may NOT use (premium tier — upgrade to unlock).
export const FREE_IMAGE_BLOCKED = new Set<string>([
  "gpt-image-2",
  "nano-banana-pro",
  "nano-banana-2",
]);

// Free tier = any non-paid state (no Stripe sub / comp): plan null, 'free', or
// anything not starter/plus/pro. Paid plans (rank >= 0) are never "free".
export function isFreeTier(plan: string | null | undefined): boolean {
  return planRank(plan) < 0;
}

// Which models a free user may run at all. Images only: upscalers and every
// video model are paid; images minus the premium set are open.
export function freeModelAllowed(
  modelKey: string,
  def: { type: string; upscaler?: boolean },
): boolean {
  if (def.upscaler) return false;
  if (def.type === "video") return false;
  return !FREE_IMAGE_BLOCKED.has(modelKey);
}

// The single cheapest tier value for a resolution/quality/image_size option set
// (free users are capped here). Uses the model's cost multipliers when present,
// else the first option.
export function cheapestTier(
  options: readonly string[] | undefined,
  multipliers: Record<string, number> | undefined,
): string | undefined {
  if (!options || options.length === 0) return undefined;
  if (!multipliers) return options[0];
  let best = options[0];
  let bestM = multipliers[best] ?? 1;
  for (const o of options) {
    const m = multipliers[o] ?? 1;
    if (m < bestM) {
      best = o;
      bestM = m;
    }
  }
  return best;
}
