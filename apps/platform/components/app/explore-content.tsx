import Link from "next/link";
import { ArrowRight, Image as ImageIcon, Video } from "lucide-react";
import { ProviderLogo } from "@/components/app/provider-logo";
import { MODELS, modelDef, type ModelKey } from "@/lib/models";

// Showcase media (marketing-only). Video clips are SELF-HOSTED in
// /public/showcase (external sample CDNs 403/vanish — same lesson as the logos);
// stills are Unsplash. Cards degrade to their dark background if anything fails.
const HERO = {
  href: "/video?model=seedance-2",
  video: "/showcase/clip-d.mp4",
  poster:
    "https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=1600&q=80&auto=format&fit=crop",
  eyebrow: "Video generation",
  title: "Seedance 2.0",
  tagline: "Audio-synced video in seconds — up to 1080p",
  cta: "Try now",
};

type ShowcaseCard = {
  model: ModelKey;
  media: { video?: string; image?: string; poster?: string };
};

const IMAGE_CARDS: ShowcaseCard[] = [
  {
    model: "nano-banana-2",
    media: {
      image:
        "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=1200&q=80&auto=format&fit=crop",
    },
  },
  {
    model: "nano-banana-pro",
    media: {
      image:
        "https://images.unsplash.com/photo-1620641788421-7a1c342ea42e?w=1200&q=80&auto=format&fit=crop",
    },
  },
  {
    model: "gpt-image-2",
    media: {
      image:
        "https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=1200&q=80&auto=format&fit=crop",
    },
  },
];

const VIDEO_CARDS: ShowcaseCard[] = [
  {
    model: "seedance-2-fast",
    media: {
      video: "/showcase/clip-a.mp4",
      poster:
        "https://images.unsplash.com/photo-1682687982501-1e58ab814714?w=1200&q=80&auto=format&fit=crop",
    },
  },
  {
    model: "seedance-2",
    media: {
      video: "/showcase/clip-b.mp4",
      poster:
        "https://images.unsplash.com/photo-1682687220509-61b8a906ca19?w=1200&q=80&auto=format&fit=crop",
    },
  },
  {
    model: "kling-3",
    media: {
      video: "/showcase/clip-c.mp4",
      poster:
        "https://images.unsplash.com/photo-1614850523060-8da1d56ae167?w=1200&q=80&auto=format&fit=crop",
    },
  },
];

function CardMedia({ media }: { media: ShowcaseCard["media"] }) {
  if (media.video) {
    return (
      <video
        src={media.video}
        poster={media.poster}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        className="absolute inset-0 size-full object-cover opacity-90 transition-transform duration-300 group-hover:scale-[1.03]"
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={media.image}
      alt=""
      className="absolute inset-0 size-full object-cover opacity-90 transition-transform duration-300 group-hover:scale-[1.03]"
    />
  );
}

function ModelShowcase({ card }: { card: ShowcaseCard }) {
  const m = modelDef(card.model);
  return (
    <Link
      href={`/${m.type}?model=${card.model}`}
      className="group relative block aspect-[16/10] overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-[#141417]"
    >
      <CardMedia media={card.media} />
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4">
        <div className="min-w-0">
          <div className="mb-1.5 flex items-center gap-2">
            <span className="grid size-6 place-items-center rounded-[7px] bg-white/15 backdrop-blur-sm">
              <ProviderLogo logo={m.logo} className="size-3.5 invert opacity-90" />
            </span>
            <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-white/85 backdrop-blur-sm">
              {m.type}
            </span>
          </div>
          <h3 className="font-display truncate text-[16px] font-bold uppercase tracking-[0.02em] text-white">
            {m.label}
          </h3>
          <p className="truncate text-[12px] text-white/70">{m.tagline}</p>
        </div>
        <span className="mb-0.5 shrink-0 text-[12px] font-medium text-white/75">
          {m.creditsPerUnit} cr/{m.unit === "second" ? "s" : "img"}
        </span>
      </div>
    </Link>
  );
}

export function ExploreContent() {
  return (
    <div className="flex flex-col gap-10">
      {/* Full-width hero */}
      <Link
        href={HERO.href}
        className="group relative block aspect-[21/8] min-h-[260px] overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-[#101013]"
      >
        <video
          src={HERO.video}
          poster={HERO.poster}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          className="absolute inset-0 size-full object-cover opacity-85 transition-transform duration-500 group-hover:scale-[1.02]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/10" />
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <p className="mb-2 text-[12px] font-medium uppercase tracking-[0.2em] text-white/70">
            {HERO.eyebrow}
          </p>
          <h2 className="font-display text-[44px] font-black uppercase leading-[0.92] tracking-[-0.03em] text-white sm:text-[64px]">
            {HERO.title}
          </h2>
          <p className="mt-2 text-[14px] text-white/80">{HERO.tagline}</p>
          <span className="mt-5 inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-6 py-2.5 text-[14px] font-medium text-[var(--brand-ink)] transition-colors group-hover:bg-[var(--brand-press)]">
            {HERO.cta}
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </Link>

      {/* Plans strip */}
      <Link
        href="/plans"
        className="group flex items-center justify-between gap-4 rounded-[var(--r-card)] border border-[var(--brand)]/30 bg-gradient-to-r from-[var(--brand)]/12 via-[var(--brand)]/5 to-transparent px-5 py-4"
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="rounded-full bg-[var(--brand)] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[var(--brand-ink)]">
            Plans
          </span>
          <p className="truncate text-[14px] font-medium text-[var(--ink)]">
            Launch pricing — up to 40% off Starter, Plus and Pro
            <span className="ml-2 hidden text-[13px] font-normal text-[var(--sub)] sm:inline">
              · monthly or annual · fresh credits every month
            </span>
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-1.5 text-[13px] font-medium text-[var(--brand)]">
          See plans
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </Link>

      {/* Image models */}
      <section>
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="flex items-center gap-2 font-display text-[20px] font-extrabold uppercase tracking-[-0.02em]">
            <ImageIcon className="size-4 text-[var(--brand)]" />
            Image models
          </h2>
          <Link href="/image" className="text-[13px] font-medium text-[var(--brand)]">
            Open image studio
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {IMAGE_CARDS.map((c) => (
            <ModelShowcase key={c.model} card={c} />
          ))}
        </div>
      </section>

      {/* Video models */}
      <section>
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="flex items-center gap-2 font-display text-[20px] font-extrabold uppercase tracking-[-0.02em]">
            <Video className="size-4 text-[var(--brand)]" />
            Video models
          </h2>
          <Link href="/video" className="text-[13px] font-medium text-[var(--brand)]">
            Open video studio
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {VIDEO_CARDS.map((c) => (
            <ModelShowcase key={c.model} card={c} />
          ))}
        </div>
      </section>

      {/* Capability strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          {
            title: "Cost before you spend",
            body: "Every generation shows its exact credit cost up front. No surprises.",
          },
          {
            title: "Upscale to cinema grade",
            body: "Topaz enhancement grows images 8\u00d7 and video to 4K \u2014 with the real cost shown first.",
          },
          {
            title: "References everywhere",
            body: "Edit images with references, or drive video with start, end and reference frames.",
          },
        ].map((f) => (
          <div
            key={f.title}
            className="rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)] p-5"
          >
            <h3 className="text-[14px] font-semibold">{f.title}</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--sub)]">
              {f.body}
            </p>
          </div>
        ))}
      </section>
    </div>
  );
}
