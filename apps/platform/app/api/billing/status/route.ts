import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

// Lightweight billing-state probe for the client past-due modal. Returns
// pastDue=true only for a real subscriber whose renewal payment failed (the
// webhook sets profiles.payment_past_due). Generation is blocked server-side
// regardless; this just drives the nag UI.
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ pastDue: false });

  const admin = createAdminClient();
  const { data } = await admin
    .from("profiles")
    .select("plan, payment_past_due")
    .eq("id", user.id)
    .single();

  return NextResponse.json({
    pastDue: data?.payment_past_due === true && !!data?.plan,
  });
}
