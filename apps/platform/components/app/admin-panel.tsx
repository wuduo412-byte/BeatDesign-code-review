"use client";
import { GlassField } from "@/src/components/liquid-glass/glass-select";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { adminErrorMessage, jobStatuses, mediaTypes, plans } from "@/lib/admin-labels";
import Link from "next/link";
import { CreditAdjustDialog } from "./credit-adjust-dialog";

export type AdminUser = {
  id: string;
  email: string | null;
  role: string;
  credit_balance: number;
  created_at: string;
  plan: string | null; // real Stripe subscription
  comp_plan: string | null; // admin-granted comp access
  admin_passthrough: boolean; // true-cost billing (raw fal price, no markup)
  suspended: boolean; // AUP / provider-directive block
};

const COMP_OPTIONS = ["none", "starter", "plus", "pro"] as const;

export type AdminJob = {
  id: string;
  email: string;
  type: string;
  model: string;
  status: string;
  credits: number;
  createdAt: string;
  costCents: number | null;
  creditValue: number | null;
  economicsSource: string | null;
  profit: string | null;
};

const dateFmt = new Intl.DateTimeFormat("zh-CN", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const STATUS_COLOR: Record<string, string> = {
  succeeded: "text-[var(--positive)]",
  failed: "text-[var(--destructive)]",
  processing: "text-[var(--sub)]",
  queued: "text-[var(--sub)]",
};

export function AdminPanel({
  users,
  recentJobs,
  filters,
  models,
  paging,
}: {
  users: AdminUser[];
  recentJobs: AdminJob[];
  filters: { jobStatus: string; jobModel: string; jobFrom: string | null; jobTo: string | null };
  models: { id: string; label: string }[];
  paging: { current: number; total: string; pageSize: number; prev?: string; next?: string };
}) {
  const router = useRouter();
  const [adjustUser, setAdjustUser] = useState<AdminUser | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // True-cost billing: the user is charged raw fal cost (no retail markup) —
  // for friends testing on comped access who burn your fal balance.
  async function setSuspended(userId: string, on: boolean) {
    if (on && !window.confirm("确定暂停此账号？恢复前，该用户无法生成内容、使用创作助手或上传文件。")) return;
    setError(null);
    setBusy(userId);
    try {
      const r = await fetch("/api/admin/suspend", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId, suspended: on }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(adminErrorMessage(d.error, "更新失败，请稍后重试"));
      router.refresh();
    } catch (e) {
      setError(adminErrorMessage((e as Error).message, "操作失败，请稍后重试"));
    } finally {
      setBusy(null);
    }
  }

  async function setPassthrough(userId: string, on: boolean) {
    setError(null);
    setBusy(userId);
    try {
      const r = await fetch("/api/admin/passthrough", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId, on }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(adminErrorMessage(d.error, "更新失败，请稍后重试"));
      router.refresh();
    } catch (e) {
      setError(adminErrorMessage((e as Error).message, "操作失败，请稍后重试"));
    } finally {
      setBusy(null);
    }
  }

  // Comp access: acts as the user's plan when they have no subscription —
  // lets friends use every feature without touching the subscribe flow.
  async function setComp(userId: string, plan: string) {
    setError(null);
    setBusy(userId);
    try {
      const r = await fetch("/api/admin/comp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ userId, plan: plan === "none" ? null : plan }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(adminErrorMessage(d.error, "更新失败，请稍后重试"));
      router.refresh();
    } catch (e) {
      setError(adminErrorMessage((e as Error).message, "操作失败，请稍后重试"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {adjustUser && <CreditAdjustDialog user={adjustUser} close={() => setAdjustUser(null)} saved={() => { setAdjustUser(null); router.refresh(); }} />}
      <div>
        <h1 className="mb-4 text-[17px] font-semibold tracking-[-0.01em]">用户管理</h1>
        {error && (
          <p className="mb-3 text-[13px] text-[var(--destructive)]">{error}</p>
        )}

        {/* Users */}
        <div className="overflow-hidden rounded-[var(--r-card)] border border-[var(--line)]">
          <div className="hidden grid-cols-[1.7fr_0.45fr_0.7fr_0.8fr_0.6fr_0.7fr_0.65fr_0.8fr_0.9fr] gap-3 border-b border-[var(--line)] bg-[var(--inset)] px-4 py-2.5 text-[12px] font-medium text-[var(--faint)] sm:grid">
            <span>用户</span>
            <span>角色</span>
            <span>订阅</span>
            <span>赠送套餐</span>
            <span>成本计费</span>
            <span>状态</span>
            <span className="text-right">积分余额</span>
            <span>注册日期</span>
            <span>积分操作</span>
          </div>
          {users.map((u) => (
            <div
              key={u.id}
              className="grid grid-cols-1 items-center gap-x-3 gap-y-2 border-b border-[var(--line)] px-4 py-3 text-[13px] last:border-b-0 sm:grid-cols-[1.7fr_0.45fr_0.7fr_0.8fr_0.6fr_0.7fr_0.65fr_0.8fr_0.9fr]"
            >
              <span className="truncate text-[var(--ink)]">{u.email}</span>
              <span className="text-[var(--sub)]">{u.role === "admin" ? "管理员" : "用户"}</span>
              <span className={u.plan ? "font-medium capitalize text-[var(--ink)]" : "text-[var(--faint)]"}>
                {u.plan ? plans[u.plan] ?? "未知套餐" : "未订阅"}
              </span>
              <GlassField
                aria-label="赠送套餐"
                value={u.comp_plan ?? "none"}
                disabled={busy === u.id}
                onChange={(e) => void setComp(u.id, e.target.value)}
                className="w-fit rounded-[var(--r-control)] border border-[var(--line)] bg-[var(--inset)] px-2 py-1.5 text-[12.5px] capitalize text-[var(--ink)] focus:border-[var(--brand)] focus:outline-none"
              >
                {COMP_OPTIONS.map((o) => (
                  <option key={o} value={o}>
                    {plans[o]}
                  </option>
                ))}
              </GlassField>
              <button data-glass-action="frost"
                type="button"
                disabled={busy === u.id}
                title="按 fal 原价计费"
                onClick={() => void setPassthrough(u.id, !u.admin_passthrough)}
                className={[
                  "w-fit rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition-colors",
                  u.admin_passthrough
                    ? "border-[var(--brand)] bg-[var(--brand)]/12 text-[var(--brand)]"
                    : "border-[var(--line)] text-[var(--faint)] hover:text-[var(--ink)]",
                ].join(" ")}
              >
                {u.admin_passthrough ? "已开启" : "已关闭"}
              </button>
              <button data-glass-action="solid"
                type="button"
                disabled={busy === u.id}
                title={u.suspended ? "恢复此账号" : "暂停此账号"}
                onClick={() => void setSuspended(u.id, !u.suspended)}
                className={[
                  "w-fit rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition-colors",
                  u.suspended
                    ? "border-[var(--destructive)] bg-[var(--destructive)]/12 text-[var(--destructive)]"
                    : "border-[var(--line)] text-[var(--faint)] hover:text-[var(--ink)]",
                ].join(" ")}
              >
                {u.suspended ? "已暂停" : "正常"}
              </button>
              <span className="text-[var(--ink)] sm:text-right">
                {u.credit_balance.toLocaleString()}
              </span>
              <span className="text-[var(--sub)]">
                {dateFmt.format(new Date(u.created_at))}
              </span>
              <div>
                <button data-glass-action="solid" type="button" onClick={() => setAdjustUser(u)}
                  className="whitespace-nowrap rounded-full bg-[var(--brand)] px-2.5 py-1.5 text-xs text-white">调整积分</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Recent jobs across all users */}
      <div id="recent-jobs" className="scroll-mt-6">
        <h2 className="mb-4 text-[15px] font-semibold tracking-[-0.01em]">
          生成任务
        </h2>
        <form action="/admin#recent-jobs" key={JSON.stringify(filters)} className="mb-3 flex flex-wrap items-end gap-3 text-sm"
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            const query = new URLSearchParams();
            for (const [key, value] of new FormData(event.currentTarget)) {
              if (typeof value === "string" && value.trim()) query.set(key, value.trim());
            }
            router.push("/admin" + (query.size ? "?" + query : "") + "#recent-jobs");
          }}>
          <label>状态 <GlassField name="jobStatus" defaultValue={filters.jobStatus}>
            <option value="">全部</option>
            {["queued", "processing", "succeeded", "failed"].map((status) => <option key={status} value={status}>{jobStatuses[status]}</option>)}
          </GlassField></label>
          <label>模型 <GlassField name="jobModel" defaultValue={filters.jobModel}>
            <option value="">全部</option>
            {models.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </GlassField></label>
          <label>开始日期 <input type="date" name="jobFrom" defaultValue={filters.jobFrom ?? ""} /></label>
          <label>结束日期 <input type="date" name="jobTo" defaultValue={filters.jobTo ?? ""} /></label>
          <button data-glass-action="solid" className="text-[var(--brand)]">筛选任务</button>
        </form>
        <div className="overflow-hidden rounded-[var(--r-card)] border border-[var(--line)]">
          <div className="hidden grid-cols-[1.8fr_0.6fr_1.3fr_0.8fr_0.6fr_1.25fr_0.8fr] gap-3 border-b border-[var(--line)] bg-[var(--inset)] px-4 py-2.5 text-[12px] font-medium text-[var(--faint)] sm:grid">
            <span>用户</span>
            <span>类型</span>
            <span>模型名称</span>
            <span>状态</span>
            <span className="text-right">扣分</span>
            <span>任务毛利</span>
            <span>日期</span>
          </div>
          {recentJobs.length === 0 ? (
            <div className="px-4 py-6 text-center text-[13px] text-[var(--sub)]">
              暂无符合条件的任务。
            </div>
          ) : (
            recentJobs.map((j) => (
              <div
                key={j.id}
                data-job-id={j.id}
                className="grid grid-cols-2 items-center gap-x-3 gap-y-1 border-b border-[var(--line)] px-4 py-3 text-[13px] last:border-b-0 sm:grid-cols-[1.8fr_0.6fr_1.3fr_0.8fr_0.6fr_1.25fr_0.8fr]"
              >
                <span className="truncate text-[var(--ink)]">{j.email}</span>
                <span className="capitalize text-[var(--sub)]">{mediaTypes[j.type] ?? "未知类型"}</span>
                <span className="truncate text-[var(--sub)]">{j.model}</span>
                <span className={STATUS_COLOR[j.status] ?? "text-[var(--sub)]"}>
                  {jobStatuses[j.status] ?? "未知状态"}
                </span>
                <span className="text-[var(--sub)] sm:text-right">{j.credits}</span>
                <span className="text-[var(--sub)]" title={j.creditValue === null ? "换算率未知" : "下单换算率 " + j.creditValue + " 分/积分"}>
                  {j.profit === null ? "—" : j.profit + " 分"}
                  <span className="block text-xs">
                    {j.economicsSource === "snapshot" ? "下单快照" : "估算"} · 成本 {j.costCents === null ? "未知" : j.costCents + " 分"}
                  </span>
                </span>
                <span className="text-[var(--faint)]">
                  {dateFmt.format(new Date(j.createdAt))}
                </span>
              </div>
            ))
          )}
        </div>
        <nav aria-label="任务分页" className="mt-3 flex gap-3 text-sm">
          {paging.prev && <Link data-glass-action="frost" href={paging.prev}>上一页</Link>}
          <span>共 {paging.total} 条 · 第 {paging.current} 页 · 每页 {paging.pageSize} 条</span>
          {paging.next && <Link data-glass-action="frost" href={paging.next}>下一页</Link>}
        </nav>
      </div>
    </div>
  );
}
