import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logEvent } from "@/lib/audit";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const runtime = "nodejs";

// Public abuse / content-report intake. Powers the /legal/report form (the
// channel our legal pages promise). Auth is NOT required — a victim reporting
// non-consensual imagery may not have an account — but if the reporter IS
// signed in we attach their id for follow-up. Every report lands in the
// admin-only event_log via logEvent; nothing raw is ever returned to the client.
const CATEGORIES = ["ncii", "deepfake", "csam", "copyright", "other"] as const;
type Category = (typeof CATEGORIES)[number];

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      category?: string;
      targetJobId?: string;
      message?: string;
      email?: string;
    };

    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (message.length < 1 || message.length > 4000) {
      return NextResponse.json(
        { error: "Please describe the issue (up to 4000 characters)." },
        { status: 400 },
      );
    }

    const category: Category = CATEGORIES.includes(body.category as Category)
      ? (body.category as Category)
      : "other";
    const targetJobId =
      typeof body.targetJobId === "string" && body.targetJobId.trim()
        ? body.targetJobId.trim().slice(0, 200)
        : null;
    const email =
      typeof body.email === "string" && body.email.trim()
        ? body.email.trim().slice(0, 320)
        : null;

    const admin = createAdminClient();

    // Rate-limit per IP so the public endpoint can't be flooded.
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0] ?? "anon";
    const { data: allowed } = await admin.rpc("rate_limit_hit", {
      p_key: `report:${ip}`,
      p_max: 5,
      p_window_seconds: 3600,
    });
    if (allowed === false) {
      return NextResponse.json(
        { error: "Too many reports — try again later." },
        { status: 429 },
      );
    }

    // Capture the reporter's id only if they happen to be signed in.
    let signedInUserId: string | null = null;
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      signedInUserId = user?.id ?? null;
    } catch {
      // Anonymous reporter — expected; leave userId null.
    }

    await logEvent(admin, {
      level: category === "csam" || category === "ncii" ? "error" : "warn",
      category: "security",
      summary: `User report: ${category}`,
      userId: signedInUserId ?? null,
      // event_log.job_id is `uuid references jobs(id)`. The public form asks for
      // a "Link or job ID", so reporters naturally paste a URL — that failed the
      // uuid cast, Postgres rejected the whole INSERT, and logEvent swallowed
      // the error, silently discarding abuse/NCII reports while the reporter saw
      // a success screen. Only pass a real uuid; the raw string is kept in
      // `detail` either way, so nothing the reporter typed is lost.
      jobId: targetJobId && UUID_RE.test(targetJobId) ? targetJobId : null,
      detail: { message, reporterEmail: email, targetJobId },
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("report intake failed:", (e as Error).message);
    return NextResponse.json(
      { error: "Could not submit — try again." },
      { status: 500 },
    );
  }
}
