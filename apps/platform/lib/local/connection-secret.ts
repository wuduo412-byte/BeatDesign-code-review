import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {DATA_DIR} from "./pg";

// Keep the local wrapping key outside the database and outside the web root.
const file=DATA_DIR+".connection-key";
function localKey(create=false) {
  if(create) {
    try { writeFileSync(file,randomBytes(32),{flag:"wx",mode:0o600}); }
    catch(e) { if((e as NodeJS.ErrnoException).code!=="EEXIST") throw e; }
  }
  return readFileSync(file);
}
export function sealCredential(secret:string,base:string) {
  const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",localKey(true),iv);
  cipher.setAAD(Buffer.from(base));
  const body=Buffer.concat([cipher.update(secret,"utf8"),cipher.final()]);
  return "enc1:"+Buffer.concat([iv,cipher.getAuthTag(),body]).toString("base64");
}
export function openCredential(value:string,base:string) {
  if(!value.startsWith("enc1:")) return value; // Existing connections remain untouched.
  try {
    const bytes=Buffer.from(value.slice(5),"base64");
    const cipher=createDecipheriv("aes-256-gcm",localKey(),bytes.subarray(0,12));
    cipher.setAAD(Buffer.from(base));
    cipher.setAuthTag(bytes.subarray(12,28));
    return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString("utf8");
  } catch { throw new Error("无法读取连接密钥，请检查原站点与本机密钥文件"); }
}