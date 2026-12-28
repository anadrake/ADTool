import { SearchError } from '../search/index.js';
import { call } from './http.js';

const API = 'https://openrouter.ai/api/v1';

const reasons = {
  402: 'OpenRouter needs more credit in your account',
  403: 'OpenRouter won’t let this key make images. It may have reached its own spending limit',
  429: 'OpenRouter says a limit is reached. Try again in a minute',
};

const headers = (key) => ({ Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' });

/** Reads the key's own details, which is free, to see whether it works. */
async function checkKey(key, { fetch = globalThis.fetch } = {}) {
  await call('OpenRouter', `${API}/key`, { fetch, reasons, headers: headers(key) });
}

/**
 * One key for models from several makers. Prices are dollars an image, from OpenRouter's list (read December 2026).
 * `reference` is what each image sent along adds. The real cost comes back with the image.
 */
const model = ({ id, label, name, maxReferences, prices, reference = 0 }) => {
  const estimate = ({ size = '1K', references = 0 }) => prices[size] + references * reference;
  return {
    id, label, maxReferences, estimate, checkKey,
    sizes: Object.keys(prices),
    service: 'OpenRouter',
    envName: 'OPENROUTER_API_KEY',
    keyPage: { name: 'OpenRouter', url: 'https://openrouter.ai/settings/keys' },
    async makeImage({ prompt, references = [], shape = '1:1', size = '1K' }, key, { fetch = globalThis.fetch } = {}) {
      const images = references.map((r) => ({ type: 'image_url', image_url: { url: `data:${r.type};base64,${r.bytes.toString('base64')}` } }));
      const body = await call('OpenRouter', `${API}/images`, {
        fetch,
        reasons,
        method: 'POST',
        headers: headers(key),
        body: JSON.stringify({ model: name, prompt, resolution: size, aspect_ratio: shape, ...(images.length && { input_references: images }) }),
      });
      const data = body?.data?.[0]?.b64_json;
      if (!data) throw new SearchError(`${label} sent no image back`);
      return { bytes: Buffer.from(data, 'base64'), cost: body.usage?.cost ?? estimate({ size, references: images.length }) };
    },
  };
};

export const models = [
  model({ id: 'muse', label: 'Muse Image 2', name: 'meta/muse-image-2', maxReferences: 10, prices: { '1K': 0.01, '2K': 0.01, '4K': 0.01 } }),
  model({ id: 'flux', label: 'FLUX 3.1', name: 'black-forest-labs/flux-3-1-image', maxReferences: 10, prices: { '1K': 0.0225, '2K': 0.045, '4K': 0.21 } }),
  model({ id: 'qwen', label: 'Qwen Image 3', name: 'qwen/qwen-image-3', maxReferences: 3, prices: { '1K': 0.03, '2K': 0.03 }, reference: 0.003 }),
  model({ id: 'seedream', label: 'Seedream 5.5', name: 'bytedance-seed/seedream-5-5', maxReferences: 10, prices: { '1K': 0.02, '2K': 0.035 }, reference: 0.008 }),
];
