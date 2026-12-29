"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Clapperboard, Plus, Trash2 } from "lucide-react";
import {
  deleteProject,
  loadProjects,
  newProject,
  saveProject,
} from "@/lib/film/projects-store";
import { planAllows } from "@/lib/plans";
import { useConfirm } from "@/components/ui/confirm-dialog";
import type { FilmProject } from "@/lib/film/types";

function ago(ts: number): string {
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// Film Studio home — the production office: every film is a project holding
// its takes; open one to keep directing, extend takes, or start fresh.
export function FilmHome({
  plan = null,
  isAdmin = false,
}: {
  plan?: string | null;
  isAdmin?: boolean;
} = {}) {
  const router = useRouter();
  const pathname = usePathname();
  const base = pathname.startsWith("/dev") ? "/dev/film" : "/film";
  const [projects, setProjects] = useState<FilmProject[]>([]);
  const { confirm, dialog } = useConfirm();
  const [loaded, setLoaded] = useState(false);
  const videoLocked = !(isAdmin && plan == null) && !planAllows(plan, "video");

  useEffect(() => {
    setProjects(loadProjects());
    setLoaded(true);
  }, []);

  function create() {
    if (videoLocked) {
      router.push("/plans");
      return;
    }
    const p = newProject();
    saveProject(p);
    router.push(`${base}/studio?project=${p.id}`);
  }

  async function remove(id: string) {
    const ok = await confirm({
      title: "Delete this film project?",
      message: "Its renders stay in your gallery — only the project and its draft are removed.",
      confirmLabel: "Delete",
    });
    if (!ok) return;
    deleteProject(id);
    setProjects(loadProjects());
  }

  return (
    <div className="w-full px-5 py-6 lg:px-8">
      {dialog}
      {/* Hero */}
      <div className="relative mb-8 overflow-hidden rounded-[var(--r-card)] border border-[var(--line)]">
        <video
          src="/showcase/clip-a.mp4"
          muted
          loop
          autoPlay
          playsInline
          preload="metadata"
          className="h-[220px] w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/45 to-transparent" />
        <div className="absolute inset-0 flex flex-col justify-center px-7">
          <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-white/70">
            Film Studio
          </p>
          <h1 className="mt-1 font-display text-[28px] font-extrabold uppercase text-white">
            Direct your scene.
          </h1>
          <p className="mt-1 max-w-[420px] text-[13px] leading-relaxed text-white/80">
            Start from a frame, move the camera, set the mood, and cut the story —
            a guided cinema pipeline, no film school required.
          </p>
          <button data-glass-action="solid"
            type="button"
            onClick={create}
            className="mt-4 inline-flex w-fit items-center gap-2 rounded-full bg-white px-5 py-2.5 text-[13px] font-semibold text-black transition-transform hover:scale-[1.02]"
          >
            <Plus className="size-4" />
            {videoLocked ? "Unlock Film Studio with Plus" : "New film"}
          </button>
        </div>
      </div>

      {/* Projects */}
      <h2 className="mb-3 font-display text-[15px] font-extrabold uppercase">Your films</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <button data-glass-action="solid"
          type="button"
          onClick={create}
          className="grid min-h-[190px] place-items-center rounded-[var(--r-card)] border border-dashed border-[var(--line-strong)] text-[var(--sub)] transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)]"
        >
          <span className="text-center">
            <Plus className="mx-auto mb-2 size-6" />
            <span className="text-[13px] font-medium">New project</span>
          </span>
        </button>

        {projects.map((p) => {
          const cover = p.gens.find((g) => g.status === "succeeded" && g.url);
          return (
            <div
              key={p.id}
              className="group relative cursor-pointer overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--card)] transition-transform hover:-translate-y-0.5"
              onClick={() => router.push(`${base}/studio?project=${p.id}`)}
            >
              <div className="relative aspect-video bg-[var(--inset)]">
                {cover?.url ? (
                  <video
                    src={cover.url}
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})}
                    onMouseLeave={(e) => e.currentTarget.pause()}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="grid h-full place-items-center">
                    <Clapperboard className="size-7 text-[var(--faint)]" />
                  </div>
                )}
                <button data-glass-action="icon"
                  type="button"
                  title="Delete project"
                  onClick={(e) => {
                    e.stopPropagation();
                    void remove(p.id);
                  }}
                  className="invisible absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-black/50 text-white/85 backdrop-blur transition-colors group-hover:visible hover:bg-black/70"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
              <div className="px-3.5 py-3">
                <p className="truncate text-[13px] font-semibold">{p.name}</p>
                <p className="mt-0.5 text-[12px] text-[var(--faint)]">
                  {p.gens.length} take{p.gens.length === 1 ? "" : "s"} · edited {ago(p.updatedAt)}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {loaded && projects.length === 0 && (
        <p className="mt-6 text-center text-[13px] text-[var(--sub)]">
          No films yet — create your first project and the studio walks you through
          frame, camera, mood, and story.
        </p>
      )}
    </div>
  );
}
