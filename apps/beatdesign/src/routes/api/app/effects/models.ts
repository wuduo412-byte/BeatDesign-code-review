import { createFileRoute } from '@tanstack/react-router';
import { resolveWorkspaceEffectProviderModelVariant } from '@/core/effects/effect-registry';
import { getGenerationModelDescriptor } from '@/core/generation-providers/model-catalog';
import {
  type WorkspaceType,
  getWorkspaceModelsByType,
} from '@/core/effects/workspace-models';
import { mergeStudioCatalog } from '@/modules/platform-bridge/studio-catalog';
import { ACTIVE_GENERATION_PROVIDER_ID } from '@/config/generation-providers';
import { fetchStudioMe } from '@/modules/platform-bridge/server';
import { currentCookie } from '@/modules/platform-bridge/request-context';

const isWorkspaceType = (value: string | null): value is WorkspaceType =>
  value === 'ai-image' || value === 'ai-video';

async function GET({ request }: { request: Request }) {
  const { searchParams } = new URL(request.url);
  const requestedType = searchParams.get('type');
  const types = isWorkspaceType(requestedType)
    ? [requestedType]
    : (['ai-image', 'ai-video'] as const);

  const account = ACTIVE_GENERATION_PROVIDER_ID === 'platform' ? await fetchStudioMe(currentCookie(), true) : null;
  if (ACTIVE_GENERATION_PROVIDER_ID === 'platform' && !account) {
    return Response.json({ error: '暂时无法读取模型目录，请稍后重试。' }, { status: 503 });
  }
  const catalog = account?.models;
  const registryModels = types
    .flatMap((type) =>
      mergeStudioCatalog(getWorkspaceModelsByType(type), catalog, type === "ai-image" ? "image" : "video").map((model) => ({
        ...model,
        workspaceType: type,
      }))
    );
  const models = registryModels.map((model) => {
    const descriptor = getGenerationModelDescriptor(model.beatTemplate ?? model.id);

    return {
      ...model,
      inputSchema: descriptor?.parameterSchema ?? null,
      defaultProviderModelVariant: model.defaultVariant
        ? resolveWorkspaceEffectProviderModelVariant({
            modelId: model.beatTemplate ?? model.id,
            variant: model.defaultVariant,
          })
        : null,
      available: true,
    };
  });

  return Response.json({ models });
}

export const Route = createFileRoute('/api/app/effects/models')({
  server: {
    handlers: { GET },
  },
});
