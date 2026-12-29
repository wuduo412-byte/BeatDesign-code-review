import type { CanvasCard } from '@/core/beatcanvas/canvas-types';
import { SearchPanel, TasksPanel } from './beatcanvas-sidebar-panels';
import { useTranslations } from '@/core/workspace-lib/shims/next-intl';
import { ImagePlus, ListChecks, Plus, Search } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';

type SidebarUploadIntent = 'image' | 'video' | 'media';
type ActivePanel = 'search' | 'tasks';

export type BeatCanvasSidebarProps = {
  projectId:string;
  composerOpen?: boolean;
  cards:CanvasCard[];
  onLocate:(id:string)=>boolean;
  disabled?: boolean;
  onUploadMedia: () => void;
  onCreateImageDraft: () => void;
  uploadIntent: SidebarUploadIntent | null;
};

export default function BeatCanvasSidebar({
  projectId, cards, onLocate, composerOpen = false,
  disabled = false,
  onUploadMedia,
  onCreateImageDraft,
  uploadIntent,
}: BeatCanvasSidebarProps) {
  const t = useTranslations('AppShell.studio');
  const [activePanel, setActivePanel] = useState<ActivePanel | null>(null);

  const toolbarRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activePanel) return;
    const closeOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (panelRef.current?.contains(event.target) || toolbarRef.current?.contains(event.target)) return;
      setActivePanel(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      if (event.target instanceof Element && event.target.closest('[data-glass-popup]')) return;
      event.stopPropagation();
      toolbarRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
      setActivePanel(null);
    };
    document.addEventListener('pointerdown', closeOutside, true);
    document.addEventListener('keydown', closeOnEscape, true);
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('keydown', closeOnEscape, true);
    };
  }, [activePanel]);

  const handleTogglePanel = useCallback((panel: ActivePanel) => {
    setActivePanel((prev) => (prev === panel ? null : panel));
  }, []);

  const handleClosePanel = useCallback(() => {
    setActivePanel(null);
  }, []);

  const handleCreateGenerationNode = useCallback(() => {
    setActivePanel(null);
    onCreateImageDraft();
  }, [onCreateImageDraft]);

  return (
    <>
      <div
        ref={toolbarRef}
        className={`pointer-events-auto absolute left-4 top-[39%] ${composerOpen ? 'z-[73] max-[600px]:z-30' : 'z-[73]'} flex w-[54px] -translate-y-1/2 flex-col items-center gap-1 rounded-[var(--beat-radius-sm)] border border-white/[0.13] bg-[var(--beatcanvas-panel)] px-1.5 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.055),0_24px_56px_rgba(0,0,0,0.48)] backdrop-blur-2xl before:pointer-events-none before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-white/20 before:to-transparent`}
      >
        <ToolBtn
          icon={<Plus size={18} />}
          title={t('toolbar.generationNode')}
          active={false}
          disabled={disabled}
          onClick={handleCreateGenerationNode}
        />
        <ToolBtn
          icon={<ImagePlus size={17} />}
          title={t('toolbar.uploadNode')}
          active={uploadIntent !== null}
          disabled={disabled || uploadIntent !== null}
          onClick={() => { handleClosePanel(); onUploadMedia(); }}
        />
        <ToolSeparator />
        <ToolBtn icon={<Search size={17}/>} title="搜索节点" active={activePanel==='search'} disabled={disabled} onClick={()=>handleTogglePanel('search')}/>
        <ToolBtn icon={<ListChecks size={17}/>} title="生成任务" active={activePanel==='tasks'} disabled={disabled} onClick={()=>handleTogglePanel('tasks')}/>
      </div>

      {activePanel && (
        <div ref={panelRef} data-canvas-panel={activePanel}
          className="beat-slide-in pointer-events-auto absolute left-20 top-[39%] z-[72] max-h-[calc(100%-80px)] w-[280px] -translate-y-1/2 overflow-hidden rounded-[var(--beat-radius-sm)] border border-white/[0.12] bg-[var(--beatcanvas-panel)] text-[var(--beat-text-1)] shadow-2xl backdrop-blur-2xl">
          <div className="max-h-[calc(100vh-160px)] overflow-y-auto">
            {activePanel === 'search' ? (
              <SearchPanel cards={cards} onLocate={id => { if (onLocate(id)) handleClosePanel(); }} />
            ) : <TasksPanel projectId={projectId} />}
          </div>
        </div>
      )}
    </>
  );
}

function ToolBtn({
  icon,
  title,
  active,
  disabled = false,
  tone = 'default',
  onClick,
}: {
  icon: ReactNode;
  title: string;
  active: boolean;
  disabled?: boolean;
  tone?: 'default' | 'danger';
  onClick: () => void;
}) {
  const idleTone =
    tone === 'danger'
      ? 'text-[var(--beatcanvas-error)] hover:border-[var(--beatcanvas-error)]/20 hover:bg-[#3a2025] hover:text-[#ff9aa1]'
      : 'text-[var(--beat-text-2)] hover:border-white/[0.07] hover:bg-white/[0.05] hover:text-[var(--beat-text-1)]';

  return (
    <button data-glass-action="icon"
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      disabled={disabled}
      className={`group relative flex h-10 w-10 items-center justify-center rounded-xl border border-transparent transition-[color,background-color,border-color,box-shadow,transform] duration-150 ease-out active:scale-[0.94] ${
        active
          ? 'border-white/[0.12] bg-white/[0.08] text-[var(--beat-text-1)] shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_8px_22px_rgba(0,0,0,0.4)]'
          : idleTone
      } disabled:cursor-wait disabled:opacity-55`}
      aria-pressed={active}
    >
      {icon}
      <span className="pointer-events-none absolute left-[calc(100%+11px)] top-1/2 z-[90] -translate-y-1/2 translate-x-1 whitespace-nowrap rounded-[8px] border border-white/10 bg-[var(--beat-surface-2)]/95 px-2.5 py-1.5 text-[11px] font-medium text-[var(--beat-text-1)] opacity-0 shadow-[0_10px_28px_rgba(0,0,0,0.42)] backdrop-blur-xl transition-[opacity,transform] duration-150 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100">
        {title}
      </span>
    </button>
  );
}

function ToolSeparator() {
  return (
    <div className="my-0.5 h-px w-7 bg-gradient-to-r from-transparent via-white/[0.13] to-transparent" />
  );
}
