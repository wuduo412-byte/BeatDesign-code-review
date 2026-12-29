import { FEATURE_LOCKS, FeatureLock } from "@/components/app/feature-lock";
import { planAllows } from "@/lib/plans";
import { redirect } from "next/navigation";
import { AppBar } from "@/components/app/app-bar";
import { FlowStudio } from "@/components/flows/flow-studio";
import { requireSubscription } from "@/lib/session";

export default async function FlowEditorPage({
  searchParams,
}: {
  searchParams: Promise<{ id?: string }>;
}) {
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
  const { id } = await searchParams;
  if (!id) redirect("/flows");
  return (
    <div className="flex h-dvh flex-col">
      <AppBar
        email={session.email}
        balance={session.balance}
        isAdmin={session.role === "admin" && session.planOverride == null}
        plan={session.effectivePlan}
      />
      <FlowStudio flowId={id} passthrough={session.adminPassthrough} />
    </div>
  );
}
