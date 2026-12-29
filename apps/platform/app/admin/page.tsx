import {
  AdminPanel,
  type AdminJob,
  type AdminUser,
} from "@/components/app/admin-panel";
import { requireAdmin } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import Link from "next/link";
import { getDb } from "@/lib/local/pg";
import { filterQuery, PAGE_SIZE, queryDate, queryPage, queryText, type AdminQuery } from "@/lib/local/admin-ledger";
import { dailyEconomics } from "@/lib/local/model-economics";
import { resolveModels } from "@/lib/local/model-registry";

export const metadata = { title: "用户与生成任务 · AI 视觉创作平台" };

export default async function AdminPage({ searchParams }: { searchParams: Promise<AdminQuery> }) {
  await requireAdmin();
  const admin = createAdminClient();
  const db = await getDb();
  const params = await searchParams;
  const page = queryPage(params, "jobPage");

  // Bounded: newest 500 signups (not the entire table — that ships the whole
  // user base into the server-rendered payload as the base grows).
  const { data: users } = await admin
    .from("profiles")
    .select("id, email, role, credit_balance, created_at, plan, comp_plan, admin_passthrough, suspended")
    .order("created_at", { ascending: false })
    .limit(500);

  const jobFilters = { jobStatus: queryText(params, "jobStatus"), jobModel: queryText(params, "jobModel"),
    jobFrom: queryDate(params, "jobFrom"), jobTo: queryDate(params, "jobTo") };
  const args = [jobFilters.jobStatus, jobFilters.jobModel, jobFilters.jobFrom, jobFilters.jobTo];
  const where = `where ($1='' or j.status=$1) and ($2='' or j.model=$2)
     and ($3::date is null or j.created_at >= ($3::date::timestamp at time zone 'Asia/Shanghai'))
     and ($4::date is null or j.created_at < (($4::date+1)::timestamp at time zone 'Asia/Shanghai'))`;
  const [{ rows: jobs }, { rows: [count] }] = await Promise.all([
    db.query<{ id: string; email: string | null; user_id: string; type: string; model: string; status: string; credits_cost: number; created_at: string; cost_cents_applied: number | null; credit_value_cents_applied: number | null; economics_source: string | null; refunded: boolean }>(
      `select j.id,p.email,j.user_id,j.type,j.model,j.status,j.credits_cost,j.created_at,j.cost_cents_applied,j.credit_value_cents_applied,j.economics_source,
         exists(select 1 from public.credit_ledger l where l.job_id=j.id and l.reason='refund') as refunded
       from public.jobs j left join public.profiles p on p.id=j.user_id
       ${where} order by j.created_at desc,j.id desc limit 50 offset $5`, [...args, (page - 1) * PAGE_SIZE]),
    db.query<{ total: string }>(`select count(*)::text as total from public.jobs j ${where}`, args),
  ]);
  const pageUrl = (number: number) => "/admin?" + filterQuery(jobFilters, number, "jobPage") + "#recent-jobs";
  const models = await resolveModels();
  const recentJobs: AdminJob[] = (jobs ?? []).map((j) => ({
    id: j.id as string,
    email: j.email ?? j.user_id,
    type: j.type as string,
    model: models.get(j.model as string)?.label ?? (j.model as string),
    status: j.status as string,
    credits: j.credits_cost as number,
    createdAt: j.created_at as string,
    costCents: j.cost_cents_applied,
    creditValue: j.credit_value_cents_applied,
    economicsSource: j.economics_source,
    profit: j.status === "failed" || j.refunded ? "0" :
      j.status !== "succeeded" || j.cost_cents_applied === null || j.credit_value_cents_applied === null ? null :
        String(BigInt(j.credits_cost) * BigInt(j.credit_value_cents_applied) - BigInt(j.cost_cents_applied)),
  }));

  const daily = await dailyEconomics();
  const costs = await db.query<{ model_key: string }>("select model_key from public.model_configs where cost_cents is not null");
  const known = new Set(costs.rows.map((row) => row.model_key));
  const missing = [...models.values()].filter((model) => !model.archived && !known.has(model.model_key)).length;
  return <>
    <section className="space-y-2 px-5 pt-6">
      <div className="grid gap-3 sm:grid-cols-3">
        {[["今日收入", daily.revenue], ["今日成本", daily.cost], ["今日毛利", daily.profit]].map(([label, value]) =>
          <article key={label} className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-4">
            <h2 className="text-sm text-[var(--sub)]">{label}</h2>
            <p className="mt-1 text-xl font-semibold">{value === null ? "—" : value + " 分"}</p>
          </article>
        )}
      </div>
      <p className="text-xs text-[var(--sub)]">按北京时间统计今日成功任务的下单快照；失败或退款任务不计收入。{daily.cost === null && " 今日有任务缺少成本。"}{daily.estimated !== "0" && " 含 " + daily.estimated + " 笔估算任务。"}</p>
      <Link className="text-sm text-[var(--brand)]" href="/admin/providers?cost=missing">成本未设置的模型 {missing} 个</Link>
    </section>
    <AdminPanel users={(users ?? []) as AdminUser[]} recentJobs={recentJobs}
      filters={jobFilters}
      models={[...models].map(([id, model]) => ({ id, label: model.label }))}
      paging={{ current: page, total: count.total, pageSize: PAGE_SIZE,
        prev: page > 1 ? pageUrl(page - 1) : undefined,
        next: page * PAGE_SIZE < Number(count.total) ? pageUrl(page + 1) : undefined }} />
  </>;
}
