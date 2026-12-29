import * as serpapi from './providers/serpapi.js';
import * as serper from './providers/serper.js';
import * as met from './providers/met.js';
import * as rijksmuseum from './providers/rijksmuseum.js';
import * as artic from './providers/artic.js';
import * as cleveland from './providers/cleveland.js';
import * as smithsonian from './providers/smithsonian.js';
import * as wellcome from './providers/wellcome.js';
import * as vam from './providers/vam.js';
import * as mia from './providers/mia.js';
import * as princeton from './providers/princeton.js';
import * as commonwealth from './providers/commonwealth.js';
import * as europeana from './providers/europeana.js';
import * as nga from './providers/nga.js';
import * as loc from './providers/loc.js';
import * as colbase from './providers/colbase.js';
import * as wikidata from './providers/wikidata.js';
import * as archive from './providers/archive.js';
import * as commons from './providers/commons.js';
import * as pexels from './providers/pexels.js';
import * as serpapiVideos from './providers/serpapi-videos.js';
import * as googleLens from './providers/google-lens.js';
import * as serpapiClient from './serpapi-client.js';
import { NEEDS_KEY, SearchError } from './http.js';

export { NEEDS_KEY, SearchError };

// To add a service: write providers/<name>.js and list it here.
const providers = new Map([serpapi, serper, met, rijksmuseum, artic, cleveland, smithsonian, wellcome, vam, mia, princeton, commonwealth, europeana, nga, loc, colbase, wikidata, archive, commons, pexels, serpapiVideos].map((p) => [p.id, p]));

const ALL_MUSEUMS = 'museums';
const ALL_FILMS = 'films';

// Out of the box the app searches museums only, and only shows works that are free for anyone to use as a reference.
// WEB_SEARCH=on in .env adds web sources and the museums with narrower terms. That is for private use on your own computer.
export const hasWebSearch = (env = process.env) => env.WEB_SEARCH === 'on';
const FREE = new Set(['Public domain', 'CC0']);
const isOffered = (p, env) => hasWebSearch(env) || (['museum', 'film'].includes(p.kind) && !p.restricted);

// The service behind "search by image". To swap it, point this at another provider that exports
// label, isConfigured(env), and searchByImage({ image, query, site }, { env, fetch }).
const imageSearch = googleLens;

const MAX_IMAGE_BYTES = 500_000;

/**
 * @typedef {object} ImageResult  The one shape the rest of the app sees.
 * @property {string} id         Stable id, prefixed with the provider
 * @property {string} title
 * @property {string} thumbUrl   Small image for the feed
 * @property {string} imageUrl   Largest image the provider offers
 * @property {string} pageUrl    Page the image came from
 * @property {string} source     Site or collection name
 * @property {string|null} artist
 * @property {string|null} license
 * @property {number|null} width
 * @property {number|null} height
 * @property {string} [video]     Videos only: the file, when the source offers one
 * @property {string} [clip]      Videos only: a short silent preview, when that is all there is
 * @property {number|null} [duration]  Videos only: seconds
 * @property {number} [from]      Videos only: where to start showing it, in seconds
 *
 * A provider exports: id, label, kind ('web', 'museum' or 'film' for free film archives), supportsSite, isConfigured(env), and
 * search({ query, site, page }, { env, fetch }) => { results, hasMore }
 */

export function listProviders(env = process.env) {
  const all = { id: ALL_MUSEUMS, label: 'All museums', kind: 'museum', supportsSite: false, isConfigured: () => true };
  const films = { id: ALL_FILMS, label: 'Film archives', kind: 'film', supportsSite: false, isConfigured: () => true };
  return [all, films, ...[...providers.values()].filter((p) => isOffered(p, env))].map((p) => ({
    id: p.id,
    label: p.label,
    kind: p.kind,
    supportsSite: p.supportsSite,
    configured: p.isConfigured(env),
  }));
}

export async function searchImages(
  { query, site = '', page = 0, provider } = {},
  { env = process.env, fetch = globalThis.fetch } = {},
) {
  const id = provider || env.SEARCH_PROVIDER || (hasWebSearch(env) ? 'serpapi' : ALL_MUSEUMS);
  const p = mixes[id] ?? providers.get(id);
  if (!p) throw new SearchError(`Unknown search provider "${id}"`, 400);
  if (!mixes[id] && !isOffered(p, env)) throw new SearchError(`${p.label} is not part of this version`, 403);
  if (!query?.trim()) throw new SearchError('Type something to search for', 400);
  if (!Number.isInteger(page) || page < 0) throw new SearchError('Invalid page', 400);
  checkSite(site);
  if (site && !p.supportsSite) throw new SearchError(`${p.label} can't be limited to one site`, 400);
  // Serper steps in when SerpApi has no key or no searches left.
  const spare = p === serpapi && serper.isConfigured(env) ? serper : null;
  if (!p.isConfigured(env) && !spare) throw new SearchError(`${p.label} needs an API key. Add yours in Settings`, NEEDS_KEY);

  const ask = (service) => service.search({ query: query.trim(), site, page }, { env, fetch });
  const { results, hasMore, unavailable = [] } = await (p.isConfigured(env) ? ask(p) : ask(spare)).catch((err) => {
    if (!spare || err.status !== 429) throw err;
    return ask(spare);
  });
  return { provider: id, query: query.trim(), site, page, results: hasWebSearch(env) ? results : results.filter((r) => FREE.has(r.license)), hasMore, unavailable };
}

/** Finds images that look like `image` (JPEG bytes). Words are optional and steer the matches. */
export async function searchByImage(
  { image, query = '', site = '' } = {},
  { env = process.env, fetch = globalThis.fetch } = {},
) {
  if (!hasWebSearch(env)) throw new SearchError('Search by image on the web is not part of this version', 403);
  if (image?.[0] !== 0xff || image[1] !== 0xd8) throw new SearchError('Add a JPEG image to search with', 400);
  if (image.length > MAX_IMAGE_BYTES) throw new SearchError('That image is too large', 413);
  checkSite(site);
  if (!imageSearch.isConfigured(env)) throw new SearchError(`${imageSearch.label} needs an API key. Add yours in Settings`, NEEDS_KEY);

  const { results, hasMore } = await imageSearch.searchByImage({ image, query: query.trim(), site }, { env, fetch });
  return { query: query.trim(), site, results, hasMore, unavailable: [] };
}

/** The web search allowance: { left, perMonth }, or nulls when there is no key. */
export async function getSearchesLeft({ env = process.env, fetch = globalThis.fetch } = {}) {
  if (!hasWebSearch(env) || !serpapiClient.isConfigured(env)) return { left: null, perMonth: null };
  return serpapiClient.searchesLeft({ env, fetch });
}

function checkSite(site) {
  if (site && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(site)) {
    throw new SearchError('Site must look like pinterest.com', 400);
  }
}

// Searches every place of one kind at once and mixes the results, so no single one fills the top of the feed.
const mix = (kind, label, none) => ({
  label,
  supportsSite: false,
  isConfigured: () => true,
  async search(params, deps) {
    const list = [...providers.values()].filter((p) => p.kind === kind && isOffered(p, deps.env) && p.isConfigured(deps.env));
    const settled = await Promise.allSettled(list.map((p) => p.search(params, deps)));
    const ok = settled.filter((s) => s.status === 'fulfilled').map((s) => s.value);
    // A list on this computer always answers, even when nothing else can be reached.
    if (settled.every((s, i) => s.status === 'rejected' || list[i].local)) throw new SearchError(none);

    const results = [];
    const longest = Math.max(...ok.map((r) => r.results.length));
    for (let i = 0; i < longest; i++) {
      for (const r of ok) if (r.results[i]) results.push(r.results[i]);
    }
    return {
      results,
      hasMore: ok.some((r) => r.hasMore),
      unavailable: list.filter((_, i) => settled[i].status === 'rejected').map((p) => p.label),
    };
  },
});
const mixes = {
  [ALL_MUSEUMS]: mix('museum', 'All museums', 'None of the museums answered. Try again in a moment.'),
  [ALL_FILMS]: mix('film', 'Film archives', 'None of the film archives answered. Try again in a moment.'),
};
