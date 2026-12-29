import {imagePolicy} from "@/lib/local/image-policy";
import { removeStationItem } from "@/lib/local/config-deletion";
import { approvedSite, approvalFor } from "@/lib/providers/approved-images";
import {studioTemplates} from "@/lib/local/studio-templates";
import { NextResponse } from "next/server";
import { writeAdminAudit } from "@/lib/local/admin-audit";
import { requireAdmin } from "@/lib/local/admin-api";
import { completedEconomics, getCreditValueCents, modelEconomics } from "@/lib/local/model-economics";
import { parameterOptions, type ParameterKey } from "@/lib/model-param-limits";
import { resolveModels } from "@/lib/local/model-registry";
import { bindUpstream, existingStationKey, modelNumber, UpstreamInputError } from "@/lib/local/model-upstream";
import { getDb } from "@/lib/local/pg";

import { isLocalProviderUrl } from "@/lib/providers/local-http";

export const runtime = "nodejs";

// 运营后台配置接口：站点、密钥、模型开关与积分价格。仅管理员可用。
export async function GET() {
  const guard = await requireAdmin();
  if (guard.error) return guard.error;
  const db = await getDb();
  const providers = await db.query<{id:string;base_url:string|null}>(
    `select p.id, p.key, p.name, p.base_url, p.enabled, p.priority,
       (select count(distinct k.secret)::int from public.provider_keys k where k.provider_id=p.id) as key_count
     from public.provider_configs p order by p.priority,p.key`,
  );
  const keys = await db.query<{provider_id:string;channel:import("@/lib/channel-capabilities").Channel|null}>(
    `select k.id, k.provider_id, k.label, k.enabled, k.secret like 'enc1:%' as encrypted,(select value::jsonb from app_settings where key='channel:'||k.id::text) as channel,
       case when k.secret like 'enc1:%' then '密钥 · ' || left(k.id::text,6) when length(k.secret) > 10 then left(k.secret, 6) || '…' || right(k.secret, 4) else '••••' end as key_short,
       case when k.secret like 'enc1:%' then '已加密' when length(k.secret) > 6 then left(k.secret, 6) else '••••' end as secret_prefix,
       coalesce(bindings.model_keys, array[]::text[]) as model_keys
     from public.provider_keys k
     left join lateral (
       select array_agg(distinct model_key order by model_key) as model_keys
       from public.model_routes where key_id = k.id
     ) bindings on true
     order by k.created_at, k.id`,
  );
  const rate = await getCreditValueCents();
  const { rows: costs } = await db.query<{ model_key: string; cost_cents: number | null; cost_note: string | null }>(
    "select model_key,cost_cents,cost_note from public.model_configs",
  );
  const costsByKey = new Map(costs.map((cost) => [cost.model_key, cost]));
  const usage = new Map((await completedEconomics("week")).map((row) => [row.model, row]));
  const models = [...(await resolveModels()).values()].map(({ def, base_url, trialAccount, ...model }) => {
    const cost = costsByKey.get(model.model_key);
    const cents = cost?.cost_cents ?? null;
    const recent = usage.get(model.model_key);
    return {
      ...model, maxReferences: model.access?.protocol?model.configuredReferences:def?.imageParams?.maxRefImages, referenceCeiling: model.boundary?.maxReferences??approvalFor(model.model_key)?.maxReferences ?? (model.access ? imagePolicy(base_url)?.maxReferences ?? 0 : 16), cost_cents: cents, cost_note: cost?.cost_note ?? null,
      economics: modelEconomics(model.effective_credits, cents, rate),
      usage: recent ?? { jobs: "0", credits: "0", estimated: "0", cents: cents === null ? null : "0", profit: cents === null ? null : "0" },
    };
  });
  const routes = await db.query(
    `select id, model_key, provider_key, key_id, priority, enabled
     from public.model_routes order by priority, created_at, id`,
  );
  return NextResponse.json({ templates: await studioTemplates(), providers: providers.rows, keys: keys.rows.map(k=>({...k,preset:!!imagePolicy(providers.rows.find(p=>p.id===k.provider_id)?.base_url,k.channel?.protocol),approved:!k.channel?.needsApproval&&!!imagePolicy(providers.rows.find(p=>p.id===k.provider_id)?.base_url,k.channel?.protocol,k.channel?.approval)})), models, routes: routes.rows, creditValueCents: rate });
}


type ConfigBody = Record<string, unknown>;
const auditedActions = new Set(["deleteProvider", "deleteKey", "saveTemplate", "deleteTemplate", "setRouteInputs", "setModel", "saveModel", "archiveModel", "deleteModel", "bindModelKey", "unbindModelKey", "setCreditValue", "configureUpstream", "createProvider", "updateProvider", "addKey", "toggleKey"]);
let auditQueue = Promise.resolve();

async function configSnapshot(body: ConfigBody) {
  if (body.action === "saveTemplate" || body.action === "deleteTemplate") return (await studioTemplates()).find(t=>t.id===body.modelKey) ?? null;
  if (body.action === "setRouteInputs") return { route: body.routeId, roles: (await (await getDb()).query("select value from public.app_settings where key=$1", ["route_inputs:"+body.routeId])).rows[0] ?? null };
  if (body.action === "setCreditValue") return { creditValueCents: await getCreditValueCents() };
  if (["createProvider", "updateProvider", "deleteProvider"].includes(String(body.action))) {
    const db = await getDb();
    return (await db.query("select id,key,name,base_url,priority,enabled from public.provider_configs where key=$1", [body.key])).rows[0] ?? null;
  }
  if (body.action === "addKey") {
    if (typeof body.secret !== "string" || !body.secret.trim()) return null;
    return await existingStationKey(await getDb(), body.providerKey, body.secret) ?? null;
  }
  if (body.action === "toggleKey" || body.action === "deleteKey") {
    const db = await getDb();
    return (await db.query("select id,provider_id,label,enabled from public.provider_keys where id=$1", [body.id])).rows[0] ?? null;
  }
  const key = String(body.modelKey ?? "");
  const model = (await resolveModels()).get(key);
  if (!model) return null;
  const db = await getDb();
  const { rows: [cost] } = await db.query<{ cost_cents: number | null; cost_note: string | null }>(
    "select cost_cents,cost_note from public.model_configs where model_key=$1", [key]);
  const { rows: routes } = await db.query(
    "select provider_key,key_id from public.model_routes where model_key=$1 and enabled order by priority,created_at,id", [key]);
  return {
    label: model.label, enabled: model.enabled, archived: model.archived,
    maxReferences:model.def?.imageParams?.maxRefImages, paramLimits: model.param_limits, creditsPerUnit: model.effective_credits, costCents: cost?.cost_cents ?? null, costNote: cost?.cost_note ?? null,
    upstreamModel: model.upstream_model, providerKey: model.provider_key, routes,
  };
}

export async function POST(req: Request) {
  const guard = await requireAdmin();
  if (guard.error) return guard.error;
  const body = await req.json().catch(() => ({}));
  if (body?.action === "previewDeletion") {
    if (!["deleteModel", "deleteKey", "deleteProvider"].includes(body.target)) return NextResponse.json({ error: "无效的删除对象" }, { status: 400 });
    return mutateConfig({ ...body, action: body.target }, req.headers.get("cookie"), true);
  }
  if (body?.action === "importModels") return importModels(body, guard.user);
  if (!auditedActions.has(body?.action)) return mutateConfig(body ?? {});
  const run = auditQueue.then(async () => {
    const snapshot = async () => {
      try { return await configSnapshot(body); }
      catch (error) { console.error("[admin_audit] snapshot failed", error); return undefined; }
    };
    const before = await snapshot();
    const response = await mutateConfig(body, req.headers.get("cookie"));
    if (response.ok) {
      const after = await snapshot();
      const result = await response.clone().json();
      const stationWrite = body.action === "deleteProvider" || body.action === "createProvider" || body.action === "updateProvider";
      const keyWrite = body.action === "deleteKey" || body.action === "addKey" || body.action === "toggleKey";
      const targetType = body.action === "setCreditValue" ? "setting" : stationWrite ? "station" : keyWrite ? "key" : "model";
      const keyTarget = (after as { id?: string } | null | undefined)?.id ?? body.id ?? body.providerKey;
      await writeAdminAudit(guard.user, {
        action: body.action, targetType,
        targetId: String(targetType === "setting" ? "credit_value_cents" : stationWrite ? body.key : keyWrite ? keyTarget : body.modelKey),
        before: before ?? null,
        after: result.upstream ? { state: after ?? null, upstream: result.upstream } : after ?? null,
      });
    }
    return response;
  });
  auditQueue = run.then(() => undefined, () => undefined);
  return run;
}

type ImportResult = { line: number; modelKey: string; status: "success" | "skipped" | "failed"; reason: string };

async function importModels(body: ConfigBody, actor: { id: string; email: string }) {
  if (typeof body.text !== "string" || body.text.length > 220000) {
    return NextResponse.json({ error: "请输入有效的导入文本" }, { status: 400 });
  }
  const source = body.text.split(String.fromCharCode(10)).map((text, index) => ({ text: text.trim(), line: index + 1 }))
    .filter(({ text }) => text && !text.startsWith("#"));
  if (!source.length || source.length > 100) return NextResponse.json({ error: "一次导入 1 到 100 行" }, { status: 400 });
  const registry = await resolveModels();
  const db = await getDb();
  const results: ImportResult[] = [];
  for (const item of source) {
    const [modelKey, address, secret, ...rest] = item.text.split(",").map((part) => part.trim());
    const record = (status: ImportResult["status"], reason: string) =>
      results.push({ line: item.line, modelKey: modelNumber.test(modelKey) && modelKey.length <= 100 ? modelKey : "", status, reason });
    if (!modelNumber.test(modelKey) || modelKey.length > 100) {
      record("failed", "模型编号格式无效");
      continue;
    }
    if (registry.has(modelKey) || results.some((row) => row.modelKey === modelKey && row.status === "success")) {
      record("skipped", "模型已存在");
      continue;
    }
    const price = Number(body.creditsPerUnit);
    if (body.creditsPerUnit == null || body.creditsPerUnit === "" || !Number.isInteger(price) || price < 0 || price > 2147483647) {
      record("failed", "请填写本批默认单价");
      continue;
    }
    if (!address || !secret || rest.length) {
      record("failed", "请按三列填写模型编号、API 地址、API Key");
      continue;
    }
    try {
      const type = /(?:^|-)video(?:-|$)|^(?:kling|seedance|veo|sora|hailuo|wan)(?:-|$)/.test(modelKey) ? "video" : "image";
      const upstream = await db.transaction(async (tx) => {
        const { rows } = await tx.query(
          "insert into public.model_configs (model_key,label,type,unit,credits_per_unit,enabled) " +
            "values ($1,$1,$2,$3,$4,false) on conflict (model_key) do nothing returning model_key",
          [modelKey, type, type === "video" ? "秒" : "张", price],
        );
        return rows.length ? bindUpstream(tx, modelKey, { secret }, address) : null;
      });
      if (!upstream) record("skipped", "模型已存在");
      else {
        record("success", "已导入，模型保持停用");
        await writeAdminAudit(actor, { action: "importModels", targetType: "model", targetId: modelKey, before: null,
          after: { type, creditsPerUnit: price, enabled: false, upstream } });
      }
    } catch (error) {
      record("failed", error instanceof UpstreamInputError ? error.message : "无法保存此行，未写入数据");
    }
  }
  return NextResponse.json({ results });
}

async function mutateConfig(body: Record<string, any>, cookie?: string | null, preview = false) {
  const db = await getDb();

  try {
    if ((body.action === "createProvider" || body.action === "updateProvider") &&
        body.baseUrl != null && (typeof body.baseUrl !== "string" || !isLocalProviderUrl(body.baseUrl) && !approvedSite(body.baseUrl))) {
      return NextResponse.json({ error: "请使用本地 HTTP 模拟地址或已批准的 HTTPS 图片站点地址" }, { status: 400 });
    }
    if (["bindModelKey","configureUpstream","saveModel"].includes(body.action)) {
      const id=body.keyId??body.upstream?.keyId;
      if(typeof id==="string" && (await db.query("select 1 from provider_keys where id::text=$1 and secret like 'enc1:%'",[id])).rows.length)
        return NextResponse.json({error:"该连接须从渠道管理入口进行权限验证"},{status:409});
    }
    if (body.modelKey && ["setModel","saveModel","configureUpstream","bindModelKey","unbindModelKey","setRouteInputs"].includes(body.action)) {
      const m=(await resolveModels()).get(body.modelKey);
      if(m?.access) {
        if(body.action==="setModel" && body.enabled===true && (!m.route_available || m.archived))
          return NextResponse.json({error:"当前连接未通过权限验证或不可用，不能启用"},{status:409});
        if((body.action==="saveModel" && body.upstreamModel!==m.upstream_model) ||
           (body.action==="setModel" && body.providerKey!==undefined && body.providerKey!==m.provider_key) ||
           !["saveModel","setModel"].includes(body.action))
          return NextResponse.json({error:"请从渠道管理入口新增或更换连接，原绑定保持不变"},{status:409});
      }
    }
    switch (body.action) {
      case "saveTemplate":
      case "deleteTemplate": {
        const {modelKey:id, name, base, limits, create}=body;
        const fail=(error:string)=>NextResponse.json({error},{status:400});
        if(typeof id !== "string" || !/^custom-template-[0-9a-f-]{36}$/.test(id)) return fail("内置模板只能复制，不能直接修改或删除");
        const current=(await studioTemplates()).find(t=>t.id===id);
        const key="studio-template:"+id;
        if(body.action==="deleteTemplate"){
          if(!current) return fail("未找到该模板");
          const removed=await db.query("delete from public.app_settings where key=$1 and not exists(select 1 from public.model_configs where beat_template=$2) returning key",[key,id]);
          return removed.rows.length ? NextResponse.json({ok:true}) : fail("模板仍被模型引用，请先更换相关模型的模板");
        }
        if(Boolean(create)===Boolean(current)) return fail("模板状态已变化，请重新打开");
        const source=(await resolveModels()).get(base);
        if(!source?.beatTemplateAvailable || !source.type || (current && current.type!==source.type)) return fail("请选择同类型内置模板");
        if(typeof name!=="string" || !name.trim() || name.length>60) return fail("请填写模板名称（最多60字）");
        const options=parameterOptions(source.type);
        if(!limits || typeof limits!=="object" || Array.isArray(limits) || Object.entries(limits).some(([field,list])=>
          !Object.hasOwn(options,field) || !Array.isArray(list) || !list.length || list.some(v=>!options[field as ParameterKey]?.includes(v)))) return fail("参数选项无效");
        const data={id,name:name.trim(),type:source.type,base,limits};
        await db.query("insert into public.app_settings(key,value) values ($1,$2) on conflict(key) do update set value=excluded.value,updated_at=now()",[key,JSON.stringify(data)]);
        return NextResponse.json({ok:true,template:data});
      }
      case "setRouteInputs": {
        const roles = body.roles;
        if (!Array.isArray(roles) || roles.some(r=>!["start","end","reference","element"].includes(r)) ||
            (roles.includes("end") && !roles.includes("start")) ||
            (await resolveModels()).get(body.modelKey)?.type !== "video" ||
            !(await db.query("select 1 from public.model_routes where id::text=$1 and model_key=$2",[body.routeId,body.modelKey])).rows.length)
          return NextResponse.json({error:"请核对视频线路及首尾帧能力"},{status:400});
        await db.query("insert into public.app_settings(key,value) values($1,$2) on conflict(key) do update set value=excluded.value,updated_at=now()",["route_inputs:"+body.routeId,JSON.stringify([...new Set(roles)])]);
        return NextResponse.json({ok:true});
      }
      case "setCreditValue": {
        const rate = body.creditValueCents;
        if (!Number.isInteger(rate) || rate < 1 || rate > 2147483647) {
          return NextResponse.json({ error: "每积分分值必须为 1 到 2147483647 的整数" }, { status: 400 });
        }
        await db.query(`insert into public.app_settings (key,value) values ('credit_value_cents',$1)
          on conflict (key) do update set value=excluded.value, updated_at=now()`, [String(rate)]);
        return NextResponse.json({ ok: true });
      }
      case "createProvider": {
        const r = await db.query<{ id: string }>(
          `insert into public.provider_configs (key, name, base_url, enabled, priority)
           values ($1,$2,$3,$4,$5) on conflict (key) do nothing returning id`,
          [body.key, body.name ?? body.key, body.baseUrl ?? null, body.enabled !== false, Number(body.priority ?? 100)],
        );
        if (!r.rows.length) return NextResponse.json({ error: "站点编号已存在" }, { status: 409 });
        return NextResponse.json({ ok: true, id: r.rows[0].id });
      }
      case "updateProvider": {
        if(body.baseUrl!=null && (await db.query("select 1 from provider_configs p join provider_keys k on k.provider_id=p.id where p.key=$1 and p.base_url<>$2 and k.secret like 'enc1:%'",[body.key,body.baseUrl])).rows.length)
          return NextResponse.json({error:"连接地址已锁定，请新增连接"},{status:409});
        if (body.baseUrl) {
          const current = (await db.query<{base_url:string}>("select base_url from public.provider_configs where key=$1",[body.key])).rows[0];
          if (current?.base_url !== body.baseUrl && (current?.base_url?.startsWith("https:") || approvedSite(body.baseUrl)))
            return NextResponse.json({error:"HTTPS 站点地址不可替换，请单独新建站点并绑定专用密钥"},{status:400});
        }
        await db.query(
          `update public.provider_configs set name=coalesce($2,name), base_url=coalesce($3,base_url),
             enabled=coalesce($4,enabled), priority=coalesce($5,priority) where key=$1`,
          [body.key, body.name ?? null, body.baseUrl ?? null, body.enabled ?? null, body.priority ?? null],
        );
        return NextResponse.json({ ok: true });
      }
      case "deleteProvider":
      case "deleteKey": {
        const issue = await removeStationItem(body.action, body.action === "deleteProvider" ? body.key : body.id, preview);
        return issue ? NextResponse.json({ error: issue }, { status: 409 }) : NextResponse.json({ ok: true });
      }
      case "addKey": {
        if (typeof body.secret !== "string" || !body.secret.trim()) {
          return NextResponse.json({ error: "请输入密钥" }, { status: 400 });
        }
        const p = await db.query<{ id: string }>(`select id from public.provider_configs where key=$1`, [body.providerKey]);
        if (!p.rows[0]) return NextResponse.json({ error: "供应商不存在" }, { status: 404 });
        if((await db.query("select 1 from provider_keys where provider_id=$1 and secret like 'enc1:%'",[p.rows[0].id])).rows.length)return NextResponse.json({error:"独立渠道仅使用一把密钥，请从渠道管理新增或更换"},{status:409});
        await db.transaction(async (tx) => {
          await tx.query("select id from public.provider_configs where id=$1 for update", [p.rows[0].id]);
          await tx.query(
            `insert into public.provider_keys (provider_id, label, secret, enabled)
             select $1,$2,$3,$4 where not exists (
               select 1 from public.provider_keys where provider_id=$1 and secret=$3
             )`,
            [p.rows[0].id, body.label ?? null, body.secret.trim(), body.enabled !== false],
          );
        });
        return NextResponse.json({ ok: true });
      }
      case "toggleKey": {
        await db.query(`update public.provider_keys set enabled=$2 where id=$1`, [body.id, body.enabled === true]);
        return NextResponse.json({ ok: true });
      }
      case "checkKey": {
        const key = await existingStationKey(db, body.providerKey, body.secret);
        return NextResponse.json({ exists: !!key, enabled: key?.enabled ?? null });
      }
      case "configureUpstream": {
        const model = (await resolveModels()).get(body.modelKey);
        if (!model?.def || model.archived) return NextResponse.json({ error: "模型不存在或已归档" }, { status: 400 });
        const upstream = await db.transaction((tx) => bindUpstream(tx, body.modelKey, body.upstream));
        return NextResponse.json({ ok: true, upstream });
      }
      case "bindModelKey": {
        const { modelKey, providerKey, keyId } = body;
        if (typeof modelKey !== "string" || !(await resolveModels()).get(modelKey)?.def ||
            typeof providerKey !== "string" || typeof keyId !== "string" ||
            !/^[0-9a-f-]{36}$/i.test(keyId)) {
          return NextResponse.json({ error: "无效的模型、站点或密钥" }, { status: 400 });
        }
        const bound = await db.transaction(async (tx) => {
          const { rows } = await tx.query(
            `select 1 from public.provider_keys k join public.provider_configs p on p.id=k.provider_id
             where p.key=$1 and k.id=$2 and k.enabled and p.enabled for update of k, p`, [providerKey, keyId],
          );
          if (!rows.length) return false;
          await tx.query(
            `insert into public.model_configs (model_key, provider_key) values ($1,$2)
             on conflict (model_key) do update set provider_key=excluded.provider_key, updated_at=now()`,
            [modelKey, providerKey],
          );
          await tx.query("update public.model_routes set enabled=false where model_key=$1 and enabled and (provider_key<>$2 or key_id<>$3)",
            [modelKey, providerKey, keyId]);
          await tx.query(
            `insert into public.model_routes (id, model_key, provider_key, key_id, priority, enabled)
             values ($1,$2,$3,$4,100,true)
             on conflict (model_key, provider_key, key_id) do update set priority=100, enabled=true`,
            [crypto.randomUUID(), modelKey, providerKey, keyId],
          );
          return true;
        });
        if (!bound) return NextResponse.json({ error: "请选择该站点下已启用的密钥" }, { status: 400 });
        return NextResponse.json({ ok: true });
      }
      case "saveModel": {
        const { modelKey, create, label, description, unit, upstreamModel, beatTemplate, params, sortOrder, creditsPerUnit } = body;
        const registry = await resolveModels();
        const existing = registry.get(modelKey);
        const type = create ? body.type : existing?.type;
        const invalid = (field: string, error: string) => NextResponse.json({ field, error }, { status: 400 });
        if (typeof modelKey !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(modelKey) || modelKey.length > 100) {
          return invalid("modelKey", "模型编号只可使用小写字母、数字及单个连字符");
        }
        if (create ? Boolean(existing) : !existing) return invalid("modelKey", create ? "模型编号已存在" : "模型不存在");
        if (typeof label !== "string" || !label.trim()) return invalid("label", "请输入显示名");
        if (type !== "image" && type !== "video") return invalid("type", "请选择模型类型");
        if (unit !== (type === "image" ? "张" : "秒")) return invalid("unit", "图片按张计价，视频按秒计价");
        if (create && (!Number.isInteger(creditsPerUnit) || creditsPerUnit < 0 || creditsPerUnit > 2147483647)) {
          return invalid("creditsPerUnit", "单价必须为 0 到 2147483647 的整数");
        }
        if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 2147483647) return invalid("sortOrder", "排序必须为非负整数");
        const text = (value: unknown) => typeof value === "string" ? value.trim() || null : null;
        const template = beatTemplate ? registry.get(beatTemplate) : undefined;
        if (beatTemplate && (!template?.beatTemplateAvailable || template.type !== type) &&
            !(await studioTemplates()).some(t=>t.id===beatTemplate && t.type===type)) {
          return invalid("beatTemplate", "请选择同类型的创作台模板");
        }
        const maxReferences = body.maxReferences;
        if (maxReferences != null && ((type !== "image" && !existing?.access?.protocol) || !Number.isInteger(maxReferences) || maxReferences < 0 ||
              maxReferences > (existing?.boundary?.maxReferences??approvalFor(modelKey)?.maxReferences ?? (existing?.access?imagePolicy(existing.base_url)?.maxReferences??0:16)))) return invalid("maxReferences","请核对线路允许的参考图数量");
        const writeLimits = Object.hasOwn(body, "paramLimits");
        const limits = body.paramLimits;
        if (limits != null) {
          const options = parameterOptions(type);
          if (typeof limits !== "object" || Array.isArray(limits)) return invalid("paramLimits", "请选择有效的参数范围");
          for (const [key, values] of Object.entries(limits)) {
            const choices = Object.hasOwn(options, key) ? options[key as ParameterKey] : undefined;
            if (!choices || !Array.isArray(values) || values.some((value) => !choices.includes(value))) {
              return invalid(key, "包含不支持的参数值");
            }
          }
        }
        if(existing?.access?.protocol){
          const cap=existing.boundary;
          if(!cap || Object.entries(cap.limits).some(([key,allowed])=>!Array.isArray(limits?.[key]) || !limits[key].length ||
              limits[key].some((x:string|number)=>!allowed.includes(x))))return invalid("paramLimits","每项至少勾选一个已支持的档位，不能超出渠道能力");
          if(type==="video"){
            const roles=body.roles;
            if(!Array.isArray(roles)||roles.some(r=>!cap.roles.includes(r))||(roles.includes("end")&&!roles.includes("start"))||
              (roles.includes("reference") !== (maxReferences>0))) return invalid("maxReferences","尾帧须同时支持首帧，普通参考图数量请与开关保持一致");
          }
        }
        const serializedLimits = limits == null ? null : JSON.stringify(limits);
        if (!params || typeof params !== "object" || Array.isArray(params)) return invalid("params", "请选择参数模板");
        const allowed = type === "image" ? ["aspect_ratio", "resolution", "count"] : ["seconds", "resolution"];
        for (const [field, value] of Object.entries(params)) {
          if (!allowed.includes(field)) return invalid(field, "该参数不适用于此模型类型");
          if ((field === "count" || field === "seconds") &&
              (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > (field === "count" ? 4 : 15))) {
            return invalid(field, field === "count" ? "数量必须是 1–4 的整数" : "时长必须是 1–15 秒的整数");
          }
          if (field === "aspect_ratio" && (typeof value !== "string" || !/^[1-9]\d?:[1-9]\d?$/.test(value))) {
            return invalid(field, "宽高比应形如 16:9");
          }
          if (field === "resolution" && (typeof value !== "string" ||
              !(type === "image" ? /^(?:0\.5|1|2|4|8)K$/ : /^(?:480|720|1080|2160)p$/).test(value))) {
            return invalid(field, "请选择有效的尺寸或分辨率档位");
          }
        }
        const writeCost = Object.hasOwn(body, "costCents");
        const cost = body.costCents ?? null;
        if (cost !== null && (!Number.isInteger(cost) || cost < 0 || cost > 2147483647)) {
          return invalid("costCents", "上游成本必须为 0 到 2147483647 的整数分");
        }
        async function saveReferenceLimit(tx: import("@electric-sql/pglite").Transaction) {
          if (maxReferences == null) return;
          const active = (await tx.query<{id:string}>(
            "select r.id from public.model_routes r join public.provider_configs p on p.key=r.provider_key join public.provider_keys k on k.id=r.key_id and k.provider_id=p.id where r.model_key=$1 and r.enabled and k.enabled and p.enabled and p.base_url is not null order by r.priority,r.created_at,r.id limit 1 for update of r",
            [modelKey])).rows[0];
          if (!active || (!create && active.id !== body.routeId)) throw new UpstreamInputError("线路已变更，请刷新后重新设置参考图上限");
          if(existing?.access?.protocol && type==="video")await tx.query("insert into app_settings(key,value) values($1,$2) on conflict(key) do update set value=excluded.value,updated_at=now()",["route_inputs:"+active.id,JSON.stringify(body.roles)]);
          await tx.query("insert into public.app_settings(key,value) values($1,$2) on conflict(key) do update set value=excluded.value,updated_at=now()",
            ["image_refs:"+active.id+":"+(text(upstreamModel) ?? modelKey),String(maxReferences)]);
        }
        const fields = [modelKey, label.trim(), text(description), type, unit, text(upstreamModel), JSON.stringify(params), text(beatTemplate), sortOrder];
        if (create) {
          if (body.upstream == null && body.enabled === true) return invalid("upstream", "未绑定供应商的模型必须保持停用");
          const created = await db.transaction(async (tx) => {
            const result = await tx.query(
            `insert into public.model_configs
              (model_key,label,description,type,unit,upstream_model,params,beat_template,sort_order,credits_per_unit,enabled,cost_cents,cost_note,param_limits)
              values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13,$14::jsonb) on conflict do nothing returning model_key`,
            [...fields, creditsPerUnit, body.enabled === true, cost, text(body.costNote), serializedLimits],
          );
            if (!result.rows.length) return null;
            const binding = body.upstream == null ? {} : { upstream: await bindUpstream(tx, modelKey, body.upstream) };
            await saveReferenceLimit(tx);
            return binding;
          });
          if (!created) return invalid("modelKey", "模型编号已存在");
          return NextResponse.json({ ok: true, ...created });
        } else {
          await db.transaction(async tx=>{
          await tx.query(
            `insert into public.model_configs (model_key,label,description,type,unit,upstream_model,params,beat_template,sort_order,cost_cents,cost_note,param_limits)
              values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$14::jsonb)
              on conflict (model_key) do update set label=excluded.label, description=excluded.description,
                unit=excluded.unit, upstream_model=excluded.upstream_model, params=excluded.params,
                beat_template=excluded.beat_template, sort_order=excluded.sort_order,
                cost_cents=case when $12 then excluded.cost_cents else model_configs.cost_cents end,
                cost_note=case when $13 then excluded.cost_note else model_configs.cost_note end,
                param_limits=case when $15 then excluded.param_limits else model_configs.param_limits end, updated_at=now()`,
            [...fields, cost, text(body.costNote), writeCost, Object.hasOwn(body, "costNote"), serializedLimits, writeLimits],
          );
          await saveReferenceLimit(tx);
          });
        }
        return NextResponse.json({ ok: true });
      }
      case "unbindModelKey": {
        const model = (await resolveModels()).get(body.modelKey);
        if (!model) return NextResponse.json({ error: "模型不存在" }, { status: 400 });
        await db.query("update public.model_routes set enabled=false where model_key=$1 and enabled", [body.modelKey]);
        return NextResponse.json({ ok: true });
      }
      case "archiveModel": {
        const model = (await resolveModels()).get(body.modelKey);
        if (!model) return NextResponse.json({ error: "模型不存在" }, { status: 404 });
        if (body.archived !== undefined && typeof body.archived !== "boolean") return NextResponse.json({ error: "归档状态无效" }, { status: 400 });
        await db.query(
          "insert into public.model_configs (model_key, archived, enabled) values ($1,$2,false) " +
            "on conflict (model_key) do update set archived=excluded.archived, enabled=false, updated_at=now() " +
            "where model_configs.archived is distinct from excluded.archived",
          [body.modelKey, body.archived ?? true],
        );
        return NextResponse.json({ ok: true });
      }
      case "deleteModel": {
        const { modelKey } = body;
        const model = typeof modelKey === "string" && (await resolveModels()).get(modelKey);
        if (!model) return NextResponse.json({ error: "模型不存在" }, { status: 404 });
        if (!model.archived || model.builtin) return NextResponse.json({ error: "仅可永久删除已归档的自定义模型" }, { status: 409 });
        const conflict = (error: string) => NextResponse.json({ error }, { status: 409 });
        const { rows: [refs] } = await db.query<{ active: boolean; tasks: number; pending: number; ledger: number; sites: string[]; related: string[] }>(
          `select (select enabled from public.model_configs where model_key=$1) active, count(*)::int tasks, count(*) filter(where status in ('queued','processing'))::int pending,
             (select count(*)::int from public.credit_ledger where model=$1) ledger,
             array(select distinct provider_key from public.model_routes where model_key=$1) sites,
             array(select model_key from public.model_configs where model_key<>$1 and (beat_template=$1 or upstream_model=$1)) related
           from public.jobs where model=$1`, [modelKey],
        );
        const reasons = [
          refs.active && "旧归档记录仍保留启用标记，请先取消归档再重新归档",
          refs.tasks && (refs.tasks + " 条任务（在途 " + refs.pending + " 条）"),
          refs.ledger && (refs.ledger + " 条积分流水"),
          refs.sites.length && ("关联站点（含停用绑定）：" + refs.sites.join("、")),
          refs.related.length && ("其他模型引用：" + refs.related.join("、")),
        ].filter(Boolean);
        if (reasons.length) return conflict("无法删除：" + reasons.join("；"));
        const studio = new URL("/api/platform/me", process.env.STUDIO_PUBLIC_URL ?? "http://localhost:3030");
        if (!isLocalProviderUrl(studio.origin)) return conflict("创作端引用检查地址无效");
        studio.searchParams.set("checkModelReference", modelKey);
        const response = await fetch(studio, { headers: { cookie: "sb-local-session="+(cookie?.match(/(?:^|;\s*)sb-local-admin=([a-f0-9]{48})(?:;|$)/)?.[1]??"") }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000) }).catch(() => null);
        const check = response?.ok ? await response.json().catch(() => null) : null;
        if (typeof check?.referenced !== "boolean") return conflict("暂时无法核对创作端的引用，请稍后重试");
        if (check.referenced) return conflict("该模型已有创作端生成记录或配置引用，无法永久删除");
        if (preview) return NextResponse.json({ ok: true });
        const deleted = await db.query(
          `delete from public.model_configs where model_key=$1 and archived and not enabled
             and not exists (select 1 from public.jobs where model=$1)
             and not exists (select 1 from public.credit_ledger where model=$1)
             and not exists (select 1 from public.model_routes where model_key=$1)
             and not exists (select 1 from public.model_configs where model_key<>$1 and (beat_template=$1 or upstream_model=$1))
           returning model_key`, [modelKey],
        );
        return deleted.rows.length ? NextResponse.json({ ok: true }) : conflict("模型状态或引用已变化，请刷新后重试");
      }
      case "setModel": {
        const { modelKey, enabled, creditsPerUnit, providerKey } = body;
        if (typeof modelKey !== "string" || !(await resolveModels()).get(modelKey)?.def ||
            (creditsPerUnit != null && (!Number.isInteger(creditsPerUnit) || creditsPerUnit < 0 || creditsPerUnit > 2147483647))) {
          return NextResponse.json({ error: "模型或积分价格无效" }, { status: 400 });
        }
        const updated = await db.transaction(async (tx) => {
          await tx.query(
            "insert into public.model_configs (model_key) values ($1) on conflict do nothing", [modelKey],
          );
          const locked = await tx.query<{ archived: boolean }>("select archived from public.model_configs where model_key=$1 for update", [modelKey]);
          if (enabled === true && locked.rows[0]?.archived) return "archived";
          const route = await tx.query<{ provider_key: string }>(
            "select provider_key from public.model_routes where model_key=$1 and enabled order by priority, created_at, id limit 1", [modelKey],
          );
          if (providerKey !== undefined && route.rows.length && route.rows[0].provider_key !== providerKey) return false;
          await tx.query(
            `update public.model_configs set enabled=coalesce($2,enabled),
               credits_per_unit=case when $3 then $4 else credits_per_unit end,
               provider_key=case when $5 then $6 else provider_key end, updated_at=now()
             where model_key=$1`,
            [modelKey, typeof enabled === "boolean" ? enabled : null, creditsPerUnit !== undefined, creditsPerUnit ?? null,
             providerKey !== undefined, providerKey ?? null],
          );
          return true;
        });
        if (updated === "archived") return NextResponse.json({ error: "请先恢复已归档的模型" }, { status: 409 });
        if (!updated) return NextResponse.json({ error: "切换站点时请指定该站点下的密钥" }, { status: 409 });
        return NextResponse.json({ ok: true });
      }
      default:
        return NextResponse.json({ error: "不支持此操作" }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof UpstreamInputError) return NextResponse.json({ field: "upstream", error: e.message }, { status: 400 });
    if (["configureUpstream", "checkKey", "addKey", "saveModel"].includes(body.action)) {
      return NextResponse.json({ error: "无法保存或核对配置，请重试" }, { status: 500 });
    }
    console.error("Admin model configuration failed", e);
    return NextResponse.json({ error: "操作失败，请稍后重试" }, { status: 500 });
  }
}
