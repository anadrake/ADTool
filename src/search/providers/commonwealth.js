import { getJson } from '../http.js';

export const id = 'commonwealth';
export const label = 'Digital Commonwealth (Boston libraries)';
export const kind = 'museum';
export const restricted = true; // "No known restrictions" is not the same as public domain.
export const supportsSite = false;
export const isConfigured = () => true;

const PER_PAGE = 60;

export async function search({ query, page }, { fetch }) {
  const params = new URLSearchParams({
    q: query,
    per_page: String(PER_PAGE),
    page: String(page + 1),
    'f[reuse_allowed_ssi][]': 'no restrictions',
    'f[type_of_resource_ssim][]': 'Still image',
  });
  const { data, meta } = await getJson(label, `https://www.digitalcommonwealth.org/search.json?${params}`, { fetch });
  return {
    results: data.map((d) => d.attributes).filter((r) => r.exemplary_image_ssi).map(toResult),
    hasMore: !meta.pages['last_page?'] && data.length > 0,
  };
}

function toResult(r) {
  const base = `https://iiif.digitalcommonwealth.org/iiif/2/${r.exemplary_image_ssi}`;
  return {
    id: `commonwealth:${r.id}`,
    title: [r.title_info_primary_tsi, r.date_tsim?.[0]].filter(Boolean).join(', '),
    // This server rejects the "!400,400" size when a browser asks for it.
    thumbUrl: `${base}/full/400,/0/default.jpg`,
    imageUrl: `${base}/full/max/0/default.jpg`,
    pageUrl: `https://www.digitalcommonwealth.org/search/${r.id}`,
    source: r.institution_name_ssi ?? 'Digital Commonwealth',
    artist: r.name_tsim?.[0] ?? null,
    license: 'No known restrictions',
    width: null,
    height: null,
  };
}
