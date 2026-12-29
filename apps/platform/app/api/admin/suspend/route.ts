import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logEvent } from "@/lib/audit";

// Admin-only: suspend / un-suspend a user. Required for AUP enforcement and by
// the fal ToS flow-down (we must be able to suspend a user on the provider's
// direction). A suspended account is blocked in /api/generate, /api/llm and
// /api/upload.
export async function POST(request: NextRequest) {
  const supabase = await createClient(true);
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

  let body: { userId?: string; suspended?: boolean; reason?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.userId || typeof body.suspended !== "boolean") {
    return NextResponse.json({ error: "Missing userId/suspended" }, { status: 400 });
  }

  const { data, error } = await admin
    .from("profiles")
    .update({
      suspended: body.suspended,
      suspended_reason: body.suspended ? (body.reason ?? "AUP violation").slice(0, 300) : null,
    })
    .eq("id", body.userId)
    .select("id");
  if (error) {
    console.error("admin suspend failed:", error.message);
    return NextResponse.json({ error: "Update failed" }, { status: 500 });
  }
  if (!data || data.length === 0) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  await logEvent(admin, {
    level: "warn",
    category: "admin",
    summary: `${body.suspended ? "Suspended" : "Un-suspended"} user by ${user.email ?? user.id}`,
    userId: body.userId,
    detail: { reason: body.reason ?? null },
  });

  return NextResponse.json({ ok: true, suspended: body.suspended });
}
