"use client";
import { GlassField } from "@/src/components/liquid-glass/glass-select";
import {StudioTemplatePicker} from "./studio-template-picker";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { readUpstream, UpstreamFields, type ConfigReply, type SiteKey, type StationOption } from "./model-upstream";
import { parameterLabels, parameterOptions, type ParameterKey, type ParameterLimits } from "@/lib/model-param-limits";

export type OperatedModel = {
  access?:import("@/lib/local/image-policy").ImageAccess|null; privateTrial?:boolean; compatible?:boolean; trialAvailable?:boolean; routeRoles?:string[]; boundary?:import("@/lib/channel-capabilities").Capability;
  model_key: string; label: string; enabled: boolean; type: "image" | "video" | null;
  effective_credits: number | null; provider_key: string | null; description: string;
  unit: string | null; upstream_model: string | null; beat_template: string | null;
  maxReferences?: number; referenceCeiling?:number; route_id?:string;
  route_available: boolean; param_limits: ParameterLimits | null;
  params: { aspect_ratio?: string; resolution?: string; count?: number; seconds?: number } | null;
  cost_cents: number | null; cost_note: string | null;
  economics: { price: string; margin: string; percent: string | null; tone: string } | null;
  usage: { jobs: string; credits: string; estimated: string; cents: string | null; profit: string | null };
  archived: boolean; sort_order: number; builtin: boolean; beatTemplateAvailable: boolean;
};

export function ModelEditor({ model, models, providers, keys, save, close }: {
  model?: OperatedModel; models: OperatedModel[];
  providers: StationOption[]; keys: SiteKey[];
  save: (body: Record<string, unknown>) => Promise<ConfigReply>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function dismiss() {
    dialog.current?.close();
    close();
  }

  const [type, setType] = useState(model?.type ?? "image");
  const [error, setError] = useState<{ field?: string; error?: string }>();
  const [pending, setPending] = useState(false);
  const input = "w-full rounded-md border border-[var(--line-strong)] bg-[var(--inset)] px-2 py-1.5 text-sm";
  const options = parameterOptions(type);
  const previewUnavailable = !model?.enabled || model.archived ? "请先启用模型" :
    !model.route_available ? "请先绑定可用路由" : null;
  const [bindNow, setBindNow] = useState(true);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const str = (name: string) => String(form.get(name) ?? "").trim();
    const paramLimits = Object.fromEntries(Object.entries(options).flatMap(([key, choices]) => {
      const submitted = form.getAll(key);
      const selected = choices.filter((choice) => submitted.includes(String(choice)));
      return selected.length > 0 && (model?.boundary || selected.length < choices.length) ? [[key, selected]] : [];
    }));
    setPending(true);
    try {
      const result = await save({
        action: "saveModel", create: !model, modelKey: model?.model_key ?? str("modelKey"),
        label: str("label"), description: str("description"), type, unit: str("unit"),
        upstreamModel: str("upstreamModel"), beatTemplate: str("beatTemplate"), params: model?.params ?? {},
        paramLimits: Object.keys(paramLimits).length ? paramLimits : null,
        sortOrder: Number(str("sortOrder")), creditsPerUnit: Number(str("creditsPerUnit")),
        ...(form.has("maxReferences") && {maxReferences:Number(str("maxReferences")), roles:form.getAll("roles"), routeId:model?.route_id}),
        enabled: bindNow && form.has("enabled"),
        ...(!model && bindNow && { upstream: readUpstream(form) }),
        costCents: str("costCents") ? Number(str("costCents")) : null, costNote: str("costNote"),
      });
      if (result.ok) dismiss();
      else setError(result);
    } finally { setPending(false); }
  }
  const fieldError = (key: string) => error?.field === key ? <span className="text-[var(--destructive)]">{error.error}</span> : null;
  return <dialog ref={dialog} aria-labelledby={titleId} onCancel={(event) => {
    event.preventDefault();
    if (!pending) dismiss();
  }} className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-3xl overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--card)] p-0 text-[var(--ink)] shadow-2xl backdrop:bg-black/45">
  <form onSubmit={(event) => void submit(event)} className="flex max-h-[calc(100dvh-2rem)] flex-col">
    <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
      <h2 id={titleId} className="min-w-0 break-words text-base font-semibold">{model ? "编辑 " + model.label : "新增模型"}</h2>
      <button data-glass-action="frost" type="button" onClick={dismiss} disabled={pending} className="shrink-0 text-sm text-[var(--sub)] hover:underline">关闭</button>
    </div>
    <div className="min-h-0 overflow-y-auto px-5 py-4">
    <div className="grid gap-3 text-sm sm:grid-cols-3">
      <label>模型编号<input className={input} name="modelKey" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={100} defaultValue={model?.model_key} readOnly={!!model} />{fieldError("modelKey")}</label>
      <label>显示名<input className={input} name="label" required defaultValue={model?.label} />{fieldError("label")}</label>
      <label>类型<GlassField className={input} value={type} disabled={!!model} onChange={(event) => setType(event.currentTarget.value === "video" ? "video" : "image")}><option value="image">图片</option><option value="video">视频</option></GlassField>{fieldError("type")}</label>
      <label>计价单位<GlassField key={type} className={input} name="unit"><option>{type === "video" ? "秒" : "张"}</option></GlassField>{fieldError("unit")}</label>
      {!model && <label>单价<input className={input} name="creditsPerUnit" type="number" min={0} max={2147483647} step={1} required />{fieldError("creditsPerUnit")}</label>}
      {!model && <fieldset className="rounded-lg border border-[var(--line)] p-3 sm:col-span-3" disabled={pending}>
        <legend className="px-1 font-medium">上游</legend>
        <label className="mb-2 flex items-center gap-2"><input type="checkbox" checked={bindNow} onChange={(event) => setBindNow(event.target.checked)} />立即绑定供应商</label>
        {bindNow && <UpstreamFields providers={providers} keys={keys} />}
        {fieldError("upstream")}
      </fieldset>}
      <label>上游模型名<input className={input} name="upstreamModel" readOnly={!!model?.access} defaultValue={model?.upstream_model ?? ""} placeholder="默认同模型编号" /><span className="text-xs text-[var(--sub)]">{model?.access?"已绑定连接，更换 ID 请另行接入":"仅影响此后提交的任务"}</span></label>
      <div><StudioTemplatePicker key={type} type={type} models={models} initial={model?.beat_template ?? ""} input={input}/>{fieldError("beatTemplate")}</div>
      {(type==="image"||model?.boundary) && (model ? model.route_id && model.maxReferences != null : bindNow) &&
        <label>当前线路参考图上限<input name="maxReferences" className={input} type="number" required min={0}
          max={model?.referenceCeiling ?? 16} step={1} defaultValue={model?.maxReferences ?? 0}/>
          <span className="text-xs text-[var(--sub)]">0 不支持，1 允许替换，2 以上可追加。更换上游请重新核对。</span>{fieldError("maxReferences")}</label>}
      <label>排序<input className={input} name="sortOrder" type="number" min={0} max={2147483647} step={1} defaultValue={model?.sort_order ?? 100} required />{fieldError("sortOrder")}</label>
      <label>上游成本（分）<input className={input} name="costCents" type="number" min={0} max={2147483647} step={1} defaultValue={model?.cost_cents ?? ""} />{fieldError("costCents")}</label>
      <label>成本备注<input className={input} name="costNote" defaultValue={model?.cost_note ?? ""} /></label>
      <label>描述<input className={input} name="description" defaultValue={model?.description} /></label>
      {!model && bindNow && <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked />初始启用</label>}
    </div>
    <fieldset key={type} className="mt-4 space-y-3 text-sm">
      <legend className="font-medium">客户可选参数</legend>
      <p className="text-xs text-[var(--sub)]">{model?.boundary ? "每组至少选择一项。灰色项超出当前接口或已确认能力，未核实的能力仅可保存待验证。" : "不选则客户可选全部。全选也表示不限制。"}</p>
      {model?.boundary && type==="video" && <div className="flex gap-4">{[["start","首帧"],["end","尾帧"],["reference","普通参考图"]].map(([v,t])=><label key={v}><input type="checkbox" name="roles" value={v} disabled={!model.boundary!.roles.includes(v)} defaultChecked={model.routeRoles?.includes(v)&&model.boundary!.roles.includes(v)}/> {t}</label>)}</div>}
      {Object.entries(options).map(([name, choices]) => (
        <fieldset key={name} className="space-y-1">
          <legend>{name === "resolution" ? type === "image" ? "尺寸" : "分辨率档位" : parameterLabels[name as ParameterKey]}</legend>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {choices.map((choice) => <label key={choice} className="inline-flex items-center gap-1">
              <input type="checkbox" name={name} value={String(choice)} disabled={!!model?.boundary&&!model.boundary.limits[name as ParameterKey]?.includes(choice)} defaultChecked={model?.param_limits?.[name as ParameterKey]?.includes(choice)&&(!model.boundary||model.boundary.limits[name as ParameterKey]?.includes(choice))} />
              {choice}{name === "seconds" ? " 秒" : ""}
            </label>)}
          </div>
          {fieldError(name)}
        </fieldset>
      ))}
    </fieldset>
    {model && <p className="mt-3 text-sm text-[var(--sub)]">
      近 7 天 · {model.usage.jobs} 次 · {model.usage.credits} 积分
      {model.usage.cents !== null && <> · 成本 {model.usage.cents} 分 · 毛利 {model.usage.profit ?? "—"}{model.usage.profit !== null && " 分"}</>}
      {model.usage.estimated !== "0" && <span title="旧任务按回填时的成本及换算率估算；未设置成本的任务保留未知值"> · 含 {model.usage.estimated} 笔估算</span>}
    </p>}
    </div>
    <div className="shrink-0 border-t border-[var(--line)] bg-[var(--card)] px-5 py-3">
    {error?.error && <p role="alert" className="mb-2 text-sm text-[var(--destructive)]">{error.error}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <button data-glass-action="solid" type="submit" disabled={pending} className="rounded-md bg-[var(--brand)] px-3 py-1.5 text-white disabled:opacity-50">{pending ? "保存中…" : "保存模型"}</button>
      <button data-glass-action="frost" type="button" disabled={pending} onClick={dismiss}>取消</button>
      {model && (previewUnavailable
        ? <span><button data-glass-action="frost" type="button" disabled className="opacity-50">在创作台查看</button> <small>{previewUnavailable}</small></span>
        : <a className="text-[var(--brand)]" target="_blank" rel="noopener noreferrer"
            href={"http://localhost:3030/zh/studio?model=" + encodeURIComponent(model.model_key)}>在创作台查看</a>)}
    </div>
    </div>
  </form>
  </dialog>;
}
