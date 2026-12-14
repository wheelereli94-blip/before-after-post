// Wires the page together: inputs -> state -> canvas.
import {
  THEMES, DEFAULT_MODEL, normalizeModelId, dragOffset, photoPlacement, hitTest, scaleToFit,
  chooseShareMethod, chooseLinkShareMethod, shareCaption, photoErrorMessage,
  SIZES, cleanSizeKey, isSafeLogoDataUrl, cleanLogoPosition, cleanLogoSize,
} from './logic.js';
import { drawCard, layoutFor, imageToJpegBase64, canvasThumb, shrinkLogo } from './render.js';
import { applyBy5Cta } from './cta.js';
import { writeCaptions } from './gemini.js';
import { reportMailto } from './report-link.js';
import { by5SignupLink } from './by5-link.js';
import {
  HISTORY_STORE, parseHistory, upsertEntry, removeEntry, fitToBudget, newEntryId, describeWhen, hasCaptions,
} from './history.js';
import { CONFIG } from './config.js';
import { track, trackResult, trackShare } from './track.js';
import { errorCategory } from './errors.js';
import { referralUrl } from './referral.js';
import { setupEmbed, postEmbedResult } from './embed.js';
import { keyOrFreeTries } from './freetries.js';
import { setupExtras, sendToWebhook, trackKeySaved } from './extras.js';

const KEY_STORE = 'bapm.apiKey';
const MODEL_STORE = 'bapm.model';
const PREFS_STORE = 'bapm.prefs';
const BY5_HIDDEN_STORE = 'bapm.by5Hidden';
const LOGO_STORE = 'bapm.logo';

const $ = (id) => document.getElementById(id);
const canvas = $('card');

const newPhoto = () => ({ mode: 'fill', zoom: 1, offsetX: 0, offsetY: 0 });

const state = {
  arrangement: 'side',
  size: 'square',
  theme: 'clean',
  businessName: '',
  tagline: '',
  showLabels: true,
  beforeLabel: 'BEFORE',
  afterLabel: 'AFTER',
  showCredit: true,
  logoPosition: 'top-right',
  logoSize: 'medium',
  photos: { before: newPhoto(), after: newPhoto() },
};
const images = { before: null, after: null, logo: null };
const objectUrls = { before: null, after: null };
let activePhoto = 'before';

// ---------- storage (wrapped: private mode can throw) ----------
function store(key, value) {
  try {
    if (value === null || value === '') localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* ignore */ }
}
function load(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

const PREF_FIELDS = ['arrangement', 'size', 'theme', 'businessName', 'tagline', 'showLabels', 'beforeLabel', 'afterLabel', 'showCredit', 'logoPosition', 'logoSize'];
function savePrefs() {
  const prefs = {};
  for (const k of PREF_FIELDS) prefs[k] = state[k];
  store(PREFS_STORE, JSON.stringify(prefs));
}
function loadPrefs() {
  try {
    const prefs = JSON.parse(load(PREFS_STORE) || '{}');
    for (const k of PREF_FIELDS) if (k in prefs && typeof prefs[k] === typeof state[k]) state[k] = prefs[k];
  } catch { /* ignore */ }
}

// ---------- drawing ----------
let frame = 0;
function render() {
  invalidateShareBlob();
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    drawCard(canvas, state, images);
    const parts = [];
    parts.push(images.before ? 'before photo added' : 'no before photo yet');
    parts.push(images.after ? 'after photo added' : 'no after photo yet');
    canvas.setAttribute('aria-label', `Preview of your before and after card: ${parts.join(', ')}.`);
  });
}

function changed() {
  savePrefs();
  render();
}

// ---------- photos ----------
function loadFile(which, file) {
  if (!file) return;
  if (!file.type.startsWith('image/') && file.type !== '') {
    setStatus('photo-status', 'That file is not a picture. Please pick a photo.', true);
    return;
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    if (objectUrls[which]) URL.revokeObjectURL(objectUrls[which]);
    objectUrls[which] = url;
    images[which] = img;
    state.photos[which] = { ...newPhoto(), mode: state.photos[which].mode };
    syncPhotoControls(which);
    activePhoto = which;
    currentEntryId = null; // new photo, new post in the recent posts list
    setStatus('photo-status', '');
    setStatus('save-status', '');
    render();
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    const msg = photoErrorMessage(file);
    setStatus('photo-status', msg, true);
    setStatus('save-status', msg, true);
  };
  img.src = url;
}

function syncPhotoControls(which) {
  const p = state.photos[which];
  $(`zoom-${which}`).value = String(p.zoom);
  for (const r of document.querySelectorAll(`input[name="mode-${which}"]`)) r.checked = r.value === p.mode;
}

for (const which of ['before', 'after']) {
  $(`file-${which}`).addEventListener('change', (e) => {
    loadFile(which, e.target.files && e.target.files[0]);
    e.target.value = '';
  });
  $(`zoom-${which}`).addEventListener('input', (e) => {
    state.photos[which].zoom = Number(e.target.value);
    activePhoto = which;
    render();
  });
  for (const r of document.querySelectorAll(`input[name="mode-${which}"]`)) {
    r.addEventListener('change', () => {
      if (!r.checked) return;
      state.photos[which].mode = r.value;
      state.photos[which].offsetX = 0;
      state.photos[which].offsetY = 0;
      activePhoto = which;
      render();
    });
  }
}

document.addEventListener('click', (e) => {
  const reset = e.target.closest('[data-reset]');
  if (reset) {
    const which = reset.dataset.reset;
    state.photos[which] = { ...newPhoto(), mode: state.photos[which].mode };
    syncPhotoControls(which);
    render();
  }
});

$('swap').addEventListener('click', () => {
  [images.before, images.after] = [images.after, images.before];
  [objectUrls.before, objectUrls.after] = [objectUrls.after, objectUrls.before];
  [state.photos.before, state.photos.after] = [state.photos.after, state.photos.before];
  syncPhotoControls('before');
  syncPhotoControls('after');
  render();
});

// Drop a file straight onto a photo card or the preview
for (const el of document.querySelectorAll('.photo-card')) {
  el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drop'); });
  el.addEventListener('dragleave', () => el.classList.remove('drop'));
  el.addEventListener('drop', (e) => {
    e.preventDefault();
    el.classList.remove('drop');
    loadFile(el.dataset.photo, e.dataTransfer.files && e.dataTransfer.files[0]);
  });
}

// ---------- drag to position ----------
function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) * canvas.width) / rect.width,
    y: ((e.clientY - rect.top) * canvas.height) / rect.height,
  };
}

function nudge(which, dxPx, dyPx) {
  const img = images[which];
  if (!img) return;
  const box = layoutFor(state)[which];
  const photo = state.photos[which];
  const p = photoPlacement(img.naturalWidth, img.naturalHeight, box, photo);
  photo.offsetX = dragOffset(photo.offsetX, dxPx, p.slackX);
  photo.offsetY = dragOffset(photo.offsetY, dyPx, p.slackY);
  render();
}

let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  const pt = canvasPoint(e);
  const which = hitTest(layoutFor(state), pt.x, pt.y);
  if (!which) return;
  activePhoto = which;
  if (!images[which]) {
    $(`file-${which}`).click();
    return;
  }
  drag = { which, x: pt.x, y: pt.y, id: e.pointerId };
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add('dragging');
  e.preventDefault();
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const pt = canvasPoint(e);
  nudge(drag.which, pt.x - drag.x, pt.y - drag.y);
  drag.x = pt.x;
  drag.y = pt.y;
});
function endDrag() {
  drag = null;
  canvas.classList.remove('dragging');
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

canvas.addEventListener('keydown', (e) => {
  const step = e.shiftKey ? 60 : 15;
  const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  if (e.key === 'Tab') return;
  if (e.key === 'b' || e.key === 'a') { activePhoto = e.key === 'b' ? 'before' : 'after'; return; }
  const m = moves[e.key];
  if (!m) return;
  e.preventDefault();
  // Arrows move the photo the same way dragging does.
  nudge(activePhoto, m[0], m[1]);
});

// ---------- layout / text / look ----------
function bindRadio(name, key) {
  for (const r of document.querySelectorAll(`input[name="${name}"]`)) {
    r.checked = r.value === state[key];
    r.addEventListener('change', () => { if (r.checked) { state[key] = r.value; changed(); } });
  }
}
function bindText(id, key) {
  const el = $(id);
  el.value = state[key];
  el.addEventListener('input', () => { state[key] = el.value; changed(); });
}
function bindCheck(id, key) {
  const el = $(id);
  el.checked = state[key];
  el.addEventListener('change', () => { state[key] = el.checked; changed(); });
}

function buildThemePicker() {
  const wrap = $('themes');
  for (const [id, t] of Object.entries(THEMES)) {
    const label = document.createElement('label');
    label.className = 'theme';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'theme';
    input.value = id;
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = `linear-gradient(135deg, ${t.bg} 0 50%, ${t.accent} 50% 100%)`;
    swatch.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.textContent = t.name;
    label.append(input, swatch, name);
    wrap.append(label);
  }
}

// ---------- logo ----------
function useLogo(dataUrl) {
  if (!isSafeLogoDataUrl(dataUrl)) { images.logo = null; $('logo-controls').hidden = true; render(); return; }
  const img = new Image();
  img.onload = () => { images.logo = img; $('logo-controls').hidden = false; render(); };
  img.onerror = () => { images.logo = null; $('logo-controls').hidden = true; render(); };
  img.src = dataUrl;
}

$('logo-file').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    const data = shrinkLogo(img, scaleToFit);
    if (!data) { setStatus('logo-status', 'That logo is too detailed to save. Try a simpler PNG or JPG.', true); return; }
    store(LOGO_STORE, data);
    useLogo(data);
    setStatus('logo-status', load(LOGO_STORE) ? 'Logo added. It will be on every picture until you remove it.' : 'Logo added for now, but this browser would not save it for next time.');
    track('feature_used', { feature: 'logo_added' });
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    setStatus('logo-status', 'Could not open that picture. Please use a PNG, JPG or WebP.', true);
  };
  img.src = url;
});

$('logo-remove').addEventListener('click', () => {
  store(LOGO_STORE, null);
  useLogo('');
  setStatus('logo-status', 'Logo removed.');
  track('feature_used', { feature: 'logo_removed' });
});

// ---------- download / share ----------
function setStatus(id, text, isError = false) {
  const el = $(id);
  el.textContent = text;
  el.classList.toggle('error', isError);
}

function fileName() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `before-after-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.png`;
}

function cardBlob() {
  drawCard(canvas, state, images);
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('no blob'))), 'image/png');
  });
}

function needPhotos() {
  if (images.before && images.after) return false;
  setStatus('save-status', 'Add both a before and an after photo first.', true);
  return true;
}

function downloadBlob(blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName();
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Stats get only the layout and size; the visitor's own webhook (if set) gets a note with the
// look and job type; the embed parent gets layout and size. Never the photos or the picture.
function pictureMade(how) {
  const look = { layout: state.arrangement, size: state.size, theme: state.theme };
  trackResult({ kind: 'picture', layout: look.layout, size: look.size, logo: Boolean(images.logo) });
  trackShare(how, { what: 'picture' });
  const jobType = $('job-type').value === 'other' ? $('job-other').value : $('job-type').value;
  sendToWebhook({ type: 'picture', action: how, ...look, job_type: jobType });
  postEmbedResult({ kind: 'picture', layout: look.layout, size: look.size });
}

$('download').addEventListener('click', async () => {
  if (needPhotos()) return;
  try {
    const blob = await cardBlob();
    downloadBlob(blob);
    recordHistory();
    showBy5Cta();
    pictureMade('downloaded');
    setStatus('save-status', 'Saved. Check your downloads.');
  } catch {
    setStatus('save-status', 'Could not make the picture. Please try again.', true);
  }
});

function canShareFiles() {
  try {
    const probe = new File([new Blob(['x'], { type: 'image/png' })], 'probe.png', { type: 'image/png' });
    return Boolean(navigator.canShare && navigator.share && navigator.canShare({ files: [probe] }));
  } catch {
    return false;
  }
}

// The picture is made ahead of time, when the card stops changing, so the Share tap can open the
// share sheet straight away. iPhone Safari refuses to share if the tap waited on slow work first.
let readyBlob = null;
let blobVersion = 0;
let blobTimer = 0;
function invalidateShareBlob() {
  blobVersion += 1;
  readyBlob = null;
  clearTimeout(blobTimer);
  if (shareMethod !== 'files' || !images.before || !images.after) return;
  const v = blobVersion;
  blobTimer = setTimeout(() => {
    drawCard(canvas, state, images);
    canvas.toBlob((b) => { if (b && v === blobVersion) readyBlob = b; }, 'image/png');
  }, 400);
}

function currentCaptions() {
  if ($('caption-results').hidden) return {};
  return { google: $('cap-google').value, facebook: $('cap-facebook').value, instagram: $('cap-instagram').value };
}

function copyCaptionQuietly(caption) {
  if (!caption) return Promise.resolve(false);
  try {
    return navigator.clipboard.writeText(caption).then(() => true, () => false);
  } catch {
    return Promise.resolve(false);
  }
}

async function saveAndCopy(blobPromise, caption, lead = 'Picture saved.') {
  try {
    const blob = await blobPromise;
    downloadBlob(blob);
    recordHistory();
    showBy5Cta();
    pictureMade('downloaded');
    const copied = caption ? await copyText(caption) : false;
    setStatus('save-status', copied ? `${lead} Caption copied too, paste it into your post.` : `${lead} Check your downloads.`);
  } catch {
    setStatus('save-status', 'Could not make the picture. Please try again.', true);
  }
}

// Must be called straight from the tap (no waiting first) for the share sheet to open on iPhone.
function shareFiles(blob, caption) {
  const file = new File([blob], fileName(), { type: 'image/png' });
  const data = { files: [file] };
  if (!navigator.canShare(data)) {
    saveAndCopy(Promise.resolve(blob), caption, 'Sharing is not available here, so the picture was saved.');
    return;
  }
  // Copy first: most apps drop text that comes with a picture, so the caption goes to the clipboard.
  const copied = copyCaptionQuietly(caption);
  navigator.share(data).then(async () => {
    recordHistory();
    showBy5Cta();
    pictureMade('shared');
    setStatus('save-status', (await copied) ? 'Shared. Your caption is copied, paste it into the post.' : 'Shared.');
  }).catch((err) => {
    if (err && err.name === 'AbortError') return;
    saveAndCopy(Promise.resolve(blob), caption, 'Sharing was blocked, so the picture was saved instead.');
  });
}

const shareMethod = chooseShareMethod({ canShareFiles: canShareFiles() });
if (shareMethod === 'download') {
  $('share').textContent = 'Save picture + copy caption';
}
$('share').hidden = false;
$('share').addEventListener('click', () => {
  if (needPhotos()) return;
  const caption = shareCaption(currentCaptions());
  if (shareMethod === 'files') {
    if (readyBlob) {
      shareFiles(readyBlob, caption);
      return;
    }
    // Picture not ready yet (the card just changed). Make it now; if the phone then refuses
    // to share after the wait, shareFiles falls back to saving the picture.
    setStatus('save-status', 'Getting your picture ready…');
    cardBlob().then((b) => { setStatus('save-status', ''); shareFiles(b, caption); })
      .catch(() => setStatus('save-status', 'Could not make the picture. Please try again.', true));
    return;
  }
  saveAndCopy(cardBlob(), caption);
});

// ---------- BY5 note after a picture or captions are made (can be hidden for good) ----------
$('by5-cta-link').href = by5SignupLink('before-after-post', 'result');
function showBy5Cta() {
  if (load(BY5_HIDDEN_STORE) !== '1') $('by5-cta').hidden = false;
}
$('by5-cta-close').addEventListener('click', () => {
  store(BY5_HIDDEN_STORE, '1');
  $('by5-cta').hidden = true;
});

// ---------- tell a friend (shares the app link) ----------
const appUrl = referralUrl(CONFIG.url, CONFIG.app);
$('tell-friend').addEventListener('click', async () => {
  const method = chooseLinkShareMethod({ canShare: Boolean(navigator.share), canCopy: Boolean(navigator.clipboard) });
  if (method === 'share') {
    try {
      await navigator.share({ title: document.title, text: 'Free tool that turns before and after job photos into a post:', url: appUrl });
      trackShare('shared', { what: 'app_link' });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  const ok = method !== 'show' && await copyText(appUrl);
  if (ok) trackShare('copied', { what: 'app_link' });
  setStatus('friend-status', ok ? 'Link copied. Paste it to a friend.' : `Send this link: ${appUrl}`);
});

// ---------- recent posts (on this device only) ----------
let currentEntryId = null;
let recentPosts = parseHistory(load(HISTORY_STORE));

function saveHistory(list) {
  let out = fitToBudget(list);
  for (;;) {
    try {
      if (out.length) localStorage.setItem(HISTORY_STORE, JSON.stringify(out));
      else localStorage.removeItem(HISTORY_STORE);
      break;
    } catch {
      if (!out.length) break;
      out = out.slice(0, -1); // storage full: drop the oldest and try again
    }
  }
  recentPosts = out;
  renderHistory();
}

function recordHistory() {
  if (!images.before || !images.after) return;
  if (!currentEntryId) currentEntryId = newEntryId();
  let thumb = '';
  try {
    drawCard(canvas, state, images);
    thumb = canvasThumb(canvas, 360, scaleToFit);
  } catch { thumb = ''; }
  const jobType = $('job-type').value === 'other' ? $('job-other').value : $('job-type').value;
  saveHistory(upsertEntry(recentPosts, {
    id: currentEntryId,
    createdAt: Date.now(),
    thumb,
    businessName: state.businessName,
    tagline: state.tagline,
    jobType,
    town: $('town').value,
    captions: currentCaptions(),
    look: { size: state.size, arrangement: state.arrangement, theme: state.theme },
  }));
}

function renderHistory() {
  const list = $('history-list');
  list.replaceChildren();
  $('history-panel').hidden = recentPosts.length === 0;
  for (const e of recentPosts) {
    const li = document.createElement('li');
    li.className = 'history-item';
    if (e.thumb) {
      const img = document.createElement('img');
      img.src = e.thumb;
      img.alt = 'Small preview of this post';
      img.loading = 'lazy';
      li.append(img);
    }
    const meta = document.createElement('div');
    meta.className = 'history-meta';
    const when = document.createElement('strong');
    when.textContent = describeWhen(e.createdAt);
    const what = document.createElement('span');
    what.className = 'muted small';
    what.textContent = [e.jobType, e.businessName, hasCaptions(e) ? 'captions saved' : ''].filter(Boolean).join(', ');
    const row = document.createElement('div');
    row.className = 'actions';
    const use = document.createElement('button');
    use.type = 'button';
    use.className = 'secondary';
    use.dataset.historyUse = e.id;
    use.textContent = 'Use these words again';
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'link-button';
    del.dataset.historyRemove = e.id;
    del.textContent = 'Remove';
    row.append(use, del);
    meta.append(when, what, row);
    li.append(meta);
    list.append(li);
  }
}

function setSelect(id, value) {
  const el = $(id);
  if ([...el.options].some((o) => o.value === value)) { el.value = value; return true; }
  return false;
}

function useEntry(e) {
  state.businessName = e.businessName;
  state.tagline = e.tagline;
  if (e.look.size) state.size = e.look.size;
  if (e.look.arrangement) state.arrangement = e.look.arrangement;
  if (e.look.theme && THEMES[e.look.theme]) state.theme = e.look.theme;
  $('business-name').value = state.businessName;
  $('tagline').value = state.tagline;
  for (const [name, key] of [['arrangement', 'arrangement'], ['size', 'size'], ['theme', 'theme']]) {
    for (const r of document.querySelectorAll(`input[name="${name}"]`)) r.checked = r.value === state[key];
  }
  if (e.jobType) {
    if (!setSelect('job-type', e.jobType)) { $('job-type').value = 'other'; $('job-other').value = e.jobType; }
    $('job-other-wrap').hidden = $('job-type').value !== 'other';
  }
  $('town').value = e.town;
  if (hasCaptions(e)) {
    $('cap-google').value = e.captions.google;
    $('cap-facebook').value = e.captions.facebook;
    $('cap-instagram').value = e.captions.instagram;
    $('caption-results').hidden = false;
  }
  changed();
  setStatus('history-status', hasCaptions(e)
    ? 'Words, colors and captions are back. Add new photos to make a fresh post.'
    : 'Words and colors are back. Add new photos to make a fresh post.');
}

document.addEventListener('click', (e) => {
  const use = e.target.closest('[data-history-use]');
  if (use) {
    const entry = recentPosts.find((x) => x.id === use.dataset.historyUse);
    if (entry) useEntry(entry);
    return;
  }
  const del = e.target.closest('[data-history-remove]');
  if (del) {
    saveHistory(removeEntry(recentPosts, del.dataset.historyRemove));
    setStatus('history-status', 'Removed.');
  }
});

$('history-clear').addEventListener('click', () => {
  if (!confirm('Remove all recent posts from this device?')) return;
  saveHistory([]);
  currentEntryId = null;
});

// ---------- captions ----------
$('job-type').addEventListener('change', () => {
  $('job-other-wrap').hidden = $('job-type').value !== 'other';
});

function loadSettings() {
  $('api-key').value = load(KEY_STORE) || '';
  $('model').value = load(MODEL_STORE) || DEFAULT_MODEL;
}

$('save-settings').addEventListener('click', () => {
  const key = $('api-key').value.trim();
  const model = normalizeModelId($('model').value);
  $('model').value = model;
  store(KEY_STORE, key);
  store(MODEL_STORE, model === DEFAULT_MODEL ? null : model);
  setStatus('settings-status', key ? 'Saved in this browser.' : 'Saved. No key yet.');
  if (key) trackKeySaved();
});

$('forget-key').addEventListener('click', () => {
  store(KEY_STORE, null);
  $('api-key').value = '';
  setStatus('settings-status', 'Your key was removed from this browser.');
});

let captionJob = null;
$('write-captions').addEventListener('click', async () => {
  if (!images.before || !images.after) {
    setStatus('caption-status', 'Add both photos first.', true);
    return;
  }
  const apiKey = keyOrFreeTries(load(KEY_STORE) || $('api-key').value);
  if (!apiKey) {
    $('settings').open = true;
    setStatus('caption-status', 'Add your free Google AI key in Settings, then press Save.', true);
    $('api-key').focus();
    return;
  }
  const jobType = $('job-type').value === 'other' ? $('job-other').value : $('job-type').value;
  const btn = $('write-captions');
  if (captionJob) captionJob.abort();
  captionJob = new AbortController();
  btn.disabled = true;
  setStatus('caption-status', 'Writing captions…');
  try {
    const imagesBase64 = [
      imageToJpegBase64(images.before, 1024, scaleToFit),
      imageToJpegBase64(images.after, 1024, scaleToFit),
    ];
    const caps = await writeCaptions({
      apiKey,
      model: load(MODEL_STORE) || $('model').value || DEFAULT_MODEL,
      imagesBase64,
      options: { jobType, town: $('town').value, tone: $('tone').value, businessName: state.businessName },
      signal: captionJob.signal,
    });
    $('cap-google').value = caps.google;
    $('cap-facebook').value = caps.facebook;
    $('cap-instagram').value = caps.instagram;
    $('caption-results').hidden = false;
    setStatus('caption-status', 'Done. Edit them if you like, then copy.');
    recordHistory();
    showBy5Cta();
    trackResult({ kind: 'captions', tone: $('tone').value });
    sendToWebhook({ type: 'captions', job_type: jobType, tone: $('tone').value, captions: caps });
    postEmbedResult({ kind: 'captions', count: 3 });
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    track('result_failed', { kind: 'captions', error: errorCategory(err) });
    setStatus('caption-status', (err && err.message) || 'Something went wrong. Please try again.', true);
  } finally {
    btn.disabled = false;
  }
});

// Play AI content policy: "Report this result" opens an email draft with the captions shown
// (capped, editable before sending). Built on tap so it matches any edits. No photos or key.
$('report-captions').addEventListener('click', (e) => {
  const caps = currentCaptions();
  const text = [caps.google, caps.facebook, caps.instagram].filter(Boolean).join('\n\n');
  e.currentTarget.href = reportMailto('Before & After Post Maker', text);
});

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-copy]');
  if (!btn) return;
  const ok = await copyText($(btn.dataset.copy).value);
  if (ok) trackShare('copied', { what: 'caption' });
  const old = btn.textContent;
  btn.textContent = ok ? 'Copied' : 'Copy failed';
  setTimeout(() => { btn.textContent = old; }, 1500);
});

// ---------- start ----------
loadPrefs();
state.size = cleanSizeKey(state.size);
state.logoPosition = cleanLogoPosition(state.logoPosition);
state.logoSize = cleanLogoSize(state.logoSize);
state.arrangement = ['side', 'stack'].includes(state.arrangement) ? state.arrangement : 'side';
if (!THEMES[state.theme]) state.theme = 'clean';
buildThemePicker();
bindRadio('arrangement', 'arrangement');
bindRadio('size', 'size');
bindRadio('logo-position', 'logoPosition');
bindRadio('logo-size', 'logoSize');
for (const r of document.querySelectorAll('input[name="size"]')) {
  r.addEventListener('change', () => { if (r.checked && SIZES[r.value]) track('feature_used', { feature: `size_${r.value}` }); });
}
useLogo(load(LOGO_STORE));
applyBy5Cta($('by5-cta-text'), CONFIG);
bindRadio('theme', 'theme');
bindText('business-name', 'businessName');
bindText('tagline', 'tagline');
bindText('before-label', 'beforeLabel');
bindText('after-label', 'afterLabel');
bindCheck('show-labels', 'showLabels');
bindCheck('show-credit', 'showCredit');
loadSettings();
renderHistory();
render();
setupExtras({
  hasKey: () => Boolean((load(KEY_STORE) || '').trim()),
  openSettings: () => { $('settings').open = true; $('api-key').focus(); },
  saveKey: (key) => { $('api-key').value = key; $('save-settings').click(); },
});
setupEmbed({ app: CONFIG.app, onLoaded: () => track('embed_loaded') });

// Offline support and "Add to Home Screen". The app works the same without it.
if ('serviceWorker' in navigator && window.isSecureContext) {
  const registerWorker = () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => { /* fine: works online only */ });
  };
  if (document.readyState === 'complete') registerWorker();
  else window.addEventListener('load', registerWorker, { once: true });
}
