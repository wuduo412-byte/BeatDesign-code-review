"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Clock, Plus, Trash2, Workflow } from "lucide-react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { deleteFlowDoc, loadFlows, newFlowId, type FlowDoc } from "@/lib/flows-store";

function ago(ts: number): string {
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// Flows home — pick up a saved flow or start a new one (Higgsfield Canvas-style).
export function FlowsHome() {
  const router = useRouter();
  const [flows, setFlows] = useState<FlowDoc[]>([]);
  const { confirm, dialog } = useConfirm();

  useEffect(() => {
    setFlows(loadFlows());
  }, []);

  function openNew() {
    router.push(`/flows/editor?id=${newFlowId()}`);
  }
  async function remove(f: FlowDoc) {
    const ok = await confirm({
      title: "Delete this flow?",
      message: `“${f.name || "Untitled flow"}” and its canvas are removed from this browser. Generations it produced stay in your gallery.`,
    });
    if (!ok) return;
    deleteFlowDoc(f.id);
    setFlows(loadFlows());
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Hero */}
      <button
        type="button"
        onClick={openNew}
        className="group relative block aspect-[21/7] min-h-[240px] w-full overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-[#101013] text-left"
      >
        <video
          src="/showcase/clip-c.mp4"
          poster="https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=1600&q=80&auto=format&fit=crop"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          className="absolute inset-0 size-full object-cover opacity-70 transition-transform duration-500 group-hover:scale-[1.02]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/10" />
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <p className="mb-2 text-[12px] font-medium uppercase tracking-[0.2em] text-white/70">
            Node-based workflows
          </p>
          <h1 className="font-display text-[34px] font-bold uppercase leading-none tracking-[0.01em] text-white sm:text-[46px]">
            Flows Studio
          </h1>
          <p className="mt-2 text-[14px] text-white/80">
            Chain prompts, media and models into repeatable image + video pipelines.
          </p>
          <span className="mt-5 inline-flex items-center gap-2 rounded-full bg-[var(--brand)] px-6 py-2.5 text-[14px] font-medium text-[var(--brand-ink)] transition-colors group-hover:bg-[var(--brand-press)]">
            Create new flow
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </button>

      {/* Saved flows */}
      <section>
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="font-display text-[17px] font-bold tracking-[-0.01em]">
            Your flows
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {/* New flow card */}
          <button data-glass-action="solid"
            type="button"
            onClick={openNew}
            className="flex aspect-[4/3] flex-col items-center justify-center gap-2.5 rounded-[var(--r-card)] border border-dashed border-[var(--line-strong)] bg-[var(--inset)] transition-colors hover:border-[var(--brand)]"
          >
            <span className="grid size-11 place-items-center rounded-full border border-[var(--line)] bg-[var(--card)]">
              <Plus className="size-4 text-[var(--sub)]" />
            </span>
            <span className="text-[13px] font-medium text-[var(--ink)]">
              Create new flow
            </span>
          </button>

          {flows.map((f) => (
            <div
              key={f.id}
              role="button"
              tabIndex={0}
              onClick={() => router.push(`/flows/editor?id=${f.id}`)}
              onKeyDown={(e) => {
                if (e.key === "Enter") router.push(`/flows/editor?id=${f.id}`);
              }}
              className="group relative flex aspect-[4/3] cursor-pointer flex-col overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)] transition-transform hover:-translate-y-0.5 hover:border-[var(--brand)]/50"
              style={{ boxShadow: "var(--shadow)" }}
            >
              <div className="grid min-h-0 flex-1 place-items-center overflow-hidden bg-[var(--inset)]">
                {f.thumb ? (
                  f.thumb.includes(".mp4") || f.thumb.includes("video") ? (
                    <video src={f.thumb} muted className="size-full object-cover" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={f.thumb} alt="" className="size-full object-cover" />
                  )
                ) : (
                  <Workflow className="size-8 text-[var(--line-strong)]" />
                )}
              </div>
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-[var(--ink)]">
                    {f.name || "Untitled flow"}
                  </p>
                  <p className="flex items-center gap-1 text-[12px] text-[var(--faint)]">
                    <Clock className="size-3" />
                    Edited {ago(f.updatedAt)}
                  </p>
                </div>
                <button data-glass-action="icon"
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    remove(f);
                  }}
                  title="Delete flow"
                  className="grid size-7 shrink-0 place-items-center rounded-full text-[var(--faint)] transition-colors hover:bg-[var(--inset)] hover:text-[var(--destructive)]"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
      {dialog}
    </div>
  );
}
