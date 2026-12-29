// Flow Agent planning: the pure, testable half of the Agent panel.
//
// The LLM returns free-form text that claims to be a build plan. Everything in
// here treats that text as HOSTILE input: the model can hallucinate a model key
// that no longer exists, wrap JSON in prose, invent edges to nodes it never
// declared, or ask for a 40-second clip on a model that caps at 12. A bad plan
// must degrade to "I couldn't plan that", never to a canvas that throws on
// render or a generation that charges more than the quoted price.
//
// Kept out of the component so it can be exercised directly — see
// scripts/test-agent-plan.ts.
import {
  IMAGE_MODELS,
  VIDEO_MODELS,
  modelDef,
  type ModelKey,
} from "@/lib/models";

export type PortKind = "prompt" | "media";

export type PlanNodeSpec = {
  id: string;
  type: "prompt" | "llm" | "image" | "video";
  text?: string;
  system?: string;
  model?: string;
  batch?: number;
  seconds?: number;
};
export type PlanEdgeSpec = { from: string; to: string; port: PortKind };
export interface AgentPlan {
  title: string;
  summary: string;
  nodes: PlanNodeSpec[];
  edges: PlanEdgeSpec[];
}
export type AgentMsg = {
  id: string;
  role: "user" | "agent";
  text: string;
  plan?: AgentPlan;
  built?: boolean;
};

// Models the Agent may pick. Motion Control needs a driving video the Agent
// can't supply, so it stays a manual-only model.
export const AGENT_VIDEO_MODELS = VIDEO_MODELS.filter((k) => !modelDef(k).falMotionControl);

export function plannerSystem(): string {
  const imgs = IMAGE_MODELS.map((k) => `${k} (${modelDef(k).creditsPerUnit}cr/image)`).join(", ");
  const vids = AGENT_VIDEO_MODELS.map((k) => {
    const d = modelDef(k);
    return `${k} (${d.creditsPerUnit}cr/second, durations ${d.videoParams?.durations.join("/") ?? "5"}s)`;
  }).join(", ");
  return [
    "You are the Flow Agent inside a node-canvas generation tool. Convert the user's brief into a build plan.",
    'Node types: "prompt" = static text; "llm" = writes text from an instruction (its output feeds prompt ports); "image" = image generator; "video" = video generator.',
    'Edges: {"from","to","port"}. port "prompt" carries text (source must be a prompt or llm node; at most one per target). port "media" carries a generator\'s output into another generator (source must be an image or video node) — use it to animate a generated image.',
    `Image models: ${imgs}.`,
    `Video models: ${vids}.`,
    "Prefer the cheapest model that fits the brief unless the user names a model or asks for top quality. Keep plans to 2-8 nodes. Every generator needs its own prompt text OR an incoming prompt edge. Video seconds must be one of that model's durations.",
    'Return ONLY minified JSON: {"title":string,"summary":string(one plain sentence),"nodes":[{"id":string,"type":"prompt"|"llm"|"image"|"video","text":string,"system":string?,"model":string?,"batch":number?,"seconds":number?}],"edges":[{"from":string,"to":string,"port":"prompt"|"media"}]}',
  ].join("\n");
}

// Strict-parse + repair the model's JSON into a plan the canvas can build.
// Invalid nodes/edges are dropped, models are coerced to the registry, batch
// and duration are clamped — a hallucinated plan can never crash the canvas.
export function parsePlan(raw: string): AgentPlan | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let obj: unknown;
  try {
    obj = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  const p = obj as Partial<AgentPlan>;
  if (!Array.isArray(p.nodes) || p.nodes.length === 0) return null;
  const nodes: PlanNodeSpec[] = [];
  const seen = new Set<string>();
  for (const n of p.nodes.slice(0, 10) as PlanNodeSpec[]) {
    if (!n || typeof n !== "object") continue;
    const id = String(n.id ?? "");
    const type = n.type;
    if (!id || seen.has(id)) continue;
    if (type !== "prompt" && type !== "llm" && type !== "image" && type !== "video") continue;
    seen.add(id);
    const spec: PlanNodeSpec = { id, type, text: typeof n.text === "string" ? n.text : "" };
    if (type === "llm" && typeof n.system === "string" && n.system) spec.system = n.system;
    if (type === "image") {
      spec.model = IMAGE_MODELS.includes(n.model as ModelKey)
        ? (n.model as string)
        : IMAGE_MODELS[0];
      const max = modelDef(spec.model as ModelKey).imageParams?.maxBatch ?? 1;
      spec.batch = Math.min(max, Math.max(1, Math.round(Number(n.batch) || 1)));
    }
    if (type === "video") {
      spec.model = AGENT_VIDEO_MODELS.includes(n.model as ModelKey)
        ? (n.model as string)
        : AGENT_VIDEO_MODELS[0];
      const vp = modelDef(spec.model as ModelKey).videoParams;
      const want = Number(n.seconds);
      spec.seconds = vp?.durations.includes(want) ? want : (vp?.defaultDuration ?? 5);
    }
    nodes.push(spec);
  }
  if (nodes.length === 0) return null;
  const ids = new Set(nodes.map((n) => n.id));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges: PlanEdgeSpec[] = [];
  const promptFed = new Set<string>();
  for (const e of (Array.isArray(p.edges) ? p.edges : []) as PlanEdgeSpec[]) {
    if (!e || typeof e !== "object") continue;
    const from = String(e.from ?? "");
    const to = String(e.to ?? "");
    const port = e.port;
    if (!ids.has(from) || !ids.has(to) || from === to) continue;
    const src = byId.get(from)!;
    const dst = byId.get(to)!;
    if (port === "prompt") {
      if (src.type !== "prompt" && src.type !== "llm") continue;
      if (dst.type === "prompt") continue;
      if (promptFed.has(to)) continue; // one prompt source per target
      promptFed.add(to);
    } else if (port === "media") {
      if (src.type !== "image" && src.type !== "video") continue;
      if (dst.type !== "image" && dst.type !== "video") continue;
    } else continue;
    edges.push({ from, to, port });
  }
  return {
    title: typeof p.title === "string" && p.title ? p.title : "Agent flow",
    summary:
      typeof p.summary === "string" && p.summary ? p.summary : "Here's the flow I'd build.",
    nodes,
    edges,
  };
}

// Dev fallback: MOCK_PROVIDERS' /api/llm returns "[mock text-ai] …" (not JSON),
// so the Agent builds a small canned plan — testable end-to-end without spend.
export function demoPlan(brief: string): AgentPlan {
  return {
    title: "Draft flow",
    summary: "Mock plan: your brief, a prompt writer, and two image takes.",
    nodes: [
      { id: "p1", type: "prompt", text: brief },
      {
        id: "w1",
        type: "llm",
        text: "Rewrite the brief as one detailed image prompt: subject, lens, lighting, style.",
      },
      { id: "g1", type: "image", model: IMAGE_MODELS[0], text: "", batch: 1 },
      { id: "g2", type: "image", model: IMAGE_MODELS[1] ?? IMAGE_MODELS[0], text: "", batch: 1 },
    ],
    edges: [
      { from: "p1", to: "w1", port: "prompt" },
      { from: "w1", to: "g1", port: "prompt" },
      { from: "w1", to: "g2", port: "prompt" },
    ],
  };
}
