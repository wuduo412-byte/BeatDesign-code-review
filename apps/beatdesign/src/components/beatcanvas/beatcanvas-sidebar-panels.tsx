import { GlassField } from "@/components/liquid-glass/glass-select";
import { downloadBlob } from '@/core/editor/media-export';
import { useState } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { fetchProjectGenerations } from '@/core/workspace-lib/app/workspace-client-api';
import { projectGenerationsKeys } from '@/core/workspace-lib/app/workspace-query-keys';
import type { CanvasCard } from '@/core/beatcanvas/canvas-types';

const names = { text:'文本', image:'图片', video:'视频', audio:'音频', timeline:'时间线' };
const inputClass = 'w-full rounded-md border border-white/20 bg-neutral-900 px-2 py-1.5 text-sm text-white';
const actionClass = 'rounded-md border border-white/15 px-2 py-1 text-sm hover:bg-white/10';

function NodeSearchThumbnail({ url }: { url: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return (
    <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-md border border-white/10 bg-black/30">
      {url && url !== failedUrl ? (
        <img src={url} alt="" draggable={false} loading="lazy" className="size-full object-cover"
          onError={() => setFailedUrl(url)} />
      ) : <ImageIcon role="img" aria-label="暂无图片预览" className="size-5 text-white/60" />}
    </span>
  );
}

export function SearchPanel({cards,onLocate}:{cards:CanvasCard[];onLocate:(id:string)=>void}) {
  const [search,setSearch]=useState('');
  const [type,setType]=useState('');
  const [active,setActive]=useState(0);
  const matches = cards.filter(card=>{
    // Generation outputs are history records. The visible generation node shows its selected result.
    if (card.kind === 'output') return false;
    const kind=card.kind==='text'?'text':card.type;
    const content=card.kind==='text'?card.textContent:card.prompt;
    return (!type || kind===type) &&
      `${card.name} ${content ?? ''}`.toLowerCase().includes(search.trim().toLowerCase());
  });
  const index=Math.min(active,Math.max(0,matches.length-1));
  return <div className="space-y-2 p-3">
    <h2>搜索节点</h2>
    <input autoFocus className={inputClass} aria-label="搜索节点名称或内容" value={search} onChange={e=>{setSearch(e.target.value);setActive(0)}}
      onKeyDown={e=>{
        if (e.nativeEvent.isComposing) return;
        if(e.key==='ArrowDown' || e.key==='ArrowUp') {
          e.preventDefault();
          setActive(Math.max(0,Math.min(matches.length-1,index+(e.key==='ArrowDown'?1:-1))));
        }
        if(e.key==='Enter' && matches[index]) onLocate(matches[index].id);
      }}/>
    <GlassField className={inputClass} aria-label="节点类型" value={type} onChange={e=>{setType(e.target.value);setActive(0)}}>
      <option value="">全部</option><option value="text">文本</option><option value="image">图片</option><option value="video">视频</option>
    </GlassField>
    {!matches.length && <p>没有匹配的节点</p>}
    {matches.map((card, i) => (
      <button type="button" key={card.id} data-search-node={card.id} aria-current={i === index} onClick={() => onLocate(card.id)}
        className={`flex w-full items-center gap-2 rounded-lg p-2 text-left hover:bg-white/10 ${i === index ? 'bg-white/15' : ''}`}>
        {card.type === 'image' && <NodeSearchThumbnail url={card.url ?? cards.find(item => item.id === card.pinnedOutputId)?.url ?? null} />}
        <span className="min-w-0">
          <span className="block truncate text-sm">{card.name} · {names[card.kind === 'text' ? 'text' : card.type]}</span>
          <span className="block truncate text-xs text-white/65">{(card.kind === 'text' ? card.textContent : card.prompt) || card.name} · {card.id.slice(-8)}</span>
        </span>
      </button>
    ))}
  </div>;
}

export function TasksPanel({projectId}:{projectId:string}) {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const download = async (id: string, url: string, mediaType: string) => {
    setDownloadingId(id);
    setDownloadError(null);
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Download failed');
      const blob = await response.blob();
      const extension = /^(?:image|video)\/(png|webp|jpeg|gif|mp4|webm)$/.exec(blob.type)?.[1]
        ?? (mediaType === 'video' ? 'mp4' : 'png');
      downloadBlob(blob, `${id}.${extension}`);
    } catch {
      setDownloadError(id);
    } finally {
      setDownloadingId(null);
    }
  };
  const query=useQuery({
    queryKey:projectGenerationsKeys.list(projectId),
    queryFn:()=>fetchProjectGenerations(projectId),
    refetchInterval:2500,
  });
  return <div className="space-y-2 p-3">
    <h2>生成任务</h2>
    {query.isPending ? <p>载入中…</p> : query.isError ? <button data-glass-action="solid" onClick={()=>void query.refetch()}>读取失败 · 重试</button> :
      !query.data.items.length ? <p>此项目暂无生成任务</p> : query.data.items.map(item=>{
        const status=item.status==='succeeded'?'已完成':item.status==='failed'?'失败':
          item.waitState==='queued'?'排队中':item.waitState==='processing'?'生成中':
          item.waitState==='uncertain'?'暂时无法确认状态':'已提交';
        return <article key={item.id} className="space-y-1 rounded-lg border border-white/15 p-2 text-sm">
          <p>{status} · {item.modelName ?? item.mediaType}</p>
          <p className="truncate">{item.prompt}</p>
          <p className="break-all text-xs text-white/60">{item.id}</p>
          {item.error && item.status==='failed' && <p>{item.error}</p>}
          {item.status==='succeeded' && item.resultText && <p>{item.resultText}</p>}
          {item.status==='succeeded' && item.resultUrl && <div className="flex gap-2">
            <a data-glass-action="frost" className={actionClass} href={item.resultUrl} target="_blank" rel="noreferrer">查看结果</a>
            <button data-glass-action="frost" type="button" className={actionClass} disabled={downloadingId !== null}
              onClick={() => { if (item.resultUrl) void download(item.id, item.resultUrl, item.mediaType); }}>
              {downloadingId === item.id ? '下载中…' : '下载'}
            </button>
          </div>}
          {downloadError === item.id && <p role="alert">下载失败，请重试。</p>}
        </article>;
      })}
  </div>;
}
