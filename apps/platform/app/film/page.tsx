import { FEATURE_LOCKS, FeatureLock } from "@/components/app/feature-lock";
import { planAllows } from "@/lib/plans";
import { redirect } from "next/navigation";
import { AppBar } from "@/components/app/app-bar";
import { COMING_SOON } from "@/lib/config";
import { FilmHome } from "@/components/film/film-home";
import { requireSubscription } from "@/lib/session";

// Film Studio home — projects. Subscription-gated.
export default async function FilmPage() {
  const { session } = await requireSubscription();

  // Parked for launch: the nav has no link, but a typed/bookmarked URL must not
  // reach it either. Admins keep access so the feature can still be built out.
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
  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar
        email={session.email}
        balance={session.balance}
        isAdmin={session.role === "admin"}
        plan={session.effectivePlan}
      />
      <main className="flex-1">
        <FilmHome plan={session.effectivePlan} isAdmin={session.role === "admin" && session.planOverride == null} />
      </main>
    </div>
  );
}
