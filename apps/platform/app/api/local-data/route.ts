import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, getSessionUser } from "@/lib/local/auth";
import { runRemoteQuery } from "@/lib/local/query";

export const runtime = "nodejs";

const columns = new Map([
  ["jobs", ["id","user_id","type","model","status","output_media_url","credits_cost","created_at"]],
  ["credit_ledger", ["id","user_id","delta","reason","model","job_id","order_id","created_at","balance_after","adjustment_reason"]],
  ["profiles", ["id","email","role","credit_balance","plan","created_at"]],
]);

// Only the browser's own safe read projections are permitted over HTTP.
export async function POST(req: Request) {
  const store = await cookies();
  const user = await getSessionUser(store.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ data: null, error: { message: "请先登录" } }, { status: 401 });
  const body = await req.json().catch(() => null);
  const allowed = columns.get(body?.table);
  const denied = () => NextResponse.json({ data: null, error: { message: "此查询不可用" } }, { status: 403 });
  if (!allowed || body.op !== "select" || body.rpc) return denied();

  const selected = body.cols == null || body.cols === "*" ? allowed :
    typeof body.cols === "string" ? body.cols.split(",").map((field: string) => field.trim()) : [];
  if (!selected.length || !selected.every((field: string) => allowed.includes(field))) return denied();
  const permitted = (items: unknown) => items === undefined ||
    Array.isArray(items) && items.length <= 20 && items.every((item) => item && allowed.includes(item.col));
  if (!permitted(body.filters) || !permitted(body.orders)) return denied();
  const limit = body.limit == null ? 500 : body.limit;
  if (!Number.isSafeInteger(limit) || limit < 0 || limit > 500) return denied();
  if (limit === 0) return NextResponse.json({ data: [], error: null });
  const out = await runRemoteQuery({ ...body, cols: selected.join(", "), limit }, { userId: user.id, admin: false });
  if (out.error) return NextResponse.json({ data: null, error: { message: "无法读取请求数据" } }, { status: 400 });
  return NextResponse.json(out);
}
