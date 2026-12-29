"use client";
import {GlassSelect} from "@/src/components/liquid-glass/glass-select";

import { clientErrorMessage, readJson } from "@/lib/client-api";
import { friendlyJobError } from "@/lib/errors";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronDown,
  Clapperboard,
  Coins,
  Download,
  ImagePlus,
  Loader2,
  Lock,
  Pencil,
  RotateCcw,
  Sparkles,
  UserRound,
  Zap,
} from "lucide-react";
import { UpgradeModal, upsellFrom, type Upsell } from "@/components/app/upgrade-modal";
import { compareAtCredits, formatUsd } from "@/lib/cost";
import { planAllows } from "@/lib/plans";
import { HOOKS, hookById } from "@/lib/ugc/hooks";
import { SETTINGS, settingById } from "@/lib/ugc/settings";
import { buildScript } from "@/lib/ugc/formats";
import {
  buildUgcPrompt,
  compileUgc,
  UGC_ASPECTS,
  UGC_DURATIONS,
  UGC_MAX_PRODUCT_IMAGES,
  UGC_QUALITIES,
  UGC_STYLES,
} from "@/lib/ugc/prompt";
import { getProject, newProject, saveProject } from "@/lib/ugc/store";
import type { MediaRef, UgcDraft, UgcGen, UgcProject } from "@/lib/ugc/types";
import { FilmModal } from "@/components/film/film-modal";
import { RefImage } from "@/components/app/ref-image";
import { CastModal } from "@/components/ugc/cast-modal";
import { ProductModal } from "@/components/ugc/product-modal";
import { HookModal, PresetArt, SettingModal, presetArtUrl } from "@/components/ugc/preset-modals";

export type RecentImage = { jobId: string; url: string };

const PROJECT_ID = "ugc_main"; // single-screen lab: one working draft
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

const SHOOTING = [
  "Casting your creator…",
  "Placing the product…",
  "Setting the hook…",
  "Rolling the phone cam…",
  "Syncing the voice…",
  "Cutting your ad…",
];

const QUALITY_LABEL: Record<string, string> = {
  "480p": "480p", "720p": "720p", "1080p": "1080p", "4k": "4K",
};

// "AURA Tumbler — keeps drinks cold, never leaks" → name + benefits.
function parseBrief(text: string): { productName: string; benefits: string[] } {
  const t = text.trim();
  const pad = (b: string[]) => {
    const out = b.slice(0, 3);
    while (out.length < 3) out.push("");
    return out;
  };
  const dash = t.split(/\s*[—–:]\s*/);
  if (dash.length > 1) {
    return {
      productName: dash[0].trim(),
      benefits: pad(dash.slice(1).join(" ").split(",").map((s) => s.trim()).filter(Boolean)),
    };
  }
  const parts = t.split(",");
  if (parts.length > 1) {
    return {
      productName: parts[0].trim(),
      benefits: pad(parts.slice(1).map((s) => s.trim()).filter(Boolean)),
    };
  }
  return { productName: t, benefits: pad([]) };
}

function briefFromDraft(d: UgcDraft): string {
  const b = d.benefits.filter(Boolean);
  return d.productName ? `${d.productName}${b.length ? ` — ${b.join(", ")}` : ""}` : "";
}

export function UgcLab({
  balance: initialBalance,
  passthrough = false,
  recentImages = [],
  plan = null,
  isAdmin = false,
}: {
  balance: number;
  passthrough?: boolean;
  recentImages?: RecentImage[];
  plan?: string | null;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const [project, setProject] = useState<UgcProject | null>(null);
  const [balance, setBalance] = useState(initialBalance);
  const [generating, setGenerating] = useState(false);
  const [caption, setCaption] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [upsell, setUpsell] = useState<Upsell | null>(null);
  const [modal, setModal] = useState<"cast" | "product" | "hook" | "setting" | null>(null);
  const [brief, setBrief] = useState("");
  // Brief-edit mode: the box shows the brief WITHOUT touching promptText, and
  // the auto-engineer effect is paused so it can't snap back mid-edit. The
  // prompt only changes on the explicit "Rebuild prompt" action.
  const [editingBrief, setEditingBrief] = useState(false);
  const [showReady, setShowReady] = useState(false);
  const readyShown = useRef(false);
  const projectRef = useRef<UgcProject | null>(null);
  projectRef.current = project;

  useEffect(() => setBalance(initialBalance), [initialBalance]);

  useEffect(() => {
    const p = getProject(PROJECT_ID) ?? { ...newProject("My ad"), id: PROJECT_ID };
    setProject(p);
    setBrief(briefFromDraft(p.draft));
    if (p.draft.promptText) readyShown.current = true; // returning session — no popup
  }, []);

  // Resume polling for renders left mid-generation.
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
                      ? { ...g, status: "failed", error: "Lost connection — reload to retry." }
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
  }, [project ? "loaded" : "none"]);

  // Autosave (debounced) + flush on unmount.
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
  useEffect(() => {
    return () => {
      if (projectRef.current) saveProject(projectRef.current);
    };
  }, []);

  useEffect(() => {
    if (!generating) return;
    const t = setInterval(() => setCaption((c) => (c + 1) % SHOOTING.length), 2600);
    return () => clearInterval(t);
  }, [generating]);

  const draft = project?.draft;
  const patch = useCallback((p: Partial<UgcDraft>) => {
    setProject((prev) => (prev ? { ...prev, draft: { ...prev.draft, ...p } } : prev));
  }, []);

  // Script auto-writes under the hood (feeds the dialogue in the template).
  const hook = draft ? hookById(draft.hookId) : null;
  const benefitsKey = draft?.benefits.join("|");
  useEffect(() => {
    if (!draft || !hook) return;
    patch({
      script: buildScript({
        formatId: draft.formatId,
        toneId: draft.toneId,
        productName: draft.productName,
        benefits: draft.benefits,
        seconds: draft.seconds,
        hookLine: hook.hookLine,
        hookAction: hook.hookAction,
      }),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.formatId, draft?.toneId, draft?.productName, benefitsKey, draft?.seconds, draft?.hookId]);

  // ---- The prompt engine: when everything is set, populate the prompt box
  // with the full compiled structure (unless the user has edited it).
  const allSet =
    !!draft &&
    draft.products.length > 0 &&
    !!draft.avatar &&
    draft.productName.trim().length >= 2;
  useEffect(() => {
    if (!draft || !allSet || draft.promptEdited || editingBrief) return;
    const t = setTimeout(() => {
      const engineered = buildUgcPrompt(draft, draft.seconds);
      if (engineered !== draft.promptText) patch({ promptText: engineered });
      if (!readyShown.current) {
        readyShown.current = true;
        setShowReady(true);
      }
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allSet, draft?.hookId, draft?.settingId, draft?.style, draft?.aspect, draft?.seconds, draft?.quality, draft?.productName, benefitsKey, draft?.script, draft?.promptEdited, editingBrief]);

  const engineered = !!draft && draft.promptText.trim().length > 0;

  const compiled = useMemo(
    () => (draft ? compileUgc(draft, { passthrough }) : null),
    [draft, passthrough],
  );
  const totalCost = compiled ? compiled.cost * (draft?.batch ?? 1) : 0;
  const videoLocked = !(isAdmin && plan == null) && !planAllows(plan, "video");
  const insufficient = totalCost > balance;
  const canGenerate = allSet && engineered && !generating && !insufficient;

  async function generate() {
    const proj = projectRef.current;
    if (!proj || generating) return;
    const c = compileUgc(proj.draft, { passthrough });
    if (!c.ready) return;
    setError(null);
    setGenerating(true);
    try {
      for (let i = 0; i < (proj.draft.batch ?? 1); i++) {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            model: c.model,
            prompt: c.prompt,
            inputRefs: c.inputRefs,
            params: c.params,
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
        const h = hookById(proj.draft.hookId);
        const gen: UgcGen = {
          jobId,
          status: "generating",
          createdAt: Date.now(),
          cost: c.cost,
          seconds: c.params.seconds,
          quality: QUALITY_LABEL[proj.draft.quality] ?? proj.draft.quality,
          hookLabel: h.label,
          settingLabel: settingById(h.impliesSetting ?? proj.draft.settingId).label,
          promptSummary: proj.draft.productName.slice(0, 80),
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
      console.error("ugc generation error:", e);
      setError(
        "Connection lost while checking the result — it may still be finishing. Check back in a moment.",
      );
    } finally {
      setGenerating(false);
      router.refresh();
    }
  }

  if (!project || !draft || !hook) {
    return (
      <div
        data-theme="dark"
        className="film-console grid min-h-[60vh] place-items-center text-[14px] text-[var(--sub)]"
      >
        Loading UGC Lab…
      </div>
    );
  }

  const setting = settingById(hook.impliesSetting ?? draft.settingId);
  const settingLocked = !!hook.impliesSetting;
  const style = UGC_STYLES.find((s) => s.id === draft.style) ?? UGC_STYLES[0];

  return (
    // data-theme="dark": the lab is intentionally dark in both app themes —
    // its --console-* vars only exist under [data-theme="dark"].
    <div data-theme="dark" className="film-console min-h-full">
      {upsell && <UpgradeModal upsell={upsell} onClose={() => setUpsell(null)} />}
      <div className="mx-auto w-full max-w-[1180px] px-5 py-10 lg:px-8">
        {/* ---- Hero ---- */}
        <div className="flex flex-col items-center text-center">
          <p className="hs-overline flex items-center gap-2 text-[var(--faint)]">
            <span className="size-1.5 animate-rec rounded-full bg-[#e5487c]" />
            UGC Lab
          </p>
          <h1 className="mt-3 font-display text-[clamp(36px,5vw,64px)] font-black uppercase leading-[0.95] tracking-[-0.02em]">
            One photo in.
            <br />
            <span className="text-[var(--brand)]">One ad out.</span>
          </h1>
        </div>

        {/* ---- Errors / warnings ---- */}
        {(error || (compiled && compiled.warnings.length > 0)) && (
          <div className="mt-6 space-y-1.5">
            {error && (
              <p className="rounded-[12px] border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-3 py-2 text-[13px] text-[var(--destructive)]">
                {error}
              </p>
            )}
            {compiled?.warnings.map((w) => (
              <p key={w} className="text-center text-[12px] text-[var(--sub)]">
                {w}
              </p>
            ))}
          </div>
        )}

        {/* ---- Prompt bar ---- */}
        <div className="mt-8 rounded-[22px] border border-[var(--line-strong)] bg-[var(--card)] p-3">
          <div className="flex flex-wrap items-start gap-3">
            {/* Reference boxes */}
            <BigTile
              label="Product"
              required={draft.products.length === 0}
              thumb={draft.products[0]?.url}
              thumbPath={draft.products[0]?.path}
              thumbJobId={draft.products[0]?.jobId}
              badge={draft.products.length > 1 ? `+${draft.products.length - 1}` : undefined}
              icon={<ImagePlus className="size-5" />}
              onClick={() => setModal("product")}
            />
            <div className="flex flex-col gap-1">
              <BigTile
                label="Character"
                required={!draft.avatar}
                thumb={draft.avatar?.url}
                thumbPath={draft.avatar?.path}
                thumbJobId={draft.avatar?.jobId}
                icon={<UserRound className="size-5" />}
                onClick={() => setModal("cast")}
              />
              {/* The engine's provider refuses faces its detector reads as a
                  real person (photoreal AI portraits included) — say so before
                  the spend rather than after a refunded failure. */}
              {draft.avatar && (
                <span className="max-w-[168px] text-[10.5px] leading-snug text-[var(--faint)]">
                  Very lifelike faces are sometimes refused by the engine. You&apos;re
                  refunded if that happens.
                </span>
              )}
            </div>

            {/* The prompt box: brief → engineered structure */}
            <div className="min-w-[260px] flex-1">
              <textarea
                value={engineered && !editingBrief ? draft.promptText : brief}
                onChange={(e) => {
                  if (engineered && !editingBrief) {
                    patch({ promptText: e.target.value, promptEdited: true });
                  } else {
                    setBrief(e.target.value);
                    patch(parseBrief(e.target.value));
                  }
                }}
                rows={engineered && !editingBrief ? 7 : 3}
                placeholder='Your product — e.g. "AURA Tumbler — keeps drinks cold all day, never leaks"'
                className={[
                  "w-full resize-none rounded-[14px] border border-transparent bg-[var(--inset)] px-3.5 py-3 outline-none transition-colors focus:border-[var(--brand)]/40",
                  engineered && !editingBrief
                    ? "font-mono text-[11.5px] leading-relaxed text-[var(--sub)]"
                    : "text-[14px]",
                ].join(" ")}
              />
              <div className="mt-1 flex items-center gap-3 px-1">
                {engineered && !editingBrief ? (
                  <>
                    <span className="text-[11px] text-[var(--faint)]">
                      Engine-built prompt · @Image1 = character · @Image2+ = product
                      {draft.promptEdited ? " · edited" : ""}
                    </span>
                    <button data-glass-action="frost"
                      type="button"
                      onClick={() => {
                        // View toggle only — the prompt stays intact until the
                        // user explicitly rebuilds from the new brief.
                        setBrief(briefFromDraft(draft));
                        setEditingBrief(true);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--brand)] hover:underline"
                    >
                      <Pencil className="size-3" />
                      Edit brief
                    </button>
                    {draft.promptEdited && (
                      <button data-glass-action="icon"
                        type="button"
                        onClick={() => patch({ promptEdited: false })}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--brand)] hover:underline"
                      >
                        <RotateCcw className="size-3" />
                        Rebuild for me
                      </button>
                    )}
                  </>
                ) : editingBrief ? (
                  <>
                    <span className="text-[11px] text-[var(--faint)]">
                      Editing the brief — your prompt is kept until you rebuild.
                    </span>
                    <button data-glass-action="icon"
                      type="button"
                      onClick={() => {
                        patch({
                          promptText: buildUgcPrompt(draft, draft.seconds),
                          promptEdited: false,
                        });
                        setEditingBrief(false);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--brand)] hover:underline"
                    >
                      <RotateCcw className="size-3" />
                      Rebuild prompt
                    </button>
                    <button data-glass-action="frost"
                      type="button"
                      onClick={() => setEditingBrief(false)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--sub)] hover:underline"
                    >
                      Keep my prompt
                    </button>
                  </>
                ) : (
                  <span className="text-[11px] text-[var(--faint)]">
                    Add your product + character, describe the product — the engine
                    writes the full prompt for you.
                  </span>
                )}
              </div>
            </div>

            {/* Generate */}
            {videoLocked ? (
              <Link
                href="/plans"
                className="inline-flex h-[76px] items-center gap-2 rounded-[16px] bg-[var(--brand)] px-6 text-[14px] font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)]"
              >
                <Zap className="size-4" />
                Unlock with Plus
              </Link>
            ) : (
              <button data-glass-action="generate"
                type="button"
                disabled={!canGenerate}
                onClick={() => void generate()}
                title={allSet ? undefined : "Add a product photo, a character and your product brief first"}
                className="inline-flex h-[76px] items-center gap-2.5 rounded-[16px] bg-[var(--brand)] px-7 text-[15px] font-bold uppercase tracking-[0.02em] text-[var(--brand-ink)] transition-[background,transform] hover:bg-[var(--brand-press)] active:scale-[0.99] disabled:opacity-45"
              >
                <Sparkles className="size-5" />
                {generating ? (
                  "Shooting…"
                ) : (
                  <span className="flex flex-col items-start leading-tight">
                    <span>Generate{draft.batch > 1 ? ` ×${draft.batch}` : ""}</span>
                    <span className="inline-flex items-baseline gap-1.5 font-display text-[17px] font-black normal-case">
                      <span className="text-[13px] font-semibold opacity-50 line-through">
                        {compareAtCredits(totalCost)}
                      </span>
                      {totalCost}
                    </span>
                  </span>
                )}
              </button>
            )}
          </div>

          {/* Pills */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ArtPill
              overline="Visual hook"
              label={hook.label}
              art={presetArtUrl("hook", hook.id)}
              onClick={() => setModal("hook")}
            />
            <ArtPill
              overline={settingLocked ? "Scene · by hook" : "Scene"}
              label={setting.label}
              art={presetArtUrl("scene", setting.id)}
              locked={settingLocked}
              onClick={() => setModal("setting")}
            />
            <PillMenu
              label={style.label}
              overline="Style"
              options={UGC_STYLES.map((s) => ({ value: s.id, label: s.label, hint: s.blurb }))}
              value={draft.style}
              onChange={(v) => patch({ style: v as UgcDraft["style"] })}
            />
            <PillMenu
              label={draft.aspect}
              overline="Ratio"
              options={UGC_ASPECTS.map((a) => ({ value: a, label: a }))}
              value={draft.aspect}
              onChange={(v) => patch({ aspect: v as UgcDraft["aspect"] })}
            />
            <PillMenu
              label={QUALITY_LABEL[draft.quality]}
              overline="Quality"
              options={UGC_QUALITIES.map((q) => ({ value: q, label: QUALITY_LABEL[q] }))}
              value={draft.quality}
              onChange={(v) => patch({ quality: v as UgcDraft["quality"] })}
            />
            <PillMenu
              label={`${draft.seconds}s`}
              overline="Length"
              options={UGC_DURATIONS.map((s) => ({ value: String(s), label: `${s}s` }))}
              value={String(draft.seconds)}
              onChange={(v) => patch({ seconds: Number(v) })}
            />
            <PillMenu
              label={`×${draft.batch}`}
              overline="Batch"
              options={[1, 2, 3, 4].map((b) => ({ value: String(b), label: `×${b}` }))}
              value={String(draft.batch)}
              onChange={(v) => patch({ batch: Number(v) as UgcDraft["batch"] })}
            />

            <span className="ml-auto flex items-center gap-3 text-[12px] text-[var(--faint)]">
              This ad · about {formatUsd(totalCost)}
              {insufficient && (
                <>
                  <Link href="/plans#topups" className="inline-flex items-center gap-1 font-medium text-[var(--brand)] hover:underline">
                    <Coins className="size-3.5" /> Top up
                  </Link>
                  <Link href="/plans" className="inline-flex items-center gap-1 font-medium text-[var(--brand)] hover:underline">
                    <Zap className="size-3.5" /> Upgrade
                  </Link>
                </>
              )}
            </span>
          </div>
        </div>

        {/* ---- Renders ---- */}
        {(project.gens.length > 0 || generating) && (
          <>
            <h2 className="mb-3 mt-12 font-display text-[15px] font-extrabold uppercase">
              Your ads
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {project.gens.map((g) => (
                <AdCard key={g.jobId} gen={g} caption={SHOOTING[caption]} />
              ))}
            </div>
          </>
        )}

        {/* ---- Visual hook gallery ---- */}
        <h2 className="mb-3 mt-12 font-display text-[15px] font-extrabold uppercase">
          Visual hooks
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {HOOKS.map((h) => (
            <div
              key={h.id}
              role="button"
              tabIndex={0}
              onClick={() => {
                patch({ hookId: h.id });
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onKeyDown={(e) => e.key === "Enter" && patch({ hookId: h.id })}
              className={[
                "group relative aspect-[16/10] cursor-pointer overflow-hidden rounded-[16px] border transition-transform hover:-translate-y-0.5",
                h.id === draft.hookId
                  ? "border-[var(--brand)] ring-2 ring-[var(--brand)]/40"
                  : "border-[var(--line)] hover:border-[var(--line-strong)]",
              ].join(" ")}
            >
              <PresetArt kind="hook" id={h.id} grad={h.grad} />
              <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3">
                <span className="min-w-0">
                  <span className="block font-display text-[16px] font-black uppercase leading-none text-white">
                    {h.label}
                  </span>
                  <span className="mt-1 block truncate text-[11.5px] text-white/70">{h.blurb}</span>
                </span>
                <span className="shrink-0 rounded-full bg-[var(--brand)] px-3.5 py-1.5 text-[12px] font-bold text-[var(--brand-ink)] opacity-0 transition-opacity group-hover:opacity-100">
                  {h.id === draft.hookId ? "Selected" : "Use"}
                </span>
              </span>
              {h.id === draft.hookId && (
                <span className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-[var(--brand)] text-[var(--brand-ink)]">
                  <Check className="size-3.5" />
                </span>
              )}
            </div>
          ))}
        </div>

        {/* ---- Scenes strip ---- */}
        <h2 className="mb-3 mt-10 font-display text-[15px] font-extrabold uppercase">Scenes</h2>
        <div className="flex gap-3 overflow-x-auto pb-2">
          {SETTINGS.map((s) => {
            const active = s.id === (hook.impliesSetting ?? draft.settingId);
            return (
              <div
                key={s.id}
                role="button"
                tabIndex={0}
                onClick={() => !settingLocked && patch({ settingId: s.id })}
                className={[
                  "relative h-[96px] w-[168px] shrink-0 overflow-hidden rounded-[14px] border transition-transform",
                  settingLocked ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:-translate-y-0.5",
                  active
                    ? "border-[var(--brand)] ring-2 ring-[var(--brand)]/40"
                    : "border-[var(--line)]",
                ].join(" ")}
              >
                <PresetArt kind="scene" id={s.id} grad={s.grad} />
                <span className="absolute inset-x-0 bottom-0 p-2.5">
                  <span className="block font-display text-[13px] font-extrabold uppercase leading-none text-white">
                    {s.label}
                  </span>
                </span>
                {active && (
                  <span className="absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-[var(--brand)] text-[var(--brand-ink)]">
                    {settingLocked ? <Lock className="size-3" /> : <Check className="size-3" />}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ---- Modals ---- */}
      {modal === "cast" && (
        <CastModal
          value={draft.avatar}
          recentImages={recentImages}
          passthrough={passthrough}
          onPick={(ref) => patch({ avatar: ref })}
          onClose={() => setModal(null)}
        />
      )}
      {modal === "product" && (
        <ProductModal
          products={draft.products}
          max={UGC_MAX_PRODUCT_IMAGES}
          recentImages={recentImages}
          onChange={(products: MediaRef[]) => patch({ products })}
          onClose={() => setModal(null)}
        />
      )}
      {modal === "hook" && (
        <HookModal
          value={draft.hookId}
          onPick={(id) => patch({ hookId: id })}
          onClose={() => setModal(null)}
        />
      )}
      {modal === "setting" && (
        <SettingModal
          value={draft.settingId}
          lockedBy={settingLocked ? hook.label : undefined}
          onPick={(id) => patch({ settingId: id })}
          onClose={() => setModal(null)}
        />
      )}
      {showReady && (
        <FilmModal
          title="Your ad is engineered"
          subtitle="Everything's set — we compiled the full director-grade prompt from your selections."
          onClose={() => setShowReady(false)}
          wide={false}
        >
          <p className="text-[13.5px] leading-relaxed text-[var(--sub)]">
            The prompt box now holds the complete structure: your visual hook, scene,
            style, timed dialogue and the <span className="font-mono text-[12px]">@Image</span>{" "}
            references to your character and product. Review or tweak any detail in the
            box — or just hit Generate.
          </p>
          <div className="mt-5 flex items-center justify-end gap-2.5">
            <button data-glass-action="frost"
              type="button"
              onClick={() => setShowReady(false)}
              className="rounded-full border border-[var(--line-strong)] px-4.5 py-2.5 text-[13px] font-medium text-[var(--sub)] transition-colors hover:text-[var(--ink)]"
            >
              Review the prompt
            </button>
            <button data-glass-action="generate"
              type="button"
              onClick={() => {
                setShowReady(false);
                void generate();
              }}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-5 py-2.5 text-[13.5px] font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)]"
            >
              <Sparkles className="size-4" />
              Generate
              <span className="inline-flex items-baseline gap-1 font-display font-black">
                <span className="text-[12px] font-semibold opacity-50 line-through">
                  {compareAtCredits(totalCost)}
                </span>
                {totalCost}
              </span>
            </button>
          </div>
        </FilmModal>
      )}
    </div>
  );
}

// ---- Pieces ----

function BigTile({
  label,
  thumb,
  thumbPath,
  thumbJobId,
  badge,
  icon,
  required,
  onClick,
}: {
  label: string;
  thumb?: string;
  thumbPath?: string;
  thumbJobId?: string;
  badge?: string;
  icon: React.ReactNode;
  required?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "relative size-[76px] shrink-0 overflow-hidden rounded-[14px] border transition-colors",
        thumb
          ? "border-[var(--brand)]/55"
          : required
            ? "border-dashed border-[var(--brand)]/50 hover:border-[var(--brand)]"
            : "border-dashed border-[var(--line-strong)] hover:border-[var(--brand)]/60",
      ].join(" ")}
      title={label}
    >
      {thumb ? (
        <RefImage src={thumb} path={thumbPath} jobId={thumbJobId} className="h-full w-full object-cover" />
      ) : (
        <span className="grid h-full w-full place-items-center text-[var(--faint)]">{icon}</span>
      )}
      <span className="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-center text-[9px] font-bold uppercase tracking-[0.08em] text-white/90">
        {label}
      </span>
      {badge && (
        <span className="absolute right-1 top-1 rounded-full bg-black/70 px-1.5 text-[10px] font-semibold text-white">
          {badge}
        </span>
      )}
    </button>
  );
}

function ArtPill({
  overline,
  label,
  art,
  locked,
  onClick,
}: {
  overline: string;
  label: string;
  art: string;
  locked?: boolean;
  onClick: () => void;
}) {
  return (
    <button data-glass-action="menu"
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--inset)] py-1.5 pl-1.5 pr-3.5 text-left transition-colors hover:border-[var(--brand)]/50"
    >
      <span className="relative size-8 shrink-0 overflow-hidden rounded-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={art} alt="" className="h-full w-full object-cover" />
        {locked && (
          <span className="absolute inset-0 grid place-items-center bg-black/45 text-white">
            <Lock className="size-3" />
          </span>
        )}
      </span>
      <span className="min-w-0 leading-none">
        <span className="block text-[9px] font-bold uppercase tracking-[0.08em] text-[var(--faint)]">
          {overline}
        </span>
        <span className="mt-0.5 block truncate text-[12.5px] font-semibold">{label}</span>
      </span>
      <ChevronDown className="size-3.5 text-[var(--faint)]" />
    </button>
  );
}

function PillMenu({
  overline,
  label,
  options,
  value,
  onChange,
}: {
  overline: string;
  label: string;
  options: { value: string; label: string; hint?: string }[];
  value: string;
  onChange: (v: string) => void;
}) {
  return <div className="min-w-0"><GlassSelect label={overline} value={value} shortLabel={label}
    leading={<span className="text-[10px] uppercase opacity-80">{overline}</span>}
    options={options.map(o=>({...o,description:o.hint}))} onValueChange={onChange}
    className="px-3.5 py-1.5 text-[12.5px] font-semibold"/></div>;
}

function AdCard({ gen, caption }: { gen: UgcGen; caption: string }) {
  return (
    <div className="overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)]">
      {gen.status === "generating" ? (
        <div className="grid aspect-video place-items-center bg-[var(--inset)] p-4 text-center">
          <div>
            <Loader2 className="mx-auto mb-2 size-5 animate-spin text-[var(--brand)]" />
            <p className="text-[13px] font-medium">Shooting your ad…</p>
            <p className="mt-0.5 text-[12px] text-[var(--sub)]">{caption}</p>
          </div>
        </div>
      ) : gen.status === "succeeded" && gen.url ? (
        <video src={gen.url} controls loop playsInline className="max-h-[420px] w-full bg-black object-contain" />
      ) : (
        <div className="grid aspect-video place-items-center bg-[var(--inset)] p-4 text-center">
          <div>
            <Clapperboard className="mx-auto mb-1.5 size-5 text-[var(--faint)]" />
            {/* friendlyJobError also cleans errors persisted before the
                server-side allow-list existed (idempotent on clean copy). */}
            <p className="text-[12px] leading-relaxed text-[var(--destructive)]">
              {friendlyJobError(gen.error)}
            </p>
          </div>
        </div>
      )}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-[12px] font-medium">
            {gen.hookLabel} · {gen.settingLabel} · {gen.seconds}s · {gen.quality}
            {gen.preview && (
              <span className="ml-1.5 rounded-full bg-[var(--brand)]/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--brand)]">
                Draft
              </span>
            )}
          </p>
          <p className="text-[12px] text-[var(--faint)]">{gen.cost} cr</p>
        </div>
        {gen.status === "succeeded" && gen.url && (
          <a data-glass-action="frost"
            href={gen.url}
            download
            title="Download"
            className="grid size-6 shrink-0 place-items-center rounded-full border border-[var(--line-strong)] text-[var(--sub)] hover:bg-[var(--inset)]"
          >
            <Download className="size-3" />
          </a>
        )}
      </div>
    </div>
  );
}
