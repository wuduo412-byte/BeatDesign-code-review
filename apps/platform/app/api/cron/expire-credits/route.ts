import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 300;

// Daily maintenance cron. Credits NO LONGER EXPIRE (product decision — a
// consumer-friendly, "zero dark patterns" stance): the credit-freshness sweep
// is intentionally disabled here. The route is kept for the event-log trim
// (piggybacked so no extra Hobby cron slot is needed) and can re-enable the
// sweep later if the policy changes.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const admin = createAdminClient();
  // Trim the admin event log (30d non-errors / 90d errors).
  const { data: trimmed } = await admin.rpc("trim_event_log");
  return NextResponse.json({ ok: true, creditsExpire: false, logsTrimmed: trimmed ?? 0 });
}
