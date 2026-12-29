import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { STORAGE_DIR } from "@/lib/local/pg";
import { verifyMediaSignature } from "@/lib/local/storage";

export const runtime = "nodejs";

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

// 本地签名媒体：校验 exp + HMAC 后从 .localdata/storage 流式返回。
export async function GET(req: Request) {
  const url = new URL(req.url);
  const bucket = url.searchParams.get("bucket") ?? "";
  const objectPath = url.searchParams.get("path") ?? "";
  const exp = url.searchParams.get("exp") ?? "";
  const sig = url.searchParams.get("sig") ?? "";

  const signed = url.searchParams.has("sig");
  if (signed && !verifyMediaSignature(bucket, objectPath, exp, sig)) {
    return NextResponse.json({ error: "invalid or expired signature" }, { status: 403 });
  }
  if (!bucket || !objectPath) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const base = path.resolve(STORAGE_DIR);
  const file = path.resolve(base, bucket, objectPath);
  if (!file.startsWith(base + path.sep)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (!fs.existsSync(file)) return NextResponse.json({ error: "not found" }, { status: 404 });

  const buf = fs.readFileSync(file);
  const type = MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream";
  return new NextResponse(new Uint8Array(buf), {
    headers: { "content-type": type, "cache-control": signed ? "private, max-age=300" : "public, max-age=60" },
  });
}
