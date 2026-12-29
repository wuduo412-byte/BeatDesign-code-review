import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {readCapability,ceiling} from "../lib/channel-capabilities";
import {pollVideo,submitVideo} from "../lib/providers/channel-video";
import {submitTokenFreeImage} from "../lib/providers/tokenfree-image";
import {approvedRoute} from "../lib/providers/approved-images";

test("capabilities only narrow explicit options and never infer frame support",()=>{
  const raw={type:"video",roles:["end","start","reference"],maxReferences:8,limits:{resolution:["720p","8K"],seconds:[5,99],aspect_ratio:["9:16"]}};
  const actual=readCapability(raw,ceiling("video","xai-video",4));
  assert.deepEqual(actual,{type:"video",roles:[],maxReferences:0,limits:{resolution:["720p"],seconds:[5],aspect_ratio:["9:16"]}});
  assert.equal(readCapability({...raw,limits:{}},ceiling("video","local-mock",2)),undefined);
  assert.equal(readCapability(raw,ceiling("image","openai-images",2)),undefined);
});

test("authenticated async video uses the exact model and polls only original host; media download has no credentials",async t=>{
 const old=process.env.IMAGE_CONNECTION_POLICIES;
 t.after(()=>{if(!old)delete process.env.IMAGE_CONNECTION_POLICIES;else process.env.IMAGE_CONNECTION_POLICIES=old});
 const base="https://sample.invalid/v1",model="movie-A",secret=randomUUID();
 process.env.IMAGE_CONNECTION_POLICIES=JSON.stringify([{baseUrl:base,protocol:"xai-video",downloadOrigins:["https://static.invalid"]}]);
 const request={model:"gpt-image-2",type:"video",prompt:"测试",params:{seconds:5,resolution:"720p",aspect_ratio:"16:9"}} as const;
 const entry={model_key:"local-film",trialAccount:"tester",managedVerified:true,base_url:base,provider_key:"p",access:{protocol:"xai-video"},type:"video",builtin:false,upstream_model:model} as const;
 assert(!approvedRoute(entry,"ordinary"));
 assert(approvedRoute(entry,"tester"));
 assert(!approvedRoute({...entry,trialAccount:undefined,access:{...entry.access,trial:true}},"ordinary"));
 let state=0,calls=0;
 t.mock.method(globalThis,"fetch",async(url:string|URL,init:RequestInit)=>{
   const auth=new Headers(init.headers).get("authorization");calls++;
   assert.equal(init.redirect,"error");
   if(String(url)==="https://static.invalid/test.mp4"){
     assert.equal(auth,null);
     return new Response(readFileSync("public/mock/placeholder-video.mp4"));
   }
   assert(auth==="Bearer "+secret);
   if(init.method==="POST"){
     assert.equal(String(url),base+"/videos/generations");
     assert.deepEqual(JSON.parse(String(init.body)),{model,prompt:"测试",duration:5,resolution:"720p",aspect_ratio:"16:9"});
     return Response.json({request_id:"av-01"});
   }
   assert.equal(String(url),base+"/videos/av-01");
   if(!state++)return Response.json({status:"pending"});
   return Response.json({status:"done",model,video:{url:state===2?"https://static.invalid/test.mp4":"https://else.invalid/leak"}});
 });
 await assert.rejects(submitVideo("https://else.invalid/v1",model,secret,request));
 assert.equal(calls,0);
 const id=await submitVideo(base,model,secret,request);
 assert.equal((await pollVideo(base,id,secret,model)).status,"processing");
 assert((await pollVideo(base,id,secret,model)).outputUrl?.startsWith("data:video/mp4;base64,"));
 assert.equal((await pollVideo(base,id,secret,model)).status,"failed");
 assert.equal(calls,5);
});
test("Gemini requests exact ID, 2K and inline references without reusing Flash auth",async t=>{
 const secret=randomUUID(),data=readFileSync("public/mock/placeholder-image.png").toString("base64");
 t.mock.method(globalThis,"fetch",async(url:string,init:RequestInit)=>{
   assert.equal(url,"https://gemini.invalid/v1beta/models/Exact-Model:generateContent");
   assert.equal(init.redirect,"error");
   const headers=new Headers(init.headers);
   assert(headers.get("x-goog-api-key")===secret && !headers.has("authorization"));
   const body=JSON.parse(String(init.body));
   assert.equal(body.generationConfig.imageConfig.imageSize,"2K");
   assert.equal(body.contents[0].parts[0].inlineData.data,data);
   return Response.json({candidates:[{content:{parts:[{inlineData:{mimeType:"image/png",data}}]}}]});
 });
 const out=await submitTokenFreeImage({model:"gpt-image-2",type:"image",prompt:"test",params:{resolution:"2K"}},"https://gemini.invalid","Exact-Model",secret,[{inlineData:{mimeType:"image/png",data}}]);
 assert.equal(out.status,"succeeded");
});
test("Gemini relay uses Bearer only on the approved generation host, never on the download host",async t=>{
  const secret=randomUUID(),base="https://relay.invalid",asset="https://cdn.invalid";
  let sent=0,downloaded=0;
  t.mock.method(globalThis,"fetch",async(url:string|URL,init:RequestInit)=>{
    assert.equal(init.redirect,"error");
    const headers=new Headers(init.headers);
    if(String(url)===base+"/v1beta/models/image-example:generateContent"){
      sent++;assert(headers.get("authorization")==="Bearer "+secret);assert(!headers.has("x-goog-api-key"));
      return Response.json({candidates:[{content:{parts:[{fileData:{mimeType:"image/png",fileUri:asset+"/sample.png"}}]}}]});
    }
    assert.equal(String(url),asset+"/sample.png");assert(!headers.has("authorization"));downloaded++;
    return new Response(readFileSync("public/mock/placeholder-image.png"));
  });
  const input={model:"gpt-image-2",type:"image",prompt:"test",params:{resolution:"1K"}} as const;
  await assert.rejects(submitTokenFreeImage(input,base,"image-example",secret,[],true),/未获批准/);
  assert.equal(downloaded,0);
  assert.equal((await submitTokenFreeImage(input,base,"image-example",secret,[],true,[asset])).status,"succeeded");
  assert.equal(sent,2);assert.equal(downloaded,1);
});
