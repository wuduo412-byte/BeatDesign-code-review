import { createFileRoute } from '@tanstack/react-router';
import { ACTIVE_GENERATION_PROVIDER_ID } from '@/config/generation-providers';
import { currentCookie } from '@/modules/platform-bridge/request-context';
import { fetchStudioMe } from '@/modules/platform-bridge/server';
import { platformTemplateId } from '@/modules/platform-bridge/studio-catalog';
import { listGenerationModelDescriptors } from '@/core/generation-providers/model-catalog';

async function GET({ request }: { request: Request }) {
  const ids = new Set((new URL(request.url).searchParams.get('ids') ?? '').split(','));
  const descriptors = listGenerationModelDescriptors();
  if (ACTIVE_GENERATION_PROVIDER_ID === 'platform') {
    const account = await fetchStudioMe(currentCookie(), true);
    if (!account) return Response.json({ error: '暂时无法读取模型目录，请稍后重试。' }, { status: 503 });
    const effects = Object.fromEntries(account.models.filter((model) => ids.has(model.key)).flatMap((model) => {
      const candidates = descriptors.filter((descriptor) => descriptor.kind === model.type);
      const template = platformTemplateId(model, (id) => candidates.some((descriptor) => descriptor.id === id));
      const descriptor = candidates.find((candidate) => candidate.id === template);
      return descriptor ? [[model.key, { id: model.key, name: model.label, inputSchema: descriptor.parameterSchema }]] : [];
    }));
    return Response.json({ effects });
  }
  const effects = Object.fromEntries(descriptors
    .filter((model) => ids.has(model.id))
    .map((model) => [model.id, { id: model.id, name: model.name, inputSchema: model.parameterSchema }]));
  return Response.json({ effects });
}
export const Route = createFileRoute('/api/effects/metadata')({ server: { handlers: { GET } } });
