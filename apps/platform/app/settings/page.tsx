import { AppBar } from "@/components/app/app-bar";
import {
  SettingsView,
  type JobLogItem,
  type LedgerItem,
} from "@/components/app/settings-view";
import { requireSession } from "@/lib/session";
import { resolveModels } from "@/lib/local/model-registry";

export default async function SettingsPage() {
  const modelRegistry = await resolveModels();
  const { supabase, session } = await requireSession();

  // Circuit-breaker state for the admin banner (RLS: flags are service-role
  // only, so read via the session-scoped client returns nothing for users —
  // fetch through the admin client only when the viewer is an admin).
  let providerPaused = false;
  if (session.role === "admin") {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { data: flag } = await createAdminClient()
      .from("app_flags")
      .select("key")
      .eq("key", "provider_paused")
      .maybeSingle();
    providerPaused = !!flag;
  }

  const [{ data: jobs }, { data: ledger }] = await Promise.all([
    supabase
      .from("jobs")
      .select("id, type, model, status, credits_cost, created_at")
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("credit_ledger")
      .select("id, reason, delta, adjustment_reason, description, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
  ]);

  const jobLog: JobLogItem[] = (jobs ?? []).map((j: Record<string, any>) => ({
    id: j.id as string,
    type: j.type as string,
    model: modelRegistry.get(j.model as string)?.label ?? (j.model as string),
    status: j.status as string,
    credits: j.credits_cost as number,
    createdAt: j.created_at as string,
  }));

  const ledgerItems: LedgerItem[] = (ledger ?? []).map((l: Record<string, any>) => ({
    id: l.id as string,
    reason: l.reason as string,
    delta: l.delta as number,
    description: l.adjustment_reason ? "人工积分调整" : l.description as string | null,
    createdAt: l.created_at as string,
  }));

  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar
        email={session.email}
        balance={session.balance}
        isAdmin={session.role === "admin"}
        plan={session.effectivePlan}
      />
      <main className="w-full flex-1 px-5 py-6 lg:px-8">
        <h1 className="mb-5 font-display text-[20px] font-bold tracking-[-0.01em]">
          Settings
        </h1>
        <SettingsView
          email={session.email}
          username={session.username}
          balance={session.balance}
          plan={session.plan}
          planCancelsAt={session.planCancelsAt}
          jobs={jobLog}
          ledger={ledgerItems}
          isAdmin={session.role === "admin"}
          passthrough={session.adminPassthrough}
          planOverride={session.planOverride}
          providerPaused={providerPaused}
        />
      </main>
    </div>
  );
}
