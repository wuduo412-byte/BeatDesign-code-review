"use client";

import { Check } from "lucide-react";
import { GRADES, type ColorGrade } from "@/lib/film/grades";
import { FilmModal } from "@/components/film/film-modal";

// Color-grade picker: every grade described in plain terms — the look, the
// feel, and what it's best for — then compiled into the film prompt.
export function GradeModal({
  value,
  onPick,
  onClose,
}: {
  value: string;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <FilmModal
      title="Color grading"
      subtitle="Cinematic grades compiled into your film — each look says what it's made for."
      onClose={onClose}
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {GRADES.map((g) => (
          <GradeCard
            key={g.id}
            grade={g}
            selected={g.id === value}
            onPick={() => {
              onPick(g.id);
              onClose();
            }}
          />
        ))}
      </div>
    </FilmModal>
  );
}

function GradeCard({
  grade,
  selected,
  onPick,
}: {
  grade: ColorGrade;
  selected: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      className={[
        "relative overflow-hidden rounded-[14px] border text-left transition-colors",
        selected
          ? "border-[var(--brand)] ring-2 ring-[var(--brand)]/35"
          : "border-[var(--line)] hover:border-[var(--line-strong)]",
      ].join(" ")}
    >
      {/* Generated poster (scripts/gen-film-art.ts): one shared cinematic
          scene re-colored per grade with a slow drift — the palette IS the
          preview, zero API spend. */}
      <span className="block aspect-[16/10] w-full overflow-hidden bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/film/grade-${grade.id}.svg`}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
        />
      </span>
      {selected && (
        <span className="absolute right-2 top-2 grid size-5 place-items-center rounded-full bg-[var(--brand)] text-[var(--brand-ink)]">
          <Check className="size-3" />
        </span>
      )}
      <span className="block px-3 py-2.5">
        <p className="text-[12.5px] font-semibold">{grade.label}</p>
        <p className="mt-0.5 text-[11px] leading-snug text-[var(--faint)]">{grade.hint}</p>
        <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-[var(--sub)]">
          <span className="font-semibold">Best for: </span>
          {grade.useFor}
        </p>
      </span>
    </button>
  );
}
