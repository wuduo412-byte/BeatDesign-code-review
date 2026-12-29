// UGC Lab persistence (localStorage): projects + the Cast library.
// Quota-fallback and normalize patterns follow lib/film/projects-store.ts.

import { buildScript } from "@/lib/ugc/formats";
import type { CastMember, UgcDraft, UgcProject } from "@/lib/ugc/types";

const KEY = "appname.ugc.v1";
const CAST_KEY = "appname.ugc.cast.v1";

type StoreShape = { projects: UgcProject[] };
type CastShape = { members: CastMember[] };

export function defaultDraft(): UgcDraft {
  const base = {
    productName: "",
    benefits: ["", "", ""],
    products: [],
    hookId: "cozy-review",
    settingId: "bedroom",
    formatId: "review",
    toneId: "casual",
    style: "ugc" as const,
    scriptTouched: false,
    promptText: "",
    promptEdited: false,
    quality: "720p" as const,
    aspect: "9:16" as const,
    seconds: 10,
    batch: 1 as const,
  };
  return {
    ...base,
    script: buildScript({
      formatId: base.formatId,
      toneId: base.toneId,
      productName: base.productName,
      benefits: base.benefits,
      seconds: base.seconds,
    }),
  };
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
  return { projects: [] };
}

function write(store: StoreShape, keepId?: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Quota: shed the bulk (gens) first, then trim projects, never the one
    // being saved.
    try {
      const slim = {
        projects: store.projects.map((p) => ({ ...p, gens: p.gens.slice(0, 8) })),
      };
      localStorage.setItem(KEY, JSON.stringify(slim));
      return;
    } catch {
      /* fall through */
    }
    try {
      const ordered = [...store.projects].sort((a, b) => b.updatedAt - a.updatedAt);
      const kept = ordered.slice(0, 6);
      if (keepId && !kept.some((p) => p.id === keepId)) {
        const incoming = ordered.find((p) => p.id === keepId);
        if (incoming) kept[kept.length - 1] = incoming;
      }
      localStorage.setItem(KEY, JSON.stringify({ projects: kept }));
    } catch {
      /* give up silently */
    }
  }
}

// Normalize a loaded draft so corrupt/older docs never crash a render.
function normalizeDraft(draft: UgcDraft): UgcDraft {
  const d = { ...defaultDraft(), ...draft };
  d.benefits = Array.isArray(d.benefits) ? [...d.benefits.slice(0, 3)] : ["", "", ""];
  while (d.benefits.length < 3) d.benefits.push("");
  d.products = (Array.isArray(d.products) ? d.products : []).filter(
    (r) => r && typeof r.url === "string",
  );
  d.script = (Array.isArray(d.script) ? d.script : []).map((b) => ({
    ...b,
    seconds: Math.max(1, Math.min(15, Math.round(b.seconds || 2))),
    line: typeof b.line === "string" ? b.line : "",
  }));
  d.batch = Math.max(1, Math.min(4, Math.round(d.batch || 1))) as UgcDraft["batch"];
  d.seconds = Math.max(6, Math.min(15, Math.round(d.seconds || 10)));
  if (!["480p", "720p", "1080p", "4k"].includes(d.quality)) d.quality = "720p";
  if (!["9:16", "1:1", "16:9"].includes(d.aspect)) d.aspect = "9:16";
  if (d.style !== "commercial") d.style = "ugc";
  if (typeof d.promptText !== "string") d.promptText = "";
  d.promptEdited = d.promptEdited === true;
  return d;
}

export function loadProjects(): UgcProject[] {
  return read().projects.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getProject(id: string): UgcProject | undefined {
  const project = read().projects.find((p) => p.id === id);
  if (project) project.draft = normalizeDraft(project.draft);
  return project;
}

export function saveProject(project: UgcProject) {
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

export function newProject(name?: string): UgcProject {
  return {
    id: `ugc_${Math.random().toString(36).slice(2, 10)}`,
    name: name ?? "Untitled ad",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    draft: defaultDraft(),
    gens: [],
  };
}

// ---- Cast library ----

function readCast(): CastShape {
  if (typeof window === "undefined") return { members: [] };
  try {
    const raw = localStorage.getItem(CAST_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CastShape;
      if (Array.isArray(parsed.members)) return parsed;
    }
  } catch {
    /* corrupt — start clean */
  }
  return { members: [] };
}

export function loadCast(): CastMember[] {
  return readCast().members.sort((a, b) => b.createdAt - a.createdAt);
}

export function saveCastMember(member: CastMember) {
  const cast = readCast();
  const i = cast.members.findIndex((m) => m.id === member.id);
  if (i >= 0) cast.members[i] = member;
  else cast.members.unshift(member);
  try {
    localStorage.setItem(CAST_KEY, JSON.stringify(cast));
  } catch {
    try {
      localStorage.setItem(CAST_KEY, JSON.stringify({ members: cast.members.slice(0, 24) }));
    } catch {
      /* give up silently */
    }
  }
}

export function deleteCastMember(id: string) {
  const cast = readCast();
  cast.members = cast.members.filter((m) => m.id !== id);
  try {
    localStorage.setItem(CAST_KEY, JSON.stringify(cast));
  } catch {
    /* ignore */
  }
}

export function newCastId(): string {
  return `cast_${Math.random().toString(36).slice(2, 9)}`;
}
