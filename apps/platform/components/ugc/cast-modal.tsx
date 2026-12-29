"use client";
import { clientErrorMessage, readJson } from "@/lib/client-api";
import { uploadFile } from "@/lib/upload";

import { useMemo, useRef, useState } from "react";
import { Check, ImagePlus, Loader2, Sparkles, Trash2, UserRound } from "lucide-react";
import { RefImage } from "@/components/app/ref-image";
import { FilmModal } from "@/components/film/film-modal";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { compareAtCredits, computeCost } from "@/lib/cost";
import { friendlyJobError } from "@/lib/errors";
import { deleteCastMember, loadCast, newCastId, saveCastMember } from "@/lib/ugc/store";
import type { CastMember, MediaRef } from "@/lib/ugc/types";

export type RecentImage = { jobId: string; url: string };

// The Cast library: saved creators, reusable across every ad. One scrollable
// view — describe a creator and generate (our image pipeline), upload a photo,
// or reuse a recent generation. Higgsfield parity: their Soul avatars, our models.

const AVATAR_MODEL = "nano-banana-2"; // sharp portraits, cheap

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function CastModal({
  value,
  recentImages,
  passthrough = false,
  onPick,
  onClose,
}: {
  value?: MediaRef;
  recentImages: RecentImage[];
  passthrough?: boolean;
  onPick: (ref: MediaRef, member?: CastMember) => void;
  onClose: () => void;
}) {
  const [cast, setCast] = useState<CastMember[]>(() => loadCast());
  const [prompt, setPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { confirm, dialog } = useConfirm();

  const cost = useMemo(
    () => computeCost(AVATAR_MODEL, { count: 1, resolution: "1K" }, { passthrough }),
    [passthrough],
  );

  function personaPrompt(): string {
    return [
      `UGC creator portrait, ${prompt.trim()}`,
      "shot on a phone front camera, soft natural window light, natural skin texture with visible pores, friendly direct eye contact, chest-up framing, lived-in home background softly blurred, photorealistic, no text, no watermark",
    ].join(", ");
  }

  async function generateAvatar() {
    if (generating || !prompt.trim()) return;
    setError(null);
    setGenerating(true);
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: AVATAR_MODEL,
          prompt: personaPrompt(),
          params: { count: 1, aspect_ratio: "3:4", resolution: "1K" },
        }),
      });
      const data = await readJson(res);
      // data.error is our own API copy ("Insufficient credits" etc.) — safe as-is.
      if (!res.ok) throw new Error(data.error ?? "Generation failed");
      let status = data.status as string;
      let url: string | null | undefined;
      let tries = 0;
      while ((status === "processing" || status === "queued") && tries < 60) {
        await sleep(2000);
        tries++;
        const r = await fetch(`/api/jobs/${data.jobId}`);
        if (!r.ok) continue;
        const j = await readJson(r);
        status = j.status;
        url = j.outputUrl;
        // Job errors are provider-origin — always through the allow-list.
        if (status === "failed") throw new Error(friendlyJobError(j.error));
      }
      if (status !== "succeeded") {
        if (status === "failed") throw new Error(friendlyJobError(null));
        // Still running after ~2min — surface a gentle message.
        throw new Error("Still rendering — check your gallery in a moment");
      }
      if (!url) {
        const r = await fetch(`/api/jobs/${data.jobId}`);
        url = (await readJson(r)).outputUrl;
      }
      if (!url) throw new Error("Could not load the result");
      const member: CastMember = {
        id: newCastId(),
        label: prompt.trim().slice(0, 24) || "New creator",
        url,
        jobId: data.jobId,
        persona: prompt.trim(),
        createdAt: Date.now(),
      };
      saveCastMember(member);
      setCast(loadCast());
    } catch (e) {
      setError(clientErrorMessage(e));
    } finally {
      setGenerating(false);
    }
  }

  async function upload(file: File) {
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await uploadFile(fd);
      const data = await readJson(r);
      if (!r.ok) throw new Error(data.error ?? "Upload failed");
      if (data.kind && data.kind !== "image") throw new Error("Avatars must be images");
      const member: CastMember = {
        id: newCastId(),
        label: file.name.replace(/\.[^.]+$/, "").slice(0, 24) || "Uploaded creator",
        url: data.url,
        path: data.path,
        createdAt: Date.now(),
      };
      saveCastMember(member);
      setCast(loadCast());
    } catch (e) {
      setError(clientErrorMessage(e));
    } finally {
      setUploading(false);
    }
  }

  function pickMember(m: CastMember) {
    onPick(
      m.jobId
        ? { url: m.url, jobId: m.jobId, kind: "image" }
        : { url: m.url, path: m.path, kind: "image" },
      m,
    );
    onClose();
  }

  return (
    <FilmModal
      title="Cast"
      subtitle="Your creators — describe one to generate, upload a photo, or reuse a saved face across every ad."
      onClose={onClose}
    >
      {error && (
        <p className="mb-4 rounded-[12px] border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-3 py-2 text-[12.5px] text-[var(--destructive)]">
          {error}
        </p>
      )}

      <div className="space-y-7">
        {/* Prompt card — same shape as the Image studio: describe, then generate. */}
        <section className="rounded-[14px] border border-[var(--line-strong)] bg-[var(--inset)] p-4">
          <p className="hs-overline mb-2.5 text-[var(--faint)]">Describe your creator</p>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            placeholder="26-year-old woman, warm smile, clean-girl aesthetic, soft freckles…"
            className="w-full resize-none rounded-[12px] border border-transparent bg-[var(--card)] px-3.5 py-3 text-[13.5px] outline-none transition-colors focus:border-[var(--brand)]/40"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <button data-glass-action="menu"
              type="button"
              disabled={generating || !prompt.trim()}
              onClick={() => void generateAvatar()}
              className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-5 py-2.5 text-[13.5px] font-medium text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)] disabled:opacity-50"
            >
              {generating ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              {generating ? "Creating your creator…" : "Generate avatar"}
              {!generating && (
                <span className="inline-flex items-baseline gap-1 font-display text-[14px] font-extrabold">
                  <span className="text-[12px] font-semibold opacity-50 line-through">
                    {compareAtCredits(cost)}
                  </span>
                  {cost}
                </span>
              )}
            </button>
            <input
              ref={fileRef}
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
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-4 py-2.5 text-[13px] font-medium text-[var(--sub)] transition-colors hover:text-[var(--ink)]"
            >
              {uploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
              Upload a photo
            </button>
          </div>
        </section>

        {/* Saved members */}
        <section>
          <p className="hs-overline mb-2.5 text-[var(--faint)]">Your cast</p>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
            {cast.map((m) => {
              const selected = value && (value.jobId === m.jobId || value.path === m.path) && !!m.url;
              return (
                <div key={m.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => pickMember(m)}
                    className={[
                      "w-full overflow-hidden rounded-[14px] border text-left transition-colors",
                      selected
                        ? "border-[var(--brand)] ring-2 ring-[var(--brand)]/35"
                        : "border-[var(--line)] hover:border-[var(--brand)]/60",
                    ].join(" ")}
                  >
                    <RefImage src={m.url} path={m.path} jobId={m.jobId} alt="" loading="lazy" className="aspect-[3/4] w-full object-cover" />
                    <span className="block truncate bg-[var(--card)] px-2 py-1.5 text-[11px] font-medium">
                      {m.label}
                    </span>
                    {selected && (
                      <span className="absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-[var(--brand)] text-[var(--brand-ink)]">
                        <Check className="size-3" />
                      </span>
                    )}
                  </button>
                  <button data-glass-action="icon"
                    type="button"
                    title="Remove from cast"
                    onClick={async () => {
                      if (await confirm({ title: "Remove this creator?", confirmLabel: "Remove" })) {
                        deleteCastMember(m.id);
                        setCast(loadCast());
                      }
                    }}
                    className="invisible absolute left-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-black/65 text-white transition-colors hover:bg-[var(--destructive)] group-hover:visible"
                  >
                    <Trash2 className="size-3" />
                  </button>
                </div>
              );
            })}
            {cast.length === 0 && (
              <div className="col-span-full rounded-[14px] border border-dashed border-[var(--line-strong)] p-6 text-center text-[13px] text-[var(--sub)]">
                <UserRound className="mx-auto mb-1.5 size-5 text-[var(--faint)]" />
                No creators yet — describe one above, or upload a photo.
              </div>
            )}
          </div>
        </section>

        {/* Recent generations */}
        {recentImages.length > 0 && (
          <section>
            <p className="hs-overline mb-2.5 text-[var(--faint)]">Or pick from your generations</p>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {recentImages.slice(0, 12).map((r) => (
                <button
                  key={r.jobId}
                  type="button"
                  onClick={() => {
                    onPick({ url: r.url, jobId: r.jobId, kind: "image" });
                    onClose();
                  }}
                  className="overflow-hidden rounded-[10px] border border-[var(--line)] transition-transform hover:-translate-y-0.5 hover:border-[var(--brand)]"
                >
                  <RefImage src={r.url} jobId={r.jobId} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                </button>
              ))}
            </div>
          </section>
        )}
      </div>

      {dialog}
    </FilmModal>
  );
}
