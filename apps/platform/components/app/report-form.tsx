"use client";
import { GlassField } from "@/src/components/liquid-glass/glass-select";

import { clientErrorMessage, readJson } from "@/lib/client-api";
import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";

const CATEGORIES = [
  { value: "ncii", label: "Non-consensual imagery" },
  { value: "deepfake", label: "Deepfake of a real person" },
  { value: "csam", label: "Child safety" },
  { value: "copyright", label: "Copyright" },
  { value: "other", label: "Other" },
] as const;

export function ReportForm() {
  const [category, setCategory] = useState<string>("ncii");
  const [target, setTarget] = useState("");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!message.trim()) {
      setError("Please describe the issue before submitting.");
      return;
    }
    setSubmitting(true);
    try {
      const r = await fetch("/api/report", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          category,
          targetJobId: target.trim() || undefined,
          message: message.trim(),
          email: email.trim() || undefined,
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error ?? "Could not submit — try again.");
      setDone(true);
    } catch (err) {
      setError(clientErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <div className="mt-8 rounded-[18px] border border-[var(--line-strong)] bg-[var(--card)] p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--positive)]/12">
            <CheckCircle2 className="size-4 text-[var(--positive)]" />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--ink)]">
              Thank you — our team reviews reports within 48 hours.
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--sub)]">
              Reports involving minors or non-consensual intimate imagery are
              prioritized ahead of everything else. If you left an email, we may
              reach out for more detail.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mt-8 flex flex-col gap-5">
      <label className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-[var(--faint)]">
          What are you reporting?
        </span>
        <GlassField
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-[var(--r-control)] border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5 text-[14px] text-[var(--ink)] focus:border-[var(--brand)] focus:outline-none"
        >
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </GlassField>
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-[var(--faint)]">
          Link or job ID <span className="text-[var(--faint)]">(optional)</span>
        </span>
        <input
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          placeholder="Paste a link or the ID of the content"
          className="rounded-[var(--r-control)] border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5 text-[14px] text-[var(--ink)] placeholder:text-[var(--faint)] focus:border-[var(--brand)] focus:outline-none"
        />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-[var(--faint)]">
          Describe the issue
        </span>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={5}
          maxLength={4000}
          placeholder="Tell us what's wrong and, if you can, how to find it."
          className="resize-y rounded-[var(--r-control)] border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5 text-[14px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--faint)] focus:border-[var(--brand)] focus:outline-none"
        />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-[var(--faint)]">
          Your email <span className="text-[var(--faint)]">(optional, for follow-up)</span>
        </span>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="rounded-[var(--r-control)] border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5 text-[14px] text-[var(--ink)] placeholder:text-[var(--faint)] focus:border-[var(--brand)] focus:outline-none"
        />
      </label>

      {error && <p className="text-[13px] text-[var(--destructive)]">{error}</p>}

      <div>
        <button data-glass-action="solid"
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand)] px-6 py-2.5 text-[14px] font-medium text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)] disabled:opacity-50"
        >
          {submitting && <Loader2 className="size-4 animate-spin" />}
          Submit report
        </button>
      </div>

      <p className="rounded-[var(--r-control)] border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5 text-[12px] leading-relaxed text-[var(--sub)]">
        For non-consensual intimate imagery, we remove verified content in
        accordance with the TAKE IT DOWN Act.
      </p>
    </form>
  );
}
