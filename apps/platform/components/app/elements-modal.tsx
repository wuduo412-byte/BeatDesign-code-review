"use client";
import { clientErrorMessage, readJson } from "@/lib/client-api";
import { uploadFile } from "@/lib/upload";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AtSign, ImagePlus, Loader2, Plus, X } from "lucide-react";
import { RefImage } from "@/components/app/ref-image";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  deleteElement,
  ELEMENT_CATEGORIES,
  loadElements,
  saveElement,
  slugifyTag,
  type ElementCategory,
  type ElementItem,
} from "@/lib/elements";

// Higgsfield-style Elements library: named reference media, tagged into the
// prompt as @tag. Creation = name + (upload OR pick a recent generation).
export function ElementsModal({
  recentImages,
  onInsert,
  onClose,
}: {
  recentImages: { jobId: string; url: string }[];
  onInsert: (tag: string) => void;
  onClose: () => void;
}) {
  const [items, setItems] = useState<ElementItem[]>(() => loadElements());
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ElementCategory>("Character");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const { confirm, dialog } = useConfirm();

  const named = name.trim().length > 0;

  // Nudge the user to name the element first (Higgsfield names before saving).
  function requireName(): boolean {
    if (named) return true;
    setError("Name your element first — then upload a photo or pick a generation.");
    nameRef.current?.focus();
    return false;
  }

  function add(partial: Pick<ElementItem, "url" | "path" | "jobId">) {
    const label = name.trim();
    const el: ElementItem = {
      id: crypto.randomUUID(),
      tag: slugifyTag(label, items),
      label,
      category,
      createdAt: Date.now(),
      ...partial,
    };
    saveElement(el);
    setItems(loadElements());
    setName("");
    setError(null);
  }

  async function upload(file: File) {
    if (!requireName()) return;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await uploadFile(fd);
      const data = await readJson(r);
      if (!r.ok) throw new Error(data.error ?? "Upload failed");
      if (data.kind && data.kind !== "image") throw new Error("Elements must be images");
      add({ url: data.url, path: data.path });
    } catch (e) {
      setError(clientErrorMessage(e));
    } finally {
      setUploading(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <button data-glass-action="frost" type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/70 backdrop-blur-sm" />
      <div className="relative flex max-h-[calc(100dvh-3rem)] w-full max-w-[720px] flex-col overflow-hidden rounded-[20px] border border-[var(--line-strong)] bg-[var(--card)] shadow-2xl">
        <div className="flex items-start justify-between border-b border-[var(--line)] px-6 py-4">
          <div>
            <h2 className="font-display text-[18px] font-black uppercase tracking-[-0.01em]">Elements</h2>
            <p className="mt-0.5 text-[12.5px] text-[var(--sub)]">
              Reusable characters, products and props — tag them in your prompt with{" "}
              <b className="font-semibold text-[var(--ink)]">@name</b>.
            </p>
          </div>
          <button data-glass-action="frost"
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-full text-[var(--sub)] transition-colors hover:bg-[var(--inset)]"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {error && (
            <p className="rounded-[12px] border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-3 py-2 text-[12.5px] text-[var(--destructive)]">
              {error}
            </p>
          )}

          {/* New element — name + category FIRST, then attach the media. */}
          <section className="rounded-[14px] border border-[var(--line-strong)] bg-[var(--inset)] p-4">
            <p className="hs-overline mb-2.5 text-[var(--faint)]">New element</p>
            <div className="flex items-center gap-2.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--brand)]/15 text-[13px] font-bold text-[var(--brand)]">
                1
              </span>
              <input
                ref={nameRef}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (e.target.value.trim()) setError(null);
                }}
                placeholder="Name it — e.g. Max the husky"
                className="min-w-0 flex-1 rounded-[12px] border border-transparent bg-[var(--card)] px-3.5 py-2.5 text-[13.5px] outline-none transition-colors focus:border-[var(--brand)]/40"
              />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-[34px]">
              {ELEMENT_CATEGORIES.map((c) => (
                <button data-glass-action="segment" aria-pressed={category===c}
                  key={c}
                  type="button"
                  onClick={() => setCategory(c)}
                  className={[
                    "rounded-full px-3 py-1 text-[12px] font-semibold transition-colors",
                    category === c
                      ? "bg-[var(--brand)] text-[var(--brand-ink)]"
                      : "bg-[var(--card)] text-[var(--sub)] hover:text-[var(--ink)]",
                  ].join(" ")}
                >
                  {c}
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-2.5 pl-[34px]">
              <span
                className={[
                  "grid size-6 shrink-0 place-items-center rounded-full text-[13px] font-bold transition-colors",
                  named ? "bg-[var(--brand)]/15 text-[var(--brand)]" : "bg-[var(--card)] text-[var(--faint)]",
                ].join(" ")}
              >
                2
              </span>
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
                disabled={uploading || !named}
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand)] px-4 py-2.5 text-[13px] font-semibold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)] disabled:opacity-40"
              >
                {uploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
                Upload a photo
              </button>
              <span className="text-[12px] text-[var(--faint)]">
                {named ? (
                  <>tagged <b className="font-semibold text-[var(--brand)]">@{slugifyTag(name, items)}</b></>
                ) : (
                  "or pick a generation below"
                )}
              </span>
            </div>
          </section>

          {/* Library */}
          <section>
            <p className="hs-overline mb-2.5 text-[var(--faint)]">Your elements</p>
            {items.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-[var(--line-strong)] p-6 text-center text-[13px] text-[var(--sub)]">
                <AtSign className="mx-auto mb-1.5 size-5 text-[var(--faint)]" />
                Nothing saved yet — name one above, then upload a photo or pick a generation.
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
                {items.map((el) => (
                  <div key={el.id} className="group relative">
                    <button
                      type="button"
                      title={`Insert @${el.tag}`}
                      onClick={() => {
                        onInsert(el.tag);
                        onClose();
                      }}
                      className="w-full overflow-hidden rounded-[14px] border border-[var(--line)] text-left transition-colors hover:border-[var(--brand)]/60"
                    >
                      <RefImage src={el.url} path={el.path} jobId={el.jobId} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                      <span className="block truncate bg-[var(--card)] px-2 py-1.5 text-[11px] font-semibold text-[var(--brand)]">
                        @{el.tag}
                      </span>
                    </button>
                    <button data-glass-action="icon"
                      type="button"
                      title="Delete element"
                      onClick={async () => {
                        if (await confirm({ title: `Delete @${el.tag}?`, confirmLabel: "Delete" })) {
                          deleteElement(el.id);
                          setItems(loadElements());
                        }
                      }}
                      className="invisible absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-black/65 text-white transition-colors hover:bg-[var(--destructive)] group-hover:visible"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* From generations */}
          {recentImages.length > 0 && (
            <section>
              <p className="hs-overline mb-2.5 text-[var(--faint)]">
                {named ? `Save “${name.trim()}” from a generation` : "Or pick from your generations"}
              </p>
              <div className={"grid grid-cols-4 gap-2 sm:grid-cols-6" + (named ? "" : " opacity-50")}>
                {recentImages.slice(0, 12).map((r) => (
                  <button
                    key={r.jobId}
                    type="button"
                    onClick={() => {
                      if (!requireName()) return;
                      add({ url: r.url, jobId: r.jobId });
                    }}
                    className="group/pick relative overflow-hidden rounded-[10px] border border-[var(--line)] transition-transform hover:-translate-y-0.5 hover:border-[var(--brand)]"
                  >
                    <RefImage src={r.url} jobId={r.jobId} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                    <span className="absolute inset-0 grid place-items-center bg-black/45 opacity-0 transition-opacity group-hover/pick:opacity-100">
                      <Plus className="size-4 text-white" />
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
      {dialog}
    </div>,
    document.body,
  );
}
