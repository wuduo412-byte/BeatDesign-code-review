import { GlassField } from "@/src/components/liquid-glass/glass-select";
import { ledgerLabels } from "@/lib/admin-labels";
import Link from "next/link";
import { filterQuery, ledgerFilters, ledgerTypes, loadLedger, PAGE_SIZE, queryPage, type AdminQuery } from "@/lib/local/admin-ledger";
import { resolveModels } from "@/lib/local/model-registry";
import { getDb } from "@/lib/local/pg";
import { requireAdmin } from "@/lib/session";

export const metadata = { title: "订单与积分 · AI 视觉创作平台" };

type Order = {
  id: string; email: string | null; kind: string; amount_cents: string;
  credits: number; status: string; created_at: Date;
};


const date = new Intl.DateTimeFormat("zh-CN", {
  dateStyle: "short", timeStyle: "short", timeZone: "Asia/Shanghai",
});

export default async function AdminBillingPage({
  searchParams,
}: {
  searchParams: Promise<AdminQuery>;
}) {
  const params = await searchParams;
  const filters = ledgerFilters(params);
  const page = queryPage(params);
  const query = filterQuery(filters);
  await requireAdmin("/admin/billing?" + query);
  const db = await getDb();
  const [orders, ledger] = await Promise.all([
    db.query<Order>(
      `select o.id,p.email,o.kind,o.amount_cents::text as amount_cents,o.credits,o.status,o.created_at
        from public.local_orders o left join public.profiles p on p.id=o.user_id
        where ($1='' or strpos(lower(coalesce(p.email,'')),lower($1))>0)
        order by o.created_at desc limit 50`, [filters.email],
    ),
    loadLedger(filters, page),
  ]);
  const pageUrl = (number: number) => "/admin/billing?" + filterQuery(filters, number) + "#ledger";
  const models = await resolveModels();
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="text-2xl font-semibold">订单与积分</h1>
        <form className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-sm">
            客户邮箱
            <input type="search" name="email" defaultValue={filters.email}
              className="rounded-md border border-[var(--line)] bg-[var(--card)] px-3 py-2" />
          </label>
          <label className="flex flex-col text-sm">开始日期<input type="date" name="from" defaultValue={filters.from ?? ""} /></label>
          <label className="flex flex-col text-sm">结束日期<input type="date" name="to" defaultValue={filters.to ?? ""} /></label>
          <label className="flex flex-col text-sm">流水类型<GlassField name="type" defaultValue={filters.type}><option value="">全部</option>{ledgerTypes.map((type) => <option key={type} value={type}>{ledgerLabels[type] ?? type}</option>)}</GlassField></label>
          <label className="flex flex-col text-sm">变动方向<GlassField name="sign" defaultValue={filters.sign}><option value="">全部</option><option value="positive">增加</option><option value="negative">扣减</option></GlassField></label>
          <button data-glass-action="frost" className="rounded-md bg-[var(--brand)] px-4 py-2 text-sm font-semibold text-[var(--brand-ink)]">查询</button>
        </form>
      </div>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">模拟支付订单</h2>
        <div className="overflow-x-auto rounded-lg border border-[var(--line)]">
          <table className="w-full text-left text-sm [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2">
            <thead className="bg-[var(--inset)]">
              <tr><th>订单编号</th><th>客户</th><th>类型</th><th>金额</th><th>积分</th><th>状态</th><th>时间</th></tr>
            </thead>
            <tbody>
              {orders.rows.map((order) => (
                <tr key={order.id} className="border-t border-[var(--line)]">
                  <td className="font-mono text-xs">{order.id}</td><td>{order.email ?? "—"}</td>
                  <td>{ledgerLabels[order.kind] ?? "其他"}</td><td>{order.amount_cents} 美分</td>
                  <td>{order.credits}</td><td>{ledgerLabels[order.status] ?? "未知状态"}</td><td>{date.format(new Date(order.created_at))}</td>
                </tr>
              ))}
              {orders.rows.length === 0 && <tr><td colSpan={7}>暂无符合条件的订单</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <section className="space-y-3">
        <div id="ledger" className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">积分流水 · 共 {ledger.total} 条</h2>
          <a data-glass-action="frost" className="text-[var(--brand)]" href={"/api/local-admin/ledger-export?" + query}>导出当前筛选 CSV</a>
        </div>
        <div className="overflow-x-auto rounded-lg border border-[var(--line)]">
          <table className="w-full text-left text-sm [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2">
            <thead className="bg-[var(--inset)]">
              <tr><th>客户</th><th>类型</th><th>模型</th><th>积分变动</th><th>调整后余额</th><th>备注</th><th>关联订单</th><th>关联任务</th><th>时间</th></tr>
            </thead>
            <tbody>
              {ledger.rows.map((entry) => (
                <tr key={entry.id} className="border-t border-[var(--line)]">
                  <td>{entry.email ?? "—"}</td><td>{entry.adjustment_reason ?? ledgerLabels[entry.reason] ?? "其他"}</td>
                  <td>{entry.model ? models.get(entry.model)?.label ?? entry.model : "—"}</td>
                  <td>{entry.delta > 0 ? "+" : ""}{entry.delta}</td>
                  <td>{entry.balance_after}</td><td className="max-w-52 break-words">{entry.description ?? "—"}</td>
                  <td className="font-mono text-xs">{entry.order_id ?? "—"}</td>
                  <td className="font-mono text-xs">{entry.job_id ?? "—"}</td>
                  <td>{date.format(new Date(entry.created_at))}</td>
                </tr>
              ))}
              {ledger.rows.length === 0 && <tr><td colSpan={9}>暂无符合条件的流水</td></tr>}
            </tbody>
          </table>
        </div>
        <nav aria-label="流水分页" className="flex gap-3 text-sm">
          {page > 1 && <Link data-glass-action="frost" href={pageUrl(page - 1)}>上一页</Link>}
          <span>第 {page} 页 · 每页 50 条</span>
          {page * PAGE_SIZE < ledger.total && <Link data-glass-action="frost" href={pageUrl(page + 1)}>下一页</Link>}
        </nav>
      </section>
    </div>
  );
}
