"use client";

import { clientErrorMessage, readJson } from "@/lib/client-api";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Coins, Loader2, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-dialog";

export type JobLogItem = {
  id: string;
  type: string;
  model: string;
  status: string;
  credits: number;
  createdAt: string;
};

export type LedgerItem = {
  id: string;
  reason: string;
  delta: number;
  description: string | null;
  createdAt: string;
};

const dateFmt = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const STATUS_COLOR: Record<string, string> = {
  succeeded: "text-[var(--positive)]",
  failed: "text-[var(--destructive)]",
  processing: "text-[var(--sub)]",
  queued: "text-[var(--sub)]",
};

function Card({
  title,
  action,
  className,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={[
        "rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)] p-5",
        className ?? "",
      ]
        .join(" ")
        .trim()}
    >
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[15px] font-bold tracking-[-0.01em]">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function SettingsView({
  email,
  username,
  balance,
  plan,
  planCancelsAt,
  jobs,
  ledger,
  isAdmin = false,
  passthrough = false,
  planOverride = null,
  providerPaused = false,
}: {
  email: string | null;
  username: string | null;
  balance: number;
  plan?: string | null;
  planCancelsAt?: string | null;
  jobs: JobLogItem[];
  ledger: LedgerItem[];
  isAdmin?: boolean;
  passthrough?: boolean;
  planOverride?: string | null;
  providerPaused?: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(username ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pt, setPt] = useState(passthrough);
  const [ptSaving, setPtSaving] = useState(false);

  const [override, setOverride] = useState<string | null>(planOverride);
  const [adminBusy, setAdminBusy] = useState<string | null>(null);

  // Account deletion (Danger zone).
  const { confirm, dialog } = useConfirm();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function deleteAccount() {
    const ok = await confirm({
      title: "Delete your account?",
      message:
        "Permanently deletes your account, generations, and cancels any subscription. This cannot be undone.",
      confirmLabel: "Delete account",
    });
    if (!ok) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      const r = await fetch("/api/account/delete", { method: "POST" });
      if (!r.ok) throw new Error("failed");
      window.location.href = "/auth/signout";
    } catch {
      setDeleteError("Could not delete your account — contact support.");
      setDeleting(false);
    }
  }

  async function setPlanOverride(next: string | null) {
    setAdminBusy("override");
    try {
      const r = await fetch("/api/settings/plan-override", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ override: next }),
      });
      if (!r.ok) throw new Error("failed");
      setOverride(next);
      router.refresh();
    } catch {
      setError("Could not update the plan override");
    } finally {
      setAdminBusy(null);
    }
  }

  async function selfGrant() {
    setAdminBusy("grant");
    try {
      const r = await fetch("/api/settings/self-grant", { method: "POST" });
      if (!r.ok) throw new Error("failed");
      router.refresh();
    } catch {
      setError("Self-grant failed");
    } finally {
      setAdminBusy(null);
    }
  }

  async function testSubscribe() {
    setAdminBusy("sub");
    try {
      const r = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ test: true }),
      });
      const data = await readJson(r);
      if (!r.ok || !data.url) throw new Error(data.error ?? "failed");
      window.location.href = data.url;
    } catch {
      setError("Could not start the test checkout");
      setAdminBusy(null);
    }
  }

  async function setProviderPause(paused: boolean) {
    setAdminBusy("pause");
    try {
      const r = await fetch("/api/settings/provider-pause", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ paused }),
      });
      if (!r.ok) throw new Error("failed");
      router.refresh();
    } catch {
      setError("Could not update the pause flag");
    } finally {
      setAdminBusy(null);
    }
  }

  async function togglePassthrough() {
    const next = !pt;
    setPtSaving(true);
    try {
      const r = await fetch("/api/settings/passthrough", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ on: next }),
      });
      if (!r.ok) throw new Error("failed");
      setPt(next);
      router.refresh();
    } catch {
      setError("Could not update pass-through mode");
    } finally {
      setPtSaving(false);
    }
  }

  async function saveUsername() {
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      const r = await fetch("/api/settings/username", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: name }),
      });
      const d = await readJson(r);
      if (!r.ok) throw new Error(d.error ?? "Could not save");
      setSaved(true);
      router.refresh();
    } catch (e) {
      setError(clientErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  const initial = (username ?? email ?? "?").charAt(0).toUpperCase();

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
      {/* Profile */}
      <Card title="Profile">
        <div className="flex items-center gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-full bg-[var(--brand)]/15 font-display text-[20px] font-bold text-[var(--brand)]">
            {initial}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[14px] font-medium text-[var(--ink)]">
              {username ?? "No username yet"}
            </p>
            <p className="truncate text-[13px] text-[var(--sub)]">{email}</p>
          </div>
        </div>
        <div className="mt-4 flex flex-col gap-1.5">
          <span className="text-[12px] font-medium text-[var(--faint)]">Username</span>
          <div className="flex gap-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="your_name"
              maxLength={20}
              className="min-w-0 flex-1 rounded-[var(--r-control)] border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5 text-[14px] text-[var(--ink)] placeholder:text-[var(--faint)] focus:border-[var(--brand)] focus:outline-none"
            />
            <button data-glass-action="solid"
              type="button"
              onClick={saveUsername}
              disabled={saving || !name.trim()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand)] px-4 py-2 text-[13px] font-medium text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)] disabled:opacity-50"
            >
              {saving ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : saved ? (
                <Check className="size-3.5" />
              ) : null}
              Save
            </button>
          </div>
          {error && (
            <p className="text-[12px] text-[var(--destructive)]">{error}</p>
          )}
          <p className="text-[12px] text-[var(--faint)]">
            3–20 characters: letters, numbers, underscores.
          </p>
        </div>
      </Card>

      {/* Plan & credits */}
      <Card
        title="Plan & credits"
        action={
          <Link href="/credits" className="text-[13px] font-medium text-[var(--brand)]">
            Full ledger
          </Link>
        }
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 font-display text-[28px] font-bold tracking-[-0.01em]">
              <Coins className="size-5 text-[var(--brand)]" />
              {balance.toLocaleString()}
            </p>
            <p className="text-[13px] text-[var(--sub)]">credits available</p>
          </div>
          <div className="text-right">
            <span
              className={[
                "rounded-full px-2.5 py-1 text-[12px] font-medium capitalize",
                planCancelsAt
                  ? "bg-[var(--destructive)] text-white"
                  : "bg-[var(--brand)] text-[var(--brand-ink)]",
              ].join(" ")}
            >
              {plan
                ? planCancelsAt
                  ? `${plan} · cancelled`
                  : `${plan} plan`
                : "No subscription"}
            </span>
            <p className="mt-1.5 text-[13px] text-[var(--sub)]">
              {plan
                ? planCancelsAt
                  ? `Active until ${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(planCancelsAt))}`
                  : "Active subscription"
                : "Subscribe to start generating"}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href="/api/billing/portal"
            className="inline-flex items-center justify-center rounded-full bg-[var(--brand)] px-4 py-2 text-[13px] font-medium text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)]"
          >
            Manage subscription
          </a>
          <Link
            href="/plans#topups"
            className="inline-flex items-center justify-center rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-4 py-2 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--inset)]"
          >
            Top up credits
          </Link>
          <Link
            href="/plans"
            className="inline-flex items-center justify-center rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-4 py-2 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--inset)]"
          >
            {plan ? "Change plan" : "See plans"}
          </Link>
        </div>
        <p className="mt-3 rounded-[var(--r-control)] border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5 text-[12px] leading-relaxed text-[var(--sub)]">
          Cost is always shown before you generate, and we automatically return
          credits when a run fails. Subscription credits land automatically on every renewal.
        </p>
      </Card>

      {/* Generation log */}
      <Card title="Generation log">
        {jobs.length === 0 ? (
          <p className="text-[13px] text-[var(--sub)]">No generations yet.</p>
        ) : (
          <div className="flex flex-col">
            {jobs.map((j) => (
              <div
                key={j.id}
                className="flex items-center justify-between gap-3 border-b border-[var(--line)] py-2.5 text-[13px] last:border-b-0"
              >
                <span className="w-24 shrink-0 text-[var(--faint)]">
                  {dateFmt.format(new Date(j.createdAt))}
                </span>
                <span className="min-w-0 flex-1 truncate text-[var(--ink)]">
                  {j.model}
                </span>
                <span className={STATUS_COLOR[j.status] ?? "text-[var(--sub)]"}>
                  {j.status}
                </span>
                <span className="w-14 shrink-0 text-right text-[var(--sub)]">
                  −{j.credits}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>


      {/* Owner toolkit */}
      {isAdmin && providerPaused && (
        <Card title="⚠ Generation is PAUSED">
          <p className="text-[13px] leading-relaxed text-[var(--sub)]">
            The provider circuit breaker tripped (fal balance exhausted/locked).
            Customers see a friendly &quot;briefly paused&quot; message and nothing is
            charged. Top up fal, then resume.
          </p>
          <button data-glass-action="frost"
            type="button"
            disabled={adminBusy === "pause"}
            onClick={() => void setProviderPause(false)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--positive)] px-4 py-2 text-[13px] font-medium text-[var(--positive-ink)] disabled:opacity-50"
          >
            {adminBusy === "pause" ? "Resuming…" : "Resume generation"}
          </button>
        </Card>
      )}
      {isAdmin && (
        <Card title="Admin · testing toolkit">
          {/* True-cost toggle */}
          <div className="flex items-center justify-between gap-4">
            <p className="text-[13px] leading-relaxed text-[var(--sub)]">
              <b>True-cost mode.</b> ON = every price in the studios is the{" "}
              <b>real fal cost</b> (pure pass-through, no markup) and your
              generations charge that. OFF = you see and pay exactly what a
              customer pays (markup + all fees included).
            </p>
            <button
              type="button"
              role="switch"
              aria-checked={pt}
              disabled={ptSaving}
              onClick={togglePassthrough}
              className={[
                "relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-50",
                pt ? "bg-[var(--brand)]" : "bg-[var(--secondary)]",
              ].join(" ")}
            >
              <span
                className={[
                  "absolute left-0 top-0.5 size-5 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.25)] transition-transform",
                  pt ? "translate-x-[18px]" : "translate-x-0.5",
                ].join(" ")}
              />
            </button>
          </div>
          <p className="mt-2 rounded-[var(--r-control)] border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-[12px] text-[var(--sub)]">
            {pt
              ? "TRUE COST — studios show raw fal pricing."
              : "CLIENT COST — studios show customer pricing (markup included)."}
          </p>

          {/* View as plan */}
          <div className="mt-4 border-t border-[var(--line)] pt-4">
            <p className="mb-2 text-[13px] font-medium">View the app as</p>
            <div className="flex flex-wrap gap-1.5">
              {([
                [null, "My real plan"],
                ["none", "Free tier"],
                ["starter", "Starter"],
                ["plus", "Plus"],
                ["pro", "Pro"],
              ] as const).map(([val, label]) => (
                <button data-glass-action="frost"
                  key={label}
                  type="button"
                  disabled={adminBusy === "override"}
                  onClick={() => void setPlanOverride(val)}
                  className={[
                    "rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors disabled:opacity-50",
                    override === val
                      ? "bg-[var(--brand)] text-[var(--brand-ink)]"
                      : "bg-[var(--inset)] text-[var(--sub)] hover:text-[var(--ink)]",
                  ].join(" ")}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[12px] text-[var(--faint)]">
              Changes locked features and plan visibility everywhere — your real
              subscription and generation access stay untouched.
            </p>
          </div>

          {/* Quick credits + test subscription */}
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--line)] pt-4">
            <button data-glass-action="frost"
              type="button"
              disabled={adminBusy === "grant"}
              onClick={() => void selfGrant()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand)] px-4 py-2 text-[13px] font-medium text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)] disabled:opacity-50"
            >
              {adminBusy === "grant" ? "Granting…" : "+1,000 test credits"}
            </button>
            <button data-glass-action="frost"
              type="button"
              disabled={adminBusy === "sub"}
              onClick={() => void testSubscribe()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-4 py-2 text-[13px] font-medium transition-colors hover:bg-[var(--inset)] disabled:opacity-50"
            >
              {adminBusy === "sub" ? "Opening…" : "Test subscribe · $1"}
            </button>
          </div>
        </Card>
      )}

      {/* Ledger preview */}
      <Card
        title="Recent credit activity"
        action={
          <Link href="/credits" className="text-[13px] font-medium text-[var(--brand)]">
            View all
          </Link>
        }
      >
        {ledger.length === 0 ? (
          <p className="text-[13px] text-[var(--sub)]">No credit activity yet.</p>
        ) : (
          <div className="flex flex-col">
            {ledger.map((l) => (
              <div
                key={l.id}
                className="flex items-center justify-between gap-3 border-b border-[var(--line)] py-2.5 text-[13px] last:border-b-0"
              >
                <span className="w-24 shrink-0 text-[var(--faint)]">
                  {dateFmt.format(new Date(l.createdAt))}
                </span>
                <span className="min-w-0 flex-1 truncate capitalize text-[var(--ink)]">
                  {l.reason}
                </span>
                <span
                  className={
                    l.delta >= 0
                      ? "font-medium text-[var(--positive)]"
                      : "text-[var(--ink)]"
                  }
                >
                  {l.delta >= 0 ? "+" : ""}
                  {l.delta}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Danger zone — self-serve account deletion (GDPR/CCPA erasure) */}
      <section className="rounded-[var(--r-card)] border border-[var(--destructive)]/40 bg-[var(--card)] p-5 xl:col-span-2">
        <h2 className="mb-4 font-display text-[15px] font-bold tracking-[-0.01em] text-[var(--destructive)]">
          Danger zone
        </h2>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-[14px] font-medium text-[var(--ink)]">Delete account</p>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--sub)]">
              Permanently deletes your account, generations, and cancels any
              subscription. This cannot be undone.
            </p>
            {deleteError && (
              <p className="mt-2 text-[12px] text-[var(--destructive)]">
                {deleteError}
              </p>
            )}
          </div>
          <button data-glass-action="icon"
            type="button"
            disabled={deleting}
            onClick={() => void deleteAccount()}
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-[var(--destructive)] px-4 py-2 text-[13px] font-medium text-[var(--destructive)] transition-colors hover:bg-[var(--destructive)] hover:text-white disabled:opacity-50 sm:self-auto"
          >
            {deleting ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Trash2 className="size-3.5" />
            )}
            {deleting ? "Deleting…" : "Delete account"}
          </button>
        </div>
      </section>
      {dialog}
    </div>
  );
}
