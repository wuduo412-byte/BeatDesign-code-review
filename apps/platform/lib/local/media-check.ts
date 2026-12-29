import sharp from "sharp";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";

async function video(bytes:Uint8Array){
  const dir=await mkdtemp(path.join(tmpdir(),"beat-media-"));
  try{
    const file=path.join(dir,"verify.mp4");
    await writeFile(file,bytes);
    const exe=process.env.FFMPEG_PATH || (process.platform==="win32"?path.resolve("node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe"):"ffmpeg");
    const {stderr}=await promisify(execFile)(exe,["-nostdin","-hide_banner","-xerror","-protocol_whitelist","file","-f","mov","-i",file,"-map","0:v:0","-an","-f","null","-"],{windowsHide:true,timeout:90000,maxBuffer:1024*1024});
    const dimensions=stderr.match(/Video:[^\n]*?\b(\d{2,5})x(\d{2,5})\b/);
    const last=Array.from(stderr.matchAll(/frame=\s*(\d+).*?time=(\d+):(\d+):([\d.]+)/g)).pop();
    if(!dimensions||!last||!Number(last[1]))throw Error();
    return {width:+dimensions[1],height:+dimensions[2],seconds:+last[2]*3600 + +last[3]*60 + +last[4],format:"mp4"};
  } catch {throw Error("无法完整解码视频，请检查原件及 FFmpeg")} finally{await rm(dir,{force:true,recursive:true})}
}
async function image(bytes:Uint8Array){
  const decoder=sharp(bytes,{limitInputPixels:105000000,failOn:"error"});
  const {width,height,format}=await decoder.metadata();
  if(!width||!height||!["jpeg","png","webp"].includes(format))throw Error("无法识别原图格式");
  await decoder.resize({width:32}).toBuffer();
  return {width,height,format,seconds:0};
}

export async function verifyMedia(bytes:Uint8Array,mime:string,type:string,p:Record<string,unknown>){
  const isVideo=type==="video";
  const result=isVideo?await video(bytes):await image(bytes);
  const {width:w,height:h,seconds,format}=result;
  const spec=String(p.resolution),aspect=String(p.aspect_ratio);
  const [x,y]=aspect.split(":").map(Number);
  const target=p.outputRule as {width?:number;height?:number};
  const expected=isVideo?parseInt(spec):parseFloat(spec)*1024;
  // Unknown aspect-specific dimensions use a conservative area band, not a fixed long edge.
  const sizeOK=target?.width&&target.height ? w===target.width&&h===target.height :
    isVideo ? Math.abs(Math.min(w,h)-expected)<=8 :
    Math.sqrt(w*h)>=expected*0.8&&Math.sqrt(w*h)<=expected*1.35;
  if(!sizeOK || (x&&y&&Math.abs(w/h*y/x-1)>0.04) || mime!==(isVideo?"video/mp4":"image/"+format) ||
    isVideo&&Math.abs(seconds-Number(p.seconds))>0.25)
    throw Error("原件规格不符，实际 "+format+" "+w+"×"+h+(isVideo?" "+seconds+" 秒":"")+"，要求 "+spec+" "+aspect+(isVideo?" "+p.seconds+" 秒":""));
  return result;
}