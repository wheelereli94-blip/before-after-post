import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  chooseShareMethod, chooseLinkShareMethod, shareCaption, looksLikeHeic, photoErrorMessage,
} from '../js/logic.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

test('share method picks the share sheet only when files can be shared', () => {
  assert.equal(chooseShareMethod({ canShareFiles: true }), 'files');
  assert.equal(chooseShareMethod({ canShareFiles: false }), 'download');
  assert.equal(chooseShareMethod(), 'download');
});

test('link share falls back from share sheet to copy to showing the link', () => {
  assert.equal(chooseLinkShareMethod({ canShare: true, canCopy: true }), 'share');
  assert.equal(chooseLinkShareMethod({ canShare: false, canCopy: true }), 'copy');
  assert.equal(chooseLinkShareMethod({}), 'show');
});

test('shareCaption picks Facebook, then Instagram, then Google', () => {
  assert.equal(shareCaption({ google: 'G', facebook: ' F ', instagram: 'I' }), 'F');
  assert.equal(shareCaption({ google: 'G', facebook: '', instagram: 'I' }), 'I');
  assert.equal(shareCaption({ google: 'G' }), 'G');
  assert.equal(shareCaption(null), '');
  assert.equal(shareCaption({}), '');
});

test('iPhone HEIC photos get a plain message', () => {
  assert.equal(looksLikeHeic({ type: 'image/heic', name: 'a' }), true);
  assert.equal(looksLikeHeic({ type: '', name: 'IMG_0001.HEIC' }), true);
  assert.equal(looksLikeHeic({ type: 'image/heif-sequence', name: 'x' }), true);
  assert.equal(looksLikeHeic({ type: 'image/jpeg', name: 'a.jpg' }), false);
  assert.equal(looksLikeHeic(null), false);
  assert.match(photoErrorMessage({ type: 'image/heic', name: 'a.heic' }), /JPG or a screenshot/);
  assert.match(photoErrorMessage({ type: 'image/png', name: 'a.png' }), /JPG or PNG/);
});

test('photo pickers accept any image (iPhone photos included)', () => {
  const html = read('index.html');
  const accepts = [...html.matchAll(/type="file"[^>]*accept="([^"]*)"[^>]*id="file-(?:before|after)"/g)].map((m) => m[1]);
  assert.equal(accepts.length, 2);
  for (const a of accepts) assert.equal(a, 'image/*');
  // The optional logo picker is separate and takes the formats a canvas can redraw everywhere.
  assert.match(html, /type="file" id="logo-file" accept="image\/png,image\/jpeg,image\/webp"/);
});

test('service worker precaches only relative paths that exist, and skips the AI API', () => {
  const sw = read('sw.js');
  const list = sw.match(/const SHELL = \[([\s\S]*?)\];/)[1];
  const paths = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(paths.length >= 8);
  for (const p of paths) {
    assert.ok(!p.startsWith('/') && !/^https?:/.test(p), `${p} must be relative`);
    if (p !== './') assert.ok(existsSync(join(root, p)), `${p} is missing`);
  }
  for (const f of ['index.html', 'styles.css', 'js/app.js', 'js/render.js', 'js/gemini.js', 'js/logic.js', 'js/history.js']) {
    assert.ok(paths.includes(f), `${f} should be precached`);
  }
  assert.match(sw, /generativelanguage\.googleapis\.com/);
  assert.match(sw, /const VERSION = 'bapm-v\d+'/);
});

test('app registers the service worker with a relative path', () => {
  const app = read('js/app.js');
  assert.match(app, /serviceWorker\.register\('\.\/sw\.js'/);
});

test('manifest is valid and its icons exist', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.start_url, './');
  assert.equal(m.scope, './');
  assert.equal(m.display, 'standalone');
  assert.ok(m.name && m.short_name && m.theme_color && m.background_color);
  const sizes = m.icons.map((i) => i.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
  for (const i of m.icons) assert.ok(existsSync(join(root, i.src)), `${i.src} is missing`);
});

test('page has link-preview tags and the BY5 footer link', () => {
  const html = read('index.html');
  for (const tag of ['og:title', 'og:description', 'og:type', 'og:image', 'og:url', 'twitter:card', 'twitter:image']) {
    assert.ok(html.includes(`"${tag}"`), `${tag} missing`);
  }
  assert.ok(existsSync(join(root, 'og-image.png')));
  assert.match(html, /<a href="https:\/\/by5\.app\/\?utm_source=before-after-post[^"]*" target="_blank" rel="noopener">Made with BY5<\/a>/);
  assert.ok(!html.includes('PLACEHOLDER'));
  assert.match(html, /rel="manifest" href="manifest\.webmanifest"/);
});
