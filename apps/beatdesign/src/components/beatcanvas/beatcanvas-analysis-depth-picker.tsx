import { GlassSelect } from '@/components/liquid-glass/glass-select';
import {composerFieldButtonClassName} from './beatcanvas-composer-utils';
import type { VideoAnalysisDepth } from '@/core/effects/video-analysis';
import type { RefObject } from 'react';
import type { CanvasLabels } from './beatcanvas-front-layer-context';

const ANALYSIS_DEPTHS: VideoAnalysisDepth[] = ['standard', 'deep'];

export function BeatCanvasAnalysisDepthPicker({
  activeDraftId,
  containerRef,
  depth,
  isDraftBusy,
  isOpen,
  labels,
  onDepthChange,
  onOpenChange,
}: {
  activeDraftId: string;
  containerRef?: RefObject<HTMLDivElement | null>;
  depth: VideoAnalysisDepth;
  isDraftBusy: boolean;
  isOpen: boolean;
  labels: CanvasLabels;
  onDepthChange: (draftId: string, depth: VideoAnalysisDepth) => void;
  onOpenChange: (nextOpen: boolean) => void;
}) {
  return <div ref={containerRef}><GlassSelect className={composerFieldButtonClassName} value={depth}
    label={labels.typeLabel} disabled={isDraftBusy} open={isOpen} onOpenChange={onOpenChange}
    options={ANALYSIS_DEPTHS.map(value=>({value,label:value==='deep'?labels.analysisProModelLabel:labels.analysisStandardModelLabel}))}
    onValueChange={next=>onDepthChange(activeDraftId,next as VideoAnalysisDepth)}/></div>;
}
