import { NodeResizer } from '@xyflow/react';
import { useCallback, useRef } from 'react';

export function MediaNodeResizer({ selected }: { selected: boolean }) {
  const checkpointRecorded = useRef(false);

  const startResize = useCallback(() => {
    checkpointRecorded.current = false;
  }, []);

  const recordResize = useCallback(() => {
    if (checkpointRecorded.current) return;
    checkpointRecorded.current = true;
    window.dispatchEvent(new Event('beatcanvas:resize-start'));
  }, []);

  return (
    <NodeResizer
      keepAspectRatio
      onResizeStart={startResize}
      onResize={recordResize}
      minWidth={48}
      minHeight={48}
      lineClassName={selected ? '!border-[var(--beat-graph)]' : 'opacity-0'}
      lineStyle={{ pointerEvents: 'none' }}
      handleClassName={`nopan z-10 !size-2.5 !border-[var(--beat-graph)] !bg-[var(--beat-surface)] ${selected ? '' : 'opacity-0 hover:opacity-100 active:opacity-100'}`}
    />
  );
}
