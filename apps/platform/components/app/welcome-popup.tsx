"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Clapperboard, Coins, Megaphone, Sparkles, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { APP_NAME } from "@/lib/config";

// One-time welcome after the first successful subscription (Stripe success
// lands on /explore?welcome=1). Just the pitch and an X — no buttons, no
// funnels; the studio speaks for itself.
const SEEN_KEY = "appname.welcomed.v1";

export function WelcomePopup({ show }: { show: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!show) return;
    try {
      if (localStorage.getItem(SEEN_KEY)) return;
      localStorage.setItem(SEEN_KEY, String(Date.now()));
    } catch {
      /* storage unavailable — still show once this visit */
    }
    setOpen(true);
  }, [show]);

  function close() {
    setOpen(false);
    router.replace("/explore"); // drop ?welcome=1 from the URL
  }

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" />
      <div className="relative w-full max-w-[480px] overflow-hidden rounded-[22px] border border-[var(--line-strong)] bg-[var(--card)] p-7 shadow-2xl">
        <button data-glass-action="icon"
          type="button"
          aria-label="Close"
          onClick={close}
          className="absolute right-4 top-4 grid size-9 place-items-center rounded-full border border-[var(--line-strong)] text-[var(--sub)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
        >
          <X className="size-4" />
        </button>

        <p className="hs-overline flex items-center gap-2 text-[var(--faint)]">
          <span className="size-1.5 animate-rec rounded-full bg-[#e5487c]" />
          {APP_NAME}
        </p>
        <h2 className="mt-3 font-display text-[30px] font-black uppercase leading-none tracking-[-0.01em]">
          Welcome!
        </h2>
        <p className="mt-2.5 text-[14px] leading-relaxed text-[var(--sub)]">
          Your credits just landed. Here&apos;s what&apos;s yours now:
        </p>
        <ul className="mt-4 space-y-2.5 text-[13.5px]">
          <li className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 size-4 shrink-0 text-[var(--brand)]" />
            Every frontier model in one studio — images, cinematic video, 4K.
          </li>
          <li className="flex items-start gap-2.5">
            <Clapperboard className="mt-0.5 size-4 shrink-0 text-[var(--brand)]" />
            Flows — chain prompts and models on a canvas, or let the agent build
            the whole workflow for you.
          </li>
          <li className="flex items-start gap-2.5">
            <Megaphone className="mt-0.5 size-4 shrink-0 text-[var(--brand)]" />
            Upscaling, batches and parallel renders as your plan grows.
          </li>
          <li className="flex items-start gap-2.5">
            <Coins className="mt-0.5 size-4 shrink-0 text-[var(--brand)]" />
            The real cost of every generation shown before you spend — and
            failed runs are refunded automatically.
          </li>
        </ul>
      </div>
    </div>,
    document.body,
  );
}
