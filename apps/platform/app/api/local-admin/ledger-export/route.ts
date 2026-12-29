import { requireAdmin } from "@/lib/local/admin-api";
import { ledgerFilters, loadLedger } from "@/lib/local/admin-ledger";

function csvText(value: string) {
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export async function GET(request: Request) {
  const guard = await requireAdmin();
  if (guard.error) return guard.error;
  const filters = ledgerFilters(Object.fromEntries(new URL(request.url).searchParams));
  const { rows } = await loadLedger(filters);
  const lines = ["时间,用户邮箱,类型,变动,余额后,备注",
    ...rows.map((row) => [
      csvText(new Date(row.created_at).toISOString()), csvText(row.email ?? ""),
      csvText(row.adjustment_reason ?? row.reason), row.delta, row.balance_after, csvText(row.description ?? ""),
    ].join(","))];
  return new Response("\uFEFF" + lines.join("\r\n") + "\r\n", { headers: {
    "content-type": "text/csv; charset=utf-8",
    "content-disposition": 'attachment; filename="credit-ledger.csv"',
    "cache-control": "no-store",
  } });
}
