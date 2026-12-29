"use client";
import { GlassField } from "@/src/components/liquid-glass/glass-select";

import { adminErrorMessage } from "@/lib/admin-labels";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AdminUser } from "./admin-panel";

export function CreditAdjustDialog({ user, close, saved }: { user: AdminUser; close: () => void; saved: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const requestId = useRef<string | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("人工收款");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const delta = Number(amount);
  const valid = Number.isInteger(delta) && delta !== 0 && Math.abs(delta) <= 2147483647;
  useEffect(() => { dialog.current?.showModal(); requestId.current ??= crypto.randomUUID(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || busy || !requestId.current) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/local-admin/credits", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId: user.id, delta, reason, note, idempotencyKey: requestId.current }),
      });
      const answer = await response.json();
      if (!response.ok) { setError(adminErrorMessage(answer.error, "调整失败，请稍后重试")); return; }
      saved();
    } catch { setError("连接中断。可以重试本次操作，积分只会调整一次。"); }
    finally { setBusy(false); }
  }
  const field = "w-full rounded-md border border-[var(--line)] bg-[var(--inset)] p-2";
  return <dialog ref={dialog} aria-labelledby="credit-adjust-title"
    onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}
    className="m-auto w-[min(28rem,95vw)] rounded-xl border border-[var(--line)] bg-[var(--card)] p-5 text-[var(--ink)] backdrop:bg-black/55">
    <form onSubmit={(event) => void submit(event)} className="space-y-3">
      <h2 id="credit-adjust-title" className="text-lg font-semibold">调整积分</h2>
      <p>{user.email} · 当前 {user.credit_balance} 积分</p>
      <label className="block">变动数量<input className={field} type="number" step={1} min={-2147483647} max={2147483647}
        value={amount} onChange={(e) => setAmount(e.target.value)} required /></label>
      <label className="block">原因<GlassField className={field} value={reason} onChange={(e) => setReason(e.target.value)}>
        {["人工收款", "补偿", "退款", "活动赠送", "其他"].map((item) => <option key={item}>{item}</option>)}
      </GlassField></label>
      <label className="block">备注<textarea className={field} value={note} maxLength={1000}
        onChange={(e) => setNote(e.target.value)} required={reason === "人工收款" || reason === "其他"} /></label>
      <p>调整后余额：{valid ? user.credit_balance + delta : "—"}</p>
      {error && <p role="alert" className="text-[var(--destructive)]">{error}</p>}
      <div className="flex gap-3">
        <button data-glass-action="solid" type="submit" className="rounded-md bg-[var(--brand)] px-3 py-2 text-white disabled:opacity-50" disabled={!valid || busy}>确认调整</button>
        <button data-glass-action="frost" type="button" onClick={close} disabled={busy}>取消</button>
      </div>
    </form>
  </dialog>;
}
