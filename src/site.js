import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { hasWebSearch, SearchError } from './search/index.js';

const APP = new URL('../dist/', import.meta.url);
const SEARCH_TEST = new URL('../public/index.html', import.meta.url);
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };
const FOREVER = { 'Cache-Control': 'max-age=31536000, immutable' };

/**
 * Everything a browser window needs from the app: its page, its files, the pictures and the answers.
 * The local server and the Mac app both use it.
 * @param {ReturnType<import('./app.js').openApp>} app
 * @param {{ desktop?: boolean }} [options]  desktop: the page is shown in the Mac app's own window
 */
export function openSite({ answer, store, backup }, { desktop = false } = {}) {
  const json = (status, body) => ({ status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  async function find({ method, url, read, range }) {
    const [, area, name] = url.pathname.split('/');
    if (url.pathname === '/' || area === 'p' || (area === 'search-test' && hasWebSearch())) {
      const page = await readFile(area === 'search-test' ? SEARCH_TEST : new URL('index.html', APP), 'utf8');
      const marks = `${hasWebSearch() ? ' data-web-search="on"' : ''}${desktop ? ' data-desktop' : ''}`;
      return { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: page.replace('<html', `<html${marks}`) };
    }
    if (area === 'assets' && /^[\w.-]+$/.test(name) && TYPES[extname(name)]) {
      const body = await readFile(new URL(`assets/${name}`, APP)).catch(() => null);
      if (!body) return json(404, { error: 'Not found' });
      return part(body, { 'Content-Type': TYPES[extname(name)], ...FOREVER }, range);
    }
    if (area === 'files') {
      const { type, bytes } = await store.readFile(name);
      return part(bytes, { 'Content-Type': type, ...FOREVER }, range);
    }
    if (area === 'far') return reach(url.searchParams.get('url'), range);
    if (url.pathname === '/api/backup' && method === 'GET') {
      const day = new Date().toLocaleDateString('sv'); // 2026-12-28, in local time
      return { status: 200, headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="AD Tool backup ${day}.zip"` }, body: await backup.make() };
    }
    if (area === 'api') return json(200, await answer({ method, path: url.pathname, query: url.searchParams, read }) ?? {});
    return json(404, { error: 'Not found' });
  }

  /**
   * @param {{ method: string, url: URL, read: (max: number) => Promise<Buffer>, range?: string | null }} request
   * @returns {Promise<{ status: number, headers: object, body: string | Buffer | AsyncIterable<Buffer> }>}  only a backup comes in pieces
   */
  return async function respond(request) {
    try {
      return await find(request);
    } catch (err) {
      if (!(err instanceof SearchError)) console.error(err);
      return json(err.status ?? 500, { error: err instanceof SearchError ? err.message : 'Something went wrong', out: err.out });
    }
  };
}

/** A stored file, or the piece of it that was asked for. Videos can only be wound forward when pieces work. */
function part(bytes, headers, range) {
  const all = { ...headers, 'Accept-Ranges': 'bytes' };
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(range ?? '') ?? [];
  if (!from && !to) return { status: 200, headers: all, body: bytes };
  const start = from ? Number(from) : Math.max(0, bytes.length - Number(to));
  const end = from && to ? Math.min(Number(to), bytes.length - 1) : bytes.length - 1;
  if (start > end) return { status: 416, headers: { 'Content-Range': `bytes */${bytes.length}` }, body: '' };
  return { status: 206, headers: { ...all, 'Content-Range': `bytes ${start}-${end}/${bytes.length}` }, body: bytes.subarray(start, end + 1) };
}

// Places that let a page play their videos but not read them. The app passes those on, so a few seconds can be used as a reference.
const FAR = /(^|\.)(archive\.org|wikimedia\.org|pexels\.com)$/;
const isFar = (address) => URL.canParse(address) && new URL(address).protocol === 'https:' && FAR.test(new URL(address).hostname);

async function reach(address, range) {
  let url = address;
  // Each step is checked, so a redirect can't lead anywhere else.
  for (let step = 0; step < 5 && isFar(url); step += 1) {
    const res = await fetch(url, { redirect: 'manual', headers: range ? { Range: range } : {}, signal: AbortSignal.timeout(120_000) });
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel();
      url = new URL(res.headers.get('location') ?? '', url).href;
      continue;
    }
    if (!res.ok || !/^video\//.test(res.headers.get('content-type') ?? '')) {
      await res.body?.cancel();
      break;
    }
    const kept = ['content-type', 'content-length', 'content-range', 'accept-ranges'].filter((h) => res.headers.has(h)).map((h) => [h, res.headers.get(h)]);
    return { status: res.status, headers: Object.fromEntries(kept), body: res.body };
  }
  throw new SearchError('That video could not be read', 404);
}

/** Collects what was sent along, up to a size. */
export async function readAll(pieces, max) {
  const chunks = [];
  let size = 0;
  for await (const chunk of pieces ?? []) {
    size += chunk.length;
    if (size > max) throw new SearchError('That file is too large', 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
