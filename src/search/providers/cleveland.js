import { getJson } from '../http.js';

export const id = 'cleveland';
export const label = 'Cleveland Museum of Art';
export const kind = 'museum';
export const supportsSite = false;
export const isConfigured = () => true;

const PER_PAGE = 60;

export async function search({ query, page }, { fetch }) {
  const skip = page * PER_PAGE;
  const params = new URLSearchParams({
    q: query,
    cc0: '1',
    has_image: '1',
    fields: 'id,title,creation_date,creators,images,url,share_license_status',
    limit: String(PER_PAGE),
    skip: String(skip),
    // Answers kept from other programs lack the header a page needs to read them, so a page asks for its own.
    ...(globalThis.document && { from: 'page' }),
  });
  const { data, info } = await getJson(label, `https://openaccess-api.clevelandart.org/api/artworks/?${params}`, { fetch });
  return {
    results: data.filter((r) => r.images?.web && r.share_license_status === 'CC0').map(toResult),
    hasMore: skip + data.length < info.total,
  };
}

function toResult(r) {
  const largest = r.images.print ?? r.images.web;
  return {
    id: `cleveland:${r.id}`,
    title: [r.title, r.creation_date].filter(Boolean).join(', '),
    thumbUrl: r.images.web.url,
    imageUrl: largest.url,
    pageUrl: r.url,
    source: label,
    artist: r.creators?.[0]?.name ?? r.creators?.[0]?.description ?? null,
    license: 'CC0',
    width: Number(largest.width) || null,
    height: Number(largest.height) || null,
  };
}
