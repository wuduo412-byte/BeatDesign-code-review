import { GlassSelect, RatioMark } from '@/components/liquid-glass/glass-select';
import type {
  WorkspaceAspectRatio,
  WorkspaceBackgroundSource,
  WorkspaceCharacterOrientation,
  WorkspaceDuration,
  WorkspaceLanguage,
  WorkspaceModelMode,
  WorkspaceModelVariant,
  WorkspaceOutputQuality,
  WorkspaceQualityOption,
} from '@/core/effects/workspace-models';
import { cn } from '@/lib/utils';
import type { CanvasGenerationCard } from '@/core/beatcanvas/canvas-types';
import { ChevronDown } from 'lucide-react';
import type { RefObject } from 'react';

import {
  composerFieldButtonClassName,
  composerFieldSlotClassName,
  composerFloatingPanelClassName,
  composerSectionLabelClassName,
  normalizeComposerToken,
  stopComposerEvent,
} from './beatcanvas-composer-utils';
import type { StudioParameterLimits } from '@/modules/platform-bridge/studio-catalog';
import type { CanvasLabels } from './beatcanvas-front-layer-context';

export const commitComposerParameterSelection = ({
  applyChange,
  onOpenChange,
}: {
  applyChange: () => void;
  onOpenChange: (nextOpen: boolean) => void;
}) => {
  applyChange();
  onOpenChange(false);
};

export function BeatCanvasComposerParameterPicker({
  modePicker,
  activeDraftCard,
  containerRef,
  isDraftBusy,
  isOpen,
  labels,
  onDraftAspectRatioChange,
  onDraftBackgroundSourceChange,
  onDraftCharacterOrientationChange,
  onDraftDurationChange,
  onDraftLanguageChange,
  onDraftModeChange,
  onDraftOutputQualityChange,
  onDraftQualityChange,
  onDraftVariantChange,
  onOpenChange,
  parameterSummaryLabel,
  parameterLimits,
  selectedAspectRatioOptions,
  selectedBackgroundSourceOptions,
  selectedCharacterOrientationOptions,
  selectedDurationOptions,
  selectedLanguageOptions,
  selectedModeOptions,
  selectedOutputQualities,
  selectedQualityOptions,
  selectedVariantOptions,
  tone = 'default',
  visibleParameterSummaryTokens,
}: {
  modePicker?: React.ReactNode;
  activeDraftCard: CanvasGenerationCard;
  containerRef?: RefObject<HTMLDivElement | null>;
  isDraftBusy: boolean;
  isOpen: boolean;
  labels: CanvasLabels;
  onDraftAspectRatioChange: (
    draftId: string,
    aspectRatio: WorkspaceAspectRatio
  ) => void;
  onDraftBackgroundSourceChange: (
    draftId: string,
    backgroundSource: WorkspaceBackgroundSource
  ) => void;
  onDraftCharacterOrientationChange: (
    draftId: string,
    characterOrientation: WorkspaceCharacterOrientation
  ) => void;
  onDraftDurationChange: (draftId: string, duration: WorkspaceDuration) => void;
  onDraftLanguageChange: (draftId: string, language: WorkspaceLanguage) => void;
  onDraftModeChange: (draftId: string, mode: WorkspaceModelMode) => void;
  onDraftOutputQualityChange: (
    draftId: string,
    quality: WorkspaceOutputQuality
  ) => void;
  onDraftQualityChange: (
    draftId: string,
    quality: WorkspaceQualityOption
  ) => void;
  onDraftVariantChange: (
    draftId: string,
    variant: WorkspaceModelVariant
  ) => void;
  onOpenChange: (nextOpen: boolean) => void;
  parameterSummaryLabel: string;
  parameterLimits?: StudioParameterLimits;
  selectedAspectRatioOptions: WorkspaceAspectRatio[];
  selectedBackgroundSourceOptions: WorkspaceBackgroundSource[];
  selectedCharacterOrientationOptions: WorkspaceCharacterOrientation[];
  selectedDurationOptions: WorkspaceDuration[];
  selectedLanguageOptions: WorkspaceLanguage[];
  selectedModeOptions: WorkspaceModelMode[];
  selectedOutputQualities: WorkspaceOutputQuality[];
  selectedQualityOptions: WorkspaceQualityOption[];
  selectedVariantOptions: WorkspaceModelVariant[];
  tone?: 'default' | 'batch';
  visibleParameterSummaryTokens: string[];
}) {
  const isBatchTone = tone === 'batch';
  const commitSelection = (applyChange: () => void) =>
    commitComposerParameterSelection({ applyChange, onOpenChange });

  return (
    <div
      ref={containerRef}
      className={cn(
        isBatchTone
          ? cn(composerFieldSlotClassName, 'lg:max-w-none')
          : 'relative w-fit min-w-0 max-w-[min(240px,100%)] flex-none'
      )}
    >
      <button
        type="button"
        disabled={isDraftBusy}
        data-glass-action="menu" aria-expanded={isOpen}
        title={parameterSummaryLabel}
        onClick={() => {
          onOpenChange(!isOpen);
        }}
        onPointerDownCapture={stopComposerEvent}
        className={cn(
          composerFieldButtonClassName,
          isBatchTone
            ? 'min-h-[44px] w-full rounded-none border-0 bg-transparent px-0 py-0 hover:bg-transparent'
            : 'w-fit max-w-full'
        )}
      >
        <span
          className={cn(
            'flex min-w-0 items-center gap-2 overflow-hidden',
            isBatchTone ? 'text-white' : 'text-white'
          )}
        >
          {visibleParameterSummaryTokens.map((token, index) => (
            <span key={`${token}-${index}`} className="contents">
              {!isBatchTone && index > 0 ? (
                <span className="shrink-0 text-white/35">·</span>
              ) : null}
              {isBatchTone && index > 0 ? (
                <span className="shrink-0 text-white/45">·</span>
              ) : null}
              <span
                className={cn(
                  'inline-flex items-center gap-1 min-w-0',
                  isBatchTone
                    ? 'text-[18px] font-semibold tracking-[-0.04em] text-white'
                    : 'text-[12px] font-medium',
                  index === visibleParameterSummaryTokens.length - 1
                    ? 'truncate'
                    : 'shrink-0'
                )}
              >
                <RatioMark value={token}/>{token}
              </span>
            </span>
          ))}
        </span>
        <ChevronDown
          className={cn(
            'pointer-events-none size-3.5 shrink-0 transition-transform duration-200',
            isBatchTone ? 'text-[var(--beat-text-2)]' : 'text-white/45',
            isOpen ? 'rotate-180' : ''
          )}
        />
      </button>

      {isOpen ? (
        <div
          className={cn(
            composerFloatingPanelClassName,
            'right-0 w-[min(360px,calc(100vw-48px))]'
          )}
          onPointerDownCapture={stopComposerEvent}
        >
          <div className="space-y-3">
            {modePicker}
            {selectedOutputQualities.length > 0 ? (
              <section className="space-y-1.5">
                <p className={composerSectionLabelClassName}>
                  {labels.outputQualityLabel}
                </p>
                <GlassSelect className="w-full px-3 py-2 text-sm" label={labels.outputQualityLabel}
                  value={activeDraftCard.outputQuality ?? ""} disabled={isDraftBusy || (!!parameterLimits?.resolution && selectedOutputQualities.length === 1)}
                  options={selectedOutputQualities.map(item=>({value:item,label:item.toUpperCase()}))}
                  onValueChange={next=>commitSelection(()=>onDraftOutputQualityChange(activeDraftCard.id,next as (typeof selectedOutputQualities)[number]))}/>
              </section>
            ) : null}

            {selectedAspectRatioOptions.length > 0 ? (
              <section className="space-y-1.5">
                <p className={composerSectionLabelClassName}>
                  {labels.aspectRatioLabel}
                </p>
                <GlassSelect className="w-full px-3 py-2 text-sm" label={labels.aspectRatioLabel}
                  value={activeDraftCard.aspectRatio ?? ""} disabled={isDraftBusy || (!!parameterLimits?.aspect_ratio && selectedAspectRatioOptions.length === 1)}
                  options={selectedAspectRatioOptions.map(item=>({value:item,label:normalizeComposerToken(item, labels)}))}
                  onValueChange={next=>commitSelection(()=>onDraftAspectRatioChange(activeDraftCard.id,next as (typeof selectedAspectRatioOptions)[number]))}/>
              </section>
            ) : null}

            {selectedDurationOptions.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className={composerSectionLabelClassName}>{labels.durationLabel}</span>
                  <output className="tabular-nums">{parseInt(activeDraftCard.duration,10)} 秒</output>
                </div>
                {selectedDurationOptions.length > 1 && <>
                  <input aria-label="视频时长" type="range" min={0} max={selectedDurationOptions.length-1} step={1}
                    className="block w-full cursor-pointer accent-[var(--beat-accent)]"
                    disabled={isDraftBusy} value={Math.max(0,selectedDurationOptions.indexOf(activeDraftCard.duration))}
                    aria-valuetext={parseInt(activeDraftCard.duration,10)+' 秒'}
                    onChange={e=>onDraftDurationChange(activeDraftCard.id, selectedDurationOptions[e.currentTarget.valueAsNumber])}/>
                  <div className="flex justify-between text-xs text-white/60">
                    <span>{parseInt(selectedDurationOptions[0],10)} 秒</span>
                    <span>{parseInt(selectedDurationOptions[selectedDurationOptions.length-1],10)} 秒</span>
                  </div>
                </>}
              </section>
            )}

            {selectedCharacterOrientationOptions.length > 0 ? (
              <section className="space-y-1.5">
                <p className={composerSectionLabelClassName}>
                  {labels.characterOrientationLabel}
                </p>
                <GlassSelect className="w-full px-3 py-2 text-sm" label={labels.characterOrientationLabel}
                  value={activeDraftCard.characterOrientation ?? ""} disabled={isDraftBusy}
                  options={selectedCharacterOrientationOptions.map(item=>({value:item,label:normalizeComposerToken(item, labels)}))}
                  onValueChange={next=>commitSelection(()=>onDraftCharacterOrientationChange(activeDraftCard.id,next as (typeof selectedCharacterOrientationOptions)[number]))}/>
              </section>
            ) : null}

            {selectedBackgroundSourceOptions.length > 0 ? (
              <section className="space-y-1.5">
                <p className={composerSectionLabelClassName}>
                  {labels.backgroundSourceLabel}
                </p>
                <GlassSelect className="w-full px-3 py-2 text-sm" label={labels.backgroundSourceLabel}
                  value={activeDraftCard.backgroundSource ?? ""} disabled={isDraftBusy}
                  options={selectedBackgroundSourceOptions.map(item=>({value:item,label:normalizeComposerToken(item, labels)}))}
                  onValueChange={next=>commitSelection(()=>onDraftBackgroundSourceChange(activeDraftCard.id,next as (typeof selectedBackgroundSourceOptions)[number]))}/>
              </section>
            ) : null}

            {selectedLanguageOptions.length > 0 ? (
              <section className="space-y-1.5">
                <p className={composerSectionLabelClassName}>
                  {labels.languageLabel}
                </p>
                <GlassSelect className="w-full px-3 py-2 text-sm" label={labels.languageLabel}
                  value={activeDraftCard.language ?? ""} disabled={isDraftBusy}
                  options={selectedLanguageOptions.map(item=>({value:item,label:normalizeComposerToken(item, labels)}))}
                  onValueChange={next=>commitSelection(()=>onDraftLanguageChange(activeDraftCard.id,next as (typeof selectedLanguageOptions)[number]))}/>
              </section>
            ) : null}

            {selectedModeOptions.length > 1 ? (
              <section className="space-y-1.5">
                <p className={composerSectionLabelClassName}>
                  {labels.modeOptionLabel}
                </p>
                <GlassSelect className="w-full px-3 py-2 text-sm" label={labels.modeOptionLabel}
                  value={activeDraftCard.mode ?? ""} disabled={isDraftBusy}
                  options={selectedModeOptions.map(item=>({value:item,label:normalizeComposerToken(item, labels)}))}
                  onValueChange={next=>commitSelection(()=>onDraftModeChange(activeDraftCard.id,next as (typeof selectedModeOptions)[number]))}/>
              </section>
            ) : null}

            {selectedVariantOptions.length > 1 ? (
              <section className="space-y-1.5">
                <p className={composerSectionLabelClassName}>
                  {labels.variantOptionLabel}
                </p>
                <GlassSelect className="w-full px-3 py-2 text-sm" label={labels.variantOptionLabel}
                  value={activeDraftCard.variant ?? ""} disabled={isDraftBusy}
                  options={selectedVariantOptions.map(item=>({value:item,label:normalizeComposerToken(item, labels)}))}
                  onValueChange={next=>commitSelection(()=>onDraftVariantChange(activeDraftCard.id,next as (typeof selectedVariantOptions)[number]))}/>
              </section>
            ) : null}

            {selectedQualityOptions.length > 1 ? (
              <section className="space-y-1.5">
                <p className={composerSectionLabelClassName}>
                  {labels.qualityOptionLabel}
                </p>
                <GlassSelect className="w-full px-3 py-2 text-sm" label={labels.qualityOptionLabel}
                  value={activeDraftCard.quality ?? ""} disabled={isDraftBusy}
                  options={selectedQualityOptions.map(item=>({value:item,label:normalizeComposerToken(item, labels)}))}
                  onValueChange={next=>commitSelection(()=>onDraftQualityChange(activeDraftCard.id,next as (typeof selectedQualityOptions)[number]))}/>
              </section>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
