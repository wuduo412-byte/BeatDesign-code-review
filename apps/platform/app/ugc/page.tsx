import { FEATURE_LOCKS, FeatureLock } from "@/components/app/feature-lock";
import { planAllows } from "@/lib/plans";
import { redirect } from "next/navigation";
import { AppBar } from "@/components/app/app-bar";
import { COMING_SOON } from "@/lib/config";
import { UgcLab, type RecentImage } from "@/components/ugc/ugc-lab";
import { requireSubscription } from "@/lib/session";

// UGC Lab — the single-screen ad studio. Subscription-gated (Plus).
export default async function UgcPage() {
  const { supabase, session } = await requireSubscription();

  // Parked for launch (see COMING_SOON) — admins keep access to keep building.
  if (COMING_SOON.ugc && session.role !== "admin") redirect("/explore");

  const adminUnlocked = session.role === "admin" && session.planOverride == null;
  if (!adminUnlocked && !planAllows(session.effectivePlan, "video")) {
    return (
      <div className="flex min-h-dvh flex-col">
        <AppBar
          email={session.email}
          balance={session.balance}
          isAdmin={session.role === "admin"}
          plan={session.effectivePlan}
        />
        <FeatureLock {...FEATURE_LOCKS.ugc} />
      </div>
    );
  }

  // Recent succeeded images feed the character + product pickers.
  const { data: jobs } = await supabase
    .from("jobs")
    .select("id, output_media_url")
    .eq("status", "succeeded")
    .eq("type", "image")
    .order("created_at", { ascending: false })
    .limit(18);

  const recentImages: RecentImage[] = (jobs ?? [])
    .filter((j: Record<string, any>) => j.output_media_url)
    .map((j: Record<string, any>) => ({ jobId: j.id as string, url: j.output_media_url as string }));

  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar
        email={session.email}
        balance={session.balance}
        isAdmin={session.role === "admin"}
        plan={session.effectivePlan}
      />
      <main className="flex-1">
        <UgcLab
          balance={session.balance}
          passthrough={session.adminPassthrough}
          recentImages={recentImages}
          plan={session.effectivePlan}
          isAdmin={session.role === "admin" && session.planOverride == null}
        />
      </main>
    </div>
  );
}
