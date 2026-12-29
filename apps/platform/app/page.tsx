import Link from "next/link";
import { AuthCta } from "@/components/app/auth-modal";
import { PlanCta } from "@/components/app/plan-cta";
import { HeroRotator } from "@/components/app/hero-rotator";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  ArrowUpToLine,
  Check,
  Clapperboard,
  Coins,
  Film,
  Image as ImageIcon,
  Sparkles,
  Video,
  X,
} from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { IMAGE_MODELS, MODELS, VIDEO_MODELS, modelDef, type ModelKey } from "@/lib/models";
import { PLANS, type PlanKey } from "@/lib/plans";
import { CompareFeatures } from "@/components/app/compare-features";
import { ProviderLogo } from "@/components/app/provider-logo";
import { createClient } from "@/lib/supabase/server";

const configured =
  !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
  !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const u = (id: string, w = 900) =>
  `https://images.unsplash.com/${id}?w=${w}&q=80&auto=format&fit=crop`;

// Showcase mosaic — distinct from /explore's set.
const MOSAIC: (
  | { kind: "video"; src: string; poster: string; caption: string; span?: string }
  | { kind: "image"; src: string; caption: string; span?: string }
)[] = [
  {
    kind: "video",
    src: "/showcase/clip-b.mp4",
    poster: u("photo-1519681393784-d120267933ba"),
    caption: "Neon rain over a night market",
    span: "md:col-span-2 md:row-span-2",
  },
  { kind: "image", src: u("photo-1462331940025-496dfbfc7564"), caption: "Nebula bloom, astro detail" },
  { kind: "image", src: u("photo-1541701494587-cb58502866ab"), caption: "Liquid gradients, studio macro" },
  { kind: "image", src: u("photo-1490730141103-6cac27aaab94"), caption: "Golden-hour coastline" },
  { kind: "image", src: u("photo-1441974231531-c6227db76b6e"), caption: "Sunlit forest path" },
  {
    kind: "video",
    src: "/showcase/clip-c.mp4",
    poster: u("photo-1470770841072-f978cf4d019e"),
    caption: "Blue-hour lake cabin, aerial pull",
    span: "md:col-span-2",
  },
  { kind: "image", src: u("photo-1505142468610-359e7d316be0"), caption: "Storm swell, handheld" },
  { kind: "image", src: u("photo-1518709268805-4e9042af9f23"), caption: "Cyberpunk alley, tracking shot" },
];

// Per-model card art (keys MUST match lib/models registry keys).
const MODEL_ART: Record<string, string> = {
  "gpt-image-2": u("photo-1549241520-425e3dfc01cb"),
  "nano-banana-2": u("photo-1543722530-d2c3201371e7"),
  "nano-banana-pro": u("photo-1517976487492-5750f3195933"),
  "seedream-5": u("photo-1502134249126-9f3755a50d78"),
  "seedream-5-pro": u("photo-1561070791-2526d30994b5"),
  "flux-2-max": u("photo-1516035069371-29a1b244cc32"),
  "ideogram-4": u("photo-1509316785289-025f5b846b35"),
  "grok-imagine": u("photo-1451187580459-43490279c0fa"),
  "z-image": u("photo-1550745165-9bc0b252726f"),
  "seedance-2-fast": u("photo-1478760329108-5c3ed9d495a0"),
  "seedance-2": u("photo-1500462918059-b1a0cb512f1d"),
  "kling-3": u("photo-1509248961158-e54f6934749c"),
  "kling-3-standard": u("photo-1519681393784-d120267933ba"),
  "gemini-flash": u("photo-1470071459604-3b5ec3a7fe05"),
  "seedance-2-mini": u("photo-1506905925346-21bda4d32df4"),
  "kling-3-motion": u("photo-1574717024653-61fd2cf4d44d"),
  "grok-video": u("photo-1517649763962-0c623066013b"),
};

export default async function Landing() {
  if (configured) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) redirect("/explore");
  }

  const modelKeys = [...IMAGE_MODELS, ...VIDEO_MODELS] as ModelKey[];

  return (
    <div className="flex min-h-dvh flex-col">
      {/* Sticky header */}
      <header className="sticky top-0 z-30 border-b border-[var(--line)] bg-[var(--glass)] backdrop-blur-xl">
        <div className="flex w-full items-center justify-between px-5 py-3 lg:px-10">
          <span className="font-display text-[17px] font-bold tracking-[-0.01em]">
            {APP_NAME}
          </span>
          <div className="flex items-center gap-2">
            <Link
              href="/plans"
              className="rounded-full px-4 py-2 text-[13px] font-medium text-[var(--sub)] transition-colors hover:text-[var(--ink)]"
            >
              Pricing
            </Link>
            <AuthCta className="rounded-full bg-[var(--brand)] px-4 py-2 text-[13px] font-medium text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)]">
              Sign in
            </AuthCta>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* HERO — full-bleed video */}
        <section className="relative min-h-[560px] overflow-hidden">
          <HeroRotator />
          <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/60 to-black/20" />
          <div className="relative flex min-h-[560px] flex-col justify-end px-5 pb-14 pt-16 lg:px-12">
            <span className="mb-5 inline-flex w-fit items-center gap-2.5">
              <span className="animate-rec size-2 rounded-full bg-[#ff4d4d]" />
              <span className="font-display text-[12px] font-bold uppercase tracking-[0.18em] text-white">
                AI Image &amp; Video Studio
              </span>
            </span>
            <h1 className="max-w-[16ch] font-display text-[clamp(56px,9vw,124px)] font-black uppercase leading-[0.9] tracking-[-0.035em] text-white">
              Every model.
              <br />
              <span className="text-[var(--brand)]">One studio.</span>
            </h1>
            <p className="mt-5 max-w-[520px] text-[17px] leading-[1.5] text-[var(--sub)]">
              Frontier image and video models, one cinematic workspace. The real
              credit cost is shown before every generation.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <AuthCta className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-6 py-3 text-[15px] font-medium text-[var(--brand-ink)] transition-[background,transform] hover:bg-[var(--brand-press)] active:scale-[0.98]">
                <Sparkles className="size-4" />
                Start creating
              </AuthCta>
              <Link
                href="/plans"
                className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-6 py-3 text-[15px] font-medium text-white backdrop-blur transition-colors hover:bg-white/20"
              >
                Plans from{" "}
                <span className="text-white/60 line-through">$15</span>
                <span className="font-semibold">$9/mo</span>
              </Link>
            </div>
            <p className="mt-5 text-[12px] text-white/60">
              Plans from $9/mo · cancel anytime · 11+ frontier models · zero hidden fees
            </p>
          </div>
        </section>

        {/* Trusted-by marquee */}
        <section className="border-b border-[var(--line)] py-8">
          {/* Day-0 launch: no customer count and no client logos we cannot
              evidence. The model lineup is true, verifiable and the actual
              reason to sign up. */}
          <p className="mb-5 text-center text-[13px] font-medium text-[var(--faint)]">
            Every frontier model, one subscription
          </p>
          <div
            className="relative overflow-hidden"
            style={{
              maskImage:
                "linear-gradient(to right, transparent, black 12%, black 88%, transparent)",
            }}
          >
            <div className="animate-marquee flex w-max items-center gap-14">
              {[0, 1].map((copy) => (
                <div key={copy} className="flex items-center gap-14" aria-hidden={copy === 1}>
                  {[
                    ["SEEDANCE 2.0", "font-display font-bold tracking-[0.12em]"],
                    ["Kling 3.0", "font-sans font-semibold tracking-tight"],
                    ["GPT Image 2", "font-display font-medium"],
                    ["nano banana pro", "font-mono font-semibold lowercase"],
                    ["FLUX.2 MAX", "font-display font-bold tracking-[0.2em]"],
                    ["seedream 5", "font-sans font-bold lowercase"],
                    ["Ideogram 4", "font-display font-semibold italic"],
                    ["GROK IMAGINE", "font-sans font-black tracking-[0.14em]"],
                    ["topaz upscale", "font-mono lowercase"],
                  ].map(([label, cls]) => (
                    <span
                      key={`${copy}-${label}`}
                      className={`whitespace-nowrap text-[16px] text-[var(--faint)] opacity-80 ${cls}`}
                    >
                      {label}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Showcase mosaic */}
        <section className="px-5 py-16 lg:px-10">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="hs-overline mb-2.5 tracking-[0.16em] text-[var(--brand)]">Fresh</div>
              <h2 className="font-display text-[30px] font-extrabold uppercase tracking-[-0.02em]">
                Made with APPNAME
              </h2>
              <p className="mt-1 text-[14px] text-[var(--sub)]">
                Images and film-grade video, straight from a prompt.
              </p>
            </div>
            <AuthCta className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--brand)] hover:underline">
              Try it yourself <ArrowRight className="size-3.5" />
            </AuthCta>
          </div>
          <div className="grid auto-rows-[180px] grid-cols-2 gap-3 md:grid-cols-4 md:auto-rows-[200px]">
            {MOSAIC.map((m) => (
              <figure
                key={m.kind === "video" ? m.src : m.src}
                className={`group relative overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] ${m.span ?? ""}`}
              >
                {m.kind === "video" ? (
                  <video
                    src={m.src}
                    poster={m.poster}
                    muted
                    loop
                    autoPlay
                    playsInline
                    preload="metadata"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={m.src}
                    alt={m.caption}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                  />
                )}
                <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-3 pb-2.5 pt-8 text-[12px] font-medium text-white/90">
                  {m.kind === "video" ? (
                    <Video className="mr-1 inline size-3 align-[-2px]" />
                  ) : (
                    <ImageIcon className="mr-1 inline size-3 align-[-2px]" />
                  )}
                  {m.caption}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* Value strip */}
        <section className="border-y border-[var(--line)] bg-[var(--card)]/50 px-5 py-12 lg:px-10">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            {[
              {
                icon: <Coins className="size-5 text-[var(--brand)]" />,
                title: "The real cost, shown upfront",
                body: "Our whole reason to exist: every generation shows its exact credit price BEFORE you press Generate. No hidden fees, no surprise burn — ever.",
              },
              {
                icon: <Film className="size-5 text-[var(--brand)]" />,
                title: "A full production studio",
                body: "Image studio, video studio, node-based Flows with an AI agent, and Topaz upscaling — one subscription. Film Studio and UGC Lab land soon.",
              },
              {
                icon: <Sparkles className="size-5 text-[var(--brand)]" />,
                title: "Every top model, day one",
                body: "GPT Image 2, FLUX.2 Max, Seedream 5, Ideogram 4, Grok, Z-Image, Seedance 2.0, Kling 3.0 — and the lineup keeps growing.",
              },
            ].map((f) => (
              <div key={f.title}>
                <div className="mb-3 inline-grid size-10 place-items-center rounded-full bg-[var(--brand)]/12">
                  {f.icon}
                </div>
                <h3 className="text-[15px] font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--sub)]">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Models wall */}
        <section className="px-5 py-16 lg:px-10">
          <div className="mb-8 text-center">
            <div className="hs-overline mb-2.5 tracking-[0.16em] text-[var(--brand)]">Models</div>
            <h2 className="font-display text-[30px] font-extrabold uppercase tracking-[-0.02em]">
              Every top model
            </h2>
            <p className="mt-1 text-[14px] text-[var(--sub)]">
              Pick a model, see the cost, generate. Nothing hidden — and more added
              constantly.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {modelKeys.map((k) => {
              const m = modelDef(k);
              return (
                <div
                  key={k}
                  className="group overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)] transition-transform hover:-translate-y-0.5"
                >
                  <div className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={MODEL_ART[k] ?? u("photo-1541701494587-cb58502866ab")}
                      alt=""
                      loading="lazy"
                      className="aspect-[16/10] w-full object-cover transition-transform duration-500 group-hover:scale-[1.05]"
                    />
                    <span className="absolute right-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium uppercase text-white backdrop-blur">
                      {m.type}
                    </span>
                  </div>
                  <div className="p-3.5">
                    <div className="mb-1 flex items-center gap-2">
                      <span className="grid size-7 shrink-0 place-items-center rounded-[8px] bg-[#ece9e2]">
                        <ProviderLogo logo={m.logo} />
                      </span>
                      <h3 className="truncate text-[13px] font-semibold">{m.label}</h3>
                    </div>
                    <p className="truncate text-[12px] text-[var(--sub)]">{m.tagline}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Film Studio promo */}
        <section className="border-y border-[var(--line)] bg-[var(--card)]/50">
          <div className="grid items-center gap-8 px-5 py-16 lg:grid-cols-2 lg:px-10">
            <div className="relative overflow-hidden rounded-[var(--r-card)] border border-[var(--line)]">
              <video
                src="/showcase/clip-a.mp4"
                muted
                loop
                autoPlay
                playsInline
                preload="metadata"
                className="aspect-video w-full object-cover"
              />
              <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1 text-[12px] font-semibold text-white backdrop-blur">
                <Clapperboard className="size-3.5" /> FILM STUDIO
              </span>
              <span className="absolute right-3 top-3 rounded-full bg-[var(--brand)] px-2.5 py-1 font-display text-[11px] font-black uppercase tracking-[0.06em] text-[var(--brand-ink)]">
                Coming soon
              </span>
            </div>
            <div>
              <span className="mb-2 inline-block rounded-full bg-[var(--inset)] px-3 py-1 font-display text-[11px] font-black uppercase tracking-[0.08em] text-[var(--sub)] ring-1 ring-[var(--line-strong)]">
                Coming soon
              </span>
              <h2 className="font-display text-[26px] font-bold tracking-[-0.01em]">
                Direct, don&apos;t prompt.
              </h2>
              <p className="mt-2 max-w-[480px] text-[14px] leading-relaxed text-[var(--sub)]">
                A guided cinema pipeline: drop a start frame, move the camera with
                your mouse, pick a genre grade, cut a multi-shot story — the studio
                writes the director-grade instructions for you. Landing shortly
                after launch; it is not part of a subscription yet.
              </p>
              <ul className="mt-4 space-y-2 text-[13px] text-[var(--sub)]">
                {[
                  "14 camera moves previewed on YOUR frame",
                  "9 genre grades applied live",
                  "Multi-shot editing with per-shot direction",
                  "Speed ramps — including the slow-mo impact hit",
                ].map((f) => (
                  <li key={f} className="flex items-center gap-2">
                    <Check className="size-4 shrink-0 text-[var(--positive)]" />
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Upscale promo */}
        <section className="grid items-center gap-8 px-5 py-16 lg:grid-cols-2 lg:px-10">
          <div className="order-2 lg:order-1">
            <h2 className="font-display text-[26px] font-bold tracking-[-0.01em]">
              From good to jaw-dropping.
            </h2>
            <p className="mt-2 max-w-[480px] text-[14px] leading-relaxed text-[var(--sub)]">
              Topaz-powered enhancement rebuilds detail pixel by pixel — grow
              images up to 8× and push video to 4K, with a live before/after
              reveal and the exact cost shown first.
            </p>
            <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[var(--brand)]/12 px-3.5 py-1.5 text-[12px] font-semibold text-[var(--brand)]">
              <ArrowUpToLine className="size-3.5" />
              Images from 11 credits · video from 3 credits/second
            </p>
          </div>
          <div className="relative order-1 overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] lg:order-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={u("photo-1618005182384-a83a8bd57fbe", 1200)} alt="" className="aspect-video w-full object-cover" />
            <div className="absolute inset-0 grid grid-cols-2">
              <div className="border-r border-white/70 backdrop-blur-[2px] [filter:saturate(0.6)_brightness(0.85)_blur(1px)]" />
              <div />
            </div>
            <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-[12px] font-semibold text-white backdrop-blur">
              BEFORE
            </span>
            <span className="absolute right-3 top-3 rounded-full bg-[var(--brand)] px-2.5 py-1 text-[12px] font-semibold text-[var(--brand-ink)]">
              AFTER · 8×
            </span>
          </div>
        </section>

        {/* Pricing */}
        <section className="border-t border-[var(--line)] px-5 py-16 lg:px-10">
          <div className="mb-8 text-center">
            <span className="mb-3 inline-block rounded-full bg-[var(--destructive)] px-3 py-1 text-[12px] font-bold uppercase tracking-wide text-white">
              Special launch offer — up to 40% off
            </span>
            <div className="hs-overline mb-2.5 tracking-[0.16em] text-[var(--brand)]">Pricing</div>
            <h2 className="font-display text-[30px] font-extrabold uppercase tracking-[-0.02em]">
              Simple, honest pricing
            </h2>
            <p className="mt-1 text-[14px] text-[var(--sub)]">
              The real cost of every generation, shown upfront. No dark patterns.
            </p>
          </div>
          <div className="mx-auto grid max-w-5xl grid-cols-1 gap-5 sm:grid-cols-3">
            {(Object.keys(PLANS) as PlanKey[]).map((key) => {
              const p = PLANS[key];
              return (
                <div
                  key={key}
                  className={[
                    "relative flex flex-col rounded-[var(--r-card)] border bg-[var(--card)] p-6",
                    p.highlight
                      ? "border-[var(--brand)] ring-2 ring-[var(--brand)]/40"
                      : "border-[var(--line)]",
                  ].join(" ")}
                  style={{ boxShadow: "var(--shadow)" }}
                >
                  {p.badge && (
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
                  )}
                  <h3 className="font-display text-[17px] font-bold">{p.name}</h3>
                  <p className="mt-0.5 text-[12px] text-[var(--sub)]">{p.blurb}</p>
                  <p className="mt-3">
                    <span className="mr-1.5 text-[15px] text-[var(--faint)] line-through">
                      ${p.monthly.compareAt}
                    </span>
                    <span className="font-display text-[32px] font-bold tracking-[-0.02em]">
                      ${p.monthly.amount}
                    </span>
                    <span className="ml-1 text-[13px] text-[var(--sub)]">/month</span>
                  </p>
                  <p className="mt-1 text-[12px] font-medium text-[var(--brand)]">
                    {p.creditsMonthly.toLocaleString()} fresh credits monthly
                  </p>
                  <ul className="mt-4 flex flex-col gap-2 text-[12px] text-[var(--sub)]">
                    {p.features.slice(0, 5).map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className="mt-0.5 size-3.5 shrink-0 text-[var(--positive)]" />
                        {f}
                      </li>
                    ))}
                    {p.excluded.slice(0, 2).map((f) => (
                      <li key={f} className="flex items-start gap-2 opacity-60">
                        <X className="mt-0.5 size-3.5 shrink-0 text-[var(--faint)]" />
                        <span className="line-through">{f}</span>
                      </li>
                    ))}
                  </ul>
                  <PlanCta
                    plan={key}
                    className={[
                      "mt-5 inline-flex items-center justify-center rounded-full px-6 py-2.5 text-[13px] font-medium transition-colors",
                      p.highlight
                        ? "bg-[var(--brand)] text-[var(--brand-ink)] hover:bg-[var(--brand-press)]"
                        : "border border-[var(--line-strong)] bg-[var(--inset)] hover:bg-[var(--secondary)]",
                    ].join(" ")}
                  >
                    Get {p.name}
                  </PlanCta>
                </div>
              );
            })}
          </div>
        </section>

        {/* Compare matrix */}
        <section className="px-5 pb-16 lg:px-10">
          <h2 className="mb-5 text-center font-display text-[26px] font-extrabold uppercase tracking-[-0.02em]">
            Compare features
          </h2>
          <div className="mx-auto max-w-5xl">
            <CompareFeatures />
          </div>
        </section>

        {/* Final CTA */}
        <section className="relative overflow-hidden border-t border-[var(--line)]">
          <div className="absolute inset-0 bg-[radial-gradient(600px_260px_at_50%_0%,color-mix(in_srgb,var(--brand)_25%,transparent),transparent)]" />
          <div className="relative px-5 py-20 text-center lg:px-10">
            <h2 className="font-display text-[clamp(40px,6vw,72px)] font-black uppercase leading-[0.92] tracking-[-0.03em]">
              Start directing
              <br />
              your first scene
            </h2>
            <p className="mx-auto mt-2 max-w-[440px] text-[14px] text-[var(--sub)]">
              Generate images and film-grade video with the exact credit cost shown
              before every render — and zero billing surprises.
            </p>
            <AuthCta className="mt-6 inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-7 py-3 text-[15px] font-medium text-[var(--brand-ink)] transition-[background,transform] hover:bg-[var(--brand-press)] active:scale-[0.98]">
              <Sparkles className="size-4" />
              Start creating from $9/mo
            </AuthCta>
            <p className="mt-3 text-[12px] text-[var(--faint)]">
              Cancel anytime · the exact credit cost shown before every generation.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--line)] px-5 py-8 text-center text-[13px] text-[var(--faint)] lg:px-10">
        <p>{APP_NAME} — the real cost shown upfront. No dark patterns, ever.</p>
        <p className="mt-3 flex items-center justify-center gap-4 text-[12px]">
          <a href="/legal/terms" className="underline underline-offset-2 hover:text-[var(--sub)]">Terms of Service</a>
          <a href="/legal/aup" className="underline underline-offset-2 hover:text-[var(--sub)]">Acceptable Use</a>
          <a href="/legal/privacy" className="underline underline-offset-2 hover:text-[var(--sub)]">Privacy</a>
          <a href="/legal/report" className="underline underline-offset-2 hover:text-[var(--sub)]">Report</a>
        </p>
      </footer>
    </div>
  );
}
