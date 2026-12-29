import { workspaceGenerationError } from '@/modules/platform-bridge/generation-error';
import { createFileRoute } from '@tanstack/react-router';
import { submitAssetFirstGeneration } from '@/core/generation-providers/submit';
import { validateTrustedWorkspaceJsonMutation } from '@/lib/trusted-local-request';
import { MAX_WORKSPACE_JSON_REQUEST_BYTES, readRequestJsonWithLimit, RequestBodyTooLargeError } from '@/lib/request-body-limit';

async function POST({ request }: { request: Request }) {
  const trust = validateTrustedWorkspaceJsonMutation(request);
  if (!trust.ok) return Response.json({ error: workspaceGenerationError(trust.message, trust.status) }, { status: trust.status });
  try {
    const payload = await readRequestJsonWithLimit<{
      generation: unknown; expectedCredits?: number; generationIntentToken?: string;
    }>(request, MAX_WORKSPACE_JSON_REQUEST_BYTES);
    if (!payload.generation) return Response.json({ error: '请填写生成参数后重试' }, { status: 400 });
    const result = await submitAssetFirstGeneration({
      generation: payload.generation, expectedCredits: payload.expectedCredits,
      generationIntentId: payload.generationIntentToken,
      origin: 'ui',
    });
    const body = result.body;
    if (typeof body.error === 'string') body.error = workspaceGenerationError(body.error, result.status);
    return Response.json(body, { status: result.status });
  } catch (error) {
    return Response.json({ error: workspaceGenerationError(error) }, {
      status: error instanceof RequestBodyTooLargeError ? 413 : 400,
    });
  }
}
export const Route = createFileRoute('/api/effects/generate')({ server: { handlers: { POST } } });
