import type { BeatCanvasFlowEdge } from './react-flow/beatcanvas-react-flow-types';

// Animate disposable visuals only. The actual deletion is synchronous, so
// rapid delete/undo never races a timer or creates an extra undo checkpoint.
export function fadeRemovedNodes(root: HTMLElement, ids: string[], edges: BeatCanvasFlowEdge[], edgesOnly = false) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const removed = new Set(ids);
  const targets = new Set([
    ...ids.map(id => root.querySelector<HTMLElement>('.react-flow__node[data-id="' + CSS.escape(id) + '"]')),
    ...edges
      .filter((e) => edgesOnly || removed.has(e.source) || removed.has(e.target))
      .map(
        (e) =>
          root.querySelector<SVGGElement>('.react-flow__edge[data-id="' + CSS.escape(e.id) + '"]')
            ?.ownerSVGElement,
      ),
  ]);
  for (const target of targets) {
    if (!target?.parentElement || !target.animate) continue;
    const ghost = target.cloneNode(true) as HTMLElement | SVGSVGElement;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('inert', '');
    ghost.setAttribute('data-canvas-exit', '');
    ghost.querySelectorAll<HTMLElement>('*').forEach(el => el.style.pointerEvents='none');
    // Cloning a video element would reload the media and flash a blank frame.
    const videos = target.querySelectorAll('video');
    ghost.querySelectorAll('video').forEach((copy, i) => {
      const video = videos[i];
      const frame = document.createElement('canvas');
      frame.style.cssText = copy.style.cssText;
      frame.className = copy.className;
      if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
        frame.width = Math.min(video.videoWidth, 960);
        frame.height = Math.max(1, Math.round(frame.width * video.videoHeight / video.videoWidth));
        frame.getContext('2d')?.drawImage(video, 0, 0, frame.width, frame.height);
      }
      copy.replaceWith(frame);
    });
    ghost.style.pointerEvents = 'none';
    ghost.removeAttribute('data-id');
    ghost.querySelectorAll('[data-id],[id]').forEach((el) => {
      el.removeAttribute('data-id');
      el.removeAttribute('id');
    });
    target.parentElement.append(ghost);
    const fade = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, easing: 'ease-out' });
    fade.onfinish = fade.oncancel = () => ghost.remove();
  }
}
