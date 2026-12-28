import { getJson, loadRecords } from '../http.js';

export const id = 'met';
export const label = 'The Met';
export const kind = 'museum';
export const supportsSite = false;
export const isConfigured = () => true;

const API = 'https://collectionapi.metmuseum.org/public/collection';
const PER_PAGE = 60;
const MAX_REACHABLE = 10_000;

export async function search({ query, page }, { fetch }) {
  const offset = page * PER_PAGE;
  if (offset + PER_PAGE > MAX_REACHABLE) return { results: [], hasMore: false };
  const params = new URLSearchParams({
    q: query,
    hasImages: 'true',
    // Not in the Met's documentation, but it narrows results. Each record is still checked below.
    openAccess: 'true',
    offset: String(offset),
    limit: String(PER_PAGE),
  });
  const { objectIDs, total } = await getJson(label, `${API}/v1.1/search?${params}`, { fetch });
  const records = await loadRecords(objectIDs ?? [], (objectId) =>
    getJson(label, `${API}/v1/objects/${objectId}`, { fetch }));
  return {
    results: records.filter((r) => r.isPublicDomain && r.primaryImageSmall).map(toResult),
    hasMore: offset + PER_PAGE < Math.min(total ?? 0, MAX_REACHABLE),
  };
}

function toResult(r) {
  return {
    id: `met:${r.objectID}`,
    title: [r.title, r.objectDate].filter(Boolean).join(', '),
    thumbUrl: r.primaryImageSmall,
    imageUrl: r.primaryImage || r.primaryImageSmall,
    pageUrl: r.objectURL,
    source: label,
    artist: r.artistDisplayName || null,
    license: 'Public domain',
    width: null,
    height: null,
  };
}
