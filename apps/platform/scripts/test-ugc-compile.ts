// Sanity checks for the UGC Lab prompt engine (no network, no server).
// Run: npx tsx scripts/test-ugc-compile.ts
import { compileUgc, UGC_MODEL, UGC_PREVIEW_MODEL } from "@/lib/ugc/prompt";
import { buildScript, beatOverstuffed } from "@/lib/ugc/formats";
import { defaultDraft } from "@/lib/ugc/store";
import type { UgcDraft } from "@/lib/ugc/types";

let failures = 0;
function check(name: string, cond: boolean, detail?: string) {
  console.log(`${cond ? "✅" : "❌"} ${name}${!cond && detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
}

const avatar = { url: "https://example.com/a.png", jobId: "job_avatar", kind: "image" as const };
const productA = { url: "https://example.com/p1.png", jobId: "job_p1", kind: "image" as const };
const productB = { url: "https://example.com/p2.png", path: "u1/inputs/p2.png", kind: "image" as const };

function draftWith(overrides: Partial<UgcDraft>): UgcDraft {
  const d = { ...defaultDraft(), productName: "AURA Tumbler", benefits: ["drinks stay cold all day", "it never leaks", "the handle is so comfortable"], ...overrides };
  if (!overrides.script) {
    d.script = buildScript({
      formatId: d.formatId, toneId: d.toneId, productName: d.productName,
      benefits: d.benefits, seconds: d.seconds,
    });
  }
  return d;
}

// ---- Full render: avatar + 2 products, cozy review ----
{
  const d = draftWith({ avatar, products: [productA, productB] });
  const c = compileUgc(d);
  check("full: model seedance-2", c.model === UGC_MODEL);
  check("full: scene opener", c.prompt.startsWith("Authentic UGC"));
  check("full: avatar is @Image1", c.prompt.includes("matching @Image1"));
  check("full: product is @Image2", c.prompt.includes("@Image2"));
  check("full: dialogue timestamps", /\(0–\d+s\) "/.test(c.prompt));
  check("full: Camera section", c.prompt.includes("Camera:"));
  check("full: Lighting section", c.prompt.includes("Lighting:"));
  check("full: Style w/ vertical + seconds", c.prompt.includes("9:16 vertical") && c.prompt.includes("10 seconds"));
  check("full: SFX + Ambient", c.prompt.includes("SFX:") && c.prompt.includes("Ambient:"));
  check("full: integrity tail", c.prompt.includes("never warped") && c.prompt.includes("no on-screen text"));
  check("full: refs order avatar first", c.inputRefs[0]?.jobId === "job_avatar" && c.inputRefs[1]?.jobId === "job_p1" && c.inputRefs[2]?.path === "u1/inputs/p2.png");
  check("full: all refs role reference", c.inputRefs.every((r) => r.role === "reference"));
  check("full: audio always on", c.params.generate_audio === true);
  check("full: ready", c.ready);
  check("full: cost > 0", c.cost > 0);
}

// ---- Preview: fast model, 480p, capped seconds ----
{
  const d = draftWith({ avatar, products: [productA], seconds: 15, quality: "4k" });
  d.script = buildScript({ formatId: d.formatId, toneId: d.toneId, productName: d.productName, benefits: d.benefits, seconds: d.seconds });
  const c = compileUgc(d, { preview: true });
  check("preview: fast model", c.model === UGC_PREVIEW_MODEL);
  check("preview: 480p forced", c.params.resolution === "480p");
  check("preview: seconds capped to 6", c.params.seconds === 6);
  const full = compileUgc(d);
  check("preview: cheaper than full", c.cost < full.cost, `${c.cost} vs ${full.cost}`);
  check("full: 4k resolution honored", full.params.resolution === "4k");
}

// ---- No avatar: products start at @Image1 ----
{
  const d = draftWith({ products: [productA] });
  const c = compileUgc(d);
  check("no-avatar: product is @Image1", c.prompt.includes("(@Image1)") && !c.prompt.includes("@Image2"));
  check("no-avatar: generic creator", c.prompt.includes("relatable"));
}

// ---- Caps: avatar + 5 products → trimmed to 4 ----
{
  const many = Array.from({ length: 5 }, (_, i) => ({ url: `u${i}`, jobId: `p_${i}`, kind: "image" as const }));
  const d = draftWith({ avatar, products: many });
  const c = compileUgc(d);
  check("caps: 1 avatar + 4 products", c.inputRefs.length === 5, String(c.inputRefs.length));
  check("caps: trim warning", c.warnings.some((w) => w.includes("trimmed")));
}

// ---- Hook implies setting + hook line wins ----
{
  const d = draftWith({ products: [productA], hookId: "volcano", settingId: "bedroom" });
  d.script = buildScript({ formatId: d.formatId, toneId: d.toneId, productName: d.productName, benefits: d.benefits, seconds: d.seconds, hookLine: "Testing this somewhere… warm.", hookAction: "gesturing at the lava" });
  const c = compileUgc(d);
  check("hook: implied setting overrides", c.prompt.includes("volcano") && !c.prompt.includes("lived-in bedroom"));
  check("hook: signature line first", c.prompt.includes(`"Testing this somewhere… warm."`));
  check("hook: stage direction bracketed", c.prompt.includes("[gesturing at the lava]"));
}

// ---- Script builder: beats sum + CTA last + overstuffed flag ----
{
  const beats = buildScript({ formatId: "review", toneId: "deadpan", productName: "Aura", benefits: ["cold all day"], seconds: 10 });
  check("script: beats sum to duration", beats.reduce((a, b) => a + b.seconds, 0) === 10);
  check("script: 5 beats at 10s", beats.length === 5, String(beats.length));
  check("script: every beat has a line", beats.every((b) => b.line.trim().length > 0));
  const stuffed = beatOverstuffed({ id: "x", seconds: 2, line: "this line has way way way too many words to say in two seconds honestly" });
  const fine = beatOverstuffed({ id: "y", seconds: 2, line: "Cold all day." });
  check("script: overstuffed detector", stuffed && !fine);
}

// ---- Commercial style branch ----
{
  const d = draftWith({ avatar, products: [productA], style: "commercial" });
  const c = compileUgc(d);
  check("commercial: polished opener", c.prompt.startsWith("Polished commercial"));
  check("commercial: broadcast style", c.prompt.includes("premium commercial cinematography"));
  check("commercial: music bed allowed", c.prompt.includes("music bed"));
  const u = compileUgc(draftWith({ avatar, products: [productA], style: "ugc" }));
  check("ugc: iPhone style intact", u.prompt.includes("authentic UGC iPhone aesthetic"));
}

// ---- Edited prompt wins ----
{
  const d = draftWith({
    avatar,
    products: [productA],
    promptText: "My custom hand-tuned prompt with @Image1 and @Image2.",
    promptEdited: true,
  });
  const c = compileUgc(d);
  check("edited: user prompt used verbatim", c.prompt === "My custom hand-tuned prompt with @Image1 and @Image2.");
}

// ---- Not ready without product ----
{
  const d = draftWith({ products: [] });
  const c = compileUgc(d);
  check("guard: not ready without product", !c.ready && c.warnings.some((w) => w.includes("product")));
}

console.log(failures === 0 ? "\nAll UGC compile checks passed." : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
