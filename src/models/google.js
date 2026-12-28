import { SearchError } from '../search/index.js';
import { call } from './http.js';

const API = 'https://generativelanguage.googleapis.com/v1beta';
const MODEL = 'gemini-nano-banana-3';

export const id = 'google';
export const label = 'Nano Banana';
export const envName = 'GEMINI_API_KEY';
export const keyPage = { name: 'Google', url: 'https://aistudio.google.com/apikey' };
export const maxReferences = 14;
// Dollars, from https://aistudio.google.com/docs/pricing (read December 2026).
const PRICES = { '1K': 0.0336, '2K': 0.0504, '4K': 0.113 };
const PRICE_PER_REFERENCE = 0.0017; // 1,120 tokens at $1.50 a million

/** What one image should cost, in dollars. */
export const estimate = ({ size = '1K', references = 0 }) => PRICES[size] + references * PRICE_PER_REFERENCE;

const reasons = {
  403: 'Google won’t let this key make images',
  404: 'This key can’t use Nano Banana 3',
  429: 'Google says a limit is reached. Check billing and the spend cap in AI Studio',
};

// Google refuses the revision header from a page in a browser, where this shape of answer is the standard one by now.
const revision = globalThis.document ? {} : { 'Api-Revision': '2026-05-20' };
const headers = (key) => ({ 'x-goog-api-key': key, 'Content-Type': 'application/json', ...revision });

/** Looks the model up, which is free, to see whether the key works. */
export async function checkKey(key, { fetch = globalThis.fetch } = {}) {
  await call('Google', `${API}/models/${MODEL}`, { fetch, reasons, headers: headers(key) });
}

/**
 * Makes one image.
 * @param {{ prompt: string, references?: { type: string, bytes?: Buffer, url?: string }[], shape?: string, size?: string }} request
 * @returns {Promise<{ bytes: Buffer, cost: number }>} cost in dollars, from Google's price list
 */
export async function makeImage({ prompt, references = [], shape = '1:1', size = '1K' }, key, { fetch = globalThis.fetch } = {}) {
  const body = await call('Google', `${API}/interactions`, {
    fetch,
    reasons,
    method: 'POST',
    headers: headers(key),
    body: JSON.stringify({
      model: MODEL,
      store: false, // Otherwise Google keeps the pictures and prompt for up to 55 days.
      input: [
        { type: 'text', text: prompt },
        ...references.map((r) => ({ type: 'image', mime_type: r.type, ...(r.url ? { uri: r.url } : { data: r.bytes.toString('base64') }) })),
      ],
      response_format: { type: 'image', aspect_ratio: shape, image_size: size },
    }),
  });
  const parts = (body?.steps ?? []).filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? []);
  const data = body?.output_image?.data ?? parts.find((p) => p.type === 'image')?.data;
  if (!data) throw new SearchError(parts.find((p) => p.text)?.text ?? 'Google sent no image back');
  return { bytes: Buffer.from(data, 'base64'), cost: estimate({ size, references: references.length }) };
}
