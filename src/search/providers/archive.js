import { getJson, loadRecords } from '../http.js';

export const id = 'archive';
export const label = 'Internet Archive';
export const kind = 'film';
export const supportsSite = false;
export const isConfigured = () => true;

const PER_PAGE = 24;
// Old advertising, education and home films, silent cinema, and cartoons. Everything else there is uploaded by anyone.
const COLLECTIONS = ['prelinger', 'silent_films', 'animationandcartoons'];
const FREE = /publicdomain/i;

export async function search({ query, page }, { fetch }) {
  // Anything but words would change the meaning of the search.
  const words = query.replace(/[^\p{L}\p{N}\s'-]/gu, ' ').trim();
  const params = new URLSearchParams({
    q: `mediatype:movies AND collection:(${COLLECTIONS.join(' OR ')}) AND licenseurl:*publicdomain* AND (${words})`,
    rows: String(PER_PAGE), page: String(page + 1), output: 'json',
  });
  for (const f of ['identifier', 'title', 'creator', 'date', 'licenseurl']) params.append('fl[]', f);
  const { response } = await getJson(label, `https://archive.org/advancedsearch.php?${params}`, { fetch });
  const films = (response?.docs ?? []).filter((d) => FREE.test(d.licenseurl));
  const records = await loadRecords(films, async (film) => ({ film, files: (await getJson(label, `https://archive.org/metadata/${film.identifier}/files`, { fetch })).result ?? [] }));
  return { results: records.filter(Boolean).map(toResult).filter(Boolean), hasMore: (page + 1) * PER_PAGE < (response?.numFound ?? 0) };
}

const seconds = (length) => (/:/.test(length) ? length.split(':').reduce((all, n) => all * 60 + Number(n), 0) : Number(length)) || null;

function toResult({ film, files }) {
  // The smallest one that still looks good. The original can be hundreds of megabytes.
  const video = files.filter((f) => /\.mp4$/i.test(f.name)).sort((a, b) => (Number(b.width) >= 480) - (Number(a.width) >= 480) || a.size - b.size)[0];
  if (!video) return null;
  const at = (name) => `https://archive.org/download/${film.identifier}/${name.split('/').map(encodeURIComponent).join('/')}`;
  const duration = seconds(video.length);
  // Past the titles, and with a still from the same moment.
  const from = duration > 40 ? Math.min(60, Math.round(duration / 5)) : 0;
  const moment = (f) => Number(/_(\d{6})\.jpg$/.exec(f.name)?.[1]);
  const still = files.filter((f) => moment(f) >= 0).sort((a, b) => Math.abs(moment(a) - from) - Math.abs(moment(b) - from))[0];
  const picture = still ? at(still.name) : `https://archive.org/services/img/${film.identifier}`;
  const [creator] = [film.creator ?? null].flat();
  return {
    id: `archive:${film.identifier}`,
    title: [[film.title].flat()[0], film.date?.slice(0, 4)].filter(Boolean).join(', '),
    thumbUrl: picture,
    imageUrl: picture,
    pageUrl: `https://archive.org/details/${film.identifier}`,
    source: label,
    artist: creator,
    license: 'Public domain',
    width: Number(video.width) || null,
    height: Number(video.height) || null,
    video: at(video.name),
    duration,
    from,
  };
}
