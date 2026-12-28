import { getJson } from '../http.js';

export const id = 'loc';
export const label = 'Library of Congress';
export const kind = 'museum';
export const supportsSite = false;
export const isConfigured = () => true;

const PER_PAGE = 100;
// Art posters, New Deal posters, Japanese prints before 1915, and popular American prints.
const COLLECTIONS = ['pos', 'wpapos', 'jpd', 'pga'];
// Published before 1931: out of copyright in the United States in 2026 (95 years).
const LAST_FREE_YEAR = new Date().getFullYear() - 96;

// A series of racist caricatures that turns up in ordinary searches.
const LEFT_OUT = /darktown/i;

export async function search({ query, page }, { fetch }) {
  const params = new URLSearchParams({ q: query, fo: 'json', c: String(PER_PAGE), sp: String(page + 1) });
  for (const c of COLLECTIONS) params.append('co', c);
  const { results, search: found } = await getJson(label, `https://www.loc.gov/pictures/search/?${params}`, { fetch });
  return { results: results.filter((r) => isFree(r) && !LEFT_OUT.test(r.title)).map(toResult), hasMore: (page + 1) * PER_PAGE < found.hits };
}

function isFree(r) {
  // Works the Library may not show in full only have a small "_150px" picture.
  if (!/\dr\.jpg$/.test(r.image?.full ?? '')) return false;
  if (r.collection.includes('wpapos')) return true; // made by the U.S. government
  const years = r.created_published_date?.match(/\d{4}/g)?.map(Number) ?? [];
  return years.length > 0 && Math.max(...years) <= LAST_FREE_YEAR;
}

function toResult(r) {
  return {
    id: `loc:${r.pk}`,
    title: [r.title.replace(/[\s/]+$/, ''), r.created_published_date?.replace(/^\[|[\].]+$/g, '')].filter(Boolean).join(', '),
    thumbUrl: r.image.full,
    imageUrl: r.image.full.replace(/r\.jpg$/, 'v.jpg'),
    pageUrl: r.links.item,
    source: label,
    artist: r.creator || null,
    license: 'Public domain',
    width: null,
    height: null,
  };
}
