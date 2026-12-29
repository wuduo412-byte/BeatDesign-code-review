import { getCompletedIntentUploads } from '@/core/effects/generation-upload-intent';
import { getProjectAssetById } from '@/core/workspace-lib/assets/user-assets';

import type { AssetFirstGenerationRequest } from './generation-contract';

const MEDIA_PARAMETER_KEYS = new Set([
  'prompt',
  'placement',
  'image_url',
  'image_urls',
  'video_url',
  'video_urls',
  'audio_url',
  'audio_urls',
  'first_frame',
  'last_frame',
  'callBackUrl',
  'callbackUrl',
]);

export class GenerationReferenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GenerationReferenceError';
  }
}

export async function compileAssetFirstGenerationInput({
  generation,
  generationIntentId,
  frames, authorizedDeliveryUrls = [],
}: {
  generation: AssetFirstGenerationRequest;
  generationIntentId: string;
  frames?: {start:number;end:number};
  authorizedDeliveryUrls?: string[];
}) {
  const uploads = (await getCompletedIntentUploads({
    intentId: generationIntentId,
  })) as Array<{ publicUrl: string | null }>;
  const uploadedUrls = new Set(
    uploads
      .map((upload: { publicUrl: string | null }) => upload.publicUrl?.trim())
      .filter((url: string | undefined): url is string => Boolean(url))
  );
  const verifiedDeliveryUrls = new Set(
    authorizedDeliveryUrls.map((url) => url.trim()).filter(Boolean)
  );
  const imageUrls: string[] = [];
  const videoUrls: string[] = [];
  const audioUrls: string[] = [];

  for (const reference of generation.references) {
    const asset = await getProjectAssetById({
      projectId: generation.projectId,
      assetId: reference.assetId,
    });
    if (!asset) {
      throw new GenerationReferenceError(
        `Asset ${reference.assetId} does not belong to this project.`
      );
    }
    const deliveryUrl = reference.deliveryUrl?.trim() || asset.publicUrl.trim();
    if (
      deliveryUrl !== asset.publicUrl.trim() &&
      !uploadedUrls.has(deliveryUrl) &&
      !verifiedDeliveryUrls.has(deliveryUrl)
    ) {
      throw new GenerationReferenceError(
        `Delivery URL for asset ${reference.assetId} is not authorized by this generation intent.`
      );
    }

    if (reference.role === 'audio_track' || asset.type === 'audio') {
      audioUrls.push(deliveryUrl);
      continue;
    }
    if (asset.type === 'video') {
      videoUrls.push(deliveryUrl);
      continue;
    }
    if (asset.type !== 'image') {
      throw new GenerationReferenceError(
        `Asset ${reference.assetId} has an unsupported media type.`
      );
    }
    imageUrls.push(deliveryUrl);
  }

  const parameters = Object.fromEntries(
    Object.entries(generation.parameters).filter(
      ([key]) => !MEDIA_PARAMETER_KEYS.has(key)
    )
  );
  // 首帧/尾帧：仍由显式参数提供（画布的帧对模型），保留在编译结果里，
  // 由服务商适配器转成 start/end 引用。
  const explicitFrame = (key: 'first_frame' | 'last_frame') => {
    const value = generation.parameters[key];
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  };
  const firstFrame = frames?.start ? imageUrls[frames.start-1] : explicitFrame('first_frame');
  const lastFrame = frames?.end ? imageUrls[frames.end-1] : explicitFrame('last_frame');
  const ordinary=imageUrls.filter((_,i)=>i+1!==frames?.start&&i+1!==frames?.end);
  return {
    ...parameters,
    prompt: generation.prompt,
    ...(ordinary.length > 0 ? { image_urls: [...new Set(ordinary)] } : {}),
    ...(videoUrls.length > 0 ? { video_urls: [...new Set(videoUrls)] } : {}),
    ...(audioUrls.length > 0 ? { audio_urls: [...new Set(audioUrls)] } : {}),
    ...(firstFrame ? { first_frame: firstFrame } : {}),
    ...(lastFrame ? { last_frame: lastFrame } : {}),
    ...(generation.mode === 'analysis' && videoUrls[0]
      ? { video_url: videoUrls[0] }
      : {}),
  };
}
