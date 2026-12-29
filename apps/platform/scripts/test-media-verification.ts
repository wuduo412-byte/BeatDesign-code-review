import {test} from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import {readFile} from "node:fs/promises";
import {verifyMedia} from "../lib/local/media-check";
import {publicTarget} from "../lib/local/channel-network";
import {ceiling,readCapability} from "../lib/channel-capabilities";

test("No raw IP or local destination",async()=>{
  for(const host of ["127.0.0.1","169.254.169.254","192.168.0.2","localhost","[::1]"])await assert.rejects(publicTarget(host));
});
test("Protocol supports 8K but the specific model must support it",()=>{
  const cap=ceiling("image","gemini-bearer",0);
  assert(cap.limits.resolution?.includes("8K"));
  assert.deepEqual(readCapability({...cap,limits:{...cap.limits,resolution:["1K"]}},cap)?.limits.resolution,["1K"]);
});
test("Original file must match requested pixel size and aspect",async()=>{
  const img=await sharp({create:{width:1280,height:720,channels:3,background:"black"}}).png().toBuffer();
  const params={resolution:"1K",aspect_ratio:"16:9",outputRule:{width:1280,height:720}};
  assert.equal((await verifyMedia(img,"image/png","image",params)).width,1280);
  await assert.rejects(verifyMedia(img,"image/png","image",{...params,outputRule:{width:1344,height:756}}),/原件规格/);
  await assert.rejects(verifyMedia(await readFile("public/mock/placeholder-image.png"),"image/png","image",{resolution:"1K",aspect_ratio:"1:1"}),/768×768/);
});
test("Full movie decode rejects a wrong duration even for matching dimensions",async()=>{
  await assert.rejects(verifyMedia(await readFile("public/mock/placeholder-video.mp4"),"video/mp4","video",{outputRule:{width:640,height:360},seconds:5,resolution:"360p",aspect_ratio:"16:9"}),/10 秒/);
});
