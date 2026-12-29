import { FEATURE_LOCKS, FeatureLock } from "@/components/app/feature-lock";
import { planAllows } from "@/lib/plans";
import { AppBar } from "@/components/app/app-bar";
import {
  UpscaleStudio,
  type UpscaleHistoryItem,
  type UpscaleRecent,
} from "@/components/app/upscale-studio";
import { requireSubscription } from "@/lib/session";

// Upscale studio — Topaz image/video enhancement. Subscription-gated page;
// the Plus feature-gate renders as a locked CTA inside.
export default async function UpscalePage() {
  const { supabase, session } = await requireSubscription();

  const adminUnlocked = session.role === "admin" && session.planOverride == null;
  if (!adminUnlocked && !planAllows(session.effectivePlan, "upscale")) {
    return (
      <div className="flex min-h-dvh flex-col">
        <AppBar
          email={session.email}
          balance={session.balance}
          isAdmin={session.role === "admin"}
          plan={session.effectivePlan}
        />
        <FeatureLock {...FEATURE_LOCKS.upscale} />
      </div>
    );
  }

  const { data: jobs } = await supabase
    .from("jobs")
    .select("id, type, output_media_url, params")
    .eq("status", "succeeded")
    .not("model", "like", "topaz-%")
    .order("created_at", { ascending: false })
    .limit(12);

  // Past + in-flight upscales (processing rows resume polling client-side so
  // a refresh never loses a running job).
  const { data: upJobs } = await supabase
    .from("jobs")
    .select("id, type, status, output_media_url, credits_cost, params")
    .like("model", "topaz-%")
    .in("status", ["queued", "processing", "succeeded", "failed"])
    .order("created_at", { ascending: false })
    .limit(10);

  const history: UpscaleHistoryItem[] = (upJobs ?? []).map((j: Record<string, any>) => ({
    jobId: j.id as string,
    kind: (j.type === "video" ? "video" : "image") as "video" | "image",
    url: j.output_media_url as string | null,
    status:
      j.status === "succeeded"
        ? "succeeded"
        : j.status === "failed"
          ? "failed"
          : "processing",
    cost: j.credits_cost as number,
    factor: Number((j.params as Record<string, unknown> | null)?.upscale_factor) || undefined,
  }));

  const recent: UpscaleRecent[] = (jobs ?? [])
    .filter((j: Record<string, any>) => j.output_media_url)
    .map((j: Record<string, any>) => ({
      jobId: j.id as string,
      kind: (j.type === "video" ? "video" : "image") as "video" | "image",
      url: j.output_media_url as string,
      seconds:
        j.type === "video"
          ? Number((j.params as Record<string, unknown> | null)?.seconds ?? 5)
          : undefined,
    }));

  return (
    <div className="flex h-dvh flex-col">
      <AppBar
        email={session.email}
        balance={session.balance}
        isAdmin={session.role === "admin"}
        plan={session.effectivePlan}
      />
      <UpscaleStudio
        balance={session.balance}
        passthrough={session.adminPassthrough}
        plan={session.effectivePlan}
        isAdmin={session.role === "admin" && session.planOverride == null}
        recent={recent}
        history={history}
      />
    </div>
  );
}
