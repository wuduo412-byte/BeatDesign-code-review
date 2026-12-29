"use client";
import { clientErrorMessage, readJson, REQUEST_FAILED, UPLOAD_FAILED } from "@/lib/client-api";
import { uploadFile } from "@/lib/upload";

import { friendlyJobError } from "@/lib/errors";
import { useEffect, useRef, useState } from "react";
import { GlassSelect } from "@/src/components/liquid-glass/glass-select";
import { useRouter } from "next/navigation";
import {
  AtSign,
  Lock,
  Check,
  Download,
  Expand,
  ImagePlus,
  Image as ImageIcon,
  Info,
  Loader2,
  Music,
  Sparkles,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { AppBar } from "@/components/app/app-bar";
import { Dropdown } from "@/components/app/dropdown";
import { ElementsModal } from "@/components/app/elements-modal";
import { ModelPicker } from "@/components/app/model-picker";
import { RefImage } from "@/components/app/ref-image";
import { RefVideo } from "@/components/app/ref-video";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { elementMode, loadElements, resolveElements, tagsInPrompt, type ElementItem } from "@/lib/elements";
import { APP_NAME } from "@/lib/config";
import { compareAtCredits, computeCost, formatUsd } from "@/lib/cost";
import { cheapestTier, concurrencyLimit, freeModelAllowed, GATE_LABEL, isFreeTier, isUltraResolution, modelGate, planAllows } from "@/lib/plans";
import { UpgradeModal, upsellFrom, type Upsell } from "@/components/app/upgrade-modal";
import {
  IMAGE_MODELS,
  MODELS,
  VIDEO_MODELS,
  acceptedRefKinds,
  maxRefImages,
  modelDef,
  type ModelKey,
  type ModelDef,
  type RefKind,
  type RefRole,
  type VideoParamSpec,
} from "@/lib/models";

type Mode = "image" | "video";

export type RecentItem = {
  id: string; // unique per output (batch outputs share a jobId, differ by id)
  jobId?: string; // underlying job — delete + "use as reference" target this
  path?: string; // exact storage object — re-sign hits THIS output, not #0
  type: Mode;
  url: string | null;
  model?: string;
  prompt?: string | null;
  params?: Record<string, unknown> | null;
  credits?: number;
  createdAt?: string;
};

type CreateAppProps = {
  mode: Mode;
  configured?: boolean;
  email: string | null;
  balance: number;
  recent: RecentItem[];
  isAdmin?: boolean;
  initialModel?: ModelKey;
  operatedModels?: Record<string, ModelDef>;
  passthrough?: boolean;
  plan?: string | null;
  activeJobs?: {
    id: string;
    type: Mode;
    units?: number;
    model?: string;
    prompt?: string;
    params?: Record<string, unknown>;
    credits?: number;
  }[];
};

// One in-flight generation. The studio runs several at once, up to the plan's
// concurrency limit — image batches cost `units` lanes (server matches this).
type PendingGen = {
  key: string; // stable client key (a job may not have an id yet)
  id?: string; // server job id once submitted
  type: Mode;
  status: "queued" | "processing" | "failed";
  startedAt: number;
  units: number; // lanes this generation occupies
  error?: string | null;
};

type RefMedia = {
  url: string;
  name: string;
  source: "upload" | "recent";
  path?: string;
  jobId?: string;
  role: RefRole;
  kind: RefKind;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Render the prompt for the highlight overlay: known @element tags get the
// accent colour, everything else is invisible (the textarea shows the caret).
// A trailing space keeps the mirror's last line height in sync with the textarea.
function renderPromptHighlight(prompt: string, tags: string[]): React.ReactNode {
  if (tags.length === 0) return prompt + "​";
  const re = new RegExp(`@(${tags.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi");
  const out: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(prompt)) !== null) {
    if (m.index > last) out.push(prompt.slice(last, m.index));
    out.push(
      <span key={i++} className="rounded bg-[var(--brand)]/15 font-semibold text-[var(--brand)]">
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
  }
  out.push(prompt.slice(last) + "​");
  return out;
}


// Poll one job status, retrying a few times so a transient blip doesn't abandon
// a job that is still running (and already paid for).
async function fetchJobStatus(jobId: string, tries = 3): Promise<{
  status: "queued" | "processing" | "succeeded" | "failed";
  outputUrl?: string | null;
  outputs?: string[];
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

function Label({ children }: { children: React.ReactNode }) {
  return (
    <span className="hs-overline text-[var(--faint)]">
      {children}
    </span>
  );
}

function Select({
  label,
  value,
  options,
  onChange,
  disabled,
  format,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (v: string) => void;
  disabled?: boolean;
  format?: (v: string) => string;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <Label>{label}</Label>
      <Dropdown label={label}
        value={value}
        options={options}
        onChange={onChange}
        disabled={disabled}
        format={format}
      />
    </div>
  );
}

function Toggle({
  label,
  on,
  onChange,
  disabled,
}: {
  label: string;
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <Label>{label}</Label>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={disabled}
        onClick={() => onChange(!on)}
        className={[
          "relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-50",
          on ? "bg-[var(--brand)]" : "bg-[var(--secondary)]",
        ].join(" ")}
      >
        <span
          className={[
            "absolute left-0 top-0.5 size-5 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.25)] transition-transform",
            on ? "translate-x-[18px]" : "translate-x-0.5",
          ].join(" ")}
        />
      </button>
    </div>
  );
}

// First free IMAGE role slot per the model's spec (start/end unique, image
// references capped). Video/audio media always take the "reference" role.
function nextFreeImageRole(refs: RefMedia[], spec?: VideoParamSpec): RefRole | null {
  if (!spec) return "reference"; // image models: everything is a reference
  const images = refs.filter((r) => r.kind === "image");
  for (const role of spec.refRoles) {
    if (role === "reference") {
      if (
        images.filter((r) => r.role === "reference").length <
        (spec.maxReferenceImages ?? 0)
      )
        return "reference";
    } else if (!images.some((r) => r.role === role)) {
      return role;
    }
  }
  return null;
}

// Human-readable metadata rows for the detail view.
function metadataRows(it: RecentItem): Array<[string, string]> {
  const rows: Array<[string, string]> = [];
  const key = it.model as ModelKey | undefined;
  rows.push(["Model", key && MODELS[key] ? MODELS[key].label : (it.model ?? "—")]);
  const p = (it.params ?? {}) as Record<string, unknown>;
  if (p.seconds != null) rows.push(["Duration", `${p.seconds}s`]);
  if (p.aspect_ratio) rows.push(["Aspect ratio", String(p.aspect_ratio)]);
  if (p.resolution) rows.push(["Resolution", String(p.resolution)]);
  if (p.quality) rows.push(["Quality", String(p.quality)]);
  if (p.image_size) rows.push(["Size", String(p.image_size).replace(/_/g, " ")]);
  if (p.generate_audio != null) rows.push(["Audio", p.generate_audio ? "On" : "Off"]);
  if (p.count != null && Number(p.count) > 1) rows.push(["Batch", String(p.count)]);
  if (it.credits != null) rows.push(["Cost", `${it.credits} credits`]);
  if (it.createdAt)
    rows.push([
      "Created",
      new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(it.createdAt)),
    ]);
  return rows;
}

const DND_TYPE = "application/x-appname-media";

export function CreateApp({
  mode,
  configured = false,
  email,
  balance,
  recent,
  isAdmin = false,
  initialModel,
  operatedModels,
  passthrough = false,
  plan = null,
  activeJobs = [],
}: CreateAppProps) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  // Motion Control: separate video / image pickers so each box takes one kind.
  const motionVideoInput = useRef<HTMLInputElement>(null);
  const motionImageInput = useRef<HTMLInputElement>(null);

  const modelList = operatedModels
    ? Object.keys(operatedModels) as ModelKey[]
    : mode === "image" ? IMAGE_MODELS : VIDEO_MODELS;
  const lookupModel = (id: ModelKey) => operatedModels?.[id] ?? modelDef(id);
  // Free users open on a model they can actually use (not a locked default).
  const defaultModel = (() => {
    if (initialModel && modelList.includes(initialModel)) return initialModel;
    if (isFreeTier(plan) && !isAdmin) {
      const allowed = modelList.find((k) => freeModelAllowed(k, lookupModel(k)));
      if (allowed) return allowed;
    }
    return modelList[0];
  })();
  const [model, setModel] = useState<ModelKey>(defaultModel);
  const def = lookupModel(model);
  const imgSpec = def.imageParams;
  const vidSpec = def.videoParams;
  const maxRefs = Object.hasOwn(MODELS, model) ? maxRefImages(model) : 0;
  const refKinds = (Object.hasOwn(MODELS, model) ? acceptedRefKinds(model) : []);
  // Models with fixed start/end slots (Kling) get two explicit boxes;
  // reference-pool models (Seedance) keep the big upload box + role menus.
  const slotOnly =
    mode === "video" && !!vidSpec && !vidSpec.refRoles.includes("reference");
  // Some video models (Kling, Grok i2v) derive the output ratio from the start
  // frame and reject an aspect_ratio param — hide the control once a start
  // frame is attached (Higgsfield behaviour).
  const startFrameDrivesAspect =
    mode === "video" && !!def.falOmitAspectOnImageInput;
  // Kling Motion Control: bespoke two-box UI (motion clip + character image).
  const motionControl = mode === "video" && !!def.falMotionControl;
  const elMode = elementMode(model);

  const [prompt, setPrompt] = useState("");
  const [aspect, setAspect] = useState("");
  const [imageSize, setImageSize] = useState("");
  const [resolution, setResolution] = useState("");
  const [quality, setQuality] = useState("");
  const [batch, setBatch] = useState(1);
  const [seconds, setSeconds] = useState(5);
  const [audio, setAudio] = useState(true);
  // Kling motion-control: whose pose the character follows.
  const [orientation, setOrientation] = useState("video");
  const [elementsOpen, setElementsOpen] = useState(false);
  const [elements, setElements] = useState<ElementItem[]>([]);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);

  // Auto-grow the prompt box to fit its content (up to a cap, then scroll) —
  // replaces the manual resize handle so pasted/long prompts never clip and the
  // caret can't drift. Called on edit + whenever `prompt` changes programmatically.
  function syncPromptSize() {
    const el = promptRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 360)}px`;
  }

  // Load the saved element library on mount (client-only localStorage).
  useEffect(() => setElements(loadElements()), []);
  // Keep the prompt box sized to its content on any change (paste, draft load,
  // element insertion, "use as reference" reuse), not just direct typing.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => syncPromptSize(), [prompt]);

  const [refs, setRefs] = useState<RefMedia[]>([]);
  const [uploading, setUploading] = useState(false);
  // Slot the next upload is destined for (Kling's explicit start/end boxes).
  const [pendingRole, setPendingRole] = useState<RefRole | null>(null);
  // Drag-and-drop hover target ("pool", "start", "end").
  const [dragOver, setDragOver] = useState<string | null>(null);

  const [pending, setPending] = useState<PendingGen[]>([]);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const generating = pending.some((p) => p.status !== "failed");
  const [error, setError] = useState<string | null>(null);
  const [upsell, setUpsell] = useState<Upsell | null>(null);
  const [localRecent, setLocalRecent] = useState<RecentItem[]>([]);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<RecentItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { confirm, dialog } = useConfirm();

  // Batch selection in History.
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchDeleting, setBatchDeleting] = useState(false);

  useEffect(() => {
    const d = def;
    // Free tier opens on the cheapest tier of each option set (higher tiers
    // show locked; the server clamps regardless) so the cost preview is honest.
    const clampFree = isFreeTier(plan) && !(isAdmin && plan == null);
    const mult = d.costMultipliers as Record<string, number> | undefined;
    const pick = (dflt: string | undefined, opts?: readonly string[]) =>
      clampFree ? (cheapestTier(opts, mult) ?? dflt ?? "") : (dflt ?? "");
    if (d.type === "image") {
      const s = d.imageParams;
      setAspect(s?.aspectRatio?.default ?? "");
      setImageSize(pick(s?.imageSize?.default, s?.imageSize?.options));
      setResolution(pick(s?.resolution?.default, s?.resolution?.options));
      setQuality(pick(s?.quality?.default, s?.quality?.options));
      setBatch(1);
    } else {
      const s = d.videoParams;
      setSeconds(s?.defaultDuration ?? 5);
      setAspect(s?.aspectRatio?.default ?? "");
      setResolution(pick(s?.resolution?.default, s?.resolution?.options));
      setAudio(true);
      setOrientation(s?.orientation?.default ?? "video");
    }
    // Re-fit existing refs to the new model: drop unsupported kinds, remap
    // roles it doesn't accept (e.g. Seedance "reference" doesn't exist on Kling).
    setRefs((r) => {
      const kinds = (Object.hasOwn(MODELS, model) ? acceptedRefKinds(model) : []);
      const supported = r.filter((x) => kinds.includes(x.kind));
      if (d.type !== "video" || !d.videoParams) {
        return supported
          .slice(0, maxRefImages(model))
          .map((x) => ({ ...x, role: "reference" as RefRole }));
      }
      const spec = d.videoParams;
      const out: RefMedia[] = [];
      for (const ref of supported) {
        if (ref.kind !== "image") {
          const cap =
            ref.kind === "video"
              ? (spec.maxReferenceVideos ?? 0)
              : (spec.maxReferenceAudios ?? 0);
          if (out.filter((x) => x.kind === ref.kind).length < cap) {
            out.push({ ...ref, role: "reference" });
          }
          continue;
        }
        const keepable =
          spec.refRoles.includes(ref.role) &&
          (ref.role === "reference"
            ? out.filter((x) => x.kind === "image" && x.role === "reference").length <
              (spec.maxReferenceImages ?? 0)
            : !out.some((x) => x.kind === "image" && x.role === ref.role));
        const role = keepable ? ref.role : nextFreeImageRole(out, spec);
        if (!role) continue;
        out.push({ ...ref, role });
      }
      return out;
    });
  }, [model]);

  // Elapsed-time ticker: one interval drives the elapsed counter on every
  // in-flight progress tile (each computes now − startedAt).
  useEffect(() => {
    if (pending.length === 0) return;
    const t = setInterval(() => setNowTs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [pending.length]);

  // Rotating status quips while generating.
  const [genMsgIdx, setGenMsgIdx] = useState(0);
  useEffect(() => {
    if (!generating) return;
    setGenMsgIdx(0);
    const t = setInterval(() => setGenMsgIdx((m) => m + 1), 2400);
    return () => clearInterval(t);
  }, [generating]);

  // Escape closes the detail view (unless the delete-confirm dialog is up —
  // it listens for Escape itself, and cancelling shouldn't also close this).
  useEffect(() => {
    if (!detail) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector('[role="alertdialog"]'))
        setDetail(null);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [detail]);

  const providerName = {
    openai: "OpenAI", gemini: "Gemini", bytedance: "ByteDance", kling: "Kling",
    bfl: "Black Forest Labs", ideogram: "Ideogram", xai: "xAI", tongyi: "Tongyi", topaz: "Topaz",
  }[def.logo];
  const genMessages =
    mode === "video"
      ? [
          "Storyboarding your scene…",
          `Calling ${providerName} to roll cameras…`,
          "Rendering frames…",
          "Syncing motion and audio…",
          "Color grading the shots…",
          "Polishing the final cut…",
        ]
      : [
          "Sketching your idea…",
          `Calling ${providerName} for your image…`,
          "Mixing pixels…",
          "Balancing light and color…",
          "Adding the final grain…",
        ];
  const genMessage = genMessages[genMsgIdx % genMessages.length];

  // Motion-control bills by the reference clip's length (server-verified),
  // unknown until submit — quote the per-second rate at a nominal 5s so the
  // button shows a representative figure instead of 0.
  const billsByClip = mode === "video" && !!def.billByReferenceVideo;
  const cost = computeCost(
    model,
    {
      count: batch,
      seconds: billsByClip ? 5 : seconds,
      resolution: resolution || undefined,
      quality: quality || undefined,
      audio: vidSpec?.audioToggle ? audio : undefined,
    },
    { passthrough, definition: def },
  );

  const insufficient = configured && balance < cost;

  const hasStartFrame = refs.some((r) => r.role === "start");
  const showAspect =
    mode === "video" &&
    !!vidSpec?.aspectRatio &&
    !(startFrameDrivesAspect && hasStartFrame);

  // Tier lock: model gate (video / GPT Image), batch, 4K options. Admins with
  // no view-override see everything unlocked.
  const gate = modelGate(def);
  const adminUnlocked = isAdmin && plan == null;
  const free = !adminUnlocked && isFreeTier(plan);
  const modelLocked = !adminUnlocked && (
    free ? !freeModelAllowed(model, def) : gate != null && !planAllows(plan, gate)
  );
  // Free is capped at the lowest tier + single image (server clamps too).
  const batchLocked = !adminUnlocked && (free || !planAllows(plan, "batch"));
  const ultraLocked = !adminUnlocked && (free || !planAllows(plan, "4k"));
  // Free tier: every option ABOVE the cheapest tier of a set shows locked in
  // the dropdown (clicking it opens the upgrade modal; the server clamps too).
  const tierMult = def.costMultipliers as Record<string, number> | undefined;
  const freeCheapest = {
    size: free ? cheapestTier(imgSpec?.imageSize?.options, tierMult) : undefined,
    resolution: free ? cheapestTier(imgSpec?.resolution?.options, tierMult) : undefined,
    quality: free ? cheapestTier(imgSpec?.quality?.options, tierMult) : undefined,
  };
  const freeTierLocked = (kind: keyof typeof freeCheapest, v: string) =>
    free && freeCheapest[kind] != null && v !== freeCheapest[kind];
  const freeTierUpsell = () =>
    setUpsell({
      target: "plus",
      message:
        "The free plan runs at base quality. Upgrade to unlock every quality tier, batches and 4K renders.",
    });
  const compareAt = compareAtCredits(cost);

  // Motion-control is driven by its reference image + motion clip; the prompt
  // is optional. Every other model needs a prompt.
  const motionReady =
    billsByClip &&
    refs.some((r) => r.role === "start" && r.kind === "image") &&
    refs.some((r) => r.kind === "video");
  // Per-plan concurrency: several generations may run at once (Starter 1, Plus
  // 4, Pro 10). Admins are uncapped, matching the server. An image batch of N
  // occupies N lanes (same accounting as /api/generate).
  const laneLimit = isAdmin ? Infinity : concurrencyLimit(plan);
  const inFlightUnits = pending
    .filter((p) => p.status !== "failed")
    .reduce((a, p) => a + p.units, 0);
  const newUnits = mode === "image" && !def.upscaler ? batch : 1;
  const atCapacity = inFlightUnits + newUnits > laneLimit;
  const lanesLeft = laneLimit === Infinity ? Infinity : laneLimit - inFlightUnits;

  const canGenerate =
    configured && !uploading && !atCapacity &&
    (prompt.trim().length > 0 || motionReady) &&
    !insufficient && !modelLocked;

  // History shows this studio's own output type, plus images in the video
  // studio (valid frame/reference inputs). Video items are selectable as
  // references only for models that accept video (Seedance).
  const seenIds = new Set<string>();
  const recentAll = [...localRecent, ...recent]
    // deletedIds holds jobIds — a delete removes every output tile of that job.
    .filter((it) => !deletedIds.has(it.jobId ?? it.id))
    .filter((it) => (mode === "image" ? it.type === "image" : true))
    .filter((it) => (seenIds.has(it.id) ? false : (seenIds.add(it.id), true)))
    .slice(0, 15);

  // Image-only recents for the Elements picker (saved elements must be images).
  const recentElementImages = recentAll
    .filter((it) => it.type === "image" && it.url)
    .map((it) => ({ jobId: (it.jobId ?? it.id) as string, url: it.url as string }));

  // Elements referenced by @tag in the current prompt (drives chips + highlight).
  const activeElements = elMode ? tagsInPrompt(prompt, elements) : [];

  function removeElementTag(tag: string) {
    // Strip every @tag occurrence (and a trailing space) from the prompt.
    setPrompt((p) => p.replace(new RegExp(`@${tag}\\b\\s?`, "gi"), "").replace(/\s{2,}/g, " ").trimStart());
  }

  function insertTag(tag: string) {
    const ta = promptRef.current;
    const insert = `@${tag} `;
    if (!ta) {
      setPrompt((p) => (p ? `${p} ${insert}` : insert));
      return;
    }
    const start = ta.selectionStart ?? prompt.length;
    const end = ta.selectionEnd ?? prompt.length;
    const next = prompt.slice(0, start) + insert + prompt.slice(end);
    setPrompt(next);
    requestAnimationFrame(() => {
      ta.focus();
      const caret = start + insert.length;
      ta.setSelectionRange(caret, caret);
    });
  }

  function kindCapacityLeft(kind: RefKind): boolean {
    if (!refKinds.includes(kind)) return false;
    if (kind === "image") {
      if (mode !== "video" || !vidSpec) {
        return refs.length < maxRefs;
      }
      return nextFreeImageRole(refs, vidSpec) !== null;
    }
    const cap =
      kind === "video"
        ? (vidSpec?.maxReferenceVideos ?? 0)
        : (vidSpec?.maxReferenceAudios ?? 0);
    return refs.filter((r) => r.kind === kind).length < cap;
  }

  function addMedia(media: Omit<RefMedia, "role">, forcedRole?: RefRole) {
    setError(null);
    setRefs((prev) => {
      if (media.jobId && prev.some((x) => x.jobId === media.jobId)) {
        return prev.filter((x) => x.jobId !== media.jobId); // toggle off
      }
      if (media.kind !== "image") {
        const cap =
          media.kind === "video"
            ? (vidSpec?.maxReferenceVideos ?? 0)
            : (vidSpec?.maxReferenceAudios ?? 0);
        if (prev.filter((x) => x.kind === media.kind).length >= cap) return prev;
        return [...prev, { ...media, role: "reference" }];
      }
      let role: RefRole | null;
      if (forcedRole && forcedRole !== "reference") {
        if (prev.some((x) => x.kind === "image" && x.role === forcedRole)) return prev;
        role = forcedRole;
      } else {
        role = nextFreeImageRole(prev, mode === "video" ? vidSpec : undefined);
      }
      if (!role) return prev;
      if (mode !== "video" && prev.length >= maxRefs) return prev;
      return [...prev, { ...media, role }];
    });
  }

  function toggleRecentRef(it: RecentItem, forcedRole?: RefRole) {
    if (!it.url) return;
    const kind: RefKind = it.type === "video" ? "video" : "image";
    if (!refKinds.includes(kind)) return;
    addMedia(
      { url: it.url, name: "History", source: "recent", jobId: it.jobId ?? it.id, kind },
      forcedRole,
    );
  }

  // Can `index` take `role`? (start/end unique among images, references capped)
  function roleAvailable(index: number, role: RefRole): boolean {
    if (!vidSpec || !vidSpec.refRoles.includes(role)) return false;
    if (refs[index].kind !== "image") return role === "reference";
    if (role === "reference")
      return (
        refs.filter(
          (r, i) => i !== index && r.kind === "image" && r.role === "reference",
        ).length < (vidSpec.maxReferenceImages ?? 0)
      );
    return !refs.some(
      (r, i) => i !== index && r.kind === "image" && r.role === role,
    );
  }

  function setRole(index: number, role: RefRole) {
    setRefs((prev) => prev.map((r, i) => (i === index ? { ...r, role } : r)));
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function onBatchDelete() {
    if (selectedIds.size === 0) return;
    setBatchDeleting(true);
    try {
      // Selected tiles are per-OUTPUT; deletion is per JOB. Map each selected
      // tile id to its jobId and dedupe (a batch's tiles share one job).
      const idToJob = new Map(recentAll.map((it) => [it.id, it.jobId ?? it.id]));
      const jobIds = [...new Set([...selectedIds].map((id) => idToJob.get(id) ?? id))];
      // fetch only rejects on network error — a 403/404/500 still resolves. Only
      // hide jobs whose DELETE actually succeeded, else "deleted" rows resurrect
      // on the next refresh.
      const results = await Promise.all(
        jobIds.map((id) =>
          fetch(`/api/jobs/${id}`, { method: "DELETE" })
            .then((r) => r.ok)
            .catch(() => false),
        ),
      );
      const okIds = jobIds.filter((_, i) => results[i]);
      const failed = jobIds.length - okIds.length;
      setDeletedIds((prev) => {
        const n = new Set(prev);
        okIds.forEach((id) => n.add(id));
        return n;
      });
      const okSet = new Set(okIds);
      setRefs((prev) => prev.filter((r) => !r.jobId || !okSet.has(r.jobId)));
      setSelectedIds(new Set());
      setSelectMode(false);
      if (failed > 0) {
        setError(`${failed} of ${jobIds.length} item${jobIds.length === 1 ? "" : "s"} could not be deleted.`);
      }
      router.refresh();
    } catch (e) {
      console.error("batch delete error:", e);
      setError("Some items could not be deleted — refresh and try again.");
    } finally {
      setBatchDeleting(false);
    }
  }

  // Shared upload core: used by the file input, drag-drop of OS files, and
  // clipboard paste. Validates the sniffed kind against the model + slot.
  async function uploadOneFile(file: File, role?: RefRole) {
    setError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await uploadFile(fd);
      const d = await readJson(r);
      if (!r.ok) throw new Error(d.error ?? UPLOAD_FAILED);
      const kind = d.kind as RefKind;
      if (!refKinds.includes(kind)) {
        throw new Error(`${def.label} doesn't accept ${kind} references`);
      }
      if (role && kind !== "image") {
        throw new Error("Only images can be start or end frames");
      }
      if (!kindCapacityLeft(kind)) {
        throw new Error(`No more ${kind} slots for this model`);
      }
      addMedia(
        { url: d.url, name: file.name || "Pasted", source: "upload", path: d.path, kind },
        role,
      );
    } catch (err) {
      setError(clientErrorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    const role = pendingRole ?? undefined;
    setPendingRole(null);
    if (!file) return;
    await uploadOneFile(file, role);
  }

  // Paste an image/video from the clipboard to add it as a reference. A
  // window-level listener so the user can just Cmd/Ctrl+V anywhere in the
  // studio. Text pastes (no files) are ignored, so pasting into the prompt box
  // still works normally.
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const items = e.clipboardData?.files;
      if (!items || items.length === 0) return; // text paste -> let it through
      const media = Array.from(items).filter(
        (f) => f.type.startsWith("image/") || f.type.startsWith("video/"),
      );
      if (media.length === 0) return;
      e.preventDefault();
      void uploadOneFile(media[0]);
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, refs]);

  async function onDelete(it: RecentItem) {
    setDeleting(true);
    try {
      const jobId = it.jobId ?? it.id;
      const r = await fetch(`/api/jobs/${jobId}`, { method: "DELETE" });
      if (!r.ok) {
        const d = await r.json().catch(() => null);
        throw new Error(d?.error ?? REQUEST_FAILED);
      }
      setDeletedIds((prev) => new Set(prev).add(jobId));
      setRefs((prev) => prev.filter((x) => x.jobId !== jobId));
      setDetail(null);
      router.refresh();
    } catch (e) {
      setError(clientErrorMessage(e));
      setDetail(null);
    } finally {
      setDeleting(false);
    }
  }

  // Poll a submitted job to a terminal state, updating its progress tile by
  // `key`. On success it prepends the result to History and clears the tile;
  // on failure the tile flips to an error state (dismissable). Independent per
  // generation so several run concurrently up to the plan's lane limit.
  async function pollGeneration(
    key: string,
    jobId: string,
    jobMode: Mode,
    firstStatus: PendingGen["status"],
    meta: { model: ModelKey; prompt: string; params: Record<string, unknown>; cost: number },
  ) {
    let status: "queued" | "processing" | "succeeded" | "failed" = firstStatus;
    let lastError: string | null = null;
    try {
      const pollMs = jobMode === "video" ? 3000 : 1500;
      // Hard cap so a zombie job never makes the browser poll forever (the
      // server-side reaper cron finalizes/refunds stranded jobs; here we just
      // stop hammering and let History reconcile). ~8 min of polling.
      const maxPolls = Math.ceil((8 * 60_000) / pollMs);
      let polls = 0;
      while (status === "processing" || status === "queued") {
        if (polls++ >= maxPolls) {
          setPending((p) => p.filter((x) => x.key !== key));
          setError(
            "Still working on that one — it will appear in History once it finishes.",
          );
          return;
        }
        await sleep(pollMs);
        const j = await fetchJobStatus(jobId);
        status = j.status;
        lastError = j.error ?? lastError;
      }
      if (status === "succeeded") {
        const j = await fetchJobStatus(jobId);
        // A batch returns N outputs — show one tile per output (unique id,
        // shared jobId) so the whole batch appears, not just the first.
        const urls = j.outputs?.length ? j.outputs : j.outputUrl ? [j.outputUrl] : [null];
        const createdAt = new Date().toISOString();
        const items: RecentItem[] = urls.map((url, i) => ({
          id: urls.length > 1 ? `${jobId}#${i}` : jobId,
          jobId,
          type: jobMode,
          url,
          model: meta.model,
          prompt: meta.prompt,
          params: meta.params,
          credits: meta.cost,
          createdAt,
        }));
        setLocalRecent((prev) => [...items, ...prev]);
        setPending((p) => p.filter((x) => x.key !== key));
      } else {
        setPending((p) =>
          p.map((x) => (x.key === key ? { ...x, status: "failed", error: friendlyJobError(lastError) } : x)),
        );
      }
    } catch (e) {
      console.error("generation poll error:", e);
      setPending((p) =>
        p.map((x) =>
          x.key === key
            ? { ...x, status: "failed", error: "Lost connection while checking the result — check History in a moment." }
            : x,
        ),
      );
    } finally {
      router.refresh(); // reconcile the balance
    }
  }

  // Resume any in-flight jobs for this studio on mount (survives refresh).
  // Use each job's REAL units + metadata (from the server) so lane accounting
  // is correct and the finished tile shows the right model/prompt/cost — never
  // the currently-selected model or a fabricated 0-credit row.
  useEffect(() => {
    const resumable = activeJobs.filter((a) => a.type === mode);
    if (resumable.length === 0) return;
    const seeded = resumable.map((a) => ({
      key: a.id,
      id: a.id,
      type: mode,
      status: "processing" as const,
      startedAt: Date.now(),
      units: a.units && a.units > 0 ? a.units : 1,
    }));
    setPending((p) => [...seeded, ...p]);
    for (const a of resumable) {
      void pollGeneration(a.id, a.id, mode, "processing", {
        model: (a.model as ModelKey) ?? model,
        prompt: a.prompt ?? "",
        params: a.params ?? {},
        cost: a.credits ?? 0,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fire a new generation. Non-blocking: it submits, then spawns an independent
  // poller so the user can immediately queue another (up to the lane limit).
  async function onGenerate() {
    if (!canGenerate) return;
    setError(null);

    // Start-frame-driven aspect: when a start frame is attached and the model
    // derives ratio from it, don't send a ratio (matches the hidden UI).
    const sendAspect =
      aspect && !(startFrameDrivesAspect && refs.some((r) => r.role === "start"))
        ? aspect
        : undefined;

    const genMode = mode;
    const genModel = model;
    const genPrompt = prompt;
    const genCost = cost;
    const params =
      genMode === "video"
        ? {
            seconds,
            aspect_ratio: sendAspect,
            resolution: resolution || undefined,
            generate_audio: vidSpec?.audioToggle ? audio : undefined,
            character_orientation: vidSpec?.orientation ? orientation : undefined,
          }
        : {
            count: batch,
            aspect_ratio: aspect || undefined,
            image_size: imageSize || undefined,
            resolution: resolution || undefined,
            quality: quality || undefined,
          };

    const baseRefs = refs.map((r) =>
      r.source === "upload"
        ? { path: r.path, role: r.role }
        : { jobId: r.jobId, role: r.role },
    );
    // @Elements: rewrite prompt tags to the model's native addressing and
    // append the tagged media as refs (no-op for models without elements).
    const resolved = resolveElements(
      genModel,
      genPrompt,
      refs.map((r) => ({ role: r.role, kind: r.kind })),
      loadElements(),
    );

    const key = crypto.randomUUID();
    setPending((p) => [
      ...p,
      { key, type: genMode, status: "queued", startedAt: Date.now(), units: newUnits },
    ]);

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: genModel,
          prompt: resolved.prompt,
          inputRefs: [...baseRefs, ...resolved.extraRefs],
          params,
        }),
      });
      const data = await readJson(res);
      if (!res.ok) {
        setPending((p) => p.filter((x) => x.key !== key));
        const u = upsellFrom(res.status, data, plan);
        if (u) setUpsell(u);
        else setError(data.error ?? REQUEST_FAILED);
        return;
      }
      const jobId: string = data.jobId;
      const status = data.status as PendingGen["status"];
      setPending((p) => p.map((x) => (x.key === key ? { ...x, id: jobId, status } : x)));
      void pollGeneration(key, jobId, genMode, status, {
        model: genModel,
        prompt: genPrompt,
        params,
        cost: genCost,
      });
    } catch (e) {
      console.error("generation submit error:", e);
      setPending((p) => p.filter((x) => x.key !== key));
      setError("Couldn't start the generation — check your connection and try again.");
    }
  }

  // ---- Drag & drop from History into the media boxes ----
  function onTileDragStart(e: React.DragEvent, it: RecentItem) {
    if (!it.url) return;
    e.dataTransfer.setData(
      DND_TYPE,
      JSON.stringify({ jobId: it.jobId ?? it.id, url: it.url, kind: it.type }),
    );
    e.dataTransfer.effectAllowed = "copy";
  }

  function handleDrop(e: React.DragEvent, forcedRole?: RefRole) {
    e.preventDefault();
    setDragOver(null);
    // OS file drop (drag an image/video off the desktop) — upload it.
    const files = Array.from(e.dataTransfer.files ?? []).filter(
      (f) => f.type.startsWith("image/") || f.type.startsWith("video/"),
    );
    if (files.length > 0) {
      void uploadOneFile(files[0], forcedRole);
      return;
    }
    const raw = e.dataTransfer.getData(DND_TYPE);
    if (!raw) return;
    try {
      const d = JSON.parse(raw) as { jobId: string; url: string; kind: Mode };
      const kind: RefKind = d.kind === "video" ? "video" : "image";
      if (!refKinds.includes(kind)) {
        setError(`${def.label} doesn't accept ${kind} references`);
        return;
      }
      if (forcedRole && kind !== "image") {
        setError("Only images can be start or end frames");
        return;
      }
      addMedia(
        { url: d.url, name: "History", source: "recent", jobId: d.jobId, kind },
        forcedRole,
      );
    } catch {
      /* ignore malformed drops */
    }
  }

  const dropProps = (target: string, forcedRole?: RefRole) => ({
    onDragOver: (e: React.DragEvent) => {
      if (
        e.dataTransfer.types.includes(DND_TYPE) ||
        e.dataTransfer.types.includes("Files")
      ) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDragOver(target);
      }
    },
    onDragLeave: () => setDragOver((t) => (t === target ? null : t)),
    onDrop: (e: React.DragEvent) => handleDrop(e, forcedRole),
  });

  const detailRows = detail ? metadataRows(detail) : [];

  const acceptAttr = [
    "image/png,image/jpeg,image/webp",
    refKinds.includes("video") ? "video/mp4,video/quicktime,video/webm" : "",
    refKinds.includes("audio") ? "audio/mpeg,audio/wav,audio/mp4" : "",
  ]
    .filter(Boolean)
    .join(",");

  const mediaLabel =
    mode === "video"
      ? slotOnly
        ? "Frames"
        : `Media · images${refKinds.includes("video") ? ", videos" : ""}${refKinds.includes("audio") ? ", audio" : ""} — tap a tag to set its role`
      : `References · up to ${maxRefs}`;

  return (
    <>
      {upsell && <UpgradeModal upsell={upsell} onClose={() => setUpsell(null)} />}
      {elementsOpen && (
        <ElementsModal
          recentImages={recentElementImages}
          onInsert={insertTag}
          onClose={() => {
            setElements(loadElements()); // pick up any newly saved elements
            setElementsOpen(false);
          }}
        />
      )}
      {dialog}
    <div className="flex min-h-dvh flex-col">
      <AppBar
        email={email}
        balance={balance}
        showAccount={configured}
        isAdmin={isAdmin}
        plan={plan}
      />

      <div className="flex flex-1 flex-col lg:flex-row">
        {/* ---- Control panel ---- */}
        <aside className="w-full shrink-0 border-b border-[var(--line)] bg-[var(--card)] p-5 lg:sticky lg:top-[61px] lg:h-[calc(100dvh-61px)] lg:w-[400px] lg:overflow-y-auto lg:border-b-0 lg:border-r lg:p-6">
          <div className="flex flex-col gap-5">
            <div>
              <h1 className="font-display text-[20px] font-extrabold uppercase tracking-[-0.01em]">
                {mode === "image" ? "Image" : "Video"} studio
              </h1>
              <p className="mt-0.5 text-[13px] text-[var(--sub)]">
                {mode === "image"
                  ? "Text to image, or edit with references."
                  : "Text to video, or drive it with frames and references."}
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>Model</Label>
              <ModelPicker
                mode={mode}
                value={model}
                operatedModels={operatedModels}
                onChange={setModel}
                disabled={false}
                plan={plan}
                isAdmin={isAdmin}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>Prompt</Label>
              <div className="rounded-[var(--r-control)] border border-[var(--line)] bg-[var(--inset)] p-3">
                {/* Highlight overlay: a mirror div behind a transparent-text
                    textarea so @element tags render in the accent color while
                    the caret + editing stay native (Higgsfield-style). */}
                <div className="relative">
                  {/* Mirror overlay renders ONLY when there are @element tags to
                      colour — otherwise the textarea shows its own (visible) text
                      so nothing can drift out of sync. */}
                  {activeElements.length > 0 && (
                    <div
                      ref={highlightRef}
                      aria-hidden
                      className="pointer-events-none absolute inset-0 min-h-[120px] w-full overflow-hidden whitespace-pre-wrap break-words text-[15px] leading-relaxed tracking-[-0.01em] text-[var(--ink)]"
                    >
                      {renderPromptHighlight(prompt, activeElements.map((e) => e.tag))}
                    </div>
                  )}
                  <textarea
                    ref={promptRef}
                    value={prompt}
                    onChange={(e) => {
                      setPrompt(e.target.value);
                      syncPromptSize();
                    }}
                    onScroll={(e) => {
                      if (highlightRef.current)
                        highlightRef.current.scrollTop = e.currentTarget.scrollTop;
                    }}
                    rows={5}
                    placeholder={
                      mode === "video"
                        ? "Describe your scene in detail — subject, motion, camera, light"
                        : "Describe your image in detail — subject, style, composition, light"
                    }
                    className={`relative block max-h-[360px] min-h-[120px] w-full resize-none overflow-y-auto bg-transparent text-[15px] leading-relaxed tracking-[-0.01em] caret-[var(--ink)] placeholder:text-[var(--faint)] focus:outline-none ${
                      activeElements.length > 0 ? "text-transparent" : "text-[var(--ink)]"
                    }`}
                  />
                </div>

                {/* Inserted elements — thumbnails + @tag, coloured, removable. */}
                {activeElements.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {activeElements.map((el) => (
                      <span
                        key={el.tag}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brand)]/40 bg-[var(--brand)]/10 py-1 pl-1 pr-2 text-[12px] font-semibold text-[var(--brand)]"
                      >
                        <RefImage src={el.url} path={el.path} jobId={el.jobId} className="size-5 rounded-full object-cover" />
                        @{el.tag}
                        <button data-glass-action="icon"
                          type="button"
                          aria-label={`Remove @${el.tag}`}
                          onClick={() => removeElementTag(el.tag)}
                          className="grid size-4 place-items-center rounded-full text-[var(--brand)] transition-colors hover:bg-[var(--brand)]/20"
                        >
                          <X className="size-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {elMode && (
                  <div className="mt-1 flex items-center justify-between border-t border-[var(--line)] pt-2">
                    <button data-glass-action="menu"
                      type="button"
                      onClick={() => setElementsOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--card)] px-3 py-1.5 text-[12px] font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--secondary)]"
                    >
                      <AtSign className="size-3.5 text-[var(--brand)]" />
                      Elements
                    </button>
                    <span className="text-[11px] text-[var(--faint)]">
                      Tag characters &amp; props with{" "}
                      <b className="font-semibold text-[var(--ink)]">@name</b>
                    </span>
                  </div>
                )}
              </div>
            </div>

            {motionControl ? (
              <div className="flex flex-col gap-1.5">
                <Label>Motion + character</Label>
                <div className="grid grid-cols-2 gap-2.5">
                  {/* Box A — the motion video to copy */}
                  {(() => {
                    const vid = refs.find((r) => r.kind === "video");
                    return vid ? (
                      <div className="relative overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-black">
                        <video src={vid.url} muted loop playsInline autoPlay className="aspect-[4/3] w-full object-cover" />
                        <span className="absolute inset-x-0 bottom-0 bg-black/55 py-1 text-center text-[11px] font-semibold uppercase tracking-wide text-white">
                          Motion to copy
                        </span>
                        <button data-glass-action="icon"
                          type="button"
                          onClick={() => setRefs((p) => p.filter((r) => r.kind !== "video"))}
                          aria-label="Remove motion video"
                          className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-black/55 text-white transition-colors hover:bg-black/75"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button data-glass-action="frost"
                        type="button"
                        onClick={() => motionVideoInput.current?.click()}
                        disabled={uploading}
                        className="flex aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-[var(--r-card)] border border-dashed border-[var(--line-strong)] bg-[var(--inset)] px-2 text-center transition-colors hover:border-[var(--brand)] disabled:opacity-50"
                      >
                        <span className="grid size-10 place-items-center rounded-full border border-[var(--line)] bg-[var(--card)]">
                          {uploading ? <Loader2 className="size-4 animate-spin text-[var(--sub)]" /> : <Video className="size-4 text-[var(--sub)]" />}
                        </span>
                        <span className="text-[12px] font-medium text-[var(--ink)]">Add motion to copy</span>
                        <span className="text-[11px] leading-tight text-[var(--faint)]">Video · 3–30 seconds</span>
                      </button>
                    );
                  })()}

                  {/* Box B — your character image */}
                  {(() => {
                    const img = refs.find((r) => r.kind === "image" && r.role === "start");
                    return img ? (
                      <div className="relative overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--inset)]">
                        <RefImage src={img.url} path={img.path} jobId={img.jobId} className="aspect-[4/3] w-full object-cover" />
                        <span className="absolute inset-x-0 bottom-0 bg-black/55 py-1 text-center text-[11px] font-semibold uppercase tracking-wide text-white">
                          Your character
                        </span>
                        <button data-glass-action="icon"
                          type="button"
                          onClick={() => setRefs((p) => p.filter((r) => !(r.kind === "image" && r.role === "start")))}
                          aria-label="Remove character"
                          className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-black/55 text-white transition-colors hover:bg-black/75"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button data-glass-action="frost"
                        type="button"
                        onClick={() => { setPendingRole("start"); motionImageInput.current?.click(); }}
                        disabled={uploading}
                        className="flex aspect-[4/3] flex-col items-center justify-center gap-1.5 rounded-[var(--r-card)] border border-dashed border-[var(--line-strong)] bg-[var(--inset)] px-2 text-center transition-colors hover:border-[var(--brand)] disabled:opacity-50"
                      >
                        <span className="grid size-10 place-items-center rounded-full border border-[var(--line)] bg-[var(--card)]">
                          {uploading ? <Loader2 className="size-4 animate-spin text-[var(--sub)]" /> : <ImageIcon className="size-4 text-[var(--sub)]" />}
                        </span>
                        <span className="text-[12px] font-medium text-[var(--ink)]">Add your character</span>
                        <span className="text-[11px] leading-tight text-[var(--faint)]">Image with visible face &amp; body</span>
                      </button>
                    );
                  })()}
                </div>
                <span className="text-[12px] text-[var(--faint)]">
                  Your character is animated to move exactly like the motion video. Output length matches the clip.
                </span>
              </div>
            ) : maxRefs > 0 && (
              <div className="flex flex-col gap-1.5">
                <Label>{mediaLabel}</Label>

                {slotOnly ? (
                  <div className="flex flex-col gap-1.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      {(["start", "end"] as const).map((slotRole) => {
                        const idx = refs.findIndex((r) => r.role === slotRole);
                        const slotRef = idx >= 0 ? refs[idx] : null;
                        return slotRef ? (
                          <div
                            key={slotRole}
                            className="relative overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--inset)]"
                          >
                            <RefImage
                              src={slotRef.url}
                              path={slotRef.path}
                              jobId={slotRef.jobId}
                              className="aspect-[4/3] w-full object-cover"
                            />
                            <span className="absolute inset-x-0 bottom-0 bg-black/55 py-1 text-center text-[11px] font-semibold uppercase tracking-wide text-white">
                              {slotRole} frame
                            </span>
                            <button data-glass-action="icon"
                              type="button"
                              onClick={() =>
                                setRefs((p) => p.filter((_, x) => x !== idx))
                              }
                              aria-label={`Remove ${slotRole} frame`}
                              className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-black/55 text-white transition-colors hover:bg-black/75"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button data-glass-action="frost"
                            key={slotRole}
                            type="button"
                            onClick={() => {
                              setPendingRole(slotRole);
                              fileInput.current?.click();
                            }}
                            disabled={uploading}
                            {...dropProps(slotRole, slotRole)}
                            className={[
                              "relative flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-[var(--r-card)] border border-dashed bg-[var(--inset)] transition-colors disabled:opacity-50",
                              dragOver === slotRole
                                ? "border-[var(--brand)] ring-2 ring-[var(--brand)]/40"
                                : "border-[var(--line-strong)] hover:border-[var(--brand)]",
                            ].join(" ")}
                          >
                            <span className="absolute right-2 top-2 rounded-full border border-[var(--line)] bg-[var(--card)] px-2 py-0.5 text-[9px] font-medium text-[var(--faint)]">
                              Optional
                            </span>
                            <span className="grid size-10 place-items-center rounded-full border border-[var(--line)] bg-[var(--card)]">
                              {uploading && pendingRole === slotRole ? (
                                <Loader2 className="size-4 animate-spin text-[var(--sub)]" />
                              ) : (
                                <ImageIcon className="size-4 text-[var(--sub)]" />
                              )}
                            </span>
                            <span className="text-[12px] font-medium text-[var(--ink)]">
                              {slotRole === "start" ? "Start frame" : "End frame"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <span className="text-[12px] text-[var(--faint)]">
                      Upload, click an image in History, or drag one in.
                    </span>
                  </div>
                ) : refs.length === 0 ? (
                  <button data-glass-action="frost"
                    type="button"
                    onClick={() => fileInput.current?.click()}
                    disabled={uploading}
                    {...dropProps("pool")}
                    className={[
                      "flex w-full flex-col items-center justify-center gap-2.5 rounded-[var(--r-card)] border border-dashed bg-[var(--inset)] px-4 py-7 transition-colors disabled:opacity-50",
                      dragOver === "pool"
                        ? "border-[var(--brand)] ring-2 ring-[var(--brand)]/40"
                        : "border-[var(--line-strong)] hover:border-[var(--brand)]",
                    ].join(" ")}
                  >
                    <span className="grid size-11 place-items-center rounded-full border border-[var(--line)] bg-[var(--card)]">
                      {uploading ? (
                        <Loader2 className="size-4 animate-spin text-[var(--sub)]" />
                      ) : (
                        <ImagePlus className="size-4 text-[var(--sub)]" />
                      )}
                    </span>
                    <span className="text-[13px] font-medium text-[var(--ink)]">
                      Upload media
                    </span>
                    <span className="text-[12px] text-[var(--faint)]">
                      {refKinds.includes("video")
                        ? "Image, video or audio — or drag from History"
                        : "PNG, JPEG or WebP — or drag from History"}
                    </span>
                  </button>
                ) : (
                  <div
                    {...dropProps("pool")}
                    className={[
                      "rounded-[var(--r-card)] border bg-[var(--inset)] p-3 transition-colors",
                      dragOver === "pool"
                        ? "border-[var(--brand)] ring-2 ring-[var(--brand)]/40"
                        : "border-[var(--line)]",
                    ].join(" ")}
                  >
                    <div className="flex flex-wrap items-center gap-2.5">
                      {refs.map((r, i) => (
                        <div key={`${r.jobId ?? r.path}-${i}`} className="relative">
                          {r.kind === "audio" ? (
                            <span
                              title={r.name}
                              className="grid size-16 place-items-center rounded-[10px] border border-[var(--line)] bg-[var(--card)]"
                            >
                              <Music className="size-5 text-[var(--brand)]" />
                            </span>
                          ) : r.kind === "video" ? (
                            <video
                              src={r.url}
                              muted
                              className="size-16 rounded-[10px] border border-[var(--line)] object-cover"
                            />
                          ) : (
                            <RefImage
                              src={r.url}
                              path={r.path}
                              jobId={r.jobId}
                              className="size-16 rounded-[10px] border border-[var(--line)] object-cover"
                            />
                          )}
                          {mode === "video" && <div className="absolute inset-x-0 bottom-0 text-center" onClick={event=>event.stopPropagation()}>
                            {r.kind==="image" ? <GlassSelect label="Choose role" className="glass-ref-role h-5 w-full px-1 text-[9px]" value={r.role}
                              shortLabel={r.role==="reference"?"Ref":r.role}
                              options={(vidSpec?.refRoles??[]).map(role=>({value:role,disabled:!roleAvailable(i,role),
                                label:role==="reference"?"Reference":role==="start"?"Start frame":"End frame"}))}
                              onValueChange={role=>setRole(i,role as RefRole)}/> : <span className="block rounded-b-lg bg-black/60 text-[9px] text-white">Ref</span>}
                          </div>}
                          <button data-glass-action="icon"
                            type="button"
                            onClick={() => setRefs((p) => p.filter((_, x) => x !== i))}
                            aria-label="Remove reference"
                            className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-[var(--ink)] text-[var(--card)]"
                          >
                            <X className="size-3" />
                          </button>
                        </div>
                      ))}
                      {refs.length < maxRefs && (
                        <button data-glass-action="frost"
                          type="button"
                          onClick={() => fileInput.current?.click()}
                          disabled={uploading}
                          aria-label="Add reference media"
                          className="grid size-16 place-items-center rounded-[10px] border border-dashed border-[var(--line-strong)] bg-[var(--card)] text-[var(--sub)] transition-colors hover:border-[var(--brand)] hover:text-[var(--ink)] disabled:opacity-50"
                        >
                          {uploading ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <ImagePlus className="size-4" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                )}
                {/* Provider-side likeness filter (Seedance): warn BEFORE the
                    spend — a face it flags is rejected every time, and the
                    refund doesn't buy back the wasted attempt. */}
                {def.strictLikenessFilter && refs.some((r) => r.kind === "image") && (
                  <p className="flex items-start gap-1.5 rounded-[var(--r-control)] border border-[var(--line)] bg-[var(--inset)] px-3 py-2 text-[12px] leading-relaxed text-[var(--sub)]">
                    <Info className="mt-0.5 size-3.5 shrink-0 text-[var(--faint)]" />
                    <span>
                      {def.label} refuses images that read as a real person —
                      photoreal AI portraits included. If it&apos;s rejected
                      you&apos;re refunded, but a Kling or Grok model is the
                      reliable route for lifelike faces.
                    </span>
                  </p>
                )}
                <input
                  ref={fileInput}
                  type="file"
                  accept={acceptAttr}
                  hidden
                  onChange={onPickFile}
                />
              </div>
            )}

            {/* Motion Control uploads: one picker per kind (video / image). */}
            {motionControl && (
              <>
                <input ref={motionVideoInput} type="file" accept="video/mp4,video/quicktime,video/webm" hidden onChange={onPickFile} />
                <input ref={motionImageInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={onPickFile} />
              </>
            )}

            {/* ---- Model-specific parameters ---- */}
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                {mode === "video" && vidSpec && vidSpec.durations.length > 0 && (
                  <Select
                    label="Duration"
                    value={String(seconds)}
                    options={vidSpec.durations.map(String)}
                    onChange={(v) => setSeconds(Number(v))}
                    disabled={false}
                    format={(v) => `${v} seconds`}
                  />
                )}
                {showAspect && (
                  <Select
                    label="Aspect ratio"
                    value={aspect}
                    options={vidSpec!.aspectRatio!.options}
                    onChange={setAspect}
                    disabled={false}
                  />
                )}
                {mode === "video" && vidSpec?.orientation && (
                  <Select
                    label="Scene from"
                    value={orientation}
                    options={vidSpec.orientation.options}
                    onChange={setOrientation}
                    disabled={false}
                    format={(v) => (v === "video" ? "Motion video" : "Character image")}
                  />
                )}
                {mode === "video" && vidSpec?.resolution && (
                  <Select
                    label="Resolution"
                    value={resolution}
                    options={vidSpec.resolution.options}
                    onChange={setResolution}
                    disabled={false}
                  />
                )}

                {mode === "image" && imgSpec?.aspectRatio && (
                  <Select
                    label="Aspect ratio"
                    value={aspect}
                    options={imgSpec.aspectRatio.options}
                    onChange={setAspect}
                    disabled={false}
                  />
                )}
                {mode === "image" && imgSpec?.imageSize && (
                  <Select
                    label="Size"
                    value={imageSize}
                    options={imgSpec.imageSize.options}
                    onChange={(v) => {
                      if (freeTierLocked("size", v)) {
                        freeTierUpsell();
                        return;
                      }
                      if (ultraLocked && isUltraResolution(v.replace("auto_", ""))) {
                        router.push("/plans");
                        return;
                      }
                      setImageSize(v);
                    }}
                    disabled={false}
                    format={(v) =>
                      v.replace(/_/g, " ") +
                      (freeTierLocked("size", v) ||
                      (ultraLocked && isUltraResolution(v.replace("auto_", "")))
                        ? " · Plus"
                        : "")
                    }
                  />
                )}
                {mode === "image" && imgSpec?.resolution && (
                  <Select
                    label="Resolution"
                    value={resolution}
                    options={imgSpec.resolution.options}
                    onChange={(v) => {
                      if (freeTierLocked("resolution", v)) {
                        freeTierUpsell();
                        return;
                      }
                      if (ultraLocked && isUltraResolution(v)) {
                        router.push("/plans");
                        return;
                      }
                      setResolution(v);
                    }}
                    disabled={false}
                    format={(v) =>
                      v +
                      (freeTierLocked("resolution", v) ||
                      (ultraLocked && isUltraResolution(v))
                        ? " · Plus"
                        : "")
                    }
                  />
                )}
                {mode === "image" && imgSpec?.quality && (
                  <Select
                    label="Quality"
                    value={quality}
                    options={imgSpec.quality.options}
                    onChange={(v) => {
                      if (freeTierLocked("quality", v)) {
                        freeTierUpsell();
                        return;
                      }
                      setQuality(v);
                    }}
                    disabled={false}
                    format={(v) => v + (freeTierLocked("quality", v) ? " · Plus" : "")}
                  />
                )}
                {mode === "image" && imgSpec && imgSpec.maxBatch > 1 && (
                  <Select
                    label="Batch"
                    value={String(batch)}
                    options={Array.from({ length: imgSpec.maxBatch }, (_, i) => String(i + 1))}
                    onChange={(v) => {
                      if (batchLocked && Number(v) > 1) {
                        setUpsell({
                          target: "plus",
                          message:
                            "Starter runs one image at a time. Plus renders batches of up to 4 and keeps 4 generations cooking at once.",
                        });
                        return;
                      }
                      setBatch(Number(v));
                    }}
                    disabled={false}
                    format={(v) =>
                      `${v} image${v === "1" ? "" : "s"}${batchLocked && v !== "1" ? " · Plus" : ""}`
                    }
                  />
                )}
              </div>

              {mode === "video" && vidSpec?.audioToggle && (
                <Toggle
                  label="Generate audio"
                  on={audio}
                  onChange={setAudio}
                  disabled={false}
                />
              )}
            </div>

            <div className="flex flex-col gap-3 border-t border-[var(--line)] pt-4">
              <div className="flex items-baseline justify-between text-[13px]">
                <span className="text-[var(--sub)]">
                  This generation
                  {mode === "image" && batch > 1 ? ` · ${batch} images` : ""}
                  {mode === "video" && !billsByClip ? ` · ${seconds}s` : ""}
                  {billsByClip ? " · matches your clip" : ""}
                </span>
                <span className="text-[var(--sub)]">
                  {billsByClip ? `${cost} cr/s` : `about ${formatUsd(cost)}`}
                </span>
              </div>

              {insufficient && (
                <div className="rounded-[var(--r-control)] border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5">
                  <p className="text-[12px] leading-relaxed text-[var(--sub)]">
                    Not enough credits — this needs {cost}, you have {balance}.
                  </p>
                  <div className="mt-2 flex gap-2">
                    <a
                      href="/plans#topups"
                      className="inline-flex items-center justify-center rounded-full bg-[var(--brand)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)]"
                    >
                      Top up credits
                    </a>
                    <a
                      href="/plans"
                      className="inline-flex items-center justify-center rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--inset)]"
                    >
                      Upgrade plan
                    </a>
                  </div>
                </div>
              )}

              {modelLocked ? (
                <button data-glass-action="solid"
                  type="button"
                  onClick={() => router.push("/plans")}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--brand)] px-6 py-3 text-[15px] font-medium text-[var(--brand-ink)] transition-[background,transform] hover:bg-[var(--brand-press)] active:scale-[0.98]"
                >
                  <Lock className="size-4" />
                  Unlock {gate ? GATE_LABEL[gate] : "this model"} with Plus
                </button>
              ) : (
                <>
                <button data-glass-action="generate"
                  type="button"
                  onClick={() => void onGenerate()}
                  disabled={!canGenerate}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--brand)] px-6 py-3 text-[15px] font-medium text-[var(--brand-ink)] transition-[background,transform] hover:bg-[var(--brand-press)] active:scale-[0.98] disabled:opacity-50 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand)]"
                >
                  {atCapacity ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      {generating ? "All lanes busy…" : "Generating…"}
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-4" />
                      Generate
                      <span className="inline-flex items-baseline gap-1.5 font-display text-[17px] font-extrabold">
                        <span className="text-[15px] font-semibold opacity-50 line-through">
                          {compareAt}
                        </span>
                        {cost}
                      </span>
                    </>
                  )}
                </button>
                {generating && laneLimit !== Infinity && (
                  <p className="text-center text-[12px] text-[var(--faint)]">
                    {inFlightUnits} of {laneLimit} {laneLimit === 1 ? "lane" : "lanes"} running
                    {lanesLeft > 0 ? " — start another anytime" : " — running at your plan's max"}
                  </p>
                )}
                </>
              )}

              {error && (
                <p className="rounded-[var(--r-control)] border border-[var(--destructive)]/30 bg-[var(--destructive)]/5 px-3 py-2.5 text-[12px] leading-relaxed text-[var(--destructive)]">
                  {error}
                </p>
              )}
            </div>
          </div>
        </aside>

        {/* ---- History ---- */}
        <section className="min-w-0 flex-1 p-5 lg:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-display text-[17px] font-extrabold uppercase tracking-[-0.01em]">
              History
            </h2>
            <div className="flex items-center gap-2">
              {selectMode ? (
                <>
                  <span className="text-[13px] text-[var(--sub)]">
                    {selectedIds.size} selected
                  </span>
                  <button data-glass-action="icon"
                    type="button"
                    disabled={selectedIds.size === 0 || batchDeleting}
                    onClick={async () => {
                      const n = selectedIds.size;
                      if (
                        await confirm({
                          title: `Delete ${n === 1 ? "this generation" : `${n} generations`}?`,
                          message: `${n === 1 ? "It" : "They"} will be removed from your gallery too — credits are not refunded for deletes.`,
                        })
                      )
                        onBatchDelete();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--destructive)] transition-colors hover:bg-[var(--inset)] disabled:opacity-50"
                  >
                    {batchDeleting ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="size-3.5" />
                    )}
                    Delete ({selectedIds.size})
                  </button>
                  <button data-glass-action="frost"
                    type="button"
                    onClick={() => {
                      setSelectMode(false);
                      setSelectedIds(new Set());
                    }}
                    className="rounded-full px-3 py-1.5 text-[13px] font-medium text-[var(--sub)] transition-colors hover:text-[var(--ink)]"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  {recentAll.length > 0 && (
                    <button data-glass-action="frost"
                      type="button"
                      onClick={() => setSelectMode(true)}
                      className="rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--sub)] transition-colors hover:text-[var(--ink)]"
                    >
                      Select
                    </button>
                  )}
                  <span className="text-[13px] text-[var(--faint)]">
                    {recentAll.length > 0 ? `${recentAll.length} shown` : ""}
                  </span>
                </>
              )}
            </div>
          </div>

          {recentAll.length === 0 && pending.length === 0 ? (
            <div
              className="rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)] p-10 text-center"
              style={{ boxShadow: "var(--shadow)" }}
            >
              <span className="mb-4 inline-grid size-12 place-items-center rounded-full bg-[var(--inset)]">
                <Sparkles className="size-5 text-[var(--brand)]" />
              </span>
              <h3 className="text-[15px] font-semibold">Welcome to {APP_NAME}</h3>
              <p className="mx-auto mt-1 max-w-sm text-[14px] leading-relaxed text-[var(--sub)]">
                Type a prompt, pick a model, and press Generate. You always see
                the real credit cost upfront, before any generation.

              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {/* In-flight generations — one tile each; concurrent up to the
                  plan's lane limit. Failed ones flip to a dismissable error. */}
              {pending.map((p) => (
                <div
                  key={p.key}
                  className="relative grid aspect-square place-items-center overflow-hidden rounded-[var(--r-thumb)] border border-[var(--line)] bg-[var(--inset)]"
                >
                  {p.status === "failed" ? (
                    <div className="flex flex-col items-center gap-2 p-4 text-center">
                      <p className="text-[12px] leading-snug text-[var(--destructive)]">
                        {p.error ?? "Generation failed — credits refunded."}
                      </p>
                      <button data-glass-action="frost"
                        type="button"
                        onClick={() => setPending((prev) => prev.filter((x) => x.key !== p.key))}
                        className="rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-3 py-1 text-[12px] font-medium text-[var(--sub)] transition-colors hover:text-[var(--ink)]"
                      >
                        Dismiss
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-[var(--inset)] via-[var(--secondary)] to-[var(--inset)]" />
                      <div className="relative flex flex-col items-center gap-2 p-4 text-center">
                        <span className="grid size-10 place-items-center rounded-full border border-[var(--line)] bg-[var(--card)]">
                          <Loader2 className="size-4 animate-spin text-[var(--brand)]" />
                        </span>
                        <p key={genMessage} className="text-[12.5px] font-medium text-[var(--ink)]">
                          {genMessage}
                        </p>
                        <p className="text-[11px] text-[var(--faint)]">
                          {p.status === "queued" ? "Queued" : "Generating"} ·{" "}
                          {Math.max(0, Math.floor((nowTs - p.startedAt) / 1000))}s
                        </p>
                      </div>
                    </>
                  )}
                </div>
              ))}
              {recentAll.map((it) => {
                const selected = refs.some((r) => r.jobId === (it.jobId ?? it.id));
                const checked = selectedIds.has(it.id);
                const itKind: RefKind = it.type === "video" ? "video" : "image";
                const refable = !!it.url && refKinds.includes(itKind);
                return (
                  <div
                    key={it.id}
                    role="button"
                    tabIndex={0}
                    draggable={!!it.url && !selectMode}
                    onDragStart={(e) => onTileDragStart(e, it)}
                    onClick={() =>
                      selectMode ? toggleSelected(it.id) : it.url && setDetail(it)
                    }
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      if (selectMode) toggleSelected(it.id);
                      else if (it.url) setDetail(it);
                    }}
                    title={selectMode ? "Select" : "View details · drag to use as reference"}
                    className={[
                      "group relative grid aspect-square cursor-pointer place-items-center overflow-hidden rounded-[var(--r-thumb)] border bg-[var(--inset)] transition-transform hover:-translate-y-0.5",
                      checked
                        ? "border-[var(--destructive)] ring-2 ring-[var(--destructive)]"
                        : selected
                          ? "border-[var(--brand)] ring-2 ring-[var(--brand)]"
                          : "border-[var(--line)]",
                    ].join(" ")}
                  >
                    {it.url ? (
                      it.type === "video" ? (
                        <RefVideo src={it.url ?? ""} path={it.path} jobId={it.jobId ?? it.id} muted className="size-full object-cover" />
                      ) : (
                        <RefImage src={it.url ?? ""} path={it.path} jobId={it.jobId ?? it.id} className="size-full object-cover" />
                      )
                    ) : (
                      <ImageIcon className="size-6 text-[var(--line-strong)]" />
                    )}

                    {it.type === "video" && (
                      <span className="absolute left-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-black/45 text-white">
                        <Video className="size-3.5" />
                      </span>
                    )}
                    {selectMode ? (
                      <span
                        className={[
                          "absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full border-2",
                          checked
                            ? "border-[var(--destructive)] bg-[var(--destructive)] text-white"
                            : "border-white/80 bg-black/30 text-transparent",
                        ].join(" ")}
                      >
                        <Check className="size-3.5" />
                      </span>
                    ) : (
                      selected && (
                        <span className="absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-[var(--brand)] text-[var(--brand-ink)]">
                          <Check className="size-3.5" />
                        </span>
                      )
                    )}

                    {/* Hover quick actions */}
                    {it.url && !selectMode && (
                      <div className="absolute inset-x-0 bottom-0 flex items-center justify-end gap-1.5 bg-gradient-to-t from-black/60 to-transparent p-2 opacity-0 transition-opacity group-hover:opacity-100">
                        {refable && (
                          <button data-glass-action="icon"
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleRecentRef(it);
                            }}
                            title={selected ? "Remove reference" : "Use as reference"}
                            className="grid size-7 place-items-center rounded-full bg-white/20 text-white backdrop-blur-sm transition-colors hover:bg-white/35"
                          >
                            <ImagePlus className="size-3.5" />
                          </button>
                        )}
                        <button data-glass-action="frost"
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            downloadUrl(
                              it.url!,
                              `${(it.model ?? "generation").replace(/\s+/g, "-")}-${it.id.slice(0, 8)}.${it.type === "video" ? "mp4" : "png"}`,
                            );
                          }}
                          title="Download"
                          className="grid size-7 place-items-center rounded-full bg-white/20 text-white backdrop-blur-sm transition-colors hover:bg-white/35"
                        >
                          <Download className="size-3.5" />
                        </button>
                        <button data-glass-action="icon"
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDetail(it);
                          }}
                          title="View full screen"
                          className="grid size-7 place-items-center rounded-full bg-white/20 text-white backdrop-blur-sm transition-colors hover:bg-white/35"
                        >
                          <Expand className="size-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* ---- Detail / fullscreen view ---- */}
      {detail && detail.url && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setDetail(null)}
        >
          <div
            className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)] lg:flex-row"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="grid min-h-0 flex-1 place-items-center bg-black/90 p-2">
              {detail.type === "video" ? (
                <video
                  src={detail.url}
                  controls
                  autoPlay
                  className="max-h-[85dvh] w-full object-contain"
                />
              ) : (
                <RefImage
                  src={detail.url ?? ""}
                  path={detail.path}
                  jobId={detail.jobId ?? detail.id}
                  full
                  className="max-h-[85dvh] w-full object-contain"
                />
              )}
            </div>

            <div className="flex w-full shrink-0 flex-col gap-4 overflow-y-auto p-5 lg:w-[320px]">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-[15px] font-extrabold uppercase">Details</h3>
                <button data-glass-action="icon"
                  type="button"
                  onClick={() => setDetail(null)}
                  aria-label="Close"
                  className="grid size-7 place-items-center rounded-full text-[var(--sub)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--ink)]"
                >
                  <X className="size-4" />
                </button>
              </div>

              {detail.prompt && (
                <div className="flex flex-col gap-1">
                  <Label>Prompt</Label>
                  <p className="max-h-40 overflow-y-auto rounded-[var(--r-control)] bg-[var(--inset)] px-3 py-2.5 text-[13px] leading-relaxed text-[var(--ink)]">
                    {detail.prompt}
                  </p>
                </div>
              )}

              <div className="flex flex-col">
                {detailRows.map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between gap-3 border-b border-[var(--line)] py-2 text-[13px] last:border-b-0"
                  >
                    <span className="text-[var(--faint)]">{k}</span>
                    <span className="text-right text-[var(--ink)]">{v}</span>
                  </div>
                ))}
              </div>

              <div className="mt-auto flex flex-col gap-2">
                {refKinds.includes(detail.type === "video" ? "video" : "image") && (
                  <button data-glass-action="frost"
                    type="button"
                    onClick={() => {
                      toggleRecentRef(detail);
                      setDetail(null);
                    }}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--brand)] px-4 py-2.5 text-[13px] font-medium text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)]"
                  >
                    <ImagePlus className="size-3.5" />
                    {refs.some((r) => r.jobId === (detail.jobId ?? detail.id))
                      ? "Remove reference"
                      : "Use as reference"}
                  </button>
                )}
                <button data-glass-action="frost"
                  type="button"
                  onClick={() =>
                    downloadUrl(
                      detail.url!,
                      `${(detail.model ?? "generation").replace(/\s+/g, "-")}-${detail.id.slice(0, 8)}.${detail.type === "video" ? "mp4" : "png"}`,
                    )
                  }
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-4 py-2.5 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--inset)]"
                >
                  <Download className="size-3.5" />
                  Download
                </button>
                <button data-glass-action="icon"
                  type="button"
                  disabled={deleting}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: "Delete this generation?",
                        message:
                          "It will be removed from your gallery too — credits are not refunded for deletes.",
                      })
                    )
                      onDelete(detail);
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--card)] px-4 py-2.5 text-[13px] font-medium text-[var(--destructive)] transition-colors hover:bg-[var(--inset)] disabled:opacity-60"
                >
                  {deleting ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="size-3.5" />
                  )}
                  Delete permanently
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
    </>
  );
}
