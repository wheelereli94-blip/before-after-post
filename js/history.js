// Recent posts kept on this device only. Pure logic: no DOM, no storage calls.
// app.js reads/writes localStorage and uses these helpers to keep the list small and safe.

export const HISTORY_STORE = 'bapm.history';
export const HISTORY_CAP = 12;
// Keep well under the ~5 MB localStorage limit (counted in characters in most browsers).
export const HISTORY_BUDGET = 1_500_000;

const THUMB_PREFIX = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const TEXT_LIMITS = { businessName: 60, tagline: 80, jobType: 60, town: 60 };
const CAPTION_LIMIT = 3000;
const LOOK_FIELDS = { size: ['square', 'portrait', 'story', 'facebook', 'google', 'wide'], arrangement: ['side', 'stack'] };

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

/** Make one entry safe to store and show. Returns null if it is not usable. */
export function cleanEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = str(raw.id, 40);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return null;
  const createdAt = Number(raw.createdAt);
  if (!Number.isFinite(createdAt) || createdAt <= 0) return null;
  const thumb = typeof raw.thumb === 'string' && raw.thumb.length < 400_000 && THUMB_PREFIX.test(raw.thumb) ? raw.thumb : '';
  const entry = { id, createdAt, thumb, captions: {}, look: {} };
  for (const [k, n] of Object.entries(TEXT_LIMITS)) entry[k] = str(raw[k], n);
  const caps = raw.captions && typeof raw.captions === 'object' ? raw.captions : {};
  for (const k of ['google', 'facebook', 'instagram']) entry.captions[k] = str(caps[k], CAPTION_LIMIT);
  const look = raw.look && typeof raw.look === 'object' ? raw.look : {};
  for (const [k, allowed] of Object.entries(LOOK_FIELDS)) if (allowed.includes(look[k])) entry.look[k] = look[k];
  if (typeof look.theme === 'string' && /^[a-z]{1,20}$/.test(look.theme)) entry.look.theme = look.theme;
  if (!entry.thumb && !hasCaptions(entry)) return null;
  return entry;
}

export function hasCaptions(entry) {
  return Boolean(entry && entry.captions && Object.values(entry.captions).some((c) => c && c.trim()));
}

/** Read the stored list. Bad or missing data gives an empty list. Newest first. */
export function parseHistory(text) {
  let data;
  try { data = JSON.parse(text || '[]'); } catch { return []; }
  if (!Array.isArray(data)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of data) {
    const e = cleanEntry(raw);
    if (!e || seen.has(e.id)) continue;
    seen.add(e.id);
    out.push(e);
  }
  out.sort((a, b) => b.createdAt - a.createdAt);
  return out.slice(0, HISTORY_CAP);
}

/**
 * Add an entry, or update the one with the same id, keeping what the update leaves out
 * (for example captions written before the picture was saved). Moves it to the front.
 */
export function upsertEntry(list, entry, cap = HISTORY_CAP) {
  const old = list.find((e) => e.id === entry.id);
  const merged = old ? { ...old, ...entry, captions: mergeCaptions(old.captions, entry.captions) } : entry;
  if (!merged.thumb && old) merged.thumb = old.thumb;
  const clean = cleanEntry(merged);
  const rest = list.filter((e) => e.id !== entry.id);
  if (!clean) return rest.slice(0, cap);
  return [clean, ...rest].slice(0, cap);
}

function mergeCaptions(oldCaps = {}, newCaps = {}) {
  const out = { ...oldCaps };
  for (const [k, v] of Object.entries(newCaps || {})) if (typeof v === 'string' && v.trim()) out[k] = v;
  return out;
}

export function removeEntry(list, id) {
  return list.filter((e) => e.id !== id);
}

/** Drop the oldest entries until the stored text fits the budget. */
export function fitToBudget(list, budget = HISTORY_BUDGET) {
  let out = list.slice();
  while (out.length > 0 && JSON.stringify(out).length > budget) out = out.slice(0, -1);
  return out;
}

/** Short id; random enough for a dozen local entries. */
export function newEntryId(now = Date.now(), rand = Math.random) {
  return `${now.toString(36)}${Math.floor(rand() * 1e9).toString(36)}`.slice(0, 40);
}

/** "Today 3:05 PM", "Yesterday 9:10 AM" or a short date. */
export function describeWhen(createdAt, now = Date.now(), locale) {
  const d = new Date(createdAt);
  const today = new Date(now);
  const startOfDay = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOfDay(today) - startOfDay(d)) / 86_400_000);
  const time = d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  return d.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}
