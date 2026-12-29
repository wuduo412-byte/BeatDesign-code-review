import { NextResponse } from "next/server";
import { getDb } from "@/lib/local/pg";
import { cookies } from "next/headers";
import {
  ADMIN_COOKIE, SESSION_COOKIE,
  createSession,
  createUser,
  destroySession,
  findUserByEmail,
  getSessionUser,
  verifyPassword,
} from "@/lib/local/auth";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  if (url.searchParams.get("me")) {
    const store = await cookies();
    const user = await getSessionUser(store.get(SESSION_COOKIE)?.value);
    return NextResponse.json({
      data: { user: user ? { id: user.id, email: user.email } : null },
      error: null,
    });
  }
  return NextResponse.json({ error: { message: "unsupported" } }, { status: 400 });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const action = body.action;

  if (action === "logout") {
    const store = await cookies();
    await destroySession(store.get(SESSION_COOKIE)?.value);
    const res = NextResponse.json({ data: { user: null }, error: null });
    res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
    return res;
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  if (!email.includes("@")) {
    return NextResponse.json({ data: null, error: { message: "Enter a valid email address." } }, { status: 400 });
  }
  if (password.length < 6) {
    return NextResponse.json(
      { data: null, error: { message: "Password must be at least 6 characters." } },
      { status: 400 },
    );
  }

  try {
    let user;
    if (action === "register") {
      user = await createUser(email, password);
      // 公开注册只创建普通客户。管理员只能由 scripts/create-admin.mjs 初始化，
      // 注册接口不接受任何角色字段，也不存在按邮箱提权的分支。
    } else if (action === "login") {
      const found = await findUserByEmail(email);
      if (!found || !verifyPassword(password, found.encrypted_password)) {
        return NextResponse.json(
          { data: null, error: { message: "Invalid login credentials" } },
          { status: 401 },
        );
      }
      user = { id: found.id, email: found.email };
    } else {
      return NextResponse.json({ data: null, error: { message: "unknown action" } }, { status: 400 });
    }

    const admin=body.scope==="admin" && action==="login";
    if(admin && !(await (await getDb()).query("select 1 from profiles where id=$1 and role='admin' and not suspended",[user.id])).rows.length)
      return NextResponse.json({error:{message:"需要可用的管理员账号"}},{status:403});
    const token = await createSession(user.id);
    const res = NextResponse.json({ data: { user: { id: user.id, email: user.email } }, error: null });
    res.cookies.set(admin?ADMIN_COOKIE:SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    return NextResponse.json(
      { data: null, error: { message: msg.includes("already") ? "This email is already registered — sign in instead." : msg } },
      { status: 400 },
    );
  }
}
