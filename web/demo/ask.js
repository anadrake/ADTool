// The online version has no server. The app's own code runs in the page instead: it asks the museums and the model
// services straight from the visitor's browser, and keeps projects, pictures and keys in that browser's storage.
import { access, readFile, writeFile } from './node.js';
import { openApp } from '../../src/app.js';
import { SearchError } from '../../src/search/index.js';
import library from './library.json';
import { makeSamples } from './samples.js';
import { upscale } from './upscale.js';

const FOLDER = '/data';
const ENV_FILE = '/.env';
const HERE = location.origin + import.meta.env.BASE_URL;
const TABS = 'adtool-tabs';

export const LIKE_WAIT = 'Looking for images like yours…';
/** A page can only use part of the computer, so it is slower than the app on your own computer. */
export const UPSCALE_WAIT = 'Upscaling your image… This can take a minute';
export const KEPT = 'Keys are saved only in this browser, and go only to the service they belong to. Your projects stay in this browser too, so save a backup now and then.';

let making = 0; // Runs that are still going. They stop when the page closes.
addEventListener('beforeunload', (e) => { if (making) e.preventDefault(); });

const starting = start();
starting.catch(() => {});

async function start() {
  await claim();
  const env = {};
  const keys = await readFile(ENV_FILE, 'utf8').catch(() => '');
  for (const line of keys.split('\n').filter(Boolean)) env[line.slice(0, line.indexOf('='))] = line.slice(line.indexOf('=') + 1);
  // The Smithsonian doesn't take keys from a page. Comparing pictures by look would mean a 120 MB download first.
  const app = openApp({ folder: FOLDER, envFile: ENV_FILE, look: null, upscaler: upscale, leaveOut: ['smithsonian'], env });
  await addSamples(app).catch((err) => console.error(err));
  return app;
}

/** Two open pages would overwrite each other's results and spending, so only one at a time works. A page that is just closing gets a moment. */
async function claim() {
  if (!navigator.locks) return;
  await new Promise((done, fail) => {
    navigator.locks.request('adtool', { signal: AbortSignal.timeout(2000) }, () => {
      done();
      return new Promise(() => {}); // Kept until the page closes.
    }).catch(() => fail(new SearchError('AD Tool is open in another tab. Close that one, then reload this page', 409)));
  });
}

/** A few projects to look at on the first visit. Once deleted, they don't come back. */
async function addSamples({ store, runs }) {
  const mark = `${FOLDER}/samples`;
  if (await access(mark).then(() => true, () => false)) return;
  const picture = (id) => {
    const { file, ...image } = library.images[id];
    return { ...image, thumbUrl: HERE + file, imageUrl: HERE + file };
  };
  const { projects, runs: made } = makeSamples(library, picture, (n) => `${HERE}results/create-${(n % 12) + 1}.webp`);
  await runs.bringBack(projects[0].id, made);
  for (const project of projects) await store.save(project.id, project);
  await writeFile(mark, '');
}

// Stored pictures have addresses such as /files/abc.jpg, which only mean something to the app's own code.
// The page gets an address it can show instead, and it is turned back before anything is saved.
const shown = new Map(); // stored address: address for the page
const stored = new Map(); // and the other way around
const STORED = /\/files\/[a-f0-9]{64}\.(?:jpg|png|webp|mp4|webm)/g;
const SHOWN = /blob:https?:\/\/[^/"\s]+\/[a-f0-9-]{36}/g;
const TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm' };

async function forPage(answer) {
  const text = JSON.stringify(answer);
  await Promise.all([...new Set(text.match(STORED))].filter((url) => !shown.has(url)).map(async (url) => {
    const bytes = await readFile(FOLDER + url).catch(() => null);
    if (!bytes || shown.has(url)) return;
    const made = URL.createObjectURL(new Blob([bytes], { type: TYPES[url.split('.').pop()] }));
    shown.set(url, made);
    stored.set(made, url);
  }));
  return JSON.parse(text.replace(STORED, (url) => shown.get(url) ?? url));
}
const forApp = (text) => text.replace(SHOWN, (url) => stored.get(url) ?? url);

// The tabs at the top remember a picture. Addresses from an earlier visit don't work anymore.
try {
  const tabs = JSON.parse(localStorage.getItem(TABS)) ?? [];
  localStorage.setItem(TABS, JSON.stringify(tabs.map((t) => (t.picture?.startsWith('blob:') ? { ...t, picture: undefined } : t))));
} catch {
  localStorage.removeItem(TABS);
}

/** Has the same shape as the one for the server, so the rest of the app can't tell the difference. */
export async function ask(url, { method = 'GET', body } = {}) {
  try {
    const app = await starting;
    const { pathname, searchParams } = new URL(url, location.origin);
    const read = async (max) => {
      const bytes = Buffer.from(typeof body === 'string' ? forApp(body) : await body.arrayBuffer());
      if (bytes.length > max) throw new SearchError('That file is too large', 413);
      return bytes;
    };
    const answer = await app.answer({ method, path: pathname, query: searchParams, read }) ?? {};
    if (answer.done instanceof Promise) {
      making += 1;
      answer.done.finally(() => { making -= 1; });
      navigator.storage?.persist?.(); // Asks the browser not to clear what was paid for.
    }
    return await forPage(answer);
  } catch (err) {
    if (err instanceof SearchError) throw err;
    console.error(err);
    throw new Error(err?.name === 'QuotaExceededError' ? 'This browser has no room left. Save a backup, then delete a project' : 'Something went wrong');
  }
}

// The Internet Archive has a second address for each file, which a page may read. It can't skip ahead in it, though,
// so the start of the film is loaded first. A film that is still coming after this much is used as far as it got.
const MOST = 80_000_000;
const LONGEST = 60_000;
let film; // The last one, because choosing other seconds of it is common.

/** An address of a video that the page may read. */
export async function readable(src) {
  if (!src.startsWith('https://archive.org/download/')) return src;
  if (film?.src === src) return film.url;
  const stop = AbortSignal.timeout(LONGEST);
  const res = await fetch(src.replace('/download/', '/cors/'), { signal: stop });
  if (!res.ok) throw new Error('This video could not be read');
  const parts = [];
  let size = 0;
  const reader = res.body.getReader();
  try {
    while (size < MOST) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      size += value.length;
    }
    if (size >= MOST) reader.cancel().catch(() => {});
  } catch (err) {
    if (!stop.aborted || !size) throw err;
  }
  if (film) URL.revokeObjectURL(film.url);
  film = { src, url: URL.createObjectURL(new Blob(parts, { type: 'video/mp4' })) };
  return film.url;
}

/** Downloads everything as one file. */
export async function saveBackup(e) {
  e.preventDefault();
  const app = await starting;
  const parts = [];
  for await (const part of await app.backup.make()) parts.push(part);
  const href = URL.createObjectURL(new Blob(parts, { type: 'application/zip' }));
  Object.assign(document.createElement('a'), { href, download: `AD Tool backup ${new Date().toLocaleDateString('sv')}.zip` }).click();
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}
