import { approvedRoute } from "@/lib/providers/approved-images";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, getSessionUser } from "@/lib/local/auth";
import { getDb } from "@/lib/local/pg";
import { resolveModels } from "@/lib/local/model-registry";

import { freeModelAllowed, isFreeTier } from "@/lib/plans";

export const runtime = "nodejs";

// 供 BeatDesign 创作端调用的会话端点：返回当前用户、余额、角色与在售模型。
// 调用方必须携带同一站点（localhost）下的 sb-local-session Cookie。
export async function GET() {
  const store = await cookies();
  const user = await getSessionUser(store.get(SESSION_COOKIE)?.value);
  if (!user) return NextResponse.json({ error: "not signed in" }, { status: 401 });

  const db = await getDb();
  const p = await db.query<{ credit_balance: number; role: string; plan: string | null; suspended: boolean; comp_plan: string | null; payment_past_due: boolean }>(
    `select credit_balance, role, plan, suspended, comp_plan, payment_past_due from public.profiles where id=$1`,
    [user.id],
  );
  const profile = p.rows[0];
  if (!profile) return NextResponse.json({ error: "profile missing" }, { status: 401 });

  const { rows: timings } = await db.query<{ model: string; seconds: number }>(
    `with recent as (
       select model, extract(epoch from economics_completed_at - created_at) as seconds
       from public.jobs
       where user_id=$1 and status='succeeded' and economics_source='snapshot'
         and economics_completed_at > created_at and created_at >= now() - interval '7 days'
       order by created_at desc limit 100
     ) select model, greatest(1, round(percentile_cont(0.5) within group (order by seconds)))::int as seconds
       from recent group by model having count(*) >= 3`, [user.id],
  );
  const estimatedSeconds = new Map(timings.map((row) => [row.model, row.seconds]));
  const free = profile.role !== "admin" && isFreeTier(profile.plan ?? profile.comp_plan);
  const billingBlocked = profile.role !== "admin" && profile.plan && profile.plan !== "free" && profile.payment_past_due;
  const models = [...(await resolveModels()).values()]
    .filter((model) => approvedRoute(model,user.id) && !profile.suspended && !billingBlocked && model.enabled && !model.archived &&
      model.def && (!free || freeModelAllowed(model.model_key, model.def)) &&
      model.route_available && !!model.provider_key)
    .map((model) => ({
      key: model.model_key,
      label: model.label,
      type: model.type,
      inputRoles: model.def?.upscaler ? [] : model.def?.videoParams?.refRoles.filter(r => r !== "reference" || model.def?.videoParams?.maxReferenceImages) ?? [],
      channelModel:!!model.access?.protocol,
      maxReferenceImages: model.def?.upscaler ? 0 : model.def?.imageParams?.maxRefImages??model.def?.videoParams?.maxReferenceImages,
      supportsReferenceImage: !model.def?.upscaler && !!model.def?.supportsImageInput && !!model.def?.imageParams?.maxRefImages,
      pricingOptions: model.builtin ? {
        resolution: (model.def?.imageParams ?? model.def?.videoParams)?.resolution?.options,
        seconds: model.def?.videoParams?.durations,
        quality: model.def?.imageParams?.quality?.options,
      } : undefined,
      creditsPerUnit: model.effective_credits,
      prices: Object.fromEntries(Object.entries(model.access?.rates??{}).map(([k,v])=>[k,v.credits])),
      estimatedSeconds: estimatedSeconds.get(model.model_key),
      ...(model.effectiveLimits ? { allowed: model.effectiveLimits } : {}),
      ...(model.beat_template ? { beatTemplate: model.templateBase ?? model.beat_template } : {}),
    }));

  return NextResponse.json({
    user: { id: user.id, email: user.email },
    balance: profile.credit_balance,
    role: profile.role,
    plan: profile.plan,
    models,
  });
}
