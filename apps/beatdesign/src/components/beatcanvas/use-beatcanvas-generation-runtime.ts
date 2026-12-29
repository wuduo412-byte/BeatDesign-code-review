import {fetchProjectGenerations} from '@/core/workspace-lib/app/workspace-client-api';
import type { GenerationQuote } from '@/components/app/generation-confirmation';
import { localizeModelError } from '@/core/effects/localize-model-error';
import { useEffectMetadata } from '@/core/workspace-hooks/use-workspace-metadata';
import type { WorkspaceModelOption } from '@/core/effects/workspace-models';
import type {
  CanvasCard,
  CanvasDraftCard,
  CanvasOutputCard,
} from '@/core/beatcanvas/canvas-types';
import {
  isCanvasDraftCard,
  isCanvasAnalysisCard,
  isCanvasOutputCard,
} from '@/core/beatcanvas/canvas-types';
import { resolveOutputMedia } from '@/core/effects/output-media';
import {
  resolveVideoAnalysisText,
  VIDEO_ANALYSIS_MODEL_ID,
} from '@/core/effects/video-analysis';
import {
  type StudioJobStatus,
  buildGenerationEffectInput,
  getJobStatusLabel,
  getSelectableModel,
  pollGenerationUntilComplete,
  runDraftGeneration,
} from '@/core/beatcanvas/generation-controller';
import { buildEffectMetadataMap } from '@/core/beatcanvas/studio/generation-runtime';
import type { MutableRefObject } from 'react';
import { useCallback, useMemo, useRef } from 'react';
import { toast } from 'sonner';

import type { StudioTranslateFn } from './beatcanvas-types';

type GenerateDraftOptions = {
  quickDraft?: CanvasDraftCard;
  suppressSuccessToast?: boolean;
  suppressResultFocus?: boolean;
  batchIndex?: number;
  batchTotal?: number;
};

export function useBeatCanvasGenerationRuntime({
  projectId,
  studioT,
  canvasCardsRef,
  imageModels,
  isCanvasReady = true,
  videoModels,
  createGenerationOutput,
  updateGenerationOutput,
  completeGenerationOutput,
  setErrorMessage,
  setStatusMessage,
  updateDraftCard,
  onGenerationComplete,
  confirmGeneration,
  materializeQuickDraft,
  beforeGenerate,
}: {
  projectId: string;
  studioT: StudioTranslateFn;
  canvasCardsRef: MutableRefObject<Record<string, CanvasCard>>;
  imageModels: WorkspaceModelOption[];
  isCanvasReady?: boolean;
  videoModels: WorkspaceModelOption[];
  createGenerationOutput: (params: {
    draftCard: CanvasDraftCard;
    name: string;
    suppressFocus?: boolean;
  }) => string | null;
  updateGenerationOutput: (
    outputCardId: string,
    patch: Partial<CanvasOutputCard>
  ) => void;
  completeGenerationOutput: (params: {
    outputCardId: string;
    draftCard: CanvasDraftCard;
    url?: string | null;
    resultText?: string | null;
    name: string;
    sourceGenerationId?: string | null;
    suppressFocus?: boolean;
  }) => string | null;
  setErrorMessage: (message: string | null) => void;
  setStatusMessage: (message: string) => void;
  updateDraftCard: (
    draftId: string,
    updater:
      | Partial<CanvasDraftCard>
      | ((current: CanvasDraftCard) => CanvasDraftCard)
  ) => void;
  onGenerationComplete?: () => void;
  materializeQuickDraft: (card:CanvasDraftCard)=>string|null;
  confirmGeneration?: (quote: GenerationQuote) => Promise<boolean>;
  beforeGenerate?: () => Promise<void>;
}) {
  const statusLabels = useMemo(
    () => ({
      idle: studioT('status.labels.idle'),
      pending: studioT('status.labels.pending'),
      processing: studioT('status.labels.processing'),
      succeeded: studioT('status.labels.succeeded'),
      failed: studioT('status.labels.failed'),
    }),
    [studioT]
  );

  const runtimeMessages = useMemo(
    () => ({
      missingVideoUrl: studioT('messages.missingVideoUrl'),
      readVideoDurationFailed: studioT('messages.readVideoDurationFailed'),
      videoMetadataLoadFailed: studioT('messages.videoMetadataLoadFailed'),
    }),
    [studioT]
  );

  const modelIds = useMemo(() => {
    return [
      ...new Set([...imageModels, ...videoModels].map((item) => item.id)),
    ];
  }, [imageModels, videoModels]);
  const { data: effectMetadata } = useEffectMetadata(modelIds, {
    enabled: isCanvasReady,
  });
  const metadataMap = useMemo(
    () => buildEffectMetadataMap(effectMetadata ?? {}),
    [effectMetadata]
  );

  const buildEffectInput = useCallback(
    (
      draftCard: CanvasDraftCard,
      referenceUrlOverrides?: Record<string, string>
    ) =>
      buildGenerationEffectInput({
        draftCard,
        canvasCards: canvasCardsRef.current,
        referenceUrlOverrides,
        imageModels,
        videoModels,
        metadataMap,
        runtimeMessages,
        translate: studioT,
        notify: (message) => {
          toast(message);
        },
      }),
    [
      canvasCardsRef,
      imageModels,
      metadataMap,
      runtimeMessages,
      studioT,
      videoModels,
    ]
  );

  const pollEffectUntilComplete = useCallback(
    ({
      wmTaskId,
      modelId,
      onStatus,
    }: {
      wmTaskId: string;
      modelId: string;
      onStatus?: (status: StudioJobStatus, message: string) => void;
    }) =>
      pollGenerationUntilComplete({
        wmTaskId,
        modelId,
        onStatus,
        statusLabels,
        translate: studioT,
      }),
    [statusLabels, studioT]
  );

  const runGenerateDraft = useCallback(
    async (draftId: string, options?: GenerateDraftOptions) => {
      const quick = options?.quickDraft;
      const completed = await runDraftGeneration({
        transientDraft: !!quick,
        confirmGeneration: options?.batchTotal ? undefined : confirmGeneration,
        beforeGenerate,
        draftId,
        projectId,
        getCurrentCard: (id) => {
          if (quick && id===quick.id) {
            const source=canvasCardsRef.current[quick.referenceCardIds[0]];
            return source?.kind==='asset' && source.type==='image' ? quick : undefined;
          }
          return canvasCardsRef.current[id];
        },
        buildEffectInput: async (draftCard) => {
          const result = await buildEffectInput(draftCard);
          if (draftCard.workflowTemplateId) {
            result.input.wmWorkflowTemplateId = draftCard.workflowTemplateId;
          }
          if (options?.batchIndex && options.batchTotal) {
            result.input.wmBatchIndex = options.batchIndex;
            result.input.wmBatchTotal = options.batchTotal;
          }
          return result;
        },
        updateDraftCard,
        createGenerationOutput: params => {
          if (quick && !materializeQuickDraft(quick)) return null;
          return createGenerationOutput(params);
        },
        updateGenerationOutput,
        completeGenerationOutput,
        suppressResultFocus: options?.suppressResultFocus,
        setStatusMessage,
        setErrorMessage,
        getStatusLabel: (status) => getJobStatusLabel(status, statusLabels),
        translate: studioT,
        notifySuccess: (message) => {
          if (options?.suppressSuccessToast) {
            return;
          }

          toast.success(message);
        },
        notifyError: (message) => {
          toast.error(message);
        },
        pollEffectUntilCompleteImpl: pollEffectUntilComplete,
      });
      onGenerationComplete?.();
      return completed;
    },
    [
      beforeGenerate,
      materializeQuickDraft,
      confirmGeneration,
      buildEffectInput,
      canvasCardsRef,
      onGenerationComplete,
      pollEffectUntilComplete,
      projectId,
      createGenerationOutput,
      updateGenerationOutput,
      completeGenerationOutput,
      statusLabels,
      studioT,
      updateDraftCard,
    ]
  );

  const submitting = useRef(false);
  const handleGenerateDraft = useCallback(
    (draftId: string, quickDraft?:CanvasDraftCard) => {
      if (submitting.current) return;
      submitting.current = true;
      void runGenerateDraft(draftId,{quickDraft}).finally(()=>{submitting.current = false;});
    },
    [runGenerateDraft]
  );

  const resumedRunIdsRef = useRef<Set<string>>(new Set());

  /**
   * Re-attach polling to generations that were still pending/processing when
   * the page was last closed. Their task ids are persisted on the output
   * cards (sourceGenerationId), so results land back on the canvas.
   */
  const resumeInFlightGenerations = useCallback(() => {
    const inFlightOutputs = Object.values(canvasCardsRef.current).filter(
      (card): card is CanvasOutputCard =>
        isCanvasOutputCard(card) &&
        (card.status === 'pending' || card.status === 'processing' ||
          (card.status === 'failed' && !card.sourceGenerationId && card.generationRunId?.startsWith("receipt:"))) &&
        (Boolean(card.sourceGenerationId)||!!card.generationRunId?.startsWith("receipt:")) &&
        !resumedRunIdsRef.current.has(card.generationRunId ?? card.id)
    );

    for (const outputCard of inFlightOutputs) {
      const draftCard = canvasCardsRef.current[outputCard.sourceConfigCardId];
      if (!isCanvasDraftCard(draftCard)) {
        continue;
      }

      const isAnalysis =
        outputCard.generationSnapshot.generationMode === 'analysis' ||
        isCanvasAnalysisCard(draftCard);
      const models =
        outputCard.generationSnapshot.type === 'image'
          ? imageModels
          : videoModels;
      const model = isAnalysis
        ? null
        : getSelectableModel(models, outputCard.generationSnapshot.modelId);
      // The saved job remains readable even if its model was taken down.

      resumedRunIdsRef.current.add(outputCard.generationRunId ?? outputCard.id);

      if (outputCard.status!=='failed' && draftCard.status !== 'pending' && draftCard.status !== 'processing') {
        updateDraftCard(draftCard.id, {
          status: outputCard.status,
          error: null,
        });
      }

      void (async () => {
        try {
          let wmTaskId = outputCard.sourceGenerationId;
          if (!wmTaskId) {
            const receipt=outputCard.generationRunId.slice(8);
            for(let i=0;i<(outputCard.status==='failed'?2:12)&&!wmTaskId;i++){
              if(i)await new Promise(resolve=>setTimeout(resolve,1000));
              if(!canvasCardsRef.current[outputCard.id])return;
              const history=await fetchProjectGenerations(projectId).catch(()=>null);
              const match=history?.items.find(item=>item.canvasReceipt===receipt);
              if(match?.status==="failed" && outputCard.status==="failed")return;
              wmTaskId=match?.id??null;
            }
            if(!wmTaskId){
              resumedRunIdsRef.current.delete(outputCard.generationRunId);
              if(outputCard.status!=='failed')setErrorMessage('暂时无法确认状态，请到生成任务查看，不要重复提交');
              return;
            }
            updateGenerationOutput(outputCard.id,{sourceGenerationId:wmTaskId,status:"processing",error:null});
          }
          const output = await pollEffectUntilComplete({
            wmTaskId,
            modelId: isAnalysis ? VIDEO_ANALYSIS_MODEL_ID : model?.id??outputCard.generationSnapshot.modelId,
            onStatus: (status, message) => {
              updateGenerationOutput(outputCard.id, { status });
              const latestDraft = canvasCardsRef.current[draftCard.id];
              if (isCanvasDraftCard(latestDraft)) {
                updateDraftCard(latestDraft.id, { status });
              }
              setStatusMessage(message);
            },
          });

          const resultText = isAnalysis
            ? resolveVideoAnalysisText(output)
            : null;
          const resolvedMedia = isAnalysis ? null : resolveOutputMedia(output);
          if (isAnalysis ? !resultText : !resolvedMedia?.resultUrl) {
            throw new Error(studioT('messages.generationFailed'));
          }

          const latestDraft = canvasCardsRef.current[draftCard.id];
          if (!isCanvasDraftCard(latestDraft)) {
            return;
          }

          completeGenerationOutput({
            outputCardId: outputCard.id,
            draftCard: latestDraft,
            url: resolvedMedia?.resultUrl ?? null,
            resultText,
            name: outputCard.name,
            sourceGenerationId: wmTaskId,
            suppressFocus: true,
          });
          updateDraftCard(latestDraft.id, {
            status: 'idle',
            error: null,
          });
          onGenerationComplete?.();
        } catch (error) {
          const message =
            error instanceof Error
              ? localizeModelError(error.message, studioT)
              : studioT('messages.generationFailed');
          updateGenerationOutput(outputCard.id, {
            status: 'failed',
            error: message,
          });
          const latestDraft = canvasCardsRef.current[draftCard.id];
          if (
            isCanvasDraftCard(latestDraft) &&
            latestDraft.status !== 'pending' &&
            latestDraft.status !== 'processing'
          ) {
            updateDraftCard(latestDraft.id, {
              status: 'idle',
              error: null,
            });
          }
        }
      })();
    }
  }, [
    projectId, setErrorMessage,canvasCardsRef,
    completeGenerationOutput,
    imageModels,
    onGenerationComplete,
    pollEffectUntilComplete,
    setStatusMessage,
    studioT,
    updateDraftCard,
    updateGenerationOutput,
    videoModels,
  ]);

  return {
    handleGenerateDraft,
    metadataMap,
    resumeInFlightGenerations,
    runGenerateDraft,
  };
}
