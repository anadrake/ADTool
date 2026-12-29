import { isConfigured, runSearch } from '../serpapi-client.js';

export const id = 'serpapi-videos';
export const label = 'Google short videos (SerpApi)';
export const kind = 'web';
export const supportsSite = true;
export { isConfigured };

const PER_PAGE = 12;

// Google's short videos are the only web results that come with a moving preview, a few silent seconds long.
export async function search({ query, site, page }, deps) {
  const data = await runSearch({ engine: 'google_short_videos', q: site ? `${query} site:${site}` : query, start: String(page * PER_PAGE) }, deps);
  return { results: (data.short_video_results ?? []).filter((r) => r.link && r.thumbnail).map(toResult), hasMore: Boolean(data.serpapi_pagination?.next) };
}

function toResult(r) {
  return {
    id: `serpapi-videos:${r.link}`,
    title: r.title ?? '',
    thumbUrl: r.thumbnail,
    imageUrl: r.thumbnail,
    pageUrl: r.link,
    source: r.source ?? new URL(r.link).hostname,
    artist: r.channel ?? null,
    license: null,
    width: null,
    height: null,
    film: true,
    ...(r.clip && { clip: r.clip }),
    duration: r.duration?.split(':').reduce((all, n) => all * 60 + Number(n), 0) || null,
  };
}
