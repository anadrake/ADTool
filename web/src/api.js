import { ask } from './ask.js';
import { WEB_SEARCH } from './edition.js';
import { makeStill } from './video.js';

const json = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const listProjects = () => ask('/api/projects');
export const loadProject = (id) => ask(`/api/projects/${id}`);
export const saveProject = (project) => ask(`/api/projects/${project.id}`, json('PUT', project));
export const copyProject = (id) => ask(`/api/projects/${id}`, json('POST', { action: 'copy' }));
export const deleteProject = (id) => ask(`/api/projects/${id}`, { method: 'DELETE' });
export const restoreProject = (id) => ask(`/api/projects/${id}`, json('POST', { action: 'restore' }));
/** Where the backup file downloads from. */
export const BACKUP = '/api/backup';
export const bringBackup = (file) => ask(BACKUP, { method: 'POST', body: file });
export const listLibrary = () => ask('/api/library');
export const saveToLibrary = (item) => ask('/api/library', json('POST', item));
export const removeFromLibrary = (id) => ask(`/api/library/${id}`, { method: 'DELETE' });
/** Your Pinterest boards, and how they are linked. */
export const listPinterest = () => ask('/api/pinterest');
export const openBoard = (id, after) => ask(`/api/pinterest/${id}${after ? `?${new URLSearchParams({ after })}` : ''}`);
export const linkBoard = (url) => ask('/api/pinterest/link', json('POST', { url }));
export const unlinkBoard = (id) => ask(`/api/pinterest/${id}`, { method: 'DELETE' });
/** Gives the page at Pinterest where the account is connected. */
export const connectPinterest = (app) => ask('/api/pinterest/connect', json('POST', app));
export const disconnectPinterest = () => unlinkBoard('account');
export const searchesLeft = () => ask('/api/searches-left');
/** Every service that needs a key: the image models, and the search services. */
export const listModels = () => ask('/api/models');
export const connectModel = (id, key) => ask(`/api/models/${id}`, json('POST', { key }));

export const listRuns = (projectId) => ask(`/api/runs/${projectId}`);
export const startRun = (projectId, request) => ask(`/api/runs/${projectId}`, json('POST', request));
/** Makes a finished image larger and sharper, for free. The answer is a run like any other. */
export const startUpscale = (projectId, image) => ask(`/api/runs/${projectId}`, json('POST', { upscale: image }));
export const savePoster = (projectId, image, poster) => ask(`/api/runs/${projectId}`, json('PUT', { image, poster }));
export const getUsage = () => ask('/api/usage');
/** Says what is left at a paid service, in dollars. */
export const setCredit = (account, amounts) => ask(`/api/usage/${account}`, json('POST', amounts));

/** Where a search can look. Each web source uses one search from the monthly allowance, and is only there with web search on. */
export const SOURCES = [
  { id: 'museums', label: 'Museums', params: { provider: 'museums' } },
  { id: 'pinterest', label: 'Pinterest', web: true, off: !WEB_SEARCH, params: { provider: 'serpapi', site: 'pinterest.com' } },
  { id: 'web', label: 'Google Images', web: true, off: !WEB_SEARCH, params: { provider: 'serpapi' } },
  { id: 'instagram', label: 'Instagram', web: true, off: !WEB_SEARCH, params: { provider: 'serpapi', site: 'instagram.com' } },
  { id: 'behance', label: 'Behance', web: true, off: !WEB_SEARCH, params: { provider: 'serpapi', site: 'behance.net' } },
  { id: 'films', kind: 'video', label: 'Film Archives', params: { provider: 'films' } },
  { id: 'web-video', kind: 'video', label: 'Google Videos', web: true, off: !WEB_SEARCH, params: { provider: 'serpapi-videos' } },
  { id: 'pinterest-video', kind: 'video', label: 'Pinterest', web: true, off: !WEB_SEARCH, params: { provider: 'serpapi-videos', site: 'pinterest.com' } },
  { id: 'instagram-video', kind: 'video', label: 'Instagram', web: true, off: !WEB_SEARCH, params: { provider: 'serpapi-videos', site: 'instagram.com' } },
  { id: 'tiktok-video', kind: 'video', label: 'TikTok', web: true, off: !WEB_SEARCH, params: { provider: 'serpapi-videos', site: 'tiktok.com' } },
  { id: 'pexels', kind: 'video', label: 'Pexels', off: !WEB_SEARCH, params: { provider: 'pexels' } },
];
/** The places for one kind of search. */
export const sourcesFor = (kind = 'image') => SOURCES.filter((s) => (s.kind ?? 'image') === kind);

/** Sources whose service has no key yet. Normal web searches go through SerpApi, and More Like This through Serper. */
export function lockedSources(models, { like, kind } = {}) {
  if (kind === 'video') {
    // Serper has no moving previews, so it can't stand in here.
    const missing = ['serpapi', 'pexels'].map((id) => models.find((m) => m.id === id)).filter((m) => m && !m.connected);
    const ids = missing.flatMap((m) => (m.id === 'pexels' ? ['pexels'] : sourcesFor('video').filter((s) => s.web).map((s) => s.id)));
    return { service: { label: missing.map((m) => m.label).join(' or ') }, ids };
  }
  const service = models.find((m) => m.id === (like ? 'serper' : 'serpapi'));
  // Serper answers normal searches too when SerpApi can't.
  if (!like && models.some((m) => m.id === 'serper' && m.connected)) return { service, ids: [] };
  return service && !service.connected ? { service, ids: sourcesFor().filter((s) => s.web).map((s) => s.id) } : { service, ids: [] };
}

/** Asks every chosen source at once and mixes the answers, so no source fills the top. */
export async function searchSources(query, sourceIds, page) {
  const chosen = SOURCES.filter((s) => sourceIds.includes(s.id));
  const settled = await Promise.allSettled(chosen.map((s) => ask(`/api/search?${new URLSearchParams({ ...s.params, q: query, page })}`)));
  const ok = settled.filter((s) => s.status === 'fulfilled').map((s) => s.value);
  const refused = settled.filter((s) => s.status === 'rejected').map((s) => s.reason);
  // A service that ran out matters more than one that didn't answer, because that can be solved.
  const out = refused.find((err) => err.out)?.out;
  if (!ok.length) throw refused.find((err) => err.out) ?? refused[0];

  const images = [];
  const longest = Math.max(...ok.map((r) => r.results.length));
  for (let i = 0; i < longest; i++) for (const r of ok) if (r.results[i]) images.push(r.results[i]);
  return {
    images,
    out,
    more: chosen.filter((_, i) => settled[i].value?.hasMore).map((s) => s.id),
    missing: [
      ...chosen.filter((_, i) => settled[i].status === 'rejected' && !settled[i].reason.out).map((s) => s.label),
      ...ok.flatMap((r) => r.unavailable),
    ],
  };
}

/** Serper credits for one More Like This, however many web sources are chosen. */
export const LIKE_COST = 10;
/** What a click on More Like This uses, for its hint. */
export const LIKE_HINT = WEB_SEARCH ? `Uses ${LIKE_COST} Serper credits` : 'Finds museum works that look similar. Needs Nano Banana connected';
/** Serper credits for a normal search in one place, when Serper stands in for SerpApi. */
export const SPARE_COST = 4;

/**
 * Looks for images that share something with `image`: its style, unless `match` says otherwise. Words are optional.
 * Museums take much longer than the web, so each part has its own promise. A part that wasn't chosen is null.
 */
export function findLike(image, match, words, sourceIds, page) {
  const chosen = SOURCES.filter((s) => sourceIds.includes(s.id));
  const web = chosen.filter((s) => s.web);
  const part = async (from, sources, more) => {
    const { results, hasMore, credits } = await ask('/api/more-like', json('POST', { from, image, match, words, page, ...more }));
    return { images: results, more: hasMore ? sources.map((s) => s.id) : [], missing: [], credits };
  };
  return {
    web: web.length ? part('web', web, { sites: web.map((s) => s.params.site ?? '') }) : null,
    museums: chosen.length > web.length ? part('museums', chosen.filter((s) => !s.web)) : null,
  };
}

/** One short line on what the images of a group have in common. */
export const describeStyle = (images) => ask('/api/style', json('POST', { images: images.map(({ thumbUrl, imageUrl }) => ({ thumbUrl, imageUrl })) }));

/** Copies picture and video files into the app and returns them as canvas images. */
export async function addFiles(files) {
  const pictures = [...files].filter((f) => /^(image|video)\//.test(f.type));
  if (!pictures.length) throw new Error('Use JPG, PNG or WebP images, or MP4 or WebM videos');
  return Promise.all(pictures.map(async (file) => {
    if (file.type.startsWith('video/')) return addVideo(file);
    const [{ url }, size] = await Promise.all([ask('/api/files', { method: 'POST', body: file }), measure(file)]);
    return {
      id: `file:${url}`, title: file.name, thumbUrl: url, imageUrl: url, pageUrl: '', source: 'Your image', artist: null, license: null, ...size,
    };
  }));
}

async function addVideo(file) {
  const { url } = await ask('/api/files', { method: 'POST', body: file });
  const { url: still, ...size } = await makeStill(url);
  return { id: `file:${url}`, title: file.name, thumbUrl: still, imageUrl: still, pageUrl: '', source: 'Your video', artist: null, license: null, video: url, from: 0, ...size };
}

async function measure(file) {
  try {
    const { width, height } = await createImageBitmap(file);
    return { width, height };
  } catch {
    return { width: null, height: null };
  }
}
