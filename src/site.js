import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { hasWebSearch, SearchError } from './search/index.js';

const APP = new URL('../dist/', import.meta.url);
const SEARCH_TEST = new URL('../public/index.html', import.meta.url);
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const FOREVER = { 'Cache-Control': 'max-age=31536000, immutable' };

/**
 * Everything a browser window needs from the app: its page, its files, the pictures and the answers.
 * The local server and the Mac app both use it.
 * @param {ReturnType<import('./app.js').openApp>} app
 * @param {{ desktop?: boolean }} [options]  desktop: the page is shown in the Mac app's own window
 */
export function openSite({ answer, store, backup }, { desktop = false } = {}) {
  const json = (status, body) => ({ status, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  async function find({ method, url, read }) {
    const [, area, name] = url.pathname.split('/');
    if (url.pathname === '/' || area === 'p' || (area === 'search-test' && hasWebSearch())) {
      const page = await readFile(area === 'search-test' ? SEARCH_TEST : new URL('index.html', APP), 'utf8');
      const marks = `${hasWebSearch() ? ' data-web-search="on"' : ''}${desktop ? ' data-desktop' : ''}`;
      return { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: page.replace('<html', `<html${marks}`) };
    }
    if (area === 'assets' && /^[\w.-]+$/.test(name) && TYPES[extname(name)]) {
      const body = await readFile(new URL(`assets/${name}`, APP)).catch(() => null);
      if (!body) return json(404, { error: 'Not found' });
      return { status: 200, headers: { 'Content-Type': TYPES[extname(name)], ...FOREVER }, body };
    }
    if (area === 'files') {
      const { type, bytes } = await store.readFile(name);
      return { status: 200, headers: { 'Content-Type': type, ...FOREVER }, body: bytes };
    }
    if (url.pathname === '/api/backup' && method === 'GET') {
      const day = new Date().toLocaleDateString('sv'); // 2026-12-28, in local time
      return { status: 200, headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="AD Tool backup ${day}.zip"` }, body: await backup.make() };
    }
    if (area === 'api') return json(200, await answer({ method, path: url.pathname, query: url.searchParams, read }) ?? {});
    return json(404, { error: 'Not found' });
  }

  /**
   * @param {{ method: string, url: URL, read: (max: number) => Promise<Buffer> }} request
   * @returns {Promise<{ status: number, headers: object, body: string | Buffer | AsyncIterable<Buffer> }>}  only a backup comes in pieces
   */
  return async function respond(request) {
    try {
      return await find(request);
    } catch (err) {
      if (!(err instanceof SearchError)) console.error(err);
      return json(err.status ?? 500, { error: err instanceof SearchError ? err.message : 'Something went wrong' });
    }
  };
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
