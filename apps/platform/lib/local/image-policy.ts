import {readFileSync,existsSync} from "node:fs";
import {DATA_DIR} from "./pg";
import {geminiProtocol,type Capability,type Protocol} from "../channel-capabilities";

// Only operator-approved, non-billing GET paths. A directory is never a permission check.
export type ImagePolicy = {
  baseUrl: string; protocol: Protocol; trialAccountId?:string; downloadOrigins?:string[]; capabilities?:Record<string,Capability>;
  listPath?: string; permissionPath?: string; maxReferences: number;
};
export type ImageAccess = {
  approval?:ImagePolicy; rates?:Record<string,{credits:number;cost:number;width?:number;height?:number}>;
  protocol?:Protocol; capability?:Capability; trial?:boolean; vendor: string; routeId: string; keyId: string; baseUrl: string; upstream: string;
  permission: "pending" | "verified" | "denied"; detail: string; credentialVersion?:string; real?: boolean; tested?:Capability; lastIssue?: string;
};
export function imagePolicy(url?: string | null,protocol?:Protocol,approved?:ImagePolicy): ImagePolicy | undefined {
  if (!url) return;
  try {
    const u = new URL(url);
    const policies = JSON.parse(process.env.IMAGE_CONNECTION_POLICIES ?? "[]");
    if(approved)policies.unshift(approved);
    const file=DATA_DIR+".channels.json";
    if(existsSync(file))policies.push(...JSON.parse(readFileSync(file,"utf8")));
    const rule:ImagePolicy|undefined = policies.find((p: ImagePolicy) => p.baseUrl === url && (!protocol||protocol===p.protocol));
    if (!rule || !(rule.protocol === "local-mock" && u.origin === url && u.hostname === "127.0.0.1" && u.protocol === "http:" ||
        ["openai-images","xai-video"].includes(rule.protocol) && u.protocol === "https:" && url === u.origin + "/v1" ||
        geminiProtocol(rule.protocol) && u.protocol==="https:" && url===u.origin)) return;
    const path = (s: unknown) => typeof s === "string" && /^\/[a-zA-Z0-9_-]+(\/[a-zA-Z0-9_-]+)*$/.test(s) ? s : undefined;
    return {baseUrl:url,protocol:rule.protocol,trialAccountId:typeof rule.trialAccountId==="string"?rule.trialAccountId:undefined,
      capabilities:rule.capabilities,downloadOrigins:Array.isArray(rule.downloadOrigins)?rule.downloadOrigins.filter(x=>typeof x==="string"&&URL.canParse(x)&&new URL(x).origin===x&&x.startsWith("https://")):[],listPath:path(rule.listPath),permissionPath:path(rule.permissionPath),
      maxReferences:Number.isInteger(rule.maxReferences) && rule.maxReferences >= 0 && rule.maxReferences <= 16 ? rule.maxReferences : 0};
  } catch { return; }
}

export const validImageId = (s: unknown): s is string => typeof s === "string" &&
  /^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,155}$/.test(s) && !s.includes("..") && !s.includes("://");

export async function readDirectory(base: string, secret: string, model?: string,protocol?:Protocol,approval?:ImagePolicy) {
  const policy=imagePolicy(base,protocol,approval);
  const path=model ? policy?.permissionPath : policy?.listPath;
  const pending=(detail:string)=>({permission:"pending" as const,detail,models:[] as string[]});
  const denied=(detail:string)=>({permission:"denied" as const,detail,models:[] as string[]});
  if (!path) return pending(!policy ? "尚未配置兼容的安全协议，未向该地址发送密钥" :
    model ? "无可靠的免费权限查询，等待授权实测" : "无可用名单，请手动填写模型 ID");
  try {
    const url=new URL(base+path);
    if(model) url.searchParams.set("model",model);
    const request=policy?.protocol==="local-mock"?fetch:(await import("./channel-network")).channelFetch;
    const response=await request(url,{headers:protocol==="gemini-images"?{"x-goog-api-key":secret}:{Authorization:"Bearer "+secret}, signal:AbortSignal.timeout(8000),cache:"no-store",redirect:"manual"});
    if(response.status===401) return denied("Key 无效或已失效");
    if(response.status===403) return denied("模型或分组无权限");
    if(response.status>=500 || response.status===429) return pending("网络错误或站点繁忙，请稍后重试");
    if(!response.ok) return pending("接口不兼容或返回重定向，未继续请求");
    const data=await response.json().catch(()=>null);
    if(!model && geminiProtocol(protocol) && Array.isArray(data?.models))
      data.data=data.models.filter((m:{supportedGenerationMethods?:string[]})=>m?.supportedGenerationMethods?.includes("generateContent"))
        .map((m:{name:string})=>({id:String(m.name).replace(/^models\//,""),vendor:"google"}));
    if(model && !data?.error && data?.model===model && typeof data.authorized==="boolean" && !Array.isArray(data.data)) {
      return data.authorized ? {permission:"verified" as const,detail:"权限已验证",capabilities:data.capabilities as unknown,models:[] as string[]} : denied("模型或分组无权限");
    }
    if (!Array.isArray(data?.data)) return pending("接口不兼容，无法核实返回格式");
    if(model) return pending("只有公共名单，不能证明此 Key 有权限");
    const vendors:Record<string,string>=Object.create(null);
    for(const m of data.data) {
      if(!validImageId(m?.id) || m.id.includes(secret) || /^sk-/i.test(m.id)) continue;
      const owner=String(m.owned_by??m.vendor??"").trim().toLowerCase();
      if(["google","gemini","openai","xai","bytedance"].includes(owner))
        vendors[m.id]=owner==="openai"?"OpenAI":owner==="xai"?"xAI":owner==="bytedance"?"字节":"Google Gemini";
    }
    const models:string[]=data.data.map((m:{id?:unknown})=>m?.id)
      .filter((id: unknown)=>validImageId(id) && !id.includes(secret) && !/^sk-/i.test(id)).slice(0,1000);
    return {...pending("已读取名单，仍需单独验证权限"),models:[...new Set(models)],vendors};
  } catch { return pending("网络错误，连接失败或超时"); }
}