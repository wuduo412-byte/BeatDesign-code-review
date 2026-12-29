import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Handles the magic-link click AND the OAuth (Google) code exchange:
//  - PKCE code flow: ?code=...                    -> exchangeCodeForSession
//  - token_hash flow: ?token_hash=...&type=email  -> verifyOtp
//
// Post-auth destination: an explicit ?next= wins (e.g. /plans checkout
// intent); otherwise route by subscription status — subscribers land in the
// studio, fresh accounts land on /plans to pick one.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const nextParam = searchParams.get("next");
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const supabase = await createClient();

  let ok = false;
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    ok = !error;
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    ok = !error;
  }
  if (!ok) return NextResponse.redirect(`${origin}/login?error=link`);

  // Only same-origin relative paths from ?next=.
  if (nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")) {
    return NextResponse.redirect(`${origin}${nextParam}`);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("plan, comp_plan, role")
      .eq("id", user.id)
      .single();
    const subscribed =
      profile?.role === "admin" || !!profile?.plan || !!profile?.comp_plan;
    return NextResponse.redirect(`${origin}${subscribed ? "/explore" : "/plans"}`);
  }
  return NextResponse.redirect(`${origin}/explore`);
}
