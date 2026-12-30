import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { SearchError } from './search/http.js';

const API = 'https://api.pinterest.com/v5';
const PORT = 4318;
/** Where Pinterest sends you back to after you allow the app. It has to be listed in your own Pinterest app, exactly like this. */
export const RETURN = `http://localhost:${PORT}/`;
const SCOPES = 'user_accounts:read,boards:read,boards:read_secret,pins:read,pins:read_secret';
const PATIENCE = 10 * 60_000; // for signing in
const FRESH = 5 * 60_000; // Pinterest doesn't want copies kept, so answers stay in memory, and only for a moment
const DAY = 86_400_000;
const EVERY_PIN = 'all';

/**
 * Your own Pinterest boards. There are two ways in: your account, through an app you made at Pinterest, or links to
 * public boards, which Pinterest offers as a feed of the newest 25 pins.
 * Only the links and the sign-in are kept, in one file on this computer that no backup includes.
 * @param {string} folder
 * @param {{ fetch?: Function, links?: () => boolean, port?: number }} [options]  links: whether public boards can be linked here
 */
export function openPinterest(folder, { fetch = (...args) => globalThis.fetch(...args), links = () => true, port = PORT } = {}) {
  const path = join(folder, 'pinterest.json');
  let kept; // { links: [{ id, url }], app: { id, secret }, token: { access, refresh, until } }
  let signIn = null; // { server, timer } while Pinterest's page is open
  let problem = ''; // what went wrong with the last sign-in
  let renewing = null;
  let recent = new Map();

  async function load() {
    kept ??= await readFile(path, 'utf8').then(JSON.parse).catch((err) => {
      if (err.code === 'ENOENT') return { links: [] };
      throw err;
    });
    return kept;
  }
  let turn = Promise.resolve();
  /** One change at a time. Nothing changes here unless it was also written down. */
  function save(edit) {
    const job = turn.then(async () => {
      const next = { ...await load(), ...edit(await load()) };
      await mkdir(folder, { recursive: true });
      await writeFile(`${path}.tmp`, JSON.stringify(next), { mode: 0o600 });
      await rename(`${path}.tmp`, path);
      kept = next;
      recent = new Map();
    });
    turn = job.catch(() => {});
    return job;
  }

  function briefly(key, job) {
    const old = recent.get(key);
    if (old && Date.now() - old.at < FRESH) return old.answer;
    const mine = recent;
    const answer = job();
    mine.set(key, { at: Date.now(), answer });
    answer.catch(() => mine.delete(key));
    return answer;
  }

  const reach = (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(20_000) }).catch(() => {
    throw new SearchError('Could not reach Pinterest');
  });

  async function getToken(app, words) {
    const res = await reach(`${API}/oauth/token`, {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`${app.id}:${app.secret}`).toString('base64')}` },
      body: new URLSearchParams(words),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.access_token) {
      const refused = res.status >= 400 && res.status < 500 && res.status !== 429;
      throw Object.assign(new SearchError(refused ? 'Pinterest didn’t accept the app ID and secret key' : 'Pinterest could not sign you in right now'), { refused });
    }
    return { access: body.access_token, refresh: body.refresh_token ?? words.refresh_token, until: Date.now() + (body.expires_in ?? 0) * 1000 };
  }

  /** A sign-in lasts 30 days, and is renewed on the way. */
  async function renew() {
    renewing ??= (async () => {
      const { app, token } = await load();
      try {
        const next = await getToken(app, { grant_type: 'refresh_token', refresh_token: token.refresh });
        await save(() => ({ token: next }));
      } catch (err) {
        throw err.refused ? new SearchError('Pinterest signed you out. Connect your account again', 401) : err;
      }
    })().finally(() => { renewing = null; });
    return renewing;
  }

  async function ask(what, query = {}) {
    if ((await load()).token.until - Date.now() < DAY) await renew();
    const send = () => reach(`${API}/${what}?${new URLSearchParams(query)}`, { headers: { Authorization: `Bearer ${kept.token.access}` } });
    let res = await send();
    if (res.status === 401) {
      await renew();
      res = await send();
    }
    const body = await res.json().catch(() => ({}));
    if (res.ok) return body;
    if (res.status === 401) throw new SearchError('Pinterest signed you out. Connect your account again', 401);
    if (res.status === 403) throw new SearchError('Pinterest only shares the boards of business accounts. Switch your account to a free business account in Pinterest’s settings, then connect again', 403);
    if (res.status === 429) throw new SearchError('Pinterest wants a break. Try again in a minute', 429);
    throw new SearchError(`Pinterest could not answer (${res.status})`);
  }

  const boardsOfAccount = () => briefly('boards', async () => {
    const boards = [];
    let bookmark;
    do {
      const body = await ask('boards', { page_size: 250, ...(bookmark && { bookmark }) });
      boards.push(...body.items ?? []);
      bookmark = body.bookmark;
    } while (bookmark && boards.length < 2000);
    return boards.map((b) => ({
      id: String(b.id), name: b.name, count: b.pin_count ?? null, secret: b.privacy === 'SECRET',
      pictures: [...new Set([b.media?.image_cover_url, ...b.media?.pin_thumbnail_urls ?? []].filter(Boolean))].slice(0, 3),
    }));
  });

  const pinsOfAccount = (id, after) => briefly(`${id} ${after}`, async () => {
    const body = await ask(id === EVERY_PIN ? 'pins' : `boards/${id}/pins`, { page_size: 100, ...(after && { bookmark: after }) });
    return { pins: (body.items ?? []).map(toPin).filter(Boolean), after: body.bookmark || null };
  });

  const feed = (link) => briefly(link.id, async () => {
    const res = await reach(`${link.url.replace(/\/$/, '')}${isProfile(link.url) ? '/feed' : ''}.rss`);
    if (res.status === 404) throw new SearchError('Pinterest has no public board there. A secret board needs your account', 404);
    const text = await res.text();
    if (!res.ok || !text.includes('<rss')) throw new SearchError(`Pinterest could not open that board (${res.status})`);
    return readFeed(text);
  });

  /** Everything the Library shows of Pinterest. One board that won't load doesn't hide the others. */
  async function list() {
    const { links: linked, app, token } = await load();
    const shown = links() ? linked : [];
    const mine = token ? await Promise.all([boardsOfAccount(), briefly('me', () => ask('user_account')).catch(() => ({})), pinsOfAccount(EVERY_PIN).catch(() => null)]).catch((err) => err) : null;
    const failed = mine instanceof Error ? mine : null;
    if (failed && !(failed instanceof SearchError)) throw failed;
    const [boards = [], me = {}, every] = failed || !mine ? [] : mine;
    const byLink = await Promise.all(shown.map((link) => feed(link).then(
      ({ name, pins }) => ({ id: link.id, link: link.url, name, count: null, pictures: pins.slice(0, 3).map((p) => p.thumbUrl) }),
      (err) => ({ id: link.id, link: link.url, name: nameFromLink(link.url), count: null, pictures: [], problem: err.message }),
    )));
    return {
      on: true, links: links(), returnTo: RETURN, appId: app?.id ?? '', waiting: Boolean(signIn),
      account: token ? me.username ?? 'your account' : null,
      problem: failed?.message ?? problem,
      boards: [...(every?.pins.length ? [{ id: EVERY_PIN, name: 'All Pins', count: null, pictures: every.pins.slice(0, 3).map((p) => p.thumbUrl) }] : []), ...boards, ...byLink],
    };
  }

  async function open(id, after) {
    const { links: linked, token } = await load();
    const link = links() && linked.find((l) => l.id === id);
    if (link) return { pins: (await feed(link)).pins, after: null };
    if (!token || !(id === EVERY_PIN || /^\d+$/.test(id))) throw new SearchError('That board is not linked anymore', 404);
    return pinsOfAccount(id, after || '');
  }

  async function link(text) {
    if (!links()) throw new SearchError('Links to boards are not part of this version', 404);
    const url = await boardAddress(text, reach);
    const old = (await load()).links.find((l) => l.url === url);
    if (old) return { id: old.id };
    const added = { id: `link-${randomBytes(6).toString('hex')}`, url };
    await feed(added); // It has to open before it is kept.
    await save((now) => ({ links: [...now.links.filter((l) => l.url !== url), added] }));
    return { id: added.id };
  }

  function stopWaiting() {
    if (!signIn) return;
    clearTimeout(signIn.timer);
    signIn.server.close();
    signIn = null;
  }

  /** Gets ready for Pinterest's answer and gives the page where you allow the app. */
  async function connect({ id, secret }) {
    const before = (await load()).app;
    const app = { id: String(id ?? '').trim(), secret: String(secret ?? '').trim() || (before?.id === String(id ?? '').trim() ? before.secret : '') };
    if (!/^\d{4,30}$/.test(app.id)) throw new SearchError('The app ID is a number. It is on your app’s page at Pinterest', 400);
    if (!/^[\w.-]{10,200}$/.test(app.secret)) throw new SearchError('Add the app’s secret key too', 400);
    stopWaiting();
    problem = '';
    const state = randomBytes(24).toString('hex');
    const server = createServer(async (req, res) => {
      const url = new URL(req.url, RETURN);
      const say = (words) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
        res.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>AD Tool</title><body style="display:grid;place-items:center;min-height:90vh;margin:0;font:22px system-ui;color-scheme:light dark"><p>${words}</p>`);
      };
      // Only the answer to this very sign-in counts.
      if (url.pathname !== '/' || url.searchParams.get('state') !== state) {
        res.writeHead(404, { Connection: 'close' });
        return res.end();
      }
      if (signIn?.server !== server) return say('This sign-in is over. You can close this page.');
      clearTimeout(signIn.timer);
      try {
        const code = url.searchParams.get('code');
        if (!code) throw new SearchError('Pinterest was not connected');
        const token = await getToken(app, { grant_type: 'authorization_code', code, redirect_uri: RETURN, continuous_refresh: 'true' });
        await save(() => ({ app, token }));
        say('Pinterest is connected. You can close this page and go back to AD Tool.');
      } catch (err) {
        if (!(err instanceof SearchError)) console.error(err);
        problem = err instanceof SearchError ? err.message : 'Pinterest could not be connected';
        say('That didn’t work. Go back to AD Tool to see why.');
      }
      if (signIn?.server === server) stopWaiting();
      return undefined;
    });
    await new Promise((done, fail) => {
      server.once('error', () => fail(new SearchError('Another program is in the way of the sign-in. If AD Tool is open twice, close one and try again', 409)));
      server.listen(port, 'localhost', done);
    });
    const timer = setTimeout(stopWaiting, PATIENCE);
    timer.unref();
    server.unref();
    signIn = { server, timer };
    return { url: `https://www.pinterest.com/oauth/?${new URLSearchParams({ client_id: app.id, redirect_uri: RETURN, response_type: 'code', scope: SCOPES, state })}` };
  }

  return {
    list,
    open,
    link,
    connect,
    unlink: (id) => save((now) => ({ links: now.links.filter((l) => l.id !== id) })),
    async disconnect() {
      stopWaiting();
      problem = '';
      await save(() => ({ app: undefined, token: undefined }));
    },
  };
}

const NOT_BOARDS = new Set(['pin', 'search', 'ideas', 'settings', 'business', 'today', 'videos', 'oauth', 'login', 'explore', 'topics', '_']);
const isPinterest = (host) => /^([a-z]{2,3}\.|www\.)?pinterest\.(com|[a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(host);
const isProfile = (url) => new URL(url).pathname.split('/').filter(Boolean).length === 1;
const nameFromLink = (url) => decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).at(-1)).replace(/-/g, ' ');

/** The plain address of a board or a profile, from whatever was copied: with or without https, from another country, or a short pin.it link. */
export async function boardAddress(text, reach) {
  const wrong = () => new SearchError('Paste a link to a Pinterest board, such as pinterest.com/name/board', 400);
  const typed = String(text ?? '').trim();
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(typed) ? typed : `https://${typed}`);
  } catch {
    throw wrong();
  }
  // Short links are followed one step at a time, and never outside Pinterest.
  for (let step = 0; step < 5 && (url.hostname === 'pin.it' || url.hostname === 'api.pinterest.com'); step += 1) {
    url.protocol = 'https:';
    const res = await reach(url.href, { redirect: 'manual' });
    await res.body?.cancel();
    const next = res.headers.get('location');
    if (!next) throw wrong();
    url = new URL(next, url);
  }
  const [user, board] = url.pathname.split('/').filter(Boolean);
  if (!isPinterest(url.hostname) || !user || NOT_BOARDS.has(user.toLowerCase())) throw wrong();
  // A profile's own tabs, such as /name/_saved/, stand for the whole profile.
  return `https://www.pinterest.com/${user}/${board && !board.startsWith('_') ? `${board}/` : ''}`;
}

const larger = (url, size) => url.replace(/^(https:\/\/i\.pinimg\.com)\/\d+x\d*\//, `$1/${size}/`);

function toPin(pin) {
  const media = pin.media ?? {};
  const pictures = media.images ?? media.items?.find((i) => i.images)?.images ?? {};
  const small = pictures['600x'] ?? pictures['400x300'] ?? pictures['1200x'] ?? (media.cover_image_url && { url: media.cover_image_url });
  if (!small?.url) return null;
  const full = pictures['1200x'] ?? small;
  return image({ title: pin.title || pin.alt_text || pin.description, page: `https://www.pinterest.com/pin/${pin.id}/`, small: small.url, full: full.url, width: full.width, height: full.height });
}

// The picture's own address tells pins apart, because a feed and an account number the same pin differently.
const image = ({ title, page, small, full, width, height }) => ({
  id: `pin:${small.split('/').at(-1)}`,
  title: (title ?? '').replace(/\s+/g, ' ').trim().slice(0, 140) || 'Pin',
  thumbUrl: small, imageUrl: full, pageUrl: page, source: 'Pinterest', artist: null, license: null, width: width ?? null, height: height ?? null,
});

const SIGNS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' };
const plain = (text = '') => text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, number, word) => {
  const code = hex ? parseInt(hex, 16) : Number(number);
  return word ? SIGNS[word] ?? all : code <= 0x10ffff ? String.fromCodePoint(code) : all;
});
const inside = (text, tag) => new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`).exec(text)?.[1];

/** Reads the feed of a public board. */
export function readFeed(text) {
  const [head, ...items] = text.split('<item>');
  const pins = items.map((item) => {
    const small = /<img[^>]+src="(https:\/\/i\.pinimg\.com\/[^"]+)"/.exec(plain(inside(item, 'description')))?.[1];
    const page = plain(inside(item, 'link')).trim();
    if (!small || !/^https:\/\/([\w-]+\.)?pinterest\./.test(page)) return null;
    return image({ title: plain(plain(inside(item, 'title'))), page, small: larger(small, '474x'), full: larger(small, '736x') });
  }).filter(Boolean);
  return { name: plain(plain(inside(head, 'title'))).trim() || 'Board', pins };
}
