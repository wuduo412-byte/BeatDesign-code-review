import {CreditEstimate,useCreditEstimate} from '@/components/app/generation-confirmation';
import { CanvasTimeHint } from '@/components/app/generation-time-hint';
import { Textarea } from '@/components/ui/textarea';
import { useTranslations } from '@/core/workspace-lib/shims/next-intl';
import { cn } from '@/lib/utils';
import type { CanvasGenerationCard } from '@/core/beatcanvas/canvas-types';
import {
  filterCanvasReferenceMentions,
  findActiveCanvasReferenceMention,
  insertCanvasReferenceMention,
  type ActiveCanvasReferenceMention,
  type CanvasReferenceMention,
} from '@/core/beatcanvas/reference-mentions';
import { ArrowUp, FileText, Image, Loader2, Video, X } from 'lucide-react';
import { useId, useRef, useState, type ReactNode, type RefObject } from 'react';

import {
  stopComposerEvent,
  stopComposerKeyboardEvent,
} from './beatcanvas-composer-utils';
import {
  composerCardClassName,
  composerGenerateButtonClassName,
} from '@/components/app/composer-styles';
import type {
  CanvasLabels,
  BeatCanvasComposerPresentation,
} from './beatcanvas-front-layer-context';

export function BeatCanvasComposerShell({
  activeDraftCard,
  children,
  composerRef,
  isDraftBusy,
  unitCredits,
  estimatedSeconds,
  isPromptComposing,
  labels,
  onActiveComposerCardIdChange,
  onComposerFocusChange,
  onComposerPointerChange,
  onPromptChange,
  onPromptCommit,
  onGenerateDraft,
  onPromptCompositionChange,
  primaryButtonLabel: primaryButtonLabelOverride,
  promptCharacterCount,
  promptCharacterLimit,
  promptInputValue,
  promptPlaceholder,
  presentation,
  frameControls,
  promptAccessory,
  hideMentionButton = false,
  docked = false,
  maxHeight,
  promptReferences = [],
  position,
  takeCount: _takeCount = 0,
  generationBlockers = [],
}: {
  activeDraftCard: CanvasGenerationCard;
  children: ReactNode;
  composerRef: RefObject<HTMLElement | null>;
  isDraftBusy: boolean;
  unitCredits?: number;
  estimatedSeconds?: number;
  isPromptComposing: boolean;
  labels: CanvasLabels;
  onActiveComposerCardIdChange: (cardId: string | null) => void;
  onComposerFocusChange?: (isFocusWithinComposer: boolean) => void;
  onComposerPointerChange?: (isPointerWithinComposer: boolean) => void;
  onPromptChange: (nextPrompt: string) => void;
  onPromptCommit: (nextPrompt: string) => void;
  onGenerateDraft: (draftId: string) => void;
  onPromptCompositionChange: (composing: boolean) => void;
  primaryButtonLabel?: string;
  promptCharacterCount: number;
  promptCharacterLimit: number;
  promptInputValue: string;
  promptPlaceholder: string;
  presentation?: BeatCanvasComposerPresentation | null;
  frameControls?: ReactNode;
  promptAccessory?:
    | ReactNode
    | ((insertReferenceMention: (alias: string) => void) => ReactNode);
  hideMentionButton?: boolean;
  docked?: boolean;
  maxHeight?: number;
  promptReferences?: Array<
    CanvasReferenceMention & { thumbnailUrl: string | null }
  >;
  position?: { left: number; top: number } | null;
  takeCount?: number;
  generationBlockers?: readonly string[];
}) {
  const estimate = useCreditEstimate(activeDraftCard,undefined,unitCredits);
  const blockerDescriptionId = useId();
  const timeT = useTranslations('AppShell.generationTime');
  const mediaT = useTranslations('Common.media');
  const promptInputRef = useRef<HTMLTextAreaElement | null>(null);
  const [activeMention, setActiveMention] =
    useState<ActiveCanvasReferenceMention | null>(null);
  const [selectedMentionIndex, setSelectedMentionIndex] = useState(0);
  const primaryButtonLabel =
    primaryButtonLabelOverride ??
    (isDraftBusy ? timeT('history') : labels.generateLabel);
  const isPrimaryDisabled =
    isDraftBusy || isPromptComposing || generationBlockers.length > 0;
  const mentionOptions = activeMention
    ? filterCanvasReferenceMentions({
        mentions: promptReferences,
        query: activeMention.query,
      })
    : [];

  const selectReferenceMention = (
    alias: string,
    mentionOverride?: ActiveCanvasReferenceMention | null
  ) => {
    const input = promptInputRef.current;
    const selectionStart = input?.selectionStart ?? promptInputValue.length;
    const selectionEnd = input?.selectionEnd ?? selectionStart;
    const result = insertCanvasReferenceMention({
      prompt: promptInputValue,
      alias,
      selectionStart,
      selectionEnd,
      activeMention: mentionOverride ?? activeMention,
    });

    onPromptChange(result.prompt);
    setActiveMention(null);
    setSelectedMentionIndex(0);
    window.requestAnimationFrame(() => {
      promptInputRef.current?.focus();
      promptInputRef.current?.setSelectionRange(result.caret, result.caret);
    });
  };

  const renderedPromptAccessory =
    typeof promptAccessory === 'function'
      ? promptAccessory((alias) => selectReferenceMention(alias, null))
      : promptAccessory;

  return (
    <section
      ref={composerRef}
      data-docked-composer={docked || undefined}
      className={cn(
        'beat-composer nowheel beat-pop-in pointer-events-auto absolute z-[60] isolate',
        composerCardClassName,
        'w-[min(680px,calc(100vw-32px))]',
        maxHeight && 'overflow-y-auto',
        position ? '' : 'bottom-[98px] left-1/2 -translate-x-1/2'
      )}
      style={position ? { left: `clamp(16px, ${position.left}px, calc(100% - min(680px, 100vw - 32px) - 16px))`, top: position.top, maxHeight } : undefined}
      onPointerDown={stopComposerEvent}
      onPointerDownCapture={stopComposerEvent}
      onPointerEnter={() => onComposerPointerChange?.(true)}
      onPointerLeave={() => onComposerPointerChange?.(false)}
      onFocusCapture={() => onComposerFocusChange?.(true)}
      onBlurCapture={(event) => {
        const nextFocusedElement = event.relatedTarget;
        if (
          nextFocusedElement instanceof Node &&
          event.currentTarget.contains(nextFocusedElement)
        ) {
          return;
        }
        onComposerFocusChange?.(false);
      }}
      onKeyDownCapture={event => {
        // Let the select handle navigation, typeahead and Escape before canvas shortcuts.
        if (event.target instanceof Element && event.target.closest('.glass-select,[data-glass-popup]')) return;
        stopComposerKeyboardEvent(event);
      }}
      onKeyUpCapture={stopComposerKeyboardEvent}
    >
      {/* ── Header row ── */}
      <div className="px-3.5 pt-3">
        <div className="relative min-w-0">
          <div className="mb-2 pl-1 text-xs text-[var(--beat-text-3)]">参考内容</div>
          <div suppressHydrationWarning className="contents">
            {renderedPromptAccessory ? (
              <div
                data-composer-reference-row
                className="mb-2 flex min-h-10 min-w-0 items-center gap-2 pl-1"
              >
                {renderedPromptAccessory}
                {!hideMentionButton && promptReferences.length > 0 && <button data-glass-action="menu" type="button" className="shrink-0 rounded-lg px-2 py-1 text-xs text-white/70 hover:bg-white/10"
                  onClick={()=>{
                    const next = promptInputValue + (promptInputValue ? ' @' : '@');
                    onPromptChange(next);
                    setActiveMention(findActiveCanvasReferenceMention({prompt:next,caret:next.length}));
                    setSelectedMentionIndex(0);
                    promptInputRef.current?.focus();
                  }}>@引用</button>}
              </div>
            ) : null}
            {frameControls}
            <div className="relative mt-2">
              <Textarea
                ref={promptInputRef}
                style={docked ? {height:58,minHeight:58,maxHeight:58} : undefined}
                value={promptInputValue}
                onChange={(event) => {
                  const nextPrompt = event.target.value;
                  onPromptChange(nextPrompt);
                  setActiveMention(
                    findActiveCanvasReferenceMention({
                      prompt: nextPrompt,
                      caret: event.target.selectionStart ?? nextPrompt.length,
                    })
                  );
                  setSelectedMentionIndex(0);
                }}
                onClick={(event) => {
                  setActiveMention(
                    findActiveCanvasReferenceMention({
                      prompt: event.currentTarget.value,
                      caret:
                        event.currentTarget.selectionStart ??
                        event.currentTarget.value.length,
                    })
                  );
                }}
                onKeyDown={(event) => {
                  if (!activeMention || mentionOptions.length === 0) return;

                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    const direction = event.key === 'ArrowDown' ? 1 : -1;
                    setSelectedMentionIndex((current) =>
                      (current + direction + mentionOptions.length) %
                      mentionOptions.length
                    );
                    return;
                  }

                  if (event.key === 'Enter' || event.key === 'Tab') {
                    event.preventDefault();
                    const mention = mentionOptions[selectedMentionIndex];
                    if (mention) {
                      selectReferenceMention(mention.alias, activeMention);
                    }
                    return;
                  }

                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setActiveMention(null);
                  }
                }}
                onBlur={() => {
                  window.requestAnimationFrame(() => setActiveMention(null));
                }}
                onCompositionStart={() => {
                  onPromptCompositionChange(true);
                }}
                onCompositionEnd={(event) => {
                  if (!activeDraftCard || isDraftBusy) {
                    return;
                  }

                  onPromptCompositionChange(false);
                  onPromptCommit(event.currentTarget.value);
                }}
                placeholder={promptPlaceholder}
                readOnly={isDraftBusy}
                className="h-[clamp(84px,14vh,140px)] min-h-[84px] max-h-[160px] resize-none overflow-y-auto rounded-xl border-0 bg-white/[0.025] p-3 text-[14px] font-medium leading-[1.6] shadow-none outline-none placeholder:text-[14px] placeholder:font-normal focus:border-transparent focus:outline-none"
              />

              {activeMention && mentionOptions.length > 0 ? (
                <div className="beat-pop-in absolute left-2 bottom-full z-50 mb-1.5 max-h-40 overflow-y-auto w-[min(340px,calc(100vw-72px))] rounded-xl border border-white/10 bg-[var(--beat-surface-2)] p-1.5 shadow-[0_22px_54px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.04)]">
                  {mentionOptions.slice(0, 8).map((mention, index) => {
                    const reference = promptReferences.find(
                      (item) => item.cardId === mention.cardId
                    );
                    return (
                      <button
                        key={mention.cardId}
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() =>
                          selectReferenceMention(mention.alias, activeMention)
                        }
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition',
                          index === selectedMentionIndex
                            ? 'bg-white/[0.09] text-white'
                            : 'text-[var(--beat-text-2)] hover:bg-white/[0.06] hover:text-white'
                        )}
                      >
                        <span className="relative inline-flex size-8 shrink-0 overflow-hidden rounded-md bg-black/45">
                          {reference?.thumbnailUrl && mention.type === 'video' ? (
                            <video
                              src={reference.thumbnailUrl}
                              muted
                              playsInline
                              preload="metadata"
                              className="size-full object-cover"
                            />
                          ) : reference?.thumbnailUrl ? (
                            <img
                              src={reference.thumbnailUrl}
                              alt=""
                              draggable={false}
                              className="size-full object-cover"
                            />
                          ) : mention.type === 'video' ? (
                            <Video className="m-auto size-3.5" />
                          ) : (
                            <Image className="m-auto size-3.5" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-mono text-[11px] font-semibold text-[var(--beat-graph)]">
                            {mention.alias}
                          </span>
                          <span className="block truncate text-[12px] font-medium">
                            {mention.name}
                          </span>
                        </span>
                        <span className="text-[10px] font-medium uppercase tracking-[0.08em] text-white/30">
                          {mediaT(mention.type)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>

          <div className="absolute -top-1 right-0 flex items-center gap-2">
            <span
              className={cn(
                'text-[10px] font-medium tabular-nums',
                promptCharacterCount >= promptCharacterLimit
                  ? 'text-[var(--beatcanvas-warning)]'
                  : 'text-[var(--beat-text-3)]'
              )}
            >
              {promptCharacterCount}/{promptCharacterLimit}
            </span>
            <button data-glass-action="icon"
              type="button"
              className="inline-flex size-7 items-center justify-center rounded-lg text-[var(--beat-text-3)] transition hover:bg-white/10 hover:text-white"
              onClick={() => onActiveComposerCardIdChange(null)}
              aria-label={labels.closeComposerLabel}
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* ── Footer: options + CTA ── */}
      <div className="px-3.5 pb-3 pt-1.5">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <div className="mr-auto min-w-0 max-w-full">{children}</div>
          {activeDraftCard.modelId && activeDraftCard.generationMode!=='analysis' && <CreditEstimate credits={estimate}/>}

          <button data-glass-action="generate"
            type="button"
            onClick={() => {
              if (isPrimaryDisabled) return;
              onGenerateDraft(activeDraftCard.id);
            }}
            disabled={isPrimaryDisabled}
            aria-label={primaryButtonLabel}
            aria-describedby={
              generationBlockers.length ? blockerDescriptionId : undefined
            }
            className={cn(
              composerGenerateButtonClassName,
              'relative'
            )}
          >
            {isDraftBusy ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <ArrowUp className="size-3.5" />
            )}
          </button>
        </div>
        {generationBlockers.length > 0 && (
          <ul
            id={blockerDescriptionId}
            role="status"
            aria-live="polite"
            className="mt-3 space-y-1 text-xs text-[var(--beatcanvas-warning)]"
          >
            {generationBlockers.map((reason, index) => (
              <li key={`${index}:${reason}`}>{reason}</li>
            ))}
          </ul>
        )}
      </div>
      {isDraftBusy && <CanvasTimeHint cardId={activeDraftCard.id} seconds={estimatedSeconds} />}
    </section>
  );
}
