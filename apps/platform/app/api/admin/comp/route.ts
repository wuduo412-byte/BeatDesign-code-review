import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const PLANS = new Set(["starter", "plus", "pro"]);

// Admin-only: grant/revoke comp access (friends & family). comp_plan acts as
// the user's plan whenever they have no Stripe subscription — full feature
// access without touching billing.
export async function POST(request: NextRequest) {
  const supabase = await createClient(true);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const { data: me } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();
  if (me?.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: { userId?: string; plan?: string | null };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.userId || typeof body.userId !== "string") {
    return NextResponse.json({ error: "Missing userId" }, { status: 400 });
  }
  const plan = body.plan ?? null;
  if (plan !== null && !PLANS.has(plan)) {
    return NextResponse.json({ error: "Invalid plan" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .update({ comp_plan: plan })
    .eq("id", body.userId)
    .select("id");
  if (error) return NextResponse.json({ error: "Update failed" }, { status: 500 });
  if (!data || data.length === 0) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, plan });
}
