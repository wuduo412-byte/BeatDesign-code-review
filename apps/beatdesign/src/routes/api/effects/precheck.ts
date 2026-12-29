import { platformQuote } from '@/core/adapters/platform-adapter';
import { workspaceGenerationError } from '@/modules/platform-bridge/generation-error';
import { createFileRoute } from '@tanstack/react-router';
import { normalizeAssetFirstGenerationRequest } from '@/core/commands/generation-contract';
import { createAssetFirstGenerationIntent, preflightAssetFirstGeneration } from '@/core/generation-providers/submit';
import { expireGenerationUploadIntents, GenerationIntentQuotaError } from '@/core/effects/generation-upload-intent';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { validateTrustedWorkspaceJsonMutation } from '@/lib/trusted-local-request';
import {
  MAX_WORKSPACE_JSON_REQUEST_BYTES,
  readRequestJsonWithLimit,
  RequestBodyTooLargeError,
} from '@/lib/request-body-limit';

async function POST({ request }: { request: Request }) {
  const trust = validateTrustedWorkspaceJsonMutation(request);
  if (!trust.ok) {
    return Response.json({ error: workspaceGenerationError(trust.message, trust.status) }, { status: trust.status });
  }
  let payload: { generation?: unknown; validateOnly?: boolean; preview?: {modelId:string;type:"image"|"video";input:Record<string,unknown>} };
  try {
    payload = await readRequestJsonWithLimit(request, MAX_WORKSPACE_JSON_REQUEST_BYTES);
  } catch (error) {
    return Response.json({ error: error instanceof RequestBodyTooLargeError ? '提交内容过大，请删减后重试' : '提交参数无效' }, { status: error instanceof RequestBodyTooLargeError ? 413 : 400 });
  }
  try {
    if (payload?.preview) {
      const {modelId,type,input} = payload.preview;
      if (!modelId || !input || (type!=='image' && type!=='video')) return Response.json({error:'参数无效'},{status:400});
      return Response.json(await platformQuote(modelId,type,input));
    }
    const generation = normalizeAssetFirstGenerationRequest(payload?.generation);
    // 预检也要校验项目归属，避免给别人的项目申请上传凭证。
    const { assertProjectAccess } = await import('@/modules/platform-bridge/ownership');
    const denied = generation.projectId
      ? await assertProjectAccess(generation.projectId)
      : null;
    if (denied) return Response.json({ error: workspaceGenerationError(null, denied.status) }, { status: denied.status });
    const limited = enforceMinIntervalRateLimit(request, {
      intervalMs: 500,
      keyPrefix: payload.validateOnly === true ? 'generation-validate' : 'generation-precheck',
      extraKey: generation.projectId,
      includeCookie: false,
    });
    if (limited) return Response.json({ error: workspaceGenerationError(null, limited.status) }, { status: limited.status, headers: limited.headers });
    if (payload.validateOnly === true) {
      const prepared = await preflightAssetFirstGeneration(generation);
      const quote = generation.mode === 'image' || generation.mode === 'video'
        ? await platformQuote(prepared.requestedModelId,generation.mode,prepared.input) : undefined;
      return Response.json({success:true,quote});
    }
    await expireGenerationUploadIntents();
    const uploadIntentToken = await createAssetFirstGenerationIntent(generation);
    return Response.json({ success: true, uploadIntentToken });
  } catch (error) {
    return Response.json(
      { error: workspaceGenerationError(error, error instanceof GenerationIntentQuotaError ? 429 : 400) },
      { status: error instanceof GenerationIntentQuotaError ? 429 : 400 }
    );
  }
}

export const Route = createFileRoute('/api/effects/precheck')({
  server: { handlers: { POST } },
});
