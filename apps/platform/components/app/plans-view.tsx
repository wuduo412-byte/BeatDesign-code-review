"use client";

import { clientErrorMessage, readJson } from "@/lib/client-api";
import { CompareFeatures } from "@/components/app/compare-features";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Clock, Loader2, Lock, X, Zap } from "lucide-react";
import { FREE_TIER_PUBLIC } from "@/lib/config";
import {
  FREE_GRANT_CREDITS,
  isFreeTier,
  PLANS,
  TOPUPS,
  planAllows,
  type Interval,
  type PackKey,
  type PlanKey,
} from "@/lib/plans";
import { AuthModal } from "@/components/app/auth-modal";

// Free-card marketing copy (entitlements enforced in lib/plans + /api/generate).
const FREE_FEATURES = [
  `${FREE_GRANT_CREDITS} credits on signup`,
  "Standard image models",
  "Base quality renders",
  "1 generation at a time",
  "Real cost shown before every spend",
];
const FREE_EXCLUDED = [
  "Video, Film Studio & UGC Lab",
  "GPT Image 2 + Nano Banana",
  "4K, batch, upscale & top-ups",
];

const FAQ: Array<[string, string]> = [
  [
    "What exactly is a credit?",
    "Credits are the app's single currency. Every model shows its exact credit cost before you generate — an image runs about 1–25 credits, a second of video roughly 16–90 depending on the model and quality. The price you see is the price you pay, and bigger plans bring the cost per credit down.",
  ],
  [
    "Do unused credits roll over — or expire?",
    "Credits never expire. They stack in one balance and stay yours for as long as your account is active — a new drop lands every month, and nothing you've paid for is ever taken away.",
  ],
  [
    "How many generations can run at once?",
    "Starter runs one at a time. Plus keeps up to 4 generations cooking in parallel; Pro runs up to 10 — perfect for batch-testing hooks and variants.",
  ],
  [
    "What happens when a generation fails?",
    "We automatically return credits for failed or rejected runs, so you get the credits back for generations that don't complete.",
  ],
  [
    "Can I cancel anytime?",
    "Yes — Manage subscription opens the Stripe portal where you can cancel with one click. Your plan stays active until the end of the paid period.",
  ],
  [
    "Which models are included?",
    "Starter includes all standard image models. Plus and Pro unlock everything — GPT Image 2, 4K renders, every video model (Seedance 2.0, Kling 3.0), Flows and Topaz upscaling — with more added constantly.",
  ],
  [
    "What if I run out of credits mid-month?",
    "Plus and Pro members can top up anytime — packs start at $9 and land in your balance instantly after checkout.",
  ],
];

function useCountdown() {
  const [left, setLeft] = useState("");
  useEffect(() => {
    function tick() {
      const now = new Date();
      const end = new Date(now);
      end.setHours(23, 59, 59, 999);
      const ms = end.getTime() - now.getTime();
      const h = Math.floor(ms / 3_600_000);
      const m = Math.floor((ms % 3_600_000) / 60_000);
      const s = Math.floor((ms % 60_000) / 1000);
      setLeft(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`);
    }
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  return left;
}

export function PlansView({
  authed,
  currentPlan = null,
  cancelsAt = null,
}: {
  authed: boolean;
  currentPlan?: string | null;
  cancelsAt?: string | null;
}) {
  const router = useRouter();
  const [interval, setInterval_] = useState<Interval>("monthly");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const countdown = useCountdown();

  // Checkout intent: a signed-out visitor who clicks a plan signs up first,
  // lands back on /plans, and their checkout resumes automatically.
  const INTENT_KEY = "appname.checkout.intent";
  useEffect(() => {
    if (!authed) return;
    try {
      const raw = localStorage.getItem(INTENT_KEY);
      if (!raw) return;
      localStorage.removeItem(INTENT_KEY);
      const intent = JSON.parse(raw) as {
        body?: { plan?: PlanKey; interval?: Interval; pack?: PackKey };
        key?: string;
        ts?: number;
      };
      if (intent.body && intent.key && Date.now() - (intent.ts ?? 0) < 30 * 60 * 1000) {
        void buy(intent.body, intent.key);
      }
    } catch {
      /* corrupt intent — ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed]);

  async function buy(body: { plan?: PlanKey; interval?: Interval; pack?: PackKey }, key: string) {
    if (!authed) {
      try {
        localStorage.setItem(INTENT_KEY, JSON.stringify({ body, key, ts: Date.now() }));
      } catch {
        /* storage full — proceed without resume */
      }
      setAuthOpen(true);
      return;
    }
    setError(null);
    setBusy(key);
    try {
      const r = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await readJson(r);
      if (!r.ok || !d.url) throw new Error(d.error ?? "Could not start checkout");
      window.location.href = d.url;
    } catch (e) {
      setError(clientErrorMessage(e));
      setBusy(null);
    }
  }

  const pct = (a: number, b: number) => Math.round((1 - a / b) * 100);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-12">
      {authOpen && <AuthModal next="/plans" onClose={() => setAuthOpen(false)} />}
      {/* Header + urgency */}
      <div className="text-center">
        <h1 className="font-display text-[34px] font-extrabold uppercase tracking-[-0.01em]">
          Plans for every workflow
        </h1>
        <p className="mt-2 text-[15px] text-[var(--sub)]">
          Transparent credits. The real cost of every generation, shown upfront.
        </p>
        <div className="mx-auto mt-4 inline-flex items-center gap-2 rounded-full border border-[var(--brand)]/30 bg-[var(--brand)]/10 px-4 py-1.5 text-[13px] font-medium text-[var(--brand)]">
          <Clock className="size-3.5" />
          Launch pricing — up to 40% off ends in {countdown || "…"}
        </div>

        {/* Interval toggle */}
        <div className="mx-auto mt-6 inline-flex items-center rounded-full bg-[var(--segmented-track)] p-1">
          {(["monthly", "annual"] as const).map((iv) => (
            <button data-glass-action="segment" aria-pressed={interval===iv}
              key={iv}
              type="button"
              onClick={() => setInterval_(iv)}
              className={[
                "rounded-full px-4 py-1.5 text-[13px] font-medium capitalize transition-colors",
                interval === iv
                  ? "bg-[var(--segmented-thumb)] text-[var(--ink)] shadow-[0_1px_3px_rgba(0,0,0,0.15)]"
                  : "text-[var(--sub)]",
              ].join(" ")}
            >
              {iv}
              {iv === "annual" && (
                <span className="ml-1.5 rounded-full bg-[var(--positive)]/15 px-1.5 py-0.5 text-[11px] font-semibold text-[var(--positive)]">
                  −20%
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className="mx-auto rounded-[var(--r-control)] border border-[var(--destructive)]/30 bg-[var(--destructive)]/5 px-4 py-2.5 text-[13px] text-[var(--destructive)]">
          {error}
        </p>
      )}

      {/* Plan cards */}
      <div
        className={
          "grid grid-cols-1 gap-5 " +
          (FREE_TIER_PUBLIC ? "md:grid-cols-2 xl:grid-cols-4" : "md:grid-cols-3")
        }
      >
        {/* Free tier — hidden for launch (lib/config FREE_TIER_PUBLIC). The code
            path stays live so existing free accounts keep working. */}
        {FREE_TIER_PUBLIC &&
        (() => {
          const onFree = authed && isFreeTier(currentPlan);
          return (
            <div
              className={[
                "relative flex flex-col rounded-[var(--r-card)] border bg-[var(--card)] p-6",
                onFree
                  ? "border-[var(--positive)] ring-2 ring-[var(--positive)]/40"
                  : "border-[var(--line)]",
              ].join(" ")}
              style={{ boxShadow: "var(--shadow)" }}
            >
              {onFree && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[var(--positive)] px-3 py-0.5 text-[12px] font-semibold text-[var(--positive-ink)]">
                  Your plan
                </span>
              )}
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[18px] font-extrabold uppercase">Free</h2>
              </div>
              <p className="mt-0.5 text-[13px] text-[var(--sub)]">
                Try the studio — no card required
              </p>
              <div className="mt-4 flex items-baseline gap-2">
                <span className="font-display text-[34px] font-extrabold uppercase tracking-[-0.01em]">
                  $0
                </span>
              </div>
              <p className="mt-1 flex items-center gap-1.5 font-display text-[13px] font-extrabold uppercase text-[var(--brand)]">
                <Zap className="size-3.5" />
                {FREE_GRANT_CREDITS} credits included
              </p>
              <ul className="mt-5 flex flex-col gap-2.5 text-[13px] text-[var(--sub)]">
                {FREE_FEATURES.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[var(--positive)]" />
                    {f}
                  </li>
                ))}
                {FREE_EXCLUDED.map((f) => (
                  <li key={f} className="flex items-start gap-2 opacity-60">
                    <X className="mt-0.5 size-4 shrink-0 text-[var(--faint)]" />
                    <span className="line-through">{f}</span>
                  </li>
                ))}
              </ul>
              {onFree ? (
                <a
                  href="/image"
                  className="mt-auto inline-flex w-full items-center justify-center gap-2 rounded-full border border-[var(--positive)]/50 bg-[var(--positive)]/10 px-6 py-2.5 text-[14px] font-medium text-[var(--positive)]"
                >
                  <Check className="size-4" />
                  Start creating
                </a>
              ) : authed ? (
                <p className="mt-auto pt-6 text-center text-[12px] text-[var(--faint)]">
                  Every account starts here
                </p>
              ) : (
                <button data-glass-action="solid"
                  type="button"
                  onClick={() => setAuthOpen(true)}
                  className="mt-auto inline-flex w-full items-center justify-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-6 py-2.5 text-[14px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--inset)]"
                >
                  Start for free
                </button>
              )}
            </div>
          );
        })()}
        {(Object.keys(PLANS) as PlanKey[]).map((key) => {
          const p = PLANS[key];
          const price = interval === "monthly" ? p.monthly : p.annual;
          const per = interval === "monthly" ? "/mo" : "/yr";
          const discount = pct(price.amount, price.compareAt);
          const isCurrent = currentPlan === key;
          return (
            <div
              key={key}
              className={[
                "relative flex flex-col rounded-[var(--r-card)] border bg-[var(--card)] p-6",
                isCurrent
                  ? "border-[var(--positive)] ring-2 ring-[var(--positive)]/40"
                  : p.highlight
                    ? "border-[var(--brand)] ring-2 ring-[var(--brand)]/40"
                    : "border-[var(--line)]",
              ].join(" ")}
              style={{ boxShadow: "var(--shadow)" }}
            >
              {isCurrent ? (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-[var(--positive)] px-3 py-0.5 text-[12px] font-semibold text-[var(--positive-ink)]">
                  {cancelsAt ? "Current · cancelled" : "Your plan"}
                </span>
              ) : (
                p.badge && (
                  <span
                    className={[
                      "absolute -top-3 left-1/2 -translate-x-1/2 rounded-full px-3 py-0.5 text-[12px] font-semibold",
                      p.highlight
                        ? "bg-[var(--brand)] text-[var(--brand-ink)]"
                        : "bg-[var(--destructive)] text-white",
                    ].join(" ")}
                  >
                    {p.badge}
                  </span>
                )
              )}
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[18px] font-extrabold uppercase">{p.name}</h2>
                <span className="rounded-full bg-[var(--positive)]/15 px-2 py-0.5 text-[12px] font-bold text-[var(--positive)]">
                  −{discount}%
                </span>
              </div>
              <p className="mt-0.5 text-[13px] text-[var(--sub)]">{p.blurb}</p>

              <div className="mt-4 flex items-baseline gap-2">
                <span className="text-[15px] text-[var(--faint)] line-through">
                  ${price.compareAt}
                </span>
                <span className="font-display text-[34px] font-extrabold uppercase tracking-[-0.01em]">
                  ${price.amount}
                </span>
                <span className="text-[13px] text-[var(--sub)]">{per}</span>
              </div>
              <p className="mt-1 flex items-center gap-1.5 font-display text-[13px] font-extrabold uppercase text-[var(--brand)]">
                <Zap className="size-3.5" />
                {p.creditsMonthly.toLocaleString()} credits / month
              </p>

              <ul className="mt-5 flex flex-col gap-2.5 text-[13px] text-[var(--sub)]">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[var(--positive)]" />
                    {f}
                  </li>
                ))}
                {p.excluded.map((f) => (
                  <li key={f} className="flex items-start gap-2 opacity-60">
                    <X className="mt-0.5 size-4 shrink-0 text-[var(--faint)]" />
                    <span className="line-through">{f}</span>
                  </li>
                ))}
              </ul>

              {isCurrent ? (
                <a
                  href="/api/billing/portal"
                  className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full border border-[var(--positive)]/50 bg-[var(--positive)]/10 px-6 py-2.5 text-[14px] font-medium text-[var(--positive)]"
                >
                  <Check className="size-4" />
                  {cancelsAt
                    ? `Ends ${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(cancelsAt))} · manage`
                    : "Current plan · manage"}
                </a>
              ) : (
                <button data-glass-action="solid"
                  type="button"
                  disabled={busy !== null}
                  onClick={() => buy({ plan: key, interval }, key)}
                  className={[
                    "mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full px-6 py-2.5 text-[14px] font-medium transition-colors disabled:opacity-60",
                    p.highlight && !currentPlan
                      ? "bg-[var(--brand)] text-[var(--brand-ink)] hover:bg-[var(--brand-press)]"
                      : "border border-[var(--line-strong)] bg-[var(--card)] text-[var(--ink)] hover:bg-[var(--inset)]",
                  ].join(" ")}
                >
                  {busy === key && <Loader2 className="size-4 animate-spin" />}
                  {currentPlan ? `Switch to ${p.name}` : `Get ${p.name}`}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Top-ups */}
      <section id="topups" className="scroll-mt-24">
        <div className="mb-4 text-center">
          <h2 className="font-display text-[22px] font-extrabold uppercase tracking-[-0.01em]">
            Top up credits
          </h2>
          <p className="mt-1 text-[14px] text-[var(--sub)]">
            One-time packs. Instant delivery. Credits never expire.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {(Object.keys(TOPUPS) as PackKey[]).map((key) => {
            const t = TOPUPS[key];
            const discount = pct(t.amount, t.compareAt);
            const topupsLocked = !planAllows(currentPlan, "topups");
            return (
              <div
                key={key}
                className="relative flex flex-col items-center rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)] p-5 text-center"
              >
                {t.badge && (
                  <span className="absolute -top-2.5 rounded-full bg-[var(--brand)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--brand-ink)]">
                    {t.badge}
                  </span>
                )}
                <p className="font-display text-[20px] font-extrabold uppercase">{t.name}</p>
                <p className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-[13px] text-[var(--faint)] line-through">
                    ${t.compareAt}
                  </span>
                  <span className="text-[22px] font-bold">${t.amount}</span>
                  <span className="rounded-full bg-[var(--positive)]/15 px-1.5 py-0.5 text-[11px] font-bold text-[var(--positive)]">
                    −{discount}%
                  </span>
                </p>
                {topupsLocked ? (
                  <a
                    href="/plans"
                    className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-[var(--brand)]/15 px-5 py-2 text-[13px] font-semibold text-[var(--brand)] ring-1 ring-[var(--brand)]/30"
                  >
                    <Lock className="size-3.5" />
                    Plus &amp; Pro only
                  </a>
                ) : (
                  <button data-glass-action="solid"
                    type="button"
                    disabled={busy !== null}
                    onClick={() => buy({ pack: key }, `pack-${key}`)}
                    className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-5 py-2 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--inset)] disabled:opacity-60"
                  >
                    {busy === `pack-${key}` && <Loader2 className="size-3.5 animate-spin" />}
                    Buy pack
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Compare features */}
      <section>
        <h2 className="mb-4 text-center font-display text-[22px] font-extrabold uppercase tracking-[-0.01em]">
          Compare features
        </h2>
        <p className="mb-5 text-center text-[13px] text-[var(--sub)]">
          See exactly what your credits buy on every tier.
        </p>
        <CompareFeatures />
      </section>

      {/* FAQ */}
      <section>
        <h2 className="mb-4 text-center font-display text-[22px] font-extrabold uppercase tracking-[-0.01em]">
          Frequently asked questions
        </h2>
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-2.5">
          {FAQ.map(([q, a]) => (
            <details
              key={q}
              className="group rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)] px-5 py-4"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[14px] font-medium text-[var(--ink)]">
                {q}
                <ChevronDown className="size-4 shrink-0 text-[var(--faint)] transition-transform group-open:rotate-180" />
              </summary>
              <p className="mt-2.5 text-[13px] leading-relaxed text-[var(--sub)]">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
