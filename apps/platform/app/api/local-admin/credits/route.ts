import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/local/admin-api";
import { writeAdminAudit } from "@/lib/local/admin-audit";
import { getDb } from "@/lib/local/pg";

const reasons = ["人工收款", "补偿", "退款", "活动赠送", "其他"];
const isUuid = (value: unknown): value is string => typeof value === "string" &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);

export async function POST(req: Request) {
  const guard = await requireAdmin();
  if (guard.error) return guard.error;
  const { userId, delta, reason, note, idempotencyKey } = await req.json().catch(() => ({})) ?? {};
  const actor = guard.user;
  const memo = typeof note === "string" ? note.trim() : "";
  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
  if (!isUuid(userId) || !isUuid(idempotencyKey) || !Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 2147483647) {
    return bad("请输入有效的非零整数积分变动");
  }
  if (!reasons.includes(reason)) return bad("请选择调整原因");
  if ((reason === "人工收款" || reason === "其他") && !memo) return bad("此原因必须填写说明或收款备注");
  if (memo.length > 1000) return bad("备注最多 1000 个字符");
  const db = await getDb();
  const result = await db.transaction(async (tx) => {
    await tx.query("select pg_advisory_xact_lock(hashtext($1))", [idempotencyKey]);
    const { rows: [old] } = await tx.query<{ id: string; user_id: string; delta: number; balance_after: number }>(
      "select id,user_id,delta,balance_after from public.credit_ledger where adjustment_key=$1", [idempotencyKey],
    );
    if (old) return old.user_id === userId
      ? { answer: { ledgerId: old.id, delta: old.delta, balance: old.balance_after }, replayed: true as const }
      : { error: "此操作编号已用于其他账号", status: 409 };
    const { rows: [profile] } = await tx.query<{ credit_balance: number }>(
      "select credit_balance from public.profiles where id=$1 for update", [userId],
    );
    if (!profile) return { error: "找不到该用户", status: 404 };
    const before = profile.credit_balance;
    const balance = before + delta;
    if (balance < 0) return { error: "调整后余额不能为负数", status: 400 };
    if (balance > 2147483647) return { error: "调整后余额超出允许上限", status: 400 };
    const kind = delta > 0 ? "grant" : "adjust";
    const description = [actor.email, reason, memo].filter(Boolean).join(" · ");
    const { rows: [line] } = await tx.query<{ id: string }>(
      `insert into public.credit_ledger
         (user_id,delta,reason,description,adjustment_key,adjustment_reason,balance_after)
       values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [userId, delta, kind, description, idempotencyKey, reason, balance],
    );
    await tx.query("update public.profiles set credit_balance=$2 where id=$1", [userId, balance]);
    return { answer: { ledgerId: line.id, delta, balance }, before, replayed: false as const };
  });
  if (!result.answer) return bad(result.error, result.status);
  if (!result.replayed) await writeAdminAudit(actor, {
    action: "adjustCredits", targetType: "user", targetId: userId,
    before: { balance: result.before },
    after: { balance: result.answer.balance, delta, reason, ledgerId: result.answer.ledgerId },
  });
  return NextResponse.json(result.answer);
}
