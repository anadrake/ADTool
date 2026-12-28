import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { openApp } from './app.js';
import { addSamples } from './samples.js';
import { hasWebSearch, SearchError } from './search/index.js';
import { openLook } from './similar/look.js';

const PORT = Number(process.env.PORT) || 4317;
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const APP = new URL('../dist/', import.meta.url);
const SEARCH_TEST = new URL('../public/index.html', import.meta.url);
const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));
const DATA = process.env.DATA_DIR || fileURLToPath(new URL('../data', import.meta.url));
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const { answer, store, runs, backup } = openApp({ folder: DATA, envFile: ENV_FILE, look: openLook(DATA) });

async function readBody(req, max) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) throw new SearchError('That file is too large', 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const server = createServer(async (req, res) => {
  const json = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  // Only answer requests addressed to this machine, so other websites can't spend the quota.
  if (!HOSTS.has(req.headers.host) || req.headers['sec-fetch-site'] === 'cross-site') {
    return json(403, { error: 'Local use only' });
  }
  // Pages on other local ports can't change anything here either.
  if (req.method !== 'GET' && !['same-origin', undefined].includes(req.headers['sec-fetch-site'])) {
    return json(403, { error: 'Local use only' });
  }

  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    const [, area, name] = url.pathname.split('/');
    if (url.pathname === '/' || area === 'p' || (area === 'search-test' && hasWebSearch())) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      const page = await readFile(area === 'search-test' ? SEARCH_TEST : new URL('index.html', APP), 'utf8');
      return res.end(hasWebSearch() ? page.replace('<html', '<html data-web-search="on"') : page);
    }
    if (area === 'assets' && /^[\w.-]+$/.test(name) && TYPES[extname(name)]) {
      const bytes = await readFile(new URL(`assets/${name}`, APP)).catch(() => null);
      if (!bytes) return json(404, { error: 'Not found' });
      res.writeHead(200, { 'Content-Type': TYPES[extname(name)], 'Cache-Control': 'max-age=31536000, immutable' });
      return res.end(bytes);
    }
    if (area === 'files') {
      const { type, bytes } = await store.readFile(name);
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'max-age=31536000, immutable' });
      return res.end(bytes);
    }
    if (url.pathname === '/api/backup' && req.method === 'GET') {
      const file = await backup.make();
      const day = new Date().toLocaleDateString('sv'); // 2026-12-28, in local time
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="AD Tool backup ${day}.zip"` });
      return await pipeline(Readable.from(file), res).catch(() => res.destroy());
    }
    if (area === 'api') {
      return json(200, await answer({ method: req.method, path: url.pathname, query: url.searchParams, read: (max) => readBody(req, max) }) ?? {});
    }
    json(404, { error: 'Not found' });
  } catch (err) {
    if (!(err instanceof SearchError)) console.error(err);
    json(err.status ?? 500, { error: err instanceof SearchError ? err.message : 'Something went wrong' });
  }
});

await addSamples(DATA, { store, runs }).catch((err) => console.error('The sample projects could not be added:', err.message));
server.listen(PORT, '127.0.0.1', () => console.log(`AD Tool: http://localhost:${PORT}`));
