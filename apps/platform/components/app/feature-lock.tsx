import Link from "next/link";
import { Check, Lock, Sparkles } from "lucide-react";
import { PLANS } from "@/lib/plans";

// Full-screen marketing lock for tier-gated surfaces (Video/Film/Flows/Upscale
// on the image-only Starter plan). The tab stays where it always is — the page
// itself sells the upgrade instead of sneaking users somewhere else.
export function FeatureLock({
  title,
  tagline,
  bullets,
  art = "/locks/video.svg",
}: {
  title: string;
  tagline: string;
  bullets: readonly string[];
  art?: string;
}) {
  const plus = PLANS.plus;
  return (
    <section className="relative flex min-h-[calc(100dvh-61px)] flex-1 items-end overflow-hidden">
      {/* Generated poster (instant, full-bleed) with a slow ken-burns drift —
          no video decode delay, no black flash, unique art per surface. */}
      <span className="ugc-art absolute inset-0 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={art} alt="" className="h-full w-full object-cover opacity-70" />
      </span>
      <div className="absolute inset-0 bg-gradient-to-t from-[var(--bg)] via-[var(--bg)]/70 to-[var(--bg)]/30" />

      <div className="relative w-full px-5 pb-16 pt-24 lg:px-12">
        <span className="mb-5 inline-flex items-center gap-2.5">
          <Lock className="size-4 text-[var(--brand)]" />
          <span className="font-display text-[12px] font-bold uppercase tracking-[0.18em] text-[var(--brand)]">
            Included with Plus
          </span>
        </span>
        <h1 className="max-w-[14ch] font-display text-[clamp(44px,7vw,96px)] font-black uppercase leading-[0.9] tracking-[-0.035em]">
          {title}
        </h1>
        <p className="mt-5 max-w-[520px] text-[17px] leading-[1.5] text-[var(--sub)]">
          {tagline}
        </p>

        <div className="mt-6 flex max-w-[560px] flex-col gap-2.5">
          {bullets.map((b) => (
            <span key={b} className="flex items-center gap-2.5 text-[14px] font-medium">
              <Check className="size-4 shrink-0 text-[var(--brand)]" />
              {b}
            </span>
          ))}
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/plans"
            className="inline-flex items-center gap-2.5 rounded-full bg-[var(--brand)] px-7 py-3.5 text-[15px] font-bold text-[var(--brand-ink)] transition-[background,transform] hover:bg-[var(--brand-press)] active:scale-[0.98]"
          >
            <Sparkles className="size-4" />
            Unlock with Plus ·{" "}
            <span className="line-through opacity-60">${plus.monthly.compareAt}</span>{" "}
            ${plus.monthly.amount}/mo
          </Link>
          <Link
            href="/plans"
            className="inline-flex items-center rounded-full border border-[var(--line-strong)] bg-[var(--card)]/60 px-6 py-3.5 text-[15px] font-semibold backdrop-blur transition-colors hover:bg-[var(--inset)]"
          >
            Compare all plans
          </Link>
        </div>
        <p className="mt-4 text-[12px] text-[var(--faint)]">
          {plus.creditsMonthly.toLocaleString()} fresh credits monthly (they never expire) ·
          the real cost of every generation shown upfront · cancel anytime
        </p>
      </div>
    </section>
  );
}

// Preset copy per gated surface.
export const FEATURE_LOCKS = {
  video: {
    title: "Video studio",
    tagline:
      "Cinematic clips from Seedance 2.0 and Kling 3.0 — start frames, references, native audio, up to 1080p.",
    bullets: [
      "All video models, up to 15 seconds",
      "Start + end frames and reference-driven motion",
      "Native audio generation included",
    ],
    art: "/locks/video.svg",
  },
  ugc: {
    title: "UGC Lab",
    tagline:
      "Scroll-stopping UGC product ads: pick a creator, drop your product in, choose a proven hook — lip-synced and ready for TikTok, Reels and Shorts.",
    bullets: [
      "16 proven hooks + 14 settings, fully composable",
      "Your product's label locked exactly to your photos",
      "Auto-written, editable timestamped scripts",
    ],
    art: "/locks/ugc.svg",
  },
  film: {
    title: "Film studio",
    tagline:
      "A guided direction console: drag the camera in 360°, grade like a colorist, cut multi-shot stories — no film school needed.",
    bullets: [
      "14 camera moves previewed on your own frame",
      "9 film-stock grades applied live",
      "Multi-shot timeline with per-shot direction",
    ],
    art: "/locks/film.svg",
  },
  flows: {
    title: "Flows",
    tagline:
      "A node canvas for chaining prompts, images and video into repeatable pipelines you can run with one click.",
    bullets: [
      "Chain image → video → upscale in one graph",
      "Reusable, savable workflows",
      "Batch-run whole pipelines",
    ],
    art: "/locks/flows.svg",
  },
  upscale: {
    title: "Upscale",
    tagline:
      "Topaz-grade enhancement: grow images up to 8× and push video to 4K with a live before/after reveal.",
    bullets: [
      "Images up to 8× · video up to 4K",
      "Before/after reveal on every result",
      "From 11 credits per image",
    ],
    art: "/locks/upscale.svg",
  },
} as const;
