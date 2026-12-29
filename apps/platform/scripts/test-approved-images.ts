// Transport contract only. This test always replaces fetch, never sends a network request.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { approvedRoute, approvedSite, submitApprovedImage, supportedImageParams } from "../lib/providers/approved-images";
import type { GenInput } from "../lib/providers/types";

const rule = {baseUrl:"https://images.invalid/v1", providerKey:"fixture", modelKey:"image-fixture",
  upstreamModel:"fixture-id", maxReferences:2, accountId:"qa"};
const entry = {model_key:rule.modelKey, upstream_model:rule.upstreamModel, base_url:rule.baseUrl,
  provider_key:rule.providerKey, builtin:false, type:"image"};
const input = {model:rule.modelKey,type:"image",prompt:"test",params:{count:1,aspect_ratio:"3:2"}} as GenInput;

test("approval binds one address, user, station and image model", async (t) => {
  const old = process.env.APPROVED_IMAGE_ROUTES;
  t.after(() => {
    if(old === undefined) delete process.env.APPROVED_IMAGE_ROUTES;
    else process.env.APPROVED_IMAGE_ROUTES = old;
  });
  delete process.env.APPROVED_IMAGE_ROUTES;
  assert.equal(approvedRoute(entry,"qa"),false);
  process.env.APPROVED_IMAGE_ROUTES = JSON.stringify([rule]);
  assert.ok(approvedRoute(entry,"qa"));
  assert.ok(!approvedRoute(entry,"other"));
  assert.ok(!approvedRoute(entry,"qa",true));
  for (const patch of [{provider_key:"another"},{upstream_model:"other"},{type:"video"},{builtin:true},{base_url:"http://localhost:4101"}])
    assert.ok(!approvedRoute({...entry,...patch},"qa"));
  for (const url of ["http://images.invalid/v1","https://other.invalid/v1",rule.baseUrl+"?key=foo",rule.baseUrl+"/submit"])
    assert.ok(!approvedSite(url));
  assert.ok(!supportedImageParams({resolution:"4K"}));
  assert.ok(!supportedImageParams({count:2}));
  assert.ok(!supportedImageParams({aspect_ratio:"1:8"}));

  const secret = crypto.randomUUID();
  const png = readFileSync("public/mock/placeholder-image.png").toString("base64");
  let calls=0;
  let response = Response.json({data:[{b64_json:png}]});
  t.mock.method(globalThis,"fetch",async(url:string,init:RequestInit)=>{
    calls++;
    assert.equal(url,rule.baseUrl+"/images/generations");
    assert.equal(init.redirect,"error");
    assert.equal(new Headers(init.headers).get("authorization") === "Bearer "+secret,true);
    assert.deepEqual(JSON.parse(String(init.body)),{model:rule.upstreamModel,prompt:"test",size:"1536x1024",output_format:"png"});
    return response;
  });
  const send = (request = input) => submitApprovedImage(request,rule.baseUrl,rule.providerKey,rule.upstreamModel,secret,"qa");
  assert.equal((await send()).outputUrl,"data:image/png;base64,"+png);
  await assert.rejects(send({...input,inputImages:[{role:"reference",kind:"image",url:"https://other.invalid/ref"}]}));
  assert.equal(calls,1);
  response = Response.json({error:{message:secret}},{status:401});
  await assert.rejects(send(),e=>e instanceof Error && !e.message.includes(secret) && e.message.includes("401"));
  response = Response.json({data:[{url:"https://other.invalid/image"}]});
  await assert.rejects(send(),/PNG/);
  assert.equal(calls,3);
});

test("TokenFree Flash sends one 1K text prompt and reads both documented image responses", async (t) => {
  const flash = { ...rule, protocol: "tokenfree-gemini", baseUrl: "https://creative.tokenfree.dev",
    upstreamModel: "gemini-3.1-flash-image", maxReferences: 0 };
  const previous = process.env.APPROVED_IMAGE_ROUTES;
  process.env.APPROVED_IMAGE_ROUTES = JSON.stringify([flash]);
  t.after(() => {
    if (previous === undefined) delete process.env.APPROVED_IMAGE_ROUTES;
    else process.env.APPROVED_IMAGE_ROUTES = previous;
  });
  const image = readFileSync("public/mock/placeholder-image.png");
  const secret = crypto.randomUUID();
  const imagePart = (part: unknown) => Response.json({ candidates: [{ content: { parts: [part] } }] });
  let reply = () => imagePart({ inlineData: { mimeType: "image/png", data: image.toString("base64") } });
  let submits = 0;
  let downloads = 0;
  t.mock.method(globalThis, "fetch", async (url: string | URL, init: RequestInit) => {
    const target = String(url);
    assert.equal(init.redirect, "error");
    if (init.method === "POST") {
      submits++;
      assert.equal(target, flash.baseUrl + "/v1beta/models/gemini-3.1-flash-image:generateContent");
      assert.ok(new Headers(init.headers).get("authorization") === "Bearer " + secret);
      assert.deepEqual(JSON.parse(String(init.body)), {
        contents: [{ parts: [{ text: "test" }] }],
        generationConfig: { candidateCount: 1, responseModalities: ["TEXT", "IMAGE"],
          imageConfig: { aspectRatio: "3:2", imageSize: "1K" } },
      });
      return reply();
    }
    downloads++;
    assert.equal(target, "https://d.tokenfree.dev/picture?signature=fixture");
    assert.ok(!new Headers(init.headers).has("authorization"));
    return new Response(new Uint8Array(image));
  });
  const run = (request = input) => submitApprovedImage(request, flash.baseUrl, flash.providerKey, flash.upstreamModel, secret, "qa");
  const expected = "data:image/png;base64," + image.toString("base64");
  assert.equal((await run()).outputUrl, expected);
  reply = () => imagePart({ fileData: { mimeType: "image/png", fileUri: "https://d.tokenfree.dev/picture?signature=fixture" } });
  assert.equal((await run()).outputUrl, expected);
  reply = () => imagePart({ fileData: { mimeType: "image/png", fileUri: "https://other.invalid/picture" } });
  await assert.rejects(run(), /下载地址未获批准/);
  await assert.rejects(run({ ...input, params: { count: 2 } }), /未经批准/);
  assert.equal(downloads, 1);
  assert.equal(submits, 3);
});
