// Pure logic: no DOM, no network. Safe to import from Node for tests.

export const DEFAULT_MODEL = 'gemini-3.1-flash-lite';

export const SIZES = {
  wide: { width: 1600, height: 1000, name: 'Wide (1600×1000)' },
  square: { width: 1080, height: 1080, name: 'Square (1080×1080)' },
  portrait: { width: 1080, height: 1350, name: 'Portrait (1080×1350)' },
};

export const ARRANGEMENTS = ['side', 'stack'];

export const THEMES = {
  clean: { name: 'Clean', bg: '#ffffff', text: '#111827', muted: '#6b7280', accent: '#2563eb', labelText: '#ffffff', empty: '#f3f4f6' },
  midnight: { name: 'Midnight', bg: '#0f172a', text: '#f8fafc', muted: '#94a3b8', accent: '#f59e0b', labelText: '#111827', empty: '#1e293b' },
  fresh: { name: 'Fresh', bg: '#ecfdf5', text: '#064e3b', muted: '#047857', accent: '#059669', labelText: '#ffffff', empty: '#d1fae5' },
  bold: { name: 'Bold', bg: '#111111', text: '#ffffff', muted: '#a3a3a3', accent: '#facc15', labelText: '#111111', empty: '#262626' },
  warm: { name: 'Warm', bg: '#fdf6ec', text: '#3b2414', muted: '#8a6a52', accent: '#c2410c', labelText: '#ffffff', empty: '#f3e5d0' },
};

export const PLATFORMS = ['google', 'facebook', 'instagram'];

export function clamp(value, min, max) {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Work out where everything goes on the card.
 * All numbers are whole canvas pixels.
 */
export function computeLayout({ width, height, arrangement = 'side', hasTitle = false, hasTagline = false, hasCredit = true }) {
  const unit = Math.min(width, height);
  const pad = Math.round(unit * 0.04);
  const gap = Math.round(unit * 0.02);

  const titleH = hasTitle ? Math.round(unit * 0.075) : 0;
  const taglineH = hasTagline ? Math.round(unit * 0.045) : 0;
  const headerInner = titleH + taglineH;
  const headerH = headerInner > 0 ? headerInner + gap : 0;

  const contentW = width - pad * 2;
  const title = hasTitle ? { x: pad, y: pad, w: contentW, h: titleH } : null;
  const tagline = hasTagline ? { x: pad, y: pad + titleH, w: contentW, h: taglineH } : null;

  const creditH = hasCredit ? Math.round(unit * 0.06) : 0;
  const photosTop = pad + headerH;
  const photosBottom = hasCredit ? height - creditH : height - pad;
  const areaH = photosBottom - photosTop;

  let before;
  let after;
  if (arrangement === 'stack') {
    const h1 = Math.floor((areaH - gap) / 2);
    const h2 = areaH - gap - h1;
    before = { x: pad, y: photosTop, w: contentW, h: h1 };
    after = { x: pad, y: photosTop + h1 + gap, w: contentW, h: h2 };
  } else {
    const w1 = Math.floor((contentW - gap) / 2);
    const w2 = contentW - gap - w1;
    before = { x: pad, y: photosTop, w: w1, h: areaH };
    after = { x: pad + w1 + gap, y: photosTop, w: w2, h: areaH };
  }

  const credit = hasCredit ? { x: pad, y: photosBottom, w: contentW, h: creditH } : null;

  return { width, height, unit, pad, gap, title, tagline, before, after, credit };
}

/**
 * Where to draw an image inside a box.
 * mode "fill" covers the box (cropping), "fit" shows the whole photo.
 * zoom >= 1 enlarges. offsetX/offsetY run from -1 (show left/top edge) to 1 (right/bottom edge).
 * The caller clips drawing to the box.
 */
export function photoPlacement(imgW, imgH, box, { mode = 'fill', zoom = 1, offsetX = 0, offsetY = 0 } = {}) {
  const base = mode === 'fit'
    ? Math.min(box.w / imgW, box.h / imgH)
    : Math.max(box.w / imgW, box.h / imgH);
  const scale = base * clamp(zoom, 1, 5);
  const dw = imgW * scale;
  const dh = imgH * scale;
  const slackX = dw - box.w;
  const slackY = dh - box.h;
  const ox = clamp(offsetX, -1, 1);
  const oy = clamp(offsetY, -1, 1);
  const dx = box.x - (slackX * (1 + ox)) / 2;
  const dy = box.y - (slackY * (1 + oy)) / 2;
  return { dx, dy, dw, dh, slackX, slackY };
}

/** New offset after dragging the photo by dragPx canvas pixels along one axis. */
export function dragOffset(offset, dragPx, slack) {
  if (Math.abs(slack) < 1) return clamp(offset, -1, 1);
  return clamp(offset - (2 * dragPx) / slack, -1, 1);
}

/** Which photo box (if any) is under a canvas point. */
export function hitTest(layout, x, y) {
  for (const key of ['before', 'after']) {
    const b = layout[key];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return key;
  }
  return null;
}

/** Shrink (never enlarge) so the longest side is at most max. */
export function scaleToFit(w, h, max) {
  const longest = Math.max(w, h);
  if (longest <= max) return { width: Math.round(w), height: Math.round(h) };
  const s = max / longest;
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

/**
 * Largest font size (from start down to min) at which text fits maxWidth.
 * measure(text, size) returns the drawn width. If even min is too wide, the text is cut with "…".
 */
export function fitText(text, maxWidth, startSize, minSize, measure) {
  for (let size = Math.floor(startSize); size >= minSize; size -= 1) {
    if (measure(text, size) <= maxWidth) return { size, text };
  }
  let cut = text;
  while (cut.length > 0 && measure(cut + '…', minSize) > maxWidth) cut = cut.slice(0, -1);
  return { size: minSize, text: cut.length ? cut.trimEnd() + '…' : '' };
}

/** Clean up a model id typed by the user. Falls back to the default when empty or odd. */
export function normalizeModelId(input) {
  const id = String(input || '').trim().replace(/^models\//, '');
  if (!id || !/^[A-Za-z0-9._-]+$/.test(id)) return DEFAULT_MODEL;
  return id;
}

export function geminiUrl(model) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(normalizeModelId(model))}:generateContent`;
}

export const CAPTION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    google: { type: 'STRING', description: 'Google Business Profile post. No hashtags.' },
    facebook: { type: 'STRING', description: 'Facebook post.' },
    instagram: { type: 'STRING', description: 'Instagram caption ending with a few hashtags.' },
  },
  required: ['google', 'facebook', 'instagram'],
  propertyOrdering: ['google', 'facebook', 'instagram'],
};

const TONES = {
  friendly: 'warm and friendly, like a local small business owner',
  professional: 'professional and confident, not stiff',
  upbeat: 'upbeat and excited, with one or two emojis at most',
  simple: 'short, plain and to the point',
};

export function buildCaptionPrompt({ jobType = '', town = '', tone = 'friendly', businessName = '' } = {}) {
  const clean = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
  const job = clean(jobType, 60) || 'service job';
  const place = clean(town, 60);
  const biz = clean(businessName, 80);
  const toneText = TONES[tone] || TONES.friendly;
  const lines = [
    'You write social media captions for a local service business.',
    'The first photo is BEFORE the job. The second photo is AFTER the job.',
    `Type of job: ${job}.`,
    place ? `Town or area: ${place}.` : 'No town given; do not name a place.',
    biz ? `Business name: ${biz}.` : 'No business name given; do not make one up.',
    `Tone: ${toneText}.`,
    'Describe only what you can actually see changed between the photos.',
    'Do not invent prices, discounts, guarantees, phone numbers, websites, customer names or reviews.',
    'Write three captions:',
    '- google: for a Google Business Profile update. 2 to 3 sentences, under 600 characters, no hashtags, end with a simple call to action like asking for a quote.',
    '- facebook: 2 to 4 short sentences, conversational, end with a call to action.',
    '- instagram: 1 to 3 short sentences, then a new line with 5 to 8 relevant hashtags' + (place ? ' (one may be the town)' : '') + '.',
    'Return only JSON matching the schema.',
  ];
  return lines.join('\n');
}

export function buildGeminiRequest(prompt, imagesBase64) {
  const parts = [{ text: prompt }];
  for (const data of imagesBase64) parts.push({ inlineData: { mimeType: 'image/jpeg', data } });
  return {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: CAPTION_SCHEMA,
      temperature: 0.8,
    },
  };
}

export class CaptionError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CaptionError';
    this.code = code;
  }
}

function stripFences(text) {
  const t = String(text).trim();
  const m = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1] : t;
}

/** Turn a generateContent response body into { google, facebook, instagram }. */
export function parseCaptionResponse(data) {
  if (!data || typeof data !== 'object') throw new CaptionError('empty', 'Google sent back an empty answer. Please try again.');
  if (data.promptFeedback && data.promptFeedback.blockReason) {
    throw new CaptionError('blocked', 'Google blocked this request. Try different photos.');
  }
  const cand = Array.isArray(data.candidates) ? data.candidates[0] : null;
  if (!cand) throw new CaptionError('empty', 'Google sent back no captions. Please try again.');
  const parts = (cand.content && Array.isArray(cand.content.parts)) ? cand.content.parts : [];
  const text = parts.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('');
  if (!text.trim()) {
    if (['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'IMAGE_SAFETY', 'RECITATION'].includes(cand.finishReason)) {
      throw new CaptionError('blocked', 'Google blocked the captions for these photos. Try different photos.');
    }
    throw new CaptionError('empty', 'Google sent back no captions. Please try again.');
  }
  let obj;
  try {
    obj = JSON.parse(stripFences(text));
  } catch {
    throw new CaptionError('bad-json', 'The captions came back in a strange format. Please try again.');
  }
  const out = {};
  for (const key of PLATFORMS) {
    const v = obj && typeof obj[key] === 'string' ? obj[key].trim() : '';
    if (!v) throw new CaptionError('bad-json', 'Some captions were missing. Please try again.');
    out[key] = v;
  }
  return out;
}

/** Plain-language message for a failed HTTP call. body may be parsed JSON or text. */
export function describeApiError(status, body) {
  const msg = (body && typeof body === 'object' && body.error && body.error.message) ? String(body.error.message) : String(body || '');
  const reason = (body && typeof body === 'object' && body.error && Array.isArray(body.error.details))
    ? body.error.details.map((d) => d && d.reason).filter(Boolean).join(' ')
    : '';
  if (/API_KEY_INVALID|API key not valid|API key expired/i.test(msg + ' ' + reason)) {
    return 'Your key was not accepted (it may be mistyped or expired). Check it in Settings, or make a new free key at aistudio.google.com/apikey.';
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg + ' ' + reason)) {
    return 'Too many requests right now (rate limit). Free Gemini keys allow a few requests a minute and a daily amount. Wait a minute and try again.';
  }
  if (status === 401 || status === 403) return 'This key is not allowed to use this model. Check the key and model in Settings.';
  if (status === 404) return 'That model was not found. Check the model name in Settings.';
  if (status === 400) return 'Google could not read this request. Try other photos or check the model name in Settings.';
  if (status >= 500) return 'Google is busy or having trouble. Try again in a little while.';
  return `Something went wrong (error ${status}). Please try again.`;
}

// ---------- sharing ----------

/**
 * How the Share button should send the picture, best first.
 * files: the phone's share sheet with the picture attached.
 * download: save the picture (and copy the caption) so it can be posted by hand.
 */
export function chooseShareMethod({ canShareFiles = false } = {}) {
  return canShareFiles ? 'files' : 'download';
}

/** How "Tell a friend" should share the app link. */
export function chooseLinkShareMethod({ canShare = false, canCopy = false } = {}) {
  if (canShare) return 'share';
  if (canCopy) return 'copy';
  return 'show';
}

/** Caption to send along with a shared picture: the first one written, Facebook first. */
export function shareCaption(captions) {
  if (!captions || typeof captions !== 'object') return '';
  for (const k of ['facebook', 'instagram', 'google']) {
    const v = typeof captions[k] === 'string' ? captions[k].trim() : '';
    if (v) return v;
  }
  return '';
}

// ---------- photo input ----------

/** True when a file looks like an iPhone HEIC/HEIF photo. */
export function looksLikeHeic(file) {
  const type = String((file && file.type) || '').toLowerCase();
  const name = String((file && file.name) || '').toLowerCase();
  return /image\/hei[cf]/.test(type) || /\.(heic|heif)$/.test(name);
}

/** Plain message for a photo the browser could not open. */
export function photoErrorMessage(file) {
  if (looksLikeHeic(file)) {
    return 'This browser can\'t open iPhone HEIC photos. Please use a JPG or a screenshot of the photo instead. '
      + '(On iPhone you can set Settings > Camera > Formats > Most Compatible.)';
  }
  return 'Could not open that picture. Please use a JPG or PNG, or take a screenshot of it and use that.';
}
