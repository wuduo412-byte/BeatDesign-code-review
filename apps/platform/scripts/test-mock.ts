// Phase 2 checkpoint: prove MockProvider returns a placeholder end-to-end,
// with no network. Run: npx tsx scripts/test-mock.ts
import {
  getProvider,
  mockEnabled,
  MOCK_IMAGE_URL,
  MOCK_VIDEO_URL,
} from "@/lib/providers";
import { computeCost, formatUsd } from "@/lib/cost";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function assert(cond: unknown, msg: string) {
  if (!cond) {
    console.error("  ✗ " + msg);
    process.exit(1);
  }
  console.log("  ✓ " + msg);
}

async function main() {
  console.log("mockEnabled():", mockEnabled());
  assert(mockEnabled(), "mock provider is enabled");

  // ---- IMAGE: synchronous ----
  const imgModel = "nano-banana-2";
  const imgCost = computeCost(imgModel, { count: 1 });
  console.log(`\n[image] ${imgModel}  cost=${imgCost} credits (${formatUsd(imgCost)})`);
  const img = getProvider(imgModel);
  const imgRes = await img.submit({
    model: imgModel,
    type: "image",
    prompt: "a red ceramic mug in soft morning light",
    params: { count: 1 },
  });
  console.log("  submit ->", imgRes);
  assert(imgRes.status === "succeeded", "image submit succeeded synchronously");
  assert(imgRes.outputUrl === MOCK_IMAGE_URL, "image returned the placeholder URL");

  // ---- VIDEO: async submit -> poll until terminal ----
  const vidModel = "seedance-2-fast";
  const seconds = 5;
  const vidCost = computeCost(vidModel, { seconds });
  console.log(`\n[video] ${vidModel} ${seconds}s  cost=${vidCost} credits (${formatUsd(vidCost)})`);
  const vid = getProvider(vidModel);
  const sub = await vid.submit({
    model: vidModel,
    type: "video",
    prompt: "a slow zoom on a coffee cup",
    params: { seconds, aspect_ratio: "16:9" },
  });
  console.log("  submit ->", sub);
  assert(sub.status === "processing", "video submit is processing");
  assert(!!sub.providerRequestId, "video returned a provider request id");

  const early = await vid.status(sub.providerRequestId!);
  console.log("  status (immediate) ->", early);
  assert(early.status === "processing", "video still processing right after submit");

  console.log("  polling every 1s until done...");
  let final = early;
  for (let i = 0; i < 20 && final.status === "processing"; i++) {
    await sleep(1000);
    final = await vid.status(sub.providerRequestId!);
  }
  console.log("  status (final) ->", final);
  assert(final.status === "succeeded", "video eventually succeeded");
  assert(final.outputUrl === MOCK_VIDEO_URL, "video returned the placeholder URL");

  console.log("\n✅ MockProvider E2E passed — image (sync) + video (async poll), no network.");
}

main();
