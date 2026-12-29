import { isAdminReturnPath } from "@/lib/admin-return-path";
import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE,SESSION_COOKIE } from "@/lib/local/auth";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const admin=isAdminReturnPath(request.nextUrl.searchParams.get("next"));
  const supabase = await createClient(admin);
  await supabase.auth.signOut();
  const login = new URL("/login", request.url);
  const next = request.nextUrl.searchParams.get("next");
  if (isAdminReturnPath(next)) login.searchParams.set("next", next);
  const response=NextResponse.redirect(login, { status: 303 });
  response.cookies.delete(admin?ADMIN_COOKIE:SESSION_COOKIE);
  return response;
}
