// Film Studio v3 data model. Client-safe (no server imports).
// One backend model ("Film Pro 3.0" = Seedance 2.0 on fal — never shown),
// one compiled prompt (lib/film/prompt.ts): every UI control translates to
// prompt language, exactly how Higgsfield's Cinema Studio works (fal exposes
// no camera/genre/grade params on any video model).

export type FilmQuality = "480p" | "720p" | "1080p" | "4k";

// How the (required) anchor image is used: hard first frame vs style/subject
// reference (routes to Seedance's reference-to-video endpoint).
export type StartMode = "start" | "reference";

export type ShotMode = "single" | "auto" | "manual";

// A media anchor (uploaded file or one of the user's succeeded generations).
export type FrameRef = {
  url: string; // preview URL (signed)
  path?: string; // storage path (uploads)
  jobId?: string; // own succeeded job (recents)
  name?: string;
};

// Movie-panel reference media (cast/props/setting/motion references), capped
// to the model's native reference-to-video limits.
export type MediaKind = "image" | "video";
export type MediaRef = FrameRef & { kind: MediaKind };

// One card in the manual multi-shot editor.
export type ManualShot = {
  id: string;
  prompt: string; // what happens in this shot
  cameraId: string;
  seconds: number; // 1–15, sum of all shots 4–15
};

export type FilmDraft = {
  scene: string; // the scene description (single/auto modes)
  startFrame?: FrameRef; // REQUIRED to generate
  startMode: StartMode;
  endFrame?: FrameRef; // optional, start mode only
  refs: MediaRef[]; // movie panel — extra image/video references
  cameraId: string;
  gradeId: string; // lib/film/grades.ts ("none" = model default)
  quality: FilmQuality;
  aspectRatio: string; // "auto" follows the start frame
  audio: boolean;
  batch: 1 | 2 | 3 | 4;
  mode: ShotMode;
  shots: ManualShot[];
  seconds: number; // total duration (manual mode derives from shot sum)
  extendFromJobId?: string; // continue from a previous take (video reference)
};

export type CompiledFilm = {
  prompt: string;
  params: {
    seconds: number;
    aspect_ratio?: string;
    resolution: string;
    generate_audio: boolean;
  };
  inputRefs: { path?: string; jobId?: string; role: "start" | "end" | "reference" }[];
  cost: number; // credits per generation (batch multiplies in the UI)
  warnings: string[];
  durationOk: boolean; // false when the (manual) shot total isn't a valid duration
  shotCount: number;
};

export type FilmGenStatus = "generating" | "succeeded" | "failed";

// A take belonging to a project (the job lives in the DB; this is the
// project-side record for display/extend).
export type FilmGen = {
  jobId: string;
  status: FilmGenStatus;
  url?: string;
  createdAt: number;
  cost: number;
  seconds: number;
  quality?: string;
  cameraLabel: string;
  gradeLabel: string;
  promptSummary: string;
  error?: string;
};

export type FilmProject = {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  draft: FilmDraft;
  gens: FilmGen[];
};
