"use client";

import { useState } from "react";
import { Check, Lock } from "lucide-react";
import { FilmModal } from "@/components/film/film-modal";
import { HOOK_CATEGORIES, HOOKS, type HookPreset } from "@/lib/ugc/hooks";
import { SETTING_CATEGORIES, SETTINGS, type SettingPreset } from "@/lib/ugc/settings";

// Visual hook + scene pickers. Every preset has generated poster art
// (public/ugc/*.svg, code-built — zero API spend) with a slow ken-burns
// drift; hover reveals the "best for" use cases.

export function presetArtUrl(kind: "hook" | "scene", id: string): string {
  return `/ugc/${kind}-${id}.svg`;
}

export function PresetArt({
  kind,
  id,
  grad,
  className = "",
}: {
  kind: "hook" | "scene";
  id: string;
  grad: string; // fallback while/if the poster fails to load
  className?: string;
}) {
  return (
    <span
      className={`ugc-art pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      style={{ background: grad }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={presetArtUrl(kind, id)}
        alt=""
        loading="lazy"
        className="h-full w-full object-cover"
        onError={(e) => {
          (e.target as HTMLImageElement).style.display = "none";
        }}
      />
      <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
    </span>
  );
}

function PresetCard({
  kind,
  id,
  label,
  blurb,
  useFor,
  grad,
  selected,
  onPick,
}: {
  kind: "hook" | "scene";
  id: string;
  label: string;
  blurb: string;
  useFor: string;
  grad: string;
  selected: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      className={[
        "group relative aspect-[16/10] overflow-hidden rounded-[16px] border text-left transition-transform hover:-translate-y-0.5",
        selected
          ? "border-[var(--brand)] ring-2 ring-[var(--brand)]/40"
          : "border-[var(--line)] hover:border-[var(--line-strong)]",
      ].join(" ")}
    >
      <PresetArt kind={kind} id={id} grad={grad} />
      <span className="absolute inset-x-0 bottom-0 p-3">
        <span className="block font-display text-[17px] font-black uppercase leading-none tracking-[-0.01em] text-white">
          {label}
        </span>
        <span className="mt-1 block truncate text-[11.5px] text-white/70">{blurb}</span>
      </span>
      {/* Hover reveal: best use cases */}
      <span className="absolute inset-0 flex items-end bg-black/80 p-3 opacity-0 backdrop-blur-[2px] transition-opacity duration-200 group-hover:opacity-100">
        <span className="line-clamp-4 text-[11.5px] leading-snug text-white/90">
          <span className="font-semibold text-white">Best for: </span>
          {useFor}
        </span>
      </span>
      {selected && (
        <span className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-[var(--brand)] text-[var(--brand-ink)]">
          <Check className="size-3.5" />
        </span>
      )}
    </button>
  );
}

function CategoryTabs<T extends string>({
  categories,
  value,
  onChange,
}: {
  categories: readonly T[];
  value: T | "all";
  onChange: (v: T | "all") => void;
}) {
  return (
    <div className="mb-4 flex items-center gap-1.5">
      {(["all", ...categories] as (T | "all")[]).map((c) => (
        <button data-glass-action="segment" aria-pressed={value===c}
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={[
            "rounded-full border px-3.5 py-1.5 text-[12.5px] font-medium transition-colors",
            value === c
              ? "border-[var(--brand)] bg-[var(--brand)]/12 text-[var(--brand)]"
              : "border-[var(--line-strong)] text-[var(--sub)] hover:text-[var(--ink)]",
          ].join(" ")}
        >
          {c === "all" ? "All" : c}
        </button>
      ))}
    </div>
  );
}

export function HookModal({
  value,
  onPick,
  onClose,
}: {
  value: string;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const [cat, setCat] = useState<HookPreset["category"] | "all">("all");
  const shown = HOOKS.filter((h) => cat === "all" || h.category === cat);
  return (
    <FilmModal
      title="Visual hooks"
      subtitle="The first 3 seconds decide if your ad gets watched or skipped. Pick a proven opener."
      onClose={onClose}
    >
      <CategoryTabs categories={HOOK_CATEGORIES} value={cat} onChange={setCat} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {shown.map((h) => (
          <PresetCard
            key={h.id}
            kind="hook"
            id={h.id}
            label={h.label}
            blurb={h.blurb}
            useFor={h.useFor}
            grad={h.grad}
            selected={h.id === value}
            onPick={() => {
              onPick(h.id);
              onClose();
            }}
          />
        ))}
      </div>
    </FilmModal>
  );
}

export function SettingModal({
  value,
  lockedBy,
  onPick,
  onClose,
}: {
  value: string;
  lockedBy?: string; // hook label when the hook forces its own scene
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const [cat, setCat] = useState<SettingPreset["category"] | "all">("all");
  const shown = SETTINGS.filter((s) => cat === "all" || s.category === cat);
  return (
    <FilmModal
      title="Scenes"
      subtitle={
        lockedBy
          ? `The "${lockedBy}" hook brings its own location — pick a different hook to change the scene.`
          : "Choose where the story unfolds — the location frames your ad with the right mood."
      }
      onClose={onClose}
    >
      {lockedBy ? (
        <div className="flex items-center gap-2 rounded-[12px] border border-[var(--line)] bg-[var(--inset)] px-3 py-2.5 text-[13px] text-[var(--sub)]">
          <Lock className="size-4 shrink-0" />
          Scene locked by the selected hook.
        </div>
      ) : (
        <>
          <CategoryTabs categories={SETTING_CATEGORIES} value={cat} onChange={setCat} />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {shown.map((s) => (
              <PresetCard
                key={s.id}
                kind="scene"
                id={s.id}
                label={s.label}
                blurb={s.blurb}
                useFor={s.useFor}
                grad={s.grad}
                selected={s.id === value}
                onPick={() => {
                  onPick(s.id);
                  onClose();
                }}
              />
            ))}
          </div>
        </>
      )}
    </FilmModal>
  );
}
