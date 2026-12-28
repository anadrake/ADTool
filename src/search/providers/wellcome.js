import { getJson } from '../http.js';

export const id = 'wellcome';
export const label = 'Wellcome Collection';
export const kind = 'museum';
export const supportsSite = false;
export const isConfigured = () => true;

const PER_PAGE = 60;
const LICENSES = { pdm: 'Public domain', 'cc-0': 'CC0' };

export async function search({ query, page }, { fetch }) {
  const params = new URLSearchParams({
    query,
    'locations.license': Object.keys(LICENSES).join(','),
    include: 'source.contributors',
    pageSize: String(PER_PAGE),
    page: String(page + 1),
  });
  const data = await getJson(label, `https://api.wellcomecollection.org/catalogue/v2/images?${params}`, { fetch });
  return {
    results: data.results.map(toResult).filter(Boolean),
    hasMore: page + 1 < data.totalPages,
  };
}

function toResult(r) {
  const license = LICENSES[r.thumbnail?.license?.id];
  if (!license) return null;
  const base = r.thumbnail.url.replace(/\/info\.json$/, '');
  return {
    id: `wellcome:${r.id}`,
    title: r.source.title,
    thumbUrl: `${base.replace('/image/', '/thumbs/')}/full/!400,400/0/default.jpg`,
    imageUrl: `${base}/full/max/0/default.jpg`,
    pageUrl: `https://wellcomecollection.org/works/${r.source.id}/images?id=${r.id}`,
    source: label,
    artist: r.source.contributors?.[0]?.agent?.label ?? null,
    license,
    width: null,
    height: null,
  };
}
