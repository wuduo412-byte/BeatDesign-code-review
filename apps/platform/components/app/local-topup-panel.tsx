"use client";

import { useEffect, useState } from "react";

// 本地模拟充值面板：直接调用 /api/local-billing，不经过 Stripe。
export function LocalTopUpPanel() {
  const [pending, setPending] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [consented, setConsented] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/consent", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => setConsented(json?.consented === true))
      .catch(() => setConsented(false));
  }, []);

  async function consent() {
    setPending("consent");
    setMsg(null);
    try {
      const res = await fetch("/api/consent", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.error) throw new Error(json.error ?? String(res.status));
      setConsented(true);
      setMsg("已确认素材上传协议，参考图/首尾帧可以随任务提交。");
    } catch (e: any) {
      setMsg(`操作失败：${e?.message ?? e}`);
    } finally {
      setPending(null);
    }
  }

  async function act(action: "topup" | "subscribe") {
    setPending(action);
    setMsg(null);
    try {
      const body =
        action === "topup"
          ? { action, credits: 1000, idempotencyKey: `ui-topup-${Date.now()}` }
          : { action, plan: "plus", interval: "monthly", credits: 0, idempotencyKey: `ui-sub-${Date.now()}` };
      const res = await fetch("/api/local-billing", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.error) throw new Error(json.error ?? String(res.status));
      setMsg(
        action === "topup"
          ? `已充值 1000 积分，当前余额 ${json.balance}`
          : `已激活 Plus 套餐，当前余额 ${json.balance}`,
      );
      setTimeout(() => window.location.reload(), 800);
    } catch (e: any) {
      setMsg(`操作失败：${e?.message ?? e}`);
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="mb-5 rounded-[var(--r-card)] border border-dashed border-[var(--brand)]/40 bg-[var(--brand)]/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[14px] font-semibold">本地测试充值</div>
          <div className="text-[13px] text-[var(--sub)]">
            模拟支付，不产生真实扣款。充值 1000 积分；生成前需处于已订阅状态。
          </div>
        </div>
        <div className="flex gap-2">
          <button data-glass-action="solid"
            onClick={() => void act("topup")}
            disabled={pending !== null}
            className="rounded-[var(--r-control)] bg-[var(--brand)] px-3.5 py-2 text-[13px] font-semibold text-white disabled:opacity-50"
          >
            {pending === "topup" ? "处理中…" : "充值 1000 积分"}
          </button>
          <button data-glass-action="solid"
            onClick={() => void act("subscribe")}
            disabled={pending !== null}
            className="rounded-[var(--r-control)] border border-[var(--line-strong)] bg-[var(--inset)] px-3.5 py-2 text-[13px] font-semibold disabled:opacity-50"
          >
            {pending === "subscribe" ? "处理中…" : "激活 Plus（模拟订阅）"}
          </button>
          <button data-glass-action="frost"
            onClick={() => void consent()}
            disabled={pending !== null || consented === true}
            className="rounded-[var(--r-control)] border border-[var(--line-strong)] bg-[var(--inset)] px-3.5 py-2 text-[13px] font-semibold disabled:opacity-50"
          >
            {consented
              ? "已确认素材上传协议"
              : pending === "consent"
                ? "处理中…"
                : "确认素材上传协议"}
          </button>
        </div>
      </div>
      {msg && <div className="mt-2 text-[13px] text-[var(--ink)]">{msg}</div>}
    </div>
  );
}
