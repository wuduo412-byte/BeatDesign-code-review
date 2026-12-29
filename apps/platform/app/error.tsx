"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";

// Route-level error boundary. Before this existed, a single render throw (e.g. a
// stale model key in a saved Flow/Film doc) took the whole page down with no
// recovery. Now the user gets a reset + a way out.
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("route error:", error);
  }, [error]);

  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <div className="max-w-md text-center">
        <h1 className="font-display text-[28px] font-extrabold uppercase tracking-[-0.02em]">
          Something broke
        </h1>
        <p className="mt-2 text-[14px] leading-relaxed text-[var(--sub)]">
          This screen hit an unexpected error. Your work and credits are safe —
          try again, or head back home.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button data-glass-action="icon"
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-5 py-2.5 text-[14px] font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)]"
          >
            <RotateCcw className="size-4" />
            Try again
          </button>
          <Link
            href="/explore"
            className="rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-5 py-2.5 text-[14px] font-semibold transition-colors hover:bg-[var(--inset)]"
          >
            Back to Explore
          </Link>
        </div>
      </div>
    </div>
  );
}
