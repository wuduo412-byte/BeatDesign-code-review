import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/ratelimit";

// Per-kind caps. These MUST stay under the Vercel Serverless request-body
// ceiling (~4.5 MB): a larger body is rejected at the platform edge, so this
// handler never runs and the browser gets an HTML 413 instead of our JSON —
// which surfaced to the user as a raw JSON parse error. fal's own limits are
// higher (video ≤50 MB), so the real ceiling here is the platform, not fal.
// Raising these requires moving uploads to a direct-to-storage signed URL.
const PLATFORM_MAX = 4 * 1024 * 1024; // 4 MB, under Vercel's ~4.5 MB body limit
const MAX_BYTES = {
  image: PLATFORM_MAX,
  video: PLATFORM_MAX,
  audio: PLATFORM_MAX,
} as const;

type Sniffed = { kind: "image" | "video" | "audio"; ext: string; contentType: string };

// Identify media by magic bytes (ignore the client Content-Type).
// Images: PNG/JPEG/WebP. Video: MP4/MOV/WebM. Audio: MP3/WAV (fal-accepted).
function sniff(b: Uint8Array): Sniffed | null {
  const ascii = (o: number, n: number) =>
    String.fromCharCode(...b.slice(o, o + n));

  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)
    return { kind: "image", ext: "png", contentType: "image/png" };
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)
    return { kind: "image", ext: "jpg", contentType: "image/jpeg" };
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP")
    return { kind: "image", ext: "webp", contentType: "image/webp" };

  if (b.length >= 12 && ascii(4, 4) === "ftyp") {
    const brand = ascii(8, 4);
    if (brand.startsWith("M4A"))
      return { kind: "audio", ext: "m4a", contentType: "audio/mp4" };
    if (brand.startsWith("qt"))
      return { kind: "video", ext: "mov", contentType: "video/quicktime" };
    return { kind: "video", ext: "mp4", contentType: "video/mp4" };
  }
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3)
    return { kind: "video", ext: "webm", contentType: "video/webm" };

  if (b.length >= 3 && ascii(0, 3) === "ID3")
    return { kind: "audio", ext: "mp3", contentType: "audio/mpeg" };
  if (b.length >= 2 && b[0] === 0xff && (b[1] & 0xe0) === 0xe0)
    return { kind: "audio", ext: "mp3", contentType: "audio/mpeg" };
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WAVE")
    return { kind: "audio", ext: "wav", contentType: "audio/wav" };

  return null;
}

// Uploads reference media (image / video / audio) to the private bucket and
// returns a signed URL + path + detected kind.
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const adminPre = createAdminClient();

  // Abuse control: uploads are UNCOSTED, so cap per user (60 / 10 min).
  const okRate = await rateLimit(adminPre, `upload:${user.id}`, 60, 600);
  if (!okRate) {
    return NextResponse.json(
      { error: "Too many uploads — slow down for a minute." },
      { status: 429 },
    );
  }

  // Uploads require an active subscription/comp (admins bypass), a suspension
  // check, and the recorded media-upload agreement (rights/consent attestation).
  const { data: prof } = await adminPre
    .from("profiles")
    .select("upload_consent_at, plan, comp_plan, role, suspended")
    .eq("id", user.id)
    .single();
  if (prof?.suspended) {
    return NextResponse.json({ error: "Your account is suspended." }, { status: 403 });
  }
  if (prof?.role !== "admin" && !(prof?.plan ?? prof?.comp_plan)) {
    return NextResponse.json(
      { error: "An active subscription is required to upload media — pick a plan first." },
      { status: 403 },
    );
  }
  if (!prof?.upload_consent_at) {
    return NextResponse.json(
      {
        error: "Please confirm the media upload agreement first.",
        needConsent: true,
      },
      { status: 428 },
    );
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file" }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) {
    return NextResponse.json(
      { error: "Unsupported file — use PNG/JPEG/WebP, MP4/MOV/WebM or MP3/WAV" },
      { status: 400 },
    );
  }
  if (bytes.length > MAX_BYTES[kind.kind]) {
    const mb = Math.round(MAX_BYTES[kind.kind] / 1024 / 1024);
    return NextResponse.json(
      { error: `${kind.kind} must be under ${mb} MB` },
      { status: 400 },
    );
  }

  const path = `${user.id}/inputs/${randomUUID()}.${kind.ext}`;

  const admin = adminPre;
  const up = await admin.storage
    .from("generations")
    .upload(path, bytes, { contentType: kind.contentType, upsert: false });
  if (up.error) {
    // Raw storage internals never reach the client.
    console.error("upload: storage error", up.error.message);
    return NextResponse.json({ error: "Upload failed — try again." }, { status: 500 });
  }

  const signed = await admin.storage
    .from("generations")
    .createSignedUrl(path, 60 * 60 * 24); // 24h — survives a working session; RefImage re-signs on expiry
  if (signed.error || !signed.data) {
    return NextResponse.json({ error: "Could not sign URL" }, { status: 500 });
  }

  return NextResponse.json({ url: signed.data.signedUrl, path, kind: kind.kind });
}
