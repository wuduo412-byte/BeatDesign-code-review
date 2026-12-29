import { ArrowRight, Plus, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

const ideas = [
  { name: '琥珀香氛', file: 'amber', prompt: '暖色玻璃香氛瓶放在浅色石台上，斜向窗光穿过瓶身。' },
  {
    name: '蓝调雪线',
    file: 'snow',
    prompt: '蓝调时刻，远山倒映在平静湖面，岸边有一点暖色灯光。',
  },
  {
    name: '钴蓝褶皱',
    file: 'fabric',
    prompt: '钴蓝织物在摄影棚内悬浮，干净的侧光突出折叠和质地。',
  },
  {
    name: '午后庭院',
    file: 'courtyard',
    prompt: '深色拱门通向安静庭院，午后日光照亮水面和一株树。',
  },
];
const imagePath = (idea: (typeof ideas)[number]) => '/workbench/' + idea.file + '.webp';

export function WorkbenchIdeas({
  onChoose,
  disabled,
  quick,
}: {
  quick?: boolean;
  onChoose: (source: File | (typeof ideas)[number]) => void;
  disabled: boolean;
}) {
  if (quick)
    return (
      <div className="wb-quick">
        {['产品灵感', '场景灵感', '材质灵感'].map((label, i) => (
          <button
            type="button"
            key={label}
            disabled={disabled}
            onClick={() => onChoose(ideas[i])}
          >
            {label}
            <ArrowRight size={15} />
          </button>
        ))}
      </div>
    );
  return (
    <section className="wb-samples" id="workbench-materials">
      <h2>素材广场</h2>
      <p>选择一张示例，把它加入当前创作。</p>
      <div>
        {ideas.map((idea) => (
          <button
            type="button"
            key={idea.file}
            disabled={disabled}
            aria-label={'用作参考：' + idea.name}
            onClick={() => onChoose(idea)}
          >
            <img src={imagePath(idea)} alt="" />
            <span>{idea.name}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function useWorkbenchReference(limit: number, count: number, onReady: (files: File[], prompt?: string) => Promise<void>) {
  const [issue, setIssue] = useState('');
  const [reading, setReading] = useState(false);
  const token = useRef(0);
  function reset() {
    token.current++;
    setReading(false);
    setIssue('');
  }
  async function choose(source: File | File[] | (typeof ideas)[number]) {
    const current = ++token.current;
    setIssue('');
    setReading(true);
    try {
      const idea = Array.isArray(source) || source instanceof File ? undefined : source;
      const files = Array.isArray(source) ? source : source instanceof File ? [source] : [];
      if (!limit) { setIssue("当前线路不支持参考图，请切换模型。"); return; }
      if ((limit === 1 ? 0 : count) + (idea ? 1 : files.length) > limit || count > limit) {
        setIssue("该线路最多支持 "+limit+" 张参考图，请减少数量。"); return;
      }
      if (idea) {
        const response = await fetch(imagePath(idea));
        if (!response.ok) throw new Error();
        files.push(new File([await response.blob()], idea.name + '.webp', { type: 'image/webp' }));
      }
      for (const file of files) {
        if (!['image/webp','image/png','image/jpeg'].includes(file.type)) throw new Error();
        (await createImageBitmap(file)).close();
      }
      if (current === token.current && files.length) await onReady(files, idea?.prompt);
    } catch {
      if (current === token.current) setIssue('参考图读取或上传失败，请重试。');
    } finally {
      if (current === token.current) setReading(false);
    }
  }
  return { choose, reading, issue, reset };
}

export function WorkbenchReference({
  file, limit,
  urls,
  onChoose,
  onRemove,
  disabled,
  issue,
  reading,
}: {
  file: File | null; limit: number;
  urls: string[];
  onChoose: (file: File[]) => void;
  onRemove: (url: string) => void;
  disabled: boolean;
  issue: string;
  reading: boolean;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState('');
  const [zoom, setZoom] = useState(1);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const changeZoom = useCallback((delta: number) => {
    setZoom((value) => Math.max(1, Math.min(5, value + delta)));
  }, []);
  const attachViewport = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return;
      function wheel(event: WheelEvent) {
        event.preventDefault();
        changeZoom(event.deltaY < 0 ? 0.25 : -0.25);
      }
      element.addEventListener('wheel', wheel, { passive: false });
      return () => element.removeEventListener('wheel', wheel);
    },
    [changeZoom]
  );
  const [local, setLocal] = useState('');
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setLocal(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const images = file ? (local ? [local] : []) : urls;
  return (
    <>
      <div
        className="wb-refbar"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          if (!disabled && event.dataTransfer.files.length) onChoose(Array.from(event.dataTransfer.files));
        }}
      >
        <input
          type="file"
          ref={picker}
          multiple={limit > 1}
          disabled={disabled || !limit}
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (files.length) onChoose(files);
          }}
        />
        <button data-glass-action="frost"
          type="button"
          disabled={disabled || !limit || images.length > limit || (limit > 1 && images.length === limit)}
          className="wb-upload disabled:opacity-60"
          onClick={() => picker.current?.click()}
        >
          <Plus size={19} />
          {reading ? '正在处理参考图…' : !limit ? '不支持参考图' : limit === 1 && images.length ? '替换参考图' : '添加参考图'}
        </button>
        {limit > 0 && <span className="text-xs text-[var(--beat-text-2)]">{images.length} / {limit} 张</span>}
        <div className="wb-reference-images flex flex-wrap items-center gap-2">
          {images.map((url) => (
            <div className="wb-ref" key={url}>
              <button
                type="button"
                aria-label="预览参考图"
                onClick={() => {
                  setZoom(1);
                  setPreview(url);
                }}
              >
                <img src={url} alt="" />
              </button>
              <button data-glass-action="icon"
                type="button"
                aria-label="移除参考图"
                disabled={disabled}
                onClick={() => onRemove(url)}
              >
                <X size={17} />
              </button>
            </div>
          ))}
          {reading && <span className="wb-ref-particles" aria-hidden="true" />}
        </div>
      </div>
      {issue && <p role="alert">{issue}</p>}
      <Dialog
        open={Boolean(preview)}
        onOpenChange={(open) => {
          if (!open) setPreview('');
        }}
      >
        <DialogContent className="max-w-[min(90vw,900px)] sm:max-w-[min(90vw,900px)] border-white/15 bg-[#212121] text-white">
          <DialogTitle>参考图预览</DialogTitle>
          <DialogDescription className="sr-only">
            使用按钮或滚轮缩放，放大后拖动查看。
          </DialogDescription>
          <div data-glass-group="" className="wb-preview-tools">
            <button data-glass-action="icon"
              type="button"
              aria-label="缩小预览"
              disabled={zoom <= 1}
              onClick={() => changeZoom(-0.25)}
            >
              <ZoomOut size={21} />
            </button>
            <span>{Math.round(zoom * 100)}%</span>
            <button data-glass-action="icon"
              type="button"
              aria-label="放大预览"
              disabled={zoom >= 5}
              onClick={() => changeZoom(0.25)}
            >
              <ZoomIn size={21} />
            </button>
          </div>
          {preview && (
            <div
              className="wb-preview-viewport"
              ref={attachViewport}
              tabIndex={0}
              aria-label="参考图查看区"
              data-zoomed={zoom > 1}
              onPointerDown={(event) => {
                if (
                  zoom <= 1 ||
                  event.button !== 0 ||
                  event.pointerType !== 'mouse' ||
                  event.target === event.currentTarget
                )
                  return;
                const box = event.currentTarget;
                box.setPointerCapture(event.pointerId);
                drag.current = {
                  x: event.clientX,
                  y: event.clientY,
                  left: box.scrollLeft,
                  top: box.scrollTop,
                };
              }}
              onPointerMove={(event) => {
                if (!drag.current) return;
                const start = drag.current;
                event.currentTarget.scrollTo(
                  start.left + start.x - event.clientX,
                  start.top + start.y - event.clientY
                );
              }}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
            >
              <img
                src={preview}
                alt="当前参考图"
                draggable={false}
                onLoad={(event) => {
                  const image = event.currentTarget;
                  setSize({ width: image.naturalWidth, height: image.naturalHeight });
                }}
                style={{
                  width: `calc(min(100cqw, 65dvh * ${size.width / size.height}, ${size.width}px) * ${zoom})`,
                }}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
