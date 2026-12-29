"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CreditCard, X } from "lucide-react";

// How long after a dismissal to nag again if the user stays on the page.
const RENAG_MS = 90_000;

// Payment-failed nag. Self-fetches its state so it can be mounted once in the
// AppBar (present on every authed surface) with no prop threading. It re-checks
// on every navigation (AppBar remounts per page) and re-opens on a timer after
// dismissal — it keeps coming back until the payment is resolved. Closing it
// does nothing destructive: the user keeps full access to the app, history and
// settings; only NEW generations are blocked (enforced server-side).
export function PastDueModal() {
  const [pastDue, setPastDue] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<null | "update" | "manage">(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/billing/status")
      .then((r) => (r.ok ? r.json() : { pastDue: false }))
      .then((d) => {
        if (alive && d?.pastDue) {
          setPastDue(true);
          setOpen(true);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Keep nagging until resolved: re-open a while after each dismissal.
  useEffect(() => {
    if (!pastDue || open) return;
    const t = setTimeout(() => setOpen(true), RENAG_MS);
    return () => clearTimeout(t);
  }, [pastDue, open]);

  const go = useCallback((flow?: "payment_method_update") => {
    setBusy(flow ? "update" : "manage");
    window.location.href = flow
      ? `/api/billing/portal?flow=${flow}`
      : "/api/billing/portal";
  }, []);

  if (!pastDue || !open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pastdue-title"
    >
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={() => setOpen(false)}
      />
      <div className="relative w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 shadow-2xl">
        <button data-glass-action="frost"
          onClick={() => setOpen(false)}
          aria-label="Dismiss"
          className="absolute right-4 top-4 text-[var(--faint)] transition-colors hover:text-[var(--ink)]"
        >
          <X className="size-4" />
        </button>

        <div className="mb-4 inline-flex size-11 items-center justify-center rounded-full bg-[var(--destructive)]/12 text-[var(--destructive)]">
          <AlertTriangle className="size-5" />
        </div>

        <h2
          id="pastdue-title"
          className="font-display text-xl font-bold tracking-[-0.01em] text-[var(--ink)]"
        >
          Your payment didn&rsquo;t go through
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--sub)]">
          We couldn&rsquo;t process your latest subscription payment, so new
          generations are paused. Your account, gallery and settings are all
          still here &mdash; update your payment method to pick up right where
          you left off.
        </p>

        <div className="mt-5 flex flex-col gap-2">
          <button data-glass-action="solid"
            onClick={() => go("payment_method_update")}
            disabled={!!busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-semibold text-[var(--brand-ink)] transition hover:opacity-90 disabled:opacity-60"
          >
            <CreditCard className="size-4" />
            {busy === "update" ? "Opening…" : "Update payment & retry"}
          </button>
          <button data-glass-action="frost"
            onClick={() => go()}
            disabled={!!busy}
            className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] transition hover:bg-[var(--secondary)] disabled:opacity-60"
          >
            {busy === "manage" ? "Opening…" : "Manage subscription"}
          </button>
        </div>

        <button data-glass-action="frost"
          onClick={() => setOpen(false)}
          className="mt-3 w-full text-center text-xs text-[var(--faint)] transition-colors hover:text-[var(--sub)]"
        >
          Dismiss for now — generation stays paused until payment is resolved
        </button>
      </div>
    </div>
  );
}
