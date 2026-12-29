"use client";

import { useEffect, useRef, useState } from "react";

// Self-healing <video> for stored media — the counterpart to RefImage.
//
// storeOutput signs the storage object ONCE (7-day TTL) and persists that URL
// into jobs.output_media_url, so every clip goes permanently dead a week after
// it was generated: Supabase answers the stale token with 400 InvalidJWT and
// the element renders as a black box with no error surfaced anywhere. Images
// already recovered via RefImage's onError; videos had no recovery at all,
// which is why older clips appeared broken across the gallery and studios.
//
// On error we mint a fresh URL from /api/sign (ownership-checked server side)
// and retry exactly once — never a retry storm.
export function RefVideo({
  src,
  path,
  jobId,
  className,
  ...rest
}: {
  src: string;
  path?: string;
  jobId?: string;
  className?: string;
} & Omit<React.VideoHTMLAttributes<HTMLVideoElement>, "src" | "onError">) {
  const [current, setCurrent] = useState(src);
  const recovered = useRef(false);
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setCurrent(src);
    recovered.current = false;
  }, [src]);

  async function recover() {
    if (recovered.current || (!path && !jobId)) return;
    recovered.current = true;
    try {
      const r = await fetch("/api/sign", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(path ? { path } : { jobId }),
      });
      if (!r.ok) return;
      const d = await r.json().catch(() => ({}));
      if (d.url) {
        setCurrent(d.url);
        // <video> caches the failed source; force it to re-read the new one.
        requestAnimationFrame(() => ref.current?.load());
      }
    } catch {
      /* offline / transient — leave it, no retry storm */
    }
  }

  return (
    <video
      ref={ref}
      src={current}
      className={className}
      onError={() => void recover()}
      {...rest}
    />
  );
}
