import { SearchError } from '../search/index.js';
import { addressOf, call } from './http.js';
import { download, waitFor } from './omni.js';
import { API, checkKey, headers, reasons, service } from './openrouter.js';

/**
 * Video models behind the OpenRouter key. OpenRouter only takes moving references from a public address,
 * so these get a still picture of a video instead. `prices` are dollars a second (read December 2026).
 */
const model = ({ id, label, name, maxReferences, lengths, prices }) => {
  const estimate = ({ size, seconds }) => prices[size] * seconds;
  return {
    ...service, id, label, kind: 'video', maxReferences, maxVideos: () => 0, edits: false, lengths, prices, estimate, checkKey,
    sizes: Object.keys(prices),
    shapes: ['16:9', '4:3', '1:1', '3:4', '9:16'],
    async makeVideo({ prompt, references = [], shape, size, seconds }, key, { fetch = globalThis.fetch, every = 5000 } = {}) {
      const images = references.map((r) => ({ type: 'image_url', image_url: { url: addressOf(r) } }));
      const started = await call('OpenRouter', `${API}/videos`, {
        fetch,
        reasons,
        method: 'POST',
        headers: headers(key),
        body: JSON.stringify({ model: name, prompt, duration: seconds, resolution: size, aspect_ratio: shape, ...(images.length && { input_references: images }) }),
      });
      const done = await waitFor(started, () => call('OpenRouter', `${API}/videos/${started.id}`, { fetch, reasons, headers: headers(key) }), { every, busy: ['pending', 'in_progress'] });
      const [url] = done?.unsigned_urls ?? [];
      if (!url) throw new SearchError(typeof done?.error === 'string' ? done.error : done?.error?.message ?? `${label} sent no video back`);
      return { bytes: await download('OpenRouter', url, { fetch, headers: { Authorization: `Bearer ${key}` } }), cost: done.usage?.cost ?? estimate({ size, seconds }) };
    },
  };
};

export const models = [
  // Billed by tokens: width x height x 24 frames / 1024 a second, at $11.70 and $4.70 a million.
  model({ id: 'seedance', label: 'Seedance 2.6', name: 'bytedance/seedance-2.6', maxReferences: 9, lengths: [4, 5, 8, 10, 15, 30], prices: { '720p': 0.253, '1080p': 0.623 } }),
  model({ id: 'seedance-flash', label: 'Seedance 2.6 Flash', name: 'bytedance/seedance-2.6-flash', maxReferences: 9, lengths: [4, 5, 8, 10, 15, 30], prices: { '720p': 0.102, '1080p': 0.205 } }),
  model({ id: 'muse-video', label: 'Muse Video 2', name: 'meta/muse-video-2', maxReferences: 9, lengths: [4, 5, 8, 10, 15, 30], prices: { '720p': 0.08 } }),
];
