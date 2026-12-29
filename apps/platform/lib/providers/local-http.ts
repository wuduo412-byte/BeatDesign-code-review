import {geminiProtocol} from "../channel-capabilities";
import {openCredential} from "@/lib/local/connection-secret";
import {imagePolicy} from "@/lib/local/image-policy";
import {pollVideo,submitVideo} from "./channel-video";
import {submitTokenFreeImage} from "./tokenfree-image";
import { submitApprovedImage, approvalFor,reference,approvedRoute } from "./approved-images";
import { getDb } from "@/lib/local/pg";
import type { GenInput, GenStatusResult, GenSubmitResult, Provider } from "./types";

const ROUTE_PREFIX = "local-http:";
type JobRoute = { baseUrl: string; tag: string; keyId: string; requestId: string; credentialVersion?:string; videoModel?:string };
type Credential = { id: string; secret: string };
type SelectedRoute = Credential & {
  provider_key: string;
  base_url: string | null;
  key_short: string;
  legacy: boolean;
};
type Probe = {
  signal: AbortSignal;
  onSelection: (route: { provider: string; keyId: string; keyShort: string }) => void;
};

function redactError(text: string, secret: string) {
  return (secret ? text.split(secret).join("[redacted]") : text).slice(0, 300);
}

export function isLocalProviderUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)
      && Boolean(url.port) && !url.username && !url.password && !url.search && !url.hash;
  } catch {
    return false;
  }
}

export function readLocalJobRoute(value: string | null | undefined): JobRoute | null {
  if (!value?.startsWith(ROUTE_PREFIX)) return null;
  const route = JSON.parse(value.slice(ROUTE_PREFIX.length)) as JobRoute;
  if (route.videoModel ? !route.baseUrl.startsWith("https://") : !isLocalProviderUrl(route.baseUrl)) throw new Error("Invalid local provider job endpoint");
  return route;
}

export class LocalHttpProvider implements Provider {
  constructor(private baseUrl: string | null, private type: "image" | "video", private tag: string, private upstreamModel?: string | null, private expectedRoute?: string | null, private accountId?: string) {}

  async submit(input: GenInput, probe?: Probe): Promise<GenSubmitResult> {
    const db = await getDb();
    const { rows: [key] } = await db.query<SelectedRoute>(
      `with bound as (
         select * from public.model_routes where model_key = $1
       ), active as (
         select k.id, k.secret, p.key as provider_key, p.base_url, false as legacy
         from bound r
         join public.provider_configs p on p.key = r.provider_key
         join public.provider_keys k on k.id = r.key_id and k.provider_id = p.id
         where r.enabled and p.enabled and k.enabled and ($3::text is null or r.id::text=$3)
         order by r.priority, r.created_at, r.id limit 1
       ), legacy as (
         select k.id, k.secret, p.key as provider_key, p.base_url, true as legacy
         from public.provider_keys k
         join public.provider_configs p on p.id = k.provider_id
         where $3::text is null and not exists (select 1 from bound) and p.key = $2 and p.enabled and k.enabled
         order by k.created_at, k.id limit 1
       )
       select picked.*, case when length(secret) > 10
         then left(secret, 6) || '…' || right(secret, 4) else '••••' end as key_short
       from (select * from active union all select * from legacy) picked`,
      [input.model, this.tag, this.expectedRoute ?? null],
    );
    // An explicitly configured but unavailable route must never use another key.
    if (!key) {
      if (!this.baseUrl) throw new Error("Configured local provider is unavailable");
      throw new Error("No enabled key for the selected provider");
    }
    if (key.legacy) console.warn("[local-provider] legacy key fallback", { model: input.model, provider: this.tag });
    const baseUrl = key.base_url;
    const tag = key.provider_key;
    let verified=false;let approval:import("../local/image-policy").ImagePolicy|undefined;
    {
      const {resolveModels}=await import("@/lib/local/model-registry");
      const current=(await resolveModels()).get(input.model);
      if(current?.access){
        if(probe || !approvedRoute(current,this.accountId) || !current.enabled || current.archived || current.type!==input.type || !current.route_available || current.route_id!==this.expectedRoute || current.access.keyId!==key.id ||
          current.upstream_model!==this.upstreamModel || current.provider_key!==tag || current.base_url!==baseUrl)
          throw new Error("渠道或权限已变化，请重新选择模型");
        verified=current.managedVerified;approval=current.access.approval;
        if(verified && baseUrl && this.upstreamModel && current.access.protocol==="xai-video"){
          const requestId=await submitVideo(baseUrl,this.upstreamModel,openCredential(key.secret,baseUrl),input,approval);
          const route:JobRoute={baseUrl,tag,keyId:key.id,requestId,videoModel:this.upstreamModel,credentialVersion:current.access.credentialVersion??"initial"};
          return {status:"processing",providerRequestId:ROUTE_PREFIX+JSON.stringify(route)};
        }
        if(verified && baseUrl && this.upstreamModel && geminiProtocol(current.access.protocol)){
          const parts=await Promise.all((input.inputImages??[]).map(async ref=>{
            const {file}=await reference(ref.url);
            return {inlineData:{data:Buffer.from(await file.arrayBuffer()).toString("base64"),mimeType:file.type}};
          }));
          return submitTokenFreeImage(input,baseUrl,this.upstreamModel,openCredential(key.secret,baseUrl),parts,current.access.protocol==="gemini-bearer",imagePolicy(baseUrl,current.access.protocol,approval)?.downloadOrigins);
        }
      } else if(key.secret.startsWith("enc1:")) throw new Error("请通过生图连接验证模型权限");
    }
    key.secret=openCredential(key.secret,baseUrl??"");
    if (baseUrl?.startsWith("https:") || approvalFor(input.model)) {
      if (!this.expectedRoute || key.legacy || tag !== this.tag || baseUrl !== this.baseUrl || !baseUrl || !this.upstreamModel)
        throw new Error("图片线路已变更，请重新选择模型");
      probe?.onSelection({ provider:tag, keyId:key.id, keyShort:key.key_short });
      return submitApprovedImage(input, baseUrl, tag, this.upstreamModel, key.secret, this.accountId, probe?.signal,verified,approval);
    }
    if (!baseUrl || !isLocalProviderUrl(baseUrl)) throw new Error("Local providers require a local HTTP endpoint");
    probe?.onSelection({ provider: tag, keyId: key.id, keyShort: key.key_short });

    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/submit`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-provider": tag, authorization: `Bearer ${key.secret}` },
      body: JSON.stringify({
        model: this.upstreamModel ?? input.model,
        type: this.type,
        prompt: input.prompt,
        params: input.params ?? {},
        provider: tag,
        refs: (input.inputImages ?? []).map(({ url, role, kind }) => ({ url, role, kind })),
      }),
      redirect: "error",
      signal: probe ? AbortSignal.any([AbortSignal.timeout(15000), probe.signal]) : AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const reason = `Local provider submit failed (${res.status})`;
      throw new Error(probe ? redactError(await res.text(), key.secret) || reason : reason);
    }
    const result = (await res.json()) as GenSubmitResult;
    if (probe && result.error) result.error = redactError(result.error, key.secret);
    if (result.status === "processing") {
      if (!result.providerRequestId) throw new Error("Local provider did not return a job reference");
      const route: JobRoute = {
        baseUrl,
        tag,
        keyId: key.id,
        requestId: result.providerRequestId,
      };
      result.providerRequestId = ROUTE_PREFIX + JSON.stringify(route);
    }
    return result;
  }

  async status(value: string, probeSignal?: AbortSignal): Promise<GenStatusResult> {
    const route = readLocalJobRoute(value);
    if (!route) return { status: "failed", error: "Local provider job reference is missing" };
    const db = await getDb();
    const { rows: [key] } = await db.query<Credential>(
      "select id, secret from public.provider_keys where id = $1",
      [route.keyId],
    );
    if (!key) return { status: "failed", error: "The key used to submit this job was deleted" };
    key.secret=openCredential(key.secret,route.baseUrl);
    if(route.videoModel){
      const record=await db.query<{approval?:import("../local/image-policy").ImagePolicy}>("select value::jsonb->'approval' as approval from app_settings where key=$1",["channel:"+route.keyId]);
      return pollVideo(route.baseUrl,route.requestId,key.secret,route.videoModel,record.rows[0]?.approval);
    }
    const res = await fetch(`${route.baseUrl.replace(/\/$/, "")}/status?requestId=${encodeURIComponent(route.requestId)}`, {
      headers: { authorization: `Bearer ${key.secret}`, "x-provider": route.tag },
      redirect: "error",
      signal: probeSignal ? AbortSignal.any([AbortSignal.timeout(15000), probeSignal]) : AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      const reason = `Local provider status failed (${res.status})`;
      throw new Error(probeSignal ? redactError(await res.text(), key.secret) || reason : reason);
    }
    const result = (await res.json()) as GenStatusResult;
    if (probeSignal && result.error) result.error = redactError(result.error, key.secret);
    return result;
  }
}
