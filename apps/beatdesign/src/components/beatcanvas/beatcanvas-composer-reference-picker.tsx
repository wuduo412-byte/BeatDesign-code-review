import { FileText, Image as ImageIcon, Music, Plus, Upload, Video, X } from 'lucide-react';
import { useRef, useState } from 'react';

export type CanvasReferenceCardOption = {
  id: string;
  name: string;
  type: 'image' | 'video' | 'audio' | 'text';
  thumbnailUrl: string | null;
  alias?: string;
};

export function BeatCanvasComposerReferencePicker({
  cards, title, isOpen, disabled, canAdd, primaryId, onOpenChange,
  onUpload, onPickFromCanvas, onMention, onRemove, onReorder,
}: {
  cards: CanvasReferenceCardOption[];
  title?: string;
  isOpen: boolean;
  disabled: boolean;
  canAdd: boolean;
  primaryId?: string;
  onOpenChange: (open: boolean) => void;
  onUpload: () => void;
  onPickFromCanvas: () => void;
  onMention: (alias: string) => void;
  onRemove: (id: string) => void;
  onReorder?: (id: string, overId: string) => void;
}) {
  const dragged = useRef<string | null>(null);

  return (
    <div className="min-w-0" data-reference-group={title ?? '参考图'}>
      {title && <span className="mb-1 block text-xs text-white/75">{title}</span>}
      <div className="nowheel flex min-w-0 items-center gap-2 overflow-x-auto">
        {cards.map(card => (
          <div key={card.id} className="relative shrink-0" draggable={!disabled && Boolean(onReorder) && card.id !== primaryId}
            onDragStart={event => {
              dragged.current = card.id;
              event.dataTransfer.setData('text/plain', card.id);
              event.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={event => { if (dragged.current) event.preventDefault(); }}
            onDrop={event => {
              if (!dragged.current) return;
              event.preventDefault();
              if (card.id !== primaryId && card.id !== dragged.current) onReorder?.(dragged.current, card.id);
              dragged.current = null;
            }}
            onDragEnd={() => { dragged.current = null; }}>
            <button type="button" className="block rounded-lg focus-visible:ring-2 focus-visible:ring-orange-400"
              data-reference-id={card.id} title={card.alias ? `${card.alias} · ${card.name}` : card.name}
              aria-label={card.name} disabled={disabled || !card.alias} onClick={() => { if (card.alias) onMention(card.alias); }}>
              <ReferenceThumbnail card={card} />
            </button>
            {card.id !== primaryId && (
              <button data-glass-action="icon" type="button" aria-label={title ? `移除${title}` : '断开参考图'} disabled={disabled}
                className="absolute right-0 top-0 grid size-6 place-items-center rounded-full bg-black/80 text-white hover:bg-red-700"
                onClick={() => onRemove(card.id)}><X size={13} /></button>
            )}
          </div>
        ))}
        <button data-glass-action="menu" type="button" aria-label={title ? `添加${title}` : '添加参考图'}
          aria-expanded={isOpen} title={canAdd ? (title ?? '添加参考图') : '当前模型或模式不支持更多参考素材'}
          disabled={disabled || !canAdd} onClick={() => onOpenChange(!isOpen)}
          className="grid h-14 w-12 shrink-0 place-items-center rounded-xl border border-white/10 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-45">
          <Plus size={18} />
        </button>
      </div>
      {isOpen && (
        <div className="beat-composer-options absolute bottom-full left-3 z-50 grid gap-1 rounded-lg border border-white/15 bg-neutral-900 p-2 text-sm text-white">
          <button data-glass-action="frost" type="button" className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-white/10"
            onClick={() => { onOpenChange(false); onUpload(); }}><Upload size={15} />上传文件</button>
          <button data-glass-action="frost" type="button" className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-white/10"
            onClick={() => { onOpenChange(false); onPickFromCanvas(); }}><ImageIcon size={15} />从画布选择</button>
        </div>
      )}
    </div>
  );
}

function ReferenceThumbnail({ card }: { card: CanvasReferenceCardOption }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const Placeholder = card.type === 'text' ? FileText : card.type === 'audio' ? Music : card.type === 'video' ? Video : ImageIcon;
  return (
    <span className="grid size-14 place-items-center overflow-hidden rounded-lg bg-black/45">
      {card.thumbnailUrl && failedUrl !== card.thumbnailUrl && card.type === 'image' ? (
        <img src={card.thumbnailUrl} alt="" draggable={false} className="size-full object-cover"
          onError={() => setFailedUrl(card.thumbnailUrl)} />
      ) : card.thumbnailUrl && failedUrl !== card.thumbnailUrl && card.type === 'video' ? (
        <video src={card.thumbnailUrl} muted playsInline preload="metadata" className="size-full object-cover"
          onError={() => setFailedUrl(card.thumbnailUrl)} />
      ) : <Placeholder className="size-5 text-white/55" />}
    </span>
  );
}
