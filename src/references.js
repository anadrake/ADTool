import { imageType } from './projects.js';

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/**
 * Loads a canvas image so a model can see it: the large copy if it is small enough, or else the thumbnail.
 * Returns null when neither can be read.
 * Comparing images only takes the small copy, so that asks for it first.
 */
export async function loadReference(image, store, { fetch = globalThis.fetch, accept = Object.values(MIME), maxBytes = 4_000_000, smallFirst = false, patience = 20_000 } = {}) {
  const copies = [...new Set([image.imageUrl, image.thumbUrl])];
  for (const url of smallFirst ? copies.reverse() : copies) {
    try {
      const bytes = url.startsWith('/files/') ? (await store.readFile(url.slice(7))).bytes : await download(url, fetch, maxBytes, patience);
      const type = bytes && MIME[imageType(bytes)];
      if (accept.includes(type) && bytes.length <= maxBytes) return { type, bytes };
    } catch {
      // Try the next copy.
    }
  }
  return null;
}

async function download(url, fetch, maxBytes, patience) {
  if (!/^https?:/.test(url)) return null;
  const res = await fetch(url, { signal: AbortSignal.timeout(patience) });
  if (!res.ok || Number(res.headers.get('content-length')) > maxBytes) return null;
  return Buffer.from(await res.arrayBuffer());
}
