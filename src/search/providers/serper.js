import { envName, findImages } from '../../similar/serper.js';

// Ten images come per credit, so one search asks for a few pages at once.
const PAGES = 4;

export const id = 'serper';
export const label = 'Google Images (Serper)';
export const kind = 'web';
export const supportsSite = true;
export const isConfigured = (env) => Boolean(env[envName]);

export async function search({ query, site, page }, deps) {
  const asked = await Promise.allSettled(Array.from({ length: PAGES }, (_, i) => findImages({ query, site, page: page * PAGES + i + 1 }, deps)));
  const ok = asked.filter((a) => a.status === 'fulfilled').map((a) => a.value);
  if (!ok.length) throw asked[0].reason;
  const results = ok.flat();
  return { results, hasMore: results.length >= PAGES * 5 };
}
