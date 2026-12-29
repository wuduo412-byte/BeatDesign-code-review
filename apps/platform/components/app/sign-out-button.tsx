"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, LogOut } from "lucide-react";

// Gentle sign-out: spinner in the menu item + a soft full-screen overlay so
// the session ending never feels like the app crashed.
export function SignOutButton({ className }: { className?: string }) {
  const [busy, setBusy] = useState(false);

  async function signOut() {
    if (busy) return;
    setBusy(true);
    try {
      await fetch("/auth/signout", { method: "POST" });
    } catch {
      /* network hiccup — still leave */
    }
    // Small beat so the overlay reads as intentional, not a glitch.
    setTimeout(() => {
      window.location.href = "/";
    }, 450);
  }

  return (
    <>
      <button data-glass-action="frost" type="button" onClick={() => void signOut()} className={className} disabled={busy}>
        {busy ? (
          <Loader2 className="size-4 animate-spin text-[var(--sub)]" />
        ) : (
          <LogOut className="size-4 text-[var(--sub)]" />
        )}
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {busy &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[60] grid place-items-center bg-black/70 backdrop-blur-sm">
            <div className="flex items-center gap-3 rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-6 py-3.5 text-[14px] font-medium shadow-2xl">
              <Loader2 className="size-4 animate-spin text-[var(--brand)]" />
              Signing you out — see you soon
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
