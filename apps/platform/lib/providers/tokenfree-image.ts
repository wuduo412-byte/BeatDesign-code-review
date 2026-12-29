import {channelFetch} from "../local/channel-network";
import type { GenInput, GenSubmitResult } from "./types";

const maxBytes = 80 * 1024 * 1024;
const imageTypes = new Set(["image/png", "image/jpeg", "image/webp"]);

type ImagePart = {
  inlineData?: { mimeType?: string; data?: string };
  fileData?: { mimeType?: string; fileUri?: string };
};

async function readBounded(response: Response, limit: number): Promise<Uint8Array> {
  if (!response.body || Number(response.headers.get("content-length")) > limit)
    throw new Error("TokenFree 返回的数据为空或过大");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > limit) throw new Error("TokenFree 返回的数据过大");
      chunks.push(chunk.value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}

function isImage(bytes: Uint8Array, mime: string): boolean {
  const b = Buffer.from(bytes);
  if (mime === "image/png") return b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
    b.subarray(-8).equals(Buffer.from("49454e44ae426082", "hex"));
  if (mime === "image/jpeg") return b.subarray(0, 3).toString("hex") === "ffd8ff" && b.subarray(-2).toString("hex") === "ffd9";
  return b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP";
}

export async function submitTokenFreeImage(input: GenInput, baseUrl: string, model: string, secret: string, geminiParts?: {inlineData:{data:string;mimeType:string}}[],useBearer=false, downloadOrigins:string[]=[]): Promise<GenSubmitResult> {
  const signal = AbortSignal.timeout(300_000);
  const response = await channelFetch(baseUrl + "/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
    method: "POST",
    headers: { ...(geminiParts&&!useBearer?{"x-goog-api-key":secret}:{authorization:"Bearer "+secret}), "content-type": "application/json" },
    redirect: "error",
    signal,
    body: JSON.stringify({
      contents: [{ parts: [...(geminiParts??[]),{ text: input.prompt }] }],
      generationConfig: {
        candidateCount: 1,
        responseModalities: ["TEXT", "IMAGE"],
        imageConfig: { aspectRatio: input.params.aspect_ratio === "auto" ? "1:1" : input.params.aspect_ratio ?? "1:1", imageSize: geminiParts?input.params.resolution:"1K" },
      },
    }),
  }).catch(() => { throw new Error("TokenFree 请求未确认，请先核对原任务和供应商账单"); });
  if (!response.ok) throw new Error("TokenFree 请求失败（HTTP " + response.status + "）");

  let result: { candidates?: { content?: { parts?: ImagePart[] } }[]; error?: unknown };
  try {
    result = JSON.parse(Buffer.from(await readBounded(response, maxBytes * 2)).toString("utf8"));
  } catch {
    throw new Error("无法读取 TokenFree 的生成响应，请先核对原任务");
  }
  const parts = result?.candidates?.[0]?.content?.parts;
  const images = Array.isArray(parts) ? parts.filter(part => part?.fileData || part?.inlineData) : [];
  if (result?.error || result?.candidates?.length !== 1 || images.length !== 1)
    throw new Error("TokenFree 未返回唯一一张图片，请先核对原任务");
  const part = images[0];
  const mime = part.fileData?.mimeType ?? part.inlineData?.mimeType ?? "";
  if (!imageTypes.has(mime)) throw new Error("TokenFree 返回了不受支持的图片格式");

  let bytes: Uint8Array;
  if (part.fileData) {
    const url = URL.parse(part.fileData.fileUri ?? "");
    // TokenFree’s library exposed this exact signed-image origin for the Flash test.
    if (!url || url.protocol!=="https:" || (url.origin !== baseUrl && (geminiParts ? !downloadOrigins.includes(url.origin) : url.origin !== "https://d.tokenfree.dev")) || url.username || url.password || url.hash || url.href.includes(secret))
      throw new Error("TokenFree 图片下载地址未获批准，请核对原任务");
    const downloaded = await channelFetch(url, { redirect: "error", signal }).catch(() => null);
    if (!downloaded?.ok) throw new Error("无法下载 TokenFree 生成的图片，请核对原任务");
    bytes = await readBounded(downloaded, maxBytes).catch(() => {
      throw new Error("无法读取 TokenFree 图片，请核对原任务");
    });
  } else {
    const data = part.inlineData?.data;
    if (!data || data.length > Math.ceil(maxBytes / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data))
      throw new Error("TokenFree 返回了无效的图片数据");
    bytes = Buffer.from(data, "base64");
  }
  if (bytes.byteLength > maxBytes || !isImage(bytes, mime)) throw new Error("TokenFree 图片内容与格式不符");
  return { status: "succeeded", outputUrl: "data:" + mime + ";base64," + Buffer.from(bytes).toString("base64") };
}
