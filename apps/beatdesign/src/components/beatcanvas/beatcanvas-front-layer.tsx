import { GlassField } from "@/components/liquid-glass/glass-select";
import { toast } from 'sonner';
import {useQuickImageDraft} from './use-quick-image-draft';
import { Download, Eye, Info, Trash2 } from 'lucide-react';
import { isCanvasImageSource } from '@/core/beatcanvas/canvas-types';
import {resolveVideoInput,videoModes,type VideoInput,type VideoFrameSlot} from '@/core/beatcanvas/frame-mentions';
import { useQueryClient } from '@tanstack/react-query';
import { platformAccountKey } from '@/modules/platform-bridge/use-studio-catalog';
import {
  countPromptCharacters,
  getGenerationPromptConstraints,
  getGenerationPromptMaxChars,
  truncatePromptToMaxChars,
} from '@/core/effects/validation';
import { VIDEO_ANALYSIS_MODEL_ID } from '@/core/effects/video-analysis';
import {
  findWorkspaceModelOption,
  getWorkspaceAspectRatioOptions,
} from '@/core/effects/workspace-models';
import { cn } from '@/lib/utils';
import { StudioStartHere } from '@/components/studio/studio-start-here';
import {
  getDraftReferencePickerOptions,
  isDraftBusyStatus,
  resolveReferenceDrivenDraftAspectRatio,
} from '@/core/beatcanvas/composer';
import { buildCanvasReferenceMentions } from '@/core/beatcanvas/reference-mentions';

import {
  listGenerationOutputsForDraft,
  resolvePinnedGenerationOutputId,
} from '@/core/beatcanvas/generation-history';
import {
  EyeOff,
  Focus,
  Magnet,
  Minus,
  MousePointer2,
  Plus,
  Redo2,
  Undo2,
} from 'lucide-react';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  useCanvasEngine,
  useCanvasEngineValue,
} from './canvas-engine/canvas-engine-context';
import { BeatCanvasComposerModelPicker } from './beatcanvas-composer-model-picker';
import { BeatCanvasAnalysisDepthPicker } from './beatcanvas-analysis-depth-picker';
import { BeatCanvasComposerParameterPicker } from './beatcanvas-composer-parameter-picker';
import { BeatCanvasComposerReferencePicker } from './beatcanvas-composer-reference-picker';
import { BeatCanvasComposerShell } from './beatcanvas-composer-shell';
import { BeatCanvasComposerTypePicker } from './beatcanvas-composer-type-picker';
import { BeatCanvasComposerVersionPicker } from './beatcanvas-composer-version-picker';
import {
  isDraftCard,
  normalizeComposerToken,
  resolveAnchoredComposerPosition,
  resolveComposerPopoverStateOnPointerDown,
} from './beatcanvas-composer-utils';
import { useCanvasFrontLayer } from './beatcanvas-front-layer-context';
import { CardConnectorOverlay } from './beatcanvas-card-connector-overlay';
import { beatcanvasPanelClassName } from './beatcanvas-theme';

export type { BeatCanvasFrontLayerValue } from './beatcanvas-front-layer-context';

const BEATDESIGN_ZOOM_STEPS = [
  0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.4, 2.8, 3.2, 3.6, 4,
];


function areZoomStepsEqual(current: number[] | undefined, next: number[]) {
  return (
    Array.isArray(current) &&
    current.length === next.length &&
    current.every((step, index) => step === next[index])
  );
}

export function BeatCanvasFrontLayer() {
  const { editor } = useCanvasEngine();
  const layer=useCanvasFrontLayer();
  const selectedShapeIds=useCanvasEngineValue(current=>current.getSelectedShapeIds(),[layer.cards]);
  const quick=useQuickImageDraft(layer,layer.activeComposerCardId ?? undefined);
  const {
    cards,
    generationBlockersByCard,
    composerPresentation,
    effectMetadataMap,
    imageModels,
    labels,
    canUndoCanvas,
    canRedoCanvas,
    onRemoveNodes,
    onUndoCanvas,
    onRedoCanvas,
    onActiveComposerCardIdChange,
    onSelectedShapeIdsChange,
    onDraftAnalysisDepthChange,
    onDraftAspectRatioChange,
    onDraftBackgroundSourceChange,
    onDraftCharacterOrientationChange,
    onDraftDurationChange,
    onDraftLanguageChange,
    onDraftModeChange,
    onDraftModelChange,
    onDraftOutputQualityChange,
    onVideoInput,
    onDraftPromptChange,
    onDraftQualityChange,
    onDraftTaskTypeChange,
    onDraftVariantChange,
    onOpenReferencePicker,
    onAttachCanvasReference,
    onDetachCanvasReference,
    onReorderCanvasReferences,
    onPinGenerationOutput,

    onGenerateDraft,
    onSelectedCanvasCardIdsChange,
    promptCharacterLimit,
    videoModels,
  } = quick ? {...layer,...quick.actions} : layer;
  const [isTypeSelectOpen, setIsTypeSelectOpen] = useState(false);
  const [isModelSelectOpen, setIsModelSelectOpen] = useState(false);
  const [isParameterPopoverOpen, setIsParameterPopoverOpen] = useState(false);
  const [referenceMenu, setReferenceMenu] = useState<'reference' | VideoFrameSlot | null>(null);
  const isReferencePickerOpen = referenceMenu !== null;
  const setIsReferencePickerOpen = useCallback((open: boolean) => {
    if (!open) setReferenceMenu(null);
  }, []);
  const [isVersionPickerOpen, setIsVersionPickerOpen] = useState(false);
  const [promptInputValue, setPromptInputValue] = useState('');
  const [isPromptComposing, setIsPromptComposing] = useState(false);
  const [edgesVisible, setEdgesVisible] = useState(true);
  const [isSnapToGridActive, setIsSnapToGridActive] = useState(false);
  const nodeInfo = useRef<HTMLDialogElement>(null);
  const clearDialog = useRef<HTMLDialogElement>(null);
  const [composerHeight, setComposerHeight] = useState(260);
  const composerRef = useRef<HTMLElement | null>(null);
  const typePickerRef = useRef<HTMLDivElement | null>(null);
  const modelPickerRef = useRef<HTMLDivElement | null>(null);
  const parameterPickerRef = useRef<HTMLDivElement | null>(null);
  const referencePickerRef = useRef<HTMLDivElement | null>(null);
  const versionPickerRef = useRef<HTMLDivElement | null>(null);


  const selectedCardIds = useMemo(
    () => selectedShapeIds.filter((shapeId) => Boolean(cards[shapeId])),
    [cards, selectedShapeIds]
  );
  const selectedCardIdsKey = selectedCardIds.join(',');
  const zoomLevel = useCanvasEngineValue((currentEditor) =>
    Math.round(
      ((typeof currentEditor.getZoomLevel === 'function'
        ? currentEditor.getZoomLevel()
        : 1) || 1) * 100
    )
  );
  const frameToViewportRect = useMemo(
    () => (frame: { x: number; y: number; w: number; h: number }) => {
      const topLeft = editor.pageToViewport({ x: frame.x, y: frame.y });
      const bottomRight = editor.pageToViewport({
        x: frame.x + frame.w,
        y: frame.y + frame.h,
      });

      return {
        left: topLeft.x,
        top: topLeft.y,
        width: bottomRight.x - topLeft.x,
        height: bottomRight.y - topLeft.y,
      };
    },
    [editor]
  );

  useEffect(() => {
    onSelectedShapeIdsChange(selectedShapeIds);
  }, [onSelectedShapeIdsChange, selectedShapeIds]);

  useEffect(() => {
    onSelectedCanvasCardIdsChange(selectedCardIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only fire when the actual card IDs change, not on every cards object update
  }, [onSelectedCanvasCardIdsChange, selectedCardIdsKey]);

  useEffect(() => {
    if (
      typeof editor.getCameraOptions !== 'function' ||
      typeof editor.setCameraOptions !== 'function'
    ) {
      return;
    }

    const cameraOptions = editor.getCameraOptions();

    if (areZoomStepsEqual(cameraOptions.zoomSteps, BEATDESIGN_ZOOM_STEPS)) {
      return;
    }

    editor.setCameraOptions({
      ...cameraOptions,
      zoomSteps: BEATDESIGN_ZOOM_STEPS,
    });
  }, [editor]);

  const [referencePickTarget, setReferencePickTarget] = useState<string|null>(null);
  const pickIntentRef = useRef<'image' | 'video' | 'media'>('image');
  const pickSlotRef = useRef<VideoFrameSlot | undefined>(undefined);
  const [nodeDragging, setNodeDragging] = useState(false);
  useEffect(() => {
    if (referencePickTarget && !cards[referencePickTarget]) setReferencePickTarget(null);
  }, [cards, referencePickTarget]);
  useEffect(() => {
    if (!referencePickTarget && !isReferencePickerOpen) return;
    const escape = (event:KeyboardEvent) => {
      if (event.key!=='Escape') return;
      event.stopImmediatePropagation();
      setReferenceMenu(null);
      setReferencePickTarget(null);
    };
    window.addEventListener('keydown',escape,true);
    return () => {
      window.removeEventListener('keydown',escape,true);
    };
  },[isReferencePickerOpen,referencePickTarget]);
  const closeComposer = useCallback(() => {
    setReferencePickTarget(null);
    setReferenceMenu(null);
    onActiveComposerCardIdChange(null);
  },[onActiveComposerCardIdChange]);
  useEffect(() => {
    const container = editor.getContainer();
    const click = (event:Event) => {
      const id=(event as CustomEvent<string>).detail;
      const card=layer.cards[id];
      if (referencePickTarget) {
        editor.setSelectedShapes([referencePickTarget]);
        const intent = pickIntentRef.current;
        const allowedMedia = card?.type === 'image' && intent !== 'video' ||
          card?.type === 'video' && intent !== 'image';
        if (!allowedMedia || !card?.assetId || !card.url || referencePickTarget === id) {
          toast.error('请选择另一张可用的参考素材。');
          return;
        }
        if (quick && quick.sourceId===referencePickTarget) {
          const model = quick.models.find(option=>option.id===quick.draft.modelId);
          const refs = quick.draft.referenceCardIds.filter(key=>layer.cards[key]?.type==='image');
          if (!model) { toast.error('请先选择支持参考图的模型。'); return; }
          if (refs.some(key=>key===id || layer.cards[key]?.assetId===card.assetId)) {
            toast.error('这张图片已是参考图。');
            return;
          }
          if (model.maxReferenceImages!=null && refs.length>=model.maxReferenceImages) {
            toast.error('参考图片已达模型上限。');
            return;
          }
        }
        if (layer.onAttachCanvasReference(referencePickTarget, id, pickSlotRef.current)) {
          setReferencePickTarget(null);
        }
        return;
      }
      setReferenceMenu(null);
      onActiveComposerCardIdChange(card?.kind === 'generation' || isCanvasImageSource(card) ? id : null);
    };
    const pane = () => { if (referencePickTarget) editor.setSelectedShapes([referencePickTarget]); else closeComposer(); };
    container.addEventListener('beatcanvas:card-click',click);
    container.addEventListener('beatcanvas:pane-click',pane);
    const dragStart = () => setNodeDragging(true);
    const dragStop = () => setNodeDragging(false);
    container.addEventListener('beatcanvas:node-drag-start', dragStart);
    container.addEventListener('beatcanvas:node-drag-stop', dragStop);
    return () => {
      container.removeEventListener('beatcanvas:node-drag-start', dragStart);
      container.removeEventListener('beatcanvas:node-drag-stop', dragStop);
      container.removeEventListener('beatcanvas:card-click',click);
      container.removeEventListener('beatcanvas:pane-click',pane);
    };
  },[editor, layer, quick, referencePickTarget, closeComposer, onActiveComposerCardIdChange]);

  const activeCard = layer.activeComposerCardId ? cards[layer.activeComposerCardId] : null;
  const activeDraftCard = quick?.draft ?? (isDraftCard(activeCard) ? activeCard : null);
  const activeDraftFrame = useCanvasEngineValue(
    (currentEditor) => {
      if (!activeDraftCard) return null;

      const bounds = currentEditor.getShapePageBounds(quick?.sourceId ?? activeDraftCard.id);
      return bounds
        ? { x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h }
        : null;
    },
    [activeDraftCard?.id, activeDraftCard?.type, activeDraftCard?.aspectRatio]
  );
  const canvasViewportWidth = useCanvasEngineValue((currentEditor) => {
    try {
      return currentEditor.getContainer().clientWidth;
    } catch {
      return 0;
    }
  });
  const canvasViewportHeight = useCanvasEngineValue((currentEditor) => {
    try {
      return currentEditor.getContainer().clientHeight;
    } catch {
      return 0;
    }
  });
  const image = selectedCardIds.length === 1 ? cards[selectedCardIds[0]] : null;
  const imageBounds = useCanvasEngineValue(current =>
    image && (image.kind === 'text' || image.kind === 'generation' || (image.type === 'image' && image.url)) ? current.getShapePageBounds(image.id) : null,
    [image?.id, image?.url]);
  const imageRect = imageBounds && frameToViewportRect(imageBounds);
  const attachedToImage = activeDraftCard?.type === 'image';
  const attachmentRect = activeDraftFrame && frameToViewportRect(activeDraftFrame);
  const composerGap = 18;
  const narrow = canvasViewportWidth <= 900;
  const composerBottom = canvasViewportHeight - (narrow ? 102 : 64);
  const maxComposerHeight = attachedToImage && canvasViewportHeight < 580
    ? Math.max(100, composerBottom - 155) : undefined;
  const activeDraftComposerPosition = attachmentRect
    ? attachedToImage
      ? { left: attachmentRect.left, top: attachmentRect.top + attachmentRect.height + composerGap }
      : narrow
        ? { left: 16, top: Math.max(16, composerBottom - composerHeight) }
        : resolveAnchoredComposerPosition({
            frame: attachmentRect, viewportWidth: canvasViewportWidth,
            viewportHeight: canvasViewportHeight - 56, preferredWidth: 680, composerHeight,
          })
    : null;
  const canRevealComposer = attachedToImage && !nodeDragging && attachmentRect && activeDraftComposerPosition &&
    (activeDraftComposerPosition.top + composerHeight > composerBottom ||
      attachmentRect.top < 32 || attachmentRect.left + attachmentRect.width < 24 ||
      attachmentRect.left > canvasViewportWidth - 24);

  const revealImageComposer = () => {
    if (!activeDraftFrame) return;
    const top = 74;
    const view = editor.getCamera();
    const height = Math.max(40, composerBottom - top - composerGap - composerHeight - 8);
    const width = Math.max(40, canvasViewportWidth - 150);
    const z = Math.max(0.1, Math.min(view.z, height / activeDraftFrame.h, width / activeDraftFrame.w));
    const left = (canvasViewportWidth - activeDraftFrame.w * z) / 2;
    editor.setCamera({ z, x: activeDraftFrame.x - left / z, y: activeDraftFrame.y - top / z });
  };

  useEffect(() => {
    const composer = composerRef.current;
    if (!activeDraftCard || !composer) return;

    const updateComposerHeight = () => {
      setComposerHeight(composer.offsetHeight);
    };
    updateComposerHeight();

    const observer = new ResizeObserver(updateComposerHeight);
    observer.observe(composer);
    return () => observer.disconnect();
  }, [activeDraftCard?.id]);

  useLayoutEffect(() => {
    const panel = composerRef.current?.querySelector<HTMLElement>('button[aria-expanded="true"] + div.absolute');
    if (!panel) return;
    const fit = () => {
      panel.style.marginLeft = '';
      panel.style.marginRight = '';
      const rect = panel.getBoundingClientRect();
      const offset = Math.max(12 - rect.left, Math.min(0, window.innerWidth - 12 - rect.left - panel.offsetWidth));
      panel.style.marginLeft = offset+'px';
      panel.style.marginRight = -offset+'px';
      panel.style.maxHeight = Math.min(360, Math.max(110, rect.bottom - 112))+'px';
    };
    fit();
    window.addEventListener('resize',fit);
    return () => window.removeEventListener('resize',fit);
  }, [isTypeSelectOpen, isModelSelectOpen, isParameterPopoverOpen, activeDraftComposerPosition]);

  const isAnalysisDraft = activeDraftCard?.generationMode === 'analysis';
  const modelOptions = isAnalysisDraft
    ? []
    : activeDraftCard?.type === 'image'
      ? quick?.models ?? imageModels
      : videoModels;
  const selectedModel =
    findWorkspaceModelOption(modelOptions, activeDraftCard?.modelId) ?? null;
  const queryClient = useQueryClient();
  const connectedText=activeDraftCard?.referenceCardIds.map(id=>cards[id]).filter(c=>c?.kind==='text')??[];
  const video = activeDraftCard?.type === 'video' && !isAnalysisDraft && selectedModel?.inputRoles ? activeDraftCard : null;
  const roles = selectedModel?.inputRoles ?? [];
  const modes = videoModes(roles, selectedModel?.requiresImageInput);
  const frames = video?.videoInput;
  const legacy = !!(video?.firstFrameUrl || video?.lastFrameUrl);
  const imageIds = video?.referenceCardIds.filter(id=>cards[id]?.type==='image') ?? [];
  const frameIssue = video ? resolveVideoInput(frames,imageIds,roles,promptInputValue,legacy).error : '';
  const selectedModelLabel = selectedModel?.name || labels.modelLabel;
  const selectedModeOptions = selectedModel?.modeOptions ?? [];
  const selectedVariantOptions = selectedModel?.variantOptions ?? [];
  const selectedQualityOptions = selectedModel?.qualityOptions ?? [];
  const selectedDurationOptions =
    activeDraftCard?.type === 'video'
      ? [...new Set(selectedModel?.supportedDurations ?? [])].sort((a,b)=>parseInt(a,10)-parseInt(b,10))
      : [];
  const selectedLanguageOptions = selectedModel?.supportedLanguages ?? [];
  const hasImageReferences =
    activeDraftCard?.referenceCardIds.some(
      (cardId) => cards[cardId]?.type === 'image'
    ) ?? false;
  const selectedAspectRatioOptions = useMemo(
    () =>
      getWorkspaceAspectRatioOptions({
        model: selectedModel,
        hasImageReferences,
      }),
    [hasImageReferences, selectedModel]
  );
  const selectedOutputQualities = selectedModel?.supportedOutputQualities ?? [];
  const selectedCharacterOrientationOptions =
    selectedModel?.characterOrientationOptions ?? [];
  const selectedBackgroundSourceOptions =
    selectedModel?.backgroundSourceOptions ?? [];
  const isDraftBusy = activeDraftCard
    ? isDraftBusyStatus(activeDraftCard.status)
    : false;

  useEffect(() => {
    if (!activeDraftCard || !selectedModel || isDraftBusy) {
      return;
    }

    if (
      selectedAspectRatioOptions.length > 0 &&
      !selectedAspectRatioOptions.includes(activeDraftCard.aspectRatio)
    ) {
      onDraftAspectRatioChange(
        activeDraftCard.id,
        selectedModel.defaultAspectRatio ?? selectedAspectRatioOptions[0]
      );
      return;
    }

    const nextAspectRatio = resolveReferenceDrivenDraftAspectRatio({
      draftCard: activeDraftCard,
      cards,
      model: selectedModel,
      getReferenceDimensions: (card) => {
        const bounds = editor.getShapePageBounds(card.id);
        return bounds ? { width: bounds.w, height: bounds.h } : null;
      },
    });

    if (nextAspectRatio !== activeDraftCard.aspectRatio) {
      onDraftAspectRatioChange(activeDraftCard.id, nextAspectRatio);
    }
  }, [
    activeDraftCard,
    cards,
    editor,
    isDraftBusy,
    onDraftAspectRatioChange,
    selectedAspectRatioOptions,
    selectedModel,
  ]);

  const durationKey = selectedDurationOptions.join(',');
  useEffect(()=>{
    if (!activeDraftCard || isDraftBusy || !selectedDurationOptions.length || selectedDurationOptions.includes(activeDraftCard.duration)) return;
    onDraftDurationChange(activeDraftCard.id, selectedDurationOptions[0]);
  },[activeDraftCard?.id, activeDraftCard?.duration, durationKey, isDraftBusy, onDraftDurationChange]);
  const promptCharacterCount = countPromptCharacters(promptInputValue);
  const activePromptPlaceholder = isAnalysisDraft
    ? labels.analysisPromptPlaceholder
    : activeDraftCard?.type === 'video'
      ? labels.videoPromptPlaceholder
      : labels.imagePromptPlaceholder;
  const activePromptCharacterLimit = isAnalysisDraft
    ? getGenerationPromptMaxChars({ modelId: VIDEO_ANALYSIS_MODEL_ID })
    : (getGenerationPromptConstraints({
        modelId: selectedModel?.id,
      }).maxChars ?? promptCharacterLimit);

  const parameterSummaryTokens = useMemo(() => {
    if (!activeDraftCard) {
      return [];
    }

    const tokens: string[] = [];

    if (selectedOutputQualities.length > 0) {
      tokens.push(activeDraftCard.outputQuality.toUpperCase());
    }
    if (selectedAspectRatioOptions.length > 0) {
      tokens.push(normalizeComposerToken(activeDraftCard.aspectRatio, labels));
    }
    if (selectedDurationOptions.length > 0) {
      tokens.push(activeDraftCard.duration);
    }
    if (
      selectedCharacterOrientationOptions.length > 0 &&
      activeDraftCard.characterOrientation
    ) {
      tokens.push(
        normalizeComposerToken(activeDraftCard.characterOrientation, labels)
      );
    }
    if (
      selectedBackgroundSourceOptions.length > 0 &&
      activeDraftCard.backgroundSource
    ) {
      tokens.push(
        normalizeComposerToken(activeDraftCard.backgroundSource, labels)
      );
    }
    if (selectedLanguageOptions.length > 0 && activeDraftCard.language) {
      tokens.push(normalizeComposerToken(activeDraftCard.language, labels));
    }
    if (selectedModeOptions.length > 1) {
      tokens.push(normalizeComposerToken(activeDraftCard.mode, labels));
    }
    if (selectedVariantOptions.length > 1) {
      tokens.push(normalizeComposerToken(activeDraftCard.variant, labels));
    }
    if (selectedQualityOptions.length > 1) {
      tokens.push(normalizeComposerToken(activeDraftCard.quality, labels));
    }

    return tokens;
  }, [
    labels,
    selectedAspectRatioOptions,
    selectedBackgroundSourceOptions,
    selectedCharacterOrientationOptions,
    selectedDurationOptions,
    selectedLanguageOptions,
    selectedModeOptions,
    selectedOutputQualities,
    selectedQualityOptions,
    selectedVariantOptions,
    activeDraftCard,
  ]);

  const hiddenParameterTokenCount = Math.max(
    parameterSummaryTokens.length - 3,
    0
  );
  const parameterSummaryLabel = useMemo(() => {
    if (parameterSummaryTokens.length === 0) {
      return labels.defaultSetupLabel;
    }

    const visibleTokens = parameterSummaryTokens.slice(0, 3);
    return `${visibleTokens.join(' · ')}${
      hiddenParameterTokenCount > 0 ? ` +${hiddenParameterTokenCount}` : ''
    }`;
  }, [
    hiddenParameterTokenCount,
    labels.defaultSetupLabel,
    parameterSummaryTokens,
  ]);
  const visibleParameterSummaryTokens = useMemo(
    () =>
      parameterSummaryTokens.length > 0
        ? parameterSummaryTokens.slice(0, 3)
        : [labels.defaultSetupLabel],
    [labels.defaultSetupLabel, parameterSummaryTokens]
  );

  const referencePickerOptions = useMemo(
    () =>
      activeDraftCard
        ? getDraftReferencePickerOptions({
            draftCard: frames ? {
              ...activeDraftCard,
              referenceCardIds: activeDraftCard.referenceCardIds.filter(id => id !== frames.first && id !== frames.last),
            } : activeDraftCard,
            cards,
            model: selectedModel,
          })
        : [],
    [cards, selectedModel, activeDraftCard, frames]
  );
  const imageOption = referencePickerOptions.some(option => option.intent === 'image');
  const videoOption = referencePickerOptions.some(option => option.intent === 'video');
  const quickImageCount = quick?.draft.referenceCardIds.filter(id => cards[id]?.type === 'image').length ?? 0;
  const canAddImage = quick ? Boolean(selectedModel) &&
    (selectedModel?.maxReferenceImages == null || quickImageCount < selectedModel.maxReferenceImages) :
    imageOption && (!video || roles.includes('reference') && frames?.mode !== 'text');
  const referenceIntent = canAddImage && videoOption ? 'media' : canAddImage ? 'image' : 'video';
  const currentReferenceCards = useMemo(() => {
    if (!activeDraftCard) {
      return [];
    }

    const mentions = buildCanvasReferenceMentions({
      referenceCardIds: activeDraftCard.referenceCardIds,
      cards,
    });

    return mentions.map((mention) => ({
      id: mention.cardId,
      name: mention.name,
      type: mention.type,
      alias: mention.alias,
      thumbnailUrl: cards[mention.cardId]?.url ?? null,
    }));
  }, [activeDraftCard, cards]);
  const promptReferences = useMemo(
    () =>
      currentReferenceCards.map((card) => ({
        cardId: card.id,
        type: card.type,
        index: Number.parseInt(card.alias.replace(/\D/g, ''), 10),
        alias: card.alias,
        name: card.name,
        thumbnailUrl: card.thumbnailUrl,
      })),
    [currentReferenceCards]
  );
  const generationOutputs = useMemo(
    () =>
      activeDraftCard
        ? listGenerationOutputsForDraft(cards, activeDraftCard.id)
        : [],
    [activeDraftCard, cards]
  );
  const pinnedOutputId = useMemo(
    () =>
      resolvePinnedGenerationOutputId({
        outputs: generationOutputs,
        pinnedOutputId: activeDraftCard?.pinnedOutputId,
      }),
    [activeDraftCard?.pinnedOutputId, generationOutputs]
  );

  const truncatePrompt = (value: string) =>
    truncatePromptToMaxChars(value, activePromptCharacterLimit);

  const handlePromptValueChange = (nextPrompt: string) => {
    if (!activeDraftCard || isDraftBusy) {
      return;
    }

    setPromptInputValue(nextPrompt);

    if (isPromptComposing) {
      return;
    }

    onDraftPromptChange(activeDraftCard.id, truncatePrompt(nextPrompt));
  };

  const handlePromptCommit = (nextPrompt: string) => {
    if (!activeDraftCard || isDraftBusy) {
      return;
    }

    const truncatedPrompt = truncatePrompt(nextPrompt);
    setPromptInputValue(truncatedPrompt);
    onDraftPromptChange(activeDraftCard.id, truncatedPrompt);
  };

  useEffect(() => {
    setIsTypeSelectOpen(false);
    setIsModelSelectOpen(false);
    setIsParameterPopoverOpen(false);
    setIsReferencePickerOpen(false);
    setIsVersionPickerOpen(false);
  }, [activeDraftCard?.id]);

  useEffect(() => {
    if (
      !isTypeSelectOpen &&
      !isModelSelectOpen &&
      !isParameterPopoverOpen &&
      !isReferencePickerOpen &&
      !isVersionPickerOpen
    ) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if(event.target instanceof Element && event.target.closest('[data-glass-popup]')) return;
      const target = event.target;
      if (!(target instanceof Node)) {
        return;
      }

      const nextPopoverState = resolveComposerPopoverStateOnPointerDown({
        isTypeSelectOpen,
        isModelSelectOpen,
        isParameterPopoverOpen,
        isReferencePickerOpen,
        isVersionPickerOpen,
        isWithinComposer: Boolean(composerRef.current?.contains(target)),
        isWithinTypePicker: Boolean(typePickerRef.current?.contains(target)),
        isWithinModelPicker: Boolean(modelPickerRef.current?.contains(target)),
        isWithinParameterPicker: Boolean(
          parameterPickerRef.current?.contains(target)
        ),
        isWithinReferencePicker: Boolean(
          referencePickerRef.current?.contains(target)
        ),
        isWithinVersionPicker: Boolean(
          versionPickerRef.current?.contains(target)
        ),
      });

      setIsTypeSelectOpen(nextPopoverState.isTypeSelectOpen);
      setIsModelSelectOpen(nextPopoverState.isModelSelectOpen);
      setIsParameterPopoverOpen(nextPopoverState.isParameterPopoverOpen);
      setIsReferencePickerOpen(nextPopoverState.isReferencePickerOpen);
      setIsVersionPickerOpen(nextPopoverState.isVersionPickerOpen);
    };

    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('.glass-picker:not([data-ending-style])')) return;
      event.stopPropagation();
      setIsModelSelectOpen(false);
      setIsTypeSelectOpen(false);
      setIsParameterPopoverOpen(false);
      setIsReferencePickerOpen(false);
      setIsVersionPickerOpen(false);
    };
    window.addEventListener('keydown', escape, true);
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      window.removeEventListener('keydown', escape, true);
      document.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [
    isModelSelectOpen,
    isParameterPopoverOpen,
    isReferencePickerOpen,
    isTypeSelectOpen,
    isVersionPickerOpen,
  ]);

  useEffect(() => {
    if (!activeDraftCard) {
      setPromptInputValue('');
      setIsPromptComposing(false);
      return;
    }

    if (isPromptComposing) {
      return;
    }

    setPromptInputValue(activeDraftCard.prompt);
  }, [isPromptComposing, activeDraftCard]);

  useEffect(() => {
    if (!isDraftBusy) {
      return;
    }

    setIsTypeSelectOpen(false);
    setIsModelSelectOpen(false);
    setIsParameterPopoverOpen(false);
    setIsReferencePickerOpen(false);
    setIsVersionPickerOpen(false);
  }, [isDraftBusy]);

  return (
    <div data-composer-target={layer.activeComposerCardId ?? ''} data-reference-pick-target={referencePickTarget ?? ''} className="pointer-events-none absolute inset-0 z-30 has-[.beat-composer]:z-[61]">
      <dialog ref={clearDialog} aria-labelledby="canvas-clear-title" aria-describedby="canvas-clear-description"
        className="pointer-events-auto fixed inset-0 m-auto w-[min(420px,90vw)] rounded-2xl border border-white/10 bg-[#1b1b1e] p-6 text-white shadow-2xl backdrop:bg-black/65"
        onKeyDown={event=>event.stopPropagation()}>
        <h2 id="canvas-clear-title" className="text-lg font-semibold">清空画布？</h2>
        <p id="canvas-clear-description" className="mt-3 text-sm leading-6 text-white/70">将移除当前画布的所有节点和连线。素材、生成记录和进行中的任务会保留，可撤销。</p>
        <div className="mt-6 flex justify-end gap-3 text-sm">
          <button data-glass-action="frost" type="button" className="rounded-lg border border-white/20 px-4 py-2 hover:bg-white/10" onClick={()=>clearDialog.current?.close()}>取消</button>
          <button data-glass-action="danger" type="button" className="rounded-lg bg-red-600 px-4 py-2 hover:bg-red-500"
            onClick={()=>{
              clearDialog.current?.close();
              onRemoveNodes(editor.getCurrentPageShapes().map(shape=>shape.id));
            }}>清空</button>
        </div>
      </dialog>
      <dialog ref={nodeInfo} aria-label="节点信息" className="pointer-events-auto fixed inset-0 m-auto rounded-xl border border-white/15 bg-neutral-900 p-6 text-white backdrop:bg-black/60">
        <h2 className="font-semibold">节点信息</h2>
        {image && <dl className="my-4 space-y-2 text-sm"><div>名称 · {image.name}</div><div>类型 · {image.type==='video'?'视频':'图片'}</div><div>模型 · {image.modelId || '未选择'}</div></dl>}
        <button data-glass-action="frost" type="button" className="min-h-9 rounded-lg bg-white/10 px-4" onClick={()=>nodeInfo.current?.close()}>关闭</button>
      </dialog>
      {imageRect && image && (
        <div role="toolbar" aria-label="节点工具" className="pointer-events-auto absolute z-[65] flex -translate-x-1/2 -translate-y-full items-center gap-1 whitespace-nowrap rounded-xl border border-white/10 bg-[var(--beat-surface-2)] px-3 py-2 text-xs shadow-lg"
          style={{left: Math.max(92, Math.min(canvasViewportWidth-92, imageRect.left+imageRect.width/2)), top: Math.max(0,imageRect.top-10)}}
          onPointerDown={e=>e.stopPropagation()}>
          {image.kind === "text" ? null : image.url ? <>
            <button data-glass-action="icon" className="canvas-icon-action" type="button" aria-label="查看素材" onClick={()=>window.dispatchEvent(new CustomEvent('beatcanvas:preview-media',{detail:{type:image.type,url:image.url,title:image.name}}))}><Eye size={18}/></button>
            <a data-glass-action="frost" className="canvas-icon-action" aria-label="下载" download={image.name || 'asset'} href={image.url}><Download size={18}/></a>
          </> : <button data-glass-action="icon" className="canvas-icon-action" type="button" aria-label="节点信息" onClick={()=>{ const dialog=nodeInfo.current; if(dialog && !dialog.open)dialog.showModal(); }}><Info size={18}/></button>}
          <button data-glass-action="icon" className="canvas-icon-action text-red-400" type="button" aria-label="移除节点" onClick={()=>onRemoveNodes([image.id])}><Trash2 size={18}/></button>
          <style>{`
            .canvas-icon-action {position:relative;display:grid;place-items:center;width:36px;height:36px;border-radius:8px}
            .canvas-icon-action:is(:hover,:focus-visible) {background:rgb(255 255 255 / .1)}
            .canvas-icon-action:is(:hover,:focus-visible)::after {content:attr(aria-label);position:absolute;bottom:100%;padding:4px 8px;border-radius:6px;color:white;background:#232326;pointer-events:none}
          `}</style>
        </div>
      )}
      {
        <div data-canvas-bar data-glass-group=""
          className={cn(
            'pointer-events-auto absolute bottom-4 left-1/2 z-[70] flex w-max max-w-[96vw] flex-wrap justify-center -translate-x-1/2 items-center gap-1 rounded-[var(--beat-radius-sm)] px-1.5 py-1',
            beatcanvasPanelClassName
          )}
        >
          <button data-glass-action="icon" type="button" className="inline-flex size-9 items-center justify-center rounded-xl bg-white/10 text-white"
            aria-label="移动／选择" aria-pressed="true">
            <MousePointer2 className="size-3.5" />
          </button>
          <div className="mx-1 h-5 w-px bg-white/10" />
          <button data-glass-action="icon"
            type="button"
            className="inline-flex size-9 items-center justify-center rounded-xl text-[var(--beat-text-2)] transition duration-150 hover:bg-white/[0.06] hover:text-white"
            onClick={() => {
              if (typeof editor.zoomOut === 'function') {
                editor.zoomOut(undefined, { animation: { duration: 180 } });
              }
            }}
            aria-label={labels.zoomOutLabel}
          >
            <Minus className="size-3.5" />
          </button>
          <button data-glass-action="icon"
            type="button"
            aria-label="重置缩放"
            className="inline-flex h-8 min-w-[54px] items-center justify-center rounded-xl bg-white/[0.05] px-2 text-[12px] font-medium tabular-nums text-[var(--beat-text-2)] transition duration-150 hover:text-white"
            onClick={() => {
              if (typeof editor.resetZoom === 'function') {
                editor.resetZoom(undefined, { animation: { duration: 180 } });
              }
            }}
          >
            {zoomLevel}%
          </button>
          <button data-glass-action="icon"
            type="button"
            className="inline-flex size-9 items-center justify-center rounded-xl text-[var(--beat-text-2)] transition duration-150 hover:bg-white/[0.06] hover:text-white"
            onClick={() => {
              if (typeof editor.zoomIn === 'function') {
                editor.zoomIn(undefined, { animation: { duration: 180 } });
              }
            }}
            aria-label={labels.zoomInLabel}
          >
            <Plus className="size-3.5" />
          </button>
          <button data-glass-action="icon"
            type="button"
            className="inline-flex size-9 items-center justify-center rounded-xl text-[var(--beat-text-2)] transition duration-150 hover:bg-white/[0.06] hover:text-white"
            onClick={() => editor.fitView({ animation: { duration: 220 } })}
            aria-label={labels.fitViewLabel}
          >
            <Focus className="size-3.5" />
          </button>
          <button data-glass-action="icon"
            type="button"
            className={cn(
              'inline-flex size-9 items-center justify-center rounded-xl transition duration-150 hover:bg-white/[0.06] hover:text-white',
              edgesVisible
                ? 'text-[var(--beat-text-2)]'
                : 'bg-[var(--beat-graph-soft)] text-[var(--beat-graph)]'
            )}
            onClick={() => {
              const next = !edgesVisible;
              setEdgesVisible(next);
              editor.setEdgesVisible(next);
            }}
            aria-label={
              edgesVisible ? labels.hideEdgesLabel : labels.showEdgesLabel
            }
            aria-pressed={!edgesVisible}
          >
            <EyeOff className="size-3.5" />
          </button>
          <button data-glass-action="icon"
            type="button"
            className={cn(
              'inline-flex size-9 items-center justify-center rounded-xl transition duration-150 hover:bg-white/[0.06] hover:text-white',
              isSnapToGridActive
                ? 'bg-[var(--beat-graph-soft)] text-[var(--beat-graph)]'
                : 'text-[var(--beat-text-2)]'
            )}
            onClick={() => {
              const next = !isSnapToGridActive;
              setIsSnapToGridActive(next);
              editor.setSnapToGrid(next);
            }}
            aria-label={labels.snapToGridLabel}
            aria-pressed={isSnapToGridActive}
          >
            <Magnet className="size-3.5" />
          </button>
          <div className="mx-1 h-5 w-px bg-white/10" />
          <button data-glass-action="icon"
            type="button"
            disabled={!canUndoCanvas}
            onClick={onUndoCanvas}
            className="inline-flex size-9 items-center justify-center rounded-xl text-[var(--beat-text-2)] transition duration-150 hover:bg-white/[0.06] hover:text-white disabled:pointer-events-none disabled:text-white/25"
            aria-label={labels.undoLabel}
          >
            <Undo2 className="size-3.5" />
          </button>
          <button data-glass-action="icon"
            type="button"
            disabled={!canRedoCanvas}
            onClick={onRedoCanvas}
            className="inline-flex size-9 items-center justify-center rounded-xl text-[var(--beat-text-2)] transition duration-150 hover:bg-white/[0.06] hover:text-white disabled:pointer-events-none disabled:text-white/25"
            aria-label={labels.redoLabel}
          >
            <Redo2 className="size-3.5" />
          </button>
          <span className="mx-1 h-4 w-px bg-white/15" />
          <button data-glass-action="icon" type="button" aria-label="清空画布" className="inline-flex h-8 items-center justify-center gap-1 rounded-lg px-2 text-xs hover:bg-white/10 disabled:opacity-40"
            disabled={!Object.keys(cards).length}
            onClick={()=>clearDialog.current?.showModal()}><Trash2 size={15}/><span className="hidden sm:inline">清空画布</span></button>
          <style>{`
            @media (max-width: 540px) {
              [data-canvas-bar] {column-gap:2px}
              [data-canvas-bar] > .w-px {margin-inline:2px}
            }
            [data-canvas-bar] button {position:relative}
            [data-canvas-bar] button:disabled {pointer-events:auto}
            [data-canvas-bar] button[aria-label]:is(:hover,:focus-visible)::after {
              content:attr(aria-label);position:absolute;bottom:calc(100% + 9px);left:50%;transform:translateX(-50%);
              background:var(--beat-surface-2);color:white;white-space:nowrap;border-radius:6px;padding:5px 8px;font-size:12px;pointer-events:none
            }
          `}</style>
        </div>
      }

      {Object.keys(cards).length === 0 ? (
        <div className="absolute inset-x-0 top-[46%] z-10 flex -translate-y-1/2 justify-center px-6">
          <StudioStartHere />
        </div>
      ) : null}

      {canRevealComposer && (
        <button data-glass-action="icon" type="button" className="pointer-events-auto absolute bottom-[108px] right-4 z-[76] rounded-lg border border-white/15 bg-[var(--beat-surface-2)] px-3 py-2 text-sm text-white shadow-lg"
          onClick={revealImageComposer}>显示生成框</button>
      )}
      {referencePickTarget && <div role="status" className="absolute left-1/2 top-3 z-[75] -translate-x-1/2 rounded-lg bg-neutral-900 px-3 py-2 text-sm text-white">点击画布上的素材作为参考 · Esc 取消</div>}
      {activeDraftCard ? (
        <BeatCanvasComposerShell
          activeDraftCard={activeDraftCard}
          unitCredits={selectedModel?.creditPrice?.amount}
          estimatedSeconds={selectedModel?.estimatedSeconds}
          docked={narrow}
          maxHeight={maxComposerHeight}
          generationBlockers={[...(quick && selectedModel?.maxReferenceImages != null && currentReferenceCards.length>selectedModel.maxReferenceImages ? ['当前模型最多支持 '+selectedModel.maxReferenceImages+' 张参考图，请断开多余连线或切换模型。'] : []),...(quick && !selectedModel ? [quick.models.length ? "请重新选择支持参考图的模型" : "暂无支持参考图的可用模型"] : []),...(generationBlockersByCard?.[activeDraftCard.id]??[]),...(frameIssue?[frameIssue]:[])]}
          composerRef={composerRef}
          isDraftBusy={isDraftBusy}
          isPromptComposing={isPromptComposing}
          labels={labels}
          onActiveComposerCardIdChange={closeComposer}
          onGenerateDraft={onGenerateDraft}
          onPromptChange={handlePromptValueChange}
          onPromptCommit={handlePromptCommit}
          onPromptCompositionChange={setIsPromptComposing}
          primaryButtonLabel={
            isAnalysisDraft
              ? isDraftBusy
                ? labels.analyzingLabel
                : labels.analyzeLabel
              : undefined
          }
          promptCharacterCount={promptCharacterCount}
          promptCharacterLimit={activePromptCharacterLimit}
          promptInputValue={promptInputValue}
          promptPlaceholder={activePromptPlaceholder}
          promptReferences={promptReferences}
          presentation={composerPresentation}
          position={activeDraftComposerPosition}
          takeCount={generationOutputs.length}
          hideMentionButton
          promptAccessory={(insertReferenceMention) => {
            const targetId = quick?.sourceId ?? activeDraftCard.id;
            const startPicking = (intent: 'image' | 'video' | 'media', slot?: VideoFrameSlot) => {
              pickIntentRef.current = intent;
              pickSlotRef.current = slot;
              setReferencePickTarget(targetId);
            };
            const openReferenceMenu = (key: 'reference' | VideoFrameSlot, open: boolean) => {
              setIsTypeSelectOpen(false);
              setIsModelSelectOpen(false);
              setIsParameterPopoverOpen(false);
              setIsVersionPickerOpen(false);
              setReferenceMenu(open ? key : null);
            };
            const shownFrames = frames?.mode === 'pair' && modes.pair ? (['first', 'last'] as const)
              : frames?.mode === 'first' && modes.first ? (['first'] as const) : [];
            const regular = currentReferenceCards.filter(ref =>
              ref.type !== 'text' && ref.id !== frames?.first && ref.id !== frames?.last);
            return (
              <div className="flex w-full min-w-0 flex-wrap items-end gap-2" ref={referencePickerRef}>
                {shownFrames.map(slot => (
                  <BeatCanvasComposerReferencePicker key={slot} title={slot === 'first' ? '首帧' : '尾帧'}
                    cards={currentReferenceCards.filter(ref => ref.id === frames?.[slot])}
                    isOpen={referenceMenu === slot} disabled={isDraftBusy} canAdd
                    onOpenChange={open => openReferenceMenu(slot, open)}
                    onUpload={() => onOpenReferencePicker(targetId, 'image', slot)}
                    onPickFromCanvas={() => startPicking('image', slot)}
                    onMention={insertReferenceMention} onRemove={id => onDetachCanvasReference(targetId, id)} />
                ))}
                {(regular.length > 0 || canAddImage || videoOption || !shownFrames.length) && (
                  <BeatCanvasComposerReferencePicker cards={regular} primaryId={quick?.sourceId}
                    isOpen={referenceMenu === 'reference'} disabled={isDraftBusy} canAdd={canAddImage || videoOption}
                    onOpenChange={open => openReferenceMenu('reference', open)}
                    onUpload={() => onOpenReferencePicker(targetId, referenceIntent)}
                    onPickFromCanvas={() => startPicking(referenceIntent)}
                    onMention={insertReferenceMention} onRemove={id => onDetachCanvasReference(targetId, id)}
                    onReorder={quick ? undefined : (id, overId) => onReorderCanvasReferences(targetId, id, overId)} />
                )}
                {frames && (['first', 'last'] as const).map(slot => {
                  const id = frames[slot];
                  if (!id || shownFrames.some(shown => shown === slot)) return null;
                  const title = slot === 'first' ? '首帧' : '尾帧';
                  return (
                    <div key={slot} className="max-w-48 text-xs text-white/70">
                      <p className="truncate" title={cards[id]?.name}>保留的{title} · {cards[id]?.name ?? '原素材'}</p>
                      <button data-glass-action="icon" type="button" disabled={isDraftBusy} className="underline"
                        onClick={() => onVideoInput(targetId, { ...frames, [slot]: undefined })}>
                        清除{title}指定（保留图片）
                      </button>
                    </div>
                  );
                })}
                {connectedText.map(c => <span key={c.id} title={c.textContent} className="max-w-48 truncate text-xs">{c.textContent}</span>)}
              </div>
            );
          }}
          >
          {!quick && (
            <>
              <BeatCanvasComposerVersionPicker
                activeDraftId={activeDraftCard.id}
                containerRef={versionPickerRef}
                isDraftBusy={isDraftBusy}
                isOpen={isVersionPickerOpen}
                labels={labels}
                onOpenChange={(nextOpen) => {
                  setIsTypeSelectOpen(false);
                  setIsModelSelectOpen(false);
                  setIsParameterPopoverOpen(false);
                  setIsReferencePickerOpen(false);
                  setIsVersionPickerOpen(nextOpen);
                }}
                onPinGenerationOutput={onPinGenerationOutput}
                outputs={generationOutputs}
                pinnedOutputId={pinnedOutputId}
              />
            </>
          )}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            {!quick && <BeatCanvasComposerTypePicker
              activeDraftId={activeDraftCard.id}
              containerRef={typePickerRef}
              isDraftBusy={isDraftBusy}
              isOpen={isTypeSelectOpen}
              labels={labels}
              onDraftTaskTypeChange={onDraftTaskTypeChange}
              onOpenChange={(nextOpen) => {
                setIsModelSelectOpen(false);
                setIsParameterPopoverOpen(false);
                setIsReferencePickerOpen(false);
                setIsVersionPickerOpen(false);
                setIsTypeSelectOpen(nextOpen);
              }}
              selectedType={
                activeDraftCard.generationMode ?? activeDraftCard.type
              }
            />}

            {isAnalysisDraft ? (
              <BeatCanvasAnalysisDepthPicker
                activeDraftId={activeDraftCard.id}
                containerRef={modelPickerRef}
                depth={activeDraftCard.analysisDepth ?? 'standard'}
                isDraftBusy={isDraftBusy}
                isOpen={isModelSelectOpen}
                labels={labels}
                onDepthChange={onDraftAnalysisDepthChange}
                onOpenChange={(nextOpen) => {
                  setIsTypeSelectOpen(false);
                  setIsReferencePickerOpen(false);
                  setIsParameterPopoverOpen(false);
                  setIsVersionPickerOpen(false);
                  setIsModelSelectOpen(nextOpen);
                }}
              />
            ) : (
              <div className="contents">
                <BeatCanvasComposerModelPicker
                  activeDraftId={activeDraftCard.id}
                  containerRef={modelPickerRef}
                  isDraftBusy={isDraftBusy}
                  isOpen={isModelSelectOpen}
                  modelOptions={modelOptions}
                  durationSeconds={parseInt(activeDraftCard.duration, 10)}
                  onDraftModelChange={onDraftModelChange}
                  onOpenChange={(nextOpen) => {
                    setIsTypeSelectOpen(false);
                    setIsReferencePickerOpen(false);
                    setIsParameterPopoverOpen(false);
                    setIsVersionPickerOpen(false);
                    if (nextOpen) void queryClient.invalidateQueries({ queryKey: platformAccountKey });
                    setIsModelSelectOpen(nextOpen);
                  }}
                  selectedModelId={selectedModel?.id ?? null}
                  selectedModelLabel={selectedModelLabel}
                  ariaLabel={labels.modelLabel}
                />
              </div>
            )}

            {!isAnalysisDraft ? (
              <div className="contents">
                <BeatCanvasComposerParameterPicker
                  activeDraftCard={activeDraftCard}
                  containerRef={parameterPickerRef}
                  isDraftBusy={isDraftBusy}
                  isOpen={isParameterPopoverOpen}
                  labels={labels}
                  onDraftAspectRatioChange={onDraftAspectRatioChange}
                  onDraftBackgroundSourceChange={onDraftBackgroundSourceChange}
                  onDraftCharacterOrientationChange={
                    onDraftCharacterOrientationChange
                  }
                  modePicker={video && !legacy && (
                    <label className="flex items-center justify-between gap-2 text-xs">生成模式
                      <GlassField aria-label="生成模式" disabled={isDraftBusy} className="rounded-lg border border-white/15 bg-neutral-900 px-2 py-2"
                        value={frames && modes[frames.mode] ? frames.mode : ''}
                        onChange={e=>{
                          onVideoInput(video.id,{...frames,mode:e.target.value as VideoInput['mode']});
                          setIsParameterPopoverOpen(false);
                        }}>
                        <option disabled value="">{frames ? '请重新选择' : '兼容原设置'}</option>
                        {Object.entries(modes).map(([id,label])=><option key={id} value={id}>{label}</option>)}
                      </GlassField>
                    </label>
                  )}
                  onDraftDurationChange={onDraftDurationChange}
                  onDraftLanguageChange={onDraftLanguageChange}
                  onDraftModeChange={onDraftModeChange}
                  onDraftOutputQualityChange={onDraftOutputQualityChange}
                  onDraftQualityChange={onDraftQualityChange}
                  onDraftVariantChange={onDraftVariantChange}
                  onOpenChange={(nextOpen) => {
                    setIsTypeSelectOpen(false);
                    setIsReferencePickerOpen(false);
                    setIsModelSelectOpen(false);
                    setIsVersionPickerOpen(false);
                    setIsParameterPopoverOpen(nextOpen);
                  }}
                  parameterLimits={selectedModel?.parameterLimits}
                  parameterSummaryLabel={parameterSummaryLabel}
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
              </div>
            ) : null}
          </div>
        </BeatCanvasComposerShell>
      ) : null}

      <CardConnectorOverlay />
    </div>
  );
}
