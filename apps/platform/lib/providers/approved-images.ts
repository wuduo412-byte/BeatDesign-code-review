import {channelFetch} from "../local/channel-network";
import {imagePolicy} from "@/lib/local/image-policy";
import { submitTokenFreeImage } from "./tokenfree-image";
import type { GenInput, GenParams, GenSubmitResult } from "./types";
import { LocalStorageBucket, verifyMediaSignature } from "@/lib/local/storage";

// Server-side approval is independent of the editable site list. No default endpoint.
type Approval = {
  baseUrl: string; providerKey: string; modelKey: string; upstreamModel: string;
  accountId: string; maxReferences: number; allowProbe?: boolean;
  protocol?: "tokenfree-gemini";
};

function approvals(): Approval[] {
  try {
    const rows = JSON.parse(process.env.APPROVED_IMAGE_ROUTES || "[]");
    if (!Array.isArray(rows)) return [];
    return rows.filter((row: Approval) => {
      const u = new URL(row.baseUrl);
      return u.protocol === "https:" && (row.protocol === "tokenfree-gemini"
        ? row.baseUrl === "https://creative.tokenfree.dev" && row.upstreamModel === "gemini-3.1-flash-image" && row.maxReferences === 0 && !row.allowProbe
        : row.protocol === undefined && row.baseUrl === u.origin + "/v1") &&
        [row.modelKey, row.upstreamModel, row.providerKey, row.accountId].every(s => typeof s === "string" && !!s.trim()) &&
        Number.isInteger(row.maxReferences) && row.maxReferences >= 0 && row.maxReferences <= 16;
    });
  } catch { return []; }
}

export function approvedSite(value: string) {
  return approvals().some(r => r.baseUrl === value.replace(/\/$/, ""));
}

export function approvalFor(key: string) {
  return approvals().find(r => r.modelKey === key);
}

export function approvedRoute(entry: { trialAccount?:string;access?:{approval?:import("../local/image-policy").ImagePolicy;trial?:boolean;protocol?:import("../channel-capabilities").Protocol}|null;managedVerified?:boolean; model_key: string; provider_key: string | null; base_url: string | null;
  upstream_model: string | null; type: string | null; builtin: boolean }, accountId?: string, probe = false) {
  const rule = approvalFor(entry.model_key);
  if((entry.access?.trial && !entry.trialAccount) || (entry.trialAccount && entry.trialAccount!==accountId))return false;
  if (!rule && entry.managedVerified) {
    const channel=imagePolicy(entry.base_url,entry.access?.protocol,entry.access?.approval);
    return !probe && !!channel && (channel.protocol==="local-mock" || entry.type===(channel.protocol==="xai-video"?"video":"image"));
  }
  if (!rule && !entry.base_url?.startsWith("https:")) return !entry.access;
  return !!rule && !entry.builtin && entry.type === "image" && rule.baseUrl === entry.base_url?.replace(/\/$/, "") &&
    rule.upstreamModel === entry.upstream_model && rule.providerKey === entry.provider_key &&
    (probe ? rule.allowProbe === true : rule.accountId === accountId);
}

const sizes = new Map([["auto","auto"], ["1:1","1024x1024"], ["3:2","1536x1024"], ["2:3","1024x1536"]]);
export function supportedImageParams(params: GenParams) {
  return sizes.has(params.aspect_ratio ?? "1:1") && (!params.resolution || params.resolution.toUpperCase() === "1K")
    && (params.count ?? 1) === 1 && !params.image_size && !params.quality;
}

export async function reference(url: string) {
  // Use the signed storage object directly. Never dereference provider-supplied URLs.
  if (!url.startsWith("/api/local-media?")) throw new Error("参考图未保存到本地存储");
  const q = new URLSearchParams(url.slice(url.indexOf("?")+1));
  const path = q.get("path") ?? "";
  const ext = path.split(".").pop();
  if (q.get("bucket") !== "generations" || !verifyMediaSignature("generations",path,q.get("exp") ?? "",q.get("sig") ?? "") ||
      !ext || !["png","jpg","webp"].includes(ext)) throw new Error("参考图签名或格式无效");
  const {data} = await new LocalStorageBucket("generations", {admin:true,userId:null}).download(path);
  if (!data) throw new Error("参考图读取失败");
  return { file: data.slice(0,data.size,"image/"+(ext === "jpg" ? "jpeg" : ext)), ext };
}

// Synchronous image routes. No redirect, polling or provider fallback.
export async function submitApprovedImage(input: GenInput, baseUrl: string, tag: string, model: string,
  secret: string, accountId?: string, probe?: AbortSignal, managedVerified=false,approval?:import("../local/image-policy").ImagePolicy): Promise<GenSubmitResult> {
  const refs = input.inputImages ?? [];
  const rule = approvalFor(input.model) ?? (managedVerified ? imagePolicy(baseUrl,"openai-images",approval) : undefined);
  if (!rule || !approvedRoute({managedVerified,access:{approval},model_key:input.model,provider_key:tag,base_url:baseUrl,
    upstream_model:model,type:input.type,builtin:false}, accountId, !!probe) ||
    !supportedImageParams(input.params) || refs.length > rule.maxReferences ||
    refs.some(r=>r.role !== "reference" || r.kind !== "image")) throw new Error("图片线路或请求参数未经批准");
  if (rule.protocol === "tokenfree-gemini") return submitTokenFreeImage(input, rule.baseUrl, model, secret);
  const payload = { model, prompt:input.prompt, size:sizes.get(input.params.aspect_ratio ?? "1:1")!, output_format:"png" };
  const headers: Record<string,string> = {authorization:"Bearer "+secret};
  let body: string | FormData;
  if (refs.length) {
    const form = new FormData();
    for (const [k,v] of Object.entries(payload)) form.set(k,v);
    for (const [i,ref] of refs.entries()) {
      const {file,ext} = await reference(ref.url);
      form.append("image[]",file,"reference-"+i+"."+ext);
    }
    body = form;
  } else {
    headers["content-type"] = "application/json";
    body = JSON.stringify(payload);
  }
  const res = await channelFetch(rule.baseUrl+"/images/"+(refs.length ? "edits" : "generations"), {
    method:"POST", headers, body, redirect:"error", signal:probe ?? AbortSignal.timeout(120000),
  }).catch(()=>{ throw new Error("图片上游连接失败、超时或返回重定向，未自动重试"); });
  // Do not persist arbitrary error bodies: some upstreams echo authorization.
  if (res.status===401) throw new Error("图片线路 Key 无效（HTTP 401）");
  if (res.status===403) throw new Error("模型或分组无权限（HTTP 403）");
  if ([400,404,405,415,422].includes(res.status)) throw new Error("图片接口或参数不兼容（HTTP "+res.status+"）");
  if (!res.ok) throw new Error("图片上游请求失败（HTTP "+res.status+"）");
  const result = await res.json().catch(()=>null);
  const encoded = result?.data?.[0]?.b64_json;
  if (result?.error || typeof encoded !== "string" || encoded.length > 48*1024*1024 ||
      !encoded.startsWith("iVBORw0KGgo") || !/^[a-zA-Z0-9+/]+=*$/.test(encoded) ||
      !Buffer.from(encoded,"base64").subarray(-8).equals(Buffer.from("49454e44ae426082","hex")))
    throw new Error("图片上游未返回有效的 PNG 结果");
  return {status:"succeeded",outputUrl:"data:image/png;base64,"+encoded};
}
