"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Mail, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { APP_NAME } from "@/lib/config";

// Sign-up / sign-in modal (Higgsfield-style split): auth options on the left,
// a living showcase on the right. Google OAuth + passwordless email.

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4.5" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.09 3.57-5.16 3.57-8.81Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.93-2.92l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.29 14.28a7.21 7.21 0 0 1 0-4.56v-3.1H1.29a12 12 0 0 0 0 10.76l4-3.1Z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.6 4.58 1.79l3.44-3.44A11.97 11.97 0 0 0 12 0 12 12 0 0 0 1.29 6.62l4 3.1C6.23 6.88 8.88 4.77 12 4.77Z" />
    </svg>
  );
}

export function AuthModal({
  onClose,
  next,
}: {
  onClose: () => void;
  next?: string; // post-auth destination (default: smart redirect in /auth/confirm)
}) {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState<"google" | "email" | null>(null);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  async function withGoogle() {
    setError(null);
    setPending("google");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/confirm${next ? `?next=${encodeURIComponent(next)}` : ""}` },
    });
    // On success the browser redirects away; only errors land here.
    if (error) {
      setPending(null);
      setError(
        error.message.includes("not enabled")
          ? "Google sign-in isn't enabled yet — use email below."
          : error.message,
      );
    }
  }

  async function withEmail(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const addr = email.trim().toLowerCase();
    if (!addr.includes("@")) {
      setError("Enter a valid email address.");
      return;
    }
    setPending("email");
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email: addr,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${window.location.origin}/auth/confirm${next ? `?next=${encodeURIComponent(next)}` : ""}`,
      },
    });
    setPending(null);
    if (error) {
      setError(error.message);
      return;
    }
    setSent(true);
  }

  // Portal to <body>: landing sections use transforms/filters, which turn
  // `position: fixed` into a local containing block and clip the modal.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      {/* Gentle hand-off: the OAuth redirect unloads the page mid-overlay, so
          the jump to Google never feels like the modal crashed (mirrors the
          sign-out overlay pattern). */}
      {pending === "google" && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/70 backdrop-blur-sm">
          <div className="flex items-center gap-3 rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-6 py-3.5 text-[14px] font-medium shadow-2xl">
            <Loader2 className="size-4 animate-spin text-[var(--brand)]" />
            Signing you in — one moment
          </div>
        </div>
      )}
      <button data-glass-action="frost"
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
      />
      <div className="relative grid max-h-[calc(100dvh-2rem)] w-full max-w-[880px] overflow-y-auto rounded-[22px] border border-[var(--line-strong)] bg-[var(--card)] shadow-2xl md:grid-cols-[1fr_1fr] md:overflow-hidden">
        {/* ---- Left: auth ---- */}
        <div className="flex flex-col justify-center px-7 py-10 sm:px-10">
          <p className="hs-overline flex items-center gap-2 text-[var(--faint)]">
            <span className="size-1.5 animate-rec rounded-full bg-[#e5487c]" />
            {APP_NAME}
          </p>
          <h2 className="mt-3 font-display text-[28px] font-black uppercase leading-none tracking-[-0.01em]">
            Welcome to {APP_NAME}
          </h2>
          <p className="mt-2 text-[13.5px] text-[var(--sub)]">
            Sign up in seconds — the real cost of every generation, shown before you spend.
          </p>

          {sent ? (
            <div className="mt-7 rounded-[14px] border border-[var(--line)] bg-[var(--inset)] p-4 text-center text-[14px]">
              Check your inbox — we sent a sign-in link to{" "}
              <b className="font-semibold">{email.trim().toLowerCase()}</b>.
            </div>
          ) : (
            <div className="mt-7 flex flex-col gap-2.5">
              <button data-glass-action="solid"
                type="button"
                disabled={pending !== null}
                onClick={() => void withGoogle()}
                className="inline-flex w-full items-center justify-center gap-2.5 rounded-[14px] border border-[var(--line-strong)] bg-[var(--inset)] px-4 py-3.5 text-[14px] font-semibold transition-colors hover:border-[var(--brand)]/50 disabled:opacity-60"
              >
                {pending === "google" ? <Loader2 className="size-4 animate-spin" /> : <GoogleIcon />}
                Continue with Google
              </button>

              <div className="my-1.5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--faint)]">
                <span className="h-px flex-1 bg-[var(--line)]" />
                or
                <span className="h-px flex-1 bg-[var(--line)]" />
              </div>

              <form onSubmit={withEmail} className="flex flex-col gap-2.5">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-[14px] border border-[var(--line-strong)] bg-[var(--inset)] px-4 py-3.5 text-[14px] outline-none transition-colors focus:border-[var(--brand)]/60"
                />
                <button data-glass-action="solid"
                  type="submit"
                  disabled={pending !== null}
                  className="inline-flex w-full items-center justify-center gap-2.5 rounded-[14px] bg-[var(--brand)] px-4 py-3.5 text-[14px] font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)] disabled:opacity-60"
                >
                  {pending === "email" ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
                  Continue with email
                </button>
              </form>
              <p className="text-[11.5px] text-[var(--faint)]">
                No password — we email you a one-click sign-in link.
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[var(--faint)]">
                By continuing you confirm you are 18 or older and agree to our{" "}
                <a href="/legal/terms" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-[var(--sub)]">Terms of Service</a>{" "}
                and{" "}
                <a href="/legal/aup" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-[var(--sub)]">Acceptable Use Policy</a>
                , and acknowledge the{" "}
                <a href="/legal/privacy" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-[var(--sub)]">Privacy Policy</a>.
              </p>
            </div>
          )}

          {error && <p className="mt-3 text-[12.5px] text-[var(--destructive)]">{error}</p>}
        </div>

        {/* ---- Right: showcase ---- */}
        <div className="relative hidden min-h-[480px] md:block">
          <video
            src="/showcase/clip-a.mp4"
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/10" />
          <button data-glass-action="frost"
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="absolute right-4 top-4 grid size-9 place-items-center rounded-full bg-black/50 text-white backdrop-blur transition-colors hover:bg-black/70"
          >
            <X className="size-4" />
          </button>
          <div className="absolute inset-x-0 bottom-0 p-6">
            <h3 className="font-display text-[30px] font-black uppercase leading-none text-white">
              Every model.
              <br />
              One studio.
            </h3>
            <p className="mt-2 max-w-[300px] text-[12.5px] leading-relaxed text-white/75">
              Seedance 2.0 · Kling 3.0 · GPT Image 2 · Flows — with honest,
              upfront pricing.
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Drop-in trigger: renders exactly like the button/link it replaces, opens the
// auth modal instead of navigating to /login.
export function AuthCta({
  className,
  children,
  next,
}: {
  className?: string;
  children: React.ReactNode;
  next?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button data-glass-action="solid" type="button" onClick={() => setOpen(true)} className={className}>
        {children}
      </button>
      {open && <AuthModal next={next} onClose={() => setOpen(false)} />}
    </>
  );
}
