import { getDb } from "@/lib/local/pg";

export async function getCreditValueCents() {
  const db = await getDb();
  const { rows } = await db.query<{ value: string }>(
    "select value from public.app_settings where key='credit_value_cents'",
  );
  return parseInt(rows[0]?.value ?? "1", 10);
}

export function modelEconomics(creditsPerUnit: number | null, costCents: number | null, rate: number) {
  if (creditsPerUnit === null || costCents === null) return null;
  const price = BigInt(creditsPerUnit) * BigInt(rate);
  const margin = price - BigInt(costCents);
  const bp = price === BigInt(0) ? null : margin * BigInt(10000) / price;
  const absolute = bp === null ? null : bp < BigInt(0) ? -bp : bp;
  const percent = absolute === null ? null :
    (margin < BigInt(0) ? "-" : "") + String(absolute / BigInt(100)) +
    (absolute % BigInt(100) ? "." + String(absolute % BigInt(100)).padStart(2, "0") : "");
  return {
    price: String(price), margin: String(margin), percent,
    tone: margin < BigInt(0) ? "negative" : price > BigInt(0) && margin * BigInt(5) < price ? "low" : "normal",
  };
}

export async function completedEconomics(period: "today" | "week") {
  const db = await getDb();
  const { rows } = await db.query<{
    model: string; jobs: string; credits: string; revenue: string | null; cents: string | null; estimated: string;
  }>(
    `with day as (
      select date_trunc('day', now() at time zone 'Asia/Shanghai') as start
    )
    select j.model, count(*)::text as jobs, sum(j.credits_cost)::text as credits,
      case when bool_and(j.credit_value_cents_applied is not null)
        then sum(j.credits_cost::bigint * j.credit_value_cents_applied)::text end as revenue,
      case when bool_and(j.cost_cents_applied is not null) then sum(j.cost_cents_applied)::text end as cents,
      (count(*) filter (where j.economics_source is distinct from 'snapshot'))::text as estimated
    from public.jobs j cross join day
    where j.status = 'succeeded'
      and j.economics_completed_at >= ((day.start - case when $1='week' then interval '6 days' else interval '0 days' end) at time zone 'Asia/Shanghai')
      and j.economics_completed_at < ((day.start + interval '1 day') at time zone 'Asia/Shanghai')
      and not exists (select 1 from public.credit_ledger l where l.job_id = j.id and l.reason = 'refund')
    group by j.model`, [period],
  );
  return rows.map((row) => ({
    ...row,
    profit: row.cents === null || row.revenue === null ? null : String(BigInt(row.revenue) - BigInt(row.cents)),
  }));
}

function sumKnown(values: (string | null)[]) {
  if (values.some((value) => value === null)) return null;
  return String(values.reduce((total, value) => total + BigInt(value ?? "0"), BigInt(0)));
}

export async function dailyEconomics() {
  const rows = await completedEconomics("today");
  return {
    revenue: sumKnown(rows.map((row) => row.revenue)),
    cost: sumKnown(rows.map((row) => row.cents)),
    profit: sumKnown(rows.map((row) => row.profit)),
    estimated: sumKnown(rows.map((row) => row.estimated)),
  };
}
