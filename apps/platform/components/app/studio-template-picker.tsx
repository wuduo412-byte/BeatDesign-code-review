import { GlassField } from "@/src/components/liquid-glass/glass-select";
import {Trash2} from "lucide-react";
import {useEffect,useRef,useState} from "react";
import {parameterOptions,parameterLabels,type ParameterKey} from "@/lib/model-param-limits";
import type {StudioTemplate} from "@/lib/local/studio-templates";
import type {OperatedModel} from "./model-editor";

export function StudioTemplatePicker({models,type,initial,input}:{models:OperatedModel[];type:"image"|"video";initial:string;input:string}) {
  const removeDialog=useRef<HTMLDialogElement>(null);
  const [removing,setRemoving]=useState<StudioTemplate>();
  const builtins=models.filter(m=>m.type===type && m.beatTemplateAvailable);
  const [items,setItems]=useState<StudioTemplate[]>([]);
  const [value,setValue]=useState(initial);
  const [open,setOpen]=useState(false);
  const [draft,setDraft]=useState<StudioTemplate>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [ready,setReady]=useState(false);
  const endpoint="/api/local-admin/config";
  useEffect(()=>{
    let active=true;
    fetch(endpoint,{cache:"no-store"}).then(r=>r.json()).then(data=>{
      if(!active)return;
      setItems(data.templates.filter((t:StudioTemplate)=>t.type===type));
      setReady(true);
    }).catch(()=>setError("模板列表读取失败，请重新打开编辑页"));
    return ()=>{active=false};
  },[type]);
  const refs=(id:string)=>models.filter(m=>m.beat_template===id).map(m=>m.label+" ("+m.model_key+")");
  function add(base=builtins[0]?.model_key){
    setOpen(true);setError("");
    setDraft({id:"custom-template-"+crypto.randomUUID(),base,type,name:"",limits:{}});
  }
  async function persist(t:StudioTemplate,remove=false){
    const create=!items.some(item=>item.id===t.id);
    const affected=refs(t.id);
    if(remove && affected.length){setError("该模板已被引用，不能删除");return;}
    if(!remove && affected.length && !confirm("以下模型会使用新参数："+affected.join("、")+"。确认保存？"))return;
    setBusy(true);setError("");
    try {
      const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...t,modelKey:t.id,create,action:remove?"deleteTemplate":"saveTemplate"})});
      const result=await res.json();
      if(!res.ok){setError(result.error || "模板操作失败");return;}
      setItems(old=>[...old.filter(item=>item.id!==t.id),...(remove?[]:[result.template])]);
      if(remove && value===t.id)setValue("");
      if(create)setValue(t.id);
      setDraft(undefined);
    }catch{setError("暂时无法保存模板");}finally{setBusy(false);}
  }
  return <div>
    <label>创作台模板<GlassField className={input} name="beatTemplate" value={value} onChange={e=>setValue(e.target.value)}>
      <option value="">使用默认界面</option>
      {builtins.map(m=><option key={m.model_key} value={m.model_key}>{m.label}</option>)}
      {!ready && initial.startsWith("custom-template-") && <option value={initial}>正在读取模板</option>}
      {items.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
    </GlassField></label>
    <div className="flex gap-2 py-1 text-xs underline">
      <button data-glass-action="solid" type="button" disabled={!ready||busy} onClick={()=>add()}>＋新增模板</button>
      <button data-glass-action="frost" type="button" disabled={!ready||busy} onClick={()=>{setOpen(!open);setDraft(undefined)}}>管理模板</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {open && <fieldset disabled={busy} className="my-2 space-y-2 rounded-lg border p-2 sm:w-96">
      {draft ? <>
        <label>模板名称<input className={input} maxLength={60} value={draft.name} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault()}} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
        <label>基础界面<GlassField className={input} value={draft.base} onChange={e=>setDraft({...draft,base:e.target.value})}>
          {builtins.map(m=><option key={m.model_key} value={m.model_key}>{m.label}</option>)}
        </GlassField></label>
        <p>仅限制界面参数，不选则沿用基础界面。保存模板立即影响引用模型。</p>
        {Object.entries(parameterOptions(type)).map(([k,choices])=>{
          const key=k as ParameterKey;
          const selected=draft.limits[key]??[];
          return <div key={key}>{parameterLabels[key]}<div className="flex flex-wrap gap-2">
            {choices.map(v=><label key={v}><input type="checkbox" checked={selected.includes(v)} onChange={()=>{
              const values=selected.includes(v)?selected.filter(x=>x!==v):[...selected,v];
              const limits={...draft.limits};if(values.length)limits[key]=values;else delete limits[key];
              setDraft({...draft,limits});
            }}/>{v}</label>)}
          </div></div>
        })}
        <p>影响模型：{refs(draft.id).join("、")||"无"}</p>
        <button data-glass-action="solid" type="button" className="mr-3 underline" onClick={()=>persist(draft)}>保存模板</button>
        <button data-glass-action="frost" type="button" onClick={()=>setDraft(undefined)}>取消编辑模板</button>
      </> : <>
        {items.map(t=><div key={t.id} className="border-b py-2">
          <strong>{t.name}</strong> <button data-glass-action="frost" type="button" onClick={()=>setDraft(t)}>编辑模板</button>{" "}
          <button data-glass-action="icon" aria-label="删除模板" title={refs(t.id).length?"正在使用的模板不可删除":"删除模板"} type="button" disabled={busy||!!refs(t.id).length}
            className="inline-flex size-8 items-center justify-center align-middle" onClick={()=>{setRemoving(t);removeDialog.current?.showModal()}}><Trash2 size={15}/></button>
          <p>引用模型：{refs(t.id).join("、")||"无"} {refs(t.id).length>0 && "已被引用，不能删除"}</p>
        </div>)}
        {builtins.map(m=><div key={m.model_key}>{m.label}（内置） <button data-glass-action="frost" type="button" onClick={()=>add(m.model_key)}>复制</button><p>引用模型：{refs(m.model_key).join("、")||"无"}</p></div>)}
      </>}
    </fieldset>}
    <dialog ref={removeDialog} aria-label="删除模板" className="m-auto max-w-sm rounded-2xl bg-[var(--card)] p-5 text-[var(--ink)] backdrop:bg-black/50"
      onClose={()=>setRemoving(undefined)}>
      <p>确定删除模板「{removing?.name}」？此操作无法撤销。</p>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" data-glass-action="frost" className="px-4 py-2" onClick={()=>removeDialog.current?.close()}>取消</button>
        <button type="button" data-glass-action="danger" className="px-4 py-2" disabled={busy||!removing} onClick={()=>{
          removeDialog.current?.close();
          if(removing)void persist(removing,true);
        }}>确认删除</button>
      </div>
    </dialog>
  </div>
}
