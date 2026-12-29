import { updateGenerationById } from '@/core/effects/record-generation';
import { workspaceGenerationError } from '@/modules/platform-bridge/generation-error';
// Platform 生成适配器：把 BeatDesign 原版生图/生视频入口接到 Platform 任务接口。
// 客户会话、扣费、任务登记、失败退款都由 Platform 负责；
// BeatDesign 只负责提交、等待结果，并把结果落回项目素材库与画布节点。

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { BaseAdapter, type GenerationResult } from './base-adapter';
import {
  LOCAL_PROJECT_ASSET_BUCKET,
  LOCAL_PROJECT_ASSET_PROVIDER,
  persistLocalProjectAsset,
  resolveLocalProjectAssetPath,
} from '@/core/projects/local-project-assets';
import {
  getProjectAssetById,
  linkGenerationAsset,
  recordUserAsset,
} from '@/core/workspace-lib/assets/user-assets';
import {
  currentCookie,
  currentGenerationScope,
} from '@/modules/platform-bridge/request-context';
import { PLATFORM_BASE_URL, fetchStudioMe } from '@/modules/platform-bridge/server';

import { cropStudioModel, platformTemplateId, type StudioCatalogModel } from '@/modules/platform-bridge/studio-catalog';



const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const assetIdFor = (projectId: string, jobId: string, url: string, index: number) =>
  createHash('sha256')
    .update(`platform\0${projectId}\0${jobId}\0${index}\0${url}`)
    .digest('hex');

async function resolvePlatformModel({
  beatModelId,
  type,
  cookie,
}: {
  beatModelId: string;
  type: 'image' | 'video';
  cookie: string;
}): Promise<StudioCatalogModel> {
  const me = await fetchStudioMe(cookie, true);
  const models = (me?.models ?? []).filter((model) => model.type === type);
  if (models.length === 0) {
    throw new Error(
      `运营后台没有启用的${type === 'video' ? '视频' : '图片'}模型，请联系管理员在配置页启用。`,
    );
  }
  const direct = models.find((model) => model.key === beatModelId);
  if (direct) return direct;
  throw new Error("该模型暂时不可用，请稍后再试或联系客服");
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

type RefRole = 'start' | 'end' | 'reference';
type UploadedRef = { path: string; role: RefRole };

const LOCAL_ASSET_URL = /^\/api\/app\/projects\/([^/]+)\/assets\/([^/?#]+)/;

/** 把项目内素材上传到 Platform 的私有存储，返回其存储路径（随任务提交）。 */
async function uploadReference({
  url,
  role,
  projectId,
  cookie,
}: {
  url: string;
  role: RefRole;
  projectId: string;
  cookie: string;
}): Promise<UploadedRef> {
  const match = url.match(LOCAL_ASSET_URL);
  if (!match) throw new Error(`引用素材不是项目内文件：${url}`);

  // 归属校验：素材必须属于当前客户的项目，否则视为不存在。
  const asset = await getProjectAssetById({
    projectId,
    assetId: match[2],
  });
  if (!asset) throw new Error('引用素材不存在或不属于当前客户。');

  const bytes = await readFile(
    resolveLocalProjectAssetPath({ objectKey: asset.objectKey }),
  );
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(bytes)], {
      type: asset.mimeType ?? 'application/octet-stream',
    }),
    asset.filename ?? `${match[2]}.png`,
  );

  const response = await fetch(`${PLATFORM_BASE_URL}/api/upload`, {
    method: 'POST',
    headers: { cookie },
    body: form,
  });
  const json = (await response.json().catch(() => ({}))) as {
    path?: string;
    error?: string;
    needConsent?: boolean;
  };
  if (response.status === 428 || json.needConsent) {
    throw new Error(
      '请先在 Platform 积分页点击「确认素材上传协议」，再使用参考图/首尾帧。',
    );
  }
  if (!response.ok || !json.path) {
    throw new Error(json.error ?? `引用素材上传失败（${response.status}）`);
  }
  return { path: json.path, role };
}

/** 从编译后的生成输入里取出参考图、首帧、尾帧。 */
function collectReferences(payload: Record<string, unknown>): {
  url: string;
  role: RefRole;
}[] {
  const entries: { url: string; role: RefRole }[] = [];
  const push = (value: unknown, role: RefRole) => {
    const url = readString(value);
    if (url) entries.push({ url, role });
  };
  push(payload.first_frame, 'start');
  push(payload.last_frame, 'end');
  for (const key of ['image_urls'] as const) {
    if (Array.isArray(payload[key])) {
      for (const item of payload[key]) push(item, 'reference');
    }
  }
  for (const key of ['video_urls', 'audio_urls'] as const) {
    if (Array.isArray(payload[key]) && payload[key].length > 0) {
      throw new Error('视频/音频参考暂未接入 Platform，请改用图片参考。');
    }
  }
  return entries;
}

async function persistPlatformOutputs({
  projectId,
  generationId,
  jobId,
  sample,
  platformModel,
  outputs,
  type,
  cookie,
}: {
  projectId: string;
  generationId: string | null;
  jobId: string;
  platformModel: string;
  sample: boolean;
  outputs: string[];
  type: 'image' | 'video';
  cookie: string;
}): Promise<{ assetId: string; publicUrl: string }[]> {
  const persisted: { assetId: string; publicUrl: string }[] = [];

  for (const [index, outputUrl] of outputs.entries()) {
    const absolute = /^https?:\/\//i.test(outputUrl)
      ? outputUrl
      : `${PLATFORM_BASE_URL}${outputUrl}`;
    const response = await fetch(absolute, {
      headers: new URL(absolute).origin === new URL(PLATFORM_BASE_URL).origin ? { cookie } : {},
      redirect: "error",
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) {
      throw new Error(`无法下载生成结果（${response.status}）`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    const mimeType =
      response.headers.get('content-type')?.split(';')[0]?.trim() ||
      (type === 'video' ? 'video/mp4' : 'image/png');
    const extension = mimeType.includes('svg')
      ? 'svg'
      : mimeType.includes('webp')
        ? 'webp'
        : mimeType.includes('jpeg') || mimeType.includes('jpg')
          ? 'jpg'
          : type === 'video'
            ? 'mp4'
            : 'png';
    const suffix = outputs.length > 1 ? `-${index + 1}` : '';

    const stored = await persistLocalProjectAsset({
      projectId,
      assetId: assetIdFor(projectId, jobId, absolute, index),
      // 文件名带 sample 前缀，在素材库与时间线里一眼可辨。
      filename: `${sample ? "sample" : "generated"}-${jobId.slice(0, 8)}${suffix}.${extension}`,
      mimeType,
      bytes,
    });

    const assetId = await recordUserAsset({
      id: stored.assetId,
      type: type === 'video' ? 'video' : 'image',
      source: 'provider',
      assetClass: sample ? 'sample' : 'generated',
      storageProvider: LOCAL_PROJECT_ASSET_PROVIDER,
      bucket: LOCAL_PROJECT_ASSET_BUCKET,
      objectKey: stored.objectKey,
      publicUrl: stored.publicUrl,
      filename: stored.filename,
      mimeType,
      sizeBytes: stored.sizeBytes,
      sha256: stored.sha256,
      originProjectId: projectId,
      metadata: {
        sample,
        label: sample ? '模拟样例' : '生成结果',
        provider: 'platform',
        platformJobId: jobId,
        platformModel,
        providerUrl: absolute,
      },
    });

    if (generationId) {
      await linkGenerationAsset({ generationId, assetId, role: 'output' });
    }
    persisted.push({ assetId, publicUrl: stored.publicUrl });
  }

  return persisted;
}

async function platformParameters(platformModel: StudioCatalogModel, payload: Record<string,unknown>) {
    const type = platformModel.type;
    // 只透传 Platform 已验证过的参数键，其余走后台默认值。
    const params: Record<string, unknown> = {};
    const aspectRatio = readString(payload.aspect_ratio);
    const allowed = platformModel.allowed;
    const templates = (await import('@/core/effects/workspace-models')).getWorkspaceModelsByType(type === 'video' ? 'ai-video' : 'ai-image')
      .filter((model) => model.available !== false);
    const templateId = platformTemplateId(platformModel, (id) => templates.some((model) => model.id === id));
    const template = allowed && templates.find((model) => model.id === templateId);
    const visible = template ? cropStudioModel(template, allowed) : undefined;
    if (aspectRatio && (platformModel.channelModel || !allowed?.aspect_ratio ||
      (visible?.supportedAspectRatios?.length || visible?.referenceOnlyAspectRatios?.length))) params.aspect_ratio = aspectRatio === 'adaptive' ? 'auto' : aspectRatio;
    const resolution = readString(payload.wmOutputQuality);
    const spec = platformModel.pricingOptions;
    const normalize = (value:string) => value.toLowerCase().replace(/^2160p$/, '4k');
    const nativeResolution = resolution && spec?.resolution?.find(v=>normalize(v) === normalize(resolution));
    if (nativeResolution) params.resolution = nativeResolution;
    else if ((platformModel.channelModel || visible?.supportedOutputQualities?.length) && allowed?.resolution && resolution) params.resolution = resolution;
    if (spec?.quality?.includes(String(payload.quality))) params.quality = payload.quality;
    if (typeof payload.generate_audio === 'boolean') params.generate_audio = payload.generate_audio;
    const duration = readString(payload.wmDuration);
    if (duration && (platformModel.channelModel || spec?.seconds?.length || (visible?.supportedDurations?.length && allowed?.seconds))) params.seconds = parseInt(duration, 10);
    if (type === "image" && typeof payload.count === 'number') params.count = payload.count;
    return params;
}

export async function platformQuote(modelId:string, type:'image'|'video', input:Record<string,unknown>) {
  const cookie = currentCookie();
  if (!cookie) throw new Error('请先登录后再生成');
  const model = await resolvePlatformModel({ beatModelId:modelId, type, cookie });
  const params = await platformParameters(model,input);
  const response = await fetch(PLATFORM_BASE_URL+'/api/generate', {
    method:'POST', headers:{'content-type':'application/json',cookie},cache:'no-store',
    body:JSON.stringify({quoteOnly:true,model:model.key,params}),
  });
  const price = await response.json();
  if (!response.ok) throw new Error(workspaceGenerationError(price.error, response.status, 'quote'));
  if (!Number.isSafeInteger(price.credits) || !Number.isSafeInteger(price.units))
    throw new Error('暂时无法可靠预估积分，请稍后重试。');
  return {credits:price.credits, units:price.units};
}

export class PlatformAdapter extends BaseAdapter {
  async createGeneration(input: unknown): Promise<GenerationResult> {
    const cookie = currentCookie();
    const scope = currentGenerationScope();
    if (!cookie) {
      return { status: 'failed', error: '请先登录后再提交生成任务。' };
    }
    if (!scope?.projectId) {
      return { status: 'failed', error: '生成任务缺少项目归属。' };
    }

    const payload = (input && typeof input === 'object' ? input : {}) as Record<
      string,
      unknown
    >;
    if (this.effect.type === 3) {
      return {
        status: 'failed',
        error: '视频分析暂未接入 Platform 体验版。',
      };
    }
    const prompt = readString(payload.prompt);
    if (!prompt) return { status: 'failed', error: '请输入提示词。' };

    const type: 'image' | 'video' = this.effect.type === 1 ? 'video' : 'image';

    let platformModel: StudioCatalogModel;
    try {
      platformModel = await resolvePlatformModel({
        beatModelId: scope.modelId,
        type,
        cookie,
      });
    } catch (cause) {
      return {
        status: 'failed',
        error: workspaceGenerationError(cause),
      };
    }

    const params = await platformParameters(platformModel, payload);

    // 参考图 / 首帧 / 尾帧：先上传到 Platform 私有存储，再随任务提交。
    let inputRefs: UploadedRef[] = [];
    try {
      const references = collectReferences(payload);
      if (type === 'image' && platformModel.maxReferenceImages != null && references.length > platformModel.maxReferenceImages)
        throw new Error('当前线路最多支持 '+platformModel.maxReferenceImages+' 张参考图，请调整素材。');
      const uploaded = new Map<string, UploadedRef>();
      for (const reference of references) {
        const cacheKey = `${reference.role}:${reference.url}`;
        if (uploaded.has(cacheKey)) continue;
        const result = await uploadReference({
          url: reference.url,
          role: reference.role,
          projectId: scope.projectId,
          cookie,
        });
        uploaded.set(cacheKey, result);
        inputRefs.push(result);
      }
    } catch (cause) {
      return {
        status: 'failed',
        error: workspaceGenerationError(cause),
      };
    }

    let submit: Response;
    try {
      submit = await fetch(`${PLATFORM_BASE_URL}/api/generate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie,
          ...(scope.generationId ? { 'Idempotency-Key': scope.generationId } : {}) },
        body: JSON.stringify({
          model: platformModel.key,
          expectedCredits: scope.expectedCredits,
          prompt,
          params,
          ...(inputRefs.length > 0 ? { inputRefs } : {}),
        }),
        cache: 'no-store',
      });
    } catch (cause) {
      return {
        status: 'failed',
        error: workspaceGenerationError(cause),
      };
    }

    const created = (await submit.json().catch(() => ({}))) as {
      id?: string;
      jobId?: string;
      status?: string;
      error?: string;
    };
    const jobId = created.jobId ?? created.id;
    if (!submit.ok || !jobId || created.status === 'failed') {
      return { status: 'failed', error: workspaceGenerationError(created.error, submit.status) };
    }

    // Keep the existing server-side poller. Publish only confirmed states to project history.
    let previous = '';
    async function publish(state: string) {
      if (!scope?.generationId || previous === state) return;
      const saved = await updateGenerationById({
        id: scope.generationId,
        status: state === 'processing' ? 'processing' : 'pending',
        output: { platformJobId: jobId, sourceCardId: scope.sourceCardId, waitState: state, mediaType: type },
      });
      if (saved) previous = state;
    }
    await publish('submitted');
    for (let attempt = 0; attempt < 240; attempt++) {
      await sleep(attempt < 5 ? 300 : attempt < 80 ? 750 : 5000);
      let poll: Response;
      try {
        poll = await fetch(`${PLATFORM_BASE_URL}/api/jobs/${jobId}`, {
          headers: { cookie },
          cache: 'no-store',
        });
      } catch {
        await publish('uncertain');
        continue;
      }
      if (poll.status === 401 || poll.status === 403 || poll.status === 404) break;
      if (!poll.ok) {
        await publish('uncertain');
        continue;
      }
      const job = (await poll.json().catch(() => ({}))) as {
        status?: string;
        sample?: boolean;
        statusUnavailable?: boolean;
        outputs?: string[];
        outputUrl?: string | null;
        error?: string | null;
      };

      if (job.statusUnavailable || !job.status) {
        await publish('uncertain');
        continue;
      }
      if (job.status === 'succeeded') {
        const outputs = job.outputs?.length
          ? job.outputs
          : job.outputUrl
            ? [job.outputUrl]
            : [];
        if (outputs.length === 0) {
          return { status: 'failed', error: '任务成功但没有返回结果文件。' };
        }
        try {
          const stored = await persistPlatformOutputs({
            sample: job.sample !== false,
            projectId: scope.projectId,
            generationId: scope.generationId,
            jobId,
            platformModel: platformModel.key,
            outputs,
            type,
            cookie,
          });
          return {
            status: 'succeeded',
            output: {
              sample: job.sample !== false,
              label: job.sample === false ? '生成结果' : '模拟样例',
              provider: 'platform',
              providerTaskId: jobId,
              mediaType: type,
              platformJobId: jobId,
              platformModel: platformModel.key,
              platformLabel: platformModel.label,
              sourceCardId: scope.sourceCardId,
              resultUrl: stored[0]?.publicUrl ?? null,
              outputs: stored.map((item) => item.publicUrl),
              assetIds: stored.map((item) => item.assetId),
            },
          };
        } catch (cause) {
          return {
            status: 'failed',
            error: workspaceGenerationError(cause),
          };
        }
      }

      if (job.status === 'failed') {
        return {
          status: 'failed',
          error: workspaceGenerationError(job.error),
          output: { sample: job.sample !== false, provider: 'platform', providerTaskId: jobId },
        };
      }
      await publish(job.status === 'queued' || job.status === 'processing' ? job.status : 'submitted');
    }
    return {
      status: 'pending',
      output: { platformJobId: jobId, waitState: 'uncertain', sourceCardId: scope.sourceCardId, mediaType: type },
    };
  }
}
