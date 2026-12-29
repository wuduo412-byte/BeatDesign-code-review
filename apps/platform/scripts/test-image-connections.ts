import assert from "node:assert/strict";
import {test} from "node:test";
import {randomUUID} from "node:crypto";
import {imagePolicy,readDirectory} from "../lib/local/image-policy";

test("Only an approved model-specific GET can establish permission", async t=>{
  const base="https://fixture.invalid/v1";
  const original=process.env.IMAGE_CONNECTION_POLICIES;
  const restore=global.fetch;
  t.after(()=>{global.fetch=restore;if(original===undefined)delete process.env.IMAGE_CONNECTION_POLICIES;else process.env.IMAGE_CONNECTION_POLICIES=original;});
  const secret=randomUUID(),model="shop/Exact-ID";
  let response:Response|null=null,calls=0;
  global.fetch=async (req,init)=>{
    calls++;
    assert.equal(init?.redirect,"manual");
    assert.equal(new URL(String(req)).origin,"https://fixture.invalid");
    assert.equal(new Headers(init?.headers).get("authorization")==="Bearer "+secret,true);
    assert(!init?.body);
    if(!response) throw new Error("disconnected");
    return response;
  };
  process.env.IMAGE_CONNECTION_POLICIES=JSON.stringify([{baseUrl:base,protocol:"openai-images",listPath:"/models",permissionPath:"/access"}]);
  assert(!imagePolicy(base+"/unapproved"));
  assert.equal((await readDirectory("https://other.invalid/v1",secret,model)).permission,"pending");
  assert.equal(calls,0);
  response=Response.json({data:[{id:model},{id:secret},{id:model}]});
  assert.deepEqual((await readDirectory(base,secret)).models,[model]);
  for(const [body,expected] of [
    [{data:[{id:model}]},"pending"],[{model:"other",authorized:true},"pending"],
    [{model,authorized:false},"denied"],[{model,authorized:true},"verified"],
    [{model,authorized:"yes"},"pending"],
  ] as const) {
    response=Response.json(body);
    assert.equal((await readDirectory(base,secret,model)).permission,expected);
  }
  for(const [status,message] of [[401,"Key 无效"],[403,"无权限"],[404,"不兼容"],[503,"网络错误"],[302,"重定向"]] as const){
    response=new Response(secret,{status});
    const result=await readDirectory(base,secret,model);
    assert.ok(result.detail.includes(message));assert.ok(!result.detail.includes(secret));
  }
  response=null;
  assert.match((await readDirectory(base,secret,model)).detail,/网络错误/);
  process.env.IMAGE_CONNECTION_POLICIES=JSON.stringify([{baseUrl:base,protocol:"openai-images",permissionPath:"//other.invalid/"}]);
  const before=calls;
  assert.equal((await readDirectory(base,secret,model)).permission,"pending");
  assert.equal(before,calls);
});
test("HTTPS adapter uses the exact selected ID, rejects probes and does not fall back",async t=>{
  const {submitApprovedImage}=await import("../lib/providers/approved-images");
  const original=process.env.IMAGE_CONNECTION_POLICIES;
  t.after(()=>{if(original===undefined)delete process.env.IMAGE_CONNECTION_POLICIES;else process.env.IMAGE_CONNECTION_POLICIES=original;});
  const url="https://only-fixture.invalid/v1";
  process.env.IMAGE_CONNECTION_POLICIES=JSON.stringify([{baseUrl:url,protocol:"openai-images",maxReferences:0}]);
  const input:import("../lib/providers/types").GenInput={model:"gpt-image-2",type:"image",params:{count:1,resolution:"1K"},prompt:"fixture"};
  const actual="Different/Exact-Model";
  const png=(await import("node:fs")).readFileSync("public/mock/placeholder-image.png").toString("base64");
  const calls:string[]=[];
  t.mock.method(globalThis,"fetch",async(target:string,init:RequestInit)=>{
    calls.push(target);
    assert.equal(init.redirect,"error");
    assert.equal(JSON.parse(String(init.body)).model,actual);
    return Response.json({data:[{b64_json:png}]});
  });
  const send=(address:string,verified:boolean,signal?:AbortSignal)=>submitApprovedImage(input,address,"qa",actual,randomUUID(),"qa",signal,verified);
  await assert.rejects(send(url,false));
  await assert.rejects(send(url,true,new AbortController().signal));
  await assert.rejects(send("https://unapproved.invalid/v1",true));
  assert.equal(calls.length,0);
  assert.equal((await send(url,true)).status,"succeeded");
  assert.deepEqual(calls,[url+"/images/generations"]);
});
