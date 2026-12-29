// @Elements: named, reusable reference media (characters, products, props)
// addressable from video prompts as @tag — Higgsfield's Elements, ours.
//
// Per-model compilation (all fal-verified 2026-07-08):
//  - kling-3 / kling-3-standard: native `elements` param on the i2v endpoint;
//    the prompt addresses them as @Element1..N (order of first appearance).
//  - seedance 2.0 family: reference-to-video images are addressed as
//    @Image1..N, indexed by the ORDERED image list (start frames first,
//    then references in order).
//  - gemini-flash: reference-to-video binds inline as <IMAGE_REF_0..n>
//    (0-indexed over image_urls).
// Elements always travel through the normal inputRefs pipeline (SSRF-safe,
// server re-signed); this module only plans refs + rewrites prompt tags.

import { modelDef, type ModelKey, type RefRole } from "@/lib/models";

export type ElementCategory = "Character" | "Product" | "Object";

export type ElementItem = {
  id: string;
  tag: string; // @tag — unique, [a-z0-9_-]
  label: string; // display name as typed
  category: ElementCategory; // display-only grouping (Higgsfield parity)
  url: string; // thumbnail/display only (server re-resolves via path/jobId)
  path?: string; // storage upload path
  jobId?: string; // or: own succeeded image job
  createdAt: number;
};

export const ELEMENT_CATEGORIES: ElementCategory[] = ["Character", "Product", "Object"];

const KEY = "appname.elements.v1";

function read(): ElementItem[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (Array.isArray(parsed)) return parsed as ElementItem[];
  } catch {
    /* corrupt — start clean */
  }
  return [];
}

function write(items: ElementItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* quota — keep newest 24 */
    try {
      localStorage.setItem(KEY, JSON.stringify(items.slice(0, 24)));
    } catch {
      /* give up quietly */
    }
  }
}

export function loadElements(): ElementItem[] {
  return read();
}

export function saveElement(e: ElementItem) {
  write([e, ...read().filter((x) => x.id !== e.id && x.tag !== e.tag)]);
}

export function deleteElement(id: string) {
  write(read().filter((x) => x.id !== id));
}

// "Max the husky!" -> "max-the-husky"; unique against the library.
export function slugifyTag(label: string, existing: ElementItem[]): string {
  const base =
    label
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "element";
  let tag = base;
  let n = 2;
  while (existing.some((e) => e.tag === tag)) tag = `${base}-${n++}`;
  return tag;
}

// Which element mechanism a model supports (drives the @ button + copy).
export type ElementMode = "kling" | "ordered-image" | "image-ref" | null;

export function elementMode(model: ModelKey): ElementMode {
  const def = modelDef(model);
  if (def.type !== "video" || def.falMotionControl) return null;
  const spec = def.videoParams;
  if (!spec) return null;
  if (spec.refRoles.includes("element")) return "kling";
  if (!spec.refRoles.includes("reference")) return null;
  if (def.falSlugReference?.startsWith("google/")) return "image-ref";
  if (def.falReferenceImagesField) return null; // grok: no documented tokens
  return "ordered-image"; // seedance family
}

// The @tags actually present in a prompt, in order of first appearance.
export function tagsInPrompt(prompt: string, library: ElementItem[]): ElementItem[] {
  const found: ElementItem[] = [];
  for (const m of prompt.matchAll(/@([a-z0-9_-]+)/gi)) {
    const el = library.find((e) => e.tag === m[1].toLowerCase());
    if (el && !found.includes(el)) found.push(el);
  }
  return found;
}

export type PlannedRef = { path?: string; jobId?: string; role: RefRole };

// Compile prompt tags for a model: rewrites @tag into the model's native
// addressing and returns the refs to append to the submission.
//
// `existingRefs` = the tray refs already being sent (role matters: seedance
// numbering counts start frames first, then references in order).
export function resolveElements(
  model: ModelKey,
  prompt: string,
  existingRefs: { role: RefRole; kind: string }[],
  library: ElementItem[],
): { prompt: string; extraRefs: PlannedRef[] } {
  const mode = elementMode(model);
  const used = mode ? tagsInPrompt(prompt, library) : [];
  if (!mode || used.length === 0) return { prompt, extraRefs: [] };

  let out = prompt;
  const extraRefs: PlannedRef[] = [];

  if (mode === "kling") {
    used.forEach((el, i) => {
      out = out.replace(new RegExp(`@${el.tag}\\b`, "gi"), `@Element${i + 1}`);
      extraRefs.push({ path: el.path, jobId: el.jobId, role: "element" });
    });
    return { prompt: out, extraRefs };
  }

  // Reference-image numbering: ordered image list = start frames, then
  // reference images (tray order), then the elements we append here.
  const startCount = existingRefs.filter(
    (r) => r.role === "start" && r.kind === "image",
  ).length;
  const refCount = existingRefs.filter(
    (r) => r.role === "reference" && r.kind === "image",
  ).length;
  used.forEach((el, i) => {
    const index = startCount + refCount + i; // 0-based position in image list
    const token = mode === "image-ref" ? `<IMAGE_REF_${index}>` : `@Image${index + 1}`;
    out = out.replace(new RegExp(`@${el.tag}\\b`, "gi"), token);
    extraRefs.push({ path: el.path, jobId: el.jobId, role: "reference" });
  });
  return { prompt: out, extraRefs };
}
