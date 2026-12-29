import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, getSessionUser } from "@/lib/local/auth";
import { getDb } from "@/lib/local/pg";

export const runtime = "nodejs";

// 仅管理员：查看最近任务的原始错误（客户界面只会看到映射后的提示）。
export async function GET() {
  const store = await cookies();
  const user = await getSessionUser(store.get(ADMIN_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const db = await getDb();
  const p = await db.query<{ role: string }>(`select role from public.profiles where id=$1`, [user.id]);
  if (p.rows[0]?.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const jobs = await db.query(
    `select id, user_id, model, provider, status, credits_cost, input_media_url, error, created_at,
       cost_cents_applied, credit_value_cents_applied, economics_source, economics_completed_at
     from public.jobs order by created_at desc limit 10`,
  );
  const ledger = await db.query(
    `select id, user_id, delta, reason, model, job_id, description, order_id, created_at
     from public.credit_ledger order by created_at desc limit 15`,
  );
  return NextResponse.json({ jobs: jobs.rows, ledger: ledger.rows });
}

// 重放失败通知：再次调用退款函数，验证同一任务只退一次。
export async function POST(req: Request) {
  const store = await cookies();
  const user = await getSessionUser(store.get(ADMIN_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const db = await getDb();
  const p = await db.query<{ role: string }>(`select role from public.profiles where id=$1`, [user.id]);
  if (p.rows[0]?.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  if (body.action !== "replayRefund") return NextResponse.json({ error: "unknown action" }, { status: 400 });

  const job = await db.query<{ user_id: string; credits_cost: number; model: string; status: string }>(
    `select user_id, credits_cost, model, status from public.jobs where id=$1`,
    [body.jobId],
  );
  if (!job.rows[0]) return NextResponse.json({ error: "job not found" }, { status: 404 });
  const j = job.rows[0];
  const before = await db.query<{ credit_balance: number }>(`select credit_balance from public.profiles where id=$1`, [j.user_id]);
  const r = await db.query(`select public.refund_credits($1,$2,$3,$4,$5) as balance`, [
    j.user_id,
    j.credits_cost,
    j.model,
    body.jobId,
    "replayed refund notification",
  ]);
  return NextResponse.json({
    ok: true,
    balanceBefore: before.rows[0]?.credit_balance,
    balanceAfter: (r.rows[0] as any)?.balance,
  });
}
