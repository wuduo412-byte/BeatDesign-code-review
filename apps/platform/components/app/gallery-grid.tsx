"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, Image as ImageIcon, Loader2, Maximize2, Trash2, Video, X } from "lucide-react";
import { RefImage } from "@/components/app/ref-image";
import { RefVideo } from "@/components/app/ref-video";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { downloadUrl } from "@/lib/download";

export type GalleryItem = {
  id: string; // unique per output
  jobId?: string; // underlying job (delete targets this)
  path?: string; // exact storage object — re-sign hits THIS output, not #0
  type: "image" | "video";
  url: string | null;
  model: string;
  credits: number;
  createdAt: string;
  prompt?: string | null;
  params?: Record<string, unknown> | null;
};

type Filter = "all" | "image" | "video";

function metadataRows(it: GalleryItem): Array<[string, string]> {
  const rows: Array<[string, string]> = [["Model", it.model]];
  const p = it.params ?? {};
  if (p.seconds != null) rows.push(["Duration", `${p.seconds}s`]);
  if (p.aspect_ratio) rows.push(["Aspect ratio", String(p.aspect_ratio)]);
  if (p.resolution) rows.push(["Resolution", String(p.resolution)]);
  if (p.quality) rows.push(["Quality", String(p.quality)]);
  if (p.image_size) rows.push(["Size", String(p.image_size).replace(/_/g, " ")]);
  if (p.upscale_factor) rows.push(["Upscale", `${p.upscale_factor}×`]);
  if (p.generate_audio != null) rows.push(["Audio", p.generate_audio ? "On" : "Off"]);
  if (p.count != null && Number(p.count) > 1) rows.push(["Batch", String(p.count)]);
  rows.push(["Cost", `${it.credits} credits`]);
  rows.push([
    "Created",
    new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(it.createdAt)),
  ]);
  return rows;
}

export function GalleryGrid({ items }: { items: GalleryItem[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [detail, setDetail] = useState<GalleryItem | null>(null);
  const [list, setList] = useState<GalleryItem[]>(items);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  useEffect(() => setList(items), [items]);
  const shown = list.filter((i) => filter === "all" || i.type === filter);

  useEffect(() => {
    if (!detail) return;
    function onKey(e: KeyboardEvent) {
      // Let the confirm dialog own Escape while it's open.
      if (e.key === "Escape" && !document.querySelector('[role="alertdialog"]'))
        setDetail(null);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [detail]);

  async function remove(it: GalleryItem) {
    const ok = await confirm({
      title: "Delete this generation?",
      message:
        "It's removed from your gallery permanently — credits are not refunded for deletes.",
    });
    if (!ok) return;
    const jobId = it.jobId ?? it.id;
    setDeletingId(it.id);
    try {
      const r = await fetch(`/api/jobs/${jobId}`, { method: "DELETE" });
      if (!r.ok) throw new Error();
      // Deleting a job removes ALL its outputs — drop every tile of that job.
      setList((prev) => prev.filter((x) => (x.jobId ?? x.id) !== jobId));
      setDetail((d) => ((d?.jobId ?? d?.id) === jobId ? null : d));
    } catch {
      /* leave it in place; a transient failure shouldn't hide the item */
    } finally {
      setDeletingId(null);
    }
  }

  const fileName = (it: GalleryItem) => {
    const ext = it.url?.split(".").pop()?.split("?")[0] ?? "bin";
    return `${it.model.replace(/\s+/g, "-")}-${it.id.slice(0, 8)}.${ext}`;
  };

  return (
    <div>
      <div className="mb-5 flex items-center justify-between gap-3">
        <h1 className="text-[17px] font-semibold tracking-[-0.01em]">Gallery</h1>
        <div className="flex rounded-[10px] bg-[var(--segmented-track)] p-0.5">
          {(["all", "image", "video"] as const).map((f) => (
            <button data-glass-action="segment" aria-pressed={filter===f}
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={[
                "rounded-[8px] px-3.5 py-1.5 text-[13px] font-medium capitalize transition-colors",
                filter === f
                  ? "bg-[var(--segmented-thumb)] text-[var(--ink)] shadow-[0_1px_3px_rgba(0,0,0,0.1)]"
                  : "text-[var(--sub)]",
              ].join(" ")}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)] p-12 text-center text-[14px] text-[var(--sub)]">
          No generations yet.{" "}
          <Link href="/image" className="font-medium text-[var(--brand)]">
            Create one
          </Link>
          .
        </div>
      ) : (
        <div className="columns-2 gap-4 md:columns-3 xl:columns-4">
          {shown.map((it) => (
            <div
              key={it.id}
              className="group relative mb-4 break-inside-avoid overflow-hidden rounded-[14px] border border-[var(--line)] bg-[var(--card)]"
            >
              <button
                type="button"
                onClick={() => setDetail(it)}
                className="relative block w-full cursor-pointer"
                title="Open details"
              >
                {it.url ? (
                  // aspect-[4/5] reserves height before the media decodes —
                  // without it the masonry column collapsed, every tile landed
                  // in the viewport, and lazy-loading fetched all of them.
                  <span className="block aspect-[4/5] w-full overflow-hidden bg-[var(--inset)]">
                    {it.type === "video" ? (
                      <RefVideo src={it.url} path={it.path} jobId={it.jobId ?? it.id} muted playsInline preload="metadata" className="size-full object-cover" />
                    ) : (
                      <RefImage src={it.url} path={it.path} jobId={it.jobId ?? it.id} alt="" loading="lazy" className="size-full object-cover" />
                    )}
                  </span>
                ) : (
                  <span className="grid aspect-square w-full place-items-center bg-[var(--inset)]">
                    {it.type === "video" ? (
                      <Video className="size-6 text-[var(--line-strong)]" />
                    ) : (
                      <ImageIcon className="size-6 text-[var(--line-strong)]" />
                    )}
                  </span>
                )}
                {/* design overlay: gradient + model + credits */}
                <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 to-transparent [background-size:100%_60%] [background-position:bottom] [background-repeat:no-repeat]" />
                <span className="invisible absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-black/55 text-white backdrop-blur group-hover:visible">
                  <Maximize2 className="size-3.5" />
                </span>
              </button>
              <button data-glass-action="icon"
                type="button"
                onClick={() => void remove(it)}
                disabled={deletingId === it.id}
                aria-label="Delete generation"
                title="Delete"
                className="invisible absolute left-2 top-2 z-10 grid size-7 place-items-center rounded-full bg-black/55 text-white backdrop-blur transition-colors hover:bg-[var(--destructive)] group-hover:visible"
              >
                {deletingId === it.id ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Trash2 className="size-3.5" />
                )}
              </button>
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 px-3.5 pb-3">
                <span className="truncate text-[12px] font-semibold text-white">
                  {it.model}
                </span>
                <span className="flex items-center gap-2.5">
                  <span className="font-display text-[12px] font-bold text-[var(--brand)]">
                    {it.credits} cr
                  </span>
                  {it.url && (
                    <button data-glass-action="frost"
                      type="button"
                      onClick={() => void downloadUrl(it.url!, fileName(it))}
                      aria-label="Download"
                      title="Download"
                      className="pointer-events-auto grid size-8 shrink-0 place-items-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur transition-colors hover:text-[var(--brand)]"
                    >
                      <Download className="size-4" />
                    </button>
                  )}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Detail modal — fullscreen media + metadata */}
      {detail && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setDetail(null)}
        >
          <div
            className="grid max-h-[90vh] w-full max-w-5xl grid-rows-[auto_1fr] overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)] md:grid-cols-[1fr_300px] md:grid-rows-1"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="grid place-items-center overflow-hidden bg-black">
              {detail.url &&
                (detail.type === "video" ? (
                  <RefVideo src={detail.url} path={detail.path} jobId={detail.jobId ?? detail.id} controls autoPlay loop playsInline className="max-h-[90vh] w-full object-contain" />
                ) : (
                  <RefImage src={detail.url} path={detail.path} jobId={detail.jobId ?? detail.id} alt="" full className="max-h-[90vh] w-full object-contain" />
                ))}
            </div>
            <div className="flex max-h-[90vh] flex-col overflow-y-auto p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-[15px] font-extrabold uppercase">Details</h2>
                <button data-glass-action="icon"
                  type="button"
                  onClick={() => setDetail(null)}
                  className="grid size-7 place-items-center rounded-full text-[var(--sub)] hover:bg-[var(--inset)]"
                >
                  <X className="size-4" />
                </button>
              </div>
              {detail.prompt && (
                <p className="mb-3 rounded-[12px] border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5 text-[12px] leading-relaxed text-[var(--sub)]">
                  {detail.prompt}
                </p>
              )}
              <dl className="space-y-2">
                {metadataRows(detail).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3 text-[12px]">
                    <dt className="text-[var(--faint)]">{k}</dt>
                    <dd className="text-right font-medium text-[var(--ink)]">{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-4 flex flex-col gap-2">
                {detail.url && (
                  <button data-glass-action="frost"
                    type="button"
                    onClick={() => void downloadUrl(detail.url!, fileName(detail))}
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--brand)] px-5 py-2.5 text-[13px] font-medium text-[var(--brand-ink)] hover:bg-[var(--brand-press)]"
                  >
                    <Download className="size-4" />
                    Download
                  </button>
                )}
                <button data-glass-action="icon"
                  type="button"
                  onClick={() => void remove(detail)}
                  disabled={deletingId === detail.id}
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-5 py-2.5 text-[13px] font-medium text-[var(--destructive)] transition-colors hover:bg-[var(--inset)] disabled:opacity-60"
                >
                  {deletingId === detail.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {dialog}
    </div>
  );
}
