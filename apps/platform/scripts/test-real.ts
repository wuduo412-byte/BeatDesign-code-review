// Phase 7 smoke test: run ONE real generation through the provider layer,
// bypassing the app/DB/credits. Spends real API money (~$0.05 for the cheap
// image models). Does NOT touch Supabase.
//
// Usage: source .env.local; npx tsx scripts/test-real.ts [modelKey] ["prompt"]
//   e.g. npx tsx scripts/test-real.ts nano-banana-2
//        npx tsx scripts/test-real.ts seedance-2-fast "a slow zoom on a coffee cup"
process.env.MOCK_PROVIDERS = "false"; // force REAL for this process only

import { getProvider } from "@/lib/providers";
import { MODELS, type ModelKey } from "@/lib/models";

const model = (process.argv[2] ?? "nano-banana-2") as ModelKey;
const prompt =
  process.argv[3] ??
  "a red ceramic coffee cup on a wooden table, soft morning light";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Avoid dumping multi-MB base64 data URLs if a provider returns one.
function short(u?: string | null): string {
  if (!u) return String(u);
  if (u.startsWith("data:")) return u.slice(0, 40) + `… (${u.length} chars base64)`;
  return u;
}

async function main() {
  const def = MODELS[model];
  if (!def) {
    console.error(`Unknown model: ${model}. Options: ${Object.keys(MODELS).join(", ")}`);
    process.exit(1);
  }
  console.log(`[REAL] ${model} (${def.provider}) — "${prompt}"`);

  const provider = getProvider(model, { slugKind: "text" });
  const sub = await provider.submit({
    model,
    type: def.type,
    prompt,
    params: def.type === "video" ? { seconds: 3, aspect_ratio: "16:9" } : { count: 1 },
  });
  console.log("submit ->", { ...sub, outputUrl: short(sub.outputUrl) });

  if (sub.status === "failed") {
    console.error("SUBMIT FAILED:", sub.error);
    process.exit(1);
  }
  if (sub.status === "succeeded") {
    console.log("\n✅ output:", short(sub.outputUrl));
    return;
  }

  // async (fal): poll up to ~3 min
  for (let i = 0; i < 60; i++) {
    await sleep(3000);
    const s = await provider.status(sub.providerRequestId!);
    console.log(`  poll ${i}: ${s.status}`);
    if (s.status !== "processing") {
      if (s.status === "succeeded") console.log("\n✅ output:", short(s.outputUrl));
      else console.error("\n❌ failed:", s.error);
      return;
    }
  }
  console.error("timed out waiting for result");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
