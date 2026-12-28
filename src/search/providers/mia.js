import { getJson } from '../http.js';

export const id = 'mia';
export const label = 'Minneapolis Institute of Art';
export const kind = 'museum';
export const supportsSite = false;
export const isConfigured = () => true;

const PER_PAGE = 60;
const MAX_SIDE = 800;

export async function search({ query, page }, { fetch }) {
  const from = page * PER_PAGE;
  const q = encodeURIComponent(`${query} rights_type:"Public Domain" image:valid`);
  const { hits } = await getJson(label, `https://search.artsmia.org/${q}?size=${PER_PAGE}&from=${from}`, { fetch });
  return {
    results: hits.hits.map((h) => h._source).filter((r) => r.rights_type === 'Public Domain' && r.image === 'valid').map(toResult),
    hasMore: from + hits.hits.length < hits.total.value,
  };
}

function toResult(r) {
  // The largest copy Mia serves is 800px on the long side.
  const scale = Math.min(1, MAX_SIDE / Math.max(r.image_width, r.image_height)) || 0;
  // Every numbered server has every image; number 5 did not answer when tested.
  const imageUrl = `https://${r.id % 5}.api.artsmia.org/800/${r.id}.jpg`;
  return {
    id: `mia:${r.id}`,
    title: [r.title, r.dated].filter(Boolean).join(', '),
    thumbUrl: imageUrl,
    imageUrl,
    pageUrl: `https://collections.artsmia.org/art/${r.id}`,
    source: label,
    artist: r.artist || null,
    license: 'Public domain',
    width: Math.round(r.image_width * scale) || null,
    height: Math.round(r.image_height * scale) || null,
  };
}
