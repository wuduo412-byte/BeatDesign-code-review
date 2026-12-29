import { createFileRoute } from '@tanstack/react-router';
import { validateTrustedWorkspaceJsonMutation } from '@/lib/trusted-local-request';
import { invalidateStudioMe, PLATFORM_BASE_URL } from '@/modules/platform-bridge/server';

export const Route = createFileRoute('/api/platform/auth')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const trust = validateTrustedWorkspaceJsonMutation(request);
        if (!trust.ok) return Response.json({ error: trust.message }, { status: trust.status });

        const body = await request.json().catch(() => null);
        if (body?.action !== 'logout' &&
            ((body?.action !== 'login' && body?.action !== 'register') ||
              typeof body.email !== 'string' || typeof body.password !== 'string')) {
          return Response.json({ error: '无效的登录请求。' }, { status: 400 });
        }

        try {
          const upstream = await fetch(`${PLATFORM_BASE_URL}/api/local-auth`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              cookie: request.headers.get('cookie') ?? '',
            },
            body: JSON.stringify({ action: body.action, email: body.email, password: body.password }),
            redirect: 'error',
          });
          if (upstream.ok && body.action === 'logout') {
            invalidateStudioMe(request.headers.get('cookie'));
          }
          const headers = new Headers({ 'content-type': 'application/json', 'cache-control': 'no-store' });
          for (const cookie of upstream.headers.getSetCookie()) headers.append('set-cookie', cookie);
          return new Response(upstream.body, { status: upstream.status, headers });
        } catch {
          return Response.json({ error: '账号服务暂时不可用。' }, { status: 502 });
        }
      },
    },
  },
});
