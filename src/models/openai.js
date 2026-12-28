import { SearchError } from '../search/index.js';
import { call } from './http.js';

const API = 'https://api.openai.com/v1';
// Sunburst is the version OpenAI recommends for detail and precise edits. Flare is the faster one.
const MODEL = 'gpt-image-2.6-sunburst';

export const id = 'openai';
export const label = 'GPT Image';
export const envName = 'OPENAI_API_KEY';
export const keyPage = { name: 'OpenAI', url: 'https://platform.openai.com/api-keys' };
export const maxReferences = 16;
// Dollars per million tokens.
const RATES = { text: 5, image: 8, output: 30 };

const SIZES = {
  '1K': { '1:1': '1024x1024', '3:4': '1152x1536', '4:3': '1536x1152', '9:16': '864x1536', '16:9': '1536x864' },
  '2K': { '1:1': '2048x2048', '3:4': '1776x2368', '4:3': '2368x1776', '9:16': '1440x2560', '16:9': '2560x1440' },
  '4K': { '1:1': '2880x2880', '3:4': '2480x3312', '4:3': '3312x2480', '9:16': '2160x3840', '16:9': '3840x2160' },
};
// Dollars at medium quality. OpenAI lists 1K at $0.0435. The larger two are guesses on the high side.
const PRICES = { '1K': 0.0435, '2K': 0.15, '4K': 0.3 };

/** What one image should cost, in dollars. The real cost comes back with the image. */
export const estimate = ({ size = '1K', references = 0 }) => PRICES[size] + references * 0.01;

const reasons = {
  403: 'OpenAI won’t let this account make images yet. You may need to verify your organization in its settings',
  404: 'This key can’t use GPT Image yet. You may need to verify your organization in its settings',
  429: 'OpenAI says a limit is reached. Check your credit balance and spend limit',
};

const headers = (key) => ({ Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' });

/** Looks the model up, which is free, to see whether the key works. */
export async function checkKey(key, { fetch = globalThis.fetch } = {}) {
  await call('OpenAI', `${API}/models/${MODEL}`, { fetch, reasons, headers: headers(key) });
}

/**
 * Makes one image.
 * @param {{ prompt: string, references?: { type: string, bytes: Buffer }[], shape?: string, size?: string }} request
 * @returns {Promise<{ bytes: Buffer, cost: number }>} cost in dollars, worked out from the tokens OpenAI reports
 */
export async function makeImage({ prompt, references = [], shape = '1:1', size = '1K' }, key, { fetch = globalThis.fetch } = {}) {
  const images = references.map((r) => ({ image_url: `data:${r.type};base64,${r.bytes.toString('base64')}` }));
  const body = await call('OpenAI', `${API}/images/${images.length ? 'edits' : 'generations'}`, {
    fetch,
    reasons,
    method: 'POST',
    headers: headers(key),
    body: JSON.stringify({ model: MODEL, prompt, size: SIZES[size][shape], quality: 'medium', ...(images.length && { images }) }),
  });
  const data = body?.data?.[0]?.b64_json;
  if (!data) throw new SearchError('OpenAI sent no image back');
  return { bytes: Buffer.from(data, 'base64'), cost: body.usage ? costOf(body.usage) : estimate({ size, references: images.length }) };
}

function costOf(usage) {
  const { image_tokens: image = 0, text_tokens: text = 0 } = usage.input_tokens_details ?? {};
  return (text * RATES.text + image * RATES.image + usage.output_tokens * RATES.output) / 1e6;
}
