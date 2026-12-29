import type { ProviderLogo as LogoKey } from "@/lib/models";

// Provider marks served from /public/logos (self-hosted monochrome SVGs — the
// simpleicons CDN dropped OpenAI, so no external dependency). Black source,
// dimmed in light mode, inverted in dark. Kling has no public mark — letter tile.
const FILES: Partial<Record<LogoKey, string>> = {
  openai: "/logos/openai.svg",
  gemini: "/logos/googlegemini.svg",
  bytedance: "/logos/bytedance.svg",
};

// Marks without a self-hostable SVG render as letter tiles.
const LETTERS: Partial<Record<LogoKey, string>> = {
  kling: "K",
  bfl: "F",
  ideogram: "i",
  xai: "𝕏",
  tongyi: "Z",
  topaz: "T",
};

export function ProviderLogo({
  logo,
  className = "size-4",
}: {
  logo: LogoKey;
  className?: string;
}) {
  const letter = LETTERS[logo];
  if (letter) {
    return (
      <span
        className={`grid place-items-center rounded-[6px] bg-transparent font-display text-[11px] font-extrabold text-[#141414] ${className}`}
      >
        {letter}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={FILES[logo]!}
      alt={logo}
      className={`${className} opacity-90`}
    />
  );
}
