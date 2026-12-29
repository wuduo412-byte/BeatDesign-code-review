import { AppBar } from "@/components/app/app-bar";
import { PlansView } from "@/components/app/plans-view";
import { createClient } from "@/lib/supabase/server";

// Public marketing page; checkout itself requires sign-in.
export default async function PlansPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let balance = 0;
  let isAdmin = false;
  let plan: string | null = null;
  let cancelsAt: string | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("credit_balance, role, plan, plan_cancels_at")
      .eq("id", user.id)
      .single();
    balance = profile?.credit_balance ?? 0;
    isAdmin = profile?.role === "admin";
    plan = profile?.plan ?? null;
    cancelsAt = profile?.plan_cancels_at ?? null;
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar
        email={user?.email ?? null}
        balance={balance}
        showAccount={!!user}
        isAdmin={isAdmin}
        plan={plan}
      />
      <main className="w-full flex-1 px-5 py-10 lg:px-8">
        <PlansView authed={!!user} currentPlan={plan} cancelsAt={cancelsAt} />
      </main>
    </div>
  );
}
