import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useHydrated, useLocation } from '@tanstack/react-router';
import {
  Menu,
  MessageSquare,
  MoreHorizontal,
  Plus,
  SquareDashedMousePointer,
  Images,
  Trash2,
} from 'lucide-react';
import { PlatformAccountBadge } from '@/components/app/platform-account-badge';
import { BeatStudioWorkspace } from '@/components/studio/beat-studio-workspace';
import { Link, useCurrentLocale, usePathname, useRouter } from '@/core/i18n/navigation';
import { createWorkspaceProject } from '@/core/workspace-lib/app/workspace-client-api';
import { saveProjectSettings } from '@/core/workspace-lib/app/project-settings-client';
import { apiJsonGet, apiJsonPost } from '@/lib/api-client';
import { usePlatformAccount } from '@/modules/platform-bridge/use-studio-catalog';
import { WorkbenchGarden } from './workbench-garden';
import '@/styles/workbench.css';

type CanvasRow = { id: string; name: string; revision: number; updatedAt: string };
type Session = CanvasRow & { count: number; revision: number };
type Workbench = { canvases: CanvasRow[]; history: Session[]; archivedCanvases: CanvasRow[] };
type View = 'studio' | 'boards' | 'board-history' | 'history';
const titles = {
  studio: '创作台',
  boards: '画布',
  'board-history': '画布历史',
  history: '创作台历史',
};
const nameOf = (name: string) =>
  ['Untitled project', 'Untitled canvas'].includes(name) ? '未命名画布' : name;

export function ProductionWorkbench({
  initialTab = 'create',
}: {
  initialTab?: 'create' | 'canvas';
}) {
  const locale = useCurrentLocale();
  const router = useRouter();
  const path = usePathname();
  const hydrated = useHydrated();
  const hash = useLocation({ select: (location) => (hydrated ? location.hash : '') });
  const sessionId = hash.startsWith('session/') ? hash.slice(8) : null;
  const view: View =
    hash === 'history' || hash === 'board-history' || hash === 'boards'
      ? hash
      : !hash && initialTab === 'canvas'
        ? 'boards'
        : 'studio';
  const boards = view === 'boards' || view === 'board-history';
  const account = usePlatformAccount();
  const owner = account.data?.user.id;
  const prefix = locale === 'zh' || locale === 'ja' ? '/' + locale : '';
  const returnTo = sessionId ? 'session/' + sessionId : view;
  const signInHref = prefix + '/sign-in?next=' + encodeURIComponent('workbench/' + returnTo);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['workbench', owner],
    queryFn: ({ signal }) => apiJsonGet<Workbench>('/api/app/workbench', { signal }),
    enabled: Boolean(owner),
    retry: false,
    refetchInterval: owner ? 10000 : false,
    staleTime: 0,
    gcTime: 0,
  });
  const [deleting, setDeleting] = useState<CanvasRow | null>(null);
  const [canvasBusy, setCanvasBusy] = useState(false);
  const [canvasError, setCanvasError] = useState('');
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState('');
  const [drawer, setDrawer] = useState(false);
  const [naming, setNaming] = useState<'new' | Session | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [draftKey, setDraftKey] = useState(0);
  const nameDialog = useRef<HTMLDialogElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const canvases = query.data?.canvases ?? [];
  const history = query.data?.history ?? [];
  const matches = canvases.filter((row) =>
    nameOf(row.name).toLowerCase().includes(search.trim().toLowerCase())
  );
  const session = history.find((row) => row.id === sessionId);
  const date = (row: CanvasRow) =>
    new Date(row.updatedAt).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });
  const open = (target: string) => {
    setDrawer(false);
    setSearch('');
    if (target === 'materials' && hash === target) {
      document.getElementById('workbench-materials')?.scrollIntoView();
      return;
    }
    router.push(path + '#' + target);
  };
  useEffect(() => {
    if (hash === 'materials') document.getElementById('workbench-materials')?.scrollIntoView();
  }, [hash]);

  async function setCanvasArchived(row: CanvasRow, archived: boolean) {
    if (canvasBusy) return;
    setCanvasBusy(true);
    setCanvasError('');
    try {
      await apiJsonPost('/api/app/workbench', { id: row.id, archived });
      await queryClient.cancelQueries({ queryKey: ['workbench', owner] });
      queryClient.setQueryData<Workbench>(['workbench', owner], (current) => {
        if (!current) return current;
        return archived
          ? {
              ...current,
              canvases: current.canvases.filter((item) => item.id !== row.id),
              archivedCanvases: [row, ...current.archivedCanvases],
            }
          : {
              ...current,
              canvases: [row, ...current.canvases],
              archivedCanvases: current.archivedCanvases.filter((item) => item.id !== row.id),
            };
      });
      deleteDialog.current?.close();
      void query.refetch();
    } catch {
      setCanvasError(archived ? '删除失败，请重试。' : '恢复失败，请重试。');
    } finally {
      setCanvasBusy(false);
    }
  }

  const fresh = () => {
    setDraftKey((value) => value + 1);
    open('studio');
    requestAnimationFrame(() =>
      document.querySelector<HTMLTextAreaElement>('.wb-composer textarea')?.focus()
    );
  };
  function editName(target: 'new' | Session) {
    if (!owner) return window.location.assign(signInHref);
    setDrawer(false);
    setMessage('');
    setNaming(target);
  }
  useEffect(() => {
    if (naming) nameDialog.current?.showModal();
  }, [naming]);
  useEffect(() => {
    if (!drawer) return;
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setDrawer(false);
        menuButton.current?.focus();
      }
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [drawer]);
  async function saveName(name: string) {
    if (!naming || saving) return;
    if (naming !== 'new' && !name) return setMessage('请输入创作名称。');
    setSaving(true);
    setMessage('');
    try {
      if (naming === 'new') {
        const created = await createWorkspaceProject({
          name: name || '未命名画布',
          workspaceMode: 'canvas',
        });
        if (!created.id) throw new Error();
        router.push('/canvas/' + encodeURIComponent(created.id));
      } else {
        await saveProjectSettings(naming.id, naming.revision, { name });
        await query.refetch();
      }
      nameDialog.current?.close();
    } catch {
      setMessage(
        naming === 'new' ? '新建画布失败，请重试。' : '保存失败，请重新打开最新记录后再试。'
      );
      void query.refetch();
    } finally {
      setSaving(false);
    }
  }
  const listState = !owner
    ? account.data === null
      ? '登录后可查看'
      : account.isError
        ? '账号加载失败'
        : '正在读取…'
    : query.isError
      ? '加载失败'
      : query.isPending
        ? '正在读取…'
        : null;
  const canvasLink = (row: CanvasRow) => (
    <Link key={row.id} href={'/canvas/' + row.id} className="wb-item" title={nameOf(row.name)}>
      <SquareDashedMousePointer size={17} />
      <span>{nameOf(row.name)}</span>
    </Link>
  );
  const switcher = (
    <div className="wb-switch" role="group" aria-label="工作区切换">
      <button data-glass-action="segment" type="button" disabled={!hydrated} aria-pressed onClick={() => open('studio')}>
        创作台
      </button>
      <button data-glass-action="segment"
        type="button"
        disabled={!hydrated}
        aria-pressed={false}
        onClick={() => open('boards')}
      >
        画布
      </button>
    </div>
  );
  const listError = query.isError && (
    <button data-glass-action="solid" type="button" className="wb-action" onClick={() => void query.refetch()}>
      {boards ? '画布' : '创作记录'}加载失败 · 重试
    </button>
  );

  return (
    <div className="wb-shell beat-product-shell" data-materials={hash==='materials'}>
      <aside className="wb-side" id="workbench-side" aria-label="工作区侧栏" data-open={drawer}>
        <Link href="/" className="wb-brand" onClick={() => setDrawer(false)}>
          <span>
            <svg
              viewBox="0 0 24 24"
              width="22"
              height="22"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="2.7"
              fill="none"
              aria-hidden
            >
              <path d="m3 19 5-10m1 12L17 3m-1 16 5-10" />
            </svg>
          </span>
          BeatDesign
        </Link>
        <nav aria-label="工作台导航">
          <button
            type="button"
            disabled={!hydrated}
            aria-current={!boards ? 'page' : undefined}
            onClick={() => open('studio')}
          >
            <MessageSquare size={17} />
            创作台
          </button>
          <button
            type="button"
            disabled={!hydrated}
            aria-current={boards ? 'page' : undefined}
            onClick={() => open('boards')}
          >
            <SquareDashedMousePointer size={17} />
            画布
          </button>
          <button type="button" disabled={!hydrated} onClick={() => open('materials')}>
            <Images size={17} />
            素材广场
          </button>
          <button type="button" disabled={!hydrated} onClick={() => open('history')}>
            <MessageSquare size={17} />
            完整创作记录
          </button>
        </nav>
        <section aria-label="创作台历史">
          <div className="wb-heading">
            <h2>创作台历史</h2>
          </div>
          {history.map((item) => (
            <button
              className="wb-item"
              type="button"
              key={item.id}
              title={item.name}
              aria-current={sessionId === item.id ? 'page' : undefined}
              onClick={() => open('session/' + item.id)}
            >
              <MessageSquare size={17} />
              <span>{item.name}</span>
            </button>
          ))}
          {!history.length && <p>{listState ?? '暂无创作记录'}</p>}
        </section>
        <section aria-label="画布历史">
          <div className="wb-heading">
            <h2>画布历史</h2>
          </div>
          {canvases.map((row) => canvasLink(row))}
          {!canvases.length && <p>{listState ?? '暂无画布'}</p>}
        </section>
      </aside>
      {drawer && (
        <button
          className="wb-scrim"
          type="button"
          aria-label="关闭侧栏"
          onClick={() => setDrawer(false)}
        />
      )}
      <div className="wb-main">
        <header>
          <div>
            <button data-glass-action="menu"
              type="button"
              disabled={!hydrated}
              ref={menuButton}
              className="wb-menu"
              aria-label="打开侧栏"
              aria-controls="workbench-side"
              aria-expanded={drawer}
              onClick={() => setDrawer(true)}
            >
              <Menu size={20} />
            </button>
            <span>{titles[view]}</span>
          </div>
          <div>
            {owner && (
              <button data-glass-action="menu" type="button" className="wb-tasks" onClick={() => open('history')}>
                任务
              </button>
            )}
            <PlatformAccountBadge compact signInHref={signInHref} />
          </div>
        </header>
        <main>
          {account.isError && (
            <button data-glass-action="solid" className="wb-action" onClick={() => void account.refetch()}>
              {view === 'studio' ? '暂时无法获取模型 · 重试' : '账号加载失败 · 重试'}
            </button>
          )}
          {((!owner && view !== 'studio') || (!owner && sessionId)) && (
            <div className="wb-page">
              {account.data === null ? (
                <a data-glass-action="solid" href={signInHref} className="wb-action">
                  登录后继续
                </a>
              ) : (
                listState
              )}
            </div>
          )}
          {sessionId && owner && !session && (
            <div className="wb-page">
              {listError ||
                listState ||
                (query.isFetching ? '正在读取…' : '找不到这条创作记录。')}
            </div>
          )}
          {(!sessionId || session) && (
            <div hidden={view !== 'studio'}>
              <BeatStudioWorkspace
                key={sessionId ?? (owner ?? 'guest') + '-new-' + draftKey}
                embedded
                signInHref={owner ? undefined : signInHref}
                projectId={sessionId}
                initialTarget={null}
                initialModelId={null}
                initialPrompt={null}
                onHistoryChange={() => void query.refetch()}
                onSessionStarted={
                  view === 'studio'
                    ? (id) => {
                        void query.refetch();
                        router.replace(path + '#session/' + id);
                      }
                    : undefined
                }
                workbenchIntro={
                  session ? (
                    <div className="wb-session">
                      <h1>{session.name}</h1>
                      <button data-glass-action="solid" className="wb-action" onClick={fresh}>
                        新建创作
                      </button>
                    </div>
                  ) : (
                    <>
                      <WorkbenchGarden active={view === 'studio'} />
                      <div className="wb-welcome">
                        <h1>今天，想创作点什么？</h1>
                        <p>从一段描述或一张参考图开始。</p>
                        {switcher}
                      </div>
                    </>
                  )
                }
              />
            </div>
          )}
          {owner && view === 'history' && (
            <section className="wb-page" aria-label="所有创作">
              <div className="wb-head">
                <h1>创作台历史</h1>
                <button data-glass-action="solid" className="wb-primary" onClick={fresh}>
                  <Plus size={19} />
                  新建创作
                </button>
              </div>
              {listError || listState || (!history.length && <p>暂无创作记录</p>)}
              {history.map((item) => (
                <div key={item.id} className="wb-row">
                  <button type="button" onClick={() => open('session/' + item.id)}>
                    <MessageSquare size={19} />
                    <span>{item.name}</span>
                  </button>
                  <small>
                    {item.count} 次创作　{date(item)}
                  </small>
                  <button data-glass-action="menu"
                    type="button"
                    aria-label={'重命名' + item.name}
                    title="重命名"
                    onClick={() => editName(item)}
                  >
                    <MoreHorizontal size={20} />
                  </button>
                </div>
              ))}
            </section>
          )}
          {owner && boards && (
            <section className="wb-page" aria-label="画布列表">
              <div className="wb-head">
                <div>
                  <h1>{view === 'boards' ? '我的画布' : '画布历史'}</h1>
                  <p>新建画布，或接着编辑已有项目。</p>
                </div>
                <input
                  type="search"
                  aria-label="搜索画布"
                  placeholder="搜索画布名称"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              {listError || listState}
              {canvasError && !deleting && <p role="alert">{canvasError}</p>}
              <div className="wb-grid">
                <button type="button" className="wb-board wb-new" onClick={() => editName('new')}>
                  <span data-glass-action="solid">
                    <Plus size={23} />
                  </span>
                  新建画布
                </button>
                {matches.map((row) => (
                  <div className="wb-board-entry" key={row.id}>
                    <CanvasCard row={row} date={date(row)} onRenamed={async (name,revision) => {
                      await queryClient.cancelQueries({queryKey:['workbench',owner]});
                      queryClient.setQueryData<Workbench>(['workbench',owner], current=>current && ({
                        ...current, canvases:current.canvases.map(c=>c.id===row.id ? {...c,name,revision}:c)
                      }));
                      void query.refetch();
                    }} />
                    <button data-glass-action="icon"
                      type="button"
                      className="wb-board-trash"
                      aria-label={'删除画布 ' + nameOf(row.name)}
                      onClick={() => {
                        setCanvasError('');
                        setDeleting(row);
                        deleteDialog.current?.showModal();
                      }}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                ))}
              </div>
              {query.isSuccess && !matches.length && (
                <p>{search.trim() ? '没有找到符合搜索的画布。' : '还没有画布'}</p>
              )}
            </section>
          )}
          {owner && boards && (query.data?.archivedCanvases?.length ?? 0) > 0 && (
            <details className="wb-page wb-recycle">
              <summary>画布回收站</summary>
              {query.data?.archivedCanvases.map((row) => (
                <div key={row.id}>
                  <span>{nameOf(row.name)}</span>
                  <button data-glass-action="solid"
                    type="button"
                    className="wb-action"
                    disabled={canvasBusy}
                    onClick={() => void setCanvasArchived(row, false)}
                  >
                    恢复
                  </button>
                </div>
              ))}
            </details>
          )}
        </main>
      </div>
      <dialog
        ref={deleteDialog}
        className="wb-name"
        aria-labelledby="wb-delete-title"
        onCancel={(event) => {
          if (canvasBusy) event.preventDefault();
        }}
        onClose={() => {
          setDeleting(null);
          setCanvasError('');
        }}
      >
        <h2 id="wb-delete-title">删除画布？</h2>
        {deleting && <p>「{nameOf(deleting.name)}」将移入画布回收站。创作会话和素材会保留。</p>}
        {canvasError && <p role="alert">{canvasError}</p>}
        <div className="wb-delete-actions">
          <button data-glass-action="frost"
            type="button"
            autoFocus
            className="wb-action"
            disabled={canvasBusy}
            onClick={() => deleteDialog.current?.close()}
          >
            取消
          </button>
          <button data-glass-action="danger"
            type="button"
            className="wb-delete"
            disabled={canvasBusy || !deleting}
            onClick={() => {
              if (deleting) void setCanvasArchived(deleting, true);
            }}
          >
            {canvasBusy ? '正在删除…' : '删除'}
          </button>
        </div>
      </dialog>
      <dialog
        className="wb-name"
        ref={nameDialog}
        aria-labelledby="wb-name-title"
        onCancel={(e) => {
          if (saving) e.preventDefault();
        }}
        onClose={() => setNaming(null)}
      >
        {naming && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveName(String(new FormData(e.currentTarget).get('name')).trim());
            }}
          >
            <h2 id="wb-name-title">{naming === 'new' ? '新建画布' : '重命名'}</h2>
            <input
              autoFocus
              name="name"
              aria-label="名称"
              maxLength={240}
              placeholder="输入名称"
              disabled={saving}
              defaultValue={naming === 'new' ? '' : naming.name}
            />
            {message && <p role="alert">{message}</p>}
            <div>
              <button data-glass-action="frost"
                type="button"
                className="wb-action"
                disabled={saving}
                onClick={() => nameDialog.current?.close()}
              >
                取消
              </button>
              <button data-glass-action="solid" type="submit" className="wb-primary" disabled={saving}>
                {saving ? '保存中…' : naming === 'new' ? '创建' : '保存'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}

function CanvasCard({row,date,onRenamed}:{
  row:CanvasRow; date:string; onRenamed:(name:string,revision:number)=>Promise<void>
}) {
  const [draft,setDraft]=useState<{text:string;revision:number}|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const title=useRef<HTMLButtonElement>(null);
  const close=()=>{setDraft(null);setError('');requestAnimationFrame(()=>title.current?.focus())};
  const name=nameOf(row.name);
  async function save(){
    if(!draft||busy)return;
    const next=draft.text.trim();
    if(!next)return setError('请输入画布名称。');
    if(draft.revision!==row.revision)return setError('画布信息已变更，请取消后重新打开编辑。');
    if(next===name)return close();
    setBusy(true);setError('');
    try{
      const updated=await saveProjectSettings(row.id,draft.revision,{canvasName:next});
      if(updated.canvasName!==next) throw Error('Name not saved');
      await onRenamed(next,updated.settingsRevision);
      close();
    }catch{setError('保存失败，请重试。')}
    finally{setBusy(false)}
  }
  return <div className="wb-board">
    <Link className="wb-thumb" href={'/canvas/'+row.id} aria-label={'打开画布 '+name}>
      <SquareDashedMousePointer size={32}/>
    </Link>
    <div>
      {draft?<form className="wb-inline" onSubmit={e=>{e.preventDefault();void save()}}>
        <input aria-label="画布名称" maxLength={240} value={draft.text} autoFocus
          onFocus={e=>e.target.select()} disabled={busy}
          onKeyDown={e=>{
            if(e.nativeEvent.isComposing)return;
            if(e.key==='Escape'&&!busy){e.preventDefault();close()}
          }}
          onChange={e=>{setDraft({...draft,text:e.target.value});setError('')}}/>
        <button type="submit" disabled={busy} data-glass-action="solid">{busy?'保存中':error?'重试':'保存'}</button>
        <button type="button" disabled={busy} onClick={close} data-glass-action="frost">取消</button>
        {error&&<span role="alert">{error}</span>}
      </form>:<button type="button" className="wb-rename" ref={title} title={'重命名画布 '+name}
        onClick={()=>setDraft({text:name,revision:row.revision})}><strong>{name}</strong></button>}
      <time dateTime={row.updatedAt}>{date}</time>
    </div>
  </div>
}
