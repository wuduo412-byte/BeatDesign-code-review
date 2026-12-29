"use client";

import { useEffect, useRef, useState } from "react";
import { thumbUrl } from "@/lib/media";

// Self-healing thumbnail for stored media. Signed preview URLs expire (uploads
// after 24h, outputs after 7 days), so a persisted `src` (draft, element,
// history) can 404 and render as a broken-image icon after a refresh. When the
// image fails AND we hold the object's `path` or `jobId`, we mint a fresh URL
// via /api/sign and retry once. Without a path/jobId there's nothing to
// recover, so it degrades to a normal <img>.
//
// Drop-in for `<img>` at persisted-ref thumbnail sites.
export function RefImage({
  src,
  path,
  jobId,
  alt = "",
  className,
  full = false,
  ...rest
}: {
  src: string;
  path?: string;
  jobId?: string;
  alt?: string;
  className?: string;
  /** Render the original instead of the WebP thumbnail (lightbox / download). */
  full?: boolean;
} & Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src" | "onError">) {
  const view = (u: string) => (full ? u : thumbUrl(u));
  const [current, setCurrent] = useState(() => view(src));
  const recovered = useRef(false);

  // A new src (e.g. model/ref swap) resets the recovery guard.
  useEffect(() => {
    setCurrent(view(src));
    recovered.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, full]);

  async function recover() {
    if (recovered.current || (!path && !jobId)) return;
    recovered.current = true; // one attempt — avoid an error/refetch loop
    try {
      const r = await fetch("/api/sign", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(path ? { path } : { jobId }),
      });
      if (!r.ok) return;
      const d = await r.json();
      if (d.url) setCurrent(view(d.url));
    } catch {
      /* offline / transient — leave the broken image, no retry storm */
    }
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={current}
      alt={alt}
      className={className}
      // Grids render many of these at once — defer offscreen work so the
      // visible rows paint immediately instead of competing for connections.
      loading={full ? "eager" : "lazy"}
      decoding="async"
      onError={() => void recover()}
      {...rest}
    />
  );
}
