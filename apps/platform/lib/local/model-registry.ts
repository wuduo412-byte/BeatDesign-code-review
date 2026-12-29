import {imagePolicy,type ImageAccess} from "./image-policy";
import {ceiling,narrowLimits,readCapability,supportsType} from "../channel-capabilities";
import {approvalFor} from "@/lib/providers/approved-images";
import {studioTemplates, templateLimits} from "./studio-templates";
import { MODELS, type ModelDef } from "@/lib/models";
import { getDb } from "@/lib/local/pg";

import type { ParameterLimits } from "@/lib/model-param-limits";

type Template = { aspect_ratio?: string; resolution?: string; count?: number; seconds?: number };
type Row = {
  access: ImageAccess|null; active_key:string|null; sealed:boolean; image_limit: number | null; route_id: string | null; input_roles: string[] | null;
  model_key: string; label: string | null; description: string | null;
  type: string | null; unit: string | null; upstream_model: string | null;
  param_limits: ParameterLimits | null; params: Template | null; beat_template: string | null; archived: boolean | null;
  sort_order: number | null; enabled: boolean; credits_per_unit: number | null;
  provider_key: string | null; base_url: string | null; route_available: boolean;
};

// Platform registry keys that also have an active BeatDesign rendering template.
const beatTemplates = new Set([
  "gpt-image-2", "nano-banana-2", "nano-banana-pro", "seedream-5-pro",
  "seedance-2", "seedance-2-fast", "seedance-2-mini", "kling-3",
]);

export async function resolveModels() {
  const db = await getDb();
  const { rows } = await db.query<Row>(
    `select m.*, proof.value::jsonb as access, active.key_id as active_key, active.sealed, coalesce(active.base_url,p.base_url) as base_url,
       active.id as route_id, active.id is not null as route_available,
       settings.value::jsonb as input_roles, refs.value::int as image_limit
     from public.model_configs m left join public.provider_configs p on p.key=m.provider_key
     left join lateral (select r.id,r.key_id, rp.base_url, k.secret like 'enc1:%' as sealed from public.model_routes r
         join public.provider_configs rp on rp.key=r.provider_key
         join public.provider_keys k on k.id=r.key_id and k.provider_id=rp.id
         where r.model_key=m.model_key and (coalesce(p.base_url,'') not like 'https:%' or rp.key=m.provider_key) and r.enabled and rp.enabled and k.enabled
           and rp.base_url is not null order by r.priority,r.created_at,r.id limit 1) active on true
     left join public.app_settings proof on proof.key='image_access:'||m.model_key
     left join public.app_settings settings on settings.key='route_inputs:'||active.id::text
     left join public.app_settings refs on refs.key='image_refs:'||active.id::text||':'||coalesce(m.upstream_model,m.model_key)`,
  );
  const templates = new Map((await studioTemplates()).map(t=>[t.id,t]));
  const configs = new Map(rows.map((row) => [row.model_key, row]));
  return new Map([...new Set([...Object.keys(MODELS), ...configs.keys()])].filter(Boolean).map((key) => {
    const row = configs.get(key);
    const builtin: ModelDef | undefined = Object.hasOwn(MODELS, key) ? MODELS[key as keyof typeof MODELS] : undefined;
    const type = builtin?.type ?? (row?.type === "image" || row?.type === "video" ? row.type : null);
    const unit = row?.unit === "张" || row?.unit === "秒" ? row.unit : builtin ? (builtin.unit === "image" ? "张" : "秒") : null;
    const credits = row?.credits_per_unit ?? builtin?.creditsPerUnit ?? null;
    const params = row?.params ?? null;
    const valid = type !== null && unit === (type === "image" ? "张" : "秒") &&
      credits !== null && Number.isInteger(credits) && credits >= 0;
    const option = (value: string) => ({ options: [value], default: value });
    let def: ModelDef | null = null;
    if (valid && type && credits !== null) {
      def = {
        ...(builtin ?? { label: key, tagline: "", provider: "fal", logo: "openai", falSlug: "", supportsImageInput: false }),
        label: row?.label ?? builtin?.label ?? key,
        tagline: row?.description ?? builtin?.tagline ?? "",
        type, unit: type === "image" ? "image" : "second", creditsPerUnit: credits,
      };
      if (!builtin && type === "image") def.imageParams = {
        maxBatch: params?.count ?? 1, maxRefImages: 0,
        ...(params?.aspect_ratio ? { aspectRatio: option(params.aspect_ratio) } : {}),
        ...(params?.resolution ? { resolution: option(params.resolution) } : {}),
      };
      if (!builtin && type === "video") def.videoParams = {
        durations: [params?.seconds ?? 5], defaultDuration: params?.seconds ?? 5, audioToggle: false, refRoles: [],
        ...(params?.resolution ? { resolution: option(params.resolution) } : {}),
      };
    }
    // Input support belongs to the selected upstream route, never to the UI template.
    const upstream = row?.upstream_model && Object.hasOwn(MODELS,row.upstream_model)
      ? MODELS[row.upstream_model as keyof typeof MODELS] as ModelDef : row?.upstream_model ? undefined : builtin;
    if (def?.videoParams) {
      const spec = upstream?.videoParams;
      const roles = row?.input_roles ?? spec?.refRoles.filter(role => role !== "start" && role !== "end") ?? [];
      def.videoParams = { ...def.videoParams, refRoles: roles.filter((role): role is import("@/lib/models").RefRole =>
        role === "start" || role === "end" || role === "reference" || role === "element"),
        maxReferenceImages: spec?.maxReferenceImages ?? (roles.includes("reference") ? 1 : 0) };
      def.supportsImageInput = roles.length > 0;
    }
    const approval = approvalFor(key);
    const access = row?.access;
    const bound = access && access.keyId===row.active_key && access.routeId===row.route_id &&
      access.baseUrl===row.base_url && access.upstream===row.upstream_model;
    const channel = bound ? imagePolicy(row.base_url,access.protocol,access.approval) : undefined;
    const cap=channel && access?.protocol && type && supportsType(channel.protocol,type)
      ? readCapability(access.capability,ceiling(type,channel.protocol,channel.maxReferences)) : undefined;
    const testOnly=!!(bound && access.trial && access.permission!=="denied" && channel?.trialAccountId);
    const managed = bound && (testOnly || (!access.trial && access.permission==="verified" && (!access.protocol || !!cap))) ? channel : undefined;
    const boundary=cap??(access?.protocol&&type ? ceiling(type,access.protocol,channel?.maxReferences??0) : undefined);
    if(def?.videoParams && boundary){
      const roles=boundary.roles.filter(r=>row?.input_roles?.includes(r)) as import("../models").RefRole[];
      const refs=Math.min(row?.image_limit??0,boundary.maxReferences);
      def.videoParams={...def.videoParams,refRoles:roles,maxReferenceImages:roles.includes("reference")?refs:0};
      def.supportsImageInput=roles.length>0;
    }
    // A pending exception is only possible via an explicit, account-scoped server approval.
    const privateTrial = bound && access.permission==="pending" && approval && !approval.allowProbe &&
      approval.baseUrl===row.base_url && approval.upstreamModel===row.upstream_model && approval.providerKey===row.provider_key;
    const policy = approval ?? (managed?.protocol==="openai-images" ? managed : undefined);
    // An explicit limit belongs to this binding and upstream model only.
    if (def?.imageParams && !def.upscaler) {
      const declared = row?.image_limit ?? (policy ? 0 : builtin && !row?.upstream_model ? builtin.imageParams?.maxRefImages ?? 0 : 0);
      const limit = Math.min(declared, boundary?.maxReferences ?? policy?.maxReferences ?? managed?.maxReferences ?? (access ? 0 : 16));
      def.imageParams = {...def.imageParams, maxRefImages:limit};
      def.supportsImageInput = limit > 0;
    }
    const template = templates.get(row?.beat_template ?? "");
    const limits = templateLimits(row?.param_limits ?? null, template);
    const effectiveLimits = boundary ? narrowLimits(limits,boundary) : policy ? {
      aspect_ratio: ["1:1","3:2","2:3"].filter(v=>!limits?.aspect_ratio || limits.aspect_ratio.includes(v)),
      resolution: ["1K"].filter(v=>!limits?.resolution || limits.resolution.includes(v)),
      count: [1].filter(v=>!limits?.count || limits.count.includes(v)),
    } : limits;
    const compatible = (!policy && !boundary) || Object.values(effectiveLimits ?? {}).every(values=>values.length > 0);
    return [key, {
      templateBase: template?.base, effectiveLimits,
      route_id: row?.route_id,
      model_key: key, label: row?.label ?? builtin?.label ?? key, description: row?.description ?? builtin?.tagline ?? "",
      type, unit, credits_per_unit: row?.credits_per_unit ?? null, effective_credits: credits,
      provider_key: row?.provider_key ?? null, base_url: row?.base_url ?? null,
      access, managedVerified:!!managed, privateTrial:!!privateTrial||testOnly, boundary, compatible,
      trialAvailable:!!channel?.trialAccountId && !!access?.protocol,trialAccount:testOnly?channel?.trialAccountId:undefined,routeRoles:row?.input_roles??[],
      configuredReferences:row?.image_limit??0,
      route_available: compatible && !!row?.route_available && ((!access && !row.sealed) || !!managed || !!privateTrial),
      upstream_model: row?.upstream_model ?? null, params, param_limits: row?.param_limits ?? null, beat_template: row?.beat_template ?? null,
      archived: row?.archived ?? false, enabled: (row?.enabled ?? true) && valid && compatible,
      sort_order: row?.sort_order ?? 100, builtin: Boolean(builtin), beatTemplateAvailable: Boolean(builtin) && beatTemplates.has(key), def,
    }] as const;
  }));
}
