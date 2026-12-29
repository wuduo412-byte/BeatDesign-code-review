import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { moderatePrompt } from "@/lib/moderation";
import { logEvent } from "@/lib/audit";
import { mockEnabled } from "@/lib/providers";

export const runtime = "nodejs";
export const maxDuration = 60;

// Text AI for Flows (and future prompt-engineering surfaces): a small, cheap
// LLM call through fal's OpenRouter router — same FAL_KEY, one vendor, one
// balance. Model = Gemini 2.5 Flash Lite ($0.10/M in + $0.40/M out ≈ $0.0003
// per call — fal-verified 2026-07-10). Flat retail price: 1 credit.
const LLM_COST = 1;
const FAL_LLM_URL = "https://fal.run/openrouter/router";
const LLM_MODEL = "google/gemini-2.5-flash-lite";

// Output-hygiene guard — always in force, whether or not the user supplies
// their own system prompt (downstream nodes consume the output verbatim).
const OUTPUT_GUARD =
  "Return ONLY the final text — no preamble, no quotes, no markdown fences, no explanations.";
const DEFAULT_SYSTEM =
  `You are a prompt engineer for AI image and video generation. Follow the user's instruction. ${OUTPUT_GUARD}`;

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  let body: { instruction?: string; input?: string; systemPrompt?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      [body.instruction, body.input, body.systemPrompt].some((value) => value != null && typeof value !== "string")) {
    return NextResponse.json({ error: "Invalid text parameters" }, { status: 400 });
  }
  const instruction = (body.instruction ?? "").trim();
  const input = (body.input ?? "").trim();
  // Optional user-authored system prompt (Higgsfield-style) — replaces the
  // default persona; the output-hygiene guard is always appended.
  const userSystem = (body.systemPrompt ?? "").trim();
  if (!instruction && !input) {
    return NextResponse.json({ error: "Tell the AI what to write" }, { status: 400 });
  }
  if (instruction.length + input.length + userSystem.length > 12000) {
    return NextResponse.json({ error: "Text is too long" }, { status: 400 });
  }

  // Same content policy as generation — screened before anything is charged.
  const screened = moderatePrompt(`${userSystem}\n${instruction}\n${input}`);
  if (!screened.ok) {
    void logEvent(createAdminClient(), {
      level: "warn",
      category: "moderation",
      summary: `Prompt blocked (${screened.category}) at LLM Assistant`,
      userId: user.id,
      detail: { category: screened.category, text: `${instruction} ${input}`.slice(0, 500) },
    });
    return NextResponse.json({ error: screened.message, policy: true }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: me } = await admin
    .from("profiles")
    .select("role, plan, comp_plan, payment_past_due, credit_balance, suspended")
    .eq("id", user.id)
    .single();
  const plan = (me?.plan ?? me?.comp_plan) as string | null;
  if (me?.suspended) {
    return NextResponse.json({ error: "Your account is suspended." }, { status: 403 });
  }
  if (me?.role !== "admin" && !plan) {
    return NextResponse.json(
      { error: "An active subscription is required — pick a plan first." },
      { status: 403 },
    );
  }
  if (me?.role !== "admin" && me?.plan && me?.payment_past_due) {
    return NextResponse.json(
      {
        error: "Your last payment didn't go through. Update your payment method in billing to keep generating.",
        billing: "past_due",
      },
      { status: 402 },
    );
  }
  if ((me?.credit_balance ?? 0) < LLM_COST) {
    return NextResponse.json(
      { error: "Insufficient credits", need: LLM_COST, have: me?.credit_balance ?? 0 },
      { status: 402 },
    );
  }

  // Charge first (atomic), refund on failure — mirrors the generation flow's
  // "never charge failures" invariant. p_job is null (no job row for text).
  const { error: spendErr } = await admin.rpc("spend_credits", {
    p_user: user.id,
    p_amount: LLM_COST,
    p_model: "llm",
    p_job: null,
    p_description: "text · Text AI",
  });
  if (spendErr) {
    return NextResponse.json({ error: "Insufficient credits" }, { status: 402 });
  }

  const refund = async () => {
    const { error } = await admin.rpc("refund_credits", {
      p_user: user.id,
      p_amount: LLM_COST,
      p_model: "llm",
      p_job: null,
      p_description: "refund: Text AI failed",
    });
    if (error) console.error(`LLM REFUND FAILED for user ${user.id}: ${error.message}`);
  };

  const prompt = input ? `${instruction || "Rewrite this as a better generation prompt."}\n\n---\n${input}` : instruction;

  if (mockEnabled()) {
    return NextResponse.json({
      output: `[mock text-ai] ${prompt.slice(0, 160)} — cinematic, 35mm, golden hour, shallow depth of field.`,
      cost: LLM_COST,
    });
  }

  try {
    const res = await fetch(FAL_LLM_URL, {
      method: "POST",
      headers: {
        Authorization: `Key ${process.env.FAL_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: LLM_MODEL,
        prompt,
        system_prompt: userSystem ? `${userSystem}\n\n${OUTPUT_GUARD}` : DEFAULT_SYSTEM,
        max_tokens: 900,
      }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error("llm: fal error", res.status, detail.slice(0, 300));
      await refund();
      return NextResponse.json(
        { error: "The text model is briefly unavailable — nothing was charged. Try again." },
        { status: 502 },
      );
    }
    const data = (await res.json()) as { output?: string; error?: string };
    const output = (data.output ?? "").trim();
    if (!output) {
      await refund();
      return NextResponse.json(
        { error: "The text model returned nothing — nothing was charged. Try again." },
        { status: 502 },
      );
    }
    return NextResponse.json({ output, cost: LLM_COST });
  } catch (e) {
    console.error("llm: request failed", (e as Error).message);
    await refund();
    return NextResponse.json(
      { error: "The text model timed out — nothing was charged. Try again." },
      { status: 504 },
    );
  }
}
