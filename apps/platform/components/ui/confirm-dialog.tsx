"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Trash2 } from "lucide-react";

// App-wide destructive-action confirmation. Replaces the old "click the trash
// twice" pattern: callers await confirm({...}) and only proceed on true.
//
//   const { confirm, dialog } = useConfirm();
//   ...
//   if (await confirm({ title: "Delete this render?" })) remove(id);
//   ...
//   return <>{...}{dialog}</>;

type ConfirmOpts = {
  title: string;
  message?: string;
  cancelLabel?: string;
  confirmLabel?: string; // default "Delete"
};

export function useConfirm() {
  const [opts, setOpts] = useState<ConfirmOpts | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback((o: ConfirmOpts) => {
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setOpts(o);
    });
  }, []);

  const settle = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpts(null);
  }, []);

  const dialog = opts ? (
    <ConfirmDialog
      title={opts.title}
      message={opts.message}
      confirmLabel={opts.confirmLabel}
      cancelLabel={opts.cancelLabel}
      onConfirm={() => settle(true)}
      onCancel={() => settle(false)}
    />
  ) : null;

  return { confirm, dialog };
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
}: ConfirmOpts & {
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();

    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onCancel, onConfirm]);

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
    >
      <button data-glass-action="frost"
        type="button"
        aria-label={cancelLabel}
        onClick={onCancel}
        className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
      />
      <div className="relative w-full max-w-[360px] rounded-[18px] border border-[var(--line-strong)] bg-[var(--card)] p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--destructive)]/12">
            <Trash2 className="size-4 text-[var(--destructive)]" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold leading-snug text-[var(--ink)]">{title}</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--sub)]">
              {message ?? "This can't be undone."}
            </p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button data-glass-action="frost"
            type="button"
            onClick={onCancel}
            autoFocus
            className="rounded-full border border-[var(--line-strong)] bg-[var(--inset)] px-4 py-2 text-[13px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--secondary)]"
          >
            {cancelLabel}
          </button>
          <button data-glass-action="danger"
            type="button"
            onClick={onConfirm}
            className="rounded-full bg-[var(--destructive)] px-4 py-2 text-[13px] font-bold text-white transition-[background,transform] hover:brightness-110 active:scale-[0.98]"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
