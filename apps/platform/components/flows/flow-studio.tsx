"use client";
import { clientErrorMessage, readJson, REQUEST_FAILED, UPLOAD_FAILED } from "@/lib/client-api";
import { uploadFile } from "@/lib/upload";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  Bot,
  Copy as CopyIcon,
  Download,
  Expand,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Minus,
  Music,
  Play,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Wand2,
  X,
  ZoomIn,
} from "lucide-react";
import { Dropdown } from "@/components/app/dropdown";
import { RefImage } from "@/components/app/ref-image";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { createClient } from "@/lib/supabase/client";
import { getFlow, saveFlowDoc } from "@/lib/flows-store";
import { friendlyJobError } from "@/lib/errors";
import { computeCost } from "@/lib/cost";
import {
  IMAGE_MODELS,
  VIDEO_MODELS,
  coerceModelKey,
  modelDef,
  type ModelKey,
  type RefKind,
} from "@/lib/models";

// ---------------------------------------------------------------------------
// Flows Studio v2 — node canvas for repeatable generation workflows.
// Nodes: Prompt, Media (upload), Assets (pick from your generations),
// Image generator, Video generator.
// Trackpad: two-finger scroll pans, pinch zooms. Nodes resize from the corner.
// ---------------------------------------------------------------------------

type NodeType = "prompt" | "media" | "asset" | "llm" | "image" | "video";
type PortKind = "prompt" | "media";

interface FlowNode {
  id: string;
  type: NodeType;
  x: number;
  y: number;
  w?: number;
  h?: number; // user-set min-height (auto when unset)
  data: {
    text?: string;
    media?: { url: string; path: string; kind: RefKind; name: string };
    asset?: { jobId: string; url: string; kind: RefKind };
    model?: ModelKey;
    seconds?: number;
    aspect?: string;
    imageSize?: string;
    resolution?: string;
    quality?: string;
    batch?: number;
    audio?: boolean;
    status?: "idle" | "running" | "done" | "failed";
    llmOut?: string; // LLM Assistant result — downstream generators read this as their prompt
    systemPrompt?: string; // optional user-authored system prompt (Higgsfield-style)
    llmView?: "prompt" | "result"; // node tab; flips to "result" after a run
    sysOpen?: boolean; // SYSTEM PROMPT section expanded
    outputUrl?: string | null;
    outputJobId?: string;
    error?: string | null;
    jobError?: boolean; // error came from a job poll (spend happened) vs a pre-spend rejection
    msg?: string;
  };
}

interface FlowEdge {
  id: string;
  from: string;
  to: string;
  toPort: PortKind;
}

// Per-type default + minimum width. Generators carry two dropdown columns and
// a batch pill + Generate button in one row — below their minimum the controls
// wrap out of the card. Users can resize UP from the default, never below min.
const NODE_SIZE: Record<NodeType, { w: number; minW: number }> = {
  prompt: { w: 300, minW: 272 },
  media: { w: 288, minW: 256 },
  asset: { w: 288, minW: 256 },
  llm: { w: 344, minW: 312 },
  image: { w: 368, minW: 336 },
  video: { w: 368, minW: 336 },
};
const MAX_W = 640;
const MIN_H = 120;
const MAX_H = 900;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let idSeq = 0;
const nid = () => `n${Date.now().toString(36)}${(idSeq++).toString(36)}`;

// App accent pair on the dark canvas: BLUE (--brand dark = #5aa8f0) for
// actions, LIME (#c8f04c — the NEW-badge lime) for the Agent/Text-AI identity.
const LIME = "#c8f04c";
const LIME_INK = "#1a2004";

const NODE_META: Record<
  NodeType,
  { label: string; icon: React.ComponentType<{ className?: string }>; tint: string }
> = {
  prompt: { label: "Prompt", icon: Type, tint: "#2f9e44" },
  media: { label: "Media", icon: Upload, tint: "#e8890c" },
  asset: { label: "Assets", icon: FolderOpen, tint: "#d6409f" },
  llm: { label: "LLM Assistant", icon: Wand2, tint: LIME },
  image: { label: "Image generator", icon: ImageIcon, tint: "#0ea5b7" },
  video: { label: "Video generator", icon: Film, tint: "#5aa8f0" },
};

const RUN_MSGS = ["Warming up…", "Talking to the model…", "Mixing pixels…", "Almost there…"];

// Canvas-side validation copy — no job was created, nothing was spent, so it
// must not be rewritten by the job-error allow-list (which claims a refund).
const NO_PROMPT_MSG = "No prompt — type one or connect a Prompt node.";
const friendlyNodeError = (raw: string) =>
  raw === NO_PROMPT_MSG ? raw : friendlyJobError(raw);

async function fetchJobStatus(jobId: string, tries = 3): Promise<{
  status: "queued" | "processing" | "succeeded" | "failed";
  outputUrl?: string | null;
  error?: string | null;
}> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`/api/jobs/${jobId}`);
      if (!r.ok) throw new Error(`status ${r.status}`);
      return await readJson(r);
    } catch (e) {
      lastErr = e;
      await sleep(1000);
    }
  }
  throw lastErr;
}

async function downloadUrl(url: string, name: string) {
  try {
    const r = await fetch(url);
    const blob = await r.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objUrl;
    a.download = name;
    a.click();
    URL.revokeObjectURL(objUrl);
  } catch {
    window.open(url, "_blank");
  }
}

const nodeW = (n: FlowNode) => Math.max(n.w ?? NODE_SIZE[n.type].w, NODE_SIZE[n.type].minW);

// Textarea that grows with its content (capped, then scrolls) — no manual
// resize corner, no inner scrollbar on short text.
function AutoTextarea({
  value,
  onChange,
  onKeyDown,
  placeholder,
  className,
  minRows = 2,
  maxHeight = 320,
}: {
  value: string;
  onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  placeholder?: string;
  className?: string;
  minRows?: number;
  maxHeight?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Measure AFTER layout (rAF): at mount the flex width isn't resolved yet,
    // so the placeholder wraps at ~0 width and scrollHeight reads huge.
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
      el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
    };
    const raf = requestAnimationFrame(fit);
    return () => cancelAnimationFrame(raf);
  }, [value, maxHeight]);
  return (
    <textarea
      ref={ref}
      rows={minRows}
      value={value}
      onChange={onChange}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      className={`resize-none ${className ?? ""}`}
    />
  );
}

// Port anchor coordinates in CANVAS space (chip centers).
function portPos(n: FlowNode, port: "out" | PortKind) {
  if (port === "out") return { x: n.x + nodeW(n), y: n.y + 26 };
  if (port === "prompt") return { x: n.x, y: n.y + 26 };
  return { x: n.x, y: n.y + 58 };
}

function edgePath(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = Math.max(48, Math.abs(b.x - a.x) / 2);
  return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
}

type AssetItem = { id: string; type: "image" | "video"; url: string };

// ---------------------------------------------------------------------------
// Flow Agent (Flows v2): a brief goes to /api/llm with a planner system prompt
// that must return a strict-JSON build plan. The plan is validated locally,
// priced BEFORE anything is spent (per node AND whole flow), then built onto
// the canvas and optionally run. Each Agent draft costs 1 credit (Text AI).
// ---------------------------------------------------------------------------

import {
  AGENT_VIDEO_MODELS,
  demoPlan,
  parsePlan,
  plannerSystem,
  type AgentMsg,
  type AgentPlan,
  type PlanNodeSpec,
} from "@/lib/flows/plan";

export function FlowStudio({
  flowId,
  passthrough = false,
}: {
  flowId: string;
  passthrough?: boolean;
}) {
  const router = useRouter();
  const wrapRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const uploadTarget = useRef<string | null>(null);

  const [nodes, setNodes] = useState<FlowNode[]>([]);
  const [edges, setEdges] = useState<FlowEdge[]>([]);
  const [name, setName] = useState("Untitled flow");
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [connecting, setConnecting] = useState<{ from: string; x: number; y: number } | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [plusMenu, setPlusMenu] = useState<string | null>(null);
  const [assetPicker, setAssetPicker] = useState<string | null>(null);
  const [assets, setAssets] = useState<AssetItem[] | null>(null);
  const [assetsError, setAssetsError] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{
    url: string;
    kind: "image" | "video";
    path?: string;
    jobId?: string;
  } | null>(null);
  const [runningFlow, setRunningFlow] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const loaded = useRef(false);
  const { confirm, dialog } = useConfirm();

  // ---- Flow Agent (v2) ----
  const [agentOpen, setAgentOpen] = useState(true);
  const [agentInput, setAgentInput] = useState("");
  const [agentBusy, setAgentBusy] = useState(false);
  const [transcript, setTranscript] = useState<AgentMsg[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [transcript, agentBusy]);

  // Live mirrors so async runs never read stale state.
  const nodesRef = useRef<FlowNode[]>([]);
  const edgesRef = useRef<FlowEdge[]>([]);
  useEffect(() => {
    nodesRef.current = nodes;
  }, [nodes]);
  useEffect(() => {
    edgesRef.current = edges;
  }, [edges]);

  // ---- persistence (multi-flow store; this editor owns one flowId) ----
  useEffect(() => {
    const doc = getFlow(flowId);
    if (doc) {
      setNodes((doc.nodes as FlowNode[]) ?? []);
      setEdges((doc.edges as FlowEdge[]) ?? []);
      setName(doc.name ?? "Untitled flow");
    } else {
      // New flows start on an empty canvas — the hint overlay points at Add node.
      setNodes([]);
      setEdges([]);
      setName("Untitled flow");
    }
    loaded.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flowId]);

  const persist = useCallback(() => {
    const clean = nodesRef.current.map((n) => ({
      ...n,
      data: { ...n.data, status: undefined, msg: undefined },
    }));
    const thumb =
      nodesRef.current.find((n) => n.data.outputUrl)?.data.outputUrl ??
      nodesRef.current.find((n) => n.data.media?.kind !== "audio" && n.data.media)?.data
        .media?.url ??
      null;
    saveFlowDoc({
      id: flowId,
      name,
      nodes: clean,
      edges: edgesRef.current,
      updatedAt: Date.now(),
      thumb,
    });
  }, [flowId, name]);

  useEffect(() => {
    if (!loaded.current) return;
    const t = setTimeout(persist, 600); // autosave
    return () => clearTimeout(t);
  }, [nodes, edges, name, persist]);

  // Flush on unmount so a debounced save mid-flight when the user navigates
  // away isn't dropped (would lose the last node/edge edits).
  useEffect(() => {
    return () => {
      if (loaded.current) persist();
    };
  }, [persist]);

  function saveNow() {
    persist();
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1500);
  }

  const screenToCanvas = useCallback(
    (cx: number, cy: number) => {
      const rect = wrapRef.current!.getBoundingClientRect();
      return {
        x: (cx - rect.left - view.x) / view.k,
        y: (cy - rect.top - view.y) / view.k,
      };
    },
    [view],
  );

  // ---- trackpad: two-finger scroll pans, pinch (ctrlKey wheel) zooms ----
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const rect = el!.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        setView((v) => {
          const k = Math.min(1.75, Math.max(0.35, v.k * Math.exp(-e.deltaY * 0.01)));
          const scale = k / v.k;
          return { k, x: mx - (mx - v.x) * scale, y: my - (my - v.y) * scale };
        });
      } else {
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      }
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // ---- canvas pan (mouse drag on background) ----
  const panRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  function onBgPointerDown(e: React.PointerEvent) {
    if (e.target !== e.currentTarget) return;
    panRef.current = { sx: e.clientX, sy: e.clientY, ox: view.x, oy: view.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onBgPointerMove(e: React.PointerEvent) {
    if (connecting) {
      const p = screenToCanvas(e.clientX, e.clientY);
      setConnecting((c) => (c ? { ...c, x: p.x, y: p.y } : c));
    }
    if (!panRef.current) return;
    setView((v) => ({
      ...v,
      x: panRef.current!.ox + (e.clientX - panRef.current!.sx),
      y: panRef.current!.oy + (e.clientY - panRef.current!.sy),
    }));
  }
  function onBgPointerUp() {
    panRef.current = null;
    setConnecting(null);
  }
  function fitView() {
    // Read the live mirror — the Agent calls this right after a batch insert,
    // before the `nodes` closure has re-rendered.
    const ns = nodesRef.current;
    if (ns.length === 0 || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const xs = ns.map((n) => n.x);
    const ys = ns.map((n) => n.y);
    const minX = Math.min(...xs) - 60;
    const minY = Math.min(...ys) - 60;
    const maxX = Math.max(...ns.map((n) => n.x + nodeW(n))) + 60;
    const maxY = Math.max(...ys) + 420;
    const k = Math.min(1.2, Math.max(0.35, Math.min(rect.width / (maxX - minX), rect.height / (maxY - minY))));
    setView({ k, x: rect.width / 2 - ((minX + maxX) / 2) * k, y: rect.height / 2 - ((minY + maxY) / 2) * k });
  }

  // ---- node drag (header) ----
  const dragRef = useRef<{ id: string; dx: number; dy: number } | null>(null);
  function onNodeHeaderDown(e: React.PointerEvent, n: FlowNode) {
    // Buttons inside the header (delete) must keep working.
    if ((e.target as HTMLElement).closest("button")) return;
    e.stopPropagation();
    const p = screenToCanvas(e.clientX, e.clientY);
    dragRef.current = { id: n.id, dx: p.x - n.x, dy: p.y - n.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onNodeHeaderMove(e: React.PointerEvent) {
    if (!dragRef.current) return;
    const p = screenToCanvas(e.clientX, e.clientY);
    const { id, dx, dy } = dragRef.current;
    setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, x: p.x - dx, y: p.y - dy } : n)));
  }
  function onNodeHeaderUp() {
    dragRef.current = null;
  }

  // ---- node resize (Higgsfield-style: 4 corners + 4 sides) ----
  const resizeRef = useRef<{
    id: string;
    dx: -1 | 0 | 1;
    dy: -1 | 0 | 1;
    sx: number;
    sy: number;
    sw: number;
    sh: number;
    ox: number;
    oy: number;
  } | null>(null);
  function onResizeDown(e: React.PointerEvent, n: FlowNode, dx: -1 | 0 | 1, dy: -1 | 0 | 1) {
    e.stopPropagation();
    const el = (e.currentTarget as HTMLElement).closest("[data-flownode]") as HTMLElement | null;
    resizeRef.current = {
      id: n.id,
      dx,
      dy,
      sx: e.clientX,
      sy: e.clientY,
      sw: nodeW(n),
      sh: n.h ?? el?.offsetHeight ?? 200,
      ox: n.x,
      oy: n.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onResizeMove(e: React.PointerEvent) {
    const r = resizeRef.current;
    if (!r) return;
    const ddx = (e.clientX - r.sx) / view.k;
    const ddy = (e.clientY - r.sy) / view.k;
    const clampH = (v: number) => Math.min(MAX_H, Math.max(MIN_H, v));
    setNodes((ns) =>
      ns.map((n) => {
        if (n.id !== r.id) return n;
        // Each node type has its own floor — below it the controls wrap out
        // of the card, so resizing can grow but never squeeze past minW.
        const clampW = (v: number) =>
          Math.min(MAX_W, Math.max(NODE_SIZE[n.type].minW, v));
        let { x, y } = n;
        let w = nodeW(n);
        let h = n.h;
        if (r.dx === 1) w = clampW(r.sw + ddx);
        if (r.dx === -1) {
          w = clampW(r.sw - ddx);
          x = r.ox + (r.sw - w);
        }
        if (r.dy === 1) h = clampH(r.sh + ddy);
        if (r.dy === -1) {
          h = clampH(r.sh - ddy);
          y = r.oy + (r.sh - h);
        }
        return { ...n, x, y, w, h };
      }),
    );
  }
  function onResizeUp() {
    resizeRef.current = null;
  }

  const RESIZE_HANDLES: Array<{
    dx: -1 | 0 | 1;
    dy: -1 | 0 | 1;
    cls: string;
    corner: boolean;
  }> = [
    { dx: -1, dy: -1, cls: "-left-1 -top-1 size-2.5 cursor-nwse-resize", corner: true },
    { dx: 0, dy: -1, cls: "left-8 right-8 -top-1 h-2 cursor-ns-resize", corner: false },
    { dx: 1, dy: -1, cls: "-right-1 -top-1 size-2.5 cursor-nesw-resize", corner: true },
    { dx: 1, dy: 0, cls: "-right-1 top-8 bottom-8 w-2 cursor-ew-resize", corner: false },
    { dx: 1, dy: 1, cls: "-right-1 -bottom-1 size-2.5 cursor-nwse-resize", corner: true },
    { dx: 0, dy: 1, cls: "left-8 right-8 -bottom-1 h-2 cursor-ns-resize", corner: false },
    { dx: -1, dy: 1, cls: "-left-1 -bottom-1 size-2.5 cursor-nesw-resize", corner: true },
    { dx: -1, dy: 0, cls: "-left-1 top-8 bottom-8 w-2 cursor-ew-resize", corner: false },
  ];

  // ---- graph edits ----
  function spawnNode(type: NodeType, x: number, y: number, data: FlowNode["data"] = {}): string {
    const id = nid();
    const base: FlowNode["data"] =
      type === "image"
        ? { model: IMAGE_MODELS[0], batch: 1, ...data }
        : type === "video"
          ? { model: VIDEO_MODELS[0], audio: true, ...data }
          : data;
    setNodes((ns) => [...ns, { id, type, x, y, data: base }]);
    return id;
  }
  function addNode(type: NodeType) {
    const rect = wrapRef.current?.getBoundingClientRect();
    const center = rect
      ? screenToCanvas(rect.left + rect.width / 2, rect.top + rect.height / 3)
      : { x: 200, y: 200 };
    spawnNode(
      type,
      center.x - NODE_SIZE[type].w / 2 + (nodes.length % 3) * 24,
      center.y + (nodes.length % 3) * 24,
    );
    setAddOpen(false);
  }
  function removeNode(id: string) {
    setNodes((ns) => ns.filter((n) => n.id !== id));
    setEdges((es) => es.filter((e) => e.from !== id && e.to !== id));
    setPlusMenu((m) => (m === id ? null : m));
  }
  function patchNode(id: string, patch: Partial<FlowNode["data"]>) {
    setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)));
  }
  function startConnect(e: React.PointerEvent, from: string) {
    e.stopPropagation();
    const p = screenToCanvas(e.clientX, e.clientY);
    setConnecting({ from, x: p.x, y: p.y });
  }
  function completeConnect(to: string, toPort: PortKind) {
    setConnecting((c) => {
      if (!c || c.from === to) return null;
      const target = nodes.find((n) => n.id === to);
      const source = nodes.find((n) => n.id === c.from);
      if (!target || !source) return null;
      // Text into a prompt port comes from a Prompt node or a Text AI node.
      if (toPort === "prompt" && source.type !== "prompt" && source.type !== "llm") return null;
      if (toPort === "media" && (source.type === "prompt" || source.type === "llm")) return null;
      setEdges((es) => {
        const next = es.filter((e) => !(e.to === to && e.toPort === toPort && toPort === "prompt"));
        if (next.some((e) => e.from === c.from && e.to === to && e.toPort === toPort)) return next;
        return [...next, { id: nid(), from: c.from, to, toPort }];
      });
      return null;
    });
  }
  // Node "+" quick-attach: spawn an input node pre-wired to this generator.
  function quickAttach(genId: string, kind: "prompt" | "media" | "asset") {
    const gen = nodes.find((n) => n.id === genId);
    if (!gen) return;
    const y = gen.y + (kind === "prompt" ? -20 : 120);
    const id = spawnNode(kind, gen.x - 340, y);
    setEdges((es) => [
      ...es.filter((e) => !(e.to === genId && e.toPort === "prompt" && kind === "prompt")),
      { id: nid(), from: id, to: genId, toPort: kind === "prompt" ? "prompt" : "media" },
    ]);
    setPlusMenu(null);
    if (kind === "asset") openAssetPicker(id);
  }

  // ---- assets ----
  async function openAssetPicker(nodeId: string) {
    setAssetPicker(nodeId);
    if (assets !== null) return;
    try {
      const supabase = createClient();
      // 查询构造器是可 await 的 thenable，但类型上不是 PromiseLike<unknown>，
      // 这里显式收敛为 Promise，避免 TS1320（不影响运行时行为）。
      const query = supabase
        .from("jobs")
        .select("id, type, output_media_url")
        .eq("status", "succeeded")
        .order("created_at", { ascending: false })
        .limit(30) as unknown as Promise<{ data: Record<string, any>[] | null; error: unknown }>;
      const { data, error } = await query;
      if (error) throw error;
      setAssets(
        (data ?? [])
          .filter((j: Record<string, any>) => j.output_media_url)
          .map((j: Record<string, any>) => ({
            id: j.id as string,
            type: j.type as "image" | "video",
            url: j.output_media_url as string,
          })),
      );
    } catch {
      setAssetsError("Could not load your generations — are you signed in?");
      setAssets([]);
    }
  }

  // ---- running ----
  async function runNode(id: string): Promise<boolean> {
    const node = nodesRef.current.find((n) => n.id === id);
    if (!node || (node.type !== "image" && node.type !== "video")) return false;
    const get = (x: string) => nodesRef.current.find((n) => n.id === x);

    const promptEdge = edgesRef.current.find((e) => e.to === id && e.toPort === "prompt");
    const promptSrc = promptEdge ? get(promptEdge.from) : undefined;
    // A Text AI source feeds its OUTPUT (not its instruction) downstream.
    const promptText =
      (promptSrc ? (promptSrc.type === "llm" ? promptSrc.data.llmOut : promptSrc.data.text) : undefined) ??
      node.data.text ??
      "";
    if (!promptText.trim()) {
      patchNode(id, { status: "failed", error: NO_PROMPT_MSG });
      return false;
    }

    const mediaEdges = edgesRef.current.filter((e) => e.to === id && e.toPort === "media");
    const inputRefs: Array<{ path?: string; jobId?: string; role: string }> = [];
    for (const e of mediaEdges) {
      const src = get(e.from);
      if (!src) continue;
      if (src.type === "media" && src.data.media) {
        inputRefs.push({ path: src.data.media.path, role: "reference" });
      } else if (src.type === "asset" && src.data.asset) {
        inputRefs.push({ jobId: src.data.asset.jobId, role: "reference" });
      } else if ((src.type === "image" || src.type === "video") && src.data.outputJobId) {
        inputRefs.push({ jobId: src.data.outputJobId, role: "reference" });
      }
    }
    const def = modelDef(node.data.model!);
    if (node.type === "video" && def.videoParams && !def.videoParams.refRoles.includes("reference")) {
      inputRefs.forEach((r, i) => (r.role = i === 0 ? "start" : "end"));
      inputRefs.splice(2);
    }

    const params =
      node.type === "video"
        ? {
            seconds: node.data.seconds ?? def.videoParams?.defaultDuration ?? 5,
            aspect_ratio: node.data.aspect || undefined,
            resolution: node.data.resolution || undefined,
            generate_audio: def.videoParams?.audioToggle ? node.data.audio !== false : undefined,
          }
        : {
            count: node.data.batch ?? 1,
            aspect_ratio: node.data.aspect || undefined,
            image_size: node.data.imageSize || undefined,
            resolution: node.data.resolution || undefined,
            quality: node.data.quality || undefined,
          };

    patchNode(id, { status: "running", error: null, msg: RUN_MSGS[0] });
    const msgTimer = setInterval(() => {
      patchNode(id, { msg: RUN_MSGS[Math.floor(Math.random() * RUN_MSGS.length)] });
    }, 2400);

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: node.data.model, prompt: promptText, inputRefs, params }),
      });
      const data = await readJson(res);
      if (!res.ok) {
        // PRE-SPEND rejection (402 out of credits, 403 plan gate, 429
        // concurrency, past-due, moderation). No job exists and nothing was
        // charged, so this must NOT go through the job-failure allow-list —
        // that rewrote every one of them as "your credits were refunded",
        // destroying the real reason and claiming a refund that never happened.
        patchNode(id, {
          status: "failed",
          error: data.error ?? REQUEST_FAILED,
          jobError: false,
        });
        return false;
      }
      let status = data.status as string;
      const jobId = data.jobId as string;
      // Bound the client poll. Without a cap a stranded job kept this loop (and
      // the whole flow run) alive indefinitely, hammering /api/jobs for hours.
      // The server-side reaper owns the tail: it finalizes or refunds the job.
      const pollMs = node.type === "video" ? 3000 : 1500;
      const maxPolls = Math.ceil((8 * 60_000) / pollMs);
      let polls = 0;
      while (status === "queued" || status === "processing") {
        if (++polls > maxPolls) {
          patchNode(id, {
            status: "failed",
            error:
              "This is taking longer than usual — it will finish in the background. Check your gallery in a few minutes; you're refunded automatically if it fails.",
            jobError: false,
          });
          return false;
        }
        await sleep(pollMs);
        const j = await fetchJobStatus(jobId);
        status = j.status;
        if (status === "failed") throw new Error(j.error ?? "Generation failed — credits refunded");
        if (status === "succeeded") {
          patchNode(id, { status: "done", outputUrl: j.outputUrl, outputJobId: jobId });
        }
      }
      if (status === "succeeded") {
        const j = await fetchJobStatus(jobId);
        patchNode(id, { status: "done", outputUrl: j.outputUrl, outputJobId: jobId });
        router.refresh();
        return true;
      }
      throw new Error(data.error ?? REQUEST_FAILED);
    } catch (e) {
      // Reached only via a job-poll failure — a job existed, so the spend/refund
      // language in the allow-listed copy is accurate here.
      patchNode(id, { status: "failed", error: clientErrorMessage(e), jobError: true });
      router.refresh();
      return false;
    } finally {
      clearInterval(msgTimer);
    }
  }

  // Text AI node: instruction (its own textarea) + optional upstream text →
  // /api/llm → result stored in data.llmOut, which downstream generators read
  // as their prompt.
  async function runLlmNode(id: string): Promise<boolean> {
    const node = nodesRef.current.find((n) => n.id === id);
    if (!node || node.type !== "llm") return false;
    const promptEdge = edgesRef.current.find((e) => e.to === id && e.toPort === "prompt");
    const src = promptEdge ? nodesRef.current.find((n) => n.id === promptEdge.from) : undefined;
    const input = (src ? (src.type === "llm" ? src.data.llmOut : src.data.text) : "") ?? "";
    const instruction = node.data.text ?? "";
    if (!instruction.trim() && !input.trim()) {
      patchNode(id, { status: "failed", error: "Tell the AI what to write — or connect a Prompt node." });
      return false;
    }
    patchNode(id, { status: "running", error: null, msg: "Writing…" });
    try {
      const res = await fetch("/api/llm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ instruction, input, systemPrompt: node.data.systemPrompt ?? "" }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error ?? "LLM Assistant failed");
      patchNode(id, { status: "done", llmOut: data.output, llmView: "result" });
      router.refresh(); // balance changed
      return true;
    } catch (e) {
      patchNode(id, { status: "failed", error: clientErrorMessage(e) });
      return false;
    }
  }

  // `only` scopes the run to a specific set of node ids. "Build & run" passes
  // the nodes it just created: without it the run swept the WHOLE canvas, so a
  // second Agent plan re-charged every generator already sitting there and the
  // total billed exceeded the Σ the user approved on the plan card.
  async function runFlow(only?: Set<string>) {
    setRunningFlow(true);
    try {
      // Runnable nodes: Text AI + generators. Dependencies flow along BOTH
      // ports — a generator waits for the Text AI feeding its prompt just like
      // it waits for an upstream generator feeding its media.
      const runnable = nodesRef.current.filter(
        (n) =>
          (n.type === "llm" || n.type === "image" || n.type === "video") &&
          (!only || only.has(n.id)),
      );
      const deps = new Map<string, Set<string>>();
      for (const g of runnable) deps.set(g.id, new Set());
      for (const e of edgesRef.current) {
        const src = nodesRef.current.find((n) => n.id === e.from);
        if (!src || !deps.has(e.to)) continue;
        const srcRunnable = src.type === "llm" || src.type === "image" || src.type === "video";
        if (srcRunnable) deps.get(e.to)!.add(e.from);
      }
      const done = new Set<string>();
      const order: string[] = [];
      let progressed = true;
      while (order.length < runnable.length && progressed) {
        progressed = false;
        for (const g of runnable) {
          if (done.has(g.id)) continue;
          if ([...deps.get(g.id)!].every((d) => done.has(d))) {
            order.push(g.id);
            done.add(g.id);
            progressed = true;
          }
        }
      }
      for (const id of order) {
        const n = nodesRef.current.find((x) => x.id === id);
        const ok = n?.type === "llm" ? await runLlmNode(id) : await runNode(id);
        if (!ok) break;
      }
    } finally {
      setRunningFlow(false);
    }
  }

  // ---- Flow Agent: price, build, run ----
  // Per-node retail cost of a PLAN step (before anything exists on canvas).
  const planNodeCost = (n: PlanNodeSpec): number =>
    n.type === "llm"
      ? 1
      : n.type === "image"
        ? computeCost(n.model as ModelKey, { count: n.batch ?? 1 }, { passthrough })
        : n.type === "video"
          ? computeCost(n.model as ModelKey, { seconds: n.seconds ?? 5 }, { passthrough })
          : 0;
  const planTotal = (p: AgentPlan) => p.nodes.reduce((s, n) => s + planNodeCost(n), 0);

  // Whole-flow cost of what's ON the canvas right now (Run flow shows this).
  const flowCost = nodes.reduce((sum, n) => {
    if (n.type === "llm") return sum + 1;
    if (n.type !== "image" && n.type !== "video") return sum;
    const model = coerceModelKey(
      n.data.model,
      n.type === "image" ? IMAGE_MODELS[0] : VIDEO_MODELS[0],
    );
    const def = modelDef(model);
    return (
      sum +
      computeCost(
        model,
        {
          count: n.data.batch ?? 1,
          seconds: n.data.seconds ?? def.videoParams?.defaultDuration ?? 5,
          resolution: n.data.resolution || undefined,
          quality: n.data.quality || undefined,
          // Audio-off is cheaper on Kling; runNode sends generate_audio, so
          // omitting it here quoted the audio-ON price and the server charged
          // the discounted one — the whole-flow Σ never matched the invoice.
          audio: n.data.audio !== false,
        },
        { passthrough },
      )
    );
  }, 0);

  // Lay the plan out by topological depth (column) and order within it (row),
  // below any nodes already on the canvas, then wire the edges.
  function buildPlan(plan: AgentPlan, msgId: string, run: boolean) {
    const depth = new Map<string, number>();
    for (const n of plan.nodes) depth.set(n.id, 0);
    for (let i = 0; i < plan.nodes.length; i++) {
      for (const e of plan.edges) {
        const d = (depth.get(e.from) ?? 0) + 1;
        if (d > (depth.get(e.to) ?? 0)) depth.set(e.to, d);
      }
    }
    const startX = 120;
    const startY = nodesRef.current.length
      ? Math.max(...nodesRef.current.map((n) => n.y)) + 460
      : 90;
    const rows: Record<number, number> = {};
    const idMap = new Map<string, string>();
    const created: FlowNode[] = plan.nodes.map((p) => {
      const d = depth.get(p.id) ?? 0;
      const row = rows[d] ?? 0;
      rows[d] = row + 1;
      const id = nid();
      idMap.set(p.id, id);
      const data: FlowNode["data"] =
        p.type === "prompt"
          ? { text: p.text ?? "" }
          : p.type === "llm"
            ? { text: p.text ?? "", systemPrompt: p.system }
            : p.type === "image"
              ? { model: p.model as ModelKey, text: p.text || undefined, batch: p.batch ?? 1 }
              : {
                  model: p.model as ModelKey,
                  text: p.text || undefined,
                  seconds: p.seconds,
                  audio: true,
                };
      return { id, type: p.type, x: startX + d * 440, y: startY + row * 360, data };
    });
    const createdEdges: FlowEdge[] = plan.edges.map((e) => ({
      id: nid(),
      from: idMap.get(e.from)!,
      to: idMap.get(e.to)!,
      toPort: e.port,
    }));
    setNodes((ns) => [...ns, ...created]);
    setEdges((es) => [...es, ...createdEdges]);
    setTranscript((t) => t.map((m) => (m.id === msgId ? { ...m, built: true } : m)));
    // Refs settle after this frame; then frame the new nodes (and run ONLY
    // them — the plan card quoted the price of these nodes, nothing else).
    setTimeout(() => {
      fitView();
      if (run) void runFlow(new Set(created.map((n) => n.id)));
    }, 120);
  }

  async function askAgent() {
    const brief = agentInput.trim();
    if (!brief || agentBusy) return;
    setAgentInput("");
    setAgentBusy(true);
    setTranscript((t) => [...t, { id: nid(), role: "user", text: brief }]);
    try {
      const res = await fetch("/api/llm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ instruction: brief, systemPrompt: plannerSystem() }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error ?? "The Agent is unavailable right now.");
      let plan = parsePlan(String(data.output ?? ""));
      if (!plan && String(data.output ?? "").startsWith("[mock text-ai]")) plan = demoPlan(brief);
      if (!plan) {
        setTranscript((t) => [
          ...t,
          {
            id: nid(),
            role: "agent",
            text: "I couldn't turn that into a valid plan — describe the end result (e.g. “3 product shots on marble, then animate the best one”) and I'll try again.",
          },
        ]);
        return;
      }
      const msgId = nid();
      setTranscript((t) => [...t, { id: msgId, role: "agent", text: plan.summary, plan }]);
      router.refresh(); // 1 credit spent on the draft — refresh the balance
    } catch (e) {
      setTranscript((t) => [
        ...t,
        { id: nid(), role: "agent", text: clientErrorMessage(e) },
      ]);
    } finally {
      setAgentBusy(false);
    }
  }

  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    const target = uploadTarget.current;
    uploadTarget.current = null;
    if (!file || !target) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await uploadFile(fd);
      const d = await readJson(r);
      if (!r.ok) throw new Error(d.error ?? UPLOAD_FAILED);
      patchNode(target, { media: { url: d.url, path: d.path, kind: d.kind, name: file.name } });
    } catch (err) {
      patchNode(target, { error: clientErrorMessage(err) });
    } finally {
      setUploading(false);
    }
  }

  // ---- renderers ----
  function mediaPreview(
    url: string,
    kind: "image" | "video",
    nodeId?: string,
    path?: string,
    jobId?: string,
  ) {
    return (
      <div className="group/media relative">
        {kind === "video" ? (
          <video src={url} controls muted className="w-full rounded-[10px] bg-black" />
        ) : (
          <RefImage src={url} path={path} jobId={jobId} alt="" className="w-full rounded-[10px]" />
        )}
        <div className="absolute right-1.5 top-1.5 flex gap-1.5 opacity-0 transition-opacity group-hover/media:opacity-100">
          <button
            type="button"
            onClick={() => setLightbox({ url, kind, path, jobId })}
            title="View full screen"
            className="grid size-7 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm hover:bg-black/75"
          >
            <Expand className="size-3.5" />
          </button>
          <button data-glass-action="frost"
            type="button"
            onClick={() => downloadUrl(url, `flow-${(nodeId ?? "media").slice(0, 8)}.${kind === "video" ? "mp4" : "png"}`)}
            title="Download"
            className="grid size-7 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm hover:bg-black/75"
          >
            <Download className="size-3.5" />
          </button>
        </div>
      </div>
    );
  }

  function renderGenBody(n: FlowNode) {
    const isVideo = n.type === "video";
    const list = isVideo ? VIDEO_MODELS : IMAGE_MODELS;
    // Persisted flow docs may carry a model key the registry has since dropped —
    // coerce to a valid key so a stale doc can never crash the canvas render.
    const model = coerceModelKey(n.data.model, list[0]);
    const def = modelDef(model);
    const vSpec = def.videoParams;
    const iSpec = def.imageParams;
    const batch = n.data.batch ?? 1;
    const cost = computeCost(
      model,
      {
        count: batch,
        seconds: n.data.seconds ?? vSpec?.defaultDuration ?? 5,
        resolution: n.data.resolution || undefined,
        quality: n.data.quality || undefined,
        audio: n.data.audio !== false,
      },
      { passthrough },
    );
    return (
      <div className="flex flex-col gap-2.5 p-3">
        <AutoTextarea
          value={n.data.text ?? ""}
          onChange={(e) => patchNode(n.id, { text: e.target.value })}
          minRows={2}
          placeholder="Prompt (or connect a Prompt node)"
          className="w-full rounded-[10px] border border-[var(--line)] bg-[var(--inset)] px-2.5 py-2 text-[13px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--faint)] focus:border-[var(--brand)] focus:outline-none"
        />
        <Dropdown
          value={model}
          options={list}
          onChange={(v) => {
            const d = modelDef(v as ModelKey);
            patchNode(n.id, {
              model: v as ModelKey,
              seconds: d.videoParams?.defaultDuration,
              aspect: d.videoParams?.aspectRatio?.default ?? d.imageParams?.aspectRatio?.default ?? "",
              imageSize: d.imageParams?.imageSize?.default ?? "",
              resolution: d.videoParams?.resolution?.default ?? d.imageParams?.resolution?.default ?? "",
              quality: d.imageParams?.quality?.default ?? "",
              batch: 1,
            });
          }}
          format={(v) => modelDef(coerceModelKey(v)).label}
        />
        <div className="grid grid-cols-2 gap-2">
          {isVideo && vSpec && (
            <Dropdown
              value={String(n.data.seconds ?? vSpec.defaultDuration)}
              options={vSpec.durations.map(String)}
              onChange={(v) => patchNode(n.id, { seconds: Number(v) })}
              format={(v) => `${v}s`}
            />
          )}
          {isVideo && vSpec?.aspectRatio && (
            <Dropdown
              value={n.data.aspect || vSpec.aspectRatio.default}
              options={vSpec.aspectRatio.options}
              onChange={(v) => patchNode(n.id, { aspect: v })}
            />
          )}
          {!isVideo && iSpec?.aspectRatio && (
            <Dropdown
              value={n.data.aspect || iSpec.aspectRatio.default}
              options={iSpec.aspectRatio.options}
              onChange={(v) => patchNode(n.id, { aspect: v })}
            />
          )}
          {!isVideo && iSpec?.imageSize && (
            <Dropdown
              value={n.data.imageSize || iSpec.imageSize.default}
              options={iSpec.imageSize.options}
              onChange={(v) => patchNode(n.id, { imageSize: v })}
              format={(v) => v.replace(/_/g, " ")}
            />
          )}
          {!isVideo && iSpec?.quality && (
            <Dropdown
              value={n.data.quality || iSpec.quality.default}
              options={iSpec.quality.options}
              onChange={(v) => patchNode(n.id, { quality: v })}
              format={(v) => `quality ${v}`}
            />
          )}
          {(isVideo ? vSpec?.resolution : iSpec?.resolution) && (
            <Dropdown
              value={
                n.data.resolution ||
                (isVideo ? vSpec!.resolution!.default : iSpec!.resolution!.default)
              }
              options={isVideo ? vSpec!.resolution!.options : iSpec!.resolution!.options}
              onChange={(v) => patchNode(n.id, { resolution: v })}
            />
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          {!isVideo && iSpec && iSpec.maxBatch > 1 ? (
            <div className="flex items-center gap-1 rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-1 py-0.5">
              <button data-glass-action="icon"
                type="button"
                onClick={() => patchNode(n.id, { batch: Math.max(1, batch - 1) })}
                className="grid size-6 place-items-center rounded-full text-[var(--sub)] hover:bg-[var(--inset)]"
                aria-label="Fewer images"
              >
                <Minus className="size-3" />
              </button>
              <span className="w-8 text-center text-[13px] font-medium text-[var(--ink)]">
                {batch}/{iSpec.maxBatch}
              </span>
              <button data-glass-action="icon"
                type="button"
                onClick={() => patchNode(n.id, { batch: Math.min(iSpec.maxBatch, batch + 1) })}
                className="grid size-6 place-items-center rounded-full text-[var(--sub)] hover:bg-[var(--inset)]"
                aria-label="More images"
              >
                <Plus className="size-3" />
              </button>
            </div>
          ) : isVideo && vSpec?.audioToggle ? (
            <button
              type="button"
              role="switch"
              aria-checked={n.data.audio !== false}
              onClick={() => patchNode(n.id, { audio: n.data.audio === false })}
              className="flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-2.5 py-1 text-[13px] font-medium text-[var(--sub)] hover:text-[var(--ink)]"
            >
              <Music className="size-3" />
              Audio {n.data.audio !== false ? "on" : "off"}
            </button>
          ) : (
            <span />
          )}
          <button data-glass-action="generate"
            type="button"
            disabled={n.data.status === "running" || runningFlow}
            onClick={() => runNode(n.id)}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--brand)] px-3.5 py-2 text-[13px] font-medium text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)] disabled:opacity-50"
          >
            <Sparkles className="size-3.5" />
            Generate
            <span className="rounded-full bg-black/15 px-1.5 py-0.5 font-display text-[11.5px] font-bold">
              {cost} cr
            </span>
          </button>
        </div>

        {n.data.status === "running" ? (
          <div className="relative h-28 overflow-hidden rounded-[10px]">
            <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-[var(--inset)] via-[var(--secondary)] to-[var(--inset)]" />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5">
              <Loader2 className="size-4 animate-spin text-[var(--brand)]" />
              <span className="text-[13px] font-medium text-[var(--ink)]">
                {n.data.msg ?? "Generating…"}
              </span>
            </div>
          </div>
        ) : n.data.outputUrl ? (
          mediaPreview(n.data.outputUrl, isVideo ? "video" : "image", n.id, undefined, n.data.outputJobId)
        ) : null}
        {n.data.status === "failed" && n.data.error && (
          <p className="rounded-[8px] border border-[var(--destructive)]/30 bg-[var(--destructive)]/5 px-2 py-1.5 text-[12px] leading-snug text-[var(--destructive)]">
            {n.data.jobError === false ? n.data.error : friendlyNodeError(n.data.error)}
          </p>
        )}
      </div>
    );
  }

  function renderLlmBody(n: FlowNode) {
    const view = n.data.llmView === "result" && n.data.llmOut ? "result" : "prompt";
    const sysOpen = n.data.sysOpen === true;
    return (
      <div className="flex flex-col gap-2.5 p-3">
        {/* Prompt | Result tabs (Higgsfield pattern) */}
        <div className="flex items-center justify-between">
          <div className="flex gap-1 rounded-full border border-[var(--line)] bg-[var(--inset)] p-0.5">
            {(["prompt", "result"] as const).map((t) => (
              <button data-glass-action="segment" aria-pressed={view===t}
                key={t}
                type="button"
                disabled={t === "result" && !n.data.llmOut}
                onClick={() => patchNode(n.id, { llmView: t })}
                className={[
                  "rounded-full px-3 py-1 text-[12.5px] font-semibold capitalize transition-colors disabled:opacity-40",
                  view === t
                    ? "bg-[var(--card)] text-[var(--ink)] shadow-sm"
                    : "text-[var(--faint)] hover:text-[var(--sub)]",
                ].join(" ")}
              >
                {t}
              </button>
            ))}
          </div>
          <button data-glass-action="generate"
            type="button"
            disabled={n.data.status === "running" || runningFlow}
            onClick={() => runLlmNode(n.id)}
            className="inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{ background: LIME, color: LIME_INK }}
          >
            <Wand2 className="size-3.5" />
            Write
            <span className="rounded-full bg-black/15 px-1.5 py-0.5 font-display text-[11.5px] font-bold">1 cr</span>
          </button>
        </div>

        {view === "prompt" ? (
          <>
            <div className="rounded-[10px] border border-[var(--line)] bg-[var(--inset)]">
              <span className="block px-2.5 pt-2 font-display text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--faint)]">
                User prompt
              </span>
              <AutoTextarea
                value={n.data.text ?? ""}
                onChange={(e) => patchNode(n.id, { text: e.target.value })}
                minRows={3}
                placeholder="Enter your instructions…"
                className="w-full bg-transparent px-2.5 pb-2 pt-1 text-[13px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--faint)] focus:outline-none"
              />
            </div>
            <div className="rounded-[10px] border border-[var(--line)] bg-[var(--inset)]">
              <button data-glass-action="frost"
                type="button"
                onClick={() => patchNode(n.id, { sysOpen: !sysOpen })}
                className="flex w-full items-center justify-between px-2.5 py-2 font-display text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--faint)] hover:text-[var(--sub)]"
              >
                System prompt (optional)
                <span className="text-[12px] leading-none">{sysOpen ? "▴" : "▾"}</span>
              </button>
              {sysOpen && (
                <AutoTextarea
                  value={n.data.systemPrompt ?? ""}
                  onChange={(e) => patchNode(n.id, { systemPrompt: e.target.value })}
                  minRows={4}
                  placeholder="Define the assistant's role — e.g. “You are a UGC scriptwriter. Write a 10-second script broken down by timing blocks…”"
                  className="w-full bg-transparent px-2.5 pb-2 text-[13px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--faint)] focus:outline-none"
                />
              )}
            </div>
            <span className="text-[12px] text-[var(--faint)]">Feeds connected generators</span>
          </>
        ) : (
          <div className="rounded-[10px] border border-[#c8f04c]/30 bg-[#c8f04c]/5">
            <div className="flex items-center justify-between px-2.5 pt-2">
              <span className="font-display text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--faint)]">
                Result
              </span>
              <button data-glass-action="frost"
                type="button"
                title="Copy"
                onClick={() => navigator.clipboard?.writeText(n.data.llmOut ?? "")}
                className="text-[var(--faint)] transition-colors hover:text-[var(--ink)]"
              >
                <CopyIcon className="size-3.5" />
              </button>
            </div>
            <div className="max-h-48 overflow-y-auto whitespace-pre-wrap px-2.5 pb-2 pt-1 text-[13px] leading-relaxed text-[var(--ink)]">
              {n.data.llmOut}
            </div>
          </div>
        )}

        {n.data.status === "running" && (
          <div className="flex items-center gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--inset)] px-2.5 py-2 text-[13px] text-[var(--sub)]">
            <Loader2 className="size-3.5 animate-spin text-[#c8f04c]" />
            Writing…
          </div>
        )}
        {n.data.status === "failed" && n.data.error && (
          <p className="rounded-[8px] border border-[var(--destructive)]/30 bg-[var(--destructive)]/5 px-2 py-1.5 text-[12px] leading-snug text-[var(--destructive)]">
            {n.data.error}
          </p>
        )}
      </div>
    );
  }

  const isGen = (n: FlowNode) => n.type === "image" || n.type === "video";
  const outIcon = (n: FlowNode) => {
    if (n.type === "prompt") return Type;
    if (n.type === "llm") return Wand2;
    if (n.type === "video") return Film;
    if (n.type === "media" && n.data.media?.kind === "video") return Film;
    if (n.type === "media" && n.data.media?.kind === "audio") return Music;
    if (n.type === "asset" && n.data.asset?.kind === "video") return Film;
    return ImageIcon;
  };

  return (
    // The canvas is intentionally DARK in both themes (console surface, same
    // pattern as Film Studio / UGC Lab): data-theme=dark supplies the dark
    // token set, film-console remaps them to the deeper console grays.
    <div data-theme="dark" className="film-console relative flex-1 overflow-hidden">
      {/* Toolbar */}
      <div className="absolute left-4 top-4 z-30 flex flex-wrap items-center gap-2">
        <div
          className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--card)] py-1.5 pl-4 pr-1.5"
          style={{ boxShadow: "var(--shadow)" }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-40 bg-transparent font-display text-[14px] font-bold text-[var(--ink)] focus:outline-none"
          />
          <button data-glass-action="solid"
            type="button"
            onClick={saveNow}
            className={[
              "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors",
              savedFlash
                ? "bg-[var(--positive)] text-[var(--positive-ink)]"
                : "bg-[var(--brand)] text-[var(--brand-ink)] hover:bg-[var(--brand-press)]",
            ].join(" ")}
          >
            {savedFlash ? "Saved ✓" : "Save"}
          </button>
        </div>

        <div className="relative">
          <button data-glass-action="menu"
            type="button"
            onClick={() => setAddOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--card)] px-3.5 py-2 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--inset)]"
            style={{ boxShadow: "var(--shadow)" }}
          >
            <Plus className="size-3.5" />
            Add node
          </button>
          {addOpen && (
            <>
              <div className="fixed inset-0 z-20" onClick={() => setAddOpen(false)} />
              <div
                className="absolute left-0 top-full z-30 mt-1.5 w-52 rounded-[14px] border border-[var(--line)] bg-[var(--popover)] p-1"
                style={{ boxShadow: "var(--shadow)" }}
              >
                {(Object.keys(NODE_META) as NodeType[]).map((t) => {
                  const M = NODE_META[t];
                  const Icon = M.icon;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => addNode(t)}
                      className="flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--inset)]"
                    >
                      <span
                        className="grid size-7 place-items-center rounded-[8px]"
                        style={{ background: `${M.tint}22`, color: M.tint }}
                      >
                        <Icon className="size-3.5" />
                      </span>
                      {M.label}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div
          className="flex items-center gap-0.5 rounded-full border border-[var(--line)] bg-[var(--card)] p-1"
          style={{ boxShadow: "var(--shadow)" }}
        >
          <button data-glass-action="icon"
            type="button"
            onClick={() => setView((v) => ({ ...v, k: Math.max(0.35, v.k * 0.9) }))}
            className="grid size-7 place-items-center rounded-full text-[var(--sub)] hover:bg-[var(--inset)]"
            aria-label="Zoom out"
          >
            <Minus className="size-3.5" />
          </button>
          <span className="w-10 text-center text-[13px] font-medium text-[var(--sub)]">
            {Math.round(view.k * 100)}%
          </span>
          <button data-glass-action="icon"
            type="button"
            onClick={() => setView((v) => ({ ...v, k: Math.min(1.75, v.k * 1.1) }))}
            className="grid size-7 place-items-center rounded-full text-[var(--sub)] hover:bg-[var(--inset)]"
            aria-label="Zoom in"
          >
            <ZoomIn className="size-3.5" />
          </button>
          <button data-glass-action="icon"
            type="button"
            onClick={fitView}
            className="grid size-7 place-items-center rounded-full text-[var(--sub)] hover:bg-[var(--inset)]"
            aria-label="Fit view"
            title="Fit view"
          >
            <Maximize2 className="size-3.5" />
          </button>
        </div>

        <div
          className="flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--card)] p-1"
          style={{ boxShadow: "var(--shadow)" }}
        >
          <button data-glass-action="generate"
            type="button"
            disabled={runningFlow}
            onClick={() => void runFlow()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)] disabled:opacity-50"
          >
            {runningFlow ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />}
            Run flow
            {flowCost > 0 && (
              <span className="rounded-full bg-black/15 px-1.5 py-0.5 font-display text-[11.5px] font-bold">
                {flowCost} cr
              </span>
            )}
          </button>
          <button data-glass-action="solid"
            type="button"
            onClick={() => setConfirmReset(true)}
            className="rounded-full px-3 py-1.5 text-[13px] font-medium text-[var(--sub)] transition-colors hover:text-[var(--ink)]"
          >
            Reset
          </button>
        </div>

        <button data-glass-action="segment"
          type="button"
          onClick={() => setAgentOpen((o) => !o)}
          aria-pressed={agentOpen}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--card)] px-3.5 py-2 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--inset)]"
          style={{ boxShadow: "var(--shadow)" }}
        >
          <Bot className="size-3.5" style={{ color: LIME }} />
          Agent
          <span
            className="rounded-[5px] px-1 py-0.5 font-display text-[9px] font-black uppercase leading-none tracking-[0.06em]"
            style={{ background: LIME, color: LIME_INK }}
          >
            New
          </span>
        </button>
      </div>

      {/* Reset confirmation */}
      {confirmReset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm"
          onClick={() => setConfirmReset(false)}
        >
          <div
            className="w-full max-w-sm rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)] p-6"
            style={{ boxShadow: "var(--shadow)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-[16px] font-bold">Reset this flow?</h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--sub)]">
              This clears every node and connection in “{name || "Untitled flow"}”
              and leaves an empty canvas. Your other saved flows are untouched.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button data-glass-action="frost"
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-4 py-2 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--inset)]"
              >
                Cancel
              </button>
              <button data-glass-action="frost"
                type="button"
                onClick={() => {
                  setNodes([]);
                  setEdges([]);
                  setConfirmReset(false);
                }}
                className="rounded-full bg-[var(--destructive)] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:opacity-90"
              >
                Reset flow
              </button>
            </div>
          </div>
        </div>
      )}

      <span className="absolute bottom-3 left-4 z-30 text-[12px] text-[var(--faint)]">
        Two-finger scroll to pan · pinch to zoom · drag a port to connect · click a line to remove it · flows autosave in this browser
      </span>

      {/* Empty-canvas hint (new flows start with nothing on the board) */}
      {loaded.current && nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 text-center">
          <p className="font-display text-[18px] font-extrabold uppercase tracking-[0.02em] text-[var(--ink)]">
            This canvas is empty
          </p>
          <p className="max-w-[320px] text-[14px] leading-relaxed text-[var(--sub)]">
            Brief the Agent and it plans, wires and prices the whole flow — or
            add nodes and drag their ports together yourself.
          </p>
          <div className="flex items-center gap-2">
            <button data-glass-action="frost"
              type="button"
              onClick={() => setAgentOpen(true)}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-semibold transition-opacity hover:opacity-90"
              style={{ background: LIME, color: LIME_INK }}
            >
              <Bot className="size-3.5" />
              Ask the Agent
            </button>
            <button data-glass-action="frost"
              type="button"
              onClick={() => setAddOpen(true)}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-[var(--brand)] px-4 py-2 text-[13px] font-medium text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)]"
            >
              <Plus className="size-3.5" />
              Add a node
            </button>
          </div>
        </div>
      )}

      {/* Canvas */}
      <div
        ref={wrapRef}
        onPointerDown={onBgPointerDown}
        onPointerMove={onBgPointerMove}
        onPointerUp={onBgPointerUp}
        className="h-full w-full cursor-grab touch-none active:cursor-grabbing"
        style={{
          backgroundImage: "radial-gradient(circle, var(--line-strong) 1px, transparent 1px)",
          backgroundSize: `${24 * view.k}px ${24 * view.k}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
        }}
      >
        <div
          className="pointer-events-none absolute left-0 top-0 origin-top-left"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
        >
          {/* Edges */}
          <svg className="absolute left-0 top-0 overflow-visible" width={1} height={1}>
            {edges.map((e) => {
              const a = nodes.find((n) => n.id === e.from);
              const b = nodes.find((n) => n.id === e.to);
              if (!a || !b) return null;
              const d = edgePath(portPos(a, "out"), portPos(b, e.toPort));
              return (
                <g
                  key={e.id}
                  className="group pointer-events-auto cursor-pointer"
                  onClick={() => setEdges((es) => es.filter((x) => x.id !== e.id))}
                >
                  {/* fat invisible hit area */}
                  <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
                  <path
                    d={d}
                    fill="none"
                    stroke="var(--brand)"
                    strokeWidth={2}
                    strokeOpacity={0.5}
                    className="transition-all group-hover:stroke-[3.5px] group-hover:[stroke-opacity:1]"
                  />
                  <title>Click to remove connection</title>
                </g>
              );
            })}
            {connecting &&
              (() => {
                const a = nodes.find((n) => n.id === connecting.from);
                if (!a) return null;
                return (
                  <path
                    d={edgePath(portPos(a, "out"), { x: connecting.x, y: connecting.y })}
                    fill="none"
                    stroke="var(--brand)"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                  />
                );
              })()}
          </svg>

          {/* Nodes */}
          {nodes.map((n) => {
            const M = NODE_META[n.type];
            const Icon = M.icon;
            const OutIcon = outIcon(n);
            return (
              <div
                key={n.id}
                data-flownode={n.id}
                className="group/node pointer-events-auto absolute rounded-[16px] border border-[var(--line)] bg-[var(--card)] transition-[border-color,box-shadow] hover:border-[var(--brand)]/60"
                style={{
                  left: n.x,
                  top: n.y,
                  width: nodeW(n),
                  minHeight: n.h,
                  boxShadow: "var(--shadow)",
                }}
              >
                {/* Header (drag handle) */}
                <div
                  onPointerDown={(e) => onNodeHeaderDown(e, n)}
                  onPointerMove={onNodeHeaderMove}
                  onPointerUp={onNodeHeaderUp}
                  className="flex cursor-grab items-center gap-2 rounded-t-[16px] border-b border-[var(--line)] px-3 py-2.5 active:cursor-grabbing"
                  style={{ background: `${M.tint}14` }}
                >
                  <span
                    className="grid size-6 place-items-center rounded-[7px]"
                    style={{ background: `${M.tint}26`, color: M.tint }}
                  >
                    <Icon className="size-3.5" />
                  </span>
                  <span className="flex-1 truncate font-display text-[12.5px] font-bold uppercase tracking-[0.07em] text-[var(--ink)]">
                    {M.label}
                  </span>
                  {n.data.status === "done" && <span className="size-2 rounded-full bg-[var(--positive)]" />}
                  {n.data.status === "failed" && <span className="size-2 rounded-full bg-[var(--destructive)]" />}
                  <button data-glass-action="icon"
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (
                        await confirm({
                          title: "Delete this node?",
                          message: "Its connections to other nodes are removed with it.",
                        })
                      ) {
                        removeNode(n.id);
                      }
                    }}
                    aria-label="Delete node"
                    title="Delete node"
                    className="grid size-6 place-items-center rounded-full text-[var(--faint)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--destructive)]"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>

                {/* Output port chip */}
                <span
                  onPointerDown={(e) => startConnect(e, n.id)}
                  title="Output — drag to connect"
                  className="absolute -right-3 top-[14px] z-10 grid size-6 cursor-crosshair place-items-center rounded-[8px] border border-[var(--line-strong)] bg-[var(--card)] text-[var(--sub)] shadow-sm transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)]"
                >
                  <OutIcon className="size-3" />
                </span>

                {/* Input port chips */}
                {(isGen(n) || n.type === "llm") && (
                  <span
                    onPointerUp={() => completeConnect(n.id, "prompt")}
                    title="Text input"
                    className="absolute -left-3 top-[14px] z-10 grid size-6 cursor-crosshair place-items-center rounded-[8px] border border-[var(--line-strong)] bg-[var(--card)] text-[#2f9e44] shadow-sm transition-colors hover:border-[#2f9e44]"
                  >
                    <Type className="size-3" />
                  </span>
                )}
                {isGen(n) && (
                  <>
                    <span
                      onPointerUp={() => completeConnect(n.id, "media")}
                      title="Media input"
                      className="absolute -left-3 top-[46px] z-10 grid size-6 cursor-crosshair place-items-center rounded-[8px] border border-[var(--line-strong)] bg-[var(--card)] text-[#e8890c] shadow-sm transition-colors hover:border-[#e8890c]"
                    >
                      <ImageIcon className="size-3" />
                    </span>
                    {/* Node "+" quick-attach */}
                    <button data-glass-action="icon"
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setPlusMenu(plusMenu === n.id ? null : n.id);
                      }}
                      title="Add an input"
                      className="absolute -left-3 top-[78px] z-10 grid size-6 place-items-center rounded-full border border-[var(--line-strong)] bg-[var(--card)] text-[var(--sub)] shadow-sm transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)]"
                    >
                      <Plus className="size-3" />
                    </button>
                    {plusMenu === n.id && (
                      <>
                        <div className="fixed inset-0 z-20" onClick={() => setPlusMenu(null)} />
                        <div
                          className="absolute -left-3 top-[106px] z-30 w-44 rounded-[12px] border border-[var(--line)] bg-[var(--popover)] p-1"
                          style={{ boxShadow: "var(--shadow)" }}
                        >
                          <span className="block px-2.5 pb-1 pt-1.5 font-display text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--faint)]">
                            Attach input
                          </span>
                          {(
                            [
                              ["prompt", "Text input", Type, "#2f9e44"],
                              ["media", "Upload media", Upload, "#e8890c"],
                              ["asset", "From assets", FolderOpen, "#d6409f"],
                            ] as const
                          ).map(([kind, label, Ic, tint]) => (
                            <button data-glass-action="frost"
                              key={kind}
                              type="button"
                              onClick={() => quickAttach(n.id, kind)}
                              className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-[12px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--inset)]"
                            >
                              <span
                                className="grid size-6 place-items-center rounded-[6px]"
                                style={{ background: `${tint}22`, color: tint }}
                              >
                                <Ic className="size-3" />
                              </span>
                              {label}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </>
                )}

                {/* Body */}
                {n.type === "llm" && renderLlmBody(n)}
                {n.type === "prompt" && (
                  <div className="p-3">
                    <AutoTextarea
                      value={n.data.text ?? ""}
                      onChange={(e) => patchNode(n.id, { text: e.target.value })}
                      minRows={4}
                      placeholder="Type your prompt…"
                      className="w-full rounded-[10px] border border-[var(--line)] bg-[var(--inset)] px-2.5 py-2 text-[13px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--faint)] focus:border-[var(--brand)] focus:outline-none"
                    />
                  </div>
                )}

                {n.type === "media" && (
                  <div className="p-3">
                    {n.data.media ? (
                      <div className="relative">
                        {n.data.media.kind === "audio" ? (
                          <div className="flex h-24 items-center justify-center gap-2 rounded-[10px] border border-[var(--line)] bg-[var(--inset)] text-[12px] text-[var(--sub)]">
                            <Music className="size-4 text-[var(--brand)]" />
                            <span className="max-w-[160px] truncate">{n.data.media.name}</span>
                          </div>
                        ) : (
                          mediaPreview(n.data.media.url, n.data.media.kind === "video" ? "video" : "image", n.id, n.data.media.path)
                        )}
                        <button data-glass-action="icon"
                          type="button"
                          onClick={() => patchNode(n.id, { media: undefined })}
                          aria-label="Remove media"
                          className="absolute -left-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-[var(--ink)] text-[var(--card)]"
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                    ) : (
                      <button data-glass-action="frost"
                        type="button"
                        disabled={uploading}
                        onClick={() => {
                          uploadTarget.current = n.id;
                          fileRef.current?.click();
                        }}
                        className="flex h-24 w-full flex-col items-center justify-center gap-1.5 rounded-[10px] border border-dashed border-[var(--line-strong)] bg-[var(--inset)] text-[13px] font-medium text-[var(--sub)] transition-colors hover:border-[var(--brand)] disabled:opacity-50"
                      >
                        {uploading && uploadTarget.current === n.id ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Upload className="size-4" />
                        )}
                        Upload media
                      </button>
                    )}
                    {/* Upload errors only (route returns fixed customer-safe copy);
                        the job-error allow-list would mislabel them as refunded
                        generations, so they render as-is. */}
                    {n.data.error && (
                      <p className="mt-2 text-[12px] text-[var(--destructive)]">{n.data.error}</p>
                    )}
                  </div>
                )}

                {n.type === "asset" && (
                  <div className="p-3">
                    {n.data.asset ? (
                      <div className="relative">
                        {mediaPreview(n.data.asset.url, n.data.asset.kind === "video" ? "video" : "image", n.id, undefined, n.data.asset.jobId)}
                        <button data-glass-action="icon"
                          type="button"
                          onClick={() => patchNode(n.id, { asset: undefined })}
                          aria-label="Remove asset"
                          className="absolute -left-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-[var(--ink)] text-[var(--card)]"
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                    ) : (
                      <button data-glass-action="frost"
                        type="button"
                        onClick={() => openAssetPicker(n.id)}
                        className="flex h-24 w-full flex-col items-center justify-center gap-1.5 rounded-[10px] border border-dashed border-[var(--line-strong)] bg-[var(--inset)] text-[13px] font-medium text-[var(--sub)] transition-colors hover:border-[var(--brand)]"
                      >
                        <FolderOpen className="size-4" />
                        Pick from your generations
                      </button>
                    )}
                    {assetPicker === n.id && (
                      <>
                        <div className="fixed inset-0 z-20" onClick={() => setAssetPicker(null)} />
                        <div
                          className="absolute left-0 top-full z-30 mt-1.5 max-h-64 w-[280px] overflow-y-auto rounded-[14px] border border-[var(--line)] bg-[var(--popover)] p-2"
                          style={{ boxShadow: "var(--shadow)" }}
                        >
                          {assets === null ? (
                            <div className="flex items-center justify-center gap-2 py-6 text-[12px] text-[var(--sub)]">
                              <Loader2 className="size-3.5 animate-spin" /> Loading…
                            </div>
                          ) : assets.length === 0 ? (
                            <p className="px-2 py-4 text-center text-[12px] text-[var(--sub)]">
                              {assetsError ?? "No generations yet."}
                            </p>
                          ) : (
                            <div className="grid grid-cols-3 gap-1.5">
                              {assets.map((a) => (
                                <button
                                  key={a.id}
                                  type="button"
                                  onClick={() => {
                                    patchNode(n.id, {
                                      asset: { jobId: a.id, url: a.url, kind: a.type },
                                    });
                                    setAssetPicker(null);
                                  }}
                                  className="relative aspect-square overflow-hidden rounded-[8px] border border-[var(--line)] transition-transform hover:-translate-y-0.5"
                                >
                                  {a.type === "video" ? (
                                    <video src={a.url} muted className="size-full object-cover" />
                                  ) : (
                                    <RefImage src={a.url} jobId={a.id} alt="" className="size-full object-cover" />
                                  )}
                                  {a.type === "video" && (
                                    <span className="absolute left-1 top-1 grid size-4 place-items-center rounded-full bg-black/50 text-white">
                                      <Film className="size-2.5" />
                                    </span>
                                  )}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {isGen(n) && renderGenBody(n)}

                {/* Resize handles: 4 corners + 4 sides */}
                {RESIZE_HANDLES.map((hd) => (
                  <span
                    key={`${hd.dx},${hd.dy}`}
                    onPointerDown={(e) => onResizeDown(e, n, hd.dx, hd.dy)}
                    onPointerMove={onResizeMove}
                    onPointerUp={onResizeUp}
                    className={[
                      "absolute z-0",
                      hd.cls,
                      hd.corner
                        ? "rounded-[3px] border border-[var(--brand)] bg-[var(--card)] opacity-0 transition-opacity group-hover/node:opacity-100"
                        : "opacity-0", // invisible side grab bars
                    ].join(" ")}
                  />
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {/* Flow Agent panel — brief in, priced plan out, build + run on approve */}
      {agentOpen && (
        <aside
          className="absolute bottom-12 right-4 top-4 z-40 flex w-[min(348px,calc(100vw-32px))] flex-col overflow-hidden rounded-[18px] border border-[var(--line)] bg-[var(--card)]"
          style={{ boxShadow: "var(--shadow)" }}
        >
          <div className="flex items-center gap-2.5 border-b border-[var(--line)] px-4 py-3">
            <span
              className="grid size-7 shrink-0 place-items-center rounded-[8px]"
              style={{ background: `${LIME}26`, color: LIME }}
            >
              <Bot className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-[15px] font-extrabold uppercase tracking-[0.03em] text-[var(--ink)]">
                Agent
              </p>
              <p className="truncate text-[12px] text-[var(--faint)]">
                Brief in, flow out — every credit priced first
              </p>
            </div>
            <button data-glass-action="icon"
              type="button"
              onClick={() => setAgentOpen(false)}
              aria-label="Close Agent"
              className="grid size-7 place-items-center rounded-full text-[var(--faint)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto px-3 py-3">
            {transcript.length === 0 && (
              <div className="rounded-[12px] border border-dashed border-[var(--line-strong)] px-3 py-3 text-[13px] leading-relaxed text-[var(--sub)]">
                Describe the end result and I&apos;ll plan the nodes, wire them and
                price every step before anything is spent.
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {[
                    "3 poster concepts for a coffee brand, then animate the best one",
                    "Write a cinematic prompt from my idea and render 2 takes",
                    "Product shot → short vertical clip for TikTok",
                  ].map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => setAgentInput(ex)}
                      className="rounded-full border border-[var(--line)] bg-[var(--inset)] px-2.5 py-1 text-left text-[12px] leading-snug text-[var(--sub)] transition-colors hover:border-[var(--brand)] hover:text-[var(--ink)]"
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {transcript.map((m) =>
              m.role === "user" ? (
                <div
                  key={m.id}
                  className="max-w-[85%] self-end rounded-[12px] rounded-br-[4px] bg-[var(--brand)] px-3 py-2 text-[13.5px] leading-relaxed text-[var(--brand-ink)]"
                >
                  {m.text}
                </div>
              ) : (
                <div key={m.id} className="flex max-w-[95%] flex-col gap-2">
                  <div className="rounded-[12px] rounded-bl-[4px] border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-[13.5px] leading-relaxed text-[var(--ink)]">
                    {m.text}
                  </div>
                  {m.plan && (
                    <div className="overflow-hidden rounded-[12px] border border-[var(--line)] bg-[var(--card)]">
                      <div className="border-b border-[var(--line)] px-3 py-2">
                        <p className="font-display text-[13px] font-extrabold uppercase tracking-[0.03em] text-[var(--ink)]">
                          {m.plan.title}
                        </p>
                      </div>
                      {m.plan.nodes.map((pn) => {
                        const PM = NODE_META[pn.type];
                        const PIcon = PM.icon;
                        const cr = planNodeCost(pn);
                        return (
                          <div
                            key={pn.id}
                            className="flex items-center gap-2 border-b border-[var(--line)] px-3 py-1.5"
                          >
                            <span
                              className="grid size-5 shrink-0 place-items-center rounded-[5px]"
                              style={{ background: `${PM.tint}26`, color: PM.tint }}
                            >
                              <PIcon className="size-3" />
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--sub)]">
                              {pn.type === "image" || pn.type === "video"
                                ? modelDef(pn.model as ModelKey).label
                                : pn.type === "llm"
                                  ? "Prompt writer"
                                  : "Brief"}
                              {pn.batch && pn.batch > 1 ? ` ×${pn.batch}` : ""}
                              {pn.seconds ? ` · ${pn.seconds}s` : ""}
                            </span>
                            <span className="shrink-0 font-display text-[12px] font-bold text-[var(--faint)]">
                              {cr > 0 ? `${cr} cr` : "free"}
                            </span>
                          </div>
                        );
                      })}
                      <div className="flex items-center justify-between gap-2 bg-[var(--inset)] px-3 py-2">
                        <span className="font-display text-[13.5px] font-bold text-[var(--ink)]">
                          Σ {planTotal(m.plan)} cr
                        </span>
                        {m.built ? (
                          <span className="text-[12.5px] font-semibold" style={{ color: LIME }}>
                            On canvas ✓
                          </span>
                        ) : (
                          <div className="flex gap-1.5">
                            <button data-glass-action="solid"
                              type="button"
                              onClick={() => buildPlan(m.plan!, m.id, false)}
                              className="rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--inset)]"
                            >
                              Build
                            </button>
                            <button data-glass-action="solid"
                              type="button"
                              disabled={runningFlow}
                              onClick={() => buildPlan(m.plan!, m.id, true)}
                              className="rounded-full bg-[var(--brand)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)] disabled:opacity-50"
                            >
                              Build &amp; run
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ),
            )}

            {agentBusy && (
              <div className="flex items-center gap-2 text-[13px] text-[var(--sub)]">
                <Loader2 className="size-3.5 animate-spin" style={{ color: LIME }} />
                Drafting your flow…
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="border-t border-[var(--line)] p-3">
            <div className="flex items-end gap-2">
              <AutoTextarea
                value={agentInput}
                onChange={(e) => setAgentInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void askAgent();
                  }
                }}
                minRows={2}
                maxHeight={220}
                placeholder="What should we make?"
                className="min-h-[46px] flex-1 rounded-[12px] border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5 text-[13.5px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--faint)] focus:border-[var(--brand)] focus:outline-none"
              />
              <button data-glass-action="frost"
                type="button"
                disabled={agentBusy || !agentInput.trim()}
                onClick={() => void askAgent()}
                title="Draft a plan — 1 credit"
                className="flex h-[46px] shrink-0 items-center gap-1.5 rounded-[12px] px-3.5 font-semibold transition-opacity hover:opacity-90 disabled:opacity-40"
                style={{ background: LIME, color: LIME_INK }}
              >
                <Send className="size-4" />
                <span className="font-display text-[12px] font-bold">1 cr</span>
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Lightbox — PORTALED to <body>: inside the console wrapper an ancestor
          can clip/paint over a fixed overlay, which rendered as a blank/black
          screen. Video is muted so autoplay is never blocked (black frame). */}
      {lightbox &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            data-theme="dark"
            className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-6 backdrop-blur-sm"
            onClick={() => setLightbox(null)}
          >
            <div
              className="relative max-h-[90dvh] max-w-[min(90vw,1100px)]"
              onClick={(e) => e.stopPropagation()}
            >
              {lightbox.kind === "video" ? (
                <video
                  src={lightbox.url}
                  controls
                  autoPlay
                  muted
                  playsInline
                  className="max-h-[85dvh] max-w-full rounded-[14px] bg-black"
                />
              ) : (
                <RefImage
                  src={lightbox.url}
                  path={lightbox.path}
                  jobId={lightbox.jobId}
                  alt=""
                  full
                  className="max-h-[85dvh] max-w-full rounded-[14px]"
                />
              )}
              <div className="absolute -top-3 right-0 flex -translate-y-full gap-2">
                <button data-glass-action="frost"
                  type="button"
                  onClick={() =>
                    downloadUrl(lightbox.url, `flow-output.${lightbox.kind === "video" ? "mp4" : "png"}`)
                  }
                  className="grid size-9 place-items-center rounded-full bg-white/15 text-white backdrop-blur hover:bg-white/25"
                  title="Download"
                >
                  <Download className="size-4" />
                </button>
                <button data-glass-action="icon"
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="grid size-9 place-items-center rounded-full bg-white/15 text-white backdrop-blur hover:bg-white/25"
                  aria-label="Close"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      <input ref={fileRef} type="file" hidden onChange={onPickFile} />
      {dialog}
    </div>
  );
}
