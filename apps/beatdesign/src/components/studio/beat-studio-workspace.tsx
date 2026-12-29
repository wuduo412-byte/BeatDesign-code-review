import { QuoteContext, useGenerationConfirmation } from '@/components/app/generation-confirmation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from '@/core/workspace-lib/shims/next-intl';
import { localizeModelError } from '@/core/effects/localize-model-error';
import { mergeStudioCatalog } from '@/modules/platform-bridge/studio-catalog';
import { platformAccountKey, useStudioCatalog } from '@/modules/platform-bridge/use-studio-catalog';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { WorkbenchIdeas, WorkbenchReference, useWorkbenchReference } from './workbench-reference';
import type { ProjectGenerationItem } from '@/core/effects/project-generations';
import { StudioComposer } from '@/components/studio/studio-composer';
import { StudioGenerationFeed } from '@/components/studio/studio-generation-feed';
import { StudioStartHere } from '@/components/studio/studio-start-here';
import type { CanvasCardMediaType } from '@/core/beatcanvas/canvas-types';
import { resolveWmTaskId } from '@/core/effects/client-api';
import { resolveOutputMedia } from '@/core/effects/output-media';
import {
  getGenerationPromptConstraints,
  getGenerationPromptMaxChars,
} from '@/core/effects/validation';
import {
  resolveVideoAnalysisText,
  VIDEO_ANALYSIS_MODEL_ID,
  type VideoAnalysisDepth,
} from '@/core/effects/video-analysis';
import {
  findWorkspaceModelOption,
} from '@/core/effects/workspace-models';
import {
  applyStudioDraftModel,
  applyStudioHistoryItem,
  createStudioDraftCard,
} from '@/core/studio/studio-draft';
import {
  getStudioModels,
  type StudioMedia,
} from '@/core/studio/studio-runtime';
import {
  createWorkspaceProject,
  fetchProjectGenerations,
} from '@/core/workspace-lib/app/workspace-client-api';
import { uploadLocalProjectAsset } from '@/core/workspace-lib/app/local-project-asset-client';
import { parseLocalProjectAssetUrl } from '@/core/projects/local-project-asset-url';
import { GENERATION_REQUEST_VERSION } from '@/core/commands/generation-contract';
import { precheckEffect, generateEffect } from '@/core/effects/client-api';
import { fetchRecentAssets } from '@/core/workspace-lib/app/workspace-client-api';
import { getEffectsMetadata } from '@/core/effects/client-api';
import { buildDraftModelParameters } from '@/core/effects/model-parameters';
import { invalidateWorkspaceAfterGeneration } from '@/core/workspace-lib/app/workspace-query-invalidation';
import { projectGenerationsKeys } from '@/core/workspace-lib/app/workspace-query-keys';
import { apiJsonGet } from '@/lib/api-client';

type GenerationResponse = {
  status?: 'pending' | 'processing' | 'succeeded' | 'failed';
  wmTaskId?: string;
  output?: unknown;
  error?: string;
  uploadIntentToken?: string;
};

const wait = (ms: number) =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

async function waitForGeneration({
  wmTaskId,
  translate,
  onStatusError,
}: {
  wmTaskId: string;
  translate: (key: string) => string;
  onStatusError: (failed: boolean) => void;
}) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (document.visibilityState === 'hidden') {
      await wait(2500);
      attempt -= 1;
      continue;
    }
    const result = await apiJsonGet<GenerationResponse>(
      `/api/effects/status?wmTaskId=${encodeURIComponent(wmTaskId)}`
    ).catch(() => null);
    onStatusError(!result);
    if (!result) {
      await wait(2500);
      continue;
    }
    if (result.status === 'succeeded') return result.output;
    if (result.status === 'failed') {
      throw new Error(result.error || translate('messages.generationFailed'));
    }
    await wait(2500);
  }
  throw new Error(
    translate('messages.generationStillProcessing')
  );
}

export function BeatStudioWorkspace({
  projectId: originalProjectId,
  embedded = false,
  onHistoryChange,
  onSessionStarted,
  workbenchIntro,
  signInHref,
  initialTarget,
  initialModelId,
  initialPrompt,
}: {
  projectId: string | null;
  embedded?: boolean;
  onHistoryChange?: () => void;
  onSessionStarted?: (id: string) => void;
  workbenchIntro?: React.ReactNode;
  signInHref?: string;
  initialTarget: string | null;
  initialModelId: string | null;
  initialPrompt: string | null;
}) {
  const guest = Boolean(signInHref);
  const [projectId, setProjectId] = useState(originalProjectId);
  const activeProjectId = useRef(originalProjectId);
  const queryClient = useQueryClient();
  const timeT = useTranslations('AppShell.generationTime');
  const studioT = useTranslations('AppShell.studio');
  const initialMedia: StudioMedia =
    initialTarget === 'analysis'
      ? 'analysis'
      : initialTarget === 'video'
        ? 'video'
        : 'image';
  const { models: studioCatalog, unavailable: catalogUnavailable } = useStudioCatalog();
  const imageModels = useMemo(() => {
    const t = 'image';
    return mergeStudioCatalog(getStudioModels(t), studioCatalog, t);
  }, [studioCatalog]);
  const videoModels = useMemo(() => {
    const t = 'video';
    return mergeStudioCatalog(getStudioModels(t), studioCatalog, t);
  }, [studioCatalog]);
  const [draft, setDraft] = useState(() => {
    const draftMedia = initialMedia === 'video' ? 'video' : 'image';
    const models = draftMedia === 'video' ? videoModels : imageModels;
    const model =
      findWorkspaceModelOption(models, initialModelId) ?? (initialModelId ? null : models[0] ?? null);
    return createStudioDraftCard({
      type: draftMedia,
      model,
      prompt: initialPrompt || '',
    });
  });
  const [media, setMedia] = useState<StudioMedia>(initialMedia);
  const [analysisDepth, setAnalysisDepth] =
    useState<VideoAnalysisDepth>('standard');
  const [analysisFile, setAnalysisFile] = useState<File | null>(null);
  const [count, setCount] = useState(1);
  const initialSelectionApplied = useRef(!initialModelId);
  const [referenceUrls, setReferenceUrls] = useState<string[]>([]);
  const [error, setError] = useState('');
  const models = draft.type === 'video' ? videoModels : imageModels;
  const [selectionExpired, setSelectionExpired] = useState(false);
  const modelUnavailable = Boolean(studioCatalog && draft.modelId && !findWorkspaceModelOption(models, draft.modelId));
  const requiresSelection = selectionExpired || modelUnavailable;
  const selectedModel = requiresSelection ? null : findWorkspaceModelOption(models, draft.modelId) ?? models[0] ?? null;
  useEffect(() => {
    if (!modelUnavailable) return;
    setSelectionExpired(true);
    setDraft((current) => ({ ...current, modelId: "" }));
  }, [modelUnavailable]);

  const [inputs, setInputs] = useState<Record<string,File>>({});
  const supported = media === 'video' ? selectedModel?.inputRoles ?? [] : [];
  const roles = supported.includes('start') ? ['start'] : supported.includes('reference') ? ['reference'] : [];
  const [referenceFile, setReferenceFile] = useState<File | null>(null);
  async function ensureStudioProject(name: string) {
    if (activeProjectId.current) return activeProjectId.current;
    const created = await createWorkspaceProject({ name: name.slice(0, 48) || '未命名创作', workspaceMode: 'studio' });
    if (!created.id) throw new Error('无法创建创作记录，请重试。');
    activeProjectId.current = created.id;
    setProjectId(created.id);
    return created.id;
  }

  const limit = guest ? 1 : media === 'image' ? selectedModel?.maxReferenceImages ?? 0 : roles.length ? 1 : 0;
  const reference = useWorkbenchReference(limit, referenceUrls.length, async (files, prompt) => {
    if (guest) {
      setReferenceFile(files[0]);
      setReferenceUrls([]);
    } else {
      const id = await ensureStudioProject(draft.prompt.trim() || prompt || '未命名创作');
      const uploaded: string[] = [];
      for (const file of files) {
        const asset = await uploadLocalProjectAsset({ projectId: id, file });
        uploaded.push(asset.publicUrl);
      }
      setReferenceFile(null);
      setReferenceUrls(current => limit === 1 ? uploaded : [...current, ...uploaded]);
    }
    setError('');
    if (prompt) setDraft(current => current.prompt.trim() ? current : { ...current, prompt });
    const composer = composerRegion.current?.querySelector<HTMLElement>('[data-beatapi-composer]');
    if (prompt) composer?.scrollIntoView({ block: 'nearest' });
    requestAnimationFrame(() => composer?.querySelector('textarea')?.focus({ preventScroll: true }));
  });
  const composerRegion = useRef<HTMLElement>(null);
  const hasReference = Boolean(referenceFile || referenceUrls.length);
  const workbenchRole = media === 'image'
    ? selectedModel?.supportsReferenceImage ? 'reference' : null
    : roles[0];
  const invalidInputs = (embedded || media === 'image')
    ? hasReference && (!workbenchRole || (media === 'video' && referenceUrls.length > limit))
    : Object.keys(inputs).some(role => !roles.includes(role)) ||
    (media === 'video' && referenceUrls.length > 0 && !roles.includes('reference'));
  const inputIssue = (media === 'image' || embedded) && hasReference && referenceUrls.length > limit && limit > 0
    ? '当前线路最多支持 '+limit+' 张参考图，请移除多余图片或切换模型。' : invalidInputs ? '当前线路不支持已添加的素材，请改选模型或移除素材。' :
    inputs.end && !inputs.start ? '请先添加首帧。' : '';
  const countOptions = selectedModel?.parameterLimits?.count ?? [];
  const selectedCount = countOptions.includes(count) ? count : countOptions[0];

  useEffect(() => {
    if (initialSelectionApplied.current || !studioCatalog) return;
    initialSelectionApplied.current = true;
    const image = findWorkspaceModelOption(imageModels, initialModelId);
    const video = findWorkspaceModelOption(videoModels, initialModelId);
    const model = initialTarget === 'video' ? video : image ?? (initialTarget ? null : video);
    if (initialTarget === 'analysis') return;
    if (!model) { setSelectionExpired(true); return; }
    const type = model === video ? 'video' : 'image';
    setMedia(type);
    setDraft((current) => applyStudioDraftModel({ draft: { ...current, type }, model }));
  }, [imageModels, initialModelId, initialTarget, studioCatalog, videoModels]);

  const [statusError, setStatusError] = useState(false);
  const [submittedFrom, setSubmittedFrom] = useState<Set<string> | null>(null);
  const generationsQuery = useQuery({
    queryKey: [...projectGenerationsKeys.list(projectId ?? ''), ...(embedded ? ['studio'] : [])],
    queryFn: () => fetchProjectGenerations(projectId!, embedded),
    enabled: Boolean(projectId),
    retry: false,
    refetchInterval: (query) => submittedFrom || query.state.error ? 1200 :
      query.state.data?.items.some(
        (item) => item.status === 'pending' || item.status === 'processing'
      )
        ? 2500
        : false,
  });
  const feedItems = (generationsQuery.data?.items ?? []).filter(
    (item) => embedded || item.status !== 'failed' || (typeof window !== 'undefined' && window.location.hash === '#generation-' + item.id)
  );

  // The adapter publishes task state before the submit request finishes.
  // Use that acknowledgement to open a new session, never a cancelled precheck.
  const openedSession = useRef(false);
  const hasTask = feedItems.some(item =>
    item.waitState || item.status === 'processing' || item.status === 'succeeded' || item.status === 'failed'
  );
  useEffect(() => {
    if (originalProjectId || !projectId || !hasTask || !onSessionStarted || openedSession.current) return;
    openedSession.current = true;
    void queryClient.invalidateQueries({ queryKey: platformAccountKey });
    onSessionStarted(projectId);
  }, [originalProjectId, projectId, hasTask, onSessionStarted, queryClient]);

  useEffect(() => {
    setDraft((current) => {
      const available = current.type === 'video' ? videoModels : imageModels;
      const model = current.modelId ? findWorkspaceModelOption(available, current.modelId)
        : (selectionExpired || initialModelId ? null : available[0]);
      if (!model || (model.id === current.modelId && !model.parameterLimits)) return current;
      const next = applyStudioDraftModel({ draft: current, model });
      return next.modelId === current.modelId && next.aspectRatio === current.aspectRatio &&
        next.outputQuality === current.outputQuality && next.duration === current.duration ? current : next;
    });
  }, [imageModels, initialModelId, selectionExpired, videoModels]);

  function reuseItem(item: ProjectGenerationItem) {
    const next = applyStudioHistoryItem({ item, imageModels, videoModels });
    setSelectionExpired(Boolean(item.modelId && !next.draft.modelId && item.mediaType !== 'analysis'));
    setMedia(next.media);
    setDraft(next.draft);
    reference.reset();
    setError('');
    setReferenceFile(null);
    setInputs({});
    setCount(item.count ?? 1);
    setReferenceUrls(item.firstFrame && embedded ? [item.firstFrame] : next.referenceUrls);
  }

  const [restoring, setRestoring] = useState(Boolean(embedded && originalProjectId));
  useEffect(() => {
    if (!restoring || !studioCatalog || !generationsQuery.data) return;
    const last = generationsQuery.data.items.at(-1);
    if (last) reuseItem(last);
    setRestoring(false);
  }, [restoring, studioCatalog, generationsQuery.data, imageModels, videoModels]);

  const confirmation = useGenerationConfirmation();
  const submitting = useRef(false);
  const generation = useMutation({
    mutationFn: async () => {
      if (inputIssue) throw new Error(inputIssue);
      const isAnalysis = media === 'analysis';
      if (!isAnalysis && !selectedModel) {
        throw new Error(studioT('messages.noAvailableModel'));
      }
      const promptConstraints = getGenerationPromptConstraints({
        modelId: isAnalysis ? VIDEO_ANALYSIS_MODEL_ID : selectedModel?.id,
      });
      if (promptConstraints.required && !draft.prompt.trim()) {
        throw new Error(studioT('messages.promptRequired'));
      }
      if (selectedModel?.requiresImageInput && !hasReference && !Object.keys(inputs).length) {
        throw new Error(studioT('messages.modelRequiresImage', { model: selectedModel.name }));
      }
      if (isAnalysis && !analysisFile) {
        throw new Error(studioT('messages.analysisVideoRequired'));
      }
      const initialInput = isAnalysis
        ? {
            prompt: draft.prompt.trim(),
            analysis_depth: analysisDepth,
          }
        : {
            prompt: draft.prompt.trim(),
            ...buildDraftModelParameters(
              draft,
              (await getEffectsMetadata([selectedModel!.id])).data.effects?.[selectedModel!.id]?.inputSchema,
              selectedModel!.beatTemplate ?? selectedModel!.id
            ),
            ...(selectedCount === undefined ? {} : { count: selectedCount }),
          };
      const projectId = await ensureStudioProject(draft.prompt.trim());
      let urls = referenceUrls;
      if (embedded && workbenchRole === 'start' && urls.length) {
        Object.assign(initialInput, { first_frame: urls[0] });
        urls = [];
      }
      const assets = urls.some(url => !parseLocalProjectAssetUrl(url)) ? await fetchRecentAssets(projectId) : null;
      const references = urls.map((url) => {
        const local = parseLocalProjectAssetUrl(url);
        const asset = [...(assets?.images ?? []), ...(assets?.videos ?? []), ...(assets?.audios ?? [])]
          .find((item) => item.publicUrl === url ||
            (item.metadata as { providerUrl?: string } | null)?.providerUrl === url);
        const assetId = local?.assetId ?? asset?.id;
        if (!assetId) throw new Error(studioT('messages.projectReferenceRequired'));
        return { assetId, role: 'reference' as const };
      });
      if (isAnalysis) {
        const asset = await uploadLocalProjectAsset({ projectId, file: analysisFile! });
        references.push({ assetId: asset.id, role: 'reference' });
      }
      for (const [role,file] of (media === 'video' ? Object.entries(inputs) : [])) {
        const asset = await uploadLocalProjectAsset({projectId,file});
        if (role === 'reference') references.push({assetId:asset.id,role:'reference'});
        else Object.assign(initialInput, { [role==='start'?'first_frame':'last_frame']:asset.publicUrl });
      }
      const request = {
        version: GENERATION_REQUEST_VERSION,
        sourceSurface: 'studio',
        projectId,
        mode: isAnalysis ? 'analysis' : draft.type,
        modelId: isAnalysis ? VIDEO_ANALYSIS_MODEL_ID : selectedModel!.id,
        prompt: draft.prompt,
        references,
        parameters: initialInput,
      };
      let expectedCredits: number|undefined;
      if (!isAnalysis && selectedModel) {
        const validated = await precheckEffect({ generation: request, validateOnly: true });
        if (!validated.ok) throw new Error(validated.data.error || studioT('messages.requestValidationFailed'));
        const price=validated.data.quote;
        if (!price) throw new Error('暂时无法可靠预估积分，请稍后重试。');
        expectedCredits=price.credits;
        if (!await confirmation.request({
          model: selectedModel.name,
          units: price.units,
          unit: media === 'video' ? '秒' : '张',
          credits: price.credits,
        })) return false;
      }
      const precheck = await precheckEffect({ generation: request });
      if (!precheck.ok) throw new Error(precheck.data.error || studioT('messages.requestValidationFailed'));
      const response = await generateEffect({
        generation: request, expectedCredits, generationIntentToken: precheck.data.uploadIntentToken,
      });
      if (!response.ok) throw new Error(response.data.error || studioT('messages.generationFailed'));
      const created = response.data;
      if (created.status === 'failed') {
        throw new Error(created.error || studioT('messages.generationFailed'));
      }
      await invalidateWorkspaceAfterGeneration(queryClient);
      onHistoryChange?.();
      const wmTaskId = resolveWmTaskId(created);
      let output = created.output;
      if (wmTaskId && created.status !== 'succeeded') {
        output = await waitForGeneration({
          wmTaskId,
          translate: studioT,
          onStatusError: setStatusError,
        });
      }
      if (isAnalysis) {
        if (!resolveVideoAnalysisText(output)) {
          throw new Error(studioT('messages.analysisCompletedWithoutText'));
        }
      } else if (!resolveOutputMedia(output).resultUrl) {
        throw new Error(studioT('messages.generationMissingOutput'));
      }
    },
    onSettled: () => { setSubmittedFrom(null); onHistoryChange?.(); },
    onSuccess: (completed) => {
      if (completed === false) return;
      setError('');
      void invalidateWorkspaceAfterGeneration(queryClient);
    },
    onError: (generationError: Error) => {
      setError(localizeModelError(generationError.message, studioT));
      void invalidateWorkspaceAfterGeneration(queryClient);
    },
  });

  return (
    <section ref={composerRegion} className={embedded ? 'wb-studio' : 'relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--beat-bg)] text-[var(--beat-text-1)]'}>
      <div className={embedded ? 'wb-scene' : 'contents'}>
      {workbenchIntro}
      <div className={embedded ? 'wb-inner' : 'contents'}>
      {!embedded && (<>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_112%,rgba(255,122,51,0.12),transparent_34%),linear-gradient(180deg,#08090a_0%,#0b0b0d_48%,#08090a_100%)]" />
      <div className="pointer-events-none absolute inset-x-[8%] top-0 h-[62%] opacity-25 [background-image:radial-gradient(rgba(255,255,255,0.16)_0.75px,transparent_0.75px)] [background-size:18px_18px] [mask-image:linear-gradient(to_bottom,black,transparent)]" />

      </>)}
      <div id="generation-history" tabIndex={-1} className={embedded ? 'min-h-0 overflow-y-auto px-1' : 'relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-[220px] pt-8 sm:px-6 sm:pb-[210px]'}>
        {generationsQuery.isError && <p role="status">{timeT('uncertain')}</p>}
        {feedItems.length > 0 ? (
          <div className="flex min-h-full w-full flex-col justify-end">
            <StudioGenerationFeed
              items={feedItems}
              showTaskDetails={embedded}
              onReuse={reuseItem}
            />
          </div>
        ) : !embedded ? (
          <div className="flex flex-1 items-center justify-center">
            <StudioStartHere />
          </div>
        ) : null}
      </div>

      {!guest && media !== "analysis" && models.length === 0 && (
        <p role="status" className="relative px-4 pb-2 text-center text-sm text-[var(--beat-text-2)]">
          {studioT(catalogUnavailable ? "messages.modelCatalogUnavailable" : studioCatalog ? "messages.noAvailableModel" : "messages.modelCatalogLoading")}
        </p>
      )}
      {media !== "analysis" && models.length > 0 && requiresSelection && (
        <p role="status" className="relative px-4 pb-2 text-center text-sm">{studioT("messages.modelSelectionExpired")}</p>
      )}
      <QuoteContext.Provider value={confirmation.displayed}><StudioComposer
        embedded={embedded}
        signInHref={signInHref}
        draft={draft}
        media={media}
        imageModels={imageModels}
        videoModels={videoModels}
        requiresModelSelection={requiresSelection}
        onModelPickerOpen={() => void queryClient.invalidateQueries({ queryKey: platformAccountKey })}
        isBusy={generation.isPending}
        restoring={restoring || reference.reading}
        waitState={statusError || generationsQuery.isError ? 'uncertain' : feedItems.findLast((item) =>
          submittedFrom && !submittedFrom.has(item.id) && item.prompt === draft.prompt.trim()
        )?.waitState}
        promptCharacterLimit={
          media === 'analysis'
            ? getGenerationPromptMaxChars({ modelId: VIDEO_ANALYSIS_MODEL_ID })
            : getGenerationPromptMaxChars({ modelId: selectedModel?.id })
        }
        takeCount={feedItems.length}
        countOptions={countOptions}
        selectedCount={selectedCount}
        onCountChange={setCount}
        analysisDepth={analysisDepth}
        analysisFileName={analysisFile?.name ?? null}
        onDraftChange={(next) => {
          if (next.modelId && next.modelId !== draft.modelId) setSelectionExpired(false);
          if (next.type !== draft.type || next.modelId !== draft.modelId) {
            const nextModels =
              next.type === 'video' ? videoModels : imageModels;
            const nextModel =
              findWorkspaceModelOption(nextModels, next.modelId) ??
              nextModels[0] ??
              null;
            if (nextModel) {
              setDraft(
                applyStudioDraftModel({
                  draft: { ...next, type: next.type as CanvasCardMediaType },
                  model: nextModel,
                })
              );
              return;
            }
          }
          setDraft(next);
        }}
        onMediaChange={(nextMedia) => {
          setSelectionExpired(false);
          setMedia(nextMedia);
          if (!embedded && nextMedia === "analysis") setReferenceUrls([]);
          if (nextMedia === 'analysis') return;
          const nextType = nextMedia === 'video' ? 'video' : 'image';
          const nextModels = nextType === 'video' ? videoModels : imageModels;
          const nextModel = nextModels[0] ?? null;
          if (nextModel) {
            setDraft((current) =>
              applyStudioDraftModel({
                draft: { ...current, type: nextType },
                model: nextModel,
              })
            );
          } else {
            setDraft((current) => ({ ...current, type: nextType, modelId: "" }));
          }
        }}
        onAnalysisDepthChange={setAnalysisDepth}
        onAnalysisFileSelect={(file) => {
          const supported =
            file.type === 'video/mp4' ||
            file.type === 'video/quicktime' ||
            /\.(mp4|mov)$/i.test(file.name);
          if (!supported) {
            setError('Video analysis supports MP4 and MOV files only.');
            return;
          }
          setError('');
          setAnalysisFile(file);
        }}
        onClearAnalysisFile={() => setAnalysisFile(null)}
        inputIssue={inputIssue}
        inputSlots={embedded || media === "image" ? <WorkbenchReference limit={limit}
          file={referenceFile} urls={referenceUrls} onChoose={reference.choose}
          disabled={generation.isPending || restoring || reference.reading}
          onRemove={url => {
            reference.reset();
            setReferenceFile(null);
            setReferenceUrls(current => current.filter(item => item !== url));
            setError('');
          }}
          reading={reference.reading}
          issue={(!guest && selectedModel ? inputIssue : "") || reference.issue}
        /> : <div className="flex flex-wrap gap-2 text-xs">
          {Object.entries({start:'首帧', reference:'参考图'}).map(([role,name]) =>
            roles.includes(role) || inputs[role] ? <div key={role} className="mb-2 flex items-center gap-1">
              {roles.includes(role) && <label className="cursor-pointer rounded-lg border border-white/20 p-2">
                {name}<input type="file" className="sr-only" aria-label={name} disabled={generation.isPending}
                  accept="image/png,image/jpeg,image/webp" onChange={e=>{
                    const file=e.target.files?.[0];e.target.value='';
                    if(file)setInputs(old=>({...old,[role]:file}));
                  }}/>
              </label>}
              {inputs[role] && <button data-glass-action="icon" type="button" className="max-w-40 truncate" aria-label={'移除'+name} disabled={generation.isPending}
                onClick={()=>setInputs(old=>{const next={...old};delete next[role];return next})}>移除{name} × {inputs[role].name}</button>}
            </div> : null)}
          {inputIssue && <span role="alert" className="text-orange-300">{inputIssue}</span>}
        </div>}
        referenceUrls={referenceFile ? [referenceFile.name] : referenceUrls}
        onRemoveReference={(url) =>
          setReferenceUrls((current) =>
            current.filter((item) => item !== url)
          )
        }
        onGenerate={() => {
          if (submitting.current || guest || restoring || reference.reading) return;
          submitting.current = true;
          setError('');
          setStatusError(false);
          setSubmittedFrom(new Set(feedItems.map((item) => item.id)));
          void generation.mutateAsync().catch(()=>{}).finally(()=>{submitting.current = false;});
        }}
      /></QuoteContext.Provider>

      {embedded && !originalProjectId && <WorkbenchIdeas quick disabled={generation.isPending || reference.reading || !limit || (limit > 1 && referenceUrls.length >= limit)} onChoose={reference.choose} />}
      </div>
      </div>
      {embedded && !originalProjectId && <WorkbenchIdeas disabled={generation.isPending || reference.reading || !limit || (limit > 1 && referenceUrls.length >= limit)} onChoose={reference.choose} />}
      {confirmation.content}
      {error ? (
        <p role="alert" className={embedded ? 'wb-submit-error' : 'pointer-events-none absolute inset-x-0 bottom-[88px] z-30 px-6 text-center text-sm text-[var(--beatcanvas-error)]'}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
