import assert from 'node:assert/strict';
import test from 'node:test';

import { renderToStaticMarkup } from 'react-dom/server';

import { BeatCanvasComposerModelPicker } from './beatcanvas-composer-model-picker';

test('default canvas model picker fits the label and limits long model names on narrow screens', () => {
  const html = renderToStaticMarkup(
    <BeatCanvasComposerModelPicker
      activeDraftId="draft-1"
      isDraftBusy={false}
      isOpen={false}
      modelOptions={[
        {
          id: 'seedance-2',
          name: 'Seedance 2.0',
          uploadPath: '/api/generate',
          imageBucketName: 'test',
        },
      ]}
      onDraftModelChange={() => {}}
      onOpenChange={() => {}}
      selectedModelId="seedance-2"
      selectedModelLabel="Seedance 2.0"
    />
  );

  assert.match(html, /min-w-0 max-w-full/);
  assert.ok(html.includes('glass-canvas-model w-fit max-w-full'));
  assert.match(html, /title="Seedance 2.0"/);
  assert.doesNotMatch(html, /lg:min-w-\[196px\]/);
});

for (const [type, amount, seconds, expected] of [
  ['image', 100, undefined, /100 credits\/image/],
  ['video', 40, 10, /40 credits\/sec<\/span>/],
  ['video', 40, undefined, /40 credits\/sec<\/span>/],
] as const) {
  test(`canvas model picker renders ${type} price with its billing unit`, () => {
    const html = renderToStaticMarkup(
      <BeatCanvasComposerModelPicker
        activeDraftId="draft-price"
        durationSeconds={seconds}
        isDraftBusy={false}
        isOpen
        modelOptions={[{ id: 'priced', name: 'Priced model', uploadPath: '/api/generate', imageBucketName: 'test',
          creditPrice: { amount, type } }]}
        onDraftModelChange={() => {}}
        onOpenChange={() => {}}
        selectedModelId="priced"
        selectedModelLabel="Priced model"
      />
    );
    assert.match(html, expected);
    assert.doesNotMatch(html, /sec ≈/);
  });
}
