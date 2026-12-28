import { getJson } from '../http.js';

export const id = 'artic';
export const label = 'Art Institute of Chicago';
export const kind = 'museum';
export const supportsSite = false;
export const isConfigured = () => true;

const PER_PAGE = 60;
const MAX_REACHABLE = 1_000;

export async function search({ query, page }, { fetch }) {
  if ((page + 1) * PER_PAGE > MAX_REACHABLE) return { results: [], hasMore: false };
  const params = new URLSearchParams({
    q: query,
    'query[term][is_public_domain]': 'true',
    fields: 'id,title,artist_title,date_display,image_id,is_public_domain,thumbnail',
    limit: String(PER_PAGE),
    page: String(page + 1),
  });
  const { data, pagination, config } = await getJson(label, `https://api.artic.edu/api/v1/artworks/search?${params}`, { fetch });
  return {
    results: data.filter((r) => r.image_id && r.is_public_domain).map((r) => toResult(r, config.iiif_url)),
    hasMore: page + 1 < pagination.total_pages && (page + 2) * PER_PAGE <= MAX_REACHABLE,
  };
}

function toResult(r, iiif) {
  const image = (width) => `${iiif}/${r.image_id}/full/${width},/0/default.jpg`;
  return {
    id: `artic:${r.id}`,
    title: [r.title, r.date_display].filter(Boolean).join(', '),
    thumbUrl: image(400),
    imageUrl: image(843),
    pageUrl: `https://www.artic.edu/artworks/${r.id}`,
    source: label,
    artist: r.artist_title ?? null,
    license: 'Public domain',
    width: r.thumbnail?.width ?? null,
    height: r.thumbnail?.height ?? null,
  };
}
