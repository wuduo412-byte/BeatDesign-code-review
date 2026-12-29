"use client";
import {ImageConnections,Permission} from "./image-connections";
import { Trash2 } from "lucide-react";
import { GlassField } from "@/src/components/liquid-glass/glass-select";

import { useCallback, useEffect, useState } from "react";
import { Fragment } from "react";
import { ModelEditor, type OperatedModel as Model } from "./model-editor";
import { BTN, FIELD, UpstreamDrawer, type ConfigReply, type Probe, type SavedUpstream, type SiteKey, type StationOption } from "./model-upstream";
import { ModelBulkImport } from "./model-bulk-import";
import { adminErrorMessage } from "@/lib/admin-labels";
import { useConfirm } from "@/components/ui/confirm-dialog";

type Provider = StationOption & { key_count: number };
type Route = { id: string; model_key: string; provider_key: string; key_id: string; enabled: boolean };
type Config = { providers: Provider[]; keys: SiteKey[]; models: Model[]; routes: Route[]; creditValueCents: number };
type Drawer = { modelKey: string; label: string; initial?: Pick<SavedUpstream, "providerKey" | "keyId"> };
const ACTION = "whitespace-nowrap text-[var(--brand)] disabled:opacity-50";
const ROW = "border-t border-[var(--line)] [&>td]:px-2 [&>td]:py-2";
const HEAD = "text-left text-[var(--sub)] [&>th]:whitespace-nowrap [&>th]:p-2";
const EMPTY = { key: "", name: "", baseUrl: "", priority: "100" };

export default function ProvidersAdminPage({channels=false}:{channels?:boolean}) {
  const { confirm, dialog } = useConfirm();
  const [data, setData] = useState<Config>({ providers: [], keys: [], models: [], routes: [], creditValueCents: 1 });
  const [loaded,setLoaded]=useState(false);
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(false);
  const [keyForm, setKeyForm] = useState({ providerKey: "", label: "", secret: "" });
  const [drawer, setDrawer] = useState<Drawer>();
  const [showImport, setShowImport] = useState(false);
  const [costMissing, setCostMissing] = useState(false);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("all");
  const [archiveTab, setArchiveTab] = useState(false);
  const [archiveLink, setArchiveLink] = useState(false);
  const [state, setState] = useState("all");
  const [station, setStation] = useState("");
  const [editor, setEditor] = useState<Model | "new" | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/local-admin/config", { cache: "no-store" });
    if (!response.ok) throw new Error("无法读取后台配置");
    setData(await response.json());setLoaded(true);
  }, []);

  useEffect(() => {
    setCostMissing(new URLSearchParams(window.location.search).get("cost") === "missing");
    void load().then(()=>{if(window.location.hash==="#advanced")requestAnimationFrame(()=>{const el=document.querySelector<HTMLDetailsElement>("#advanced");if(el){el.open=true;el.scrollIntoView()}})}).catch((error: Error) => setMsg(adminErrorMessage(error.message, "无法读取后台配置，请稍后重试")));
  }, [load]);

  async function configure(body: Record<string, unknown>): Promise<ConfigReply & { refreshFailed?: boolean }> {
    try {
      const response = await fetch("/api/local-admin/config", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (response.ok && body.action !== "previewDeletion") await load().catch(() => {
        result.refreshFailed = true;
        setMsg("配置已保存，暂时无法刷新列表");
      });
      return { ...result, ok: response.ok };
    } catch { return { ok: false, error: "请求失败，请检查网络后重试" }; }
  }

  const [notice, setNotice] = useState<{ top: number; right: number; text: string; failed: boolean }>();
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), notice.failed ? 16000 : 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function removeItem(button: HTMLButtonElement, label: string,
    item: { action: "deleteProvider"; key: string } | { action: "deleteKey"; id: string } | { action: "deleteModel"; modelKey: string }) {
    const rect = button.getBoundingClientRect();
    const tell = (text: string, failed = false) => setNotice({
      text, failed, top: Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - 160)),
      right: Math.max(8, Math.min(window.innerWidth - rect.right, window.innerWidth - 370)),
    });
    setSaving(true);
    setMsg("");
    setNotice(undefined);
    try {
      const check = await configure({ ...item, target: item.action, action: "previewDeletion" });
      if (!check.ok) return tell(check.error ?? "暂时无法检查引用，请重试", true);
      if (!await confirm({
        title: "永久删除" + label + "？",
        message: "仅删除上述 1 条配置，无法撤销。已核对引用，不会连带删除其他配置、作品、任务或积分记录。",
        confirmLabel: "确认永久删除", cancelLabel: "取消",
      })) return;
      const result = await configure(item);
      if (!result.ok) return tell(result.error ?? "删除失败，请刷新核对", true);
      if (item.action === "deleteProvider") {
        if (form.key === item.key) { setEditing(false); setForm(EMPTY); }
        if (station === item.key) setStation("");
        if (keyForm.providerKey === item.key) setKeyForm({ ...keyForm, providerKey: "" });
      }
      tell("已删除" + label + (result.refreshFailed ? "。列表更新失败，请刷新核对。" : ""), !!result.refreshFailed);
    } finally { setSaving(false); }
  }

  function showArchive(archived: boolean) {
    setArchiveTab(archived);
    setArchiveLink(false);
    setState("all");
    setCostMissing(false);
    setType("all");
    setStation("");
    setSearch("");
  }

  async function post(body: Record<string, unknown>, success?: string) {
    setSaving(true);
    setMsg("");
    setArchiveLink(false);
    try {
      const result = await configure(body);
      if (!result.ok) setMsg(result.error ?? "保存失败");
      else if (success) setMsg((current) => current || success);
      if (result.ok && body.action === "archiveModel") {
        if (body.archived === false) showArchive(false);
        else setArchiveLink(true);
      }
      return result.ok;
    } finally { setSaving(false); }
  }

  async function test(modelKey: string): Promise<Probe> {
    try {
      const response = await fetch("/api/local-admin/model-test", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ modelKey }),
      });
      return await response.json();
    } catch { return { ok: false, error: "无法完成测试，请重试" }; }
  }

  const needle = search.trim().toLowerCase();
  const filtered = data.models.filter((model) => {
    if (type !== "all" && model.type !== type) return false;
    if (costMissing && model.cost_cents !== null) return false;
    if (model.archived !== archiveTab) return false;
    if (needle && ![model.model_key, model.label, model.upstream_model??"", model.access?.vendor??""].some((value) => value.toLowerCase().includes(needle))) return false;
    if (station && model.provider_key !== station) return false;
    return state === "enabled" ? model.enabled : state === "disabled" ? !model.enabled
      : state === "unbound" ? !data.routes.some((route) => route.enabled && route.model_key === model.model_key) : true;
  }).sort((a, b) => a.sort_order - b.sort_order || a.label.localeCompare(b.label));
  const groups = [
    { label: "图片模型", models: filtered.filter((m) => m.type === "image") },
    { label: "视频模型", models: filtered.filter((m) => m.type === "video") },
    { label: "其他 / 未分类", models: filtered.filter((m) => !m.type) },
  ];

  const keyCaption = (key: SiteKey) => [key.label, key.key_short].filter(Boolean).join(" · ");

  if(!loaded)return <div className="p-8" role="status">{msg||"正在读取渠道和模型…"}{msg&&<button className={FIELD} onClick={()=>void load().catch(()=>setMsg("读取失败，请稍后重试"))}>重试</button>}</div>;
  if(channels)return <div className="mx-auto max-w-5xl px-4 py-8"><h1 className="text-2xl font-bold">渠道管理</h1><p className="mt-2 text-sm text-[var(--sub)]">每条渠道使用一把独立密钥，可绑定多个模型。停用后不再接收新任务。</p><ImageConnections configure={configure} data={data} reload={load} management/></div>;
  return (
    <div className="mx-auto max-w-6xl px-5 py-8">
      <h1 className="font-display text-[24px] font-bold">已接入模型</h1>
      <p className="mt-1 text-sm text-[var(--sub)]">从渠道添加图片或视频模型，编辑能力和单价。先验证每个模型的权限，再手动启用。创作台与画布会自动同步。</p>
      <ImageConnections configure={configure} data={data} reload={load}/>
      <p className="mt-2 text-sm" role="status">{msg} {archiveLink && <button data-glass-action="frost" type="button" className={ACTION + " underline"} onClick={() => showArchive(true)}>前往已归档</button>}</p>

      <section className="mt-6">
        <h2 className="text-base font-semibold">模型管理</h2>
        <nav aria-label="模型列表" className="mt-3 flex gap-2">
          <button data-glass-action="segment" type="button" aria-pressed={!archiveTab} className={!archiveTab ? BTN : FIELD} onClick={() => showArchive(false)}>模型列表</button>
          <button data-glass-action="segment" type="button" aria-pressed={archiveTab} className={archiveTab ? BTN : FIELD} onClick={() => showArchive(true)}>已归档</button>
        </nav>
        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          void post({ action: "setCreditValue", creditValueCents: Number(fields.get("rate")) });
        }}>
          <label className="text-sm">每积分价值（分） <input key={data.creditValueCents} name="rate" className={FIELD + " w-24"} type="number" min={1} max={2147483647} step={1} required defaultValue={data.creditValueCents} /></label>
          <button data-glass-action="solid" className={BTN} disabled={saving}>保存换算率</button>
          <p className="text-xs text-[var(--sub)]">修改后影响当前理论毛利和新任务；历史任务保留原换算率。</p>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          <input aria-label="搜索模型" placeholder="搜索显示名或模型编号" className={FIELD} value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
          <GlassField aria-label="类型筛选" className={FIELD} value={type} onChange={(event) => setType(event.currentTarget.value)}>
            <option value="all">全部类型</option><option value="image">图片</option><option value="video">视频</option>
          </GlassField>
          {!archiveTab && <GlassField aria-label="状态筛选" className={FIELD} value={state} onChange={(event) => setState(event.currentTarget.value)}>
            <option value="all">全部状态</option><option value="enabled">已启用</option><option value="disabled">已停用</option><option value="unbound">未配置</option>
          </GlassField>}
          <GlassField aria-label="站点筛选" className={FIELD} value={station} onChange={(event) => setStation(event.currentTarget.value)}>
            <option value="">全部渠道</option>{data.providers.map((provider) => <option key={provider.id} value={provider.key}>{provider.name}</option>)}
          </GlassField>
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={costMissing} onChange={(event) => setCostMissing(event.currentTarget.checked)} />仅显示未设成本</label>

        </div>
        {editor && <ModelEditor key={editor === "new" ? "new" : editor.model_key} model={editor === "new" ? undefined : editor}
          models={data.models} providers={data.providers} keys={data.keys} close={() => setEditor(null)}
          save={async (body) => {
            const result = await configure(body);
            if (result.ok && body.create) setMsg("已保存，点击供应商名称可手动测试。");
            return result;
          }} />}
        {!filtered.length && <p className="my-6 text-sm text-[var(--sub)]">没有匹配的模型</p>}
        <div className="mt-3 overflow-x-auto" hidden={!filtered.length}>
          <table className="w-full min-w-[820px] text-[13px]">
            <thead className={HEAD}><tr><th>模型名称</th><th>类型</th><th>状态</th><th>客户扣分</th><th title="按当前售价、成本和换算率计算的单笔理论毛利">当前理论毛利</th><th>渠道</th><th>操作</th></tr></thead>
            <tbody>
              {groups.filter((group) => group.models.length).map((group) => <Fragment key={group.label}>
                <tr className="bg-[var(--inset)]"><th colSpan={7} className="p-2 text-left">{group.label}（{group.models.length}）</th></tr>
                {group.models.map((model) => {
                const id = model.model_key;
                const routes = data.routes.filter((row) => row.model_key === id && row.enabled);
                const route = routes.find((row) => data.providers.some((p) => p.key === row.provider_key && p.enabled) &&
                  data.keys.some((k) => k.id === row.key_id && k.enabled)) ?? routes[0];
                const provider = data.providers.find((row) => row.key === route?.provider_key);
                const key = data.keys.find((row) => row.id === route?.key_id);
                return (
                  <tr key={id} className={ROW}>
                    <td><div className="font-semibold">{model.label}</div><div className="text-xs text-[var(--sub)]">{model.access?model.access.vendor+" · "+model.upstream_model:id}</div>
                      {!model.builtin && !model.beat_template && <button data-glass-action="frost" type="button" className={ACTION + " text-xs"} onClick={() => setEditor(model)}>默认界面 · 设置模板</button>}</td>
                    <td>{model.type === "image" ? "图片" : model.type === "video" ? "视频" : "未分类"}</td>
                    <td>
                      {model.archived ? "已归档" : <button type="button" role="switch" aria-checked={model.enabled} aria-label={model.label + " 状态"}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[var(--brand)] disabled:opacity-50"
                        disabled={saving||!!model.access&&!model.enabled&&!model.route_available}
                        onClick={() => void post({ action: "setModel", modelKey: id, enabled: !model.enabled })}>
                        <span aria-hidden="true" className={"relative h-4 w-7 rounded-full border border-[var(--line-strong)] " +
                          (model.enabled ? "bg-[var(--brand)]" : "bg-[var(--inset)]")}>
                          <span className={"absolute top-0.5 size-2.5 rounded-full " +
                            (model.enabled ? "right-0.5 bg-[var(--brand-ink)]" : "left-0.5 bg-[var(--sub)]")} />
                        </span>
                        {model.enabled ? "已启用" : "已停用"}
                      </button>}<Permission model={model} reload={load}/>
                    </td>
                    <td className="whitespace-nowrap">
                      <input key={model.effective_credits} type="number" min={0} max={2147483647} step={1}
                        aria-label={model.label + " 客户扣分"} defaultValue={model.effective_credits ?? ""}
                        disabled={saving} className={FIELD + " mr-1 w-20"}
                        onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
                        onBlur={(event) => {
                          const input = event.currentTarget;
                          const value = input.valueAsNumber;
                          if (!Number.isInteger(value) || value < 0 || !input.validity.valid) {
                            input.value = String(model.effective_credits ?? "");
                          } else if (value !== model.effective_credits) {
                            void post({ action: "setModel", modelKey: id, creditsPerUnit: value }).then((ok) => {
                              if (!ok) input.value = String(model.effective_credits);
                            });
                          }
                        }}
                      />
                      / {model.type === "video" ? "秒" : "张"}
                    </td>
                    <td className="whitespace-nowrap">
                      {model.cost_cents === null ? <span className="text-[var(--sub)]">未设置</span>
                        : model.economics && <span className={model.economics.tone === "negative" ? "text-[var(--destructive)]" : model.economics.tone === "low" ? "text-amber-700" : ""}>
                          {model.economics.percent === null ? "—" : model.economics.percent + "%"} · {model.economics.margin.startsWith("-") ? "" : "+"}{model.economics.margin} 分
                        </span>}
                    </td>
                    <td>
                      {model.access ? <span>{provider?.name ?? "连接不可用"}</span> : <button data-glass-action="frost" type="button" disabled={model.archived}
                        className={provider && key ? ACTION : "whitespace-nowrap font-medium text-[var(--destructive)]"}
                        onClick={() => setDrawer({ modelKey: id, label: model.label,
                          initial: route && { providerKey: route.provider_key, keyId: route.key_id } })}>
                        {provider && key ? provider.name + " · " + key.key_short : "未配置"}
                      </button>}
                      {provider && key && (!provider.enabled || !key.enabled || !provider.base_url) &&
                        <div className="text-xs text-[var(--destructive)]">当前绑定不可用</div>}
                    </td>
                    <td>
                      <button data-glass-action="frost" type="button" className={ACTION + " mr-2"} onClick={() => setEditor(model)}>编辑</button>
                      <button data-glass-action="frost" type="button" className={ACTION} disabled={saving} onClick={async () => {
                          if (!model.archived && !await confirm({ title: "归档 " + model.label + "？", message: "模型会从创作端下架，历史任务和流水将保留。可在「已归档」中恢复。", confirmLabel: "归档模型", cancelLabel: "取消" })) return;
                          void post({ action: "archiveModel", modelKey: id, archived: !model.archived },
                            model.archived ? "已恢复，当前为停用状态。" : "已归档，可在已归档中查看。");
                      }}>{model.archived ? "取消归档" : "归档"}</button>
                      {model.archived && <button data-glass-action="icon" title="永久删除模型" aria-label="永久删除模型" type="button" className="ml-2 inline-flex size-8 items-center justify-center align-middle" disabled={saving}
                        onClick={e => void removeItem(e.currentTarget, "模型「" + model.label + "」", { action: "deleteModel", modelKey: id })}><Trash2 size={15}/></button>}
                    </td>
                  </tr>
                );
              })}</Fragment>)}
            </tbody>
          </table>
        </div>
      </section>

      <details id="advanced" className="mt-9 rounded-lg border border-[var(--line)] p-4">
        <summary data-glass-action="frost" className="cursor-pointer text-base font-semibold">高级设置 · 站点、密钥与绑定</summary>
        <div className="mt-4 flex gap-2">          <button data-glass-action="solid" type="button" className={BTN} onClick={() => setEditor("new")}>新增模型</button>
          <button data-glass-action="frost" type="button" className={FIELD} onClick={() => setShowImport(true)}>批量导入</button></div>
      <section className="mt-5">
        <h2 className="text-base font-semibold">站点</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <input className={FIELD} aria-label="站点编号" placeholder="站点编号" disabled={editing} value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} />
          <input className={FIELD} aria-label="名称" placeholder="名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input className={FIELD} aria-label="API 地址" placeholder="API 地址" value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} />
          <label className="flex items-center gap-2 text-sm">优先级
            <input className={FIELD + " w-24"} type="number" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
          </label>
          <button data-glass-action="solid" className={BTN} disabled={saving} onClick={() => void post({ action: editing ? "updateProvider" : "createProvider", ...form, priority: Number(form.priority) }).then((ok) => {
            if (ok) { setEditing(false); setForm(EMPTY); }
          })}>{editing ? "保存修改" : "新增"}</button>
          {editing && <button data-glass-action="frost" className={ACTION} onClick={() => { setEditing(false); setForm(EMPTY); }}>取消</button>}
        </div>
        <div className="mt-3 overflow-x-auto"><table className="w-full text-[13px]">
          <thead className={HEAD}><tr><th>编号</th><th>名称</th><th>地址</th><th>优先级</th><th>密钥数量</th><th>服务模型数</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>{data.providers.map((p) => <tr key={p.id} className={ROW}>
            <td>{p.key}</td><td>{p.name}</td><td className="font-mono">{p.base_url}</td><td>{p.priority}</td><td>{p.key_count}</td><td>{new Set(data.routes.filter((route) => route.enabled && route.provider_key === p.key).map((route) => route.model_key)).size}</td><td>{p.enabled ? "已启用" : "已停用"}</td>
            <td className="whitespace-nowrap">
              <button data-glass-action="frost" className={ACTION + " mr-2"} disabled={saving} onClick={() => { setEditing(true); setForm({ key: p.key, name: p.name, baseUrl: p.base_url ?? "", priority: String(p.priority) }); }}>编辑</button>
              <button data-glass-action="frost" className={ACTION + " mr-2"} disabled={saving} onClick={() => void post({ action: "updateProvider", key: p.key, enabled: !p.enabled })}>{p.enabled ? "停用" : "启用"}</button>
              <button data-glass-action="icon" title="删除站点" aria-label="删除站点" className="inline-flex size-8 items-center justify-center align-middle" disabled={saving} onClick={e => void removeItem(e.currentTarget, "站点「" + p.name + "」", { action: "deleteProvider", key: p.key })}><Trash2 size={15}/></button>
            </td>
          </tr>)}</tbody>
        </table></div>
      </section>

      <section className="mt-9">
        <h2 className="text-base font-semibold">密钥</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <GlassField className={FIELD} aria-label="密钥所属站点" value={keyForm.providerKey} onChange={(event) => setKeyForm({ ...keyForm, providerKey: event.target.value })}>
            <option value="">选择站点</option>
            {data.providers.map((provider) => <option key={provider.id} value={provider.key}>{provider.name}</option>)}
          </GlassField>
          <input className={FIELD} aria-label="密钥标签" placeholder="标签" value={keyForm.label} onChange={(e) => setKeyForm({ ...keyForm, label: e.target.value })} />
          <input className={FIELD} aria-label="API 密钥" placeholder="API 密钥" type="password" autoComplete="off" value={keyForm.secret} onChange={(e) => setKeyForm({ ...keyForm, secret: e.target.value })} />
          <button data-glass-action="frost" className={BTN} disabled={saving || !keyForm.providerKey || !keyForm.secret.trim()}
            onClick={() => void post({ action: "addKey", ...keyForm }).then((ok) => { if (ok) setKeyForm({ ...keyForm, label: "", secret: "" }); })}>添加</button>
        </div>
        <div className="mt-3 overflow-x-auto"><table className="w-full text-[13px]">
          <thead className={HEAD}><tr><th>站点</th><th>密钥</th><th>状态</th><th>被哪些模型使用</th><th>操作</th></tr></thead>
          <tbody>{data.keys.map((key) => <tr key={key.id} className={ROW}>
            <td>{data.providers.find((p) => p.id === key.provider_id)?.name ?? "未知站点"}</td>
            <td className="whitespace-nowrap">{keyCaption(key)}</td><td>{key.enabled ? "已启用" : "已停用"}</td>
            <td>{key.model_keys.map((id) => data.models.find((m) => m.model_key === id)?.label ?? id).join("、") || "—"}</td>
            <td className="whitespace-nowrap">
              <button data-glass-action="frost" className={ACTION + " mr-2"} disabled={saving} onClick={() => void post({ action: "toggleKey", id: key.id, enabled: !key.enabled })}>{key.enabled ? "停用" : "启用"}</button>
              <button data-glass-action="icon" title="删除密钥" aria-label="删除密钥" className="inline-flex size-8 items-center justify-center align-middle" disabled={saving} onClick={e => void removeItem(e.currentTarget, "密钥「" + keyCaption(key) + "」", { action: "deleteKey", id: key.id })}><Trash2 size={15}/></button>
            </td>
          </tr>)}</tbody>
        </table></div>
      </section>
      </details>
      {drawer && <UpstreamDrawer key={drawer.modelKey} label={drawer.label} providers={data.providers} keys={data.keys}
        initial={drawer.initial} close={() => setDrawer(undefined)}
        save={(upstream) => configure({ action: "configureUpstream", modelKey: drawer.modelKey, upstream })}
        test={() => test(drawer.modelKey)}
        unbind={async () => window.confirm("解除绑定后，该模型将暂停接受新任务。确认解除？") &&
          post({ action: "unbindModelKey", modelKey: drawer.modelKey })} />}
      {showImport && <ModelBulkImport close={() => setShowImport(false)} refresh={load} />}
      {notice && <div role={notice.failed ? "alert" : "status"} data-delete-notice
        style={{top: notice.top, right: notice.right}}
        className="fixed z-[120] flex max-h-36 w-[min(360px,calc(100vw-16px))] items-start gap-2 overflow-auto rounded-xl border border-[var(--line)] bg-white p-3 text-sm text-slate-900 shadow-lg">
        <span className={notice.failed ? "break-all text-red-700" : "break-all"}>{notice.text}</span>
        <button type="button" aria-label="关闭提示" className="ml-auto px-2" onClick={() => setNotice(undefined)}>×</button>
      </div>}
      {dialog}
    </div>
  );
}
