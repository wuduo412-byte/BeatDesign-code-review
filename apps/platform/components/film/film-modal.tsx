"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

// Full-screen picker overlay for the Film Studio (camera moves, color grades,
// frame selection). Carries .film-console + data-theme="dark" itself — the
// console surface vars only exist under the dark theme.
export function FilmModal({
  title,
  subtitle,
  onClose,
  children,
  wide = true,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div
      data-theme="dark"
      className="film-console fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8"
      role="dialog"
      aria-modal="true"
    >
      <button data-glass-action="frost"
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
      />
      <div
        className={[
          "relative flex max-h-full w-full flex-col overflow-hidden rounded-[20px] border border-[var(--line-strong)] bg-[var(--card)] shadow-2xl",
          wide ? "max-w-[1080px]" : "max-w-[640px]",
        ].join(" ")}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
          <div>
            <h2 className="font-display text-[17px] font-extrabold uppercase tracking-[-0.01em]">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-[12px] text-[var(--sub)]">{subtitle}</p>
            )}
          </div>
          <button data-glass-action="frost"
            type="button"
            onClick={onClose}
            className="grid size-8 shrink-0 place-items-center rounded-full border border-[var(--line-strong)] text-[var(--sub)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}
