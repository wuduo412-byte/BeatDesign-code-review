"use client";

import { auditActions } from "@/lib/admin-labels";
import { Fragment, useMemo, useState } from "react";

export type LogRow = {
  id: string;
  created_at: string;
  level: "info" | "warn" | "error";
  category: string;
  summary: string;
  email: string | null;
  job_id: string | null;
  detail: unknown;
};

const LEVEL_STYLE: Record<string, string> = {
  error: "bg-[var(--destructive)]/12 text-[var(--destructive)]",
  warn: "bg-[#b26a12]/12 text-[#b26a12]",
  info: "bg-[var(--secondary)] text-[var(--sub)]",
};

const CATEGORIES = ["all", "admin_audit", "generation", "billing", "security", "moderation", "admin", "system"] as const;

const CATEGORY_LABELS: Record<(typeof CATEGORIES)[number], string> = {
  all: "全部", admin_audit: "管理员操作", generation: "生成", billing: "计费",
  security: "安全", moderation: "审核", admin: "后台", system: "系统",
};
const LEVEL_LABELS = { info: "信息", warn: "警告", error: "错误" };

const fmt = new Intl.DateTimeFormat("zh-CN", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export function LogsPanel({ rows }: { rows: LogRow[] }) {
  const [cat, setCat] = useState<(typeof CATEGORIES)[number]>("all");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const audit = (row: LogRow) => row.detail as { kind?: string; actorEmail?: string; action?: string; targetId?: string; before?: Record<string, unknown>; after?: Record<string, unknown> } | null;
  const fields: Record<string, string> = { label: "模型名称", enabled: "启用状态", archived: "归档状态",
    creditsPerUnit: "单价", costCents: "成本", costNote: "成本备注", providerKey: "供应商编号",
    upstreamModel: "上游模型", paramLimits: "参数限制", routes: "线路", creditValueCents: "积分换算率",
    name: "名称", base_url: "接口地址", priority: "优先级", id: "编号", balance: "余额" };
  const displayValue = (value: unknown) => value == null ? "—" : value === true ? "是" : value === false ? "否" : JSON.stringify(value);
  const summary = (row: LogRow) => {
    const action = audit(row)?.action;
    if (action) return auditActions[action] ?? "管理员操作";
    if (/[\u3400-\u9fff]/u.test(row.summary)) return row.summary;
    return row.level === "error" ? "处理失败" : "事件详情";
  };
  const changed = (row: LogRow) => {
    const event = audit(row);
    const before = event?.before ?? {};
    const after = event?.after ?? {};
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
    return keys.map((key) => (fields[key] ?? key) + " " + displayValue(before[key]) + " → " + displayValue(after[key])).join(" · ");
  };
  const filtered = useMemo(
    () =>
      rows.filter(
        (r) => (cat === "all" || (cat === "admin_audit" ? audit(r)?.kind === "admin_audit" : r.category === cat)) && (!errorsOnly || r.level === "error"),
      ),
    [rows, cat, errorsOnly],
  );

  const errorCount = rows.filter((r) => r.level === "error").length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[26px] font-black uppercase tracking-[-0.01em]">
            事件日志
          </h1>
          <p className="text-[13px] text-[var(--sub)]">
            最近 {rows.length} 条事件 · <span className="text-[var(--destructive)]">{errorCount} 条错误</span>
          </p>
        </div>
        <label className="flex items-center gap-2 text-[13px] font-medium">
          <input
            type="checkbox"
            checked={errorsOnly}
            onChange={(e) => setErrorsOnly(e.target.checked)}
            className="size-4 accent-[var(--destructive)]"
          />
          只看错误
        </label>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((c) => (
          <button data-glass-action="segment"
            key={c}
            type="button"
            aria-pressed={cat === c}
            onClick={() => setCat(c)}
            className={[
              "rounded-full border px-3 py-1 text-[12.5px] font-semibold capitalize transition-colors",
              cat === c
                ? "border-[var(--brand)] bg-[var(--brand)]/10 text-[var(--brand)]"
                : "border-[var(--line)] text-[var(--sub)] hover:border-[var(--line-strong)]",
            ].join(" ")}
          >
            {CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>

      <div role="region" aria-label="事件列表" tabIndex={0} className="@container overflow-x-auto rounded-[14px] border border-[var(--line)]">
        {filtered.length === 0 ? (
          <p className="p-8 text-center text-[14px] text-[var(--sub)]">
            {rows.length === 0 ? "暂无事件。" : "没有符合条件的事件。"}
          </p>
        ) : (
          <table className="w-full min-w-[40rem] border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-[var(--line)] text-left text-[11px] uppercase tracking-wide text-[var(--faint)]">
                {cat === "admin_audit" ? ["时间","操作人","动作","对象","变更前 → 变更后"].map((label) => <th key={label} className="px-3 py-2 font-semibold">{label}</th>) : <>
                <th className="px-3 py-2 font-semibold">时间</th>
                <th className="px-3 py-2 font-semibold">级别</th>
                <th className="px-3 py-2 font-semibold">分类</th>
                <th className="px-3 py-2 font-semibold">摘要</th>
                <th className="px-3 py-2 font-semibold">用户</th></>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <Fragment key={r.id}>
                  <tr
                    className="border-b border-[var(--line)] transition-colors hover:bg-[var(--secondary)]"
                  >
                    <td className="whitespace-nowrap px-3 py-2 text-[var(--sub)]">{fmt.format(new Date(r.created_at))}</td>
                    {cat === "admin_audit" ? <>
                      <td className="px-3 py-2">{audit(r)?.actorEmail ?? "—"}</td>
                      <td className="px-3 py-2">{summary(r)}</td>
                      <td className="px-3 py-2">{audit(r)?.targetId}</td>
                      <td className="max-w-sm break-words px-3 py-2">{r.detail != null ? <button data-glass-action="frost" type="button" className="text-left underline-offset-2 hover:underline" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>{changed(r) || "查看详情"}</button> : "—"}</td>
                    </> : <>
                    <td className="px-3 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${LEVEL_STYLE[r.level]}`}>
                        {LEVEL_LABELS[r.level] ?? r.level}
                      </span>
                    </td>
                    <td className="px-3 py-2 capitalize text-[var(--sub)]">{CATEGORY_LABELS[r.category as keyof typeof CATEGORY_LABELS] ?? r.category}</td>
                    <td className="px-3 py-2 text-[var(--ink)]"><button data-glass-action="frost" type="button" className="text-left underline-offset-2 hover:underline" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>{summary(r)}</button></td>
                    <td className="whitespace-nowrap px-3 py-2 text-[var(--faint)]">{r.email ?? "—"}</td></>}
                  </tr>
                  {open === r.id && (
                    <tr key={`${r.id}-d`} className="border-b border-[var(--line)] bg-[var(--secondary)]">
                      <td colSpan={5} className="px-3 py-2">
                        <pre className="sticky left-3 max-h-64 max-w-[calc(100cqw-1.5rem)] overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] rounded-[8px] bg-[var(--card)] p-3 text-[12px] leading-relaxed text-[var(--sub)]">
                          <span>原始摘要</span>{"\n"}{r.summary}
                          {r.detail != null && <><span>{"\n\n原始事件数据\n"}</span>{JSON.stringify(r.detail, null, 2)}</>}
                          {r.job_id ? `\n\n任务编号：${r.job_id}` : ""}
                        </pre>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
