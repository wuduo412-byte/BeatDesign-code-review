"use client";

import { clientErrorMessage, readJson } from "@/lib/client-api";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ShieldCheck } from "lucide-react";

// Media-upload agreement (Higgsfield-style "media upload agreement"): a hard
// gate shown once before the user's first upload. The user actively confirms
// (unchecked by default) that they hold rights/consent for every person
// visible in media they upload. Recorded server-side via /api/consent —
// /api/upload refuses (428) until it's on file.
//
// Usage: call `uploadFile(fd)` from lib/upload — it opens this modal when
// needed and only proceeds after confirmation. The host is mounted once in
// AppBar; the module-level registry connects the two.

const LS_KEY = "appname.upload.consent.v1";

type Resolver = (confirmed: boolean) => void;
let openModal: ((resolve: Resolver) => void) | null = null;

function hasLocalConsent(): boolean {
  try {
    return !!localStorage.getItem(LS_KEY);
  } catch {
    return false;
  }
}
function setLocalConsent() {
  try {
    localStorage.setItem(LS_KEY, new Date().toISOString());
  } catch {}
}
export function clearLocalConsent() {
  try {
    localStorage.removeItem(LS_KEY);
  } catch {}
}

// Ensures the agreement is confirmed + recorded. Resolves true when uploads
// may proceed. If no modal host is mounted (shouldn't happen — AppBar is on
// every authed surface), we proceed and let the server 428 backstop speak.
export async function ensureUploadConsent(): Promise<boolean> {
  if (hasLocalConsent()) return true;
  // The server may already have it (new device / cleared storage).
  try {
    const r = await fetch("/api/consent");
    const d = await readJson(r);
    if (d?.consented) {
      setLocalConsent();
      return true;
    }
  } catch {}
  if (!openModal) return true;
  const confirmed = await new Promise<boolean>((resolve) => openModal!(resolve));
  if (!confirmed) return false;
  const r = await fetch("/api/consent", { method: "POST" });
  if (!r.ok) return false;
  setLocalConsent();
  return true;
}

const RULES = [
  "People in your uploads must be you, or adults (18+) who gave you their consent — never minors.",
  "No public figures or celebrities without their documented permission.",
  "No sexually explicit or intimate imagery of any real person.",
  "You own (or are licensed to use) any other content you upload.",
];

export function UploadConsentHost() {
  const [resolver, setResolver] = useState<Resolver | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    openModal = (resolve) => {
      setChecked(false);
      setBusy(false);
      setResolver(() => resolve);
    };
    return () => {
      openModal = null;
    };
  }, []);

  if (!resolver) return null;

  const close = (confirmed: boolean) => {
    if (confirmed) setBusy(true);
    resolver(confirmed);
    setResolver(null);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-consent-title"
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => close(false)} />
      <div className="relative w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 shadow-2xl">
        <div className="mb-4 inline-flex size-11 items-center justify-center rounded-full bg-[var(--brand)]/12 text-[var(--brand)]">
          <ShieldCheck className="size-5" />
        </div>
        <h2
          id="upload-consent-title"
          className="font-display text-xl font-bold tracking-[-0.01em] text-[var(--ink)]"
        >
          Media upload agreement
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--sub)]">
          Before your first upload, confirm how reference media may be used:
        </p>
        <ul className="mt-3 space-y-2">
          {RULES.map((r) => (
            <li key={r} className="flex gap-2 text-[13px] leading-relaxed text-[var(--sub)]">
              <span className="mt-[7px] size-1.5 shrink-0 rounded-full bg-[var(--brand)]" />
              {r}
            </li>
          ))}
        </ul>

        <label className="mt-5 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--line)] bg-[var(--inset,var(--secondary))] p-3">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => setChecked(e.target.checked)}
            className="mt-0.5 size-4 accent-[var(--brand)]"
          />
          <span className="text-[13px] leading-relaxed text-[var(--ink)]">
            I confirm I have rights and consent for every person visible in media I
            upload, and I accept the{" "}
            <a
              href="/legal/aup"
              target="_blank"
              rel="noreferrer"
              className="text-[var(--brand)] underline underline-offset-2"
            >
              Acceptable Use Policy
            </a>
            .
          </span>
        </label>

        <div className="mt-4 flex gap-2">
          <button data-glass-action="frost"
            onClick={() => close(false)}
            className="flex-1 rounded-xl border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] transition hover:bg-[var(--secondary)]"
          >
            Cancel
          </button>
          <button data-glass-action="solid"
            onClick={() => close(true)}
            disabled={!checked || busy}
            className="flex-1 rounded-xl bg-[var(--brand)] px-4 py-2.5 text-sm font-semibold text-[var(--brand-ink)] transition hover:opacity-90 disabled:opacity-50"
          >
            Confirm & continue
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
