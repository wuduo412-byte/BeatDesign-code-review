// Expand a succeeded job into one history/gallery item PER output. A batch of
// N images is a single job (one spend, one provider call) whose N results live
// in `params.outputs`; `output_media_url` is only the first. Collapsing a job
// to one item hides the rest — so every read surface (studio history, gallery)
// runs jobs through this. Each item keeps `jobId` for actions (delete, use as
// reference — both operate on the whole job) and a UNIQUE `id` for React keys,
// dedup and selection.

export type JobRow = {
  id: string;
  type: string;
  model?: string | null;
  output_media_url: string | null;
  prompt?: string | null;
  params: Record<string, unknown> | null;
  credits_cost?: number | null;
  created_at?: string | null;
};

export type ExpandedItem = {
  id: string; // unique per output: `${jobId}` or `${jobId}#${i}`
  jobId: string; // the underlying job (actions target this)
  type: "image" | "video";
  url: string | null;
  path?: string; // exact storage object (so re-sign hits THIS output, not #0)
  model?: string | null;
  prompt?: string | null;
  params?: Record<string, unknown> | null;
  credits?: number | null;
  createdAt?: string | null;
};

// Recover the storage object path from a (possibly expired) signed URL so a
// batch item re-signs the EXACT file, not "the first file for this job".
function pathFromSignedUrl(url: string | null): string | undefined {
  if (!url) return undefined;
  const m = url.match(/\/object\/sign\/generations\/([^?]+)/);
  return m ? decodeURIComponent(m[1]) : undefined;
}

export function expandJobOutputs(j: JobRow): ExpandedItem[] {
  const params = (j.params ?? {}) as Record<string, unknown>;
  const outs = Array.isArray(params.outputs)
    ? (params.outputs as unknown[]).filter((u): u is string => typeof u === "string")
    : [];
  // Videos never batch; only images carry multiple outputs.
  const urls = outs.length > 0 ? outs : j.output_media_url ? [j.output_media_url] : [null];
  const base = {
    jobId: j.id,
    type: (j.type === "video" ? "video" : "image") as "image" | "video",
    model: j.model ?? undefined,
    prompt: j.prompt ?? undefined,
    params: j.params ?? undefined,
    credits: j.credits_cost ?? undefined,
    createdAt: j.created_at ?? undefined,
  };
  return urls.map((url, i) => ({
    ...base,
    id: urls.length > 1 ? `${j.id}#${i}` : j.id,
    url,
    path: pathFromSignedUrl(url),
  }));
}
