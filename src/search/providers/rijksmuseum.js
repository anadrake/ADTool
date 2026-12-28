import { getJson, loadRecords } from '../http.js';

export const id = 'rijksmuseum';
export const label = 'Rijksmuseum';
export const kind = 'museum';
export const supportsSite = false;
export const isConfigured = () => true;

const API = 'https://data.rijksmuseum.nl/search/collection';
const IDS_PER_LIST = 100;
const PER_PAGE = 50;
const ENGLISH = 'http://vocab.getty.edu/aat/300388277';

export async function search({ query, page }, { fetch }) {
  let list = await firstList(query, fetch);
  // The museum pages by token, so later pages are reached by following links.
  for (let i = 0; i < Math.floor((page * PER_PAGE) / IDS_PER_LIST); i++) {
    if (!list.next) return { results: [], hasMore: false };
    list = await getJson(label, list.next.id, { fetch });
  }
  const start = (page * PER_PAGE) % IDS_PER_LIST;
  const ids = list.orderedItems.slice(start, start + PER_PAGE).map((item) => item.id);
  const records = await loadRecords(ids, (url) =>
    getJson(label, url, { fetch, headers: { Accept: 'application/ld+json' } }));
  return {
    results: records.map(toResult).filter(Boolean),
    hasMore: start + PER_PAGE < list.orderedItems.length || Boolean(list.next),
  };
}

// There is no search across everything, so try the query as an artist, then a title, then a description.
async function firstList(query, fetch) {
  const [creator, title, description] = await Promise.all(['creator', 'title', 'description'].map((field) =>
    getJson(label, `${API}?${new URLSearchParams({ [field]: query, imageAvailable: 'true' })}`, { fetch })));
  // One or two artist matches usually means a surname that happens to contain the word.
  if (creator.orderedItems.length > 2) return creator;
  return title.orderedItems.length ? title : description;
}

function toResult(r) {
  const files = (r.subject_of ?? []).flatMap((s) => s.digitally_carried_by ?? []);
  const file = files.find((f) => f.access_point?.[0]?.id.startsWith('https://iiif.micr.io/'));
  const rights = file?.referred_to_by?.map((x) => x.content ?? '').find((c) => c.includes('/publicdomain/'));
  if (!rights) return null;

  const full = file.access_point[0].id;
  const page = files.find((f) => f.format === 'text/html')?.access_point?.[0]?.id;
  return {
    id: `rijksmuseum:${r.id.split('/').pop()}`,
    title: [english(r.identified_by, 'Name'), english(r.produced_by?.timespan?.identified_by, 'Name')].filter(Boolean).join(', '),
    thumbUrl: full.replace('/full/max/', '/full/400,/'),
    imageUrl: full,
    pageUrl: page ?? r.id,
    source: label,
    artist: english(r.produced_by?.referred_to_by),
    license: rights.includes('/zero/') ? 'CC0' : 'Public domain',
    width: null,
    height: null,
  };
}

function english(entries = [], type) {
  const named = entries.filter((e) => typeof e.content === 'string' && (!type || e.type === type));
  return (named.find((e) => e.language?.some((l) => l.id === ENGLISH)) ?? named[0])?.content ?? null;
}
