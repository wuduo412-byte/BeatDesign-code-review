import assert from 'node:assert/strict';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { BeatCanvasComposerReferencePicker } from './beatcanvas-composer-reference-picker';

const preview = { id: 'forest', name: 'Forest', type: 'image' as const, thumbnailUrl: '/forest.webp', alias: 'Image1' };
function render({ open = false, primary = false, title }: { open?: boolean; primary?: boolean; title?: string } = {}) {
  return renderToStaticMarkup(
    <BeatCanvasComposerReferencePicker
      cards={[preview]} title={title} primaryId={primary ? preview.id : undefined}
      isOpen={open} disabled={false} canAdd
      onOpenChange={() => {}} onUpload={() => {}} onPickFromCanvas={() => {}}
      onMention={() => {}} onRemove={() => {}}
    />
  );
}

test('the canvas reference group renders the actual image and one add button', () => {
  const html = render();
  assert.match(html, /src="\/forest.webp"/);
  assert.match(html, /aria-label="添加参考图"/);
  assert.match(html, /aria-label="断开参考图"/);
  assert.doesNotMatch(html, /上传文件|从画布选择/);
});

test('the shared add menu contains only upload and choose from the canvas', () => {
  const html = render({ open: true });
  assert.match(html, />上传文件<\/button>/);
  assert.match(html, />从画布选择<\/button>/);
  assert.equal((html.match(/beat-composer-options/g) ?? []).length, 1);
});

test('a frame slot labels the same add control without making the main image removable', () => {
  assert.match(render({ title: '尾帧' }), /aria-label="添加尾帧"/);
  assert.doesNotMatch(render({ primary: true }), /aria-label="断开参考图"/);
});
