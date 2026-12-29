import {geminiProtocol,vendors,protocols,ceiling,readCapability,supportsType,type Channel,type Protocol} from "@/lib/channel-capabilities";
import type {Transaction} from "@electric-sql/pglite";
import {randomUUID} from "node:crypto";
import {getDb} from "@/lib/local/pg";
import {requireAdmin} from "@/lib/local/admin-api";
import {writeAdminAudit} from "@/lib/local/admin-audit";
import {bindKeyRoute} from "@/lib/local/model-upstream";
import {resolveModels} from "@/lib/local/model-registry";
import {studioTemplates} from "@/lib/local/studio-templates";
import {openCredential,sealCredential} from "@/lib/local/connection-secret";
import {imagePolicy,readDirectory,validImageId,type ImageAccess} from "@/lib/local/image-policy";

export const runtime="nodejs";
class InputError extends Error {}
type Connection={channel:Channel|null;id:string; key:string; name:string; base_url:string; enabled:boolean; secret:string; key_id:string};
type Assignment={model_key:string; route_id:string; upstream:string; access:ImageAccess|null; type:string};
type Query=Pick<Transaction,"query">;

function credential(raw:unknown) {
  if(typeof raw!=="string" || !/^[!-~]{6,4096}$/.test(raw.trim())) throw new InputError("请填写有效的 API Key");
  return raw.trim();
}
async function connection(db:Query,id:string) {
  const row=(await db.query<Connection>(
    "select p.id,p.key,p.name,p.enabled,p.base_url,k.secret,k.id as key_id,s.value::jsonb as channel from provider_configs p join provider_keys k on k.provider_id=p.id left join app_settings s on s.key='channel:'||k.id::text where k.id::text=$1 and p.enabled and k.enabled",[id])).rows[0];
  if(!row?.base_url) throw new InputError("连接不存在或已停用");
  return row;
}
async function assignments(db:Query,id:string) {
  return (await db.query<Assignment>(
    "select r.id as route_id,r.model_key,coalesce(m.upstream_model,m.model_key) as upstream,m.type,s.value::jsonb as access from model_routes r join model_configs m on r.model_key=m.model_key left join app_settings s on s.key='image_access:'||r.model_key where r.key_id=$1 order by r.id",[id])).rows;
}
async function saveAccess(tx:Transaction,key:string,access:ImageAccess) {
  await tx.query("insert into app_settings(key,value) values ($1,$2) on conflict(key) do update set value=excluded.value,updated_at=now()",["image_access:"+key,JSON.stringify(access)]);
}
function address(value:unknown) {
  const u=typeof value==="string" && URL.canParse(value) ? new URL(value) : null;
  if(!u || u.username || u.password || u.search || u.hash || u.href.length>500) throw new InputError("请填写不含凭证和查询参数的站点地址");
  const base=u.href.replace(/\/+$/,"");
  if(u.protocol!=="https:" && imagePolicy(base)?.protocol!=="local-mock") throw new InputError("请选择 HTTPS 站点或已批准的本地模拟地址");
  return base;
}
async function ensureUnique(tx:Transaction,base:string,secret:string) {
  const rows=await tx.query<{secret:string}>("select k.secret from provider_keys k join provider_configs p on p.id=k.provider_id where p.base_url=$1",[base]);
  if(rows.rows.some(k=>openCredential(k.secret,base)===secret)) throw new InputError("该站点已保存这把 Key，请选择已有连接");
}

function metadata(body:Record<string,unknown>,base:string):Channel{
  const protocol=body.protocol as Protocol;
  const supplier=String(body.supplier??"").trim();
  const vendor=String(body.vendor);
  if(!supplier||supplier.length>80||!vendors.includes(vendor))throw new InputError("请填写供应商名称并选择厂商");
  if(!Object.hasOwn(protocols,protocol)) throw new InputError("接口尚未适配，请选择已支持的接口类型");
  if(protocol==="local-mock" && !imagePolicy(base,protocol)) throw new InputError("仅可使用已批准的本机模拟地址");
  if(protocol!=="local-mock" && (!base.startsWith("https://") || (geminiProtocol(protocol)?base!==new URL(base).origin:base!==new URL(base).origin+"/v1")))
    throw new InputError(geminiProtocol(protocol)?"请填写 HTTPS 根地址，不含路径":"该接口需要 HTTPS 地址并以 /v1 结尾");
  return {supplier,vendor,protocol};
}
async function saveChannel(tx:Transaction,keyId:string,channel:Channel){
  await tx.query("insert into app_settings(key,value) values ($1,$2) on conflict(key) do update set value=excluded.value,updated_at=now()",["channel:"+keyId,JSON.stringify(channel)]);
}
export async function POST(request:Request) {
  const guard=await requireAdmin();
  if(guard.error) return guard.error;
  const db=await getDb();
  const body=await request.json().catch(()=>null);
  if(!body) return Response.json({error:"请求格式错误"},{status:400});
  const {action,keyId}=body;
  const audit=(id:string,after:unknown)=>writeAdminAudit(guard.user,{action:"image_"+action,targetType:"connection",targetId:id,before:null,after});
  try {
    if(action==="create") {
      const secret=credential(body.secret), base=address(body.baseUrl);
      const name=typeof body.name==="string"?body.name.trim():"";
      if(!name || name.length>80 || name.includes(secret) || base.includes(secret)) throw new InputError("请填写独立的连接名称和地址，勿包含密钥");
      const channel=metadata(body,base);
      if(channel.supplier.includes(secret))throw new InputError("请勿将凭证填入名称");
      const id=await db.transaction(async tx=>{
        await ensureUnique(tx,base,secret);
        const station=(await tx.query<{id:string}>("insert into provider_configs(key,name,base_url,enabled,priority) values ($1,$2,$3,true,100) returning id",["img-"+randomUUID(),name,base])).rows[0];
        const created=(await tx.query<{id:string}>("insert into provider_keys(provider_id,secret,label,enabled) values($1,$2,'渠道密钥',true) returning id",[station.id,sealCredential(secret,base)])).rows[0].id;
        await saveChannel(tx,created,{...channel,needsApproval:true});return created;
      });
      await audit(id,{name,channel});
      return Response.json({keyId:id,message:"连接已保存，尚未验证"});
    }
    const site=await connection(db,keyId);
    const before=await assignments(db,keyId);
    const protocol=site.channel?.protocol??imagePolicy(site.base_url)?.protocol;
    const rule=imagePolicy(site.base_url,protocol,site.channel?.approval);
    const current=()=>openCredential(site.secret,site.base_url);
    const unchanged=async(tx:Transaction)=>{
      const live=await connection(tx,keyId);
      if(JSON.stringify(live.channel)!==JSON.stringify(site.channel) || live.secret!==site.secret || live.base_url!==site.base_url ||
        JSON.stringify(await assignments(tx,keyId))!==JSON.stringify(before)) throw new InputError("连接或模型已变更，请刷新后重试");
    };
    if((site.channel?.needsApproval||!rule)&&!["authorize","edit"].includes(action))throw new InputError("请先确认渠道地址与接口授权");
    if(action==="authorize"){
      if(!site.channel || !protocol || (protocol==="local-mock" ? !rule : !site.base_url.startsWith("https://")) ||
        body.target!==site.base_url || body.protocol!==protocol || site.channel.approval)throw new InputError("地址或接口已变更，请重新确认");
      if(rule){
        // A pre-approved endpoint is still opt-in per new credential. Never expand its policy.
        await db.transaction(async tx=>{await unchanged(tx);await saveChannel(tx,keyId,{...site.channel!,needsApproval:false,approval:rule})});
        await audit(keyId,{target:site.base_url,protocol});
        return Response.json({message:"已确认预设地址与接口"});
      }
      const base=new URL(site.base_url);
      const origins=[...new Set(String(body.downloads??"").trim().split(/[\s,，]+/).filter(Boolean))];
      if(origins.length>6)throw new InputError("最多配置六个下载域名");
      const {publicTarget}=await import("@/lib/local/channel-network");
      for(const s of [base.origin,...origins]){
        const url=URL.parse(s);
        if(!url||url.protocol!=="https:"||url.port||url.origin!==s||s.includes(current()))throw new InputError("请使用标准 HTTPS 域名，不含路径或端口");
        try{await publicTarget(url.hostname)}catch{throw new InputError("禁止内网、保留地址或无法解析的域名")}
      }
      function path(value:unknown){
        if(!value)return;
        if(typeof value!=="string"||value.length>150||!/^\/[a-zA-Z0-9_-]+(\/[a-zA-Z0-9_-]+)*$/.test(value)||value.includes(current()))throw new InputError("查询路径须以 / 开头，不可含参数或密钥");
        return value;
      }
      const trialAccountId=body.email?(await db.query<{id:string}>("select p.id from profiles p join auth.users u on u.id=p.id where lower(u.email)=lower($1) and p.role='user' and not p.suspended",[body.email])).rows[0]?.id:undefined;
      if(body.email&&!trialAccountId)throw new InputError("找不到该普通测试账号");
      const maxReferences=Number(body.maxReferences);
      if(!Number.isInteger(maxReferences)||maxReferences<0||maxReferences>16)throw new InputError("参考图上限须为 0 至 16");
      const approval={baseUrl:site.base_url,protocol,trialAccountId,maxReferences,listPath:path(body.list),permissionPath:path(body.permission),downloadOrigins:origins};
      await db.transaction(async tx=>{
        await unchanged(tx);
        await saveChannel(tx,keyId,{...site.channel!,needsApproval:false,approval});
        for(const r of before)if(r.access&&r.access.keyId===keyId)await saveAccess(tx,r.model_key,{...r.access,approval});
      });
      await audit(keyId,{approval});
      return Response.json({message:"渠道地址已授权，请逐个验证模型权限"});
    }
    if(action==="rates"){
      const r=before.find(x=>x.model_key===body.modelKey);
      if(!r?.access || r.access.keyId!==keyId || !protocol || !body.rates)throw new InputError("请刷新后选择已绑定的模型");
      const cap=r.access.capability??ceiling(r.type==="image"?"image":"video",protocol,0);
      const rates:NonNullable<ImageAccess["rates"]>={};
      for(const [spec,values] of Object.entries(body.rates)){
        const [resolution,aspect,...extra]=spec.split("|");
        const v=values as {credits:number;cost:number;width?:number;height?:number};
        if(extra.length||!cap.limits.resolution?.includes(resolution)||aspect!==undefined&&!cap.limits.aspect_ratio?.includes(aspect)||
          ![v.credits,v.cost].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647))throw new InputError("请核对规格，售价和成本必须是非负整数");
        if((v.width||v.height)&&(!aspect||![v.width,v.height].every(n=>Number.isInteger(n)&&n!>=64&&n!<=16384)))throw new InputError("指定比例时请同时填原图宽高（64–16384）");
        rates[spec]={credits:v.credits,cost:v.cost,...(v.width&&v.height?{width:v.width,height:v.height}:{})};
      }
      await db.transaction(async tx=>{await unchanged(tx);await saveAccess(tx,r.model_key,{...r.access!,rates})});
      await audit(keyId,{model:r.model_key,rates});
      return Response.json({message:"已保存规格价格和原件规则"});
    }
    if(action==="edit"){
      const channel=metadata(body,site.base_url);
      const name=String(body.name??"").trim();
      if(!name||name.length>80||[name,channel.supplier].some(s=>s.includes(current())))throw new InputError("请检查渠道名和供应商名称");
      if(!site.secret.startsWith("enc1:") || (protocol && channel.protocol!==protocol) || (!site.channel && before.some(r=>!r.access || r.access.permission==="verified")))throw new InputError("接口类型已锁定，请新增独立渠道");
      await db.transaction(async tx=>{
        await unchanged(tx);
        await tx.query("update provider_configs set name=$1 where id=$2",[name,site.id]);
        await saveChannel(tx,keyId,{...channel,needsApproval:site.channel?.needsApproval??!site.channel,approval:site.channel?.approval});
      });
      await audit(keyId,{name,channel});
      return Response.json({message:"渠道已更新，原模型绑定不变"});
    }
    if(action==="adopt"){
      const r=before.find(x=>x.model_key===body.modelKey);
      const access=r?.access;
      if(!r||!rule||!access?.tested||!access.real||access.permission==="denied"||access.keyId!==keyId||
        access.routeId!==r.route_id||access.baseUrl!==site.base_url||access.upstream!==r.upstream||
        access.protocol!==rule.protocol||rule.protocol==="local-mock")throw new InputError("当前渠道没有可用的真实生成记录");
      const capability=readCapability(access.tested,ceiling(r.type==="video"?"video":"image",rule.protocol,0));
      if(!capability)throw new InputError("已测规格超出当前接口允许范围，请重新核对");
      await db.transaction(async tx=>{
        await unchanged(tx);
        await saveAccess(tx,r.model_key,{...access,trial:false,permission:"verified",detail:"按实际成功记录验证",capability});
        await tx.query("update model_configs set enabled=false,param_limits=$2 where model_key=$1",[r.model_key,JSON.stringify(capability.limits)]);
        await tx.query("update app_settings set value=case when key=$1 then '[]' else '0' end, updated_at=now() where key in ($1,$2)",["route_inputs:"+r.route_id,"image_refs:"+r.route_id+":"+r.upstream]);
      });
      await audit(keyId,{model:r.model_key,capability});
      return Response.json({message:"已应用实测规格，模型仍停用，请手动上架"});
    }
    if(action==="trial"){
      const r=before.find(x=>x.model_key===body.modelKey);
      if(!r?.access || !rule?.trialAccountId || r.access.permission==="denied" || r.access.keyId!==keyId ||
          !(await db.query("select 1 from profiles where id::text=$1 and role='user' and not suspended",[rule.trialAccountId])).rows.length)
        throw new InputError("该渠道未批准测试账号或该模型无权限");
      await db.transaction(async tx=>{
        await unchanged(tx);
        await saveAccess(tx,r.model_key,{...r.access!,trial:body.enabled===true});
        await tx.query("update model_configs set enabled=$1 where model_key=$2 and not archived",[body.enabled===true,r.model_key]);
      });
      await audit(keyId,{trial:body.enabled===true,model:r.model_key});
      return Response.json({message:"测试范围已更新"});
    }
    if(action==="list") {
      const result=await readDirectory(site.base_url,current(),undefined,protocol,site.channel?.approval);
      return Response.json({models:result.models,vendors:"vendors" in result?result.vendors:{},message:result.detail});
    }
    if(action==="add") {
      const {models,vendor,credits,template}=body;
      const type=body.type??"image";
      if(!protocol || !["image","video"].includes(type) || !supportsType(protocol,type)) throw new InputError("渠道接口不支持所选类型，请先配置适配协议");
      if(![...vendors,"Gemini"].includes(vendor) || !Array.isArray(models) || !models.length ||
          models.length>40 || !models.every(validImageId) || new Set(models).size!==models.length)
        throw new InputError("请选择厂商并填写 1 至 40 个不重复的准确模型 ID");
      if(!Number.isInteger(credits)||credits<0||credits>2147483647) throw new InputError("请填写每个计价单位的非负整数积分");
      const item=(await resolveModels()).get(template);
      if(!(item?.beatTemplateAvailable && item.type===type) && !(await studioTemplates()).some(t=>t.type===type && t.id===template))
        throw new InputError("请选择对应类型的能力模板");
      const duplicate=before.find(r=>models.includes(r.upstream));
      if(duplicate) throw new InputError(duplicate.upstream+" 已绑定此连接，请在模型列表中查看");
      const secret=current();
      const keys=await db.transaction(async tx=>{
        await unchanged(tx);
        const created:string[]=[];
        for(const upstream of models as string[]) {
          if(upstream.includes(secret) || /^sk-/i.test(upstream)) throw new InputError("请勿在模型编号中填写密钥");
          const key=type+"-"+randomUUID();
          await tx.query("insert into model_configs(model_key,provider_key,label,type,unit,upstream_model,beat_template,params,param_limits,credits_per_unit,enabled,archived) values($1,$2,$3,$7,$8,$3,$4,'{}',$5,$6,false,false)",
            [key,site.key,upstream,template,JSON.stringify(type==="video"?{resolution:["720p"],aspect_ratio:["16:9"],seconds:[5]}:{resolution:["1K"],aspect_ratio:["1:1"],count:[1]}),credits,type,type==="image"?"张":"秒"]);
          await bindKeyRoute(tx,key,site,{id:keyId});
          const route=(await tx.query<{id:string}>("select id from model_routes where model_key=$1",[key])).rows[0];
          await saveAccess(tx,key,{vendor,protocol,approval:site.channel?.approval,keyId,baseUrl:site.base_url,upstream,routeId:route.id,permission:"pending",detail:"已保存，待验证"});
          created.push(key);
        }
        return created;
      });
      await audit(keyId,{keys,models,vendor,credits,template});
      return Response.json({keys,message:"已保存 "+keys.length+" 个模型，待逐个验证。均未启用。"});
    }
    if(action==="rotate" || action==="verify") {
      const rotate=action==="rotate";
      const affected=rotate?before:before.filter(a=>a.model_key===body.modelKey);
      if(!affected.length) throw new InputError("没有可核验的关联模型，保留原连接");
      if(rotate && JSON.stringify([...new Set(before.map(r=>r.model_key))].sort())!==JSON.stringify(body.affected))
        throw new InputError("影响范围已变更，请刷新后重新确认");
      const secret=rotate?credential(body.secret):current();
      const results:{key:string;access:ImageAccess}[]=[];
      for(const r of affected) {
        if(!protocol || (r.access?.protocol && protocol!==r.access.protocol) || !validImageId(r.upstream) || !r.access || r.access.keyId!==keyId || r.access.routeId!==r.route_id ||
          r.access.baseUrl!==site.base_url || r.access.upstream!==r.upstream)
          throw new InputError(site.name+" · "+r.upstream+" 原有专线没有可确认的免费授权校验，保留原配置");
        const answer=await readDirectory(site.base_url,secret,r.upstream,protocol,site.channel?.approval);
        const {permission,detail}=answer;
        const capability=readCapability(("capabilities" in answer?answer.capabilities:null)??rule?.capabilities?.[r.upstream],
          ceiling(r.type==="video"?"video":"image",protocol,rule?.maxReferences??0));
        if(rotate && permission!=="verified") throw new InputError(site.name+" · "+r.upstream+"："+detail+"，未更换 Key");
        if(rotate && r.access.capability && JSON.stringify(capability)!==JSON.stringify(r.access.capability))
          throw new InputError(site.name+" · "+r.upstream+"：新密钥无法确认原有能力，未切换");
        results.push({key:r.model_key,access:{...r.access,protocol,permission,detail,capability,...(rotate?{real:false,tested:undefined,credentialVersion:randomUUID(),lastIssue:undefined}:{})}});
      }
      await db.transaction(async tx=>{
        await unchanged(tx);
        if(rotate) {
          await ensureUnique(tx,site.base_url,secret);
          if((await tx.query("select 1 from jobs where model=any($1::text[]) and status in ('queued','processing') limit 1",[before.map(r=>r.model_key)])).rows.length)
            throw new InputError("仍有在途任务，请在结束后更换 Key");
          await tx.query("update provider_keys set secret=$1 where id=$2",[sealCredential(secret,site.base_url),keyId]);
        }
        for(const {key,access} of results) {
          await saveAccess(tx,key,access);
          if(access.permission!=="verified" || (access.protocol && !access.capability)) await tx.query("update model_configs set enabled=false where model_key=$1",[key]);
        }
      });
      await audit(keyId,results.map(({key,access})=>({key,permission:access.permission})));
      return Response.json({message:rotate?"全部权限已验证，已更换 Key":site.name+" · "+results[0].access.upstream+"："+results[0].access.detail});
    }
    throw new InputError("未知的连接操作");
  } catch(e) {
    return Response.json({error:e instanceof InputError?e.message:"连接操作失败，请检查本地配置后重试"},{status:e instanceof InputError?400:500});
  }
}