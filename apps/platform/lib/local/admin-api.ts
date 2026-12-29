import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, getSessionUser } from "@/lib/local/auth";
import { getDb } from "@/lib/local/pg";

export async function requireAdmin() {
  const store = await cookies();
  const user = await getSessionUser(store.get(ADMIN_COOKIE)?.value);
  if (!user) return { error: NextResponse.json({ error: "请先登录" }, { status: 401 }) };
  const db = await getDb();
  const r = await db.query<{ role: string }>(`select role from public.profiles where id=$1 and not suspended`, [user.id]);
  if (r.rows[0]?.role !== "admin") return { error: NextResponse.json({ error: "需要管理员权限" }, { status: 403 }) };
  return { user };
}
