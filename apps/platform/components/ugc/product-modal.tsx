"use client";
import { clientErrorMessage, readJson } from "@/lib/client-api";
import { uploadFile } from "@/lib/upload";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { FilmModal } from "@/components/film/film-modal";
import { RefImage } from "@/components/app/ref-image";
import type { MediaRef } from "@/lib/ugc/types";

export type RecentImage = { jobId: string; url: string };

// Product shots: the engine matches the product's exact shape, label and
// colors from these references — more angles = higher fidelity.
export function ProductModal({
  products,
  max,
  recentImages,
  onChange,
  onClose,
}: {
  products: MediaRef[];
  max: number;
  recentImages: RecentImage[];
  onChange: (refs: MediaRef[]) => void;
  onClose: () => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const full = products.length >= max;

  function add(ref: MediaRef) {
    if (full) {
      setError(`Up to ${max} product shots`);
      return;
    }
    setError(null);
    onChange([...products, ref]);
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
      if (data.kind && data.kind !== "image") throw new Error("Product shots must be images");
      add({ url: data.url, path: data.path, name: file.name, kind: "image" });
    } catch (e) {
      setError(clientErrorMessage(e));
    } finally {
      setUploading(false);
    }
  }

  return (
    <FilmModal
      title="Product"
      subtitle={`Upload up to ${max} shots of your product — the engine locks its exact shape, label and colors. More angles = higher fidelity.`}
      onClose={onClose}
      wide={false}
    >
      <div className="space-y-4">
        {products.length > 0 && (
          <div>
            <p className="hs-overline mb-2 text-[var(--faint)]">
              In the ad · {products.length}/{max}
            </p>
            <div className="grid grid-cols-4 gap-2">
              {products.map((p, i) => (
                <div key={`${p.url}-${i}`} className="relative overflow-hidden rounded-[10px] border border-[var(--line)]">
                  <RefImage src={p.url} path={p.path} jobId={p.jobId} alt="" className="aspect-square w-full object-cover" />
                  <button data-glass-action="icon"
                    type="button"
                    onClick={() => onChange(products.filter((_, j) => j !== i))}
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
          disabled={uploading || full}
          onClick={() => fileRef.current?.click()}
          className="grid h-[84px] w-full place-items-center rounded-[14px] border border-dashed border-[var(--line-strong)] text-[var(--sub)] transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)] disabled:opacity-40"
        >
          {uploading ? (
            <Loader2 className="size-5 animate-spin" />
          ) : (
            <span className="text-center">
              <ImagePlus className="mx-auto mb-1 size-5" />
              <span className="block text-[12.5px] font-medium">
                {full ? "Product slots full" : "Upload a product photo"}
              </span>
            </span>
          )}
        </button>
        {error && <p className="text-[12px] text-[var(--destructive)]">{error}</p>}

        {recentImages.length > 0 && (
          <div>
            <p className="hs-overline mb-2 text-[var(--faint)]">Your generations</p>
            <div className="grid grid-cols-4 gap-2">
              {recentImages.slice(0, 12).map((r) => {
                const added = products.some((p) => p.jobId === r.jobId);
                return (
                  <button
                    key={r.jobId}
                    type="button"
                    disabled={added || full}
                    onClick={() => add({ url: r.url, jobId: r.jobId, kind: "image" })}
                    className={[
                      "overflow-hidden rounded-[10px] border transition-transform",
                      added
                        ? "border-[var(--brand)] opacity-60"
                        : full
                          ? "border-[var(--line)] opacity-35"
                          : "border-[var(--line)] hover:-translate-y-0.5 hover:border-[var(--brand)]",
                    ].join(" ")}
                  >
                    <RefImage src={r.url} jobId={r.jobId} alt="" loading="lazy" className="aspect-square w-full object-cover" />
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
