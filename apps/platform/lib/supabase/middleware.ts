import { NextResponse, type NextRequest } from "next/server";

// 本地模式：proxy 只做 Cookie 存在性判定与路由跳转，真正的鉴权在 API / 页面里完成。
const PUBLIC_PATHS = ["/login", "/admin-access", "/auth", "/dev", "/plans", "/legal"];
const SESSION_COOKIE = "sb-local-session";

function isPublic(path: string) {
  if (path === "/") return true;
  return PUBLIC_PATHS.some((p) => path === p || path.startsWith(p + "/"));
}

export async function updateSession(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path.startsWith("/api")) return NextResponse.next({ request });

  if (path === "/login") {
    const next = request.nextUrl.searchParams.get("next");
    const studio = new URL(process.env.STUDIO_PUBLIC_URL ?? "http://localhost:3030");
    const target = URL.canParse(next ?? "") ? new URL(next!) : null;
    if (target?.origin === studio.origin) {
      const locale = /^\/(zh|ja)(?=\/|$)/.exec(target.pathname)?.[0] ?? "";
      const nextPath = target.pathname + target.search;
      return NextResponse.redirect(new URL(`${locale}/sign-in?${new URLSearchParams({ next: nextPath })}`, studio));
    }
  }

  const admin = path === "/admin" || path.startsWith("/admin/");
  const hasSession = Boolean(request.cookies.get(admin ? "sb-local-admin" : SESSION_COOKIE)?.value);

  if (!hasSession && !isPublic(path)) {
    const redirect = request.nextUrl.clone();
    redirect.pathname = "/login";
    redirect.search = "";
    if (path === "/admin" || path.startsWith("/admin/")) {
      redirect.searchParams.set("next", path + request.nextUrl.search);
    }
    return NextResponse.redirect(redirect);
  }
  if (hasSession && path === "/login" && !request.nextUrl.searchParams.has("next")) {
    const redirect = request.nextUrl.clone();
    redirect.pathname = "/explore";
    return NextResponse.redirect(redirect);
  }
  return NextResponse.next({ request });
}
