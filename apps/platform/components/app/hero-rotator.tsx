"use client";

import { useEffect, useRef, useState } from "react";

// Landing hero background: the showcase clips crossfade in a slow loop —
// no poster-to-video flash, both layers stay mounted and iterate forever.
const CLIPS = [
  "/showcase/clip-d.mp4",
  "/showcase/clip-a.mp4",
  "/showcase/clip-b.mp4",
  "/showcase/clip-c.mp4",
];
const HOLD_MS = 9000;

export function HeroRotator() {
  const [front, setFront] = useState(0); // index into CLIPS shown on the A layer
  const [aOnTop, setAOnTop] = useState(true);
  const next = (front + 1) % CLIPS.length;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    timer.current = setTimeout(() => {
      setAOnTop((t) => !t);
      // After the fade completes, advance so the hidden layer preloads the
      // clip after next.
      setTimeout(() => setFront((f) => (f + 1) % CLIPS.length), 1100);
    }, HOLD_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [front]);

  const layerA = aOnTop ? CLIPS[front] : CLIPS[next];
  const layerB = aOnTop ? CLIPS[next] : CLIPS[front];

  return (
    <>
      <video
        key={`a-${layerA}`}
        src={layerA}
        muted
        loop
        autoPlay
        playsInline
        preload="auto"
        className={
          "absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 " +
          (aOnTop ? "opacity-100" : "opacity-0")
        }
      />
      <video
        key={`b-${layerB}`}
        src={layerB}
        muted
        loop
        autoPlay
        playsInline
        preload="auto"
        className={
          "absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 " +
          (aOnTop ? "opacity-0" : "opacity-100")
        }
      />
    </>
  );
}
