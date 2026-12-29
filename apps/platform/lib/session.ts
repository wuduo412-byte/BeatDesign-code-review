import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Session = {
  userId: string;
  email: string | null;
  username: string | null;
  balance: number;
  role: string;
  plan: string | null; // real Stripe-backed plan
  compPlan: string | null; // admin-granted comp access (friends & family)
  effectivePlan: string | null; // what the UI should render (override/comp aware)
  planOverride: string | null; // admin testing override ('none'|tier|null)
  planCancelsAt: string | null;
  paymentPastDue: boolean; // renewal payment failed — generation is blocked
  adminPassthrough: boolean;
};

// Signed-in session summary for authed pages; redirects to /login if absent.
export async function requireSession(loginPath = "/login", admin=false): Promise<{
  supabase: Awaited<ReturnType<typeof createClient>>;
  session: Session;
}> {
  const supabase = await createClient(admin);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(loginPath);

  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "email, username, credit_balance, role, plan, comp_plan, plan_cancels_at, payment_past_due, admin_passthrough, admin_plan_override",
    )
    .eq("id", user.id)
    .single();

  const role = profile?.role ?? "user";
  const plan = profile?.plan ?? null;
  // Comp access acts as the plan whenever there's no real subscription.
  const compPlan = profile?.comp_plan ?? null;
  // Admin testing override: view the app as another tier (or unsubscribed).
  const planOverride = role === "admin" ? (profile?.admin_plan_override ?? null) : null;
  const effectivePlan =
    planOverride == null
      ? (plan ?? compPlan)
      : planOverride === "none"
        ? null
        : planOverride;

  return {
    supabase,
    session: {
      userId: user.id,
      email: profile?.email ?? user.email ?? null,
      username: profile?.username ?? null,
      balance: profile?.credit_balance ?? 0,
      role,
      plan,
      compPlan,
      effectivePlan,
      planOverride,
      planCancelsAt: profile?.plan_cancels_at ?? null,
      paymentPastDue: profile?.payment_past_due === true,
      // True-cost billing: honored for any user; only admins can set it
      // (their own Settings toggle, or per-user from the admin panel).
      adminPassthrough: profile?.admin_passthrough === true,
    },
  };
}

// Gate for generation surfaces: requires an ACTIVE subscription or comp
// access (admins bypass for testing). Everyone else lands on /plans.
export async function requireSubscription() {
  const ctx = await requireSession();
  if (ctx.session.role === "admin") return ctx;
  if (!ctx.session.plan && !ctx.session.compPlan) {
    // SPEND-DOWN: a cancelled customer keeps whatever credits they already
    // paid for. Locking them out stranded purchased balance (a $49 top-up pack
    // became unspendable the moment the plan lapsed) while the product promises
    // "credits never expire — nothing you've paid for is ever taken away".
    // They keep access only while a balance remains, and /api/generate still
    // applies free-tier entitlements to a plan-less account, so this is a
    // wind-down of value already bought, not a free tier through the back door.
    if (ctx.session.balance > 0) return ctx;
    redirect("/plans");
  }
  return ctx;
}

// Like requireSession but also enforces the admin role.
export async function requireAdmin(next = "/admin") {
  const query = new URLSearchParams({ next });
  const ctx = await requireSession(`/login?${query}`,true);
  if (ctx.session.role !== "admin") redirect(`/admin-access?${query}`);
  return ctx;
}
