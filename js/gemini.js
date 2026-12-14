// Calls Google Gemini from the browser with the visitor's own key.
// The key is passed in by the caller; it is never stored in this file.
import { aiFetch } from './freetries.js';
import { geminiUrl, buildGeminiRequest, buildCaptionPrompt, parseCaptionResponse, describeApiError, CaptionError } from './logic.js';

export async function writeCaptions({ apiKey, model, imagesBase64, options, signal }) {
  if (!apiKey) throw new CaptionError('no-key', 'Add your free Google AI key in Settings first.');
  const body = buildGeminiRequest(buildCaptionPrompt(options), imagesBase64);
  let res;
  try {
    res = await aiFetch(geminiUrl(model), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err && err.name === 'AbortError') throw err;
    throw new CaptionError('network', 'Could not reach Google. Check your internet connection and try again.');
  }
  const raw = await res.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!res.ok) throw new CaptionError(`http-${res.status}`, describeApiError(res.status, data));
  return parseCaptionResponse(data);
}
