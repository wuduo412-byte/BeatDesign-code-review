import {channelFetch} from "../local/channel-network";
import {imagePolicy} from "../local/image-policy";
import type {GenInput,GenStatusResult} from "./types";

export async function submitVideo(base:string,model:string,secret:string,input:GenInput,approval?:import("../local/image-policy").ImagePolicy) {
  if(!imagePolicy(base,"xai-video",approval) || input.type!=="video" || input.inputImages?.length)
    throw new Error("渠道不支持该视频输入");
  const {seconds,aspect_ratio,resolution}=input.params;
  const res=await channelFetch(base+"/videos/generations",{method:"POST",headers:{authorization:"Bearer "+secret,"content-type":"application/json"},
    body:JSON.stringify({model,prompt:input.prompt,duration:seconds,aspect_ratio,resolution}),
    redirect:"error",signal:AbortSignal.timeout(60000)}).catch(()=>{throw new Error("视频提交未确认，请核对原订单，未重试")});
  if(!res.ok)throw new Error("视频提交失败 HTTP "+res.status);
  const data=await res.json().catch(()=>null);
  if(typeof data?.request_id!=="string"||!/^[\w-]{1,150}$/.test(data.request_id)||data.request_id.includes(secret))
    throw new Error("视频接口未返回有效任务编号，请核对原订单");
  return data.request_id as string;
}

export async function pollVideo(base:string,id:string,secret:string,model:string,approval?:import("../local/image-policy").ImagePolicy):Promise<GenStatusResult>{
  const rule=imagePolicy(base,"xai-video",approval);
  if(!rule || !/^[\w-]{1,150}$/.test(id))throw new Error("视频查询地址未获批准");
  const res=await channelFetch(base+"/videos/"+id,{headers:{authorization:"Bearer "+secret},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw new Error("视频状态暂时不可用 HTTP "+res.status);
  const d=await res.json();
  if(d.status==="failed")return {status:"failed",error:"上游视频生成失败"};
  if(d.status==="pending")return {status:"processing"};
  if(d.status!=="done" || (d.model&&d.model!==model) || d.video?.respect_moderation===false || !URL.canParse(d.video?.url))
    return {status:"failed",error:"上游视频结果或模型标识异常"};
  // Result URLs never receive the channel credential. Persist a private copy.
  const url=new URL(d.video.url);
  if(url.href.includes(secret)||url.protocol!=="https:" || url.username || url.password || url.origin!==new URL(base).origin &&
      !rule.downloadOrigins?.includes(url.origin))
    return {status:"failed",error:"视频结果下载域名未批准"};
  const file=await channelFetch(url,{redirect:"error",signal:AbortSignal.timeout(90000)}).catch(()=>null);
  if(!file?.ok || !file.body)return {status:"failed",error:"上游已生成，取回视频失败"};
  const chunks:Buffer[]=[];
  let length=0;
  const reader=file.body.getReader();
  for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    length+=value.length;
    if(length>128*1024*1024){await reader.cancel();return {status:"failed",error:"视频超过本地存储限制"}}
    chunks.push(Buffer.from(value));
  }
  const bytes=Buffer.concat(chunks);
  if(bytes.toString("ascii",4,8)!=="ftyp")return {status:"failed",error:"上游未返回可识别的 MP4 视频"};
  return {status:"succeeded",outputUrl:"data:video/mp4;base64,"+bytes.toString("base64")};
}