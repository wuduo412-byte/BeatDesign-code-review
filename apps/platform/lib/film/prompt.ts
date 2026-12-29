// Film Studio prompt engine: FilmDraft → exact /api/generate request.
// Deterministic and pure — no LLM in the loop, no raw prompt shown to users.
//
// The structure synthesizes the strongest published Seedance 2.0 systems
// (verified 2026-07-06):
//  - Higgsfield's own Seedance guide: state shot count / total duration /
//    aspect UP FRONT; style + grade as technical specs; tell the model what
//    the camera is NOT doing; numbered shots with camera relative to action.
//  - Dan Kieft's master template: metadata sections (FORMAT/STYLE/COLOR/
//    AUDIO/LOGIC) then `---` then timestamped SHOT lines; ≤2–3 actions per
//    second; logic rules against duplicates/drift.
//  - ByteDance's official timeline prompting: [a-b seconds] ranges are hard
//    editorial cut instructions.

import { computeCost } from "@/lib/cost";
import { modelDef } from "@/lib/models";
import { cameraById } from "@/lib/film/cameras";
import { gradeById } from "@/lib/film/grades";
import type { CompiledFilm, FilmDraft } from "@/lib/film/types";

// The one backend engine, sold as "Film Pro 3.0". Seedance 2.0 won the
// research shoot-out: only fal video model with 4K output, start+end frames,
// bundled audio, reference-to-video (scene extension) and the strongest
// multi-shot control (timeline syntax). Kling 3.0 caps at 1080p on fal.
export const FILM_MODEL = "seedance-2" as const;
export const FILM_MODEL_LABEL = "Film Pro 3.0";

export const FILM_MIN_SECONDS = 4;
export const FILM_MAX_SECONDS = 15;
export const FILM_MIN_SHOTS = 2;
export const FILM_MAX_SHOTS = 6; // ~2.5s/shot floor at 15s keeps beats readable
export const FILM_QUALITIES = ["480p", "720p", "1080p", "4k"] as const;
export const FILM_ASPECTS = ["auto", "16:9", "21:9", "9:16", "4:3", "3:4", "1:1"] as const;

// Movie-panel caps = the model's native reference-to-video limits (registry).
const REF_SPEC = modelDef(FILM_MODEL).videoParams!;
export const FILM_MAX_REF_IMAGES = REF_SPEC.maxReferenceImages ?? 0;
export const FILM_MAX_REF_VIDEOS = REF_SPEC.maxReferenceVideos ?? 0;

const STYLE_BASE =
  "Cinematic live-action feature film, photorealistic, natural motion blur, rich texture, filmic depth of field.";

const AVOID =
  "Avoid: jitter, warped anatomy, temporal flicker, identity drift, on-screen text, subtitles, logos, watermarks.";

const clean = (s: string) => s.trim().replace(/\s+/g, " ");

// Ensure prose ends with terminal punctuation so joined sections stay readable.
const sentence = (s: string) => {
  const t = clean(s);
  if (!t) return "";
  return /[.!?…"”]$/.test(t) ? t : `${t}.`;
};

export function buildFilmPrompt(draft: FilmDraft, seconds: number): string {
  const cam = cameraById(draft.cameraId);
  const grade = gradeById(draft.gradeId);
  const scene = sentence(draft.scene);

  // ---- Metadata sections (order per the master template) ----
  const format =
    draft.mode === "manual" && draft.shots.length >= FILM_MIN_SHOTS
      ? `${draft.shots.length} shots`
      : draft.mode === "auto"
        ? "multi-shot sequence with natural editorial cuts"
        : "1 continuous shot";
  const aspect = draft.aspectRatio !== "auto" ? `, ${draft.aspectRatio} aspect ratio` : "";

  const lines: string[] = [];
  lines.push(`FORMAT: ${format}, ${seconds} seconds total${aspect}.`);
  lines.push(`STYLE: ${STYLE_BASE}`);
  if (grade.prompt) lines.push(`COLOR GRADE: ${grade.prompt}`);
  if (draft.audio) {
    lines.push(
      "AUDIO: cinematic sound design — ambient environment and diegetic sound effects synced to the action.",
    );
  }

  const refImages = draft.refs.filter((r) => r.kind === "image").length;
  const refVideos = draft.refs.filter((r) => r.kind === "video").length;
  if (refImages > 0 || refVideos > 0) {
    const parts: string[] = [];
    if (refImages > 0)
      parts.push(
        "the attached reference images define the characters, wardrobe, objects and setting — match them exactly",
      );
    if (refVideos > 0)
      parts.push(
        "the attached reference videos define the motion style and continuity — follow them",
      );
    lines.push(`REFERENCES: ${parts.join("; ")}.`);
  }

  const logic: string[] = [];
  if (draft.extendFromJobId) {
    logic.push(
      "Continue seamlessly from the reference video's final moment, matching its subjects, lighting and camera style.",
    );
  }
  if (draft.startFrame) {
    logic.push(
      draft.startMode === "reference"
        ? "Match the subjects, wardrobe and visual style of the reference image."
        : "The start frame defines the look — preserve its composition, characters, wardrobe, lighting and colors.",
    );
  }
  if (draft.endFrame && draft.startMode === "start") {
    logic.push("The scene resolves naturally into the end frame's composition by the final second.");
  }
  logic.push("Keep every character consistent across the whole video — no duplicates, no identity drift.");
  logic.push(AVOID);
  lines.push(`LOGIC: ${logic.join(" ")}`);
  lines.push("---");

  // ---- Shots (timeline ranges = hard cut instructions) ----
  if (draft.mode === "manual" && draft.shots.length >= FILM_MIN_SHOTS) {
    let t = 0;
    for (let i = 0; i < draft.shots.length; i++) {
      const s = draft.shots[i];
      const from = t;
      t += s.seconds;
      const shotCam = cameraById(s.cameraId);
      lines.push(
        `SHOT ${i + 1} [${from}-${t} seconds]: Camera: ${shotCam.prompt}. ${sentence(s.prompt)}`,
      );
    }
  } else if (draft.mode === "auto") {
    lines.push(
      `SEQUENCE [0-${seconds} seconds]: ${scene} Direct the cuts like a film editor — break the action into distinct shots at natural beats, varying framing between wide, medium and close-up. Opening camera: ${cam.prompt}.`,
    );
  } else {
    lines.push(
      `SHOT 1 [0-${seconds} seconds]: One continuous take, no cuts, no angle changes. Camera: ${cam.prompt}. ${scene}`,
    );
  }

  return lines.filter(Boolean).join("\n");
}

export function compileFilm(
  draft: FilmDraft,
  opts?: { passthrough?: boolean },
): CompiledFilm {
  const def = modelDef(FILM_MODEL);
  const spec = def.videoParams!;
  const warnings: string[] = [];

  // ---- Duration ----
  let seconds = draft.seconds;
  const manual = draft.mode === "manual" && draft.shots.length >= FILM_MIN_SHOTS;
  if (manual) {
    seconds = draft.shots.reduce((a, s) => a + s.seconds, 0);
  } else if (!spec.durations.includes(seconds)) {
    seconds = spec.durations.reduce((a, b) =>
      Math.abs(b - seconds) < Math.abs(a - seconds) ? b : a,
    );
    warnings.push(`Duration adjusted to ${seconds}s`);
  }
  const durationOk = spec.durations.includes(seconds);
  if (!durationOk) {
    warnings.push(
      `Shots total ${seconds}s — adjust them to sum to ${FILM_MIN_SECONDS}–${FILM_MAX_SECONDS}s`,
    );
  }

  // ---- Prompt ----
  const prompt = buildFilmPrompt(draft, seconds);

  // ---- Refs ----
  const inputRefs: CompiledFilm["inputRefs"] = [];
  if (draft.startFrame) {
    const role = draft.startMode === "reference" ? ("reference" as const) : ("start" as const);
    inputRefs.push(
      draft.startFrame.jobId
        ? { jobId: draft.startFrame.jobId, role }
        : { path: draft.startFrame.path, role },
    );
  }
  // End frames pair with a hard start frame only (server enforces the same).
  if (draft.endFrame && draft.startMode === "start") {
    inputRefs.push(
      draft.endFrame.jobId
        ? { jobId: draft.endFrame.jobId, role: "end" }
        : { path: draft.endFrame.path, role: "end" },
    );
  } else if (draft.endFrame) {
    warnings.push("End frames need a hard start frame — switch the anchor back to “Start frame”");
  }
  if (draft.extendFromJobId) {
    inputRefs.push({ jobId: draft.extendFromJobId, role: "reference" });
  }

  // Movie-panel references, capped to the model's native limits. A
  // reference-mode anchor consumes one image slot; extending consumes one
  // video slot — never compile a request the server is guaranteed to reject.
  const imageBudget =
    FILM_MAX_REF_IMAGES - (draft.startFrame && draft.startMode === "reference" ? 1 : 0);
  const videoBudget = FILM_MAX_REF_VIDEOS - (draft.extendFromJobId ? 1 : 0);
  const refImages = draft.refs.filter((r) => r.kind === "image");
  const refVideos = draft.refs.filter((r) => r.kind === "video");
  if (refImages.length > imageBudget || refVideos.length > videoBudget) {
    warnings.push(
      `Movie panel trimmed to the engine's limits (${FILM_MAX_REF_IMAGES} images, ${FILM_MAX_REF_VIDEOS} videos)`,
    );
  }
  for (const r of [...refImages.slice(0, Math.max(0, imageBudget)), ...refVideos.slice(0, Math.max(0, videoBudget))]) {
    inputRefs.push(r.jobId ? { jobId: r.jobId, role: "reference" } : { path: r.path, role: "reference" });
  }

  // ---- Params ----
  const resolution = spec.resolution!.options.includes(draft.quality)
    ? draft.quality
    : spec.resolution!.default;
  const params: CompiledFilm["params"] = {
    seconds,
    resolution,
    generate_audio: draft.audio,
  };
  if (spec.aspectRatio!.options.includes(draft.aspectRatio)) {
    params.aspect_ratio = draft.aspectRatio;
  }

  const cost = computeCost(
    FILM_MODEL,
    { seconds, resolution, audio: draft.audio },
    { passthrough: opts?.passthrough },
  );

  const shotCount = manual ? draft.shots.length : draft.mode === "auto" ? 3 : 1;

  return { prompt, params, inputRefs, cost, warnings, durationOk, shotCount };
}
