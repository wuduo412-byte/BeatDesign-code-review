import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Admin-only: toggle true-cost billing for a user. With the flag on, every
// generation is charged the raw fal cost (no retail markup) — for friends
// testing on comped access whose spend comes straight off the fal balance.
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

  let body: { userId?: string; on?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.userId || typeof body.userId !== "string" || typeof body.on !== "boolean") {
    return NextResponse.json({ error: "Missing userId/on" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .update({ admin_passthrough: body.on })
    .eq("id", body.userId)
    .select("id");
  if (error) return NextResponse.json({ error: "Update failed" }, { status: 500 });
  if (!data || data.length === 0) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, on: body.on });
}
