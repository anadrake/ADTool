import { getJson } from '../http.js';

export const id = 'vam';
export const label = 'V&A';
export const kind = 'museum';
export const restricted = true; // Personal use only.
export const supportsSite = false;
export const isConfigured = () => true;

const PER_PAGE = 60;

export async function search({ query, page }, { fetch }) {
  const params = new URLSearchParams({
    q: query,
    images_exist: '1',
    page_size: String(PER_PAGE),
    page: String(page + 1),
  });
  const { records, info } = await getJson(label, `https://api.vam.ac.uk/v2/objects/search?${params}`, { fetch });
  return {
    results: records.filter((r) => r._images?._iiif_image_base_url).map(toResult),
    hasMore: page + 1 < info.pages,
  };
}

// The V&A allows personal use only, up to 768 pixels, and no storing of its content past four weeks.
// https://www.vam.ac.uk/info/va-websites-terms-conditions
function toResult(r) {
  const base = r._images._iiif_image_base_url;
  return {
    id: `vam:${r.systemNumber}`,
    title: [r._primaryTitle || r.objectType, r._primaryDate].filter(Boolean).join(', '),
    thumbUrl: `${base}full/!400,400/0/default.jpg`,
    imageUrl: `${base}full/!768,768/0/default.jpg`,
    pageUrl: `https://collections.vam.ac.uk/item/${r.systemNumber}/`,
    source: label,
    artist: r._primaryMaker?.name || null,
    license: 'Personal use only, © Victoria and Albert Museum, London',
    width: null,
    height: null,
  };
}
