import { GlassSelect } from '@/components/liquid-glass/glass-select';
import {ImageIcon,ScanSearch,Video} from 'lucide-react';
import {composerFieldButtonClassName} from './beatcanvas-composer-utils';
import type { CanvasGenerationMode } from '@/core/beatcanvas/canvas-types';
import type { RefObject } from 'react';


import type { CanvasLabels } from './beatcanvas-front-layer-context';

const TASK_TYPES: CanvasGenerationMode[] = ['image', 'video', 'analysis'];

export function BeatCanvasComposerTypePicker({
  activeDraftId,
  containerRef,
  isDraftBusy,
  isOpen,
  labels,
  onDraftTaskTypeChange,
  onOpenChange,
  selectedType,
}: {
  activeDraftId: string;
  containerRef?: RefObject<HTMLDivElement | null>;
  isDraftBusy: boolean;
  isOpen: boolean;
  labels: CanvasLabels;
  onDraftTaskTypeChange: (
    draftId: string,
    taskType: CanvasGenerationMode
  ) => void;
  onOpenChange: (nextOpen: boolean) => void;
  selectedType: CanvasGenerationMode;
}) {
  return <div ref={containerRef} className="relative shrink-0">
    <GlassSelect className={composerFieldButtonClassName} value={selectedType} label={labels.typeLabel}
      disabled={isDraftBusy} open={isOpen} onOpenChange={onOpenChange}
      options={TASK_TYPES.map(value=>({value,
        label:value==='image'?labels.imageModeLabel:value==='video'?labels.videoModeLabel:labels.analysisModeLabel,
        leading:value==='image'?<ImageIcon size={14}/>:value==='video'?<Video size={14}/>:<ScanSearch size={14}/>}))}
      onValueChange={value=>onDraftTaskTypeChange(activeDraftId,value as CanvasGenerationMode)}/>
  </div>;
}
