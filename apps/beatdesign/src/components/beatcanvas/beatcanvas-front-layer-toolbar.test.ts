import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(
  new URL('./beatcanvas-front-layer.tsx', import.meta.url),
  'utf8'
);

test('the combined canvas tool stays at the bottom when a composer is open', () => {
  assert.match(source, /<div data-canvas-bar/);
  assert.match(source, /pointer-events-auto absolute bottom-4 left-1\/2/);
  assert.match(source, /aria-label="移动／选择"/);
  assert.doesNotMatch(source, /\{!activeDraftCard \? \(/);
});

test('canvas composer responds to clicks and keeps its target during reference picking', () => {
  assert.match(source, /beatcanvas:card-click/);
  assert.match(source, /beatcanvas:pane-click/);
  assert.match(source, /editor\.setSelectedShapes\(\[referencePickTarget\]\)/);
  assert.doesNotMatch(source, /registerGenerationCardHoverCallback|COMPOSER_HOVER_OPEN_DELAY_MS/);
});
