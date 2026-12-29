import { useEffect, useRef, useState } from 'react';

export function WorkbenchGarden({ active }: { active: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const [reduced, setReduced] = useState(true);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const clip = video.current!;
    let onScreen = false;
    const sync = () => setVisible(onScreen && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting && entry.intersectionRatio >= 0.55;
      sync();
    }, { threshold: [0, 0.55] });
    observer.observe(clip);
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      clip.pause();
    };
  }, []);

  useEffect(() => {
    const clip = video.current!;
    if (reduced || !visible || !active || failed) {
      clip.pause();
      return;
    }
    let cancelled = false;
    clip.muted = true;
    if (!clip.hasAttribute('src')) clip.src = '/workbench/garden.mp4';
    void clip.play().catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [active, visible, failed, reduced]);

  return (
    <div aria-hidden="true" className="wb-garden">
      <video
        ref={video}
        muted
        playsInline
        loop
        preload="none"
        disablePictureInPicture
        poster="/workbench/garden.jpg"
        onError={() => setFailed(true)}
        style={{ opacity: failed || reduced ? 0 : 1 }}
      />
    </div>
  );
}
