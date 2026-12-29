import type { JobRow } from "@/lib/jobs";
import { getDb } from "@/lib/local/pg";

type Order = Pick<JobRow, "id" | "user_id" | "type" | "model" | "provider" | "prompt" | "params" |
  "input_media_url" | "credits_cost"> & { description: string; unitCost?:number; connection?: import("./image-policy").ImageAccess|null };

export async function createGenerationJob(order: Order) {
  const db = await getDb();
  return db.transaction(async (tx) => {
    // A disable, permission change or rebind during validation must win before the debit.
    if (order.connection) {
      const c=order.connection;
      const valid=await tx.query(
        "select 1 from model_configs m join model_routes r on r.model_key=m.model_key and r.provider_key=m.provider_key " +
        "join provider_configs p on p.key=r.provider_key join provider_keys k on k.id=r.key_id and k.provider_id=p.id " +
        "join app_settings a on a.key='image_access:'||m.model_key " +
        "where m.model_key=$1 and m.enabled and not m.archived and r.enabled and p.enabled and k.enabled and r.id=$2 " +
        "and k.id=$3 and m.upstream_model=$4 and p.base_url=$5 and a.value::jsonb=$6::jsonb for share",
        [order.model,c.routeId,c.keyId,c.upstream,c.baseUrl,JSON.stringify(c)]);
      if (!valid.rows.length) throw new Error("image_connection_changed");
    }
    const { rows: [job] } = await tx.query<JobRow>(
      `with pricing as (
         select coalesce($11::int,cost_cents) as cost_cents, coalesce(
           (select value::int from public.app_settings where key = 'credit_value_cents'), 1
         ) as rate
         from (values ($4::text)) requested(model_key)
         left join public.model_configs using (model_key)
       )
       insert into public.jobs (id, user_id, type, model, provider, status, prompt, params, input_media_url,
         credits_cost, cost_cents_applied, credit_value_cents_applied, economics_source)
       select $1, $2, $3, $4, $5, 'queued', $6, $7::jsonb, $8, $9,
         (cost_cents::bigint * $10::int)::int, rate,
         case when cost_cents is null then 'estimated' else 'snapshot' end
       from pricing on conflict (id) do nothing returning *`,
      [order.id, order.user_id, order.type, order.model, order.provider, order.prompt,
        JSON.stringify(order.params), order.input_media_url, order.credits_cost,
        order.type === "video" ? order.params.seconds : order.params.count ?? 1,order.unitCost??null],
    );
    if (!job) {
      const { rows: [existing] } = await tx.query<JobRow>(
        "select * from public.jobs where id=$1 and user_id=$2", [order.id, order.user_id],
      );
      if (!existing) throw new Error("Job ID conflict");
      return { job: existing, created: false };
    }
    if (order.credits_cost > 0) {
      await tx.query("select public.spend_credits($1,$2,$3,$4,$5)",
        [order.user_id, order.credits_cost, order.model, order.id, order.description]);
    }
    return { job, created: true };
  });
}
