"use client";

import { clientErrorMessage, readJson } from "@/lib/client-api";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { AuthModal } from "@/components/app/auth-modal";
import type { PlanKey } from "@/lib/plans";

// Landing pricing CTA: straight to Stripe. Signed in → checkout session;
// signed out → auth modal, and the stored intent resumes the exact checkout
// on /plans right after authentication (same key plans-view consumes).
const INTENT_KEY = "appname.checkout.intent";

export function PlanCta({
  plan,
  className,
  children,
}: {
  plan: PlanKey;
  className?: string;
  children: React.ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  async function go() {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ plan, interval: "monthly" }),
      });
      if (r.status === 401) {
        try {
          localStorage.setItem(
            INTENT_KEY,
            JSON.stringify({ body: { plan, interval: "monthly" }, key: plan, ts: Date.now() }),
          );
        } catch {
          /* storage full — auth still proceeds, user re-picks on /plans */
        }
        setAuthOpen(true);
        return;
      }
      const d = await readJson(r);
      if (r.ok && d.url) {
        window.location.href = d.url;
        return;
      }
      window.location.href = "/plans"; // graceful fallback
    } catch {
      window.location.href = "/plans";
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button data-glass-action="solid" type="button" onClick={() => void go()} disabled={busy} className={className}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : children}
      </button>
      {authOpen && <AuthModal next="/plans" onClose={() => setAuthOpen(false)} />}
    </>
  );
}
