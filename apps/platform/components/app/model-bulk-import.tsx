"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { BTN, FIELD } from "./model-upstream";

type Row = { line: number; modelKey: string; status: "success" | "skipped" | "failed"; reason: string };
const names = { success: "成功", skipped: "跳过", failed: "失败" };

export function ModelBulkImport({ close, refresh }: { close: () => void; refresh: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [rows, setRows] = useState<Row[]>();
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setPending(true);
    try {
      const response = await fetch("/api/local-admin/config", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "importModels", text: form.get("text"), creditsPerUnit: String(form.get("price") ?? "").trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "无法导入");
      setRows(result.results);
      if (text.current) text.current.value = "";
      await refresh().catch(() => setError("导入结果已保存，暂时无法刷新模型列表"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "无法导入");
    } finally { setPending(false); }
  }
  return <dialog ref={dialog} aria-label="批量导入模型" onCancel={(event) => { event.preventDefault(); if (!pending) close(); }}
    className="fixed inset-0 m-auto max-h-[90dvh] w-[min(calc(100%-2rem),42rem)] overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--card)] p-5 text-[var(--ink)] shadow-2xl backdrop:bg-black/45">
    <div className="flex items-center justify-between gap-2"><h2 className="text-base font-semibold">批量导入模型</h2>
      <button data-glass-action="frost" type="button" onClick={close} disabled={pending}>关闭</button></div>
    <form className="mt-3 space-y-3" onSubmit={(event) => void submit(event)}>
      <p className="text-sm text-[var(--sub)]">每行填写模型编号, API 地址, API 密钥。可留空行或用 # 注释。新模型导入后保持停用。</p>
      <label className="grid gap-1 text-sm">导入内容
        <textarea ref={text} name="text" rows={6} required maxLength={220000} spellCheck={false} autoComplete="off" className={FIELD} />
      </label>
      <label className="grid max-w-56 gap-1 text-sm">本批默认积分单价
        <input className={FIELD} type="number" name="price" min={0} max={2147483647} step={1} />
      </label>
      <p className="text-xs text-[var(--sub)]">新模型必须有单价，图片按张，视频按秒。缺少单价只影响需要新增的行。</p>
      <button data-glass-action="frost" className={BTN} disabled={pending}>{pending ? "导入中…" : "导入"}</button>
    </form>
    {error && <p role="alert" className="mt-3 text-sm text-[var(--destructive)]">{error}</p>}
    {rows && <div className="mt-4 border-t border-[var(--line)] pt-3">
      <p role="status" className="mb-2 text-sm font-medium">{(["success", "skipped", "failed"] as const).map((status) =>
        names[status] + " " + rows.filter((row) => row.status === status).length + " 条").join(" · ")}</p>
      <ol className="space-y-1 text-sm">
        {rows.map((row) => <li key={row.line}>第 {row.line} 行 {row.modelKey} · {names[row.status]} · {row.reason}</li>)}
      </ol>
    </div>}
  </dialog>;
}

