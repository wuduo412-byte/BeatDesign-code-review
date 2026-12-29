import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const AMOUNT = 1000;

// Admin-only: grant yourself test credits without the full admin-panel flow.
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const admin = createAdminClient();
  const { data: me } = await admin
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (me?.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: newBalance, error } = await admin.rpc("grant_credits", {
    p_user: user.id,
    p_amount: AMOUNT,
    p_description: "admin self-grant (testing)",
  });
  if (error) return NextResponse.json({ error: "Grant failed" }, { status: 500 });
  return NextResponse.json({ granted: AMOUNT, balance: newBalance });
}
