import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { UserRound } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Link, useCurrentLocale } from '@/core/i18n/navigation';
import { useTranslations } from '@/core/workspace-lib/shims/next-intl';
import { apiJsonGet, apiJsonPost } from '@/lib/api-client';
import { platformAccountKey, usePlatformAccount } from '@/modules/platform-bridge/use-studio-catalog';
import type { StudioMe } from '@/modules/platform-bridge/server';

type BillingAction = 'topup' | 'subscribe' | 'consent';

const controlClass = 'inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/10 bg-white/[0.035] px-2.5 py-1.5 text-xs font-semibold hover:bg-white/[0.075] disabled:opacity-50';
const dialogClass = 'border-white/10 bg-[#111214] text-[#f6f6f4]';

export function PlatformAccountBadge({ compact = false, signInHref }: { compact?: boolean; signInHref?: string }) {
  const locale = useCurrentLocale();
  const t = useTranslations('AppShell.account');
  const queryClient = useQueryClient();
  const account = usePlatformAccount();
  const me = account.data;
  const [consented, setConsented] = useState<boolean | null>(null);
  const [pending, setPending] = useState<BillingAction | null>(null);
  const [notice, setNotice] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const [accountError, setAccountError] = useState('');

  async function signOut() {
    setSigningOut(true);
    setAccountError('');
    try {
      await apiJsonPost('/api/platform/auth', { action: 'logout' });
      queryClient.setQueryData(platformAccountKey, null);
      const prefix = locale === 'zh' || locale === 'ja' ? '/' + locale : '';
      window.location.replace(prefix + '/sign-in');
    } catch {
      setAccountError(t('signOutError'));
      setSigningOut(false);
    }
  }

  async function readConsent() {
    setConsented(null);
    try {
      const result = await apiJsonGet<{ consented: boolean }>('/api/platform/billing');
      setConsented(result.consented);
    } catch {
      setNotice(t('consentLoadError'));
    }
  }

  async function apply(action: BillingAction) {
    setPending(action);
    setNotice('');
    try {
      const result = await apiJsonPost<{ balance?: number; plan?: string }>(
        '/api/platform/billing', { action, idempotencyKey: crypto.randomUUID() },
      );
      if (action === 'consent') {
        setConsented(true);
        setNotice(t('consentDone'));
      } else {
        await queryClient.cancelQueries({ queryKey: platformAccountKey });
        queryClient.setQueryData<StudioMe | null>(platformAccountKey, (current) => current && ({
          ...current,
          balance: result.balance ?? current.balance,
          plan: result.plan ?? current.plan,
        }));
        setNotice(t(action === 'topup' ? 'topupDone' : 'plusDone'));
      }
    } catch {
      setNotice(t('actionError'));
    } finally {
      setPending(null);
    }
  }

  if (me === undefined) {
    return account.isError ? (
      <button data-glass-action="solid" type="button" className={controlClass} disabled={account.isFetching}
        onClick={() => void account.refetch()}>{t('retryAccount')}</button>
    ) : null;
  }
  if (me === null) return signInHref
    ? <a data-glass-action="solid" className={controlClass} href={signInHref}>{t('signIn')}</a>
    : <Link data-glass-action="solid" href="/sign-in" reloadDocument className={controlClass}>{t('signIn')}</Link>;

  return (
    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
      <Dialog>
        <DialogTrigger data-glass-action="menu" className={controlClass} aria-label={t('title')} title={me.user.email}>
          <UserRound className="size-3.5" aria-hidden="true" />
          {!compact && <span className="hidden max-w-[120px] truncate lg:inline">{me.user.email}</span>}
        </DialogTrigger>
        <DialogContent className={dialogClass}>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription className="break-all text-white/75">{me.user.email}</DialogDescription>
          {accountError && <p role="alert">{accountError}</p>}
          <button data-glass-action="icon" type="button" className={controlClass} disabled={signingOut} onClick={() => void signOut()}>
            {t('signOut')}
          </button>
        </DialogContent>
      </Dialog>
      <span className={controlClass} title={t('balanceLabel')} aria-live="polite">
        <span className="text-[var(--beat-graph)]" aria-hidden="true">●</span>
        {me.balance}
        <span className="font-normal">{t('credits')}</span>
      </span>
      <Dialog onOpenChange={(open) => {
        if (!open) return;
        setNotice('');
        void readConsent();
      }}>
        <DialogTrigger data-glass-action="menu" className={controlClass}>{t('recharge')}</DialogTrigger>
        <DialogContent className={dialogClass}>
          <DialogTitle>{t('rechargeTitle')}</DialogTitle>
          <DialogDescription className="text-white/75">{t('rechargeDescription', { balance: me.balance })}</DialogDescription>
          <div className="flex flex-wrap gap-2">
            <button data-glass-action="solid" type="button" className={controlClass} disabled={pending !== null} onClick={() => void apply('topup')}>{t('topup')}</button>
            <button data-glass-action="solid" type="button" className={controlClass} disabled={pending !== null || me.plan === 'plus'} onClick={() => void apply('subscribe')}>
              {t(me.plan === 'plus' ? 'plusActive' : 'plusActivate')}
            </button>
            <button data-glass-action="solid" type="button" className={controlClass} disabled={pending !== null || consented !== false} onClick={() => void apply('consent')}>
              {t(consented ? 'consentActive' : 'consentConfirm')}
            </button>
          </div>
          {notice && <p role="status">{notice}</p>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

