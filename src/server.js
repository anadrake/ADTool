import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { openApp } from './app.js';
import { openPinterest } from './pinterest.js';
import { addSamples } from './samples.js';
import { openLook } from './similar/look.js';
import { hasWebSearch } from './search/index.js';
import { openSite, readAll } from './site.js';
import { openUpscaler } from './upscale/index.js';

const PORT = Number(process.env.PORT) || 4317;
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));
const DATA = process.env.DATA_DIR || fileURLToPath(new URL('../data', import.meta.url));
const app = openApp({ folder: DATA, envFile: ENV_FILE, look: openLook(DATA), upscaler: openUpscaler(), pinterest: openPinterest(DATA, { links: hasWebSearch }) });
const respond = openSite(app);

const server = createServer(async (req, res) => {
  const refuse = () => {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Local use only' }));
  };
  // Only answer requests addressed to this machine, so other websites can't spend the quota.
  if (!HOSTS.has(req.headers.host) || req.headers['sec-fetch-site'] === 'cross-site') return refuse();
  // Pages on other local ports can't change anything here either.
  if (req.method !== 'GET' && !['same-origin', undefined].includes(req.headers['sec-fetch-site'])) return refuse();

  const { status, headers, body } = await respond({ method: req.method, url: new URL(req.url, `http://${req.headers.host}`), read: (max) => readAll(req, max), range: req.headers.range });
  res.writeHead(status, headers);
  if (typeof body === 'string' || Buffer.isBuffer(body)) return res.end(body);
  await pipeline(Readable.from(body), res).catch(() => res.destroy());
});

await addSamples(DATA, app).catch((err) => console.error('The sample projects could not be added:', err.message));
server.listen(PORT, '127.0.0.1', () => console.log(`AD Tool: http://localhost:${PORT}`));
