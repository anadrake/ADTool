import { getJson } from '../http.js';

export const id = 'europeana';
export const label = 'Europeana (European museums)';
export const kind = 'museum';
export const supportsSite = false;
export const isConfigured = (env) => Boolean(env.EUROPEANA_KEY);

const PER_PAGE = 60;
const MAX_START = 1000;

export async function search({ query, page }, { env, fetch }) {
  const start = page * PER_PAGE + 1;
  const params = new URLSearchParams({
    query,
    media: 'true',
    thumbnail: 'true',
    reusability: 'open',
    rows: String(PER_PAGE),
    start: String(start),
  });
  params.append('qf', 'TYPE:IMAGE');
  if (env.WEB_SEARCH !== 'on') params.append('qf', 'RIGHTS:*publicdomain*');
  params.append('qf', '-DATA_PROVIDER:"Rijksmuseum"'); // already searched directly
  const data = await getJson(label, `https://api.europeana.eu/record/v2/search.json?${params}`, {
    fetch,
    headers: { 'X-Api-Key': env.EUROPEANA_KEY },
  });
  const next = start + data.items.length;
  return {
    results: data.items.filter((r) => r.edmPreview?.[0]).map(toResult),
    hasMore: next <= Math.min(data.totalResults, MAX_START - PER_PAGE),
  };
}

function toResult(r) {
  const title = r.title?.[0] ?? '';
  const year = r.year?.[0];
  return {
    id: `europeana:${r.id}`,
    title: year && !title.includes(year) ? `${title}, ${year}` : title,
    thumbUrl: `${r.edmPreview[0]}&size=w400`,
    imageUrl: r.edmIsShownBy?.[0] ?? r.edmPreview[0],
    pageUrl: `https://www.europeana.eu/item${r.id}`,
    source: r.dataProvider?.[0] ?? 'Europeana',
    artist: r.dcCreator?.find((c) => !/^https?:/.test(c)) ?? null,
    license: licenseName(r.rights?.[0]),
    width: null,
    height: null,
  };
}

function licenseName(url = '') {
  if (url.includes('/publicdomain/mark/')) return 'Public domain';
  if (url.includes('/publicdomain/zero/')) return 'CC0';
  if (url.includes('/licenses/by-sa/')) return 'CC BY-SA';
  if (url.includes('/licenses/by/')) return 'CC BY';
  return null;
}
