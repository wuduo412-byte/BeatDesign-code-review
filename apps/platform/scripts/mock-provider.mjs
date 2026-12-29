// 受控模拟服务商：独立 HTTP 服务，用于验证多服务商配置切换。
// 用法：node scripts/mock-provider.mjs <port> <name>
import http from "node:http";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const port = Number(process.argv[2] ?? 4101);
const name = process.argv[3] ?? "mockA";
const logDir = path.resolve(".localdata");
fs.mkdirSync(logDir, { recursive: true });
const logFile = path.join(logDir, `provider-${name}.jsonl`);

const VIDEO_MS = 4000;

function log(entry) {
  fs.appendFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), provider: name, ...entry }) + "\n");
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const send = (code, obj) => {
    res.writeHead(code, { "content-type": "application/json", "x-mock-provider": name });
    res.end(JSON.stringify(obj));
  };

  if (req.method === "GET" && url.pathname === "/status") {
    const requestId = url.searchParams.get("requestId") ?? "";
    const readyAt = Number(requestId.split(":").pop());
    log({ kind: "status", requestId });
    if (Number.isFinite(readyAt) && Date.now() >= readyAt) {
      return send(200, { status: "succeeded", outputUrl: "/mock/placeholder-video.mp4" });
    }
    return send(200, { status: "processing" });
  }

  if (req.method === "GET" && url.pathname === "/log") {
    const text = fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8") : "";
    res.writeHead(200, { "content-type": "text/plain" });
    return res.end(text);
  }

  if (req.method === "POST" && url.pathname === "/submit") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      let payload = {};
      try { payload = JSON.parse(body || "{}"); } catch {}
      const authHash = createHash("sha256").update(req.headers.authorization ?? "").digest("hex").slice(0, 8);
      log({ kind: "submit", authHash, type: payload.type, prompt: payload.prompt, model: payload.model, refs: Array.isArray(payload.refs) ? payload.refs : [] });
      const type = payload.type === "video" ? "video" : "image";
      // 可重复触发的失败场景：提示词包含 [fail] 时返回 500
      if (String(payload.prompt ?? "").includes("[fail]")) {
        return send(500, { error: "mock_provider_forced_failure" });
      }
      if (type === "image") {
        return send(200, { status: "succeeded", outputUrl: "/mock/placeholder-image.png" });
      }
      const readyAt = Date.now() + VIDEO_MS;
      return send(200, { status: "processing", providerRequestId: `${name}:${readyAt}` });
    });
    return;
  }

  send(404, { error: "not found" });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`[mock-provider:${name}] listening on http://127.0.0.1:${port}`);
});
