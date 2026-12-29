import { getDb } from "./pg";
import { MODELS } from "@/lib/models";

// 把 model_configs 表里的开关与价格覆盖到代码内注册表（MODELS）上。
// computeCost 与前端模型菜单都读 MODELS，因此一处覆盖即可同步生效。

type Row = { model_key: string; enabled: boolean; credits_per_unit: number | null; provider_key: string | null };

let lastSync = 0;

export async function applyModelOverrides(force = false) {
  const now = Date.now();
  if (!force && now - lastSync < 1500) return;
  lastSync = now;
  try {
    const db = await getDb();
    const r = await db.query<Row>(
      `select model_key, enabled, credits_per_unit, provider_key from public.model_configs`,
    );
    const provs = await db.query<{ key: string; base_url: string | null; enabled: boolean }>(
      `select key, base_url, enabled from public.provider_configs`,
    );
    const provMap = new Map(provs.rows.map((p) => [p.key, p]));
    const map = new Map(r.rows.map((x) => [x.model_key, x]));
    for (const [key, def] of Object.entries(MODELS)) {
      const cfg = map.get(key);
      if (!cfg) {
        (def as any).localProviderBaseUrl = null;
        (def as any).localProviderKey = null;
        (globalThis as any).__localProviderMap?.delete(key);
        continue;
      }
      (def as any).enabled = cfg.enabled;
      if (cfg.credits_per_unit != null) (def as any).creditsPerUnit = cfg.credits_per_unit;
      const prov = cfg.provider_key ? provMap.get(cfg.provider_key) : undefined;
      (def as any).localProviderKey = cfg.provider_key ?? null;
      (def as any).localProviderBaseUrl = prov && prov.enabled ? prov.base_url : null;
      const g = globalThis as any;
      g.__localProviderMap = g.__localProviderMap ?? new Map();
      g.__localProviderMap.set(key, prov && prov.enabled ? { baseUrl: prov.base_url, key: cfg.provider_key } : null);
    }
  } catch {
    // 数据库尚未初始化时忽略
  }
}

export function isModelEnabled(key: string) {
  const def = (MODELS as any)[key];
  return def ? def.enabled !== false : false;
}
