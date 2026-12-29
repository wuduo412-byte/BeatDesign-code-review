import { FEATURE_LOCKS, FeatureLock } from "@/components/app/feature-lock";
import { planAllows } from "@/lib/plans";
import { redirect } from "next/navigation";
import { AppBar } from "@/components/app/app-bar";
import { COMING_SOON } from "@/lib/config";
import { FilmConsole, type RecentMedia } from "@/components/film/film-console";
import { requireSubscription } from "@/lib/session";

// Film Studio wizard — one project's directing session. Subscription-gated.
export default async function FilmStudioPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  const { supabase, session } = await requireSubscription();

  // Parked for launch (see COMING_SOON) — admins keep access to keep building.
  if (COMING_SOON.film && session.role !== "admin") redirect("/explore");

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
        <FeatureLock {...FEATURE_LOCKS.film} />
      </div>
    );
  }
  const { project } = await searchParams;
  if (!project) redirect("/film");

  // Recent succeeded media: images feed the frame pickers, images + videos
  // feed the movie panel (reference media).
  const { data: jobs } = await supabase
    .from("jobs")
    .select("id, output_media_url, type")
    .eq("status", "succeeded")
    .in("type", ["image", "video"])
    .order("created_at", { ascending: false })
    .limit(24);

  const recentMedia: RecentMedia[] = (jobs ?? [])
    .filter((j: Record<string, any>) => j.output_media_url)
    .map((j: Record<string, any>) => ({
      jobId: j.id as string,
      url: j.output_media_url as string,
      kind: j.type === "video" ? ("video" as const) : ("image" as const),
    }));

  return (
    <div className="flex h-dvh flex-col">
      <AppBar
        email={session.email}
        balance={session.balance}
        isAdmin={session.role === "admin"}
        plan={session.effectivePlan}
      />
      <FilmConsole
        projectId={project}
        balance={session.balance}
        passthrough={session.adminPassthrough}
        recentMedia={recentMedia}
        plan={session.effectivePlan}
        isAdmin={session.role === "admin" && session.planOverride == null}
      />
    </div>
  );
}
