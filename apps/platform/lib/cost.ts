import { MODELS, modelDef, type ModelKey, type ModelDef } from "@/lib/models";
import { CREDIT_RETAIL_MARKUP, USD_PER_CREDIT } from "@/lib/config";

export interface CostParams {
  count?: number; // images (batch)
  seconds?: number; // video duration
  resolution?: string; // nano 0.5K–4K / seedance 480p–1080p
  quality?: string; // gpt-image auto/low/medium/high
  audio?: boolean; // video audio toggle (kling: audio-off is cheaper)
}

// Interpret decimal model constants as exact fractions before computing the billed credits.
function decimalRatio(value: number): readonly [bigint, bigint] {
  const [mantissa, exponent = "0"] = String(value).toLowerCase().split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  const scale = fraction.length - parseInt(exponent, 10);
  const digits = BigInt(whole + fraction);
  return scale >= 0
    ? [digits, BigInt(10) ** BigInt(scale)]
    : [digits * BigInt(10) ** BigInt(-scale), BigInt(1)];
}

function ceilCredits(factors: readonly number[], divisor = 1) {
  if (factors.some((factor) => !Number.isFinite(factor) || factor < 0) || divisor <= 0) {
    throw new RangeError("Invalid credit calculation");
  }
  const [denominator, numerator] = decimalRatio(divisor);
  let top = numerator;
  let bottom = denominator;
  for (const factor of factors) {
    const [part, scale] = decimalRatio(factor);
    top *= part;
    bottom *= scale;
  }
  return Number((top + bottom - BigInt(1)) / bottom);
}

// Cost in credits for a generation. The UI shows this BEFORE generating
// (core differentiator: credit transparency). Server recomputes — never trust
// a client-sent cost. `passthrough` (admin toggle) skips the retail markup and
// charges raw fal-cost credits.
export function computeCost(
  model: ModelKey,
  params: CostParams = {},
  opts?: { passthrough?: boolean; definition?: ModelDef },
): number {
  if (!opts?.definition && !MODELS[model]) throw new Error(`Unknown model: ${model}`);
  const def = opts?.definition ?? modelDef(model);

  const tier = params.resolution ?? params.quality;
  const multiplier =
    (tier != null ? def.costMultipliers?.[tier] : undefined) ?? 1;

  const units =
    def.unit === "image" ? (params.count ?? 1) : (params.seconds ?? 0);

  const audioFactor =
    params.audio === false && def.videoParams?.audioOffCostFactor != null
      ? def.videoParams.audioOffCostFactor
      : 1;

  // Admin pass-through: charge/display the TRUE fal cost (rawUsdPerUnit),
  // not the marked-up credit calibration.
  if (opts?.passthrough && def.rawUsdPerUnit != null) {
    return ceilCredits([def.rawUsdPerUnit, units, multiplier, audioFactor], USD_PER_CREDIT);
  }

  const markup = opts?.passthrough ? 1 : CREDIT_RETAIL_MARKUP;
  return ceilCredits([def.creditsPerUnit, units, multiplier, audioFactor, markup]);
}

// Marketing strike-through price: every generation shows a higher "original"
// cost (~30% up, Higgsfield-style — their 45-cr shot is struck at 60). Rounded
// to a clean number so it reads like a real list price; never charged.
export function compareAtCredits(cost: number): number {
  if (cost <= 0) return 0;
  const scaled = BigInt(cost) * BigInt(134);
  const step = scaled >= BigInt(20000) ? 10 : 5;
  const unit = BigInt(100 * step);
  let v = Number((scaled + unit / BigInt(2)) / unit) * step;
  if (v <= cost) v = cost + step; // always visibly higher than the real price
  return v;
}

export function formatUsd(credits: number): string {
  const [rate, divisor] = decimalRatio(USD_PER_CREDIT);
  const minor = BigInt(credits) * rate * BigInt(100) / divisor;
  return "$" + String(minor / BigInt(100)) + "." + String(minor % BigInt(100)).padStart(2, "0");
}
