"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Coins, Sparkles, X } from "lucide-react";
import { PLANS, TOPUPS } from "@/lib/plans";

// Marketing upsell popups, tiered to what actually helps the user:
//   starter hitting a limit  -> Plus pitch
//   plus hitting a limit     -> Pro pitch
//   anyone out of credits    -> top-up packs (starter gets the Plus pitch,
//                               since top-ups unlock at Plus)
export type Upsell = { target: "plus" | "pro" | "topup"; message: string };

// Map a failed /api/generate (or checkout) response to the right popup.
// Server sends `upgrade: "plus" | "pro"` (legacy `true` = "plus"); a 402 is
// an out-of-credits signal regardless of body shape.
export function upsellFrom(
  status: number,
  data: { error?: string; upgrade?: string | boolean },
  plan: string | null | undefined,
): Upsell | null {
  if (status === 402) {
    return plan === "starter"
      ? {
          target: "plus",
          message:
            "You're out of credits. Plus drops 1,800 fresh credits every month — and unlocks instant top-up packs.",
        }
      : {
          target: "topup",
          message: "You're out of credits — grab a pack and it lands in your balance instantly.",
        };
  }
  const t = data.upgrade === true ? "plus" : data.upgrade;
  if (t === "plus" || t === "pro") {
    return { target: t, message: data.error ?? "Upgrade to unlock this." };
  }
  return null;
}

export function UpgradeModal({
  upsell,
  onClose,
}: {
  upsell: Upsell;
  onClose: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const plus = PLANS.plus;
  const pro = PLANS.pro;
  const { target, message } = upsell;

  const overline =
    target === "plus" ? "Included with Plus" : target === "pro" ? "Included with Pro" : "Refuel";
  const title =
    target === "plus" ? "Unlock more with Plus" : target === "pro" ? "Go Pro" : "Out of credits";
  const bullets =
    target === "plus"
      ? plus.features.slice(2, 7)
      : target === "pro"
        ? pro.features.slice(2, 6)
        : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <button data-glass-action="frost"
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />
      <div className="relative w-full max-w-[440px] overflow-hidden rounded-[20px] border border-[var(--line-strong)] bg-[var(--card)] p-6 shadow-2xl">
        <button data-glass-action="frost"
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 grid size-8 place-items-center rounded-full border border-[var(--line-strong)] text-[var(--sub)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
        >
          <X className="size-4" />
        </button>
        <p className="hs-overline text-[var(--brand)]">{overline}</p>
        <h2 className="mt-2 font-display text-[24px] font-black uppercase leading-tight tracking-[-0.01em]">
          {title}
        </h2>
        <p className="mt-2 text-[14px] leading-relaxed text-[var(--sub)]">{message}</p>

        {bullets.length > 0 && (
          <ul className="mt-4 space-y-1.5 text-[13px] text-[var(--sub)]">
            {bullets.map((f) => (
              <li key={f} className="flex items-start gap-2">
                <Sparkles className="mt-0.5 size-3.5 shrink-0 text-[var(--brand)]" />
                {f}
              </li>
            ))}
          </ul>
        )}

        {target === "topup" && (
          <div className="mt-4 space-y-1.5">
            {Object.values(TOPUPS).map((t) => (
              <div
                key={t.name}
                className="flex items-center justify-between rounded-[12px] border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-[13px]"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <Coins className="size-3.5 text-[var(--brand)]" />
                  {t.name}
                  {t.badge && (
                    <span className="rounded-full bg-[var(--brand)]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--brand)]">
                      {t.badge}
                    </span>
                  )}
                </span>
                <span className="font-display font-extrabold">
                  <span className="mr-1.5 text-[12px] font-semibold text-[var(--faint)] line-through">
                    ${t.compareAt}
                  </span>
                  ${t.amount}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          {target === "topup" ? (
            <Link
              href="/plans#topups"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-5 py-3 text-[14px] font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)]"
            >
              <Coins className="size-4" />
              Get credits — instant delivery
            </Link>
          ) : target === "pro" ? (
            <Link
              href="/plans"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-5 py-3 text-[14px] font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)]"
            >
              Upgrade to Pro ·{" "}
              <span className="line-through opacity-60">${pro.monthly.compareAt}</span> $
              {pro.monthly.amount}/mo
            </Link>
          ) : (
            <Link
              href="/plans"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-5 py-3 text-[14px] font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)]"
            >
              Unlock with Plus ·{" "}
              <span className="line-through opacity-60">${plus.monthly.compareAt}</span> $
              {plus.monthly.amount}/mo
            </Link>
          )}
          <button data-glass-action="frost"
            type="button"
            onClick={onClose}
            className="rounded-full border border-[var(--line-strong)] px-4 py-3 text-[13.5px] font-medium text-[var(--sub)] transition-colors hover:text-[var(--ink)]"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
