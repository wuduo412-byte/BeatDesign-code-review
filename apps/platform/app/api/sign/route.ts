import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSafeUserPath } from "@/lib/storage-path";

// Re-sign a storage object the caller already owns. Signed preview URLs expire
// (uploads + generation outputs), so persisted thumbnails (drafts, elements,
// history) eventually 404 and render as a broken image. The client's RefImage
// component calls this on load-error to mint a fresh URL. Ownership is enforced
// exactly like /api/generate: a storage PATH must be under the user's prefix,
// or a jobId must be the user's own succeeded job.
const TTL = 60 * 60 * 24; // 24h — long enough for a working session

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let body: { path?: string; jobId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const admin = createAdminClient();

  // By storage path (uploads: `${uid}/inputs/...`, outputs: `${uid}/...`).
  if (body.path) {
    const path = body.path.trim();
    // Reject traversal (`..`) / absolute / doubled-slash paths — startsWith
    // alone would let `${uid}/../${victim}/...` escape the caller's prefix.
    if (!isSafeUserPath(path, user.id)) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const signed = await admin.storage.from("generations").createSignedUrl(path, TTL);
    if (signed.error || !signed.data) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ url: signed.data.signedUrl });
  }

  // By job id: re-sign the job's output file (named `${uid}/${jobId}[-n].ext`).
  if (body.jobId) {
    const { data: job } = await admin
      .from("jobs")
      .select("user_id, status, hidden_at")
      .eq("id", body.jobId.trim())
      .single();
    if (!job || job.user_id !== user.id || job.status !== "succeeded" || job.hidden_at) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const { data: files } = await admin.storage
      .from("generations")
      .list(user.id, { search: body.jobId.trim() });
    const first = files?.find((f) => f.name.startsWith(body.jobId!.trim()));
    if (!first) return NextResponse.json({ error: "Not found" }, { status: 404 });
    const signed = await admin.storage
      .from("generations")
      .createSignedUrl(`${user.id}/${first.name}`, TTL);
    if (signed.error || !signed.data) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ url: signed.data.signedUrl });
  }

  return NextResponse.json({ error: "Nothing to sign" }, { status: 400 });
}
