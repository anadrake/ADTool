import { getJson } from '../http.js';

export const id = 'pexels';
export const label = 'Pexels';
export const kind = 'web';
export const supportsSite = false;
export const isConfigured = (env) => Boolean(env.PEXELS_KEY);

const PER_PAGE = 40;

export async function search({ query, page }, { env, fetch }) {
  const params = new URLSearchParams({ query, per_page: String(PER_PAGE), page: String(page + 1) });
  const data = await getJson(label, `https://api.pexels.com/v1/videos/search?${params}`, { fetch, headers: { Authorization: env.PEXELS_KEY } });
  return { results: (data.videos ?? []).map(toResult).filter(Boolean), hasMore: Boolean(data.next_page) };
}

function toResult(v) {
  const files = v.video_files.filter((f) => f.file_type === 'video/mp4' && f.width);
  // About 720 on the short side: sharp enough to be a reference, small enough to start at once.
  const [file] = files.sort((a, b) => Math.abs(Math.min(a.width, a.height) - 720) - Math.abs(Math.min(b.width, b.height) - 720));
  if (!file) return null;
  const words = new URL(v.url).pathname.split('/').filter(Boolean).at(-1).replace(/-?\d+$/, '').replaceAll('-', ' ');
  return {
    id: `pexels:${v.id}`,
    title: words ? words[0].toUpperCase() + words.slice(1) : 'Video',
    thumbUrl: v.image,
    imageUrl: v.image,
    pageUrl: v.url,
    source: label,
    artist: v.user?.name ?? null,
    license: 'Pexels License',
    width: v.width,
    height: v.height,
    video: file.link,
    duration: v.duration ?? null,
    from: 0,
  };
}
