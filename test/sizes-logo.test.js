import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  SIZES, cleanSizeKey, computeLayout,
  LOGO_MAX_SIDE, LOGO_MAX_CHARS, LOGO_POSITIONS, isSafeLogoDataUrl, cleanLogoPosition, cleanLogoSize, logoBox,
} from '../js/logic.js';
import { cleanEntry } from '../js/history.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('platform size presets export at the exact pixel sizes', () => {
  const dims = Object.fromEntries(Object.entries(SIZES).map(([k, v]) => [k, `${v.width}x${v.height}`]));
  assert.deepEqual(dims, {
    square: '1080x1080',
    portrait: '1080x1350',
    story: '1080x1920',
    facebook: '1200x630',
    google: '1200x900',
    wide: '1600x1000',
  });
  for (const s of Object.values(SIZES)) {
    assert.ok(s.name.includes(`${s.width}×${s.height}`), s.name);
    assert.ok(s.short.length > 0);
  }
});

test('every size preset has a radio button, and the sources are noted in the code', () => {
  const html = read('index.html');
  for (const key of Object.keys(SIZES)) assert.match(html, new RegExp(`name="size" value="${key}"`));
  const logic = read('js/logic.js');
  assert.match(logic, /buffer\.com/);
  assert.match(logic, /support\.google\.com\/business/);
});

test('cleanSizeKey keeps known sizes and falls back to square', () => {
  assert.equal(cleanSizeKey('story'), 'story');
  assert.equal(cleanSizeKey('google'), 'google');
  assert.equal(cleanSizeKey('nope'), 'square');
  assert.equal(cleanSizeKey('__proto__'), 'square');
  assert.equal(cleanSizeKey(undefined), 'square');
});

test('recent posts remember the new sizes', () => {
  for (const size of ['story', 'facebook', 'google']) {
    const e = cleanEntry({ id: 'a1', createdAt: 1, thumb: 'data:image/jpeg;base64,AAAA', look: { size } });
    assert.equal(e.look.size, size);
  }
  const bad = cleanEntry({ id: 'a1', createdAt: 1, thumb: 'data:image/jpeg;base64,AAAA', look: { size: 'huge' } });
  assert.equal(bad.look.size, undefined);
});

test('isSafeLogoDataUrl accepts small png/jpeg/webp data URLs only', () => {
  assert.equal(isSafeLogoDataUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeLogoDataUrl('data:image/jpeg;base64,/9j/4AAQ'), true);
  assert.equal(isSafeLogoDataUrl('data:image/webp;base64,UklGRg=='), true);
  assert.equal(isSafeLogoDataUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeLogoDataUrl('https://example.com/logo.png'), false);
  assert.equal(isSafeLogoDataUrl('data:image/png;base64,abc"onerror=x'), false);
  assert.equal(isSafeLogoDataUrl(''), false);
  assert.equal(isSafeLogoDataUrl(null), false);
  assert.equal(isSafeLogoDataUrl(`data:image/png;base64,${'A'.repeat(LOGO_MAX_CHARS)}`), false);
  assert.equal(LOGO_MAX_SIDE, 256);
});

test('logo corner and size fall back to safe defaults', () => {
  assert.deepEqual(LOGO_POSITIONS, ['top-left', 'top-right', 'bottom-left', 'bottom-right']);
  assert.equal(cleanLogoPosition('bottom-left'), 'bottom-left');
  assert.equal(cleanLogoPosition('middle'), 'top-right');
  assert.equal(cleanLogoSize('large'), 'large');
  assert.equal(cleanLogoSize('toString'), 'medium');
  assert.equal(cleanLogoSize(undefined), 'medium');
});

test('logoBox puts the logo inside the chosen corner, above the credit line', () => {
  for (const key of Object.keys(SIZES)) {
    const { width, height } = SIZES[key];
    const layout = computeLayout({ width, height, hasTitle: true, hasCredit: true });
    for (const position of LOGO_POSITIONS) {
      const b = logoBox(layout, 512, 256, { position, size: 'large' });
      assert.ok(b.x >= layout.pad && b.x + b.w <= width - layout.pad, `${key} ${position} x`);
      assert.ok(b.y >= layout.pad, `${key} ${position} top`);
      if (layout.credit) assert.ok(b.y + b.h <= layout.credit.y, `${key} ${position} clears credit`);
      assert.ok(Math.abs(b.w - b.h * 2) <= 1, 'keeps the logo shape');
      if (position.endsWith('left')) assert.ok(b.x < width / 2);
      else assert.ok(b.x > width / 2);
      if (position.startsWith('top')) assert.ok(b.y < height / 2);
      else assert.ok(b.y > height / 2);
    }
  }
});

test('logoBox grows with the size option and refuses bad input', () => {
  const layout = computeLayout({ width: 1080, height: 1080 });
  const small = logoBox(layout, 200, 200, { size: 'small' });
  const medium = logoBox(layout, 200, 200, { size: 'medium' });
  const large = logoBox(layout, 200, 200, { size: 'large' });
  assert.ok(small.w < medium.w && medium.w < large.w);
  assert.equal(logoBox(layout, 0, 100), null);
  assert.equal(logoBox(null, 100, 100), null);
});

test('the logo stays on this device: stored locally, never sent in stats or webhooks', () => {
  const app = read('js/app.js');
  assert.match(app, /LOGO_STORE = 'bapm\.logo'/);
  for (const m of app.matchAll(/track(?:Result)?\(([^;]*)\);/g)) assert.doesNotMatch(m[1], /data:|toDataURL|load\(LOGO_STORE/);
  assert.match(app, /logo: Boolean\(images\.logo\)/);
  assert.doesNotMatch(read('js/webhook.js'), /logo/i);
});
