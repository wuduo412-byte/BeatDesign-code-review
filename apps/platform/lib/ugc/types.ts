// UGC Lab data model. Client-safe (no server imports).
// One hidden backend engine (Seedance 2.0 via fal — the exact engine behind
// Higgsfield's Marketing Studio, per their own site) sold as "Creator Engine".
// Every UI control compiles to prompt language (lib/ugc/prompt.ts) following
// the reverse-engineered Marketing Studio prompt anatomy.

import type { MediaRef } from "@/lib/film/types";

export type UgcQuality = "480p" | "720p" | "1080p" | "4k";
export type UgcAspect = "9:16" | "1:1" | "16:9";

// Ad style: authentic creator UGC vs a polished TV-style product commercial.
// Compiles to different STYLE / camera / audio blocks in the prompt.
export type UgcStyle = "ugc" | "commercial";

// One timestamped dialogue beat — quoted line lip-syncs natively; the
// optional action becomes a [stage direction].
export type ScriptBeat = {
  id: string;
  seconds: number;
  line: string;
  action?: string;
};

export type UgcDraft = {
  productName: string;
  benefits: string[]; // up to 3 short selling points
  avatar?: MediaRef; // the creator's face (image) — optional (hands-only ads)
  products: MediaRef[]; // product reference images (more angles = fidelity)
  hookId: string;
  settingId: string;
  formatId: string;
  toneId: string;
  style: UgcStyle;
  script: ScriptBeat[];
  scriptTouched: boolean; // user edited — stop auto-regenerating
  // The visible prompt box. Once everything is set, the engine populates it
  // with the full compiled structure; if the user edits it, their text wins.
  promptText: string;
  promptEdited: boolean;
  quality: UgcQuality;
  aspect: UgcAspect;
  seconds: number; // 6–15
  batch: 1 | 2 | 3 | 4;
};

export type CompiledUgc = {
  model: "seedance-2" | "seedance-2-fast"; // fast = draft preview
  prompt: string;
  params: {
    seconds: number;
    aspect_ratio: string;
    resolution: string;
    generate_audio: true; // speech is the point — always on
  };
  inputRefs: { path?: string; jobId?: string; role: "reference" }[];
  cost: number; // credits per render (batch multiplies in the UI)
  warnings: string[];
  ready: boolean; // product refs + script present
};

export type UgcGenStatus = "generating" | "succeeded" | "failed";

export type UgcGen = {
  jobId: string;
  status: UgcGenStatus;
  url?: string;
  createdAt: number;
  cost: number;
  seconds: number;
  quality: string;
  hookLabel: string;
  settingLabel: string;
  preview?: boolean; // draft render
  promptSummary: string;
  error?: string;
};

export type UgcProject = {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  draft: UgcDraft;
  gens: UgcGen[];
};

// Saved creator in the Cast library (generated in-app or uploaded).
export type CastMember = {
  id: string;
  label: string;
  url: string;
  jobId?: string;
  path?: string;
  persona?: string; // human-readable persona summary
  createdAt: number;
};

export type { MediaRef };
