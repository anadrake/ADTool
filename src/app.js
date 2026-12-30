import { createHash } from 'node:crypto';
import { accountOf } from './accounts.js';
import { openBackup } from './backup.js';
import { saveKey } from './keys.js';
import { openLibrary } from './library.js';
import * as google from './models/google.js';
import * as omni from './models/omni.js';
import * as openai from './models/openai.js';
import { models as openrouterVideo } from './models/openrouter-video.js';
import { models as openrouter } from './models/openrouter.js';
import { openStore } from './projects.js';
import { openRuns, SIZES } from './runs.js';
import { getSearchesLeft, hasWebSearch, listProviders, searchByImage, searchImages, SearchError } from './search/index.js';
import { services } from './search/services.js';
import { creditsLeft } from './similar/serper.js';
import { openSimilar } from './similar/index.js';

const MAX_SEARCH_IMAGE = 1_000_000;
const MAX_UPLOAD = 30_000_000;
const MAX_FILE = 300_000_000; // a video of your own
const MAX_BACKUP = 2_000_000_000;

/** What one image, or one second of video, should cost in each size. */
const costsOf = (m) => m.estimate && Object.fromEntries((m.sizes ?? SIZES).map((size) => [size, m.estimate({ size, seconds: 1 })]));

/**
 * Everything the page can ask for. The server answers with it, and the online version runs it in the page itself.
 * @param {object} options
 * @param {string} options.folder    where projects, pictures and results are kept
 * @param {string} options.envFile   where keys are kept
 * @param {Function|null} options.look  turns a picture into numbers to compare. Without it, More Like This isn't sorted by look
 * @param {Function} options.upscaler  makes a picture larger and sharper
 * @param {object} [options.pinterest]  your Pinterest boards, from pinterest.js. A browser alone can't reach them
 * @param {string[]} [options.leaveOut]  ids of services that can't be used here
 */
export function openApp({ folder, envFile, look, upscaler, pinterest = null, leaveOut = [], env = process.env }) {
  const store = openStore(folder);
  const library = openLibrary(folder);
  const models = new Map([google, openai, ...openrouter, omni, ...openrouterVideo].map((m) => [m.id, m]));
  const connectable = new Map([...models.values(), ...services.filter((s) => (!s.web || hasWebSearch(env)) && !leaveOut.includes(s.id))].map((s) => [s.id, s]));
  const runs = openRuns(folder, store, models, { env, upscaler });
  const backup = openBackup(folder, { store, runs, library });
  const similar = openSimilar({ look, store, charge: runs.charge, env });

  // Repeat searches in one session come from memory, so they don't use up the monthly quota.
  const cache = new Map();
  function cached(key, search) {
    if (!cache.has(key)) {
      const pending = search();
      cache.set(key, pending);
      pending.catch(() => cache.delete(key));
    }
    return cache.get(key);
  }

  /** What the start screen shows of a project: how many images it has made, and the newest. */
  async function withResults(project) {
    const made = (await runs.list(project.id).catch(() => [])).flatMap((r) => r.images).filter((i) => i.status === 'done');
    return { ...project, made: made.length, results: made.map((i) => i.poster ?? i.thumb ?? i.url).filter((url) => !/\.(mp4|webm)$/.test(url)).slice(0, 3) };
  }

  /**
   * Answers one request with something that can be sent as JSON.
   * @param {{ method?: string, path: string, query?: URLSearchParams, read?: (max: number) => Promise<Buffer> }} request
   *   path starts with /api/. read gives the bytes that were sent along.
   */
  async function answer({ method = 'GET', path, query = new URLSearchParams(), read }) {
    const [, , area, id] = path.split('/');
    const sending = method === 'POST';
    const json = async () => {
      const bytes = await read(MAX_UPLOAD);
      try {
        return JSON.parse(bytes.toString('utf8'));
      } catch {
        throw new SearchError('That could not be read', 400);
      }
    };

    if (area === 'files' && sending) return store.addFile(await read(MAX_FILE));
    if (area === 'projects' && !id) return Promise.all((await store.list()).map(withResults));
    if (area === 'projects') {
      if (sending) {
        const { action } = await json();
        if (action === 'restore') return store.restore(id);
        const twin = await store.copy(id);
        await runs.copy(id, twin.id);
        return twin;
      }
      if (method === 'DELETE') return store.remove(id);
      if (method === 'PUT') return store.save(id, await json());
      return store.load(id);
    }
    if (area === 'backup' && sending) return backup.bringBack(await read(MAX_BACKUP));
    if (area === 'library') {
      if (method === 'DELETE') return library.remove(id);
      return sending ? library.add(await json()) : library.list();
    }
    if (area === 'pinterest') {
      if (!pinterest) {
        if (method === 'GET' && !id) return { on: false, boards: [] };
        throw new SearchError('Pinterest needs AD Tool on your own computer', 404);
      }
      if (method === 'DELETE') return id === 'account' ? pinterest.disconnect() : pinterest.unlink(id);
      if (sending) return id === 'connect' ? pinterest.connect(await json()) : pinterest.link((await json()).url);
      return id ? pinterest.open(id, query.get('after')) : pinterest.list();
    }
    if (area === 'runs' && id) {
      if (method === 'GET') return { runs: await runs.list(id), usage: await runs.getUsage() };
      if (method === 'PUT') {
        const { image, poster } = await json();
        return runs.setPoster(id, image, poster);
      }
      await store.load(id);
      const request = await json();
      return request.upscale ? runs.upscale(id, request.upscale) : runs.start(id, request);
    }
    if (area === 'usage') return sending ? runs.setCredit(id, await json()) : runs.getUsage();
    if (area === 'more-like' && sending) {
      const { from, ...request } = await json();
      return from === 'museums' ? similar.museums(request) : similar.web(request);
    }
    if (area === 'style' && sending) return similar.style(await json());
    if (area === 'models' && !id) {
      return [...connectable.values()].map((m) => ({ id: m.id, kind: models.has(m.id) ? m.kind ?? 'image' : 'search', label: m.label, use: m.use, keyPage: m.keyPage, maxReferences: m.maxReferences, sizes: m.sizes, shapes: m.shapes, lengths: m.lengths, prices: m.prices, costs: costsOf(m), account: accountOf(m.envName), edits: m.edits, videosFor: m.lengths?.map(m.maxVideos), service: m.service, connected: Boolean(env[m.envName]) }));
    }
    if (area === 'models' && sending) {
      const model = connectable.get(id);
      if (!model) throw new SearchError('Unknown service', 404);
      const { key } = await json();
      const value = String(key ?? '').trim();
      if (value) await model.checkKey(value);
      await saveKey(envFile, model.envName, value, env);
      return { connected: Boolean(value) };
    }
    if (area === 'providers') return listProviders(env);
    if (area === 'searches-left') {
      const [searches, serper] = await Promise.all([getSearchesLeft({ env }).catch(() => ({ left: null, perMonth: null })), hasWebSearch(env) && env.SERPER_KEY ? creditsLeft({ env, fetch: globalThis.fetch }) : null]);
      return { ...searches, serper };
    }
    if (area === 'search') {
      const params = { provider: query.get('provider') || undefined, query: query.get('q') ?? '', site: query.get('site') ?? '', page: Number(query.get('page') ?? 0) };
      return cached(JSON.stringify(params), () => searchImages(params, { env }));
    }
    if (area === 'search-by-image' && sending) {
      const image = await read(MAX_SEARCH_IMAGE);
      const params = { query: query.get('q') ?? '', site: query.get('site') ?? '' };
      const hash = createHash('sha256').update(image).digest('hex');
      return cached(JSON.stringify([hash, params]), () => searchByImage({ image, ...params }, { env }));
    }
    throw new SearchError('Not found', 404);
  }

  return { answer, store, runs, backup };
}
