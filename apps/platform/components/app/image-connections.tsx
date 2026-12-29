"use client";
import {useState,useRef,useEffect} from "react";
import {protocols,vendors,type Protocol} from "@/lib/channel-capabilities";
import {GlassField} from "@/src/components/liquid-glass/glass-select";
import {ModelEditor,type OperatedModel as Model} from "./model-editor";
import {BTN,FIELD,type SiteKey,type StationOption} from "./model-upstream";

type Props={configure:React.ComponentProps<typeof ModelEditor>["save"];management?:boolean;data:{providers:StationOption[];keys:SiteKey[];models:Model[];templates?:{id:string;name:string;type:string}[]};reload:()=>Promise<void>};
const muted="text-xs leading-5 text-[var(--sub)]";
const input=FIELD+" w-full mt-1";
function status(m:Model) {
  if(!m.access) return m.route_available?"原有专线":"线路不可用";
  return (m.access.permission==="verified"?"权限已验证":m.access.permission==="denied"?m.access.detail:"已保存，待验证")+
    (m.access.real?(m.type==="video"?" · 真实视频已验证":" · 真实出图已验证"):"")+(m.privateTrial?" · 仅限测试账号":"");
}
async function send(body:Record<string,unknown>) {
  const r=await fetch("/api/local-admin/image-connections",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const result=await r.json();
  if(!r.ok) throw new Error(result.error||"无法保存，请刷新后重试");
  return result;
}
export function Permission({model:m,reload}:{model:Model;reload:Props["reload"]}) {
  const [busy,setBusy]=useState(false), [error,setError]=useState("");
  async function runRates(rates:unknown){
    setBusy(true);setError("");try{const result=await send({action:"rates",keyId:m.access!.keyId,modelKey:m.model_key,rates});await reload();setError(result.message)}catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  if(!m.access) return null;
  return <div className="mt-1 max-w-52 text-xs leading-5">
    <div>{status(m)}</div>
    {m.access.protocol&&m.boundary&&!m.archived&&<details>
      <summary className="cursor-pointer underline">规格价格与原件校验</summary>
      <form className="my-2 space-y-2" onSubmit={e=>{
        e.preventDefault();const data=new FormData(e.currentTarget);
        const rates:Record<string,unknown>={};
        for(const [key,value] of data){
          if(!key.startsWith("price:"))continue;
          const id=key.slice(6),cost=data.get("cost:"+id),width=data.get("w:"+id),height=data.get("h:"+id);
          if(!value&&!cost&&!width&&!height)continue;
          if(!value||!cost){setError("请同时填写售价和成本");return}
          rates[id]={credits:Number(value),cost:Number(cost),width:Number(width),height:Number(height)};
        }
        void runRates(rates);
      }}>
      <p>每{m.type==="video"?"秒":"张"}售价（积分）与成本（分）。留空沿用基础价，比例单价优先。原件尺寸按供应商资料填写。</p>
      {m.boundary.limits.resolution?.map(res=><fieldset key={res}>
        <legend>{res}</legend>
        {[String(res),...(m.boundary!.limits.aspect_ratio??[]).map(a=>res+"|"+a)].map(id=>{
          const rate=m.access?.rates?.[id],specific=id.includes("|");
          return <details key={id} open={!specific||!!rate}><summary>{specific?id.split("|")[1]:"通用价"}</summary>
          <div className="grid grid-cols-2 gap-1">{[["price","售价",rate?.credits],["cost","成本",rate?.cost],...(specific?[["w","宽",rate?.width],["h","高",rate?.height]]:[])].map(([k,l,v])=>
            <input key={k} type="number" min={0} step="1" className={input+" min-w-0"} name={k+":"+id} aria-label={id+String(l)} placeholder={String(l)} defaultValue={v}/>)}</div></details>
        })}
      </fieldset>)}
      <button className={BTN} disabled={busy}>保存规格</button></form>
    </details>}
    {m.access.protocol && <div className={muted}>{m.access.capability?"能力已核实":"能力待验证"}{m.compatible===false&&" · 请编辑参数"}</div>}
    {m.trialAvailable && !m.archived && m.access.permission!=="denied" && (!m.enabled||m.access.trial) && <button className="mr-2 underline" disabled={busy} onClick={async()=>{
      setBusy(true);setError("");try{await send({action:"trial",keyId:m.access!.keyId,modelKey:m.model_key,enabled:!m.access!.trial});await reload()}
      catch(e){setError((e as Error).message)}finally{setBusy(false)}
    }}>{m.access.trial?"结束测试模式":"开启测试模式"}</button>}
    {m.access.permission==="verified"&&!m.route_available&&<span>当前连接不可用</span>}
    {m.access.tested && m.access.real && !m.archived && m.access.permission!=="denied" && (!m.access.capability||m.access.trial) &&
      <button type="button" className="underline" disabled={busy} onClick={async()=>{
        if(!confirm("仅保留最后一次成功的无参考图规格，关闭参考图、首尾帧和测试模式，模型将保持停用。确认应用？"))return;
        setBusy(true);setError("");try{await send({action:"adopt",keyId:m.access!.keyId,modelKey:m.model_key});await reload()}
        catch(e){setError((e as Error).message)}finally{setBusy(false)}
      }}>采用真实成功规格</button>}
    {m.access.lastIssue && <p className="text-[var(--destructive)]">最近提交 · {m.access.lastIssue}</p>}
    {m.access.permission==="pending" && m.access.detail!=="已保存，待验证" && <div className={muted}>{m.access.detail}</div>}
    {!m.archived && <button type="button" className="ml-1 text-[var(--brand)] underline underline-offset-2" disabled={busy}
      onClick={async()=>{setBusy(true);setError("");
        try {await send({action:"verify",keyId:m.access!.keyId,modelKey:m.model_key});await reload();}
        catch(e){setError((e as Error).message)}finally{setBusy(false)}
      }}>{busy?"验证中…":"验证权限"}</button>}
    {error && <div role="alert">{error}</div>}
  </div>;
}
export function ImageConnections({data,reload,management,configure}:Props){
  const ref=useRef<HTMLDialogElement>(null);
  const [view,setView]=useState<"add"|"edit"|"rotate"|"models"|"authorize"|"finish"|null>(null);
  const [id,setId]=useState(""), [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
  const [refreshNeeded,setRefreshNeeded]=useState(false);
  const [editing,setEditing]=useState<Model>();
  const [owners,setOwners]=useState<Record<string,string>>({});
  const [filter,setFilter]=useState("");
  const [ids,setIds]=useState<string[]>([]),[picked,setPicked]=useState<string[]>([]),[manual,setManual]=useState("");
  const [type,setType]=useState("image"), [vendor,setVendor]=useState(vendors[0]),[template,setTemplate]=useState("");
  const connections=data.keys.map(k=>{
    const site=data.providers.find(p=>p.id===k.provider_id);
    return {...k,canConfigure:k.encrypted&&!k.channel&&data.models.filter(m=>k.model_keys.includes(m.model_key)).every(m=>m.access&&m.access.permission!=="verified"),site,available:k.enabled&&site?.enabled, title:(site?.name??"未知站点")+" · "+k.id.slice(0,6),
      linked:data.models.filter(m=>k.model_keys.includes(m.model_key))};
  });
  const selected=connections.find(c=>c.id===id);
  const templates=[...data.models.filter(m=>m.type===type&&m.beatTemplateAvailable).map(m=>({id:m.model_key,name:m.label})),
    ...data.templates?.filter(t=>t.type===type)??[]];
  useEffect(()=>{if(view)ref.current?.showModal();else ref.current?.close()},[view]);
  useEffect(()=>{
    if(view!=="models"||refreshNeeded||!selected?.approved||!selected.available)return;
    let active=true;
    setVendor(selected.channel?.vendor||vendors[0]);
    setType(selected.channel?.protocol==="xai-video"?"video":"image");
    setBusy(true);
    send({action:"list",keyId:id}).then(r=>{if(active){setOwners(r.vendors);setIds(r.models);setMessage(r.message)}})
      .catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setBusy(false)});
    return ()=>{active=false}
  },[view,id,selected?.id,selected?.approved,selected?.available,refreshNeeded]);
  function open(next:typeof view,key=""){
    setError("");setMessage("");setRefreshNeeded(false);setEditing(undefined);setView(next);setId(key);setOwners({});setFilter("");setPicked([]);setIds([]);setManual("");setTemplate("");
  }
  async function refreshSaved() {
    try {
      await reload();
      setRefreshNeeded(false);
    } catch {
      setRefreshNeeded(true);
      throw Error("操作已保存，暂时无法读取最新数据。请重试读取，无需重复提交。");
    }
  }
  async function run(fn:()=>Promise<void>) {
    if(busy)return;
    setBusy(true);setMessage("");setError("");
    try {await fn()}catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  const all=[...new Set([...picked,...manual.trim().split(/[\s,，]+/).filter(Boolean)])];
  return <>
    <div className="mt-4 flex flex-wrap items-center gap-3">
      {management?<><button className={BTN} onClick={()=>open("add")}>＋ 新增渠道</button><a href="/admin/providers" className={FIELD}>管理已接入模型</a></>:
      <><button className={BTN} onClick={()=>open("add",connections.find(c=>c.available&&c.channel)?.id)}>＋ 接入模型</button><a href="/admin/channels" className={FIELD}>渠道管理</a></>}
    </div>
    {management&&<div className="mt-6 space-y-4">{!connections.length&&<p>还没有渠道，请先新增渠道。</p>}
      {connections.map(c=><section key={c.id} className="rounded-2xl border border-[var(--line-strong)] bg-[var(--inset)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><strong>{c.site?.name}</strong> · {!c.available?"已停用":c.channel&&!c.approved?"待授权":"已启用"} · {c.linked.length} 个模型
          <p className={muted}>{c.channel?[c.channel.supplier,c.channel.vendor,protocols[c.channel.protocol]].join(" · "):c.canConfigure?"原有连接 · 待选择接口":"原有专线 · 高级设置"} · 密钥 •••• {c.id.slice(0,6)}</p>
          <p className={muted+" break-all"}>{c.site?.base_url}</p>
          {c.channel&&!c.approved&&<p className={muted}>已保存，尚未发送密钥。请先授权此渠道。</p>}</div>
          {!c.channel&&!c.canConfigure&&<a className={FIELD} href="/admin/providers#advanced">高级设置</a>}
          {c.channel&&!!c.linked.length&&<button className={FIELD} disabled={!c.approved||!c.available||busy} onClick={()=>open("finish",c.id)}>配置与上架</button>}
          {c.canConfigure&&<button className={FIELD} disabled={!c.available||busy} onClick={()=>open("edit",c.id)}>补充渠道信息</button>}
          {c.channel&&<div className="flex flex-wrap gap-2">
            <button className={BTN} disabled={!c.available||busy} onClick={()=>open(c.approved?"models":"authorize",c.id)}>{c.approved?"添加模型":"继续授权"}</button>
            <button className={FIELD} disabled={!c.available||busy} onClick={()=>open("edit",c.id)}>编辑</button>
            <button className={FIELD} disabled={!c.available||busy||!c.linked.length} onClick={()=>open("rotate",c.id)}>更换密钥</button>
            <button className={FIELD} disabled={busy} onClick={()=>void run(async()=>{
              const r=await fetch("/api/local-admin/config",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"toggleKey",id:c.id,enabled:!c.enabled})});
              if(!r.ok)throw Error((await r.json()).error||"切换失败");await reload();setMessage(c.site?.name+(c.enabled?" 已停用":" 已启用"))
            })}>{c.enabled?"停用渠道":"启用渠道"}</button>
          </div>}
        </div>
        {c.linked.map(m=><div key={m.model_key} className="mt-3 flex flex-wrap justify-between gap-2 break-all border-t border-[var(--line)] pt-3 text-sm"><span>{m.label} · {m.type==="video"?"视频":"图片"} <small>{m.upstream_model||m.model_key}</small></span><span>{status(m)} · {m.archived?"已归档":!c.available?"渠道停用":m.enabled?"已启用":"未上架"}</span></div>)}
      </section>)}
    </div>}
    {!view&&error&&<p role="alert">{error}</p>}
    {!view && message && <p role="status" className="sticky bottom-4 z-10 mt-2 rounded-xl border bg-[var(--bg)] p-3 text-sm shadow">{message} {management&&<a href="/admin/providers" className="underline">前往模型管理</a>}</p>}
    <dialog ref={ref} onCancel={e=>{e.preventDefault();if(!busy)open(null)}}
      className="m-auto max-h-[88dvh] w-[min(620px,94vw)] overflow-y-auto rounded-3xl bg-[var(--bg)] p-6 text-sm text-[var(--ink)] shadow-xl backdrop:bg-black/45">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">{view==="rotate"?"更换 Key":view==="authorize"?"2 · 确认授权":view==="finish"?"4 · 配置、验证与上架":view==="models"?"3 · 选择模型":view==="edit"?"编辑渠道":id?"1 · 选择渠道":"1 · 新增渠道"}</h2>
        <button className={FIELD} disabled={busy} onClick={()=>open(null)}>关闭</button>
      </div>
      {view==="authorize"&&selected?.channel&&<form className="grid max-w-lg gap-3 py-4" onSubmit={e=>{
            e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));
            if(!confirm("确认仅向 "+selected.site?.base_url+" 发送此渠道的密钥？请先核对供应商域名和免费查询路径。"))return;
            void run(async()=>{const result=await send({action:"authorize",keyId:selected.id,target:selected.site?.base_url,protocol:selected.channel?.protocol,...values});open("models",id);await refreshSaved();setMessage(result.message)});
          }}>
          <strong>{selected.site?.base_url} · {protocols[selected.channel.protocol]}</strong>
          <p>核对供应商资料后授权。不会自动提交生成。无免费验证接口时请留空。</p>
          {selected.preset?<p>使用已批准的接口与免费查询范围。确认后才会读取名单。</p>:<><label>授权测试账号邮箱（选填）<input className={input} type="email" name="email"/></label>
          <details><summary>高级设置 · 免费查询与下载域名</summary>
            <label>模型名单路径<input className={input} placeholder={selected.channel.protocol.startsWith("gemini")?"/v1beta/models":"/models"} name="list"/></label>
            <label>免费权限查询路径（需按 model 返回 authorized）<input className={input} name="permission"/></label>
            <label>额外下载域名（仅 HTTPS，每行一个，不发送密钥）<textarea className={input} name="downloads"/></label>
            <label>参考图上限<input className={input} min={0} max={16} type="number" name="maxReferences" defaultValue={0}/></label>
          </details></>}
          <button type="button" disabled={busy} className={FIELD} onClick={()=>open("add",id)}>返回选择渠道</button><button className={BTN} disabled={busy}>确认授权地址与接口</button>
          </form>}
      {view==="finish"&&!refreshNeeded&&selected&&<div className="space-y-4">
        <strong>{selected.title}</strong>
        <p className={muted}>逐个核对能力和价格，验证权限后上架。无可靠免费验证时，仅可按授权范围开启测试模式。</p>
        {selected.linked.filter(m=>!m.archived).map(m=><section key={m.model_key} className="rounded-xl border border-[var(--line)] p-3">
          <strong>{m.label}</strong> · {m.type==="video"?"视频":"图片"} · {m.privateTrial?"仅限测试账号":m.enabled?"已上架":"未上架"}
          <p className={muted+" break-all"}>上游 ID {m.upstream_model} · 基础价 {m.effective_credits} 积分/{m.unit}</p>
          <Permission model={m} reload={reload}/>
          <div className="mt-2 flex gap-2">
            <button className={FIELD} disabled={busy} onClick={()=>setEditing(m)}>编辑能力与价格</button>
            <button className={BTN} disabled={busy||(!m.enabled&&(!m.route_available||m.compatible===false||m.access?.permission!=="verified"||!m.access.capability))} onClick={()=>void run(async()=>{
              const r=await configure({action:"setModel",modelKey:m.model_key,enabled:!m.enabled});
              if(!r.ok)throw Error(r.error||"操作失败");
              if("refreshFailed" in r&&r.refreshFailed)await refreshSaved();
              setMessage(m.label+(m.enabled?" 已下架":" 已上架"))
            })}>{m.enabled?"下架":"上架"}</button>
          </div>
          {!m.enabled&&m.access?.permission==="verified"&&(!m.access.capability||m.compatible===false||!m.route_available)&&<p>请核对渠道、能力与模型参数，暂不能上架。</p>}
        </section>)}
        <button className={FIELD+" mr-2"} onClick={()=>open("models",id)}>继续添加模型</button>
        <button className={BTN} onClick={()=>open(null)}>完成</button>
      </div>}
      {editing&&<ModelEditor model={editing} models={data.models} providers={data.providers} keys={data.keys} close={()=>setEditing(undefined)} save={configure}/>}
      {(refreshNeeded||id&&!selected)&&<button disabled={busy} className={FIELD} onClick={()=>void run(refreshSaved)}>重新读取已保存渠道</button>}
      {busy&&<p role="status" className={muted}>{view==="models"?"正在读取模型名单…":"正在处理，请稍候…"}</p>}
      {(view==="add"||view==="edit"||view==="rotate") && <form className="space-y-4" onSubmit={e=>{
        e.preventDefault(); const f=new FormData(e.currentTarget);
        void run(async()=>{
          if(view==="rotate"){
            const result=await send({action:"rotate",keyId:id,secret:f.get("secret"),affected:selected!.model_keys.slice().sort()});
            await reload();open(null);setMessage(result.message);
          }else{
            const fields={name:f.get("name"),supplier:f.get("supplier"),vendor:f.get("vendor"),protocol:f.get("protocol")||selected?.channel?.protocol};
            if(view==="edit"){await send({action:"edit",keyId:id,...fields});await reload();open(null);setMessage("渠道已更新");return}
            const key=id||(await send({action:"create",...fields,baseUrl:f.get("url"),secret:f.get("secret")})).keyId;
            open(selected?.approved?"models":"authorize",key);
            if(!id)await refreshSaved();
          }
        });
      }}>
        {view==="add"?<label className="block">使用连接<GlassField aria-label="使用连接" className={input} value={id} disabled={busy} onChange={e=>setId(e.currentTarget.value)}>
          {connections.filter(c=>c.available&&c.channel).map(c=><option key={c.id} value={c.id}>{c.title}</option>)}<option value="">＋ 新增连接</option></GlassField></label>
        :view==="rotate"&&<div><strong>{selected?.title}</strong><p className="my-2 break-all">影响范围（{selected?.linked.length} 个模型） · {selected?.linked.map(m=>m.label).join("、")}</p>
          <p className={muted}>先逐个免费验证，全部通过后才切换。任何失败或无法确认都会保留原 Key。</p></div>}
        {(!id||view==="edit")&&<>
          <label className="block">渠道名称<input required name="name" maxLength={80} defaultValue={selected?.site?.name} className={input}/></label>
          <label className="block">中转站或供应商名称<input name="supplier" required maxLength={80} defaultValue={selected?.channel?.supplier} className={input}/></label>
          <label className="block">模型厂商<GlassField name="vendor" aria-label="模型厂商" className={input} defaultValue={selected?.channel?.vendor||vendors[0]}>{vendors.map(v=><option key={v}>{v}</option>)}</GlassField></label>
          <label className="block">接口类型<GlassField name="protocol" aria-label="接口类型" className={input} defaultValue={selected?.channel?.protocol||"openai-images"} disabled={view==="edit"&&!!selected?.channel}>{Object.entries(protocols).map(([k,t])=><option key={k} value={k}>{t}</option>)}</GlassField></label>
          <label className="block">API 地址<input type="url" required name="url" readOnly={view==="edit"} defaultValue={selected?.site?.base_url??""} className={input} placeholder="https://…"/></label>
          <p className={muted}>对照供应商文档选择接口。图片路径为 /v1/images/generations 选 OpenAI，视频路径为 /v1/videos/generations 选 Grok，地址填到 /v1。使用 generateContent 时填根地址，按文档的 x-goog-api-key 或 Bearer 选择 Gemini 标准或中转站。厂商只用于分类。地址与接口保存后锁定，未适配接口不能启用。</p>
        </>}
        {(!id||view==="rotate") && <label className="block">{view==="rotate"?"新 API Key":"API Key"}<input name="secret" required type="password" autoComplete="new-password" className={input}/></label>}
        <p className={muted}>保存不会发起生成或扣费。仅对已批准的地址执行免费查询。</p>
        <button className={BTN} disabled={busy}>{busy?"处理中…":view==="rotate"?"验证并更换":view==="edit"?"保存渠道":id?"下一步":"保存并继续"}</button>
      </form>}
      {view==="models" && !refreshNeeded && selected?.approved && <form className="space-y-4" onSubmit={e=>{
        e.preventDefault();const f=new FormData(e.currentTarget);
        void run(async()=>{
          const result=await send({action:"add",keyId:id,vendor,type,models:all,credits:Number(f.get("credits")),template:template||templates[0]?.id});
          open("finish",id);await refreshSaved();setMessage(result.message);
        });
      }}>
        <div className="flex flex-wrap items-center justify-between gap-2"><strong>{selected?.title}</strong>
          <button type="button" className={FIELD} disabled={busy} onClick={()=>void run(async()=>{
            const r=await send({action:"list",keyId:id});setOwners(r.vendors);setIds([...new Set([...picked,...r.models])]);setMessage(r.message);
          })}>刷新模型名单</button></div>
        {!!selected.linked.length&&<button type="button" className={FIELD} disabled={busy} onClick={()=>open("finish",id)}>配置已绑定的模型</button>}
        {!busy&&!ids.length&&<p role="status">未获取到可选名单。{message||error}，可手填准确的上游模型 ID。</p>}
        <p className={muted}>{type==="image"?"图片":"视频"} · 名单只用于选择，不代表拥有权限。请按类型分别添加。未标厂商的型号由你归类，已选模型统一归入当前分类。</p>
        <div className="flex flex-wrap gap-2">{vendors.map(v=>
          <button type="button" key={v} aria-pressed={vendor===v} className={vendor===v?BTN:FIELD} onClick={()=>{setVendor(v);setPicked(picked.filter(m=>!owners[m]||owners[m]===v))}}>{v}</button>)}</div>
        {selected?.channel?.protocol==="local-mock"&&<div className="flex gap-2">{["image","video"].map(t=><button className={t===type?BTN:FIELD} type="button" key={t} onClick={()=>{setType(t);setTemplate("");setPicked([]);setManual("")}}>{t==="image"?"图片":"视频"}</button>)}</div>}
        {!!ids.length && <input aria-label="搜索上游模型" placeholder="搜索上游模型 ID" className={input} value={filter} onChange={e=>setFilter(e.target.value)}/>}
        {!!ids.length && <div className="max-h-40 overflow-auto rounded-xl border border-[var(--line)] p-2">{ids.filter(m=>(!owners[m]||owners[m]===vendor)&&m.toLowerCase().includes(filter.toLowerCase())).map(m=>
          <label key={m} className="flex items-center gap-2 break-all p-1"><input type="checkbox" checked={picked.includes(m)}
            onChange={e=>setPicked(e.target.checked?[...picked,m]:picked.filter(x=>x!==m))}/>{m}</label>)}</div>}
        <label className="block">手填上游模型 ID<textarea className={input} rows={2} placeholder="每行一个，保留大小写" value={manual} onChange={e=>setManual(e.target.value)}/></label>
        <div className="grid grid-cols-2 gap-3"><label>能力模板<GlassField aria-label="能力模板" value={template||templates[0]?.id||""} onChange={e=>setTemplate(e.target.value)} className={input}>{templates.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</GlassField></label>
          <label>积分 / {type==="image"?"张":"秒"}<input type="number" required min={0} max={2147483647} step={1} name="credits" className={input}/></label></div>
        <p className={muted}>初始参数为{type==="image"?" 1K、1:1、单张":" 720p、16:9、5 秒"}，无参考图。启用前请在「编辑」核对实际模型能力。模板不会改变上游模型 ID。</p>
        <button type="button" disabled={busy} className={FIELD+" mr-2"} onClick={()=>open("add",id)}>返回选择渠道</button>
        <button className={BTN} disabled={busy||!all.length||!selected.available}>保存 {all.length} 个模型</button>
      </form>}
      {message && (view!=="models"||ids.length>0) && <p className="mt-3" role="status">{message}</p>}
      {error && <p className="mt-3 text-[var(--destructive)]" role="alert">{error}</p>}
    </dialog>
  </>;
}