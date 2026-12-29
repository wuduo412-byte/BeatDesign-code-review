import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, getSessionUser } from "@/lib/local/auth";
import { getDb } from "@/lib/local/pg";

export const runtime = "nodejs";

// 本机模拟支付：充值包与订阅直接落订单并记账，不接 Stripe。
// 幂等：同一 idempotencyKey 只处理一次；订单、余额、流水在同一事务内提交。

export async function GET() {
  const store = await cookies();
  const user = await getSessionUser(store.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });
  const db = await getDb();
  const orders = await db.query(
    `select id, kind, amount_usd, credits, plan, plan_interval, status, created_at
     from public.local_orders where user_id = $1 order by created_at desc limit 20`,
    [user.id],
  );
  return NextResponse.json({ orders: orders.rows });
}

function orderCents(value: unknown, fallback: number) {
  if (value === undefined || value === null) return String(fallback);
  if (typeof value !== "number" && typeof value !== "string") return null;
  const match = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(String(value).trim());
  if (!match) return null;
  return String(BigInt(match[1]) * BigInt(100) + BigInt((match[2] ?? "").padEnd(2, "0")));
}

export async function POST(req: Request) {
  const store = await cookies();
  const user = await getSessionUser(store.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const db = await getDb();
  const key = String(body.idempotencyKey ?? `${body.action}-${user.id}-${Date.now()}`);

  try {
    if (body.action === "topup") {
      const credits = Number(body.credits ?? 1000);
      const amount = orderCents(body.amountUsd, credits * 2);
      if (!Number.isInteger(credits) || credits < 1 || credits > 100000 || amount === null) {
        return NextResponse.json({ error: "请输入有效的模拟充值金额和积分" }, { status: 400 });
      }

      const out = await db.transaction(async (tx) => {
        const ins = await tx.query<{ id: string }>(
          `insert into public.local_orders (user_id, kind, amount_cents, amount_usd, credits, idempotency_key, status)
           values ($1,'topup',$2::bigint,$2::bigint::numeric / 100,$3,$4,'paid')
           on conflict (idempotency_key) do nothing
           returning id`,
          [user.id, amount, credits, key],
        );
        if (!ins.rows[0]) return { replayed: true };
        const orderId = ins.rows[0].id;
        const r = await tx.query<{ balance: number }>(
          `select public.local_grant_credits($1,$2,$3,$4) as balance`,
          [user.id, credits, `Mock top-up ${credits} credits`, orderId],
        );
        return { replayed: false, orderId, balance: r.rows[0].balance };
      });

      if (out.replayed) {
        const bal = await db.query<{ credit_balance: number }>(
          `select credit_balance from public.profiles where id=$1`,
          [user.id],
        );
        return NextResponse.json({ ok: true, replayed: true, balance: bal.rows[0]?.credit_balance ?? 0 });
      }
      return NextResponse.json({ ok: true, orderId: out.orderId, balance: out.balance, credits });
    }

    if (body.action === "subscribe") {
      const plan = String(body.plan ?? "plus");
      const rawInterval = String(body.interval ?? "monthly");
      const interval = rawInterval === "annual" || rawInterval === "year" ? "year" : "month";
      const credits = Number(body.credits ?? 0);
      const amount = orderCents(body.amountUsd, 0);
      if (!Number.isInteger(credits) || credits < 0 || credits > 100000 || amount === null) {
        return NextResponse.json({ error: "请输入有效的模拟订阅金额和积分" }, { status: 400 });
      }

      const out = await db.transaction(async (tx) => {
        const ins = await tx.query<{ id: string }>(
          `insert into public.local_orders (user_id, kind, amount_cents, amount_usd, credits, plan, plan_interval, idempotency_key, status)
           values ($1,'subscription',$2::bigint,$2::bigint::numeric / 100,$3,$4,$5,$6,'paid')
           on conflict (idempotency_key) do nothing
           returning id`,
          [user.id, amount, credits, plan, interval, key],
        );
        if (!ins.rows[0]) return { replayed: true };
        await tx.query(
          `update public.profiles set plan=$1, plan_interval=$2, plan_period_start=now(), payment_past_due=false
           where id=$3`,
          [plan, interval, user.id],
        );
        if (credits > 0) {
          await tx.query(`select public.local_grant_credits($1,$2,$3,$4)`, [
            user.id,
            credits,
            `Mock ${plan} subscription grant`,
            ins.rows[0].id,
          ]);
        }
        return { replayed: false, orderId: ins.rows[0].id };
      });

      const p = await db.query<{ credit_balance: number; plan: string | null }>(
        `select credit_balance, plan from public.profiles where id=$1`,
        [user.id],
      );
      return NextResponse.json({
        ok: true,
        replayed: out.replayed,
        orderId: out.orderId,
        plan: p.rows[0]?.plan,
        balance: p.rows[0]?.credit_balance,
      });
    }

    return NextResponse.json({ ok: false, error: "unknown action" }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: String(e?.message ?? e) }, { status: 500 });
  }
}
