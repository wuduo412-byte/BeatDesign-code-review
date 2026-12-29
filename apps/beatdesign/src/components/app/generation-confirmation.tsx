import { previewCredits } from '@/core/effects/client-api';
import type { CanvasDraftCard } from '@/core/beatcanvas/canvas-types';
import { createContext, useContext, useCallback, useEffect, useId, useRef, useState } from 'react';
import { usePlatformAccount } from '@/modules/platform-bridge/use-studio-catalog';

export type GenerationQuote = {model: string; units: number; unit: '张' | '秒'; credits: number};

export const QuoteContext = createContext<{current:number|null}|null>(null);

export function useCreditEstimate(draft?:CanvasDraftCard|null, count?:number, priceVersion?:number) {
  const displayed = useContext(QuoteContext);
  const key = draft?.modelId && draft.generationMode !== 'analysis' ? JSON.stringify({
    modelId:draft.modelId,type:draft.type,priceVersion,
    input:{wmDuration:draft.duration,wmOutputQuality:draft.outputQuality,quality:draft.quality,
      aspect_ratio:draft.aspectRatio,count}
  }) : '';
  const [result,setResult] = useState<{key:string;credits:number|null}>();
  const value = result?.key === key ? result.credits : undefined;
  useEffect(()=>{
    if (displayed) displayed.current=value ?? null;
    return ()=>{if(displayed) displayed.current=null};
  },[displayed,value]);
  useEffect(()=>{
    if (!key) return;
    const controller = new AbortController();
    const timer = setTimeout(()=>{
      previewCredits(key,controller.signal).then(credits=>setResult({key,credits})).catch(()=>{
        if (!controller.signal.aborted) setResult({key,credits:null});
      });
    },180);
    return ()=>{clearTimeout(timer);controller.abort()};
  },[key]);
  return key ? value : undefined;
}

export function CreditEstimate({credits}:{credits?:number|null}) {
  return <span className="text-xs text-white/65" aria-live="polite">
    {credits == null ? credits === null ? '暂时无法预估积分' : '正在估算积分…' : '预计 '+credits+' 积分'}
  </span>;
}

const day = 24 * 60 * 60 * 1000;

export function useGenerationConfirmation() {
  const displayed = useRef<number|null>(null);
  const accountId = usePlatformAccount().data?.user.id;
  const [quote, setQuote] = useState<GenerationQuote | null>(null);
  const [skip, setSkip] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<{resolve: (ok: boolean) => void; accountId?: string} | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  const request = useCallback((next: GenerationQuote) => {
    if (pending.current) return Promise.resolve(false);
    try {
      if ((displayed.current === null || displayed.current === next.credits) && accountId && Number(localStorage.getItem('generation-confirm-until:'+accountId)) > Date.now())
        return Promise.resolve(true);
    } catch { /* Browser blocked local storage. Show confirmation. */ }
    return new Promise<boolean>(resolve => {
      pending.current = {resolve, accountId};
      setSkip(false);
      setQuote(next);
    });
  }, [accountId]);

  const finish = (confirmed: boolean) => {
    const current = pending.current;
    if (!current) return;
    pending.current = null;
    const accepted = confirmed && current.accountId === accountId;
    if (accepted && skip && accountId) {
      try { localStorage.setItem('generation-confirm-until:'+accountId, String(Date.now()+day)); }
      catch { /* The submission can still proceed. */ }
    }
    dialog.current?.close();
    setQuote(null);
    current.resolve(accepted);
  };

  useEffect(() => {
    if (quote && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      dialog.current.querySelector<HTMLButtonElement>('button')?.focus();
    }
  }, [quote]);
  useEffect(() => () => {
    pending.current?.resolve(false);
    pending.current = null;
  }, []);

  const content = quote && (
    <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={descriptionId}
      onCancel={event=>{event.preventDefault();finish(false)}}
      className="pointer-events-auto fixed inset-0 m-auto w-[min(440px,92vw)] rounded-2xl border border-white/15 bg-neutral-900 p-6 text-white shadow-2xl backdrop:bg-black/65">
      <h2 id={titleId} className="text-lg font-semibold">确认生成？</h2>
      <dl id={descriptionId} className="my-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 break-all text-sm">
        <dt className="text-white/60">模型</dt><dd>{quote.model}</dd>
        <dt className="text-white/60">{quote.unit==='张'?'数量':'时长'}</dt><dd>{quote.units} {quote.unit}</dd>
        <dt className="text-white/60">预计扣除</dt><dd>{quote.credits + ' 积分'}</dd>
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={skip} onChange={e=>setSkip(e.target.checked)}/>24 小时内不再提醒</label>
        <div className="ml-auto flex gap-2">
          <button data-glass-action="frost" type="button" className="min-h-9 rounded-lg border border-white/20 px-3" onClick={()=>finish(false)}>取消</button>
          <button data-glass-action="solid" type="button" className="min-h-9 rounded-lg bg-orange-500 px-3 font-semibold text-black" onClick={()=>finish(true)}>确认生成</button>
        </div>
      </div>
    </dialog>
  );
  return {request, content, displayed};
}
