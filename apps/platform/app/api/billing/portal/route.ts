import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/billing";

export const runtime = "nodejs";

// Redirects to the Stripe customer portal (manage / cancel subscription,
// payment methods, invoices). No Stripe customer yet -> send to /plans.
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const origin = request.nextUrl.origin;
  if (!user) return NextResponse.redirect(`${origin}/login`, { status: 303 });

  const admin = createAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("stripe_customer_id")
    .eq("id", user.id)
    .single();
  const customerId = profile?.stripe_customer_id as string | null;
  if (!customerId) {
    return NextResponse.redirect(`${origin}/plans`, { status: 303 });
  }

  try {
    // ?flow=payment_method_update deep-links straight to the add-a-card screen
    // (the past-due modal's primary CTA) so the customer can fix a failed
    // renewal in one step; Stripe retries the open invoice once a card lands.
    const flow = request.nextUrl.searchParams.get("flow");
    const session = await getStripe().billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}/settings`,
      ...(flow === "payment_method_update"
        ? { flow_data: { type: "payment_method_update" as const } }
        : {}),
    });
    return NextResponse.redirect(session.url, { status: 303 });
  } catch (e) {
    console.error("portal error:", (e as Error).message);
    return NextResponse.redirect(`${origin}/settings?billing=portal-error`, { status: 303 });
  }
}
