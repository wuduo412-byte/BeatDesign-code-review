import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/local/admin-api";

// All manual changes now go through the transactional, idempotent adjustment.
export async function POST() {
  const guard = await requireAdmin();
  if (guard.error) return guard.error;
  return NextResponse.json({ error: "请在用户列表使用「调整积分」" }, { status: 410 });
}
