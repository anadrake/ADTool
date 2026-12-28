import { getJson } from '../http.js';

export const id = 'princeton';
export const label = 'Princeton University Art Museum';
export const kind = 'museum';
export const restricted = true; // It doesn't say which works are still in copyright.
export const supportsSite = false;
export const isConfigured = () => true;

const PER_PAGE = 60;

export async function search({ query, page }, { fetch }) {
  const from = page * PER_PAGE;
  const params = new URLSearchParams({ q: query, type: 'artobjects', size: String(PER_PAGE), from: String(from) });
  const { hits } = await getJson(label, `https://data.artmuseum.princeton.edu/search?${params}`, { fetch });
  return {
    results: hits.hits.map((h) => h._source).filter((r) => r.primaryimage?.[0]).map(toResult),
    hasMore: from + hits.hits.length < hits.total,
  };
}

function toResult(r) {
  const base = r.primaryimage[0];
  return {
    id: `princeton:${r.objectid}`,
    title: [r.displaytitle, r.displaydate].filter(Boolean).join(', '),
    thumbUrl: `${base}/full/!400,400/0/default.jpg`,
    imageUrl: `${base}/full/max/0/default.jpg`,
    pageUrl: `https://artmuseum.princeton.edu/art/collections/objects/${r.objectid}`,
    source: label,
    // "Name, 1864–1901; born …" keeps only the name.
    artist: r.displaymaker?.split(/[,;|]/)[0].trim() || null,
    // The API doesn't say whether a work is still in copyright, and some are.
    license: 'Rights not stated',
    width: null,
    height: null,
  };
}
