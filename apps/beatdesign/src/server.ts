import handler from '@tanstack/react-start/server-entry';
import { isTrustedWorkspaceHost } from './lib/trusted-workspace-host';
import { fetchStudioMe, readStudioSession, isDocumentRequest, loginUrl, canonicalStudioUrl, needsIdentity } from './modules/platform-bridge/server';
import { runWithIdentity } from './modules/platform-bridge/request-context';

import { getWwwRedirectLocation } from './lib/canonical-url';
import { normalizeProjectAssetMediaRequest } from './lib/project-asset-media-request';
import { paraglideMiddleware } from './paraglide/server.js';

// Custom server entry — wraps every request in Paraglide's middleware so
// getLocale() resolves per-request (AsyncLocalStorage) during SSR.
export async function fetch(req: Request): Promise<Response> {
  if (!isTrustedWorkspaceHost(req)) return new Response('Untrusted workspace host.', {status:403});

  const requestPath = new URL(req.url).pathname;
  // SaaS 的供应商密钥与存储配置由服务端管理。
  if (/^\/(?:zh\/|ja\/)?api\/config\/(?:beatapi|storage)\/?$/i.test(requestPath)) {
    return Response.json({ code: -1, message: '配置由平台管理员管理。' }, { status: 403 });
  }

  const cookieHeader = req.headers.get('cookie');
  let documentUser: string | undefined;
  // Keep public pages available without requiring an active session.
  if (isDocumentRequest(req)) {
    // 统一到 localhost，避免 Cookie 因主机名不同而丢失。
    const canonical = canonicalStudioUrl(req.url);
    if (canonical) return new Response(null, { status: 302, headers: { Location: canonical } });

    const pathname = new URL(req.url).pathname.replace(/^\/(?:zh|ja)(?=\/|$)/, '');
    const isPublicPage = ['', '/', '/sign-in', '/privacy-policy', '/terms-of-service'].includes(pathname);
    if (!isPublicPage) {
      try {
        const me = await readStudioSession(cookieHeader);
        if (!me) return new Response(null, { status: 302, headers: { Location: loginUrl(req.url) } });
        documentUser = me.user.id;
      } catch {
        const message = requestPath.startsWith('/zh/') ? '账号服务暂时不可用，请稍后刷新重试。' :
          requestPath.startsWith('/ja/') ? 'アカウントサービスに接続できません。しばらくしてから再読み込みしてください。' :
            'The account service is temporarily unavailable. Reload to try again.';
        return new Response(message, { status: 503, headers: { 'cache-control': 'no-store', 'content-type': 'text/plain; charset=utf-8' } });
      }
    }
  }
  const redirectLocation = getWwwRedirectLocation(req.url);
  if (redirectLocation) {
    return new Response(null, {
      status: 301,
      headers: {
        Location: redirectLocation,
      },
    });
  }

  const routedRequest = normalizeProjectAssetMediaRequest(req);

  // 数据归属依赖请求级身份：把 Platform 会话用户带进本次请求的 AsyncLocalStorage。
  const identity = needsIdentity(req)
    ? {
        userId: documentUser ?? (await fetchStudioMe(cookieHeader))?.user?.id ?? null,
        cookie: cookieHeader,
      }
    : { userId: null, cookie: null };

  return runWithIdentity(identity, () =>
    paraglideMiddleware(routedRequest, () => handler.fetch(routedRequest))
  );
}

export default { fetch };
