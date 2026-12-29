import { useQuery } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { localizeHref } from '@/paraglide/runtime.js';
import { fetchProjectGenerations } from '@/core/workspace-lib/app/workspace-client-api';
import { projectGenerationsKeys } from '@/core/workspace-lib/app/workspace-query-keys';
import { useTranslations } from '@/core/workspace-lib/shims/next-intl';
import type { ProjectGenerationItem } from '@/core/effects/project-generations';

export function GenerationTimeHint({ seconds, state, historyHref = '#generation-history', onHistory }: {
  seconds?: number;
  state?: ProjectGenerationItem['waitState'];
  historyHref?: string;
  onHistory?: () => void;
}) {
  const t = useTranslations('AppShell.generationTime');
  return (
    <div className="px-3 pb-2 text-xs text-[var(--beat-text-2)]">
      <span role="status">
        {t(state ?? 'submitting')}
        {state && state !== 'uncertain' && <> · {seconds ? t('estimate', { seconds }) : t('unknown')} {t('leave')}</>}
      </span>{' '}
      {onHistory
        ? <button data-glass-action="frost" className="underline" type="button" onClick={onHistory}>{t('history')}</button>
        : <a data-glass-action="frost" className="underline" href={historyHref}>{t('history')}</a>}
    </div>
  );
}

export function CanvasTimeHint({ cardId, seconds }: { cardId: string; seconds?: number }) {
  const { projectId } = useParams({ strict: false });
  const history = useQuery({
    queryKey: projectGenerationsKeys.list(projectId ?? ''),
    queryFn: () => fetchProjectGenerations(projectId!),
    enabled: Boolean(projectId),
    refetchInterval: 1500,
    retry: false,
  });
  const current = history.data?.items.findLast((item) => item.sourceCardId === cardId);
  return <GenerationTimeHint seconds={seconds} state={history.isError ? 'uncertain' : current?.waitState}
    historyHref={localizeHref('/studio/' + projectId + '#generation-history')} />;
}
