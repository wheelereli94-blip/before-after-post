// Draws the card on a canvas. Uses the pure math from logic.js.
import { SIZES, THEMES, computeLayout, photoPlacement, fitText, logoBox, LOGO_MAX_SIDE, LOGO_MAX_CHARS } from './logic.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
export const CREDIT_TEXT = 'Made free with Before & After Post Maker · by5.app';

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function measurer(ctx, weight) {
  return (text, size) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(text).width;
  };
}

function drawCenteredText(ctx, text, box, { weight, startSize, minSize, color }) {
  const fit = fitText(text, box.w, startSize, minSize, measurer(ctx, weight));
  ctx.font = `${weight} ${fit.size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fit.text, box.x + box.w / 2, box.y + box.h / 2);
}

/** Card size and layout for the current settings. */
export function layoutFor(state) {
  const size = SIZES[state.size] || SIZES.square;
  return computeLayout({
    width: size.width,
    height: size.height,
    arrangement: state.arrangement,
    hasTitle: Boolean(state.businessName.trim()),
    hasTagline: Boolean(state.tagline.trim()),
    hasCredit: state.showCredit,
  });
}

/** Draw the whole card. images = { before: HTMLImageElement|null, after: ... } */
export function drawCard(canvas, state, images) {
  const layout = layoutFor(state);
  const theme = THEMES[state.theme] || THEMES.clean;
  if (canvas.width !== layout.width) canvas.width = layout.width;
  if (canvas.height !== layout.height) canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  const { unit } = layout;

  ctx.save();
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);

  if (layout.title) {
    drawCenteredText(ctx, state.businessName.trim(), layout.title, {
      weight: 700, startSize: Math.round(layout.title.h * 0.8), minSize: Math.round(unit * 0.03), color: theme.text,
    });
  }
  if (layout.tagline) {
    drawCenteredText(ctx, state.tagline.trim(), layout.tagline, {
      weight: 400, startSize: Math.round(layout.tagline.h * 0.7), minSize: Math.round(unit * 0.022), color: theme.muted,
    });
  }

  const radius = Math.round(unit * 0.018);
  for (const key of ['before', 'after']) {
    const box = layout[key];
    const img = images[key];
    const photo = state.photos[key];
    ctx.save();
    roundRectPath(ctx, box.x, box.y, box.w, box.h, radius);
    ctx.clip();
    ctx.fillStyle = theme.empty;
    ctx.fillRect(box.x, box.y, box.w, box.h);
    if (img) {
      const p = photoPlacement(img.naturalWidth, img.naturalHeight, box, photo);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, p.dx, p.dy, p.dw, p.dh);
    } else {
      ctx.fillStyle = theme.muted;
      ctx.font = `500 ${Math.round(unit * 0.032)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(key === 'before' ? 'Add the before photo' : 'Add the after photo', box.x + box.w / 2, box.y + box.h / 2);
    }
    ctx.restore();

    if (state.showLabels) {
      const text = (key === 'before' ? state.beforeLabel : state.afterLabel).trim();
      if (text) drawLabel(ctx, text, box, unit, theme);
    }
  }

  // Optional logo in a corner (images.logo is set only when the visitor added one).
  if (images.logo && images.logo.naturalWidth) {
    const b = logoBox(layout, images.logo.naturalWidth, images.logo.naturalHeight, { position: state.logoPosition, size: state.logoSize });
    if (b) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.25)';
      ctx.shadowBlur = Math.round(unit * 0.008);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(images.logo, b.x, b.y, b.w, b.h);
      ctx.restore();
    }
  }

  if (layout.credit) {
    drawCenteredText(ctx, CREDIT_TEXT, layout.credit, {
      weight: 400, startSize: Math.round(unit * 0.022), minSize: Math.round(unit * 0.016), color: theme.muted,
    });
  }
  ctx.restore();
  return layout;
}

function drawLabel(ctx, text, box, unit, theme) {
  const margin = Math.round(unit * 0.02);
  const padX = Math.round(unit * 0.018);
  const h = Math.round(unit * 0.055);
  const maxW = box.w - margin * 2;
  const fit = fitText(text.toUpperCase(), maxW - padX * 2, Math.round(h * 0.5), Math.round(unit * 0.018), measurer(ctx, 800));
  ctx.font = `800 ${fit.size}px ${FONT}`;
  const w = Math.min(maxW, ctx.measureText(fit.text).width + padX * 2);
  const x = box.x + margin;
  const y = box.y + margin;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = Math.round(unit * 0.01);
  ctx.fillStyle = theme.accent;
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = theme.labelText;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(fit.text, x + w / 2, y + h / 2 + 1);
}

/** Shrunk JPEG (base64, no prefix) of an image for sending to the model. */
export function imageToJpegBase64(img, maxSide, scaleToFit) {
  const { width, height } = scaleToFit(img.naturalWidth, img.naturalHeight, maxSide);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}

/** Small JPEG data URL of the finished card, for the on-device history list. */
export function canvasThumb(source, maxSide, scaleToFit, quality = 0.72) {
  const { width, height } = scaleToFit(source.width, source.height, maxSide);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  return c.toDataURL('image/jpeg', quality);
}

/**
 * Shrink an uploaded logo to at most 256px on its longest side and return a data URL.
 * PNG keeps transparency; if that is still too big, a WebP or JPEG is used. Returns '' if it can't fit.
 */
export function shrinkLogo(img, scaleToFit) {
  const { width, height } = scaleToFit(img.naturalWidth, img.naturalHeight, LOGO_MAX_SIDE);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);
  for (const [type, q] of [['image/png'], ['image/webp', 0.9], ['image/jpeg', 0.85]]) {
    const url = c.toDataURL(type, q);
    if (url.startsWith(`data:${type}`) && url.length <= LOGO_MAX_CHARS) return url;
  }
  return '';
}
