import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/billing";
import { logEvent } from "@/lib/audit";

export const runtime = "nodejs";

const BUCKET = "generations";

// Self-serve account deletion (GDPR/CCPA "right to erasure" our Privacy Policy
// promises). Each side-effect is best-effort so one failure doesn't strand the
// rest; the auth-user delete is the one that must succeed, and its FK cascade
// removes profiles / jobs / credit_ledger.
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const admin = createAdminClient();

  // (a) Cancel any live Stripe subscription so billing stops.
  try {
    const { data: profile } = await admin
      .from("profiles")
      .select("stripe_subscription_id")
      .eq("id", user.id)
      .single();
    const subId = profile?.stripe_subscription_id as string | null;
    if (subId) {
      await getStripe().subscriptions.cancel(subId);
    }
  } catch (e) {
    console.error("account delete: subscription cancel failed", (e as Error).message);
  }

  // (b) Delete the user's stored media (outputs at the folder root + uploaded
  // inputs under /inputs). Best-effort: list, collect paths, remove.
  try {
    const paths: string[] = [];
    const { data: root } = await admin.storage
      .from(BUCKET)
      .list(user.id, { limit: 1000 });
    for (const entry of root ?? []) {
      // Folder entries (e.g. "inputs") have a null id — skip; files get removed.
      if (entry.id) paths.push(`${user.id}/${entry.name}`);
    }
    const { data: inputs } = await admin.storage
      .from(BUCKET)
      .list(`${user.id}/inputs`, { limit: 1000 });
    for (const entry of inputs ?? []) {
      if (entry.id) paths.push(`${user.id}/inputs/${entry.name}`);
    }
    if (paths.length > 0) {
      await admin.storage.from(BUCKET).remove(paths);
    }
  } catch (e) {
    console.error("account delete: storage cleanup failed", (e as Error).message);
  }

  // (c) Log BEFORE deleting the row so the audit trail survives the cascade.
  await logEvent(admin, {
    level: "warn",
    category: "admin",
    summary: "Account deleted (self-serve)",
    userId: user.id,
    detail: { email: user.email },
  });

  // (d) Delete the auth user — cascades profiles / jobs / credit_ledger via
  // ON DELETE CASCADE. This one must succeed.
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    console.error("account delete: auth deleteUser failed", error.message);
    return NextResponse.json(
      { error: "Could not delete account — contact support." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
