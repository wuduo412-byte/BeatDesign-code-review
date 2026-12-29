import { createFileRoute } from '@tanstack/react-router';
import { validateTrustedWorkspaceJsonMutation } from '@/lib/trusted-local-request';
import { invalidateStudioMe, PLATFORM_BASE_URL } from '@/modules/platform-bridge/server';

const responseHeaders = { 'content-type': 'application/json', 'cache-control': 'no-store' };

async function forward(request: Request, path: '/api/consent' | '/api/local-billing', body?: object) {
  try {
    const response = await fetch(PLATFORM_BASE_URL + path, {
      method: request.method,
      headers: {
        'content-type': 'application/json',
        cookie: request.headers.get('cookie') ?? '',
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      cache: 'no-store',
    });
    if (response.ok && path === '/api/local-billing') {
      invalidateStudioMe(request.headers.get('cookie'));
    }
    return new Response(response.body, { status: response.status, headers: responseHeaders });
  } catch {
    return Response.json({ error: '积分服务暂时不可用。' }, { status: 502 });
  }
}

export const Route = createFileRoute('/api/platform/billing')({
  server: {
    handlers: {
      GET: ({ request }) => forward(request, '/api/consent'),
      POST: async ({ request }) => {
        const trust = validateTrustedWorkspaceJsonMutation(request);
        if (!trust.ok) return Response.json({ error: trust.message }, { status: trust.status });
        const body = await request.json().catch(() => null);
        if (body?.action === 'consent') return forward(request, '/api/consent');
        if (typeof body?.idempotencyKey !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.idempotencyKey)) {
          return Response.json({ error: '无效的充值请求。' }, { status: 400 });
        }
        const idempotencyKey = 'studio:' + body.idempotencyKey;
        if (body.action === 'topup') {
          return forward(request, '/api/local-billing', { action: 'topup', credits: 1000, idempotencyKey });
        }
        if (body.action === 'subscribe') {
          return forward(request, '/api/local-billing', {
            action: 'subscribe', plan: 'plus', interval: 'monthly', credits: 0, idempotencyKey,
          });
        }
        return Response.json({ error: '未知的积分操作。' }, { status: 400 });
      },
    },
  },
});
