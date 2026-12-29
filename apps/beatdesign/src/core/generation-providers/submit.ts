import {resolveVideoInput} from '@/core/beatcanvas/frame-mentions';
import { platformTemplateId } from '@/modules/platform-bridge/studio-catalog';
import { fetchStudioMe } from '@/modules/platform-bridge/server';
import { currentCookie } from '@/modules/platform-bridge/request-context';
import { readFile, stat } from 'node:fs/promises';

import {
  normalizeAssetFirstGenerationRequest,
  type AssetFirstGenerationRequest,
} from '@/core/commands/generation-contract';
import { compileAssetFirstGenerationInput } from '@/core/commands/generation-compiler';
import {
  claimGenerationUploadSlot,
  completeGenerationUploadSlot,
  failGenerationUploadIntent,
  issueGenerationUploadIntent,
  releaseGenerationUploadSlot,
  getGenerationUploadIntentEffectId,
  getGenerationUploadIntentSourceContext,
} from '@/core/effects/generation-upload-intent';
import { submitEffectGeneration } from '@/core/effects/submit-generation';
import { resolveLocalProjectAssetPath } from '@/core/projects/local-project-assets';
import {
  getProjectAssetById,
  linkGenerationAsset,
} from '@/core/workspace-lib/assets/user-assets';
import { uploadManagedGenerationInput } from '@/core/workspace-storage/managed-generation-input';
import {
  getProject,
  loadProjectWithLatestSnapshot,
} from '@/core/projects/projects';
import { resolveCanvasTextReferences } from '@/core/beatcanvas/text-nodes';
import { assertCanvasGenerationSource } from '@/core/organization/generation-source';
import {
  getGenerationPromptConstraints,
  validateGenerationPrompt,
} from '@/core/effects/validation';

import {
  getGenerationModelDescriptor,
  validateGenerationModelInput,
} from './model-catalog';
import {
  getActiveGenerationProvider,
  getActiveGenerationProviderId,
  getGenerationModelBinding,
} from './registry';
import {
  getProviderGenerationAssetUrl,
  needsManagedGenerationReferenceUpload,
} from './reference-delivery';

const getReferenceContentType = (asset: {
  type: 'image' | 'video' | 'audio';
  mimeType: string | null;
}) => {
  if (asset.mimeType?.trim()) return asset.mimeType.split(';')[0].trim();
  if (asset.type === 'video') return 'video/mp4';
  if (asset.type === 'audio') return 'audio/mpeg';
  return 'image/png';
};

async function prepareGenerationReferences({
  generation,
  intentId,
}: {
  generation: AssetFirstGenerationRequest;
  intentId: string;
}) {
  const assets = new Map<
    string,
    NonNullable<Awaited<ReturnType<typeof getProjectAssetById>>>
  >();
  for (const reference of generation.references) {
    if (assets.has(reference.assetId)) continue;
    const asset = await getProjectAssetById({
      projectId: generation.projectId,
      assetId: reference.assetId,
    });
    if (!asset) {
      throw new Error(
        `Asset ${reference.assetId} does not belong to this project.`
      );
    }
    assets.set(reference.assetId, asset);
  }

  // Platform 服务商自行把项目素材上传到业务后端，不需要 BeatAPI 的托管上传。
  const handlesReferencesLocally =
    getActiveGenerationProviderId() === 'platform';
  const localAssets = handlesReferencesLocally
    ? []
    : [...assets.values()].filter(needsManagedGenerationReferenceUpload);
  const deliveryUrls = new Map<string, string>();
  for (const asset of assets.values()) {
    const providerUrl = getProviderGenerationAssetUrl(asset);
    if (providerUrl) deliveryUrls.set(asset.id, providerUrl);
  }
  for (const asset of localAssets) {
    if (asset.storageProvider !== 'local') {
      throw new Error(
        `Asset ${asset.id} does not have a public delivery URL or a readable local file.`
      );
    }
    const filePath = resolveLocalProjectAssetPath({ objectKey: asset.objectKey });
    const fileInfo = await stat(filePath);
    if (!fileInfo.isFile()) {
      throw new Error(`Local file for asset ${asset.id} is unavailable.`);
    }
    const slotId = await claimGenerationUploadSlot({
      intentId,
      projectId: generation.projectId,
    });
    if (!slotId) {
      throw new Error('Generation upload authorization is invalid or expired.');
    }
    try {
      const contentType = getReferenceContentType(asset);
      const bytes = await readFile(filePath);
      const body = new Blob([bytes], { type: contentType });
      const uploaded = await uploadManagedGenerationInput({
        body,
        filename: asset.filename || `${asset.id}.${asset.type}`,
        contentType,
      });
      const completed = await completeGenerationUploadSlot({
        intentId,
        upload: {
          slotId,
          provider: uploaded.provider,
          bucket: uploaded.bucket,
          key: uploaded.key,
          url: uploaded.url,
          filename: asset.filename || `${asset.id}.${asset.type}`,
          mimeType: contentType,
          sizeBytes: body.size,
        },
      });
      if (!completed) {
        throw new Error(
          'Generation upload authorization expired before completion.'
        );
      }
      deliveryUrls.set(asset.id, uploaded.url);
    } catch (error) {
      await releaseGenerationUploadSlot({ intentId, slotId }).catch(
        () => undefined
      );
      throw error;
    }
  }

  return {
    generation: {
      ...generation,
      references: generation.references.map((reference) => ({
        ...reference,
        ...(deliveryUrls.has(reference.assetId)
          ? { deliveryUrl: deliveryUrls.get(reference.assetId) }
          : {}),
      })),
    },
    authorizedDeliveryUrls: [...deliveryUrls.values()],
  };
}

export async function preflightAssetFirstGeneration(source: unknown) {
  let generation = normalizeAssetFirstGenerationRequest(source);
  const reviewedSourceGeneration = generation;
  const provider = getActiveGenerationProvider();
  const requestedModelId = generation.modelId;
  let inputRoles:string[]|undefined;
  if (provider.id === 'platform' && generation.mode !== 'analysis') {
    const me = await fetchStudioMe(currentCookie(), true);
    if (!me) throw new Error('暂时无法读取模型目录，请稍后重试。');
    const match = me.models.find((model) => model.key === requestedModelId && model.type === generation.mode);
    if (!match) throw new Error('该模型已不可用，请重新选择模型。');
    inputRoles=match.inputRoles ?? [];
    const template = platformTemplateId(match, (id) => {
      const candidate = getGenerationModelBinding({ modelId: id, providerId: provider.id });
      return Boolean(candidate && !candidate.retired && getGenerationModelDescriptor(id)?.kind === match.type);
    });
    generation = { ...generation, modelId: template };
  }
  const sourceContext = generation.sourceCardId
    ? await assertCanvasGenerationSource(
        generation.projectId,
        generation.sourceCardId,
        reviewedSourceGeneration,
        generation.modelId
      )
    : undefined;
  if (sourceContext)
    generation = {
      ...generation,
      references: sourceContext.references,
      parameters: sourceContext.parameters,
    };
  const originalPrompt = generation.prompt;
  if (generation.textReferences?.length) {
    const state = await loadProjectWithLatestSnapshot({
      projectId: generation.projectId,
    });
    const cards = Object.fromEntries(
      (state?.snapshot.cards ?? []).map((card) => [card.id, card])
    );
    for (const reference of generation.textReferences) {
      if (cards[reference.cardId]?.kind !== 'text')
        throw new Error('Text reference does not belong to this project.');
    }
    const resolved = resolveCanvasTextReferences({
      cards,
      referenceCardIds: generation.textReferences.map((ref) => ref.cardId),
      prompt: originalPrompt,
    });
    if (
      JSON.stringify(resolved.textReferences) !==
      JSON.stringify(generation.textReferences)
    )
      throw new Error(
        'Referenced text changed. Review the text node and submit again.'
      );
    generation = { ...generation, prompt: resolved.resolvedPrompt };
  }
  const project = await getProject({ projectId: generation.projectId });
  if (!project || project.status !== 'active') throw new Error('Project not found');
  const binding = getGenerationModelBinding({
    modelId: generation.modelId,
    providerId: provider.id,
  });
  if (!binding) {
    throw new Error(
      `Model ${generation.modelId} is not available from ${provider.label}.`
    );
  }
  const descriptor = getGenerationModelDescriptor(generation.modelId);
  if (!descriptor || descriptor.kind !== generation.mode) {
    throw new Error(
      `Model ${generation.modelId} does not support ${generation.mode} generation.`
    );
  }
  const prompt = validateGenerationPrompt(generation.prompt, getGenerationPromptConstraints({ modelId: generation.modelId }));
  if (!prompt.ok) throw new Error(prompt.code === 'PROMPT_TOO_LONG' ? `Prompt must be ${prompt.maxChars} characters or fewer.` : 'Prompt is required.');
  const uniqueAssets = new Map<
    string,
    Awaited<ReturnType<typeof getProjectAssetById>>
  >();
  for (const reference of generation.references) {
    if (!uniqueAssets.has(reference.assetId)) {
      uniqueAssets.set(
        reference.assetId,
        await getProjectAssetById({
          projectId: generation.projectId,
          assetId: reference.assetId,
        })
      );
    }
  }
  const handlesReferencesLocally =
    getActiveGenerationProviderId() === 'platform';
  const expectedUploadCount = handlesReferencesLocally
    ? 0
    : [...uniqueAssets.values()].filter(
        (asset) => asset && needsManagedGenerationReferenceUpload(asset)
      ).length;
  const validationUrls: string[] = [];
  for (const [assetId, asset] of uniqueAssets) {
    if (!asset)
      throw new Error(`Asset ${assetId} does not belong to this project.`);
    if (needsManagedGenerationReferenceUpload(asset)) {
      if (asset.storageProvider !== 'local') throw new Error(`Asset ${assetId} is unavailable.`);
      const file = await stat(resolveLocalProjectAssetPath({ objectKey: asset.objectKey }));
      if (!file.isFile()) throw new Error(`Local file for asset ${assetId} is unavailable.`);
    }
  }
  let frames;
  if(inputRoles && generation.sourceCardId && generation.mode==='video'){
    const imageIds=generation.references.filter(r=>uniqueAssets.get(r.assetId)?.type==='image').map(r=>r.assetId);
    const imageCardIds = sourceContext?.imageCardIds ?? [];
    if (imageCardIds.length !== imageIds.length) throw new Error('图片引用发生变化，请重新检查连线。');
    const legacy = !!(generation.parameters.first_frame || generation.parameters.last_frame);
    if ((generation.parameters.first_frame && !inputRoles.includes('start')) ||
        (generation.parameters.last_frame && !inputRoles.includes('end'))) throw new Error('当前线路不支持原有帧素材，请更换模型。');
    frames=resolveVideoInput(sourceContext?.videoInput,imageCardIds,inputRoles,originalPrompt,legacy);
    if(frames.error)throw new Error(frames.error);
    if(frames.end && imageIds[frames.start-1]===imageIds[frames.end-1])throw new Error('请为首帧和尾帧连接两张不同图片。');
    if((frames.start||frames.end)&&(generation.parameters.first_frame||generation.parameters.last_frame))throw new Error('旧节点已有帧素材，请新建视频节点后重新连接。');
  }
  // Validation uses inert URLs; no file leaves the workspace during preflight.
  const validationRequest = {
    ...generation,
    references: generation.references.map((reference, index) => {
      const asset = uniqueAssets.get(reference.assetId)!;
      const extension = asset.type === 'video' ? 'mp4' : asset.type === 'audio' ? 'mp3' : 'png';
      const deliveryUrl = `https://validation.invalid/reference-${index}.${extension}`;
      validationUrls.push(deliveryUrl);
      return { ...reference, deliveryUrl };
    }),
  };
  const input = await compileAssetFirstGenerationInput({ frames, generation: validationRequest, generationIntentId: '', authorizedDeliveryUrls: validationUrls });
  validateGenerationModelInput({ modelId: generation.modelId, input });
  await provider.assertConfigured?.();
  return {
    generation,
    binding,
    expectedUploadCount,
    originalPrompt,
    sourceContext,
    reviewedSourceGeneration,
    frames, requestedModelId, input,
  };
}

export async function createAssetFirstGenerationIntent(source: unknown) {
  const prepared = await preflightAssetFirstGeneration(source);
  return issueGenerationUploadIntent({
    projectId: prepared.generation.projectId,
    effectId: prepared.binding.effectId,
    expectedUploadCount: prepared.expectedUploadCount,
    ...(prepared.sourceContext
      ? {
          sourceCardId: prepared.sourceContext.sourceCardId,
          sourceContextDigest: prepared.sourceContext.sourceContextDigest,
        }
      : {}),
  });
}

export async function submitAssetFirstGeneration({
  generation: source,
  expectedCredits,
  origin,
  generationIntentId,
}: {
  generation: AssetFirstGenerationRequest | unknown;
  expectedCredits?: number;
  origin: 'ui' | 'mcp' | 'cli' | 'system';
  generationIntentId?: string;
}) {
  const {
    generation,
    binding,
    expectedUploadCount,
    originalPrompt,
    sourceContext,
    reviewedSourceGeneration,
    frames, requestedModelId,
  } = await preflightAssetFirstGeneration(source);
  const intentId =
    generationIntentId ||
    (await issueGenerationUploadIntent({
      projectId: generation.projectId,
      effectId: binding.effectId,
      expectedUploadCount,
      ...(sourceContext
        ? {
            sourceCardId: sourceContext.sourceCardId,
            sourceContextDigest: sourceContext.sourceContextDigest,
          }
        : {}),
    }));
  if (
    (await getGenerationUploadIntentEffectId({
      intentId,
      projectId: generation.projectId,
    })) !== binding.effectId
  ) {
    throw new Error(
      'Generation authorization does not match this project and model.'
    );
  }
  const reviewedIntent = await getGenerationUploadIntentSourceContext({
    intentId,
    projectId: generation.projectId,
  });
  if (
    (reviewedIntent?.sourceCardId ?? null) !==
      (sourceContext?.sourceCardId ?? null) ||
    (reviewedIntent?.sourceContextDigest ?? null) !==
      (sourceContext?.sourceContextDigest ?? null)
  )
    throw new Error(
      'Canvas generation configuration or bindings changed after precheck; review and precheck again.'
    );
  try {
    const prepared = await prepareGenerationReferences({
      generation,
      intentId,
    });
    const input = await compileAssetFirstGenerationInput({
      frames, generation: prepared.generation,
      generationIntentId: intentId,
      authorizedDeliveryUrls: prepared.authorizedDeliveryUrls,
    });
    validateGenerationModelInput({ modelId: generation.modelId, input });
    if (sourceContext) {
      const latest = await assertCanvasGenerationSource(
        generation.projectId,
        sourceContext.sourceCardId,
        reviewedSourceGeneration,
        generation.modelId
      );
      if (latest.sourceContextDigest !== sourceContext.sourceContextDigest)
        throw new Error(
          'Canvas generation configuration or bindings changed before submission; review and precheck again.'
        );
    }
    const result = await submitEffectGeneration({
      effectId: binding.effectId,
      input,
      projectId: generation.projectId,
      generationIntentId: intentId,
      authorizedReferenceUrls: prepared.authorizedDeliveryUrls,
      metadata: {
        origin,
        requestVersion: generation.version,
        logicalModelId: requestedModelId,
        ...(generation.sourceSurface ? { sourceSurface: generation.sourceSurface } : {}),
        expectedCredits,
        ...(sourceContext
          ? {
              canvasSource: sourceContext.provenance,
              sourceContextDigest: sourceContext.sourceContextDigest,
            }
          : {}),
        ...(generation.textReferences?.length
          ? { originalPrompt, textReferences: generation.textReferences }
          : {}),
      },
    });
    const generationId =
      typeof result.body.wmTaskId === 'string' ? result.body.wmTaskId : null;
    if (result.status < 400 && generationId) {
      for (const assetId of new Set(
        generation.references.map((reference) => reference.assetId)
      )) {
        await linkGenerationAsset({
          generationId,
          assetId,
          role: 'input',
        });
      }
    }
    return result;
  } catch (error) {
    await failGenerationUploadIntent({ intentId });
    throw error;
  }
}
