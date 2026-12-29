"use client";
import { clientErrorMessage, readJson } from "@/lib/client-api";
import { uploadFile } from "@/lib/upload";

import { friendlyJobError } from "@/lib/errors";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Aperture,
  ChevronLeft,
  Clapperboard,
  Coins,
  Download,
  Film,
  ImagePlus,
  Loader2,
  Minus,
  Palette,
  Plus,
  RefreshCcw,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { UpgradeModal, upsellFrom, type Upsell } from "@/components/app/upgrade-modal";
import { compareAtCredits, formatUsd } from "@/lib/cost";
import { planAllows } from "@/lib/plans";
import { cameraById } from "@/lib/film/cameras";
import { gradeById } from "@/lib/film/grades";
import {
  compileFilm,
  FILM_ASPECTS,
  FILM_MAX_REF_IMAGES,
  FILM_MAX_REF_VIDEOS,
  FILM_MAX_SECONDS,
  FILM_MAX_SHOTS,
  FILM_MIN_SECONDS,
  FILM_MIN_SHOTS,
  FILM_MODEL_LABEL,
  FILM_QUALITIES,
} from "@/lib/film/prompt";
import { getProject, newProject, newShotId, saveProject } from "@/lib/film/projects-store";
import type { FilmDraft, FilmGen, FilmProject, FrameRef, MediaRef } from "@/lib/film/types";
import { Dropdown } from "@/components/app/dropdown";
import { RefImage } from "@/components/app/ref-image";
import { CameraModal } from "@/components/film/camera-modal";
import { GradeModal } from "@/components/film/grade-modal";
import { FilmModal } from "@/components/film/film-modal";

export type RecentMedia = { jobId: string; url: string; kind: "image" | "video" };

// Per-shot accent colors (Higgsfield-style: the shared Movement/Duration
// controls tint to the selected shot so you always know what you're editing).
const SHOT_ACCENTS = ["#5aa8f0", "#e5487c", "#f0b45a", "#6fd08c", "#b18cff", "#5ad0f0"];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchJobStatus(jobId: string, tries = 3): Promise<{
  status: "queued" | "processing" | "succeeded" | "failed";
  outputUrl?: string | null;
  error?: string | null;
}> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`/api/jobs/${jobId}`);
      if (!r.ok) throw new Error(`status ${r.status}`);
      return await readJson(r);
    } catch (e) {
      lastErr = e;
      await sleep(1000);
    }
  }
  throw lastErr;
}

const DIRECTING = [
  "Reading the scene…",
  "Blocking the camera…",
  "Setting the lights…",
  "Applying the grade…",
  "Rolling…",
  "Rendering your film…",
];

const QUALITY_LABEL: Record<string, string> = {
  "480p": "480p", "720p": "720p", "1080p": "1080p", "4k": "4K",
};
const START_MODE_LABEL: Record<string, string> = {
  start: "Start frame",
  reference: "Style reference",
};
const SHOT_MODE_LABEL: Record<string, string> = {
  single: "Single shot",
  auto: "Auto cuts",
  manual: "Shot by shot",
};

export function FilmConsole({
  projectId,
  balance: initialBalance,
  passthrough = false,
  recentMedia = [],
  plan = null,
  isAdmin = false,
}: {
  projectId: string;
  balance: number;
  passthrough?: boolean;
  recentMedia?: RecentMedia[];
  plan?: string | null;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const homeHref = pathname.startsWith("/dev") ? "/dev/film" : "/film";
  const [project, setProject] = useState<FilmProject | null>(null);
  const [balance, setBalance] = useState(initialBalance);
  const [generating, setGenerating] = useState(false);
  const [caption, setCaption] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [upsell, setUpsell] = useState<Upsell | null>(null);
  const [modal, setModal] = useState<
    "camera" | "grade" | "frame-start" | "frame-end" | "movie" | null
  >(null);
  const [activeShotId, setActiveShotId] = useState<string | null>(null);
  const projectRef = useRef<FilmProject | null>(null);
  projectRef.current = project;

  useEffect(() => setBalance(initialBalance), [initialBalance]);

  // Load or create the project.
  useEffect(() => {
    const p = getProject(projectId) ?? { ...newProject(), id: projectId };
    setProject(p);
  }, [projectId]);

  // Resume polling for takes that were mid-generation when the page was left.
  useEffect(() => {
    if (!project) return;
    const pending = project.gens.filter((g) => g.status === "generating");
    if (pending.length === 0) return;
    let cancelled = false;
    for (const gen of pending) {
      void (async () => {
        try {
          let status = "processing";
          let url: string | null | undefined;
          let lastError: string | null = null;
          while (!cancelled && (status === "processing" || status === "queued")) {
            const j = await fetchJobStatus(gen.jobId);
            status = j.status;
            url = j.outputUrl;
            lastError = j.error ?? lastError;
            if (status === "processing" || status === "queued") await sleep(3000);
          }
          if (cancelled) return;
          setProject((prev) =>
            prev
              ? {
                  ...prev,
                  gens: prev.gens.map((g) =>
                    g.jobId === gen.jobId
                      ? {
                          ...g,
                          status: status === "succeeded" ? "succeeded" : "failed",
                          url: url ?? undefined,
                          error: status === "failed" ? friendlyJobError(lastError) : undefined,
                        }
                      : g,
                  ),
                }
              : prev,
          );
        } catch {
          if (cancelled) return;
          setProject((prev) =>
            prev
              ? {
                  ...prev,
                  gens: prev.gens.map((g) =>
                    g.jobId === gen.jobId
                      ? { ...g, status: "failed", error: "Lost connection — reopen to retry." }
                      : g,
                  ),
                }
              : prev,
          );
        }
      })();
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id]);

  // Autosave (debounced), skipping the very first render after load.
  const firstSave = useRef(true);
  useEffect(() => {
    if (!project) return;
    if (firstSave.current) {
      firstSave.current = false;
      return;
    }
    const t = setTimeout(() => saveProject(project), 500);
    return () => clearTimeout(t);
  }, [project]);

  // Flush the latest project on unmount — never drop a mid-flight save.
  useEffect(() => {
    return () => {
      if (projectRef.current) saveProject(projectRef.current);
    };
  }, []);

  useEffect(() => {
    if (!generating) return;
    const t = setInterval(() => setCaption((c) => (c + 1) % DIRECTING.length), 2600);
    return () => clearInterval(t);
  }, [generating]);

  const draft = project?.draft;
  const patch = useCallback((p: Partial<FilmDraft>) => {
    setProject((prev) => (prev ? { ...prev, draft: { ...prev.draft, ...p } } : prev));
  }, []);

  const compiled = useMemo(
    () => (draft ? compileFilm(draft, { passthrough }) : null),
    [draft, passthrough],
  );

  const manual = draft?.mode === "manual";
  const shotSum = draft?.shots.reduce((a, s) => a + s.seconds, 0) ?? 0;
  const storyReady = manual
    ? (draft?.shots.length ?? 0) >= FILM_MIN_SHOTS && !!draft?.shots.every((s) => s.prompt.trim())
    : !!draft?.scene.trim();
  const totalCost = compiled ? compiled.cost * (draft?.batch ?? 1) : 0;
  const insufficient = totalCost > balance;
  const durationOk = compiled?.durationOk ?? true;
  const videoLocked = !(isAdmin && plan == null) && !planAllows(plan, "video");
  const canGenerate =
    !!draft?.startFrame && storyReady && durationOk && !generating && !insufficient;

  async function generate() {
    const proj = projectRef.current;
    if (!proj || !compiled || !canGenerate) return;
    setError(null);
    setGenerating(true);
    try {
      for (let i = 0; i < (proj.draft.batch ?? 1); i++) {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            model: "seedance-2",
            prompt: compiled.prompt,
            inputRefs: compiled.inputRefs,
            params: compiled.params,
          }),
        });
        const data = await readJson(res);
        if (!res.ok) {
          const u = upsellFrom(res.status, data, plan);
          if (u) setUpsell(u);
          else setError(data.error ?? "Generation failed");
          break;
        }
        const jobId: string = data.jobId;
        const gen: FilmGen = {
          jobId,
          status: "generating",
          createdAt: Date.now(),
          cost: compiled.cost,
          seconds: compiled.params.seconds,
          quality: QUALITY_LABEL[proj.draft.quality] ?? proj.draft.quality,
          cameraLabel:
            proj.draft.mode === "manual"
              ? `${proj.draft.shots.length} shots`
              : cameraById(proj.draft.cameraId).label,
          gradeLabel: gradeById(proj.draft.gradeId).label,
          promptSummary: (proj.draft.mode === "manual"
            ? proj.draft.shots[0]?.prompt ?? ""
            : proj.draft.scene
          ).slice(0, 120),
        };
        setProject((prev) => (prev ? { ...prev, gens: [gen, ...prev.gens] } : prev));

        let status = data.status as "queued" | "processing" | "succeeded" | "failed";
        let lastError: string | null = data.error ?? null;
        let url: string | null | undefined;
        while (status === "processing" || status === "queued") {
          await sleep(3000);
          const j = await fetchJobStatus(jobId);
          status = j.status;
          lastError = j.error ?? lastError;
          url = j.outputUrl;
        }
        if (status === "succeeded" && !url) {
          url = (await fetchJobStatus(jobId)).outputUrl;
        }
        const failMsg = status === "failed" ? friendlyJobError(lastError) : undefined;
        setProject((prev) =>
          prev
            ? {
                ...prev,
                gens: prev.gens.map((g) =>
                  g.jobId === jobId
                    ? {
                        ...g,
                        status: status === "succeeded" ? "succeeded" : "failed",
                        url: url ?? undefined,
                        error: failMsg,
                      }
                    : g,
                ),
              }
            : prev,
        );
        if (status !== "succeeded") {
          setError(failMsg ?? "Generation failed");
          break;
        }
      }
    } catch (e) {
      console.error("film generation error:", e);
      setError(
        "Connection lost while checking the result — it may still be finishing. Check back in a moment.",
      );
    } finally {
      setGenerating(false);
      router.refresh();
    }
  }

  function extendFrom(gen: FilmGen) {
    patch({ extendFromJobId: gen.jobId, mode: "single" });
    setError(null);
  }

  if (!project || !draft || !compiled) {
    return (
      <div
        data-theme="dark"
        className="film-console grid flex-1 place-items-center text-[14px] text-[var(--sub)]"
      >
        Loading Film Studio…
      </div>
    );
  }

  const grade = gradeById(draft.gradeId);
  const warnings = [...compiled.warnings];

  // In shot-by-shot mode the shared Movement control edits the SELECTED shot
  // (Higgsfield pattern) — it tints to that shot's accent color.
  const activeShotIdx = manual
    ? Math.max(0, draft.shots.findIndex((s) => s.id === activeShotId))
    : -1;
  const activeShot = manual ? draft.shots[activeShotIdx] : undefined;
  const shotAccent = SHOT_ACCENTS[Math.max(0, activeShotIdx) % SHOT_ACCENTS.length];
  const panelCam = cameraById(activeShot ? activeShot.cameraId : draft.cameraId);

  const refImgs = draft.refs.filter((r) => r.kind === "image").length;
  const refVids = draft.refs.filter((r) => r.kind === "video").length;

  return (
    <div data-theme="dark" className="film-console flex min-h-0 flex-1 flex-col">
      {upsell && <UpgradeModal upsell={upsell} onClose={() => setUpsell(null)} />}
      {/* ---- Header ---- */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            href={homeHref}
            className="grid size-8 shrink-0 place-items-center rounded-full border border-[var(--line-strong)] text-[var(--sub)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
            title="Back to projects"
          >
            <ChevronLeft className="size-4" />
          </Link>
          <input
            value={project.name}
            onChange={(e) => setProject((p) => (p ? { ...p, name: e.target.value } : p))}
            className="w-full min-w-0 bg-transparent font-display text-[16px] font-extrabold uppercase tracking-[-0.01em] outline-none"
          />
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--sub)]">
            <Coins className="size-3.5 text-[var(--brand)]" />
            {balance.toLocaleString()}
          </span>
        </div>
      </div>

      {/* ---- Takes ---- */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1180px] px-5 py-6">
          {project.gens.length === 0 && !generating ? (
            <div className="flex flex-col items-center py-14 text-center">
              <p className="hs-overline flex items-center gap-2 text-[var(--faint)]">
                <span className="size-1.5 animate-rec rounded-full bg-[#e5487c]" />
                {FILM_MODEL_LABEL} · cinema engine
              </p>
              <h1 className="mt-3 font-display text-[clamp(34px,5.5vw,64px)] font-black uppercase leading-[0.95] tracking-[-0.02em]">
                Direct your scene.
                <br />
                <span className="text-[var(--brand)]">Cut like an editor.</span>
              </h1>
              <p className="mt-4 max-w-[520px] text-[14px] leading-relaxed text-[var(--sub)]">
                Anchor a frame, pick real camera movements and a cinematic grade,
                write what happens — the studio compiles professional direction and
                renders it in up to 4K.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {project.gens.map((g) => (
                <TakeCard
                  key={g.jobId}
                  gen={g}
                  caption={DIRECTING[caption]}
                  onExtend={() => extendFrom(g)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ---- Director dock ---- */}
      <div className="border-t border-[var(--line)] bg-[var(--card)]/60 backdrop-blur">
        <div className="mx-auto w-full max-w-[1180px] space-y-3 px-5 py-4">
          {(error || warnings.length > 0) && (
            <div className="space-y-1.5">
              {error && (
                <p className="rounded-[12px] border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-3 py-2 text-[13px] text-[var(--destructive)]">
                  {error}
                </p>
              )}
              {warnings.map((w) => (
                <p key={w} className="text-[12px] text-[var(--sub)]">
                  {w}
                </p>
              ))}
            </div>
          )}

          {draft.extendFromJobId && (
            <div className="flex items-center gap-2 text-[12px] text-[var(--brand)]">
              <RefreshCcw className="size-3.5" />
              Extending a previous take — the new scene continues from its final moment.
              <button data-glass-action="icon"
                type="button"
                onClick={() => patch({ extendFromJobId: undefined })}
                className="grid size-5 place-items-center rounded-full border border-[var(--line-strong)] text-[var(--sub)] hover:text-[var(--ink)]"
              >
                <X className="size-3" />
              </button>
            </div>
          )}

          {/* Director panel: frames + camera + grade + shot structure */}
          <div className="flex flex-wrap items-stretch gap-2.5">
            <div className="flex flex-col gap-1">
              <FrameTile
                label={START_MODE_LABEL[draft.startMode]}
                required
                frame={draft.startFrame}
                onClick={() => setModal("frame-start")}
                onClear={() => patch({ startFrame: undefined })}
              />
              {/* The engine refuses frames its face detector reads as a real
                  person (photoreal AI portraits included) — flag it before the
                  spend, not after a refunded render. */}
              {draft.startFrame && (
                <span className="max-w-[150px] text-[10.5px] leading-snug text-[var(--faint)]">
                  Very lifelike faces are sometimes refused. You&apos;re refunded
                  if that happens.
                </span>
              )}
            </div>
            {draft.startMode === "start" && (
              <FrameTile
                label="End frame"
                hint="Optional"
                frame={draft.endFrame}
                onClick={() => setModal("frame-end")}
                onClear={() => patch({ endFrame: undefined })}
              />
            )}

            {/* Movie panel — cast & reference media (model-capped) */}
            <button data-glass-action="menu"
              type="button"
              onClick={() => setModal("movie")}
              className="group flex min-w-[132px] items-center gap-2.5 rounded-[14px] border border-[var(--line-strong)] bg-[var(--card)] px-3 py-2 text-left transition-colors hover:border-[var(--brand)]/50"
            >
              <span className="relative block size-11 shrink-0 overflow-hidden rounded-[9px] bg-[var(--inset)]">
                {draft.refs[0] ? (
                  draft.refs[0].kind === "video" ? (
                    <video src={draft.refs[0].url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                  ) : (
                    <RefImage src={draft.refs[0].url} path={draft.refs[0].path} jobId={draft.refs[0].jobId} alt="" className="h-full w-full object-cover" />
                  )
                ) : (
                  <span className="grid h-full w-full place-items-center text-[var(--faint)]">
                    <ImagePlus className="size-4" />
                  </span>
                )}
                {draft.refs.length > 1 && (
                  <span className="absolute bottom-0.5 right-0.5 rounded-full bg-black/70 px-1.5 text-[10px] font-semibold text-white">
                    +{draft.refs.length - 1}
                  </span>
                )}
              </span>
              <span className="min-w-0">
                <span className="hs-overline block text-[var(--faint)]">Movie panel</span>
                <span className="block truncate text-[13px] font-semibold">
                  {draft.refs.length > 0
                    ? `${refImgs} img · ${refVids} vid`
                    : "Cast & refs"}
                </span>
              </span>
            </button>

            {/* Camera movement — in shot-by-shot mode this edits the SELECTED
                shot and tints to its accent color */}
            <button data-glass-action="menu"
              type="button"
              onClick={() => setModal("camera")}
              style={activeShot ? { borderColor: `${shotAccent}88` } : undefined}
              className="group flex min-w-[168px] items-center gap-2.5 rounded-[14px] border border-[var(--line-strong)] bg-[var(--card)] px-3 py-2 text-left transition-colors hover:border-[var(--brand)]/50"
            >
              <span className="min-w-0">
                <span
                  className="hs-overline block text-[var(--faint)]"
                  style={activeShot ? { color: shotAccent } : undefined}
                >
                  <Aperture className="mr-1 inline size-3" />
                  {activeShot ? `Movement · shot ${activeShotIdx + 1}` : "Movement"}
                </span>
                <span className="block truncate text-[13px] font-semibold">{panelCam.label}</span>
              </span>
            </button>

            {/* Color grade */}
            <button data-glass-action="menu"
              type="button"
              onClick={() => setModal("grade")}
              className="group flex min-w-[168px] items-center gap-2.5 rounded-[14px] border border-[var(--line-strong)] bg-[var(--card)] px-3 py-2 text-left transition-colors hover:border-[var(--brand)]/50"
            >
              <span className="min-w-0">
                <span className="hs-overline block text-[var(--faint)]">
                  <Palette className="mr-1 inline size-3" />
                  Color grade
                </span>
                <span className="block truncate text-[13px] font-semibold">{grade.label}</span>
              </span>
            </button>

            {/* Shot structure */}
            <div className="flex items-center rounded-[14px] border border-[var(--line-strong)] bg-[var(--card)] p-1">
              {(["single", "auto", "manual"] as const).map((m) => (
                <button data-glass-action="segment" aria-pressed={draft.mode===m}
                  key={m}
                  type="button"
                  onClick={() => {
                    if (m === "manual" && draft.shots.length < FILM_MIN_SHOTS) {
                      const seeded = [
                        { id: newShotId(), prompt: draft.scene, cameraId: draft.cameraId, seconds: 4 },
                        { id: newShotId(), prompt: "", cameraId: draft.cameraId, seconds: 4 },
                      ];
                      patch({ mode: m, shots: seeded });
                      setActiveShotId(seeded[0].id);
                    } else {
                      patch({ mode: m });
                      if (m === "manual") setActiveShotId(draft.shots[0]?.id ?? null);
                    }
                  }}
                  className={[
                    "rounded-[10px] px-3 py-2 text-[12.5px] font-medium transition-colors",
                    draft.mode === m
                      ? "bg-[var(--brand)] text-[var(--brand-ink)]"
                      : "text-[var(--sub)] hover:text-[var(--ink)]",
                  ].join(" ")}
                >
                  {SHOT_MODE_LABEL[m]}
                </button>
              ))}
            </div>

            {/* Duration */}
            {!manual ? (
              <Stepper
                label="Duration"
                value={draft.seconds}
                display={`${draft.seconds}s`}
                onDec={() => patch({ seconds: Math.max(FILM_MIN_SECONDS, draft.seconds - 1) })}
                onInc={() => patch({ seconds: Math.min(FILM_MAX_SECONDS, draft.seconds + 1) })}
              />
            ) : (
              <div className="flex flex-col justify-center rounded-[14px] border border-[var(--line-strong)] bg-[var(--card)] px-3 py-2">
                <span className="hs-overline text-[var(--faint)]">Total</span>
                <span
                  className={[
                    "text-[13px] font-semibold",
                    durationOk ? "" : "text-[var(--destructive)]",
                  ].join(" ")}
                >
                  {shotSum}s / {FILM_MAX_SECONDS}s
                </span>
              </div>
            )}
          </div>

          {/* Manual shot editor */}
          {manual && (
            <div className="space-y-2">
              {draft.shots.map((s, i) => {
                const accent = SHOT_ACCENTS[i % SHOT_ACCENTS.length];
                const active = i === activeShotIdx;
                return (
                <div
                  key={s.id}
                  onClickCapture={() => setActiveShotId(s.id)}
                  style={active ? { borderColor: `${accent}88` } : undefined}
                  className="flex cursor-pointer flex-wrap items-start gap-2.5 rounded-[14px] border border-[var(--line)] bg-[var(--card)] p-2.5 transition-colors"
                >
                  <div className="w-[118px] shrink-0 pt-1.5">
                    <span className="hs-overline block" style={{ color: accent }}>
                      Shot {i + 1}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-[var(--sub)]">
                      {cameraById(s.cameraId).label}
                    </span>
                  </div>
                  <textarea
                    value={s.prompt}
                    onChange={(e) =>
                      patch({
                        shots: draft.shots.map((x) =>
                          x.id === s.id ? { ...x, prompt: e.target.value } : x,
                        ),
                      })
                    }
                    rows={1}
                    placeholder="What happens in this shot…"
                    className="min-h-[38px] min-w-[200px] flex-1 resize-y rounded-[10px] border border-transparent bg-[var(--inset)] px-3 py-2 text-[13px] outline-none transition-colors focus:border-[var(--brand)]/50"
                  />
                  <Stepper
                    accent={active ? accent : undefined}
                    value={s.seconds}
                    display={`${s.seconds}s`}
                    onDec={() =>
                      patch({
                        shots: draft.shots.map((x) =>
                          x.id === s.id ? { ...x, seconds: Math.max(1, x.seconds - 1) } : x,
                        ),
                      })
                    }
                    onInc={() =>
                      patch({
                        shots: draft.shots.map((x) =>
                          x.id === s.id ? { ...x, seconds: Math.min(FILM_MAX_SECONDS, x.seconds + 1) } : x,
                        ),
                      })
                    }
                  />
                  <button data-glass-action="icon"
                    type="button"
                    disabled={draft.shots.length <= FILM_MIN_SHOTS}
                    onClick={() => {
                      const left = draft.shots.filter((x) => x.id !== s.id);
                      patch({ shots: left });
                      if (activeShotId === s.id) setActiveShotId(left[0]?.id ?? null);
                    }}
                    className="mt-1.5 grid size-8 place-items-center rounded-full text-[var(--faint)] transition-colors hover:text-[var(--destructive)] disabled:opacity-30"
                    title="Remove shot"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                );
              })}
              {draft.shots.length < FILM_MAX_SHOTS && (
                <button data-glass-action="frost"
                  type="button"
                  onClick={() => {
                    const shot = { id: newShotId(), prompt: "", cameraId: draft.cameraId, seconds: 3 };
                    patch({ shots: [...draft.shots, shot] });
                    setActiveShotId(shot.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-[var(--line-strong)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--sub)] transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)]"
                >
                  <Plus className="size-3.5" />
                  Add shot
                </button>
              )}
            </div>
          )}

          {/* Prompt bar */}
          <div className="rounded-[18px] border border-[var(--line-strong)] bg-[var(--card)] p-3">
            {!manual ? (
              <textarea
                value={draft.scene}
                onChange={(e) => patch({ scene: e.target.value })}
                rows={2}
                placeholder="Describe your scene — who's in it, what happens, the mood…"
                className="w-full resize-none bg-transparent px-1.5 py-1 text-[14px] leading-relaxed outline-none placeholder:text-[var(--faint)]"
              />
            ) : (
              <p className="px-1.5 py-1 text-[12.5px] text-[var(--sub)]">
                Shot-by-shot mode — each card above is one cut of your film, in order.
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {/* Engine badge */}
              <span className="inline-flex items-center gap-1.5 rounded-[var(--r-control)] border border-[var(--brand)]/35 bg-[var(--brand)]/10 px-3 py-2.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--brand)]">
                <Film className="size-3.5" />
                {FILM_MODEL_LABEL}
              </span>
              {/* Quality */}
              <Dropdown
                value={draft.quality}
                options={FILM_QUALITIES}
                format={(v) => QUALITY_LABEL[v] ?? v}
                onChange={(v) => patch({ quality: v as FilmDraft["quality"] })}
              />
              {/* Aspect */}
              <Dropdown
                value={draft.aspectRatio}
                options={FILM_ASPECTS}
                format={(v) => (v === "auto" ? "Auto ratio" : v)}
                onChange={(v) => patch({ aspectRatio: v })}
              />
              {/* Batch */}
              <Stepper
                value={draft.batch}
                display={`${draft.batch}/4`}
                onDec={() => patch({ batch: Math.max(1, draft.batch - 1) as FilmDraft["batch"] })}
                onInc={() => patch({ batch: Math.min(4, draft.batch + 1) as FilmDraft["batch"] })}
              />
              {/* Sound */}
              <button
                type="button"
                onClick={() => patch({ audio: !draft.audio })}
                className={[
                  "inline-flex items-center gap-1.5 rounded-[var(--r-control)] border px-3 py-2.5 text-[13px] font-medium transition-colors",
                  draft.audio
                    ? "border-[var(--brand)]/40 bg-[var(--brand)]/12 text-[var(--brand)]"
                    : "border-[var(--line-strong)] bg-[var(--card)] text-[var(--sub)] hover:text-[var(--ink)]",
                ].join(" ")}
              >
                {draft.audio ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
                {draft.audio ? "Sound on" : "Sound off"}
              </button>

              <span className="ml-auto hidden text-[12px] text-[var(--faint)] sm:block">
                This film · about {formatUsd(totalCost)}
              </span>

              {insufficient && (
                <span className="flex gap-2 text-[12px]">
                  <Link href="/plans#topups" className="inline-flex items-center gap-1 font-medium text-[var(--brand)] hover:underline">
                    <Coins className="size-3.5" /> Top up
                  </Link>
                  <Link href="/plans" className="inline-flex items-center gap-1 font-medium text-[var(--brand)] hover:underline">
                    <Zap className="size-3.5" /> Upgrade
                  </Link>
                </span>
              )}

              {videoLocked ? (
                <Link
                  href="/plans"
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-5 py-2.5 text-[14px] font-medium text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)]"
                >
                  <Zap className="size-4" />
                  Unlock with Plus
                </Link>
              ) : (
                <button data-glass-action="generate"
                  type="button"
                  disabled={!canGenerate}
                  onClick={() => void generate()}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-5 py-2.5 text-[14px] font-medium text-[var(--brand-ink)] transition-[background,transform] hover:bg-[var(--brand-press)] active:scale-[0.99] disabled:opacity-50"
                >
                  <Sparkles className="size-4" />
                  {generating ? (
                    "Directing…"
                  ) : (
                    <>
                      Generate{draft.batch > 1 ? ` ×${draft.batch}` : ""}
                      <span className="inline-flex items-baseline gap-1.5 font-display text-[16px] font-extrabold">
                        <span className="text-[14px] font-semibold opacity-50 line-through">
                          {compareAtCredits(totalCost)}
                        </span>
                        {totalCost}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ---- Modals ---- */}
      {modal === "camera" && (
        <CameraModal
          value={activeShot ? activeShot.cameraId : draft.cameraId}
          onPick={(id) => {
            if (activeShot) {
              patch({
                shots: draft.shots.map((x) =>
                  x.id === activeShot.id ? { ...x, cameraId: id } : x,
                ),
              });
            } else {
              patch({ cameraId: id });
            }
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal === "grade" && (
        <GradeModal
          value={draft.gradeId}
          onPick={(id) => patch({ gradeId: id })}
          onClose={() => setModal(null)}
        />
      )}
      {(modal === "frame-start" || modal === "frame-end") && (
        <FramePicker
          slot={modal === "frame-start" ? "start" : "end"}
          startMode={draft.startMode}
          recentImages={recentMedia.filter((r) => r.kind === "image")}
          onStartMode={(m) => patch({ startMode: m })}
          onPick={(ref) =>
            patch(modal === "frame-start" ? { startFrame: ref } : { endFrame: ref })
          }
          onClose={() => setModal(null)}
        />
      )}
      {modal === "movie" && (
        <MoviePicker
          refs={draft.refs}
          recentMedia={recentMedia}
          imageBudget={FILM_MAX_REF_IMAGES - (draft.startMode === "reference" && draft.startFrame ? 1 : 0)}
          videoBudget={FILM_MAX_REF_VIDEOS - (draft.extendFromJobId ? 1 : 0)}
          onChange={(refs) => patch({ refs })}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}

// ---- Small pieces ----

function Stepper({
  label,
  value,
  display,
  onDec,
  onInc,
  accent,
}: {
  label?: string;
  value: number;
  display: string;
  onDec: () => void;
  onInc: () => void;
  accent?: string;
}) {
  return (
    <div className="flex items-center gap-1 rounded-[var(--r-control)] border border-[var(--line-strong)] bg-[var(--card)] px-1.5 py-1">
      {label && <span className="hs-overline ml-1.5 mr-1 text-[var(--faint)]">{label}</span>}
      <button data-glass-action="icon"
        type="button"
        onClick={onDec}
        className="grid size-7 place-items-center rounded-[8px] text-[var(--sub)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
      >
        <Minus className="size-3.5" />
      </button>
      <span
        className="min-w-[38px] text-center text-[13px] font-semibold tabular-nums"
        style={accent ? { color: accent } : undefined}
      >
        {display}
      </span>
      <button data-glass-action="icon"
        type="button"
        onClick={onInc}
        className="grid size-7 place-items-center rounded-[8px] text-[var(--sub)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}

function FrameTile({
  label,
  hint,
  required,
  frame,
  onClick,
  onClear,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  frame?: FrameRef;
  onClick: () => void;
  onClear: () => void;
}) {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={onClick}
        className={[
          "flex h-full w-[132px] flex-col overflow-hidden rounded-[14px] border text-left transition-colors",
          frame
            ? "border-[var(--brand)]/55"
            : required
              ? "border-dashed border-[var(--brand)]/45 hover:border-[var(--brand)]"
              : "border-dashed border-[var(--line-strong)] hover:border-[var(--brand)]/60",
        ].join(" ")}
      >
        <span className="relative block h-[52px] w-full overflow-hidden bg-[var(--inset)]">
          {frame ? (
            <RefImage src={frame.url} path={frame.path} jobId={frame.jobId} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="grid h-full w-full place-items-center text-[var(--faint)]">
              <ImagePlus className="size-4" />
            </span>
          )}
        </span>
        <span className="flex items-center justify-between gap-1 px-2 py-1.5">
          <span className="truncate text-[11px] font-semibold">{label}</span>
          <span className="shrink-0 text-[10px] text-[var(--faint)]">
            {frame ? "" : (hint ?? (required ? "Required" : ""))}
          </span>
        </span>
      </button>
      {frame && (
        <button data-glass-action="icon"
          type="button"
          onClick={onClear}
          className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-black/70 text-white backdrop-blur transition-colors hover:bg-[var(--destructive)]"
          title="Remove"
        >
          <X className="size-3" />
        </button>
      )}
    </div>
  );
}

function FramePicker({
  slot,
  startMode,
  recentImages,
  onStartMode,
  onPick,
  onClose,
}: {
  slot: "start" | "end";
  startMode: "start" | "reference";
  recentImages: RecentMedia[];
  onStartMode: (m: "start" | "reference") => void;
  onPick: (ref: FrameRef) => void;
  onClose: () => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setUploading(true);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await uploadFile(fd);
      const data = await readJson(r);
      if (!r.ok) throw new Error(data.error ?? "Upload failed");
      if (data.kind && data.kind !== "image") throw new Error("Frames must be images");
      onPick({ url: data.url, path: data.path, name: file.name });
      onClose();
    } catch (e) {
      setUploadError(clientErrorMessage(e));
    } finally {
      setUploading(false);
    }
  }

  return (
    <FilmModal
      title={slot === "start" ? "Anchor frame" : "End frame"}
      subtitle={
        slot === "start"
          ? "Required — this image is your film's look. Use it as the literal first frame or as a style reference."
          : "Optional — the scene resolves into this image by the final second."
      }
      onClose={onClose}
      wide={false}
    >
      <div className="space-y-4">
        {slot === "start" && (
          <div className="flex items-center gap-2">
            {(["start", "reference"] as const).map((m) => (
              <button data-glass-action="segment" aria-pressed={startMode===m}
                key={m}
                type="button"
                onClick={() => onStartMode(m)}
                className={[
                  "rounded-full border px-3.5 py-2 text-[12.5px] font-medium transition-colors",
                  startMode === m
                    ? "border-[var(--brand)] bg-[var(--brand)]/12 text-[var(--brand)]"
                    : "border-[var(--line-strong)] text-[var(--sub)] hover:text-[var(--ink)]",
                ].join(" ")}
              >
                {START_MODE_LABEL[m]}
              </button>
            ))}
          </div>
        )}

        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
            e.target.value = "";
          }}
        />
        <button data-glass-action="frost"
          type="button"
          onClick={() => inputRef.current?.click()}
          className="grid h-[92px] w-full place-items-center rounded-[14px] border border-dashed border-[var(--line-strong)] text-[var(--sub)] transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)]"
        >
          {uploading ? (
            <Loader2 className="size-5 animate-spin" />
          ) : (
            <span className="text-center">
              <ImagePlus className="mx-auto mb-1 size-5" />
              <span className="block text-[12.5px] font-medium">Upload an image</span>
            </span>
          )}
        </button>
        {uploadError && <p className="text-[12px] text-[var(--destructive)]">{uploadError}</p>}

        {recentImages.length > 0 && (
          <div>
            <p className="hs-overline mb-2 text-[var(--faint)]">Your generated images</p>
            <div className="grid grid-cols-4 gap-2">
              {recentImages.map((r) => (
                <button
                  key={r.jobId}
                  type="button"
                  onClick={() => {
                    onPick({ url: r.url, jobId: r.jobId });
                    onClose();
                  }}
                  className="overflow-hidden rounded-[10px] border border-[var(--line)] transition-transform hover:-translate-y-0.5 hover:border-[var(--brand)]"
                >
                  <RefImage src={r.url} jobId={r.jobId} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </FilmModal>
  );
}

function MoviePicker({
  refs,
  recentMedia,
  imageBudget,
  videoBudget,
  onChange,
  onClose,
}: {
  refs: MediaRef[];
  recentMedia: RecentMedia[];
  imageBudget: number;
  videoBudget: number;
  onChange: (refs: MediaRef[]) => void;
  onClose: () => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const imgs = refs.filter((r) => r.kind === "image").length;
  const vids = refs.filter((r) => r.kind === "video").length;
  const roomFor = (kind: "image" | "video") =>
    kind === "image" ? imgs < imageBudget : vids < videoBudget;

  function add(ref: MediaRef) {
    if (!roomFor(ref.kind)) {
      setErr(
        ref.kind === "image"
          ? `The engine takes at most ${imageBudget} reference images here`
          : `The engine takes at most ${videoBudget} reference videos here`,
      );
      return;
    }
    setErr(null);
    onChange([...refs, ref]);
  }

  async function upload(file: File) {
    setUploading(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await uploadFile(fd);
      const data = await readJson(r);
      if (!r.ok) throw new Error(data.error ?? "Upload failed");
      const kind = data.kind === "video" ? "video" : data.kind === "image" ? "image" : null;
      if (!kind) throw new Error("Images or videos only");
      add({ url: data.url, path: data.path, name: file.name, kind });
    } catch (e) {
      setErr(clientErrorMessage(e));
    } finally {
      setUploading(false);
    }
  }

  return (
    <FilmModal
      title="Movie panel"
      subtitle={`Cast, props, settings and motion references — the engine natively takes up to ${imageBudget} images and ${videoBudget} videos. All of them are matched exactly in your film.`}
      onClose={onClose}
      wide={false}
    >
      <div className="space-y-4">
        {refs.length > 0 && (
          <div>
            <p className="hs-overline mb-2 text-[var(--faint)]">
              In the panel · {imgs}/{imageBudget} images · {vids}/{videoBudget} videos
            </p>
            <div className="grid grid-cols-4 gap-2">
              {refs.map((r, i) => (
                <div key={`${r.url}-${i}`} className="group relative overflow-hidden rounded-[10px] border border-[var(--line)]">
                  {r.kind === "video" ? (
                    <video src={r.url} muted playsInline preload="metadata" className="aspect-square w-full object-cover" />
                  ) : (
                    <RefImage src={r.url} path={r.path} jobId={r.jobId} alt="" className="aspect-square w-full object-cover" />
                  )}
                  <span className="absolute bottom-1 left-1 rounded-full bg-black/65 px-1.5 text-[9px] font-semibold uppercase text-white">
                    {r.kind}
                  </span>
                  <button data-glass-action="icon"
                    type="button"
                    onClick={() => onChange(refs.filter((_, j) => j !== i))}
                    className="absolute right-1 top-1 grid size-5 place-items-center rounded-full bg-black/65 text-white transition-colors hover:bg-[var(--destructive)]"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
            e.target.value = "";
          }}
        />
        <button data-glass-action="frost"
          type="button"
          onClick={() => inputRef.current?.click()}
          className="grid h-[84px] w-full place-items-center rounded-[14px] border border-dashed border-[var(--line-strong)] text-[var(--sub)] transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)]"
        >
          {uploading ? (
            <Loader2 className="size-5 animate-spin" />
          ) : (
            <span className="text-center">
              <ImagePlus className="mx-auto mb-1 size-5" />
              <span className="block text-[12.5px] font-medium">Upload image or video</span>
            </span>
          )}
        </button>
        {err && <p className="text-[12px] text-[var(--destructive)]">{err}</p>}

        {recentMedia.length > 0 && (
          <div>
            <p className="hs-overline mb-2 text-[var(--faint)]">Your generations</p>
            <div className="grid grid-cols-4 gap-2">
              {recentMedia.map((r) => {
                const added = refs.some((x) => x.jobId === r.jobId);
                const full = !roomFor(r.kind);
                return (
                  <button
                    key={r.jobId}
                    type="button"
                    disabled={added || full}
                    onClick={() => add({ url: r.url, jobId: r.jobId, kind: r.kind })}
                    className={[
                      "relative overflow-hidden rounded-[10px] border transition-transform",
                      added
                        ? "border-[var(--brand)] opacity-60"
                        : full
                          ? "border-[var(--line)] opacity-35"
                          : "border-[var(--line)] hover:-translate-y-0.5 hover:border-[var(--brand)]",
                    ].join(" ")}
                  >
                    {r.kind === "video" ? (
                      <video src={r.url} muted playsInline preload="metadata" className="aspect-square w-full object-cover" />
                    ) : (
                      <RefImage src={r.url} jobId={r.jobId} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                    )}
                    {added && (
                      <span className="absolute right-1 top-1 rounded-full bg-[var(--brand)] px-1.5 text-[9px] font-semibold text-[var(--brand-ink)]">
                        ADDED
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </FilmModal>
  );
}

function TakeCard({
  gen,
  caption,
  onExtend,
}: {
  gen: FilmGen;
  caption: string;
  onExtend: () => void;
}) {
  return (
    <div className="overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)]">
      {gen.status === "generating" ? (
        <div className="grid aspect-video place-items-center bg-[var(--inset)] p-4 text-center">
          <div>
            <Loader2 className="mx-auto mb-2 size-5 animate-spin text-[var(--brand)]" />
            <p className="text-[13px] font-medium">Directing your scene…</p>
            <p className="mt-0.5 text-[12px] text-[var(--sub)]">{caption}</p>
          </div>
        </div>
      ) : gen.status === "succeeded" && gen.url ? (
        <video src={gen.url} controls loop playsInline className="aspect-video w-full bg-black object-contain" />
      ) : (
        <div className="grid aspect-video place-items-center bg-[var(--inset)] p-4 text-center">
          <div>
            <Clapperboard className="mx-auto mb-1.5 size-5 text-[var(--faint)]" />
            <p className="text-[12px] leading-relaxed text-[var(--destructive)]">
              {friendlyJobError(gen.error)}
            </p>
          </div>
        </div>
      )}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-[12px] font-medium">
            {gen.cameraLabel} · {gen.gradeLabel} · {gen.seconds}s
            {gen.quality ? ` · ${gen.quality}` : ""}
          </p>
          <p className="text-[12px] text-[var(--faint)]">{gen.cost} cr</p>
        </div>
        {gen.status === "succeeded" && (
          <div className="flex shrink-0 gap-1.5">
            <button data-glass-action="frost"
              type="button"
              title="Extend this scene"
              onClick={onExtend}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--brand)]/15 px-2.5 py-1 text-[12px] font-medium text-[var(--brand)] ring-1 ring-[var(--brand)]/30 hover:bg-[var(--brand)]/25"
            >
              <RefreshCcw className="size-3" />
              Extend
            </button>
            {gen.url && (
              <a data-glass-action="frost"
                href={gen.url}
                download
                title="Download"
                className="grid size-6 place-items-center rounded-full border border-[var(--line-strong)] text-[var(--sub)] hover:bg-[var(--inset)]"
              >
                <Download className="size-3" />
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
