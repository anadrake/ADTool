import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { openBackup } from './backup.js';
import { saveKey } from './keys.js';
import * as google from './models/google.js';
import * as openai from './models/openai.js';
import { models as openrouter } from './models/openrouter.js';
import { openLibrary } from './library.js';
import { openStore } from './projects.js';
import { openRuns } from './runs.js';
import { getSearchesLeft, hasWebSearch, listProviders, searchByImage, searchImages, SearchError } from './search/index.js';
import { services } from './search/services.js';
import { addSamples } from './samples.js';
import { openSimilar } from './similar/index.js';
import { openLook } from './similar/look.js';

const PORT = Number(process.env.PORT) || 4317;
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const APP = new URL('../dist/', import.meta.url);
const SEARCH_TEST = new URL('../public/index.html', import.meta.url);
const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));
const DATA = process.env.DATA_DIR || fileURLToPath(new URL('../data', import.meta.url));
const store = openStore(DATA);
const library = openLibrary(DATA);
const models = new Map([google, openai, ...openrouter].map((m) => [m.id, m]));
const connectable = new Map([...models.values(), ...services.filter((s) => !s.web || hasWebSearch())].map((s) => [s.id, s]));
const runs = openRuns(DATA, store, models);
const backup = openBackup(DATA, { store, runs, library });
const similar = openSimilar({ look: openLook(DATA), store, charge: runs.charge });
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

// Repeat searches in one session come from memory, so they don't use up the monthly quota.
const cache = new Map();

async function cached(key, search) {
  if (!cache.has(key)) {
    const pending = search();
    cache.set(key, pending);
    pending.catch(() => cache.delete(key));
  }
  return cache.get(key);
}

const MAX_SEARCH_IMAGE = 1_000_000;
const MAX_UPLOAD = 30_000_000;
const MAX_BACKUP = 2_000_000_000;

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

async function readJson(req) {
  try {
    return JSON.parse(await readBody(req, MAX_UPLOAD));
  } catch (err) {
    if (err instanceof SearchError) throw err;
    throw new SearchError('That could not be read', 400);
  }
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
    if (url.pathname === '/api/files' && req.method === 'POST') return json(200, await store.addFile(await readBody(req, MAX_UPLOAD)));
    if (url.pathname === '/api/projects') return json(200, await store.list());
    if (url.pathname.startsWith('/api/projects/')) {
      const id = url.pathname.slice('/api/projects/'.length);
      if (req.method === 'POST') {
        const { action } = await readJson(req);
        if (action === 'restore') return json(200, await store.restore(id) ?? {});
        const twin = await store.copy(id);
        await runs.copy(id, twin.id);
        return json(200, twin);
      }
      if (req.method === 'DELETE') return json(200, await store.remove(id) ?? {});
      if (req.method !== 'PUT') return json(200, await store.load(id));
      await store.save(id, await readJson(req));
      return json(200, {});
    }
    if (url.pathname === '/api/backup') {
      if (req.method === 'POST') return json(200, await backup.bringBack(await readBody(req, MAX_BACKUP)));
      const file = await backup.make();
      const day = new Date().toLocaleDateString('sv'); // 2026-12-28, in local time
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="AD Tool backup ${day}.zip"` });
      return await pipeline(Readable.from(file), res).catch(() => res.destroy());
    }
    if (url.pathname === '/api/library') return json(200, req.method === 'POST' ? await library.add(await readJson(req)) : await library.list());
    if (area === 'api' && name === 'library' && req.method === 'DELETE') {
      return json(200, await library.remove(url.pathname.slice('/api/library/'.length)) ?? {});
    }
    if (area === 'api' && name === 'runs') {
      const id = url.pathname.slice('/api/runs/'.length);
      if (req.method !== 'POST') return json(200, { runs: await runs.list(id), usage: await runs.getUsage() });
      await store.load(id);
      return json(200, await runs.start(id, await readJson(req)));
    }
    if (url.pathname === '/api/usage') {
      return json(200, req.method === 'POST' ? await runs.setLimit((await readJson(req)).limit) : await runs.getUsage());
    }
    if (url.pathname === '/api/more-like' && req.method === 'POST') {
      const { from, ...request } = await readJson(req);
      return json(200, await (from === 'museums' ? similar.museums(request) : similar.web(request)));
    }
    if (url.pathname === '/api/style' && req.method === 'POST') return json(200, await similar.style(await readJson(req)));
    if (url.pathname === '/api/models') {
      return json(200, [...connectable.values()].map((m) => ({ id: m.id, kind: models.has(m.id) ? 'image' : 'search', label: m.label, use: m.use, keyPage: m.keyPage, maxReferences: m.maxReferences, sizes: m.sizes, service: m.service, connected: Boolean(process.env[m.envName]) })));
    }
    if (url.pathname.startsWith('/api/models/') && req.method === 'POST') {
      const model = connectable.get(url.pathname.slice('/api/models/'.length));
      if (!model) return json(404, { error: 'Unknown service' });
      const { key } = await readJson(req);
      const value = String(key ?? '').trim();
      if (value) await model.checkKey(value);
      await saveKey(ENV_FILE, model.envName, value);
      return json(200, { connected: Boolean(value) });
    }
    if (url.pathname === '/api/providers') return json(200, listProviders());
    if (url.pathname === '/api/searches-left') return json(200, await getSearchesLeft());
    if (url.pathname === '/api/search') {
      const q = url.searchParams;
      const params = {
        provider: q.get('provider') || undefined,
        query: q.get('q') ?? '',
        site: q.get('site') ?? '',
        page: Number(q.get('page') ?? 0),
      };
      return json(200, await cached(JSON.stringify(params), () => searchImages(params)));
    }
    if (url.pathname === '/api/search-by-image' && req.method === 'POST') {
      const q = url.searchParams;
      const image = await readBody(req, MAX_SEARCH_IMAGE);
      const params = { query: q.get('q') ?? '', site: q.get('site') ?? '' };
      const hash = createHash('sha256').update(image).digest('hex');
      return json(200, await cached(JSON.stringify([hash, params]), () => searchByImage({ image, ...params })));
    }
    json(404, { error: 'Not found' });
  } catch (err) {
    if (!(err instanceof SearchError)) console.error(err);
    json(err.status ?? 500, { error: err instanceof SearchError ? err.message : 'Something went wrong' });
  }
});

await addSamples(DATA, { store, runs }).catch((err) => console.error('The sample projects could not be added:', err.message));
server.listen(PORT, '127.0.0.1', () => console.log(`AD Tool: http://localhost:${PORT}`));
