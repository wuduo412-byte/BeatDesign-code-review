// Single source of truth for app identity + alpha economics.
// TODO: pick the final name (Vyne / Reelo / Lumio / Castr) and change APP_NAME here only.
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "AI 创作平台";

export const APP_DESCRIPTION =
  "Generate images and video from a single prompt — with the cost shown before you spend.";

export const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

// --- Alpha economics (mock credits) ---
// Starting grant given to each new user (plan §2.3).
export const ALPHA_GRANT_CREDITS = 1000;
// Mock conversion used only for the "~$Y" cost hint. 1 credit ≈ $0.01 (5 credits ≈ $0.05).
export const USD_PER_CREDIT = 0.01;

// --- Launch flags ---
// Features that ship in the codebase but are NOT part of the public launch.
// They stay fully built; the nav badges them "Soon" and their routes redirect,
// so no customer can reach a half-finished surface or buy a plan expecting it.
// Flip to false to launch a feature — nav, routes and marketing copy all read
// from here, so there is exactly one switch per feature.
export const COMING_SOON = {
  film: true, // Film Studio  (/film)
  ugc: true, // UGC Lab      (/ugc)
} as const;

// The free tier exists in code (lib/plans + /api/generate enforcement) but is
// hidden from every customer surface for launch: /plans shows Starter/Plus/Pro
// only and the landing sells the paid entry point. Existing free accounts keep
// working; nothing new routes into it. Flip to true to re-open the funnel.
export const FREE_TIER_PUBLIC = false;

// Retail markup applied to per-generation credit costs for regular users.
// creditsPerUnit in lib/models.ts is calibrated to RAW fal cost, so this knob is
// the business margin at spend time (bundle pricing adds margin on top — see
// docs/BILLING.md). 1.0 = pass-through for everyone today; raise deliberately.
// Admins with the pass-through toggle on always pay raw cost.
export const CREDIT_RETAIL_MARKUP = 1.0;
