import { AppBar } from "@/components/app/app-bar";
import { CreateApp, type RecentItem } from "@/components/app/create-app";
import { FEATURE_LOCKS, FeatureLock } from "@/components/app/feature-lock";
import { planAllows } from "@/lib/plans";
import { requireSubscription } from "@/lib/session";
import { expandJobOutputs, type JobRow } from "@/lib/history";
import { resolveModels } from "@/lib/local/model-registry";
import { type ModelKey, type ModelType } from "@/lib/models";

// Shared server loader for the /image and /video studio pages.
// Subscription-gated: unsubscribed users are redirected to /plans.
export async function StudioPage({
  mode,
  searchParams,
}: {
  mode: ModelType;
  searchParams: Promise<{ model?: string }>;
}) {
  const { supabase, session } = await requireSubscription();
  const { model } = await searchParams;

  // Video access: Plus+ and admins only. Free and Starter are image-only, so
  // both hit the Plus lock screen on /video.
  const adminUnlocked = session.role === "admin" && session.planOverride == null;
  const videoAllowed = planAllows(session.effectivePlan, "video");
  if (mode === "video" && !adminUnlocked && !videoAllowed) {
    return (
      <div className="flex min-h-dvh flex-col">
        <AppBar
          email={session.email}
          balance={session.balance}
          isAdmin={session.role === "admin"}
          plan={session.effectivePlan}
        />
        <FeatureLock {...FEATURE_LOCKS.video} />
      </div>
    );
  }

  // ?model= preselect (from nav mega-menu / explore tiles); must match the mode.
  const key = model as ModelKey | undefined;
  const registry = await resolveModels();
  const models = Object.fromEntries([...registry].flatMap(([id, entry]) =>
    entry.def && entry.enabled && !entry.archived && entry.type === mode &&
      (entry.builtin ? !entry.provider_key || entry.route_available : entry.route_available) ? [[id, entry.def] as const] : []));
  const initialModel = key && Object.hasOwn(models, key) ? key : undefined;
  if (Object.keys(models).length === 0) return <main className="p-6">暂无可用模型</main>;

  // In-flight jobs so a refresh resumes the progress UI instead of losing it.
  // Filter to THIS studio's mode and carry real metadata (units + model/prompt/
  // params/credits) so the resumed tile shows the correct info and counts the
  // right number of concurrency lanes (an image batch of N is N lanes).
  const { data: inflight } = await supabase
    .from("jobs")
    .select("id, type, model, prompt, params, credits_cost")
    .in("status", ["queued", "processing"])
    .eq("type", mode)
    .order("created_at", { ascending: false })
    .limit(10);
  const activeJobs = (inflight ?? []).map((j: Record<string, any>) => {
    const p = (j.params ?? {}) as Record<string, unknown>;
    const count = Number(p.count);
    return {
      id: j.id as string,
      type: j.type as "image" | "video",
      units: Number.isFinite(count) && count > 0 ? count : 1,
      model: j.model as string,
      prompt: (j.prompt as string | null) ?? "",
      params: p,
      credits: (j.credits_cost as number | null) ?? 0,
    };
  });

  const { data: jobs } = await supabase
    .from("jobs")
    .select("id, type, model, output_media_url, prompt, params, credits_cost, created_at")
    .eq("status", "succeeded")
    .order("created_at", { ascending: false })
    .limit(15);

  // Expand batch jobs so every output shows as its own tile (a batch of N is
  // one job with N results in params.outputs).
  const recent: RecentItem[] = (jobs ?? []).flatMap((j: Record<string, any>) =>
    expandJobOutputs(j as JobRow).map((it) => ({
      id: it.id,
      jobId: it.jobId,
      path: it.path,
      type: it.type,
      url: it.url,
      model: it.model ?? undefined,
      prompt: it.prompt ?? undefined,
      params: it.params ?? undefined,
      credits: it.credits ?? undefined,
      createdAt: it.createdAt ?? undefined,
    })),
  );

  return (
    <CreateApp
      mode={mode}
      operatedModels={models}
      configured
      email={session.email}
      balance={session.balance}
      recent={recent}
      isAdmin={session.role === "admin" && session.planOverride == null}
      initialModel={initialModel}
      passthrough={session.adminPassthrough}
      plan={session.effectivePlan}
      activeJobs={activeJobs}
    />
  );
}
