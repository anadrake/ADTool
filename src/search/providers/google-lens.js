import { isConfigured, runSearch, uploadImage } from '../serpapi-client.js';

export { isConfigured };
export const label = 'Google Lens (SerpApi)';

export async function searchByImage({ image, query, site }, deps) {
  // Lens can't be limited to a site. Naming it brings up more of its pages, and the rest are left out below.
  const siteName = site.split('.')[0];
  const words = [query, siteName].filter(Boolean).join(' ');
  const image_id = await uploadImage(image, deps);
  const data = await runSearch({ engine: 'google_lens', type: 'visual_matches', image_id, ...(words && { q: words }) }, deps);

  const matches = (data.visual_matches ?? []).filter((r) => r.thumbnail && r.link);
  return {
    results: matches.filter((r) => !site || new URL(r.link).hostname.split('.').includes(siteName)).map(toResult),
    hasMore: false,
  };
}

function toResult(r) {
  return {
    id: `lens:${r.image ?? r.thumbnail}`,
    title: r.title ?? '',
    thumbUrl: r.thumbnail,
    imageUrl: r.image ?? r.thumbnail,
    pageUrl: r.link,
    source: r.source ?? new URL(r.link).hostname,
    artist: null,
    license: null,
    width: r.image_width ?? null,
    height: r.image_height ?? null,
  };
}
