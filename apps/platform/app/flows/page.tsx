import { FEATURE_LOCKS, FeatureLock } from "@/components/app/feature-lock";
import { planAllows } from "@/lib/plans";
import { AppBar } from "@/components/app/app-bar";
import { FlowsHome } from "@/components/flows/flows-home";
import { requireSubscription } from "@/lib/session";

// Flows home — saved flows gallery. Subscription-gated.
export default async function FlowsPage() {
  const { session } = await requireSubscription();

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
        <FeatureLock {...FEATURE_LOCKS.flows} />
      </div>
    );
  }
  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar
        email={session.email}
        balance={session.balance}
        isAdmin={session.role === "admin" && session.planOverride == null}
        plan={session.effectivePlan}
      />
      <main className="w-full flex-1 px-5 py-6 lg:px-8">
        <FlowsHome />
      </main>
    </div>
  );
}
