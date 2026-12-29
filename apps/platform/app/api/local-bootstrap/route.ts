import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";

export const runtime = "nodejs";

// 本地初始化通道：仅当 .localdata/bootstrap.token 存在且请求头匹配时才生效，
// 并且系统内已有管理员时直接拒绝。客户通过公开注册无法触达这里。
const TOKEN_FILE = path.resolve(process.cwd(), ".localdata", "bootstrap.token");

export async function POST(req: Request) {
  const header = req.headers.get("x-bootstrap-token") ?? "";
  if (!fs.existsSync(TOKEN_FILE)) {
    return NextResponse.json({ error: "bootstrap token not present" }, { status: 403 });
  }
  const expected = fs.readFileSync(TOKEN_FILE, "utf8").trim();
  if (!header || header !== expected) {
    return NextResponse.json({ error: "invalid bootstrap token" }, { status: 403 });
  }

  const { getDb } = await import("@/lib/local/pg");
  const { createUser, findUserByEmail } = await import("@/lib/local/auth");
  const db = await getDb();

  const admins = await db.query<{ n: number }>(
    `select count(*)::int as n from public.profiles where role='admin'`,
  );
  if ((admins.rows[0]?.n ?? 0) > 0) {
    fs.rmSync(TOKEN_FILE, { force: true });
    return NextResponse.json({ error: "an admin already exists" }, { status: 409 });
  }

  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  if (!email.includes("@") || password.length < 6) {
    return NextResponse.json({ error: "invalid email or password" }, { status: 400 });
  }

  let id: string;
  const existing = await findUserByEmail(email);
  if (existing) {
    id = existing.id;
    const { hashPassword } = await import("@/lib/local/auth");
    await db.query(`update auth.users set encrypted_password=$2, email_confirmed_at=now() where id=$1`, [
      id,
      hashPassword(password),
    ]);
  } else {
    const u = await createUser(email, password);
    id = u.id;
  }

  await db.query(`update public.profiles set role='admin' where id=$1`, [id]);
  const check = await db.query<{ role: string }>(`select role from public.profiles where id=$1`, [id]);
  fs.rmSync(TOKEN_FILE, { force: true });
  return NextResponse.json({ ok: true, email, role: check.rows[0]?.role });
}
