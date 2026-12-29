"use client";

import { Check } from "lucide-react";
import { CAMERA_CATEGORIES, CAMERA_MOVES, type CameraMove } from "@/lib/film/cameras";
import { FilmModal } from "@/components/film/film-modal";

// Camera-movement picker: real cinematography moves, described in plain
// film grammar and directed straight into the compiled shot.
export function CameraModal({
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
      title="Camera movement"
      subtitle="Real cinematography — pick a move and it's directed into the shot."
      onClose={onClose}
    >
      <div className="space-y-6">
        {CAMERA_CATEGORIES.map((cat) => (
          <div key={cat}>
            <p className="hs-overline mb-2.5 text-[var(--faint)]">{cat}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {CAMERA_MOVES.filter((m) => m.category === cat).map((m) => (
                <CameraCard
                  key={m.id}
                  move={m}
                  selected={m.id === value}
                  onPick={() => {
                    onPick(m.id);
                    onClose();
                  }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </FilmModal>
  );
}

function CameraCard({
  move,
  selected,
  onPick,
}: {
  move: CameraMove;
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
      {/* Generated poster (scripts/gen-film-art.ts) — the SVG animates the
          move itself, so the card previews real motion at zero API cost. */}
      <span className="block aspect-[16/10] w-full overflow-hidden bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/film/cam-${move.id}.svg`}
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
        <p className="text-[12.5px] font-semibold">{move.label}</p>
        <p className="mt-0.5 text-[11px] leading-snug text-[var(--faint)]">{move.hint}</p>
      </span>
    </button>
  );
}
