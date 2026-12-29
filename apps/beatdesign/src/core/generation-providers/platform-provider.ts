// Platform 生成服务商：复用 BeatDesign 的模型目录与画布入口，
// 实际的提交、扣费、任务登记与退款全部由 Platform 负责。

import { createServerOnlyFn } from '@tanstack/react-start';

import { PlatformAdapter } from '@/core/adapters/platform-adapter';
import { currentCookie } from '@/modules/platform-bridge/request-context';

import { BEATAPI_MODEL_BINDINGS } from './beatapi-provider';
import type { GenerationProviderDefinition } from './contracts';

export const PLATFORM_PROVIDER_ID = 'platform';

// 与 BeatAPI 输入契约保持一致，额外允许首帧/尾帧。
const PLATFORM_INPUT_KEYS = new Set([
  'prompt',
  'aspect_ratio',
  'wmDuration',
  'wmOutputQuality',
  'count',
  'wmSound',
  'mode',
  'image_url',
  'image_urls',
  'video_url',
  'video_urls',
  'audio_url',
  'audio_urls',
  'first_frame',
  'last_frame',
  'analysis_depth',
  'max_output_tokens',
  'sourceVideoDurationSeconds',
  'characterOrientation',
  'backgroundSource',
  'seed',
]);

// 保留完整模型绑定（含视频分析），分析任务在适配器里明确返回未接入。
const PLATFORM_MODEL_BINDINGS = BEATAPI_MODEL_BINDINGS.map(
  ([modelId, effectId, uploadPath, imageBucketName]) => ({
    modelId,
    // 与 BeatAPI 绑定保持一致的退役状态：保留历史记录，不再接新任务。
    retired: [
      'happyhorse-1.0',
      'happyhorse-1.1',
      'kling-2.6-motion-control',
      'kling-3-motion-control',
    ].includes(modelId),
    effectId,
    upstreamModelId: modelId,
    uploadPath,
    imageBucketName,
  })
);

export const platformGenerationProvider: GenerationProviderDefinition = {
  id: PLATFORM_PROVIDER_ID,
  label: 'Platform',
  supports: ['image', 'video'],
  modelBindings: PLATFORM_MODEL_BINDINGS,
  createAdapter: createServerOnlyFn((effect) => new PlatformAdapter(effect)),
  validateInput: createServerOnlyFn((_effect, input) => {
    const unknownKeys = Object.keys(input).filter(
      (key) => !PLATFORM_INPUT_KEYS.has(key)
    );
    if (unknownKeys.length > 0) {
      throw new Error(`Unsupported model parameters: ${unknownKeys.join(', ')}`);
    }
  }),
  assertConfigured: createServerOnlyFn(async () => {
    if (!currentCookie()) {
      throw new Error('请先登录 Platform 账户后再生成。');
    }
  }),
};
