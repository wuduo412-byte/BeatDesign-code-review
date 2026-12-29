import {CreditEstimate, useCreditEstimate} from '@/components/app/generation-confirmation';
import { GenerationTimeHint } from '@/components/app/generation-time-hint';
import { useModelPriceText } from '@/modules/platform-bridge/model-price';
import {
  ArrowRight,
  ArrowUp,
  Film,
  ImageIcon,
  ImagePlus,
  Loader2,
  ScanSearch,
  Sparkles,
  Video,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  composerCardClassName,
  composerGenerateButtonClassName,
} from '@/components/app/composer-styles';
import { WorkspaceSelect } from '@/components/app/workspace-select';
import { BeatCanvasComposerParameterPicker } from '@/components/beatcanvas/beatcanvas-composer-parameter-picker';
import { normalizeComposerToken } from '@/components/beatcanvas/beatcanvas-composer-utils';
import { useCanvasComposerLabels } from '@/components/beatcanvas/use-canvas-composer-labels';
import type { CanvasGenerationCard } from '@/core/beatcanvas/canvas-types';
import {
  countPromptCharacters,
  getGenerationPromptConstraints,
  truncatePromptToMaxChars,
} from '@/core/effects/validation';
import {
  findWorkspaceModelOption,
  getWorkspaceAspectRatioOptions,
  type WorkspaceModelOption,
} from '@/core/effects/workspace-models';
import { getModelIconPathByModelId } from '@/core/workspace-lib/model-icons';
import type { StudioMedia } from '@/core/studio/studio-runtime';
import type { VideoAnalysisDepth } from '@/core/effects/video-analysis';
import { useTranslations } from '@/core/workspace-lib/shims/next-intl';
import { cn } from '@/lib/utils';

export function StudioComposer({
  draft,
  embedded = false,
  signInHref,
  restoring = false,
  media,
  imageModels,
  videoModels,
  isBusy,
  requiresModelSelection = false,
  onModelPickerOpen,
  waitState,
  promptCharacterLimit,
  takeCount: _takeCount = 0,
  countOptions,
  selectedCount,
  onCountChange,
  analysisDepth,
  analysisFileName,
  onDraftChange,
  onMediaChange,
  onAnalysisDepthChange,
  onAnalysisFileSelect,
  onClearAnalysisFile,
  onGenerate,
  inputIssue, inputSlots,
  referenceUrls = [],
  onRemoveReference,
}: {
  draft: CanvasGenerationCard;
  embedded?: boolean;
  signInHref?: string;
  restoring?: boolean;
  media: StudioMedia;
  imageModels: WorkspaceModelOption[];
  videoModels: WorkspaceModelOption[];
  isBusy: boolean;
  requiresModelSelection?: boolean;
  onModelPickerOpen?: () => void;
  waitState?: import('@/core/effects/project-generations').ProjectGenerationItem['waitState'];
  promptCharacterLimit: number;
  takeCount?: number;
  countOptions: number[];
  selectedCount?: number;
  onCountChange: (count: number) => void;
  analysisDepth: VideoAnalysisDepth;
  analysisFileName: string | null;
  onDraftChange: (next: CanvasGenerationCard) => void;
  onMediaChange: (next: StudioMedia) => void;
  onAnalysisDepthChange: (next: VideoAnalysisDepth) => void;
  onAnalysisFileSelect: (file: File) => void;
  onClearAnalysisFile: () => void;
  onGenerate: () => void;
  inputIssue?: string; inputSlots?: React.ReactNode;
  referenceUrls?: string[];
  onRemoveReference?: (url: string) => void;
}) {
  const labels = useCanvasComposerLabels();
  const modelPrice = useModelPriceText();
  const t = useTranslations('AppShell.studio.analysis');
  const studioT = useTranslations('AppShell.studio');
  const analysisFileInputRef = useRef<HTMLInputElement | null>(null);
  const parameterPickerRef = useRef<HTMLDivElement | null>(null);
  const [isParameterOpen, setIsParameterOpen] = useState(false);
  useEffect(() => {
    if (!isParameterOpen) return;
    function outside(e: PointerEvent) {
      if(e.target instanceof Element && e.target.closest('[data-glass-popup]')) return;
      if (!parameterPickerRef.current?.contains(e.target as Node)) setIsParameterOpen(false);
    }
    function escape(e: KeyboardEvent) { if (e.key === 'Escape' && !document.querySelector('.glass-picker:not([data-ending-style])')) setIsParameterOpen(false); }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [isParameterOpen]);
  const isAnalysis = media === 'analysis';
  const models = media === 'video' ? videoModels : imageModels;
  const selectedModel =
    requiresModelSelection ? null : findWorkspaceModelOption(models, draft.modelId) ?? models[0] ?? null;
  const estimate = useCreditEstimate(selectedModel && !isAnalysis ? draft : null,selectedCount,selectedModel?.creditPrice?.amount);
  const promptRequired = getGenerationPromptConstraints({
    modelId: isAnalysis ? 'video-analysis' : selectedModel?.id,
  }).required;
  const selectedModeOptions = selectedModel?.modeOptions ?? [];
  const selectedVariantOptions = selectedModel?.variantOptions ?? [];
  const selectedQualityOptions = selectedModel?.qualityOptions ?? [];
  const selectedDurationOptions =
    media === 'video' ? (selectedModel?.supportedDurations ?? []) : [];
  const selectedLanguageOptions = selectedModel?.supportedLanguages ?? [];
  const selectedAspectRatioOptions = useMemo(
    () =>
      getWorkspaceAspectRatioOptions({
        model: selectedModel,
        hasImageReferences: referenceUrls.length > 0,
      }),
    [referenceUrls.length, selectedModel]
  );
  const selectedOutputQualities = selectedModel?.supportedOutputQualities ?? [];
  const selectedCharacterOrientationOptions =
    selectedModel?.characterOrientationOptions ?? [];
  const selectedBackgroundSourceOptions =
    selectedModel?.backgroundSourceOptions ?? [];
  const visibleParameterSummaryTokens = [
    ...(selectedOutputQualities.length > 0
      ? [draft.outputQuality.toUpperCase()]
      : []),
    ...(selectedAspectRatioOptions.length > 0
      ? [normalizeComposerToken(draft.aspectRatio, labels)]
      : []),
    ...(selectedDurationOptions.length > 0 ? [draft.duration] : []),
    ...(selectedModeOptions.length > 1
      ? [normalizeComposerToken(draft.mode, labels)]
      : []),
    ...(selectedVariantOptions.length > 1
      ? [normalizeComposerToken(draft.variant, labels)]
      : []),
    ...(selectedQualityOptions.length > 1
      ? [normalizeComposerToken(draft.quality, labels)]
      : []),
  ];
  const promptCharacterCount = countPromptCharacters(draft.prompt);
  const timeT = useTranslations('AppShell.generationTime');
  const primaryButtonLabel = isBusy
    ? isAnalysis
      ? t('analyzing')
      : timeT(waitState ?? 'submitting')
    : isAnalysis
      ? t('analyze')
      : labels.generateLabel;
  const analysisModelOptions = [
    {
      value: 'standard',
      label: t('standardModel'),
      modelId: 'video-analysis-standard',
    },
    {
      value: 'deep',
      label: t('proModel'),
      modelId: 'video-analysis-pro',
    },
  ].map((option) => ({
    value: option.value,
    label: option.label,
    leading: (
      <span className="grid size-4 shrink-0 place-items-center rounded-[4px] bg-white/90 ring-1 ring-black/10">
        <img
          src={getModelIconPathByModelId(option.modelId) || '/logo.png'}
          alt=""
          className="size-3 rounded-[2px]"
        />
      </span>
    ),
  }));

  useEffect(() => {
    if (
      isAnalysis ||
      selectedAspectRatioOptions.length === 0 ||
      selectedAspectRatioOptions.includes(draft.aspectRatio)
    ) {
      return;
    }
    onDraftChange({
      ...draft,
      aspectRatio:
        selectedModel?.defaultAspectRatio ?? selectedAspectRatioOptions[0],
    });
  }, [
    draft,
    isAnalysis,
    onDraftChange,
    selectedAspectRatioOptions,
    selectedModel?.defaultAspectRatio,
  ]);

  return (
    <div className={embedded ? "wb-composer"  : "absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-[#09090a] via-[#09090a]/96 to-transparent px-3 pb-3 pt-12 sm:px-6 sm:pb-5 sm:pt-14"}>
      <div
        className={cn(
          'mx-auto w-full max-w-[1138px] p-2.5 sm:p-3.5',
          composerCardClassName
        )}
        data-beatapi-composer=""
      >
        {inputSlots}
        {!embedded && media !== "image" && referenceUrls.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-2">
            {referenceUrls.map((url) => (
              <button data-glass-action="icon"
                key={url}
                type="button"
                onClick={() => onRemoveReference?.(url)}
                className="size-9 overflow-hidden rounded-[10px] border border-white/[0.1]"
              >
                <img src={url} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        ) : null}
        <div className="relative">
          <button data-glass-action="frost"
            type="button"
            hidden={embedded || media === "image" || (media === "video" && Boolean(selectedModel?.inputRoles))}
            aria-label={isAnalysis ? t('uploadVideo') : labels.uploadImageLabel}
            title={isAnalysis ? t('uploadVideo') : t('referenceUploadSoon')}
            onClick={() => {
              if (isAnalysis) analysisFileInputRef.current?.click();
            }}
            className="absolute left-0 top-0 z-10 flex size-9 rotate-[-5deg] items-center justify-center rounded-[10px] border border-dashed border-white/[0.13] bg-white/[0.03] text-[var(--beat-text-2)] shadow-[0_8px_20px_rgba(0,0,0,0.24)] transition hover:border-white/25 hover:bg-white/[0.06]"
          >
            {isAnalysis ? (
              <Video className="size-3.5" />
            ) : (
              <ImagePlus className="size-3.5" />
            )}
          </button>
          <input
            ref={analysisFileInputRef}
            type="file"
            accept=".mp4,.mov,video/mp4,video/quicktime"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onAnalysisFileSelect(file);
              event.currentTarget.value = '';
            }}
          />
          <textarea
            value={draft.prompt}
            onChange={(event) =>
              onDraftChange({
                ...draft,
                prompt: truncatePromptToMaxChars(
                  event.target.value,
                  promptCharacterLimit
                ),
              })
            }
            aria-label={embedded ? '画面描述' : undefined}
            placeholder={
              embedded ? '描述你的想法、主体、光线或镜头运动…' :
              isAnalysis
                ? t('promptPlaceholder')
                : media === 'video'
                ? labels.videoPromptPlaceholder
                : labels.imagePromptPlaceholder
            }
            disabled={isBusy || restoring}
            className="h-[80px] min-h-[80px] w-full resize-none bg-transparent py-2 pl-[52px] pr-3 text-[14px] leading-6 text-[var(--beat-text-1)] outline-none placeholder:text-white/35 sm:h-[92px] sm:min-h-[92px] sm:pl-[56px] sm:pr-16 sm:text-[15px]"
          />
        </div>

        <div className={embedded ? 'wb-toolbar' : 'mt-1.5 flex flex-col gap-2 md:flex-row md:items-center md:justify-between'}>
          <div className={embedded ? 'wb-tools' : 'flex min-w-0 flex-1 flex-wrap items-center gap-1.5'}>
            {embedded ? <div role="group" aria-label="生成类型" className="wb-segments">
              <button data-glass-action="segment" type="button" disabled={isBusy || restoring} aria-pressed={media === 'image'}
                onClick={() => { if (media !== 'image') onMediaChange('image'); }}>
                <ImageIcon size={18}/>图片生成
              </button>
              <button data-glass-action="segment" type="button" disabled={isBusy || restoring} aria-pressed={media === 'video'}
                onClick={() => { if (media !== 'video') onMediaChange('video'); }}>
                <Film size={18}/>视频生成
              </button>
            </div> : <WorkspaceSelect
              ariaLabel={studioT('messages.mediaTypeLabel')}
              triggerClassName="min-w-[96px]"
              value={media}
              options={[
                {
                  value: 'image',
                  label: labels.imageModeLabel,
                  leading: (
                    <ImageIcon className="size-3.5 shrink-0 text-[var(--beat-text-2)]" />
                  ),
                },
                {
                  value: 'video',
                  label: labels.videoModeLabel,
                  leading: (
                    <Film className="size-3.5 shrink-0 text-[var(--beat-text-2)]" />
                  ),
                },
                ...(!embedded ? [{
                  value: 'analysis' as const,
                  label: t('modeLabel'),
                  leading: <ScanSearch className="size-3.5 shrink-0 text-[var(--beat-text-2)]" />,
                }] : []),
              ]}
              onChange={(type) =>
                onMediaChange(
                  type === 'analysis' ? 'analysis' : type === 'video' ? 'video' : 'image'
                )
              }
            />}
            {signInHref ? null : isAnalysis ? (
              <>
                <WorkspaceSelect
                  ariaLabel={t('modelLabel')}
                  triggerClassName="w-fit max-w-full"
                  value={analysisDepth}
                  options={analysisModelOptions}
                  onChange={(value) =>
                    onAnalysisDepthChange(value === 'deep' ? 'deep' : 'standard')
                  }
                />
                {analysisFileName ? (
                  <button data-glass-action="icon"
                    type="button"
                    onClick={onClearAnalysisFile}
                    className="max-w-[220px] truncate rounded-full border border-white/[0.09] bg-white/[0.035] px-2.5 py-1 text-[11px] text-[var(--beat-text-2)]"
                    title={t('removeVideo')}
                  >
                    {analysisFileName}
                  </button>
                ) : null}
              </>
            ) : (
            <WorkspaceSelect
              ariaLabel={studioT('messages.modelPickerLabel')}
              triggerClassName="w-fit max-w-full"
              value={selectedModel?.id || ''}
              placeholder={studioT('messages.modelPickerLabel')}
              disabled={isBusy || restoring}
              onOpen={onModelPickerOpen}
              options={models.map((model) => ({
                value: model.id,
                label: model.name,
                detail: modelPrice(model),
                leading: (
                  <span className="grid size-4 shrink-0 place-items-center rounded-[4px] bg-white/90 ring-1 ring-black/10">
                    <img
                      src={getModelIconPathByModelId(model.id) || '/logo.png'}
                      alt=""
                      className="size-3 rounded-[2px]"
                    />
                  </span>
                ),
              }))}
              onChange={(modelId) => onDraftChange({ ...draft, modelId })}
              leadingIcon={
                <Sparkles className="size-3.5 shrink-0 text-[var(--beat-text-2)]" />
              }
            />
            )}

            {!isAnalysis && countOptions.length > 0 && (
              <WorkspaceSelect
                ariaLabel={studioT('messages.imageCount')}
                value={String(selectedCount)}
                options={countOptions.map((count) => ({ value: String(count), label: String(count) }))}
                onChange={(value) => onCountChange(Number(value))}
                disabled={isBusy || countOptions.length === 1}
              />
            )}
            {!isAnalysis && visibleParameterSummaryTokens.length > 0 ? (
              <BeatCanvasComposerParameterPicker
                activeDraftCard={draft}
                containerRef={parameterPickerRef}
                isDraftBusy={isBusy}
                isOpen={isParameterOpen}
                labels={labels}
                onDraftAspectRatioChange={(_draftId, aspectRatio) =>
                  onDraftChange({ ...draft, aspectRatio })
                }
                onDraftBackgroundSourceChange={(_draftId, backgroundSource) =>
                  onDraftChange({ ...draft, backgroundSource })
                }
                onDraftCharacterOrientationChange={(
                  _draftId,
                  characterOrientation
                ) => onDraftChange({ ...draft, characterOrientation })}
                onDraftDurationChange={(_draftId, duration) =>
                  onDraftChange({ ...draft, duration })
                }
                onDraftLanguageChange={(_draftId, language) =>
                  onDraftChange({ ...draft, language })
                }
                onDraftModeChange={(_draftId, mode) =>
                  onDraftChange({ ...draft, mode })
                }
                onDraftOutputQualityChange={(_draftId, outputQuality) =>
                  onDraftChange({ ...draft, outputQuality })
                }
                onDraftQualityChange={(_draftId, quality) =>
                  onDraftChange({ ...draft, quality })
                }
                onDraftVariantChange={(_draftId, variant) =>
                  onDraftChange({ ...draft, variant })
                }
                onOpenChange={setIsParameterOpen}
                parameterSummaryLabel={labels.parameterLabel}
                parameterLimits={selectedModel?.parameterLimits}
                selectedAspectRatioOptions={selectedAspectRatioOptions}
                selectedBackgroundSourceOptions={
                  selectedBackgroundSourceOptions
                }
                selectedCharacterOrientationOptions={
                  selectedCharacterOrientationOptions
                }
                selectedDurationOptions={selectedDurationOptions}
                selectedLanguageOptions={selectedLanguageOptions}
                selectedModeOptions={selectedModeOptions}
                selectedOutputQualities={selectedOutputQualities}
                selectedQualityOptions={selectedQualityOptions}
                selectedVariantOptions={selectedVariantOptions}
                visibleParameterSummaryTokens={visibleParameterSummaryTokens}
              />
            ) : null}
          </div>

          <div className={embedded ? 'wb-submit' : 'flex flex-wrap items-center justify-end gap-2'}>
            {selectedModel && !isAnalysis && <CreditEstimate credits={estimate}/>}
            {!embedded && <span
              className={cn(
                'text-[10px] font-medium tabular-nums',
                promptCharacterCount >= promptCharacterLimit
                  ? 'text-[var(--beatcanvas-warning)]'
                  : 'text-[var(--beat-text-3)]'
              )}
            >
              {promptCharacterCount}/{promptCharacterLimit}
            </span>}
            {signInHref ? <a data-glass-action="solid" href={signInHref} className="wb-primary">登录后生成 <ArrowRight size={18}/></a> : <button data-glass-action="generate"
              type="button"
              onClick={onGenerate}
              disabled={
                isBusy || restoring ||
                (promptRequired && !draft.prompt.trim()) ||
                (Boolean(inputIssue) || (selectedModel?.requiresImageInput && !selectedModel.inputRoles && referenceUrls.length === 0)) ||
                (isAnalysis ? !analysisFileName : !selectedModel)
              }
              className={cn(
                embedded ? 'wb-primary wb-generate' : composerGenerateButtonClassName
              )}
              aria-label={primaryButtonLabel}
            >
              {embedded && (isBusy ? primaryButtonLabel : '生成')}
              {isBusy ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                embedded ? <ArrowRight size={19} /> : <ArrowUp className="size-3.5" />
              )}
            </button>}
          </div>
        </div>
      </div>
      {isBusy && <GenerationTimeHint state={waitState} seconds={isAnalysis ? undefined : selectedModel?.estimatedSeconds}
        onHistory={embedded ? () => document.getElementById('generation-history')?.focus() : undefined}
      />}
    </div>
  );
}
