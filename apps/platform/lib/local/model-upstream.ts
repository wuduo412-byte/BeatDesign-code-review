import { approvedSite, approvalFor } from "@/lib/providers/approved-images";
import type { Transaction } from "@electric-sql/pglite";
import { isLocalProviderUrl } from "@/lib/providers/local-http";

export const modelNumber = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class UpstreamInputError extends Error {}

type Station = { id: string; key: string; name: string; base_url: string | null; enabled: boolean };
type UpstreamInput = { providerKey?: unknown; keyId?: unknown; secret?: unknown; station?: unknown };

function stationUrl(value: unknown) {
  if (typeof value !== "string" || !isLocalProviderUrl(value.trim()) && !approvedSite(value.trim())) {
    throw new UpstreamInputError("请使用本地 HTTP 模拟地址或已批准的 HTTPS 图片站点地址");
  }
  return new URL(value.trim()).href.replace(/\/+$/, "");
}

function keyText(secret: unknown) {
  if (typeof secret !== "string" || !secret.trim() || secret.trim().length > 4096) {
    throw new UpstreamInputError("请输入有效的 API Key");
  }
  return secret.trim();
}

export async function existingStationKey(tx: Pick<Transaction, "query">, providerKey: unknown, value: unknown) {
  return (await tx.query<{ id: string; enabled: boolean }>(
    "select k.id,k.enabled from public.provider_keys k join public.provider_configs p on p.id=k.provider_id " +
      "where p.key=$1 and k.secret=$2 order by k.enabled desc,k.created_at,k.id limit 1",
    [providerKey, keyText(value)],
  )).rows[0];
}

async function addStation(tx: Transaction, key: string, name: string, url: string) {
  const { rows: [station] } = await tx.query<Station>(
    "insert into public.provider_configs (key,name,base_url,enabled,priority) values ($1,$2,$3,true,100) " +
      "on conflict (key) do nothing returning id,key,name,base_url,enabled", [key, name, url],
  );
  return station;
}

async function resolveStation(tx: Transaction, input: UpstreamInput, importAddress?: string) {
  if (importAddress !== undefined) {
    const url = stationUrl(importAddress);
    await tx.query("select pg_advisory_xact_lock(hashtext('model_upstream_import_station'))");
    const { rows: [station] } = await tx.query<Station>(
      "select id,key,name,base_url,enabled from public.provider_configs where rtrim(base_url,'/')=$1 " +
        "order by enabled desc,priority,key limit 1 for update", [url],
    );
    if (station) return station;
    const parsed = new URL(url);
    const slug = [parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" ? "local" : parsed.hostname, parsed.port, parsed.pathname]
      .join("-").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70).replace(/-$/, "");
    for (let suffix = 1; suffix <= 1000; suffix++) {
      const id = suffix === 1 ? slug : slug + "-" + suffix;
      const created = await addStation(tx, id, id, url);
      if (created) return created;
    }
    throw new UpstreamInputError("无法分配站点编号，请手动新建站点");
  }

  if (input.station && typeof input.station === "object") {
    const { key, name, baseUrl } = input.station as Record<string, unknown>;
    if (typeof key !== "string" || key.length > 80 || !modelNumber.test(key)) {
      throw new UpstreamInputError("站点编号只可使用小写字母、数字及单个连字符");
    }
    if (typeof name !== "string" || !name.trim() || name.trim().length > 100) {
      throw new UpstreamInputError("请输入站点名称，最多 100 字");
    }
    const created = await addStation(tx, key, name.trim(), stationUrl(baseUrl));
    if (!created) throw new UpstreamInputError("站点编号已存在，请选择已有站点或更换编号");
    return created;
  }

  if (typeof input.providerKey !== "string" || !input.providerKey) throw new UpstreamInputError("请选择站点");
  const { rows: [station] } = await tx.query<Station>(
    "select id,key,name,base_url,enabled from public.provider_configs where key=$1 for update", [input.providerKey],
  );
  if (!station) throw new UpstreamInputError("站点不存在");
  return station;
}

export async function bindUpstream(tx: Transaction, modelKey: string, input: unknown, importAddress?: string) {
  if (!input || typeof input !== "object") throw new UpstreamInputError("请选择站点并填写 API Key");
  const request = input as UpstreamInput;
  const station = await resolveStation(tx, request, importAddress);
  if (!station.enabled) throw new UpstreamInputError("该站点已停用");
  if((await tx.query("select 1 from provider_keys where provider_id=$1 and secret like 'enc1:%'",[station.id])).rows.length) throw new UpstreamInputError("请从渠道管理添加模型，不能绕过权限验证");
  stationUrl(station.base_url);
  const approval = approvalFor(modelKey);
  if ((station.base_url?.startsWith("https:") || approval) &&
      (!approval || approval.providerKey !== station.key || approval.baseUrl !== station.base_url?.replace(/\/$/, "")))
    throw new UpstreamInputError("该模型未获准使用此站点，请核对专用测试线路");
  let key: { id: string; enabled: boolean } | undefined;
  let reused = true;
  if (typeof request.secret === "string" && request.secret.trim()) {
    const secret = keyText(request.secret);
    key = await existingStationKey(tx, station.key, secret);
    if (!key) {
      const { rows } = await tx.query<{ id: string; enabled: boolean }>(
        "insert into public.provider_keys (provider_id,secret,enabled) values ($1,$2,true) returning id,enabled",
        [station.id, secret],
      );
      key = rows[0];
      reused = false;
    }
  } else if (typeof request.keyId === "string" && /^[0-9a-f-]{36}$/i.test(request.keyId)) {
    key = (await tx.query<{ id: string; enabled: boolean }>(
      "select id,enabled from public.provider_keys where provider_id=$1 and id=$2", [station.id, request.keyId],
    )).rows[0];
  }
  if (!key) throw new UpstreamInputError("请粘贴 API Key 或选择已有 Key");
  if (!key.enabled) throw new UpstreamInputError("该 Key 已存在但已停用，请在高级管理中启用后重试");
  return bindKeyRoute(tx,modelKey,station,key,reused);
}

export async function bindKeyRoute(tx:Transaction, modelKey:string, station:Station, key:{id:string}, reused=true) {
  await tx.query("insert into public.model_configs (model_key,provider_key) values ($1,$2) " +
    "on conflict (model_key) do update set provider_key=excluded.provider_key,updated_at=now()", [modelKey, station.key]);
  await tx.query(
    "update public.model_routes set enabled=false where model_key=$1 and enabled and (provider_key<>$2 or key_id<>$3)",
    [modelKey, station.key, key.id],
  );
  await tx.query(
    "insert into public.model_routes (id,model_key,provider_key,key_id,priority,enabled) values (gen_random_uuid(),$1,$2,$3,100,true) " +
      "on conflict (model_key,provider_key,key_id) do update set priority=100,enabled=true",
    [modelKey, station.key, key.id],
  );
  return { providerKey: station.key, providerName: station.name, baseUrl: station.base_url, keyId: key.id, reused };
}

