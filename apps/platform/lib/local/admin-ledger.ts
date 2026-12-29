import { getDb } from "@/lib/local/pg";

export type AdminQuery = Record<string, string | string[] | undefined>;
export const PAGE_SIZE = 50;
export const ledgerTypes = ["grant", "adjust", "spend", "refund", "expire", "reversal", "人工收款", "补偿", "退款", "活动赠送", "其他"];

export function queryText(params: AdminQuery, key: string) {
  const value = params[key];
  return typeof value === "string" ? value.trim().slice(0, 200) : "";
}

export function queryDate(params: AdminQuery, key: string) {
  const date = queryText(params, key);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(date + "T00:00:00Z");
  return Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== date || date.startsWith("0000") ? null : date;
}

export function queryPage(params: AdminQuery, key = "page") {
  const n = Number(queryText(params, key));
  return Number.isInteger(n) && n > 0 && n <= 1000000 ? n : 1;
}

export function ledgerFilters(params: AdminQuery) {
  const type = queryText(params, "type"), sign = queryText(params, "sign");
  return {
    email: queryText(params, "email"), from: queryDate(params, "from"), to: queryDate(params, "to"),
    type: ledgerTypes.includes(type) ? type : "", sign: sign === "positive" || sign === "negative" ? sign : "",
  };
}

export type LedgerEntry = {
  id: string; email: string | null; reason: string; adjustment_reason: string | null;
  delta: number; model: string | null; order_id: string | null; job_id: string | null;
  created_at: Date | string; description: string | null; balance_after: string;
};

export async function loadLedger(filters: ReturnType<typeof ledgerFilters>, page?: number) {
  const db = await getDb();
  const where = `where ($1='' or strpos(lower(coalesce(p.email,'')),lower($1))>0)
    and ($2::date is null or l.created_at >= ($2::date::timestamp at time zone 'Asia/Shanghai'))
    and ($3::date is null or l.created_at < (($3::date+1)::timestamp at time zone 'Asia/Shanghai'))
    and ($4='' or l.reason=$4 or l.adjustment_reason=$4)
    and ($5='' or ($5='positive' and l.delta>0) or ($5='negative' and l.delta<0))`;
  const values = [filters.email, filters.from, filters.to, filters.type, filters.sign];
  const { rows } = await db.query<LedgerEntry>(
    `with rolling as (
       select l.*, sum(delta) over (partition by user_id order by created_at,id
          rows between unbounded preceding and current row) as historical_balance
       from public.credit_ledger l
     )
     select l.id,p.email,l.reason,l.adjustment_reason,l.delta,l.model,l.order_id,l.job_id,
       l.created_at,l.description,coalesce(l.balance_after,l.historical_balance)::text as balance_after
     from rolling l left join public.profiles p on p.id=l.user_id
     ${where} order by l.created_at desc,l.id desc
     ${page ? "limit 50 offset $6" : ""}`, page ? [...values, (page - 1) * PAGE_SIZE] : values,
  );
  if (!page) return { rows, total: rows.length };
  const count = await db.query<{ total: string }>(
    `select count(*)::text as total from public.credit_ledger l left join public.profiles p on p.id=l.user_id ${where}`, values,
  );
  return { rows, total: Number(count.rows[0].total) };
}

export function filterQuery(params: Record<string, string | null>, page?: number, pageKey = "page") {
  const url = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) url.set(key, value);
  if (page && page > 1) url.set(pageKey, String(page));
  return url.toString();
}
