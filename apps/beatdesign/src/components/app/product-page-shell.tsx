import type { ReactNode } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Images, LayoutPanelTop, Scissors, Workflow } from 'lucide-react';

import { PlatformAccountBadge } from '@/components/app/platform-account-badge';
import { ProjectSettingsDialog } from './project-settings-dialog';
import { fetchProjectSettings, saveProjectSettings } from '@/core/workspace-lib/app/project-settings-client';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { LanguageSwitcher } from '@/components/app/language-switcher';
import { Link } from '@/core/i18n/navigation';
import { useTranslations } from '@/core/workspace-lib/shims/next-intl';
import { ApiError, apiJsonPost } from '@/lib/api-client';
import { appConfig } from '@/config';
import type { WorkspaceMode } from '@/config/workspace-modes';
import { useRouterState } from '@tanstack/react-router';
import '@/styles/misans-workspace-preview.css';

export function ProductPageShell({
  children,
  workspaceName,
  projectId,
  workspaceMode,
}: {
  children: ReactNode;
  workspaceName?: string | null;
  projectId?: string | null;
  workspaceMode?: WorkspaceMode;
}) {
  const search = useRouterState({ select: state => state.location.searchStr });
  const [useMiSansPreview, setUseMiSansPreview] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const enabled =
      import.meta.env.DEV &&
      ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) &&
      root.lang === 'zh' &&
      (workspaceMode === 'canvas' || workspaceMode === 'studio') &&
      new URLSearchParams(search).get('fontPreview') === 'misans';

    setUseMiSansPreview(enabled);
    if (!enabled) return;
    root.setAttribute('data-beat-misans-preview', '');
    return () => root.removeAttribute('data-beat-misans-preview');
  }, [search, workspaceMode]);

  const t = useTranslations('AppShell');
  const settingsCopy = useTranslations('ProjectSettings');
  const untitledWorkspaceName = t('header.untitledCanvas');
  const getDisplayWorkspaceName = useCallback(
    (name: string | null | undefined) => {
      const trimmed = name?.trim();
      return trimmed &&
        trimmed !== 'Untitled canvas' &&
        trimmed !== 'Untitled project'
        ? trimmed
        : untitledWorkspaceName;
    },
    [untitledWorkspaceName]
  );
  const defaultWorkspaceName = getDisplayWorkspaceName(workspaceName);
  const [draftWorkspaceName, setDraftWorkspaceName] =
    useState(defaultWorkspaceName);
  const lastPersistedWorkspaceNameRef = useRef(defaultWorkspaceName);
  const projectSettings = useQuery({ queryKey: ['project-settings', projectId], queryFn: () => fetchProjectSettings(projectId!), enabled: Boolean(projectId), refetchInterval: 5000, refetchIntervalInBackground: false });

  const persistedTitle = (workspaceMode === 'canvas' && projectSettings.data?.canvasName) || projectSettings.data?.name;
  const cancelTitleEdit = useRef(false);
  useEffect(() => {
    const name = persistedTitle;
    if (!name) return;
    // React may defer the updater until after this effect mutates the ref.
    const previousName = lastPersistedWorkspaceNameRef.current;
    setDraftWorkspaceName((draft) => draft === previousName ? name : draft);
    lastPersistedWorkspaceNameRef.current = name;
  }, [persistedTitle]);

  useEffect(() => {
    const nextName = getDisplayWorkspaceName(workspaceName);
    setDraftWorkspaceName(nextName);
    lastPersistedWorkspaceNameRef.current = nextName;
  }, [getDisplayWorkspaceName, workspaceName]);

  useEffect(() => {
    if (!projectId) return;

    const controller = new AbortController();
    void apiJsonPost(
      `/api/app/projects/${projectId}`,
      { workspaceMode },
      {
        signal: controller.signal,
        keepalive: true,
      }
    ).catch(() => {});

    return () => controller.abort();
  }, [projectId, workspaceMode]);

  const commitWorkspaceName = async () => {
    const nextName = draftWorkspaceName.trim() || untitledWorkspaceName;
    setDraftWorkspaceName(nextName);

    if (!projectId || nextName === lastPersistedWorkspaceNameRef.current) {
      return;
    }

    try {
      const current = projectSettings.data ?? await fetchProjectSettings(projectId);
      await saveProjectSettings(projectId, current.settingsRevision, workspaceMode === 'canvas' ? {canvasName: nextName} : {name: nextName});
      void projectSettings.refetch();
      lastPersistedWorkspaceNameRef.current = nextName;
    } catch (error) {
      toast.error(error instanceof ApiError && error.code === 409
        ? settingsCopy('conflict')
        : error instanceof Error ? error.message : settingsCopy('saveError'));
      // Preserve the user's edit and refresh the revision for an explicit retry.
      void projectSettings.refetch();
    }
  };

  const titleNode = projectId ? (
    <input
      type="text"
      value={draftWorkspaceName}
      onChange={(event) => setDraftWorkspaceName(event.target.value)}
      onBlur={() => {
        if (cancelTitleEdit.current) { cancelTitleEdit.current = false; return; }
        void commitWorkspaceName();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
        if (event.key === 'Escape') {
          cancelTitleEdit.current = true;
          setDraftWorkspaceName(lastPersistedWorkspaceNameRef.current);
          event.currentTarget.blur();
        }
      }}
      aria-label={t('header.workspaceNameLabel')}
      className="h-9 w-full min-w-0 truncate rounded-md border-0 bg-transparent px-0 text-[15px] font-semibold text-[var(--beat-text-1)] outline-none placeholder:text-white/35 focus:ring-0"
    />
  ) : (
    <span className="block truncate text-[15px] font-semibold text-[var(--beat-text-1)]">
      {workspaceName?.trim() || t('header.projects')}
    </span>
  );
  const workspaceTabClassName = (isActive: boolean) =>
    `inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs font-medium transition sm:px-3 ${
      isActive
        ? 'bg-white/[0.10] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
        : 'text-[var(--beat-text-2)] hover:bg-white/[0.045] hover:text-white'
    }`;

  return (
    <div className="beat-product-shell flex h-screen min-h-screen flex-col overflow-hidden bg-[var(--beat-bg)] text-[var(--beat-text-1)]">
      {useMiSansPreview && (
        <a href="https://hyperos.mi.com/font/zh/" target="_blank" rel="noreferrer"
          className="absolute right-4 top-[58px] z-20 hidden text-[10px] text-white/60 hover:text-white lg:block">
          字体试样 · 使用小米 MiSans
        </a>
      )}
      <header className="pointer-events-auto sticky top-0 z-40 shrink-0 border-b border-white/[0.07] bg-[var(--beat-surface)]/96 text-[var(--beat-text-1)] backdrop-blur-xl">
          <div className="flex flex-wrap items-center gap-x-1 sm:gap-x-3 gap-y-2 px-2 py-2 md:h-14 md:flex-nowrap md:px-4 md:py-0 lg:px-5">
            <div className="flex min-w-fit flex-1 items-center gap-1 sm:min-w-0 sm:gap-3">
              <Link
                href="/"
                aria-label={t('header.backHome')}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl text-[var(--beat-text-1)] transition hover:bg-white/[0.06]"
              >
                <img
                  src={appConfig.app_logo}
                  alt={appConfig.app_name}
                  className="size-7 rounded-xl object-contain"
                />
              </Link>

              {workspaceMode === 'canvas' && (
                <Link data-glass-action="frost" href="/canvas" className="whitespace-nowrap rounded-lg border border-white/10 px-2 py-1 text-xs hover:bg-white/10">画布列表</Link>
              )}
              <div className="hidden min-w-0 flex-1 sm:block">
                <div className="min-w-0 flex-1">{titleNode}</div>
              </div>
            </div>

            {projectId && workspaceMode ? (
                <nav
                  className="order-last mx-auto flex basis-full items-center justify-center rounded-full md:basis-auto border border-white/[0.09] bg-white/[0.035] p-1 md:order-none md:mx-0"
                  aria-label={t('header.workspaceView')}
                >
                  <Link
                    href={`/studio/${projectId}`}
                    aria-current={workspaceMode === 'studio' ? 'page' : undefined}
                    aria-label={t('header.studio')}
                    data-glass-action="segment" className={workspaceTabClassName(workspaceMode === 'studio')}
                  >
                    <LayoutPanelTop className="size-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{t('header.studio')}</span>
                  </Link>
                  <Link
                    href={`/canvas/${projectId}`}
                    aria-current={workspaceMode === 'canvas' ? 'page' : undefined}
                    aria-label={t('header.canvas')}
                    data-glass-action="segment" className={workspaceTabClassName(workspaceMode === 'canvas')}
                  >
                    <Workflow className="size-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{t('header.canvas')}</span>
                  </Link>
                  <Link
                    href={`/editor/${projectId}`}
                    aria-current={workspaceMode === 'editor' ? 'page' : undefined}
                    aria-label={t('header.editor')}
                    data-glass-action="segment" className={workspaceTabClassName(workspaceMode === 'editor')}
                  >
                    <Scissors className="size-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{t('header.editor')}</span>
                  </Link>
                  <Link
                    href={`/assets/${projectId}`}
                    aria-current={workspaceMode === 'assets' ? 'page' : undefined}
                    aria-label={t('header.assets')}
                    data-glass-action="segment" className={workspaceTabClassName(workspaceMode === 'assets')}
                  >
                    <Images className="size-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{t('header.assets')}</span>
                  </Link>
                </nav>
            ) : null}
            <div className="ml-auto flex shrink-0 items-center justify-end gap-1 sm:gap-2">
              {workspaceMode === 'canvas' && <div id="canvas-save-status" />}
              <LanguageSwitcher variant="workspace" />
              <PlatformAccountBadge />
              {projectId && <ProjectSettingsDialog projectId={projectId} onSaved={(settings) => {
                const nextTitle = (workspaceMode === 'canvas' && settings.canvasName) || settings.name;
                setDraftWorkspaceName(nextTitle);
                lastPersistedWorkspaceNameRef.current = nextTitle;
                void projectSettings.refetch();
              }} />}
            </div>
          </div>
        </header>

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {children}
      </main>
    </div>
  );
}
