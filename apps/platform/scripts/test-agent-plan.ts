// Flow Agent planner: adversarial input checks.
//
// parsePlan() consumes text produced by an LLM. Its contract is narrow and
// absolute: return a plan the canvas can build and price correctly, or return
// null. It must never emit a plan that (a) references a model outside the
// registry, (b) wires an edge to a node that doesn't exist, (c) exceeds a
// model's real duration/batch limits, or (d) is large enough to blow up the
// canvas. Any of those becomes a render crash or an over-charge at run time.
//
// Run: npx tsx scripts/test-agent-plan.ts
import { demoPlan, parsePlan, plannerSystem, AGENT_VIDEO_MODELS } from "../lib/flows/plan";
import { IMAGE_MODELS, VIDEO_MODELS, MODELS, modelDef, type ModelKey } from "../lib/models";
import { computeCost } from "../lib/cost";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, extra?: string) {
  if (cond) pass++;
  else {
    fail++;
    console.error(`  ✗ ${name}${extra ? ` — ${extra}` : ""}`);
  }
}

const json = (o: unknown) => JSON.stringify(o);

// ---- Garbage in must yield null, never a throw -----------------------------
const GARBAGE: Array<[string, string]> = [
  ["empty string", ""],
  ["prose only", "Sure! Here is a great plan for your video."],
  ["truncated json", '{"title":"x","nodes":[{"id":"a",'],
  ["json array", "[1,2,3]"],
  ["null literal", "null"],
  ["no nodes key", json({ title: "x", summary: "y", edges: [] })],
  ["nodes not an array", json({ nodes: "lots" })],
  ["empty node list", json({ nodes: [], edges: [] })],
  ["nodes of wrong type", json({ nodes: [{ id: "a", type: "banana" }] })],
  ["nodes missing ids", json({ nodes: [{ type: "image" }] })],
  ["deeply nested junk", json({ nodes: [{ id: "a", type: "image", model: { evil: true } }] })],
];
for (const [name, raw] of GARBAGE) {
  let threw = false;
  let out = null;
  try {
    out = parsePlan(raw);
  } catch (e) {
    threw = true;
    console.error(`    (threw: ${(e as Error).message})`);
  }
  check(`no throw on ${name}`, !threw);
  // A node list that is entirely invalid must be rejected outright.
  if (["empty node list", "nodes of wrong type", "nodes missing ids"].includes(name)) {
    check(`rejects ${name}`, out === null, `got ${json(out)}`);
  }
}

// ---- JSON wrapped in prose / fences (the common LLM failure) ---------------
const wrapped = parsePlan(
  'Here you go!\n```json\n' +
    json({
      title: "T",
      summary: "S",
      nodes: [
        { id: "p", type: "prompt", text: "a cat" },
        { id: "g", type: "image", model: IMAGE_MODELS[0] },
      ],
      edges: [{ from: "p", to: "g", port: "prompt" }],
    }) +
    "\n```\nHope that helps!",
);
check("extracts JSON embedded in prose + fences", wrapped !== null && wrapped.nodes.length === 2);
check("keeps the valid edge", wrapped?.edges.length === 1);

// ---- Hallucinated model keys are coerced into the registry -----------------
const halluc = parsePlan(
  json({
    title: "T",
    summary: "S",
    nodes: [
      { id: "a", type: "image", model: "dall-e-9-ultra" },
      { id: "b", type: "video", model: "sora-3" },
    ],
    edges: [],
  }),
);
check("plan survives hallucinated models", halluc !== null);
for (const n of halluc?.nodes ?? []) {
  check(
    `coerced "${n.model}" into the registry`,
    !!n.model && Object.prototype.hasOwnProperty.call(MODELS, n.model),
    String(n.model),
  );
  const def = modelDef(n.model as ModelKey);
  check(`node type matches model type (${n.model})`, def.type === n.type);
}

// ---- A video model the Agent must never pick ------------------------------
const motion = VIDEO_MODELS.filter((k) => modelDef(k).falMotionControl);
check("registry still has a motion-control model to exclude", motion.length > 0);
for (const m of motion) {
  check(`agent catalog excludes ${m}`, !AGENT_VIDEO_MODELS.includes(m));
  check(`planner prompt never offers ${m}`, !plannerSystem().includes(m));
}

// ---- Numeric clamping: batch and duration ---------------------------------
const clamped = parsePlan(
  json({
    title: "T",
    summary: "S",
    nodes: [
      { id: "i", type: "image", model: IMAGE_MODELS[0], batch: 9999 },
      { id: "i2", type: "image", model: IMAGE_MODELS[0], batch: -5 },
      { id: "v", type: "video", model: AGENT_VIDEO_MODELS[0], seconds: 600 },
      { id: "v2", type: "video", model: AGENT_VIDEO_MODELS[0], seconds: 0 },
    ],
    edges: [],
  }),
);
for (const n of clamped?.nodes ?? []) {
  const def = modelDef(n.model as ModelKey);
  if (n.type === "image") {
    const max = def.imageParams?.maxBatch ?? 1;
    check(`batch within 1..${max}`, (n.batch ?? 0) >= 1 && (n.batch ?? 0) <= max, `got ${n.batch}`);
  } else {
    const allowed = def.videoParams?.durations ?? [];
    check(
      `duration is an allowed value (${allowed.join("/")})`,
      allowed.includes(n.seconds as number),
      `got ${n.seconds}`,
    );
  }
}

// ---- Edge integrity: no dangling refs, no self-loops, one prompt source ----
const edgy = parsePlan(
  json({
    title: "T",
    summary: "S",
    nodes: [
      { id: "p1", type: "prompt", text: "x" },
      { id: "p2", type: "prompt", text: "y" },
      { id: "g", type: "image", model: IMAGE_MODELS[0] },
    ],
    edges: [
      { from: "ghost", to: "g", port: "prompt" }, // dangling source
      { from: "g", to: "ghost", port: "media" }, // dangling target
      { from: "g", to: "g", port: "media" }, // self loop
      { from: "p1", to: "g", port: "prompt" },
      { from: "p2", to: "g", port: "prompt" }, // second prompt source
      { from: "p1", to: "p2", port: "prompt" }, // prompt -> prompt
      { from: "p1", to: "g", port: "telepathy" }, // bogus port
    ],
  }),
);
const ids = new Set((edgy?.nodes ?? []).map((n) => n.id));
for (const e of edgy?.edges ?? []) {
  check(`edge endpoints exist (${e.from}->${e.to})`, ids.has(e.from) && ids.has(e.to));
  check(`no self loop (${e.from})`, e.from !== e.to);
  check(`port is valid (${e.port})`, e.port === "prompt" || e.port === "media");
}
const promptEdges = (edgy?.edges ?? []).filter((e) => e.port === "prompt" && e.to === "g");
check("at most one prompt source per target", promptEdges.length <= 1, `got ${promptEdges.length}`);
check(
  "no prompt-node used as a prompt TARGET",
  !(edgy?.edges ?? []).some((e) => e.port === "prompt" && e.to === "p2"),
);

// ---- Size cap: an enormous plan can't flood the canvas ---------------------
const huge = parsePlan(
  json({
    title: "T",
    summary: "S",
    nodes: Array.from({ length: 500 }, (_, i) => ({
      id: `n${i}`,
      type: "image",
      model: IMAGE_MODELS[0],
    })),
    edges: [],
  }),
);
check("caps plan size", (huge?.nodes.length ?? 0) <= 10, `got ${huge?.nodes.length}`);

// ---- Duplicate ids would collide during id remapping ----------------------
const dupes = parsePlan(
  json({
    title: "T",
    summary: "S",
    nodes: [
      { id: "same", type: "prompt", text: "a" },
      { id: "same", type: "image", model: IMAGE_MODELS[0] },
    ],
    edges: [],
  }),
);
const dupeIds = (dupes?.nodes ?? []).map((n) => n.id);
check("drops duplicate ids", new Set(dupeIds).size === dupeIds.length, json(dupeIds));

// ---- Every node the parser emits must be priceable ------------------------
// The plan card quotes a price before the user approves the spend; a node that
// computeCost cannot price would show NaN and then charge something else.
for (const plan of [halluc, clamped, edgy, huge, demoPlan("test brief")]) {
  for (const n of plan?.nodes ?? []) {
    if (n.type !== "image" && n.type !== "video") continue;
    const cost = computeCost(
      n.model as ModelKey,
      n.type === "image" ? { count: n.batch ?? 1 } : { seconds: n.seconds ?? 5 },
    );
    check(`priceable node (${n.type}/${n.model})`, Number.isFinite(cost) && cost > 0, String(cost));
  }
}

// ---- The mock fallback plan must itself be valid --------------------------
const demo = demoPlan("a jazz musician");
check("demo plan has nodes", demo.nodes.length > 0);
check("demo plan carries the brief", json(demo).includes("a jazz musician"));
const demoIds = new Set(demo.nodes.map((n) => n.id));
check(
  "demo plan edges are all resolvable",
  demo.edges.every((e) => demoIds.has(e.from) && demoIds.has(e.to)),
);

// ---- The planner prompt must describe the real catalog --------------------
const sys = plannerSystem();
for (const k of IMAGE_MODELS) check(`prompt lists image model ${k}`, sys.includes(k));
for (const k of AGENT_VIDEO_MODELS) check(`prompt lists video model ${k}`, sys.includes(k));
check("prompt demands raw JSON", /json/i.test(sys));

console.log(`\n${fail === 0 ? "✅" : "❌"} agent-plan checks: ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
