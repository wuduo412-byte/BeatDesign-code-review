// Film Studio v3 project persistence (localStorage). Projects hold a director
// draft + the takes generated inside them (jobs stay in the DB).
// Migrates the v2 wizard store (appname.film.v2) on first load.

import type { FilmDraft, FilmGen, FilmProject } from "@/lib/film/types";
import { cameraById } from "@/lib/film/cameras";

const KEY = "appname.film.v3";
const LEGACY_KEY = "appname.film.v2";

type StoreShape = { projects: FilmProject[] };

export function defaultDraft(): FilmDraft {
  return {
    scene: "",
    startMode: "start",
    refs: [],
    cameraId: "push-in",
    gradeId: "none",
    quality: "1080p",
    aspectRatio: "auto",
    audio: true,
    batch: 1,
    mode: "single",
    shots: [],
    seconds: 8,
  };
}

// v2 genre presets → nearest grade in the new library.
const GENRE_TO_GRADE: Record<string, string> = {
  action: "teal-orange",
  horror: "emerald-anxiety",
  noir: "tungsten-noir",
  comedy: "warm-kodak",
  western: "desert-amber",
  drama: "milky-indie",
  epic: "teal-orange",
  "sci-fi": "mono-cyan",
};

function migrateLegacy(store: StoreShape) {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return;
    const v2 = JSON.parse(raw) as {
      projects?: {
        id: string;
        name: string;
        createdAt: number;
        updatedAt: number;
        draft?: {
          startFrame?: FilmDraft["startFrame"];
          endFrame?: FilmDraft["endFrame"];
          aspectRatio?: string;
          cameraId?: string;
          genreId?: string;
          audio?: boolean;
          resolution?: string;
          prompt?: string;
          mode?: string;
          shots?: { id: string; prompt: string; cameraId: string; seconds: number }[];
          seconds?: number;
          batch?: number;
        };
        gens?: (Partial<FilmGen> & { genreLabel?: string })[];
      }[];
    };
    for (const p of v2.projects ?? []) {
      const d = p.draft ?? {};
      const draft: FilmDraft = {
        ...defaultDraft(),
        scene: d.prompt ?? "",
        startFrame: d.startFrame,
        endFrame: d.endFrame,
        aspectRatio: d.aspectRatio ?? "auto",
        // v2 camera ids mostly survive; cameraById falls back safely.
        cameraId: cameraById(d.cameraId === "pull-out" ? "pull-back" : (d.cameraId ?? "push-in")).id,
        gradeId: GENRE_TO_GRADE[d.genreId ?? ""] ?? "none",
        audio: d.audio !== false,
        quality: d.resolution === "480p" || d.resolution === "720p" ? d.resolution : "1080p",
        mode: d.mode === "auto" || d.mode === "manual" ? d.mode : "single",
        shots: (d.shots ?? []).map((s) => ({
          id: s.id,
          prompt: s.prompt ?? "",
          cameraId: cameraById(s.cameraId === "pull-out" ? "pull-back" : s.cameraId).id,
          seconds: Math.max(1, Math.min(15, Math.round(s.seconds || 3))),
        })),
        seconds: Math.max(4, Math.min(15, Math.round(d.seconds || 8))),
        batch: Math.max(1, Math.min(4, Math.round(d.batch || 1))) as FilmDraft["batch"],
      };
      const gens: FilmGen[] = (p.gens ?? [])
        .filter((g) => g.jobId)
        .map((g) => ({
          jobId: g.jobId!,
          status: g.status === "succeeded" ? "succeeded" : "failed",
          url: g.url,
          createdAt: g.createdAt ?? p.updatedAt,
          cost: g.cost ?? 0,
          seconds: g.seconds ?? 5,
          cameraLabel: g.cameraLabel ?? "—",
          gradeLabel: g.genreLabel ?? g.gradeLabel ?? "—",
          promptSummary: g.promptSummary ?? "",
          error: g.error,
        }));
      store.projects.push({
        id: p.id,
        name: p.name || "Imported film",
        createdAt: p.createdAt ?? p.updatedAt,
        updatedAt: p.updatedAt,
        draft,
        gens,
      });
    }
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* ignore broken legacy data */
  }
}

function read(): StoreShape {
  if (typeof window === "undefined") return { projects: [] };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoreShape;
      if (Array.isArray(parsed.projects)) return parsed;
    }
  } catch {
    /* corrupt — start clean */
  }
  const fresh: StoreShape = { projects: [] };
  migrateLegacy(fresh);
  if (fresh.projects.length) write(fresh);
  return fresh;
}

function write(store: StoreShape, keepId?: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Quota exceeded. First shed the bulk (each project's `gens` array) rather
    // than whole projects, keeping every project openable.
    try {
      const slim = {
        projects: store.projects.map((p) => ({ ...p, gens: p.gens.slice(0, 8) })),
      };
      localStorage.setItem(KEY, JSON.stringify(slim));
      return;
    } catch {
      /* still too big — fall through to trimming projects */
    }
    try {
      // Trim to the most-recent projects, but NEVER drop the one being saved.
      const ordered = [...store.projects].sort((a, b) => b.updatedAt - a.updatedAt);
      const kept = ordered.slice(0, 6);
      if (keepId && !kept.some((p) => p.id === keepId)) {
        const incoming = ordered.find((p) => p.id === keepId);
        if (incoming) kept[kept.length - 1] = incoming;
      }
      localStorage.setItem(KEY, JSON.stringify({ projects: kept }));
    } catch {
      /* quota — give up silently */
    }
  }
}

export function loadProjects(): FilmProject[] {
  return read().projects.sort((a, b) => b.updatedAt - a.updatedAt);
}

// Normalize a loaded draft so a corrupt/partial document can never crash a
// render (registry churn, hand-edited storage, older shapes).
function normalizeDraft(draft: FilmDraft): FilmDraft {
  const d = { ...defaultDraft(), ...draft };
  d.cameraId = cameraById(d.cameraId).id;
  d.batch = Math.max(1, Math.min(4, Math.round(d.batch || 1))) as FilmDraft["batch"];
  d.seconds = Math.max(4, Math.min(15, Math.round(d.seconds || 8)));
  d.shots = (Array.isArray(d.shots) ? d.shots : []).map((s) => ({
    ...s,
    cameraId: cameraById(s.cameraId).id,
    seconds: Math.max(1, Math.min(15, Math.round(s.seconds || 3))),
  }));
  if (d.startMode !== "reference") d.startMode = "start";
  d.refs = (Array.isArray(d.refs) ? d.refs : []).filter(
    (r) => r && typeof r.url === "string" && (r.kind === "image" || r.kind === "video"),
  );
  if (!["single", "auto", "manual"].includes(d.mode)) d.mode = "single";
  if (!["480p", "720p", "1080p", "4k"].includes(d.quality)) d.quality = "1080p";
  return d;
}

export function getProject(id: string): FilmProject | undefined {
  const project = read().projects.find((p) => p.id === id);
  if (project) project.draft = normalizeDraft(project.draft);
  return project;
}

export function saveProject(project: FilmProject) {
  const store = read();
  const keepId = project.id;
  const i = store.projects.findIndex((p) => p.id === project.id);
  project.updatedAt = Date.now();
  if (i >= 0) store.projects[i] = project;
  else store.projects.unshift(project);
  write(store, keepId);
}

export function deleteProject(id: string) {
  const store = read();
  store.projects = store.projects.filter((p) => p.id !== id);
  write(store);
}

export function newProject(name?: string): FilmProject {
  return {
    id: `film_${Math.random().toString(36).slice(2, 10)}`,
    name: name ?? "Untitled film",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    draft: defaultDraft(),
    gens: [],
  };
}

export function newShotId(): string {
  return `ms_${Math.random().toString(36).slice(2, 9)}`;
}
