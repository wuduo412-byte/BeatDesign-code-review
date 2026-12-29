import { getDb } from "./pg";
import { readLocalJobRoute } from "@/lib/providers/local-http";

// Both foreign keys cascade. Check all bindings, including disabled ones, before removing a parent.
export async function removeStationItem(kind: "deleteProvider" | "deleteKey", id: string, preview: boolean) {
  const station = kind === "deleteProvider";
  if (!id || (!station && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) return "站点或密钥编号无效";
  const db = await getDb();
  return db.transaction(async (tx) => {
    const { rows: [item] } = await tx.query<{ id: string; key: string }>(station
      ? "select id,key from public.provider_configs where key=$1 for update"
      : "select k.id,p.key from public.provider_keys k join public.provider_configs p on p.id=k.provider_id where k.id=$1 for update",
      [id]);
    if (!item) return "记录已不存在，请刷新列表";
    const reasons: string[] = [];
    const { rows: refs } = await tx.query<{ model_key: string }>(station
      ? "select model_key from public.model_configs where provider_key=$1 union select model_key from public.model_routes where provider_key=$1"
      : "select distinct model_key from public.model_routes where key_id=$1", [id]);
    if (refs.length) reasons.push("仍有关联模型（含停用绑定）：" + refs.map(r => r.model_key).join("、"));
    if (station) {
      const { rows: [keys] } = await tx.query<{ n: number }>(
        "select count(*)::int n from public.provider_keys where provider_id=$1", [item.id]);
      if (keys.n) reasons.push("站点还有 " + keys.n + " 把密钥，须单独处理");
    }
    const { rows: pending } = await tx.query<{ id: string; model: string; provider_request_id: string | null }>(
      "select id,model,provider_request_id from public.jobs where status in ('queued','processing')");
    for (const job of pending) {
      try {
        const route = readLocalJobRoute(job.provider_request_id);
        if (route && (station ? route.tag === item.key : route.keyId === item.id) ||
            !route && refs.some(r => r.model_key === job.model)) reasons.push("在途任务 " + job.id + "（" + job.model + "）");
      } catch {
        reasons.push("无法核对在途任务 " + job.id + " 的绑定");
      }
    }
    if (reasons.length) return "无法删除：" + reasons.join("；");
    if (!preview) {
      const deleted = await tx.query(station
        ? "delete from public.provider_configs p where id=$1 and not exists(select 1 from public.provider_keys where provider_id=p.id) returning id"
        : "delete from public.provider_keys k where id=$1 and not exists(select 1 from public.model_routes where key_id=k.id) returning id", [item.id]);
      if (!deleted.rows.length) return "绑定已变化，请刷新后重试";
    }
    return null;
  });
}
