import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

// Records the media-upload agreement (Higgsfield-style attestation): the user
// confirms they hold rights/consent for every person visible in media they
// upload, per the Acceptable Use Policy. /api/upload requires this stamp.
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const admin = createAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({ upload_consent_at: new Date().toISOString() })
    .eq("id", user.id);
  if (error) {
    console.error("consent: update failed", error.message);
    return NextResponse.json({ error: "Could not record consent" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

// Lets the client check whether the agreement is already on file (e.g. after
// clearing localStorage or switching devices).
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ consented: false });

  const admin = createAdminClient();
  const { data } = await admin
    .from("profiles")
    .select("upload_consent_at")
    .eq("id", user.id)
    .single();
  return NextResponse.json({ consented: !!data?.upload_consent_at });
}
