// Error-copy allow-list checks. Raw provider text must NEVER reach a customer,
// and each failure class must produce ACTIONABLE copy — a likeness rejection
// telling the user to "try again" costs them a second wasted generation.
//
// Run: npx tsx scripts/test-errors.ts
import { friendlyJobError, mapProviderError } from "../lib/errors";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, extra?: string) {
  if (cond) {
    pass++;
  } else {
    fail++;
    console.error(`  ✗ ${name}${extra ? ` — ${extra}` : ""}`);
  }
}

// The exact string fal returned for the two rejected Seedance videos
// (2026-07-29), plus the tagged form the provider layer now stores.
const LIKENESS_RAW =
  "The images or videos provided may contain likenesses of real people or other private information that cannot be processed.";
const LIKENESS_TAGGED = `content_policy_violation/partner_validation_failed: ${LIKENESS_RAW}`;

for (const [label, raw] of [
  ["untagged", LIKENESS_RAW],
  ["tagged", LIKENESS_TAGGED],
] as const) {
  const out = mapProviderError(raw);
  check(`likeness (${label}) is not the generic message`, !out.includes("switch models if it keeps happening"));
  check(`likeness (${label}) names the image as the cause`, /image/i.test(out));
  check(`likeness (${label}) confirms the refund`, /refunded/i.test(out));
  check(`likeness (${label}) offers a working alternative`, /kling|grok/i.test(out));
  check(`likeness (${label}) leaks no raw provider text`, !out.includes("private information"));
}

// Other provider classes keep their existing mapping.
const cases: Array<[string, string, RegExp]> = [
  ["content filter", "flagged by a content checker", /content filter/i],
  ["capacity", "Exhausted balance", /briefly unavailable/i],
  ["rate limit", "HTTP 429 too many requests", /briefly unavailable/i],
  ["timeout", "Generation timeout", /timed out/i],
  ["bad input", '[{"loc":["body","image_url"],"msg":"Field required"}]', /couldn.t accept that input/i],
];
for (const [name, raw, want] of cases) {
  check(`${name} maps correctly`, want.test(mapProviderError(raw)), mapProviderError(raw));
}

// Unknown text must fall back to the generic copy, never pass through raw.
const secret = "postgres://user:pw@db.internal/prod exploded at line 42";
check("unknown error never leaks raw", !mapProviderError(secret).includes("postgres"));

// Idempotence: re-mapping our own copy must not degrade it (client + server
// both run this, and older errors sit in the DB already mapped).
//
// This is a whole CLASS of bug, not a list of examples: reword any message so
// it no longer contains the marker substring and it silently degrades to the
// generic line on the second pass. So derive every distinct output the mapper
// can produce and assert each one is a fixed point — a new or reworded message
// is covered automatically.
const RAW_SAMPLES = [
  LIKENESS_RAW,
  LIKENESS_TAGGED,
  "flagged by a content checker",
  "Exhausted balance",
  "HTTP 429 too many requests",
  "Generation timeout",
  '[{"loc":["body","image_url"],"msg":"Field required"}]',
  secret,
  "",
  null,
];
const outputs = new Set(RAW_SAMPLES.map((r) => mapProviderError(r)));
check("mapper produces a small fixed set of messages", outputs.size <= 8, `${outputs.size} distinct`);
for (const msg of outputs) {
  check(
    `fixed point: "${msg.slice(0, 34)}…"`,
    mapProviderError(msg) === msg,
    `re-map changed it to: ${mapProviderError(msg).slice(0, 60)}`,
  );
  // A customer-safe message must never read like machine output.
  check(
    `no raw shape in: "${msg.slice(0, 24)}…"`,
    !/[{}[\]]|https?:\/\/|_[a-z]+_|\bloc\b/.test(msg),
    msg,
  );
}
check("friendlyJobError matches mapProviderError", friendlyJobError(LIKENESS_RAW) === mapProviderError(LIKENESS_RAW));

console.log(`\n${fail === 0 ? "✅" : "❌"} error-copy checks: ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
