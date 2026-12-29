import { Check, X } from "lucide-react";
import { PLANS } from "@/lib/plans";

// Higgsfield-style "Compare features" matrix: what each tier's credits
// actually buy, plus the feature gates. Pure server-safe markup.

const TIERS = ["starter", "plus", "pro"] as const;

function per(credits: number, cost: number): string {
  return Math.floor(credits / cost).toLocaleString();
}

type Row =
  | { label: string; sub?: string; values: [string, string, string] }
  | { label: string; sub?: string; gates: [boolean, boolean, boolean] };

const ROWS: Row[] = [
  {
    label: "Monthly credits",
    values: TIERS.map((t) => PLANS[t].creditsMonthly.toLocaleString()) as [string, string, string],
  },
  {
    label: "Z-Image drafts",
    sub: "1 credit / image",
    values: TIERS.map((t) => `${per(PLANS[t].creditsMonthly, 1)} images`) as [string, string, string],
  },
  {
    label: "Nano Banana 2",
    sub: "11 credits / image",
    values: TIERS.map((t) => `${per(PLANS[t].creditsMonthly, 11)} images`) as [string, string, string],
  },
  {
    label: "FLUX.2 Max",
    sub: "10 credits / image",
    values: TIERS.map((t) => `${per(PLANS[t].creditsMonthly, 10)} images`) as [string, string, string],
  },
  {
    label: "GPT Image 2",
    sub: "25 credits / image",
    values: ["—", `${per(PLANS.plus.creditsMonthly, 25)} images`, `${per(PLANS.pro.creditsMonthly, 25)} images`],
  },
  {
    label: "Kling 3.0 video",
    sub: "120 credits / 5s clip",
    values: ["—", `${per(PLANS.plus.creditsMonthly, 120)} videos`, `${per(PLANS.pro.creditsMonthly, 120)} videos`],
  },
  {
    label: "Seedance 2.0 video",
    sub: "200 credits / 5s · 720p",
    values: ["—", `${per(PLANS.plus.creditsMonthly, 200)} videos`, `${per(PLANS.pro.creditsMonthly, 200)} videos`],
  },
  { label: "All standard image models", gates: [true, true, true] },
  { label: "Video generation (Seedance, Kling)", gates: [false, true, true] },
  { label: "Flows (node workflows + agent)", gates: [false, true, true] },
  { label: "GPT Image 2 + 4K renders", gates: [false, true, true] },
  { label: "Topaz upscale (image + video)", gates: [false, true, true] },
  { label: "Batch generations", gates: [false, true, true] },
  { label: "Credit top-ups", gates: [false, true, true] },
  { label: "Priority queue", gates: [false, false, true] },
];

export function CompareFeatures() {
  return (
    <div className="overflow-x-auto rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)]">
      <table className="w-full min-w-[640px] border-collapse text-left">
        <thead>
          <tr className="border-b border-[var(--line)]">
            <th className="px-5 py-4 text-[12px] font-medium uppercase tracking-wide text-[var(--faint)]">
              Compare features
            </th>
            {TIERS.map((t) => {
              const p = PLANS[t];
              return (
                <th key={t} className="px-4 py-4">
                  <span className="block font-display text-[15px] font-bold">
                    {p.name}
                    {p.highlight && (
                      <span className="ml-1.5 rounded-full bg-[var(--brand)] px-2 py-0.5 align-middle text-[9px] font-semibold uppercase text-[var(--brand-ink)]">
                        Best value
                      </span>
                    )}
                  </span>
                  <span className="text-[12px] font-normal text-[var(--sub)]">
                    <span className="mr-1 text-[var(--faint)] line-through">
                      ${p.monthly.compareAt}
                    </span>
                    <span className="font-semibold text-[var(--brand)]">${p.monthly.amount}</span>
                    /mo
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.label} className="border-b border-[var(--line)] last:border-0">
              <td className="px-5 py-3">
                <span className="block text-[13px] font-medium">{row.label}</span>
                {row.sub && (
                  <span className="block text-[12px] text-[var(--faint)]">{row.sub}</span>
                )}
              </td>
              {"values" in row
                ? row.values.map((v, i) => (
                    <td key={i} className="px-4 py-3 text-[13px] text-[var(--sub)]">
                      {v === "—" ? <X className="size-4 text-[var(--faint)]" /> : v}
                    </td>
                  ))
                : row.gates.map((g, i) => (
                    <td key={i} className="px-4 py-3">
                      {g ? (
                        <Check className="size-4 text-[var(--positive)]" />
                      ) : (
                        <X className="size-4 text-[var(--faint)]" />
                      )}
                    </td>
                  ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
