import { useEffect, useMemo, useState } from 'react';
import { applyStudioDraftModel, createStudioDraftCard } from '@/core/studio/studio-draft';
import { isCanvasImageSource, type CanvasGenerationCard } from '@/core/beatcanvas/canvas-types';
import type { BeatCanvasFrontLayerValue } from './beatcanvas-front-layer-context';

export function useQuickImageDraft(layer: BeatCanvasFrontLayerValue, selected?: string) {
  const source = selected ? layer.cards[selected] : undefined;
  const id =
    source && isCanvasImageSource(source) ? source.id : null;
  const models = useMemo(
    () => layer.imageModels.filter((m) => m.supportsReferenceImage && m.available !== false),
    [layer.imageModels],
  );
  const [draft, setDraft] = useState<CanvasGenerationCard | null>(null);
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    setClosed(false);
    setDraft(null);
  }, [id]);
  useEffect(() => {
    if (!id || closed) return;
    setDraft((current) => {
      if (current?.referenceCardIds[0] === id && (current.modelId || !models.length)) return current;
      const savedModel = models.find(model => model.id === source?.modelId);
      const initial = createStudioDraftCard({ type: 'image', model: savedModel ?? models[0] ?? null, prompt: source?.prompt });
      const savedParameters = savedModel && source ? {
        aspectRatio: source.aspectRatio, outputQuality: source.outputQuality, quality: source.quality,
        backgroundSource: source.backgroundSource, mode: source.mode, variant: source.variant,
      } : {};
      return {
        ...initial,
        ...savedParameters,
        id: 'shape:' + crypto.randomUUID(),
        name: '图片生成',
        referenceCardIds: [id],
      };
    });
  }, [id, closed, models, source]);
  if (!id || closed || !draft || draft.referenceCardIds[0] !== id) return null;
  // Only direct inputs are included. Upstream assets keep their own references.
  const direct = [id, ...layer.cards[id].referenceCardIds.filter(key =>
    key !== layer.cards[id].sourceConfigCardId && (layer.cards[key]?.type === 'image' || layer.cards[key]?.kind === 'text'))];
  const currentDraft = {...draft, referenceCardIds:direct};
  const patch = (fields: Partial<CanvasGenerationCard>) => {
    const next = { ...draft, ...fields };
    setDraft(next);
    layer.onQuickImageDraftChange(id, next);
  };
  const actions: Partial<BeatCanvasFrontLayerValue> = {
    onDraftPromptChange: (_, prompt) => patch({ prompt }),
    onDraftModelChange: (_, key) => {
      const model = models.find((m) => m.id === key);
      if (model) patch(applyStudioDraftModel({ draft, model }));
    },
    onDraftAspectRatioChange: (_, aspectRatio) => patch({ aspectRatio }),
    onDraftOutputQualityChange: (_, outputQuality) => patch({ outputQuality }),
    onDraftQualityChange: (_, quality) => patch({ quality }),
    onDraftBackgroundSourceChange: (_, backgroundSource) => patch({ backgroundSource }),
    onDraftModeChange: (_, mode) => patch({ mode }),
    onDraftVariantChange: (_, variant) => patch({ variant }),
    onGenerateDraft: () => {
      if (!models.some((m) => m.id === draft.modelId)) return;
      const id = 'shape:' + crypto.randomUUID();
      layer.onGenerateDraft(id, { ...currentDraft, id });
    },
  };
  return { draft:currentDraft, sourceId: id, models, actions, close: () => setClosed(true) };
}
