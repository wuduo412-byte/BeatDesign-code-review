import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';

import '@/styles/workbench.css';
import { getLocale } from '@/core/workspace-lib/shims/next-intl-server';
import { useTranslations } from '@/core/workspace-lib/shims/next-intl';

export const Route = createFileRoute('/sign-in')({
  validateSearch: (search: Record<string, unknown>) => ({
    mode: search.mode === 'register' ? 'register' as const : undefined,
    next: typeof search.next === 'string' ? search.next : undefined,
  }),
  loader: () => ({ locale: getLocale() }),
  component: StudioSignIn,
});

function preventSpace(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key === ' ' && !event.nativeEvent.isComposing) event.preventDefault();
}

function removeWhitespace(event: FormEvent<HTMLInputElement>) {
  const input = event.currentTarget;
  const clean = input.value.replace(/\s/g, '');
  if (clean !== input.value) input.value = clean;
}

function StudioSignIn() {
  const { locale } = Route.useLoaderData();
  const t = useTranslations("AppShell.account");
  const { mode } = Route.useSearch();
  const [selectedRegister, setRegister] = useState<boolean | null>(null);
  const register = selectedRegister ?? mode === 'register';
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || pending) return;
    const fields = new FormData(event.currentTarget);
    setError('');
    setPending(true);

    try {
      const response = await fetch('/api/platform/auth', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-beatapi-workspace-request': '1' },
        body: JSON.stringify({
          action: register ? 'register' : 'login',
          email: fields.get('email'),
          password: fields.get('password'),
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        const message = payload.error?.message ?? payload.error;
        setError(t(response.status === 401 ? 'invalidCredentials' :
          typeof message === 'string' && message.includes('already registered') ? 'alreadyRegistered' : 'signInError'));
        return;
      }

      const next = new URLSearchParams(window.location.search).get('next') ?? '';
      const workbench = /^workbench\/(studio|boards|history|board-history|materials|session\/[a-zA-Z0-9_-]+)$/.exec(next);
      if (workbench) {
        const home = locale === 'zh' || locale === 'ja' ? '/' + locale : '/';
        window.location.assign(home + (workbench[1] === 'studio' ? '' : '#' + workbench[1]));
        return;
      }
      const workspacePath = /^\/(?:zh\/|ja\/)?(?:studio|canvas|projects|editor|assets)(?:\/|\?|$)/;
      window.location.assign(
        workspacePath.test(next) && !/[\\\r\n]/.test(next) &&
            workspacePath.test(new URL(next, window.location.origin).pathname)
          ? next
          : (locale === 'zh' || locale === 'ja' ? '/' + locale : '') + '/projects'
      );
    } catch {
      setError(t('offline'));
    } finally {
      setPending(false);
    }
  }

  const title = t(register ? 'registerTitle' : 'signInTitle');
  const inputClass = 'rounded-2xl border border-white/15 bg-[#181818] px-4 py-3 text-white focus:border-white/60';

  return (
    <div className="wb-shell wb-auth">
      <main className="mx-auto w-full max-w-md px-5 py-16 sm:py-24">
        <div className="rounded-2xl border border-white/10 bg-white/5 p-6 sm:p-8">
          <h1 className="beat-product-display text-3xl font-semibold">{title}</h1>
          <p className="mt-2 text-sm text-white/65">{t('signInDescription')}</p>
          <form method="post" action="/api/platform/auth" onSubmit={submit} className="mt-6 flex flex-col gap-4">
            <label className="flex flex-col gap-2 text-sm">
              {t('email')}
              <input name="email" type="email" autoComplete="email" required disabled={!ready} onKeyDown={preventSpace} onInput={removeWhitespace} className={inputClass} />
            </label>
            <label className="flex flex-col gap-2 text-sm">
              {t('password')}
              <input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={6} disabled={!ready} onKeyDown={preventSpace} onInput={removeWhitespace} className={inputClass} />
            </label>
            {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
            <button data-glass-action="solid" disabled={!ready || pending} className="wb-primary px-4 py-3 font-semibold disabled:opacity-60">
              {t(pending ? 'submitting' : register ? 'registerSubmit' : 'signInSubmit')}
            </button>
          </form>
          <button data-glass-action="frost" type="button" disabled={!ready || pending} onClick={() => { setRegister(!register); setError(''); }} className="mt-5 px-3 py-2 text-sm text-[var(--beat-accent)]">
            {t(register ? 'goSignIn' : 'goRegister')}
          </button>
        </div>
      </main>
    </div>
  );
}
