import {parameterOptions, type ParameterKey,type ParameterLimits} from "./model-param-limits";

export const protocols = {
  "openai-images":"OpenAI 兼容图片 · /v1",
  "gemini-images":"Gemini 图片 · Google 标准鉴权",
  "gemini-bearer":"Gemini 图片 · 中转站 Bearer 鉴权",
  "xai-video":"Grok 兼容视频 · 异步 /v1",
  "local-mock":"本机模拟 · 图片与视频",
};
export type Protocol=keyof typeof protocols;
export const vendors=["Google Gemini","OpenAI","字节","xAI","其他"];
export type MediaType="image"|"video";
export type Capability={type:MediaType; limits:ParameterLimits; maxReferences:number; roles:string[]};
export type Channel={needsApproval?:boolean;approval?:import("./local/image-policy").ImagePolicy;supplier:string;vendor:string;protocol:Protocol};
export const geminiProtocol=(p?:Protocol)=>p==="gemini-images"||p==="gemini-bearer";
export function supportsType(protocol:Protocol,type:MediaType){
  return protocol==="local-mock" || (protocol==="xai-video"?type==="video":type==="image");
}
// Protocol ceilings are NOT model permissions. Intersect with provider evidence.
export function ceiling(type:MediaType,protocol:Protocol,maxReferences:number):Capability {
  const limits=parameterOptions(type);
  let roles:string[]=[];
  if(protocol==="openai-images") Object.assign(limits,{resolution:["1K"],aspect_ratio:["1:1","2:3","3:2"]});
  if(geminiProtocol(protocol)) Object.assign(limits,{resolution:["1K","2K","4K","8K"],aspect_ratio:["1:1","2:3","3:2","3:4","4:3","4:5","5:4","9:16","16:9","21:9"]});
  if(type==="image") limits.count=[1];
  if(protocol==="xai-video"){
    Object.assign(limits,{resolution:["480p","720p","1080p"],aspect_ratio:["16:9","9:16","1:1","4:3","3:4","3:2","2:3"]});
    maxReferences=0;
  }
  if(protocol==="local-mock" && type==="video") roles=["start","end","reference"];
  return {type,limits,roles,maxReferences};
}
// A single paid trial proves only its exact output combination. Never infer other sizes or inputs.
export function testedCapability(type:MediaType,params:Record<string,unknown>):Capability|undefined {
  if(typeof params.aspect_ratio!=="string"||typeof params.resolution!=="string")return;
  const units=type==="image"?params.count??1:params.seconds;
  if(typeof units!=="number"||!Number.isInteger(units)||units<1)return;
  return {type,roles:[],maxReferences:0,limits:{aspect_ratio:[params.aspect_ratio],resolution:[params.resolution],
    ...(type==="image"?{count:[units]}:{seconds:[units]})}};
}
export function narrowLimits(limits:ParameterLimits|undefined|null,cap:Capability) {
  const result:ParameterLimits={};
  for(const key of Object.keys(cap.limits) as ParameterKey[]){
    const chosen=limits?.[key];
    result[key]=cap.limits[key]!.filter(v=>!chosen || chosen.includes(v));
  }
  return result;
}
export function readCapability(value:unknown,cap:Capability):Capability|undefined{
  if(!value || typeof value!=="object")return;
  const raw=value as Partial<Capability>;
  if(raw.type!==cap.type||!raw.limits)return;
  for(const key of Object.keys(cap.limits) as ParameterKey[])if(!Array.isArray(raw.limits[key]))return;
  const limits=narrowLimits(raw.limits,cap);
  if(Object.values(limits).some(v=>!v.length))return;
  const roles=cap.roles.filter(r=>Array.isArray(raw.roles)&&raw.roles.includes(r));
  return {type:cap.type,limits,roles:roles.filter(r=>r!=="end"||roles.includes("start")),
    maxReferences:Number.isInteger(raw.maxReferences)?Math.max(0,Math.min(raw.maxReferences!,cap.maxReferences)):0};
}