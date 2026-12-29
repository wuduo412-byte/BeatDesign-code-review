"use client";
import { GlassField } from "@/src/components/liquid-glass/glass-select";

import { adminErrorMessage } from "@/lib/admin-labels";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";

export type StationOption = { id: string; key: string; name: string; base_url: string | null; enabled: boolean; priority: number };
export type SiteKey = { encrypted?:boolean; preset?:boolean; approved?:boolean; channel?:import("@/lib/channel-capabilities").Channel; id: string; provider_id: string; label: string | null; enabled: boolean; key_short: string; model_keys: string[] };
export type SavedUpstream = { providerKey: string; keyId: string; reused: boolean };
export type ConfigReply = { ok: boolean; field?: string; error?: string; upstream?: SavedUpstream };
export type Probe = { ok: boolean; ms?: number; submitted?: boolean; error?: string };

export const FIELD = "rounded-[var(--r-control)] border border-[var(--line-strong)] bg-[var(--inset)] px-3 py-2 text-[13px]";
export const BTN = "rounded-[var(--r-control)] bg-[var(--brand)] px-3 py-2 text-[13px] font-semibold text-white disabled:opacity-50";
const NEW = "__new_station__";

export function readUpstream(form: FormData) {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const providerKey = text("upstreamProvider");
  return {
    providerKey, keyId: text("upstreamKeyId"), secret: text("upstreamSecret"),
    ...(providerKey === NEW && { station: { key: text("stationId"), name: text("stationName"), baseUrl: text("stationUrl") } }),
  };
}

export function UpstreamFields({ providers, keys, initial }: {
  providers: StationOption[]; keys: SiteKey[]; initial?: { providerKey: string; keyId: string };
}) {
  const [selected, setSelected] = useState(initial?.providerKey ?? "");
  const [keyId, setKeyId] = useState(initial?.keyId ?? "");
  const [secret, setSecret] = useState("");
  const [match, setMatch] = useState<{ provider: string; secret: string; enabled: boolean }>();
  const selectedStation = providers.find((site) => site.key === selected);
  const choices = keys.filter((key) => key.enabled && key.provider_id === selectedStation?.id && selectedStation?.enabled);
  const existingKey = choices.find((key) => key.id === keyId);
  const currentMatch = match?.provider === selected && match.secret === secret.trim() ? match : null;

  useEffect(() => {
    const value = secret.trim();
    if (!selected || selected === NEW || !value) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/local-admin/config", {
          method: "POST", headers: { "content-type": "application/json" }, signal: controller.signal,
          body: JSON.stringify({ action: "checkKey", providerKey: selected, secret: value }),
        });
        if (!response.ok) return;
        const result = await response.json();
        setMatch(result.exists ? { provider: selected, secret: value, enabled: result.enabled } : undefined);
      } catch { /* The save transaction checks again. */ }
    }, 280);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [secret, selected]);

  return <div className="grid gap-3">
    <label className="grid gap-1 text-sm">站点
      <GlassField name="upstreamProvider" aria-label="站点" className={FIELD} value={selected} required
        onChange={(e) => { setSelected(e.currentTarget.value); setKeyId(""); setSecret(""); setMatch(undefined); }}>
        <option value="">选择站点</option>
        {providers.filter((site) => site.enabled).map((site) => <option key={site.id} value={site.key}>{site.name}</option>)}
        {selectedStation && !selectedStation.enabled && <option value={selectedStation.key} disabled>{selectedStation.name}（已停用）</option>}
        <option value={NEW}>＋ 新建站点</option>
      </GlassField>
    </label>
    {selected === NEW && <div className="grid gap-2 rounded-lg border border-[var(--line)] p-3">
      <label className="grid gap-1">站点编号<input name="stationId" className={FIELD} required maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" /></label>
      <label className="grid gap-1">站点名称<input name="stationName" className={FIELD} required maxLength={100} /></label>
      <label className="grid gap-1">站点 API 地址<input name="stationUrl" className={FIELD} required type="url" placeholder="本地模拟地址或已批准的 https://…/v1" /></label>
      <p className="text-xs text-[var(--sub)]">随模型一起保存，保存后自动选中。</p>
    </div>}
    {choices.length > 0 && <label className="grid gap-1 text-sm">使用已有密钥
      <GlassField name="upstreamKeyId" aria-label="使用已有密钥" className={FIELD} value={existingKey?.id ?? ""} onChange={(e) => { setKeyId(e.currentTarget.value); setSecret(""); }}>
        <option value="">粘贴新的 API 密钥</option>
        {choices.map((key) => <option key={key.id} value={key.id}>{[key.label, key.key_short].filter(Boolean).join(" · ")}</option>)}
      </GlassField>
    </label>}
    <label className="grid gap-1 text-sm">API 密钥
      <input name="upstreamSecret" type="password" autoComplete="new-password" spellCheck={false} className={FIELD}
        placeholder={existingKey ? "留空沿用已选密钥" : "粘贴 API 密钥"} value={secret} maxLength={4096}
        required={!existingKey} onChange={(e) => setSecret(e.currentTarget.value)} />
    </label>
    {currentMatch && <p role="status" className="text-xs text-[var(--sub)]">{currentMatch.enabled ? "该密钥 已存在，直接使用" : "该密钥 已存在但已停用"}</p>}
  </div>;
}

export function UpstreamDrawer({ label, providers, keys, initial, save, test, close, unbind }: {
  label: string; providers: StationOption[]; keys: SiteKey[]; initial?: { providerKey: string; keyId: string };

  save: (upstream: ReturnType<typeof readUpstream>) => Promise<ConfigReply>;
  test: () => Promise<Probe>;
  close: () => void; unbind?: () => Promise<boolean>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [current, setCurrent] = useState(initial);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<Probe>();
  const [message, setMessage] = useState("");
  const [reused, setReused] = useState(false);
  const [revision, setRevision] = useState(0);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);



  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const draft = readUpstream(new FormData(event.currentTarget));
    setPending(true);
    setResult(undefined);
    setReused(false);
    setMessage("");
    try {
      const response = await save(draft);
      if (!response.ok || !response.upstream) {
        setMessage(response.error ?? "无法保存配置");
        return;
      }
      setCurrent(response.upstream);
      setRevision((previous) => previous + 1);
      setReused(Boolean(draft.secret && response.upstream.reused));
      setDirty(false);
    } finally { setPending(false); }
  }

  return <dialog ref={dialog} aria-labelledby={title} onCancel={(e) => { e.preventDefault(); if (!pending) close(); }}
    className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-[min(100vw,30rem)] max-w-none overflow-y-auto border-l border-[var(--line)] bg-[var(--card)] p-5 text-[var(--ink)] shadow-2xl backdrop:bg-black/45">
    <div className="mb-5 flex items-start justify-between gap-3">
      <div><h2 id={title} className="text-lg font-semibold">配置上游</h2><p className="text-sm text-[var(--sub)]">{label}</p></div>
      <button data-glass-action="frost" type="button" disabled={pending} onClick={close} className="rounded px-2 py-1 text-sm">关闭</button>
    </div>
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      <fieldset disabled={pending} onChange={() => {setDirty(true); setResult(undefined);}}><UpstreamFields key={revision}
        providers={providers} keys={keys} initial={current} /></fieldset>
      {reused && <p className="text-sm text-[var(--sub)]">该密钥 已存在，直接使用</p>}
      {message && <p role="alert" className="break-words text-sm text-[var(--destructive)]">{message}</p>}
      {result && <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm text-[var(--positive)]" : "whitespace-pre-wrap break-words text-sm text-[var(--destructive)]"}>
        {result.ok ? "已连通 · " + result.ms + " 毫秒" + (result.submitted ? " · 已提交视频，未等待成片" : "") : adminErrorMessage(result.error, "线路测试失败，请核对供应商配置后重试")}
      </p>}
      <p className="text-xs text-[var(--sub)]">测试会消耗一次站点上游额度，客户积分不受影响。</p>
      <button data-glass-action="solid" type="submit" className={BTN} disabled={pending}>{pending ? "处理中…" : "保存配置"}</button>
      <button type="button" className={BTN+" ml-2"} disabled={!current || dirty || pending}
        onClick={async()=>{setPending(true);try{setResult(await test());}finally{setPending(false);}}}>测试已保存线路</button>
      {dirty && <p className="text-xs">请先保存配置，保存不会发起测试。</p>}
      {unbind && current && <button data-glass-action="frost" type="button" className="ml-3 text-sm text-[var(--destructive)]" disabled={pending}
        onClick={() => void unbind().then((ok) => { if (ok) close(); })}>解除绑定</button>}
    </form>
  </dialog>;
}

