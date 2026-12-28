import { isConfigured, runSearch } from '../serpapi-client.js';

export const id = 'serpapi';
export const label = 'Google Images (SerpApi)';
export const kind = 'web';
export const supportsSite = true;
export { isConfigured };

export async function search({ query, site, page }, deps) {
  const data = await runSearch({
    engine: 'google_images',
    q: site ? `${query} site:${site}` : query,
    ijn: String(page),
  }, deps);

  const images = data.images_results ?? [];
  return {
    results: images.filter((r) => r.thumbnail && r.link).map(toResult),
    hasMore: Boolean(data.serpapi_pagination?.next),
  };
}

function toResult(r) {
  return {
    id: `serpapi:${r.original ?? r.thumbnail}`,
    title: r.title ?? '',
    thumbUrl: r.thumbnail,
    imageUrl: r.original ?? r.thumbnail,
    pageUrl: r.link,
    source: r.source ?? new URL(r.link).hostname,
    artist: null,
    license: null,
    width: r.original_width ?? null,
    height: r.original_height ?? null,
  };
}
