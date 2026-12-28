import { getJson } from '../http.js';

export const id = 'smithsonian';
export const label = 'Smithsonian';
export const kind = 'museum';
export const supportsSite = false;
export const isConfigured = (env) => Boolean(env.SMITHSONIAN_KEY);

const API = 'https://api.si.edu/openaccess/api/v1.0/category/art_design/search';
const PER_PAGE = 60;

export async function search({ query, page }, { env, fetch }) {
  const start = page * PER_PAGE;
  // Left alone, this search matches any one word, so "saul bass" finds fish. Ask for every word instead.
  const words = query.match(/[\p{L}\p{N}]+/gu);
  if (!words) return { results: [], hasMore: false };
  const params = new URLSearchParams({
    q: `(${words.map((w) => `"${w}"`).join(' AND ')}) AND online_media_type:"Images" AND media_usage:"CC0"`,
    rows: String(PER_PAGE),
    start: String(start),
  });
  const { response } = await getJson(label, `${API}?${params}`, {
    fetch,
    headers: { 'X-Api-Key': env.SMITHSONIAN_KEY },
  });
  return {
    results: response.rows.map(toResult).filter(Boolean),
    hasMore: start + PER_PAGE < response.rowCount,
  };
}

function toResult({ content }) {
  const about = content.descriptiveNonRepeating;
  const image = about.online_media?.media?.find((m) => m.type === 'Images' && m.usage?.access === 'CC0' && m.idsId);
  if (!image) return null;
  const file = `https://ids.si.edu/ids/deliveryService?id=${encodeURIComponent(image.idsId)}`;
  return {
    id: `smithsonian:${about.record_ID}`,
    title: [about.title.content, content.freetext?.date?.[0]?.content].filter(Boolean).join(', '),
    thumbUrl: `${file}&max=400`,
    imageUrl: file,
    pageUrl: about.record_link ?? about.guid,
    source: about.data_source ?? label,
    artist: content.freetext?.name?.[0]?.content ?? null,
    license: 'CC0',
    width: image.width || null,
    height: image.height || null,
  };
}
