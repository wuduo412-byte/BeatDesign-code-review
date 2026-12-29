// Client-side flow persistence (alpha: localStorage; server-side flows later).
export interface FlowDoc {
  id: string;
  name: string;
  nodes: unknown[];
  edges: unknown[];
  updatedAt: number;
  thumb?: string | null; // first output url, for the Flows home cards
}

const KEY = "appname.flows.v2";
const LEGACY_KEY = "appname.flow.v1";

function read(): FlowDoc[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return (JSON.parse(raw).flows ?? []) as FlowDoc[];
    // migrate the old single-flow format
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const d = JSON.parse(legacy);
      const doc: FlowDoc = {
        id: newFlowId(),
        name: d.name ?? "Untitled flow",
        nodes: d.nodes ?? [],
        edges: d.edges ?? [],
        updatedAt: Date.now(),
      };
      write([doc]);
      localStorage.removeItem(LEGACY_KEY);
      return [doc];
    }
  } catch {
    /* corrupted storage — start clean */
  }
  return [];
}

function write(flows: FlowDoc[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ flows }));
  } catch {
    /* quota — ignore */
  }
}

export function loadFlows(): FlowDoc[] {
  return read().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getFlow(id: string): FlowDoc | undefined {
  return read().find((f) => f.id === id);
}

export function saveFlowDoc(doc: FlowDoc) {
  const flows = read().filter((f) => f.id !== doc.id);
  flows.push(doc);
  write(flows);
}

export function deleteFlowDoc(id: string) {
  write(read().filter((f) => f.id !== id));
}

export function newFlowId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `f${Date.now().toString(36)}${Math.floor(performance.now()).toString(36)}`;
  }
}
