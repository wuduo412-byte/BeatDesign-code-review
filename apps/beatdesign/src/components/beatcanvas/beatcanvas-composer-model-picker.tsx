import { GlassSelect } from '@/components/liquid-glass/glass-select';
import { useModelPriceText } from '@/modules/platform-bridge/model-price';
import type { WorkspaceModelOption } from '@/core/effects/workspace-models';
import { getModelIconPathByModelId } from '@/core/workspace-lib/model-icons';
import { cn } from '@/lib/utils';
import { Sparkles } from 'lucide-react';
import type { RefObject } from 'react';

import {
  composerFieldButtonClassName,
  composerFieldSlotClassName,
} from './beatcanvas-composer-utils';

export const resolveModelPickerOpenStateAfterSelection = (
  tone: 'default' | 'batch'
) => false;

export function BeatCanvasComposerModelPicker({
  activeDraftId,
  containerRef,
  isDraftBusy,
  isOpen,
  modelOptions,
  onDraftModelChange,
  onOpenChange,
  selectedModelLabel,
  ariaLabel,
  selectedModelId,
  tone = 'default',
}: {
  activeDraftId: string;
  containerRef?: RefObject<HTMLDivElement | null>;
  isDraftBusy: boolean;
  isOpen: boolean;
  modelOptions: WorkspaceModelOption[];
  onDraftModelChange: (draftId: string, modelId: string) => void;
  onOpenChange: (nextOpen: boolean) => void;
  selectedModelLabel: string;
  ariaLabel?: string;
  selectedModelId: string | null;
  durationSeconds?: number;
  tone?: 'default' | 'batch';
}) {
  const price = useModelPriceText();
  return <div ref={containerRef} className={cn(composerFieldSlotClassName, 'min-w-0 max-w-full', tone==='batch' && 'lg:max-w-none')}>
    <GlassSelect label={ariaLabel ?? '模型'} disabled={isDraftBusy} open={isOpen}
      onOpenChange={onOpenChange} value={selectedModelId ?? ''} placeholder={selectedModelLabel}
      className={cn(composerFieldButtonClassName,tone==='batch'?'min-h-[44px] w-full':'glass-canvas-model w-fit max-w-full')}
      options={modelOptions.map(model=>{
        const icon=getModelIconPathByModelId(model.id);
        return {value:model.id,label:model.name,disabled:model.available===false,detail:price(model),
          leading:icon?<img alt="" src={icon} className="size-4 shrink-0 rounded bg-white"/>:<Sparkles size={15}/>};
      })} onValueChange={next=>{
        if(next!==selectedModelId)onDraftModelChange(activeDraftId,next);
        onOpenChange(resolveModelPickerOpenStateAfterSelection(tone));
      }}/>
  </div>;
}
