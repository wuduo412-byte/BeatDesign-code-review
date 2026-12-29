import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(
  new URL('./beatapi-product-shell.tsx', import.meta.url),
  'utf8'
);

test('product shell keeps navigation and delegates account state to the shared badge', () => {
  assert.match(source, /label: copy\.home, href: '\/'/);
  assert.match(source, /label: t\('studio'\), href: '\/studio'/);
  assert.match(source, /label: t\('canvas'\), href: '\/canvas'/);
  assert.match(source, /href: '\/projects\?workspace=editor'/);
  assert.match(source, /href: '\/projects\?workspace=assets'/);
  assert.doesNotMatch(source, /href: '\/pricing'/);
  assert.doesNotMatch(source, /ProductSurface.*pricing/);
  assert.match(source, /showAccountLinks && <PlatformAccountBadge compact/);
  assert.doesNotMatch(source, /href="\/sign-in"/);
  assert.doesNotMatch(source, /useSession/);
});
