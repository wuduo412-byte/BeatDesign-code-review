import { approvedRoute } from "@/lib/providers/approved-images";
import { setTimeout as delay } from "node:timers/promises";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/local/admin-api";
import { getDb } from "@/lib/local/pg";
import type { ModelKey } from "@/lib/models";
import { resolveModels } from "@/lib/local/model-registry";
import { LocalHttpProvider } from "@/lib/providers/local-http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const guard = await requireAdmin();
  if (guard.error) return guard.error;
  const { modelKey } = (await request.json().catch(() => null)) ?? {};
  const entry = typeof modelKey === "string" ? (await resolveModels()).get(modelKey) : undefined;
  if (!entry?.def || entry.archived) {
    return NextResponse.json({ ok: false, error: "无效的模型编号" }, { status: 400 });
  }

  if (!entry.route_available || !approvedRoute(entry,guard.user.id,true))
    return NextResponse.json({ok:false,error:"线路未启用或未批准单独测试，未发送请求"},{status:403});
  const db = await getDb();
  const model = entry.def;
  const signal = AbortSignal.timeout(model.type === "video" ? 15000 : 30000);
  const start = performance.now();
  const { rows: [config] } = await db.query<{ provider_key: string | null; base_url: string | null }>(
    `select m.provider_key, p.base_url from public.model_configs m
     left join public.provider_configs p on p.key=m.provider_key where m.model_key=$1`,
    [modelKey],
  );
  const selection = { provider: config?.provider_key ?? null, keyShort: null as string | null, keyId: null as string | null };
  let ok = false;
  let error: string | undefined;
  try {
    if (entry.access) throw new Error("请在模型列表使用免费权限验证");
    if (!config?.provider_key) throw new Error("模型未绑定站点");
    const provider = new LocalHttpProvider(config.base_url, model.type, config.provider_key, entry.upstream_model, entry.route_id);
    let result = await provider.submit({
      model: modelKey as ModelKey,
      type: model.type,
      prompt: "Platform model route test",
      params: { ...(model.type === "video" ? { seconds: 5 } : { count: 1 }), ...entry.params },
    }, { signal, onSelection: (route) => Object.assign(selection, route) });
    if (model.type === "image") {
      const requestId = result.providerRequestId;
      while (result.status === "processing" && requestId) {
        await delay(500, undefined, { signal });
        result = await provider.status(requestId, signal);
      }
      ok = result.status === "succeeded" && Boolean(result.outputUrl || result.outputUrls?.length);
    } else {
      ok = result.status === "succeeded" || result.status === "processing";
    }
    if (!ok) error = result.error ?? "上游未返回可用结果";
  } catch (cause) {
    error = signal.aborted ? String(signal.reason.message) : cause instanceof Error ? cause.message : String(cause);
  }

  const ms = Math.round(performance.now() - start);
  const { provider, keyId, keyShort } = selection;
  await db.query(
    `insert into public.event_log (level, category, user_id, summary, detail)
     values ($1,'admin',$2,'模型线路测试',$3::jsonb)`,
    [ok ? "info" : "error", guard.user.id, JSON.stringify({ kind: "model_test", modelKey, provider, keyId, keyShort, ok, ms })],
  );

  return NextResponse.json(model.type === "video" && ok
    ? { ok, ms, submitted: true }
    : { ok, ms, provider, keyShort, ...(error ? { error: error.slice(0, 300) } : {}) },
    { status: ok ? 200 : 502 });
}
