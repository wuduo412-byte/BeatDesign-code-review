"use client";
import { clientErrorMessage, readJson, REQUEST_FAILED, UPLOAD_FAILED } from "@/lib/client-api";
import { uploadFile } from "@/lib/upload";

import { friendlyJobError } from "@/lib/errors";
import { downloadUrl } from "@/lib/download";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowUpToLine,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Lock,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import { UpgradeModal, upsellFrom, type Upsell } from "@/components/app/upgrade-modal";
import { RefImage } from "@/components/app/ref-image";
import { RefVideo } from "@/components/app/ref-video";
import { compareAtCredits, computeCost, formatUsd } from "@/lib/cost";
import { planAllows } from "@/lib/plans";

type Kind = "image" | "video";

type InputMedia = {
  kind: Kind;
  url: string; // preview
  path?: string; // upload path
  jobId?: string; // own succeeded job
  seconds?: number; // video duration (metadata / job params)
  width?: number; // image dims → output-MP price tier
  height?: number;
  name?: string;
};

export type UpscaleHistoryItem = {
  jobId: string;
  kind: Kind;
  url?: string | null;
  status: "processing" | "succeeded" | "failed";
  cost: number;
  factor?: number;
};

function probeImage(url: string): Promise<{ width?: number; height?: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({});
    img.src = url;
  });
}

export type UpscaleRecent = {
  jobId: string;
  kind: Kind;
  url: string;
  seconds?: number;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pollJob(jobId: string): Promise<{ status: string; outputUrl?: string | null; error?: string | null }> {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`/api/jobs/${jobId}`);
      if (r.ok) return await readJson(r);
    } catch {}
    await sleep(1000);
  }
  throw new Error("poll failed");
}

// Upscale studio — Topaz image/video enhancement with a before/after reveal.
export function UpscaleStudio({
  balance,
  passthrough = false,
  plan = null,
  isAdmin = false,
  recent,
  history: initialHistory = [],
}: {
  balance: number;
  passthrough?: boolean;
  plan?: string | null;
  isAdmin?: boolean;
  recent: UpscaleRecent[];
  history?: UpscaleHistoryItem[];
}) {
  const router = useRouter();
  const [input, setInput] = useState<InputMedia | null>(null);
  const [factor, setFactor] = useState<2 | 4 | 8>(2);
  const [videoTier, setVideoTier] = useState<"720p" | "1080p" | "4k">("1080p");
  const [uploading, setUploading] = useState(false);
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<{ before: string; after: string; kind: Kind; factor: number } | null>(null);
  const [reveal, setReveal] = useState(50);
  const [error, setError] = useState<string | null>(null);
  const [upsell, setUpsell] = useState<Upsell | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [history, setHistory] = useState<UpscaleHistoryItem[]>(initialHistory);

  const locked = !(isAdmin && plan == null) && !planAllows(plan, "upscale");

  // Jobs whose OWN run() loop is actively polling — the resume watcher must not
  // double-poll them. Keyed as a ref so it doesn't retrigger the effect.
  const ownedRef = useRef<Set<string>>(new Set());

  // Resume polling for upscales still processing (e.g. after a refresh) — an
  // in-flight job must never vanish from the UI. Self-scheduling timeout (not
  // setInterval) so slow polls can't stack ticks; skips run()-owned jobs.
  useEffect(() => {
    const hasPending = history.some(
      (h) => h.status === "processing" && !ownedRef.current.has(h.jobId),
    );
    if (!hasPending) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const pending = (initialHistory.length ? initialHistory : history).filter(
        (h) => h.status === "processing" && !ownedRef.current.has(h.jobId),
      );
      for (const h of pending) {
        if (!alive) return;
        try {
          const j = await pollJob(h.jobId);
          if (j.status === "succeeded" || j.status === "failed") {
            setHistory((prev) =>
              prev.map((x) =>
                x.jobId === h.jobId
                  ? { ...x, status: j.status as "succeeded" | "failed", url: j.outputUrl ?? x.url }
                  : x,
              ),
            );
          }
        } catch {}
      }
      if (alive) timer = setTimeout(tick, 4000);
    };
    timer = setTimeout(tick, 4000);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history]);

  const model = input?.kind === "video" ? "topaz-video" : "topaz-image";
  // Topaz image pricing is tiered by OUTPUT megapixels — factor matters.
  const outputMp = input?.kind === "image" && input.width && input.height
    ? (input.width * input.height * factor * factor) / 1e6
    : null;
  const imageTier = outputMp == null ? "24mp" : outputMp <= 24 ? "24mp" : outputMp <= 48 ? "48mp" : "96mp";
  const tooBig = outputMp != null && outputMp > 96;
  // Uploaded clips bill at the server's 30s cap (their length can't be
  // verified server-side); gallery clips bill their exact stored duration.
  const billedSeconds = input?.kind === "video"
    ? input.jobId
      ? Math.max(1, Math.ceil(input.seconds ?? 5))
      : 30
    : 0;
  const cost = useMemo(() => {
    if (!input) return 0;
    return computeCost(
      model as "topaz-image" | "topaz-video",
      input.kind === "video"
        ? { seconds: billedSeconds, resolution: videoTier }
        : { count: 1, resolution: imageTier },
      { passthrough },
    );
  }, [input, model, billedSeconds, videoTier, imageTier, passthrough]);
  const compareAt = compareAtCredits(cost);
  const insufficient = cost > balance;

  async function onFile(f: File) {
    setUploading(true);
    setError(null);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const r = await uploadFile(fd);
      const data = await readJson(r);
      if (!r.ok) throw new Error(data.error ?? UPLOAD_FAILED);
      const kind: Kind = data.kind === "video" ? "video" : "image";
      let seconds: number | undefined;
      if (kind === "video") {
        seconds = await new Promise<number | undefined>((resolve) => {
          const v = document.createElement("video");
          const done = (d?: number) => resolve(d);
          const timer = setTimeout(() => done(undefined), 10000); // never wedge
          v.preload = "metadata";
          v.onloadedmetadata = () => {
            clearTimeout(timer);
            done(Number.isFinite(v.duration) ? v.duration : undefined);
          };
          v.onerror = () => {
            clearTimeout(timer);
            done(undefined);
          };
          v.src = data.url;
        });
      }
      const dims = kind === "image" ? await probeImage(data.url) : {};
      setInput({ kind, url: data.url, path: data.path, seconds, name: f.name, ...dims });
    } catch (e) {
      setError(clientErrorMessage(e));
    } finally {
      setUploading(false);
    }
  }

  async function run() {
    if (!input || working || locked || insufficient) return;
    setError(null);
    setWorking(true);
    setResult(null);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model,
          prompt: "Upscale",
          inputRefs: [
            input.jobId
              ? { jobId: input.jobId, role: "start" }
              : { path: input.path, role: "start" },
          ],
          params:
            input.kind === "video"
              ? {
                  upscale_factor: factor,
                  seconds: billedSeconds,
                  resolution: videoTier,
                }
              : { upscale_factor: factor, resolution: imageTier },
        }),
      });
      const data = await readJson(res);
      if (!res.ok) {
        const u = upsellFrom(res.status, data, plan);
        if (u) setUpsell(u);
        else setError(data.error ?? REQUEST_FAILED);
        return;
      }
      ownedRef.current.add(data.jobId);
      setHistory((prev) => [
        { jobId: data.jobId, kind: input.kind, status: "processing", cost, factor },
        ...prev,
      ]);
      const usedFactor = factor;
      let status: string = data.status;
      let url: string | null | undefined;
      let lastError: string | null = data.error ?? null;
      while (status === "processing" || status === "queued") {
        await sleep(input.kind === "video" ? 4000 : 2000);
        const j = await pollJob(data.jobId);
        status = j.status;
        url = j.outputUrl;
        lastError = j.error ?? lastError;
      }
      if (status === "succeeded") {
        if (!url) url = (await pollJob(data.jobId)).outputUrl;
        if (url) setResult({ before: input.url, after: url, kind: input.kind, factor: usedFactor });
        setHistory((prev) =>
          prev.map((h) => (h.jobId === data.jobId ? { ...h, status: "succeeded", url } : h)),
        );
      } else {
        setError(friendlyJobError(lastError));
        setHistory((prev) =>
          prev.map((h) => (h.jobId === data.jobId ? { ...h, status: "failed" } : h)),
        );
      }
    } catch {
      setError("Connection lost while checking the result — check Gallery in a moment.");
    } finally {
      setWorking(false);
      router.refresh();
    }
  }

  // Result badge/download must reflect the factor that PRODUCED the result,
  // not the currently-selected chip.
  const resultFactor = result?.factor ?? factor;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-hidden">
      {upsell && <UpgradeModal upsell={upsell} onClose={() => setUpsell(null)} />}
      {/* Left: controls */}
      <div className="w-full shrink-0 border-b border-[var(--line)] p-5 md:w-[380px] md:overflow-y-auto md:border-b-0 md:border-r">
        <div className="mb-1 flex items-center gap-2">
          <ArrowUpToLine className="size-4 text-[var(--brand)]" />
          <h1 className="font-display text-[16px] font-extrabold uppercase">Upscale</h1>
          {locked && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand)]/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--brand)] ring-1 ring-[var(--brand)]/30">
              <Lock className="size-3" /> PLUS
            </span>
          )}
        </div>
        <p className="mb-5 text-[12px] leading-relaxed text-[var(--sub)]">
          Cinema-grade enhancement by Topaz — sharpen, de-noise and grow your
          images up to 8× and videos up to 4K.
        </p>

        <input
          ref={fileRef}
          type="file"
          hidden
          accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onFile(f);
            e.target.value = "";
          }}
        />

        {/* Media slot */}
        {input ? (
          <div className="relative overflow-hidden rounded-[var(--r-card)] border border-[var(--brand)]/50 ring-1 ring-[var(--brand)]/25">
            {input.kind === "video" ? (
              <video src={input.url} muted loop playsInline autoPlay className="aspect-video w-full object-cover" />
            ) : (
              <RefImage src={input.url} path={input.path} jobId={input.jobId} alt="" className="aspect-video w-full object-cover" />
            )}
            <button data-glass-action="icon"
              type="button"
              onClick={() => { setInput(null); setResult(null); }}
              className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-black/55 text-white backdrop-blur hover:bg-[var(--destructive)]"
            >
              <X className="size-3.5" />
            </button>
            {input.kind === "video" && (
              <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur">
                {Math.ceil(input.seconds ?? 0) || "?"}s video
              </span>
            )}
          </div>
        ) : (
          <button data-glass-action="frost"
            type="button"
            onClick={() => fileRef.current?.click()}
            className="grid aspect-video w-full place-items-center rounded-[var(--r-card)] border border-dashed border-[var(--line-strong)] text-[var(--sub)] transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)]"
          >
            {uploading ? (
              <Loader2 className="size-5 animate-spin" />
            ) : (
              <span className="text-center">
                <UploadCloud className="mx-auto mb-1.5 size-6" />
                <span className="block text-[13px] font-medium">Drop an image or video</span>
                <span className="block text-[12px] text-[var(--faint)]">PNG · JPG · WebP · MP4 · MOV</span>
              </span>
            )}
          </button>
        )}

        {/* Recents */}
        {recent.length > 0 && (
          <div className="mt-4">
            <p className="mb-2 text-[12px] font-medium text-[var(--sub)]">Or pick a recent generation</p>
            <div className="grid grid-cols-4 gap-1.5">
              {recent.slice(0, 8).map((r) => (
                <button
                  key={r.jobId}
                  type="button"
                  onClick={() => {
                    setResult(null);
                    setInput({ kind: r.kind, url: r.url, jobId: r.jobId, seconds: r.seconds });
                    if (r.kind === "image") {
                      void probeImage(r.url).then((dims) =>
                        setInput((prev) =>
                          prev?.jobId === r.jobId ? { ...prev, ...dims } : prev,
                        ),
                      );
                    }
                  }}
                  className={[
                    "relative overflow-hidden rounded-[10px] border transition-transform hover:-translate-y-0.5",
                    input?.jobId === r.jobId
                      ? "border-[var(--brand)] ring-2 ring-[var(--brand)]/40"
                      : "border-[var(--line)]",
                  ].join(" ")}
                >
                  {r.kind === "video" ? (
                    <RefVideo src={r.url} jobId={r.jobId} muted playsInline preload="metadata" className="aspect-square w-full object-cover" />
                  ) : (
                    <RefImage src={r.url} jobId={r.jobId} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                  )}
                  <span className="absolute bottom-1 right-1 text-white/90">
                    {r.kind === "video" ? <Film className="size-3" /> : <ImageIcon className="size-3" />}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Factor */}
        <div className="mt-5">
          <p className="mb-2 text-[12px] font-medium">Upscale factor</p>
          <div className="flex gap-1.5">
            {([2, 4, 8] as const).map((f) => (
              <button data-glass-action="segment" aria-pressed={factor===f}
                key={f}
                type="button"
                onClick={() => setFactor(f)}
                className={[
                  "flex-1 rounded-[12px] border px-3 py-3 font-display text-[15px] font-extrabold transition-colors",
                  factor === f
                    ? "border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--brand)] ring-1 ring-[var(--brand)]/30"
                    : "border-[var(--line)] bg-[var(--card)] text-[var(--sub)] hover:bg-[var(--inset)]",
                ].join(" ")}
              >
                {f}×
              </button>
            ))}
          </div>
        </div>

        {/* Video output tier */}
        {input?.kind === "video" && (
          <div className="mt-4">
            <p className="mb-2 text-[12px] font-medium">Output quality</p>
            <div className="flex gap-1.5">
              {(["720p", "1080p", "4k"] as const).map((t) => (
                <button data-glass-action="segment" aria-pressed={videoTier===t}
                  key={t}
                  type="button"
                  onClick={() => setVideoTier(t)}
                  className={[
                    "flex-1 rounded-[12px] border px-3 py-2 text-[12px] font-semibold uppercase transition-colors",
                    videoTier === t
                      ? "border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--brand)] ring-1 ring-[var(--brand)]/30"
                      : "border-[var(--line)] bg-[var(--card)] text-[var(--sub)] hover:bg-[var(--inset)]",
                  ].join(" ")}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Cost + action */}
        <div className="mt-5 border-t border-[var(--line)] pt-4">
          {input && (
            <div className="mb-3 flex items-baseline justify-between text-[13px]">
              <span className="text-[var(--sub)]">This upscale</span>
              <span className="text-[var(--sub)]">about {formatUsd(cost)}</span>
            </div>
          )}
          {input?.kind === "image" && outputMp != null && (
            <p className="mb-2 text-[12px] text-[var(--faint)]">
              Output ≈ {Math.round(outputMp)}MP ({imageTier.toUpperCase()} tier)
              {tooBig ? " — too large, lower the factor" : ""}
            </p>
          )}
          {insufficient && input && !locked && (
            <p className="mb-2 text-[12px] text-[var(--destructive)]">
              Not enough credits —{" "}
              <Link href="/plans#topups" className="font-medium text-[var(--brand)] hover:underline">
                top up
              </Link>
              .
            </p>
          )}
          {locked ? (
            <Link
              href="/plans"
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--brand)] px-6 py-3 text-[14px] font-medium text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)]"
            >
              <Lock className="size-4" />
              Unlock Upscale with Plus
            </Link>
          ) : (
            <button data-glass-action="generate"
              type="button"
              disabled={!input || working || uploading || insufficient || tooBig}
              onClick={() => void run()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--brand)] px-6 py-3 text-[14px] font-medium text-[var(--brand-ink)] transition-[background,transform] hover:bg-[var(--brand-press)] active:scale-[0.99] disabled:opacity-50"
            >
              {working ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              {working ? (
                "Enhancing…"
              ) : input ? (
                <>
                  Upscale {factor}×
                  <span className="inline-flex items-baseline gap-1.5 font-display text-[16px] font-extrabold">
                    <span className="text-[14px] font-semibold opacity-50 line-through">
                      {compareAt}
                    </span>
                    {cost}
                  </span>
                </>
              ) : (
                "Pick media first"
              )}
            </button>
          )}
          {error && (
            <p className="mt-2.5 rounded-[12px] border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-3 py-2 text-[12px] text-[var(--destructive)]">
              {error}
            </p>
          )}
        </div>

        {/* History */}
        {history.length > 0 && (
          <div className="mt-6 border-t border-[var(--line)] pt-4">
            <p className="mb-2 text-[12px] font-semibold">Your upscales</p>
            <div className="space-y-2">
              {history.slice(0, 10).map((h) => (
                <div
                  key={h.jobId}
                  className="flex items-center gap-2.5 rounded-[12px] border border-[var(--line)] bg-[var(--card)] p-2"
                >
                  <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-[8px] bg-[var(--inset)]">
                    {h.status === "processing" ? (
                      <Loader2 className="size-4 animate-spin text-[var(--brand)]" />
                    ) : h.url ? (
                      h.kind === "video" ? (
                        <RefVideo src={h.url} jobId={h.jobId} muted playsInline preload="metadata" className="size-full object-cover" />
                      ) : (
                        <RefImage src={h.url} jobId={h.jobId} alt="" loading="lazy" className="size-full object-cover" />
                      )
                    ) : (
                      <X className="size-4 text-[var(--destructive)]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-medium capitalize">
                      {h.kind} upscale{h.factor ? ` · ${h.factor}×` : ""}
                    </p>
                    <p className="text-[12px] text-[var(--faint)]">
                      {h.status === "processing"
                        ? "Enhancing…"
                        : h.status === "failed"
                          ? "Failed — refunded"
                          : `${h.cost} cr`}
                    </p>
                  </div>
                  {h.status === "succeeded" && h.url && (
                    <button data-glass-action="frost"
                      type="button"
                      title="Download"
                      onClick={() =>
                        void downloadUrl(h.url!, `upscale-${h.jobId.slice(0, 8)}.${h.kind === "video" ? "mp4" : "png"}`)
                      }
                      className="grid size-7 shrink-0 place-items-center rounded-full border border-[var(--line-strong)] text-[var(--sub)] hover:bg-[var(--inset)]"
                    >
                      <Download className="size-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right: result stage */}
      <div className="grid min-w-0 flex-1 place-items-center p-4 md:overflow-y-auto md:p-6">
        {result ? (
          <div className="w-full max-w-[860px]">
            <div className="relative select-none overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-black">
              {result.kind === "video" ? (
                <video src={result.after} controls loop playsInline className="w-full" />
              ) : (
                <>
                  {/* Before/after reveal slider */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={result.after} alt="after" className="block w-full" />
                  <div
                    className="absolute inset-0 overflow-hidden"
                    style={{ clipPath: `inset(0 ${100 - reveal}% 0 0)` }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={result.before} alt="before" className="block w-full" />
                  </div>
                  <div
                    className="pointer-events-none absolute inset-y-0 w-0.5 bg-white/90"
                    style={{ left: `${reveal}%` }}
                  />
                  <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-[12px] font-semibold text-white backdrop-blur">
                    BEFORE
                  </span>
                  <span className="absolute right-3 top-3 rounded-full bg-[var(--brand)] px-2.5 py-1 text-[12px] font-semibold text-[var(--brand-ink)]">
                    AFTER · {resultFactor}×
                  </span>
                </>
              )}
            </div>
            {result.kind === "image" && (
              <input
                type="range"
                min={0}
                max={100}
                value={reveal}
                onChange={(e) => setReveal(Number(e.target.value))}
                className="mt-3 w-full accent-[var(--brand)]"
              />
            )}
            <div className="mt-3 flex justify-end">
              <button data-glass-action="frost"
                type="button"
                onClick={() =>
                  void downloadUrl(
                    result.after,
                    `upscale-${resultFactor}x.${result.kind === "video" ? "mp4" : "png"}`,
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-4 py-2 text-[13px] font-medium hover:bg-[var(--inset)]"
              >
                <Download className="size-4" />
                Download
              </button>
            </div>
          </div>
        ) : working ? (
          <div className="text-center">
            <Loader2 className="mx-auto mb-3 size-7 animate-spin text-[var(--brand)]" />
            <p className="font-display text-[15px] font-extrabold uppercase">Enhancing every pixel…</p>
            <p className="mt-1 text-[13px] text-[var(--sub)]">
              Topaz is rebuilding detail — videos can take a few minutes.
            </p>
          </div>
        ) : (
          <div className="max-w-[380px] text-center">
            <ArrowUpToLine className="mx-auto mb-3 size-8 text-[var(--faint)]" />
            <p className="font-display text-[16px] font-extrabold uppercase">From good to jaw-dropping</p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--sub)]">
              Pick any image or clip — yours or a generation — choose a factor,
              and watch the before/after. Real cost shown before you spend.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
