import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLayout, photoPlacement, dragOffset, hitTest, scaleToFit, fitText,
  normalizeModelId, geminiUrl, DEFAULT_MODEL, buildCaptionPrompt, buildGeminiRequest,
  parseCaptionResponse, describeApiError, CaptionError, SIZES, THEMES,
} from '../js/logic.js';

const within = (inner, outer) => inner.x >= outer.x && inner.y >= outer.y
  && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

test('side-by-side layout splits width and stays on the card', () => {
  const l = computeLayout({ width: 1080, height: 1080, arrangement: 'side', hasCredit: true });
  const card = { x: 0, y: 0, w: 1080, h: 1080 };
  assert.ok(within(l.before, card) && within(l.after, card));
  assert.equal(l.before.y, l.after.y);
  assert.equal(l.before.h, l.after.h);
  assert.ok(Math.abs(l.before.w - l.after.w) <= 1);
  assert.equal(l.after.x, l.before.x + l.before.w + l.gap);
  assert.equal(l.after.x + l.after.w, 1080 - l.pad);
  assert.ok(l.credit && l.credit.y === l.before.y + l.before.h);
  assert.equal(l.title, null);
});

test('stacked layout splits height; header pushes photos down', () => {
  for (const s of Object.values(SIZES)) {
    const plain = computeLayout({ width: s.width, height: s.height, arrangement: 'stack', hasCredit: false });
    const withText = computeLayout({ width: s.width, height: s.height, arrangement: 'stack', hasTitle: true, hasTagline: true, hasCredit: false });
    assert.equal(plain.before.x, plain.after.x);
    assert.equal(plain.after.y, plain.before.y + plain.before.h + plain.gap);
    assert.equal(plain.after.y + plain.after.h, s.height - plain.pad);
    assert.ok(withText.before.y > plain.before.y);
    assert.ok(withText.tagline.y >= withText.title.y + withText.title.h);
    assert.ok(withText.before.y >= withText.tagline.y + withText.tagline.h);
    assert.equal(plain.credit, null);
  }
});

test('fill covers the box at any offset', () => {
  const box = { x: 10, y: 20, w: 500, h: 900 };
  for (const offsetX of [-1, 0, 1]) {
    for (const offsetY of [-1, 0, 1]) {
      const p = photoPlacement(4000, 3000, box, { mode: 'fill', offsetX, offsetY });
      assert.ok(p.dx <= box.x + 1e-9 && p.dy <= box.y + 1e-9);
      assert.ok(p.dx + p.dw >= box.x + box.w - 1e-9);
      assert.ok(p.dy + p.dh >= box.y + box.h - 1e-9);
    }
  }
  const left = photoPlacement(4000, 3000, box, { mode: 'fill', offsetX: -1 });
  assert.equal(left.dx, box.x);
  const right = photoPlacement(4000, 3000, box, { mode: 'fill', offsetX: 1 });
  assert.ok(Math.abs(right.dx + right.dw - (box.x + box.w)) < 1e-9);
});

test('fit shows the whole photo inside the box, centered', () => {
  const box = { x: 0, y: 0, w: 500, h: 900 };
  const p = photoPlacement(4000, 3000, box, { mode: 'fit' });
  assert.equal(p.dw, 500);
  assert.equal(p.dh, 375);
  assert.equal(p.dx, 0);
  assert.equal(p.dy, (900 - 375) / 2);
});

test('zoom enlarges and is clamped', () => {
  const box = { x: 0, y: 0, w: 100, h: 100 };
  const z1 = photoPlacement(200, 200, box, { zoom: 1 });
  const z2 = photoPlacement(200, 200, box, { zoom: 2 });
  const zBig = photoPlacement(200, 200, box, { zoom: 99 });
  assert.equal(z2.dw, z1.dw * 2);
  assert.equal(zBig.dw, z1.dw * 5);
});

test('dragging right moves the image right and stays in range', () => {
  const box = { x: 0, y: 0, w: 100, h: 100 };
  const before = photoPlacement(300, 100, box, { offsetX: 0 });
  const o = dragOffset(0, 50, before.slackX);
  const after = photoPlacement(300, 100, box, { offsetX: o });
  assert.ok(Math.abs(after.dx - before.dx - 50) < 1e-9);
  assert.equal(dragOffset(0.9, -10000, before.slackX), 1);
  assert.equal(dragOffset(0.3, 25, 0), 0.3);
});

test('hitTest finds the right photo', () => {
  const l = computeLayout({ width: 1080, height: 1080, arrangement: 'side' });
  assert.equal(hitTest(l, l.before.x + 5, l.before.y + 5), 'before');
  assert.equal(hitTest(l, l.after.x + 5, l.after.y + 5), 'after');
  assert.equal(hitTest(l, 1, 1), null);
});

test('scaleToFit shrinks only', () => {
  assert.deepEqual(scaleToFit(4032, 3024, 1024), { width: 1024, height: 768 });
  assert.deepEqual(scaleToFit(3000, 6000, 1024), { width: 512, height: 1024 });
  assert.deepEqual(scaleToFit(800, 600, 1024), { width: 800, height: 600 });
});

test('fitText shrinks then cuts with an ellipsis', () => {
  const measure = (t, size) => t.length * size * 0.5;
  assert.deepEqual(fitText('Hello', 100, 40, 10, measure), { size: 40, text: 'Hello' });
  assert.equal(fitText('Hello there', 100, 40, 10, measure).size, 18);
  const cut = fitText('A very long business name indeed', 50, 20, 10, measure);
  assert.equal(cut.size, 10);
  assert.ok(cut.text.endsWith('…'));
  assert.ok(measure(cut.text, 10) <= 50);
});

test('model id is cleaned and URL built', () => {
  assert.equal(normalizeModelId(''), DEFAULT_MODEL);
  assert.equal(normalizeModelId('  models/gemini-x-1.5  '), 'gemini-x-1.5');
  assert.equal(normalizeModelId('bad/../id'), DEFAULT_MODEL);
  assert.equal(DEFAULT_MODEL, 'gemini-3.1-flash-lite');
  assert.equal(geminiUrl('gemini-3.1-flash-lite'),
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent');
});

test('prompt and request carry the options and both images', () => {
  const prompt = buildCaptionPrompt({ jobType: 'Pressure washing', town: 'Springfield', tone: 'upbeat' });
  assert.match(prompt, /Pressure washing/);
  assert.match(prompt, /Springfield/);
  assert.match(prompt, /BEFORE/);
  const noTown = buildCaptionPrompt({ jobType: 'Lawn care' });
  assert.match(noTown, /do not name a place/);
  const req = buildGeminiRequest(prompt, ['AAA', 'BBB']);
  const parts = req.contents[0].parts;
  assert.equal(parts.length, 3);
  assert.equal(parts[1].inlineData.mimeType, 'image/jpeg');
  assert.equal(parts[2].inlineData.data, 'BBB');
  assert.equal(req.generationConfig.responseMimeType, 'application/json');
  assert.deepEqual(req.generationConfig.responseSchema.required, ['google', 'facebook', 'instagram']);
  assert.ok(!JSON.stringify(req).includes('key'));
});

const ok = (obj) => ({ candidates: [{ content: { parts: [{ text: typeof obj === 'string' ? obj : JSON.stringify(obj) }] }, finishReason: 'STOP' }] });

test('parses a good response', () => {
  const caps = parseCaptionResponse(ok({ google: ' G ', facebook: 'F', instagram: 'I #clean' }));
  assert.deepEqual(caps, { google: 'G', facebook: 'F', instagram: 'I #clean' });
  const fenced = parseCaptionResponse(ok('```json\n{"google":"a","facebook":"b","instagram":"c"}\n```'));
  assert.equal(fenced.facebook, 'b');
});

test('bad or blocked responses give plain errors', () => {
  const code = (fn) => { try { fn(); } catch (e) { assert.ok(e instanceof CaptionError); return e.code; } return 'no error'; };
  assert.equal(code(() => parseCaptionResponse(null)), 'empty');
  assert.equal(code(() => parseCaptionResponse({ promptFeedback: { blockReason: 'SAFETY' } })), 'blocked');
  assert.equal(code(() => parseCaptionResponse({ candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] })), 'blocked');
  assert.equal(code(() => parseCaptionResponse({ candidates: [] })), 'empty');
  assert.equal(code(() => parseCaptionResponse(ok('not json'))), 'bad-json');
  assert.equal(code(() => parseCaptionResponse(ok({ google: 'x', facebook: '' }))), 'bad-json');
});

test('API errors are explained plainly', () => {
  assert.match(describeApiError(400, { error: { message: 'API key not valid. Please pass a valid API key.' } }), /key was not accepted/);
  assert.match(describeApiError(429, {}), /rate limit/);
  assert.match(describeApiError(403, {}), /not allowed/);
  assert.match(describeApiError(404, 'x'), /model was not found/);
  assert.match(describeApiError(503, null), /busy/);
});

test('every theme has the colors the renderer needs', () => {
  for (const t of Object.values(THEMES)) {
    for (const k of ['name', 'bg', 'text', 'muted', 'accent', 'labelText', 'empty']) assert.ok(t[k], k);
  }
});
