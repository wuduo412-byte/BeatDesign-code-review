// Ad formats (script archetypes) + tone banks → deterministic timestamped
// scripts. No LLM: each format is a beat sheet with {slots}; each tone is a
// phrasing bank. Research rules baked in: 5–10 word lines (lip-sync sweet
// spot), ~2.5 spoken words per second, last beat is ALWAYS the CTA.

import type { ScriptBeat } from "@/lib/ugc/types";

export type ToneId = "casual" | "deadpan" | "hype" | "asmr" | "luxury";

export type TonePreset = {
  id: ToneId;
  label: string;
  delivery: string; // "in a {delivery} UGC tone"
  openers: string[]; // {product} slot
  ctas: string[]; // {product} slot
  music: boolean; // false → "no music" tail (ASMR etc.)
};

export const TONES: TonePreset[] = [
  {
    id: "casual",
    label: "Casual bestie",
    delivery: "natural, friendly best-friend",
    openers: [
      "Okay so — I need to talk about {product}.",
      "I didn't expect to like {product} this much.",
      "You guys keep asking about {product}. Here.",
    ],
    ctas: [
      "Just go grab one. Thank me later.",
      "Link's where it always is. Go.",
      "Honestly? Just try {product}.",
    ],
    music: false,
  },
  {
    id: "deadpan",
    label: "Deadpan",
    delivery: "calm, deadpan, totally-fine",
    openers: [
      "Anyway. Reviewing {product}.",
      "Quick review. {product}. Let's go.",
      "This is {product}. Pay attention.",
    ],
    ctas: [
      "Worth every dollar. Bye.",
      "{product}. That's it. That's the review.",
      "Get one. Or don't. You'll regret it.",
    ],
    music: false,
  },
  {
    id: "hype",
    label: "Hype",
    delivery: "high-energy, enthusiastic",
    openers: [
      "NO because {product} just changed everything.",
      "Drop everything — {product} finally landed.",
      "This is not a drill. {product}.",
    ],
    ctas: [
      "RUN, don't walk. Seriously.",
      "Go get {product} right now!",
      "Grab yours before they're gone!",
    ],
    music: true,
  },
  {
    id: "asmr",
    label: "ASMR whisper",
    delivery: "whispering, soft-spoken ASMR",
    openers: [
      "look what arrived… {product}.",
      "listen to this… so satisfying.",
      "shh… let me show you {product}.",
    ],
    ctas: [
      "link's in the bio…",
      "you need this… trust me.",
      "go get yours… quietly.",
    ],
    music: false,
  },
  {
    id: "luxury",
    label: "Luxury calm",
    delivery: "calm, confident, understated luxury",
    openers: [
      "Some things are simply better. {product}.",
      "I don't recommend much. This is different.",
      "Quality is quiet. Like {product}.",
    ],
    ctas: [
      "You already know what to do.",
      "{product}. When you're ready.",
      "Find your perfect one today.",
    ],
    music: true,
  },
];

export function toneById(id: string): TonePreset {
  return TONES.find((t) => t.id === id) ?? TONES[0];
}

// ---- Formats ----

export type FormatId =
  | "review"
  | "unboxing"
  | "tutorial"
  | "tryon"
  | "skeptic"
  | "before-after"
  | "hype-cta";

export type FormatPreset = {
  id: FormatId;
  label: string;
  blurb: string;
  // Middle-beat line builders ({benefit} filled per index). Opener + CTA come
  // from the tone bank / hook. Extra lines are dropped for short durations.
  middles: string[]; // slots: {product} {benefit}
  handling: string; // how the creator handles the product on screen
};

export const FORMATS: FormatPreset[] = [
  {
    id: "review",
    label: "Honest review",
    blurb: "Straight talk, benefit by benefit",
    middles: ["{benefit}.", "{benefit}.", "And {benefit}."],
    handling:
      "While speaking, they casually rotate the product, show its details, lightly tap it and use it naturally",
  },
  {
    id: "unboxing",
    label: "Unboxing",
    blurb: "Package → reveal → reaction",
    middles: ["Wrapped so nice. Look at this.", "{benefit}.", "{benefit}."],
    handling:
      "They open the packaging on camera, slide the product out slowly, turn it to the lens and react genuinely",
  },
  {
    id: "tutorial",
    label: "How-to",
    blurb: "Wrong way, then the fix",
    middles: ["Here's the right way — watch.", "{benefit}.", "Then {benefit}."],
    handling:
      "They demonstrate step by step with clean close-ups on the hands, the product staying the hero of every step",
  },
  {
    id: "tryon",
    label: "Try-on",
    blurb: "Fit check with jump cuts",
    middles: ["The fit is unreal — {benefit}.", "Watch — {benefit}.", "{benefit}."],
    handling:
      "They try the product on camera with quick jump cuts, adjusting the fit, turning to show every angle",
  },
  {
    id: "skeptic",
    label: "Skeptic",
    blurb: "\"I thought it was a gimmick…\"",
    middles: ["I honestly thought {product} was a gimmick.", "I was so wrong — {benefit}.", "Even {benefit}."],
    handling:
      "They start with arms half-crossed, then warm up while handling the product, inspecting it like they still can't believe it",
  },
  {
    id: "before-after",
    label: "Before / after",
    blurb: "The glow-up arc",
    middles: ["This was me before. Watch this.", "Two weeks with {product} — {benefit}.", "And {benefit}."],
    handling:
      "A hard cut contrasts the before and after, the product raised clean to the lens at the turn",
  },
  {
    id: "hype-cta",
    label: "Hype drop",
    blurb: "Fast, loud, straight to CTA",
    middles: ["{benefit}.", "{benefit}.", "{benefit}. Yes, really."],
    handling:
      "Fast confident handling — the product snaps up to the lens, quick beauty beat on the details, back to the face",
  },
];

export function formatById(id: string): FormatPreset {
  return FORMATS.find((f) => f.id === id) ?? FORMATS[0];
}

// Deterministic pick — stable for a project, varied across products.
function pick(pool: string[], seedStr: string): string {
  let h = 0;
  for (let i = 0; i < seedStr.length; i++) h = (h * 31 + seedStr.charCodeAt(i)) | 0;
  return pool[Math.abs(h) % pool.length];
}

const fill = (t: string, product: string, benefit?: string) =>
  t.replaceAll("{product}", product || "this").replaceAll("{benefit}", benefit ?? "it just works");

// Sentence-case a spoken line (user benefits arrive lowercase).
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

let beatSeq = 0;
const beatId = () => `beat_${Date.now().toString(36)}_${beatSeq++}`;

// Build a timestamped script: opener (hook line wins over tone opener) →
// format middles filled with the user's benefits → tone CTA. Beat count
// scales with duration; per-beat seconds are integers that sum exactly.
export function buildScript(opts: {
  formatId: string;
  toneId: string;
  productName: string;
  benefits: string[];
  seconds: number;
  hookLine?: string;
  hookAction?: string;
}): ScriptBeat[] {
  const format = formatById(opts.formatId);
  const tone = toneById(opts.toneId);
  const product = opts.productName.trim() || "this";
  const benefits = opts.benefits.map((b) => b.trim()).filter(Boolean);
  const seed = product + opts.formatId + opts.toneId;

  const beatCount = opts.seconds <= 7 ? 3 : opts.seconds <= 9 ? 4 : opts.seconds <= 13 ? 5 : 6;

  const lines: { line: string; action?: string }[] = [];
  lines.push({
    line: opts.hookLine ?? fill(pick(tone.openers, seed), product),
    action: opts.hookAction,
  });
  const middleCount = beatCount - 2;
  for (let i = 0; i < middleCount; i++) {
    const template = format.middles[Math.min(i, format.middles.length - 1)];
    lines.push({ line: fill(template, product, benefits[i] ?? benefits[benefits.length - 1]) });
  }
  lines.push({ line: fill(pick(tone.ctas, seed + "cta"), product) });

  // Integer seconds per beat summing to the total (first beat gets remainder).
  const base = Math.floor(opts.seconds / lines.length);
  let remainder = opts.seconds - base * lines.length;
  return lines.map((l) => {
    const extra = remainder > 0 ? 1 : 0;
    remainder -= extra;
    return { id: beatId(), seconds: Math.max(1, base + extra), line: cap(l.line), action: l.action };
  });
}

// ~2.5 comfortably-spoken words per second — flag overstuffed beats.
export function beatOverstuffed(beat: ScriptBeat): boolean {
  const words = beat.line.trim().split(/\s+/).filter(Boolean).length;
  return words > Math.max(3, Math.ceil(beat.seconds * 2.5));
}
