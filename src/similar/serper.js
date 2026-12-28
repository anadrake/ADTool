import { SearchError } from '../search/http.js';

const HOST = 'https://google.serper.dev';
export const envName = 'SERPER_KEY';

const headers = (env) => ({ 'X-API-KEY': env[envName], 'Content-Type': 'application/json' });

/** One page of Google Images results. Ten images cost one credit, and free accounts can't ask for more at a time from one site. */
export async function findImages({ query, site = '', page = 1 }, { env, fetch }) {
  let res;
  try {
    res = await fetch(`${HOST}/images`, {
      method: 'POST',
      headers: headers(env),
      body: JSON.stringify({ q: site ? `${query} site:${site}` : query, num: 10, page }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new SearchError('Could not reach Serper');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) throw new SearchError('Serper did not accept your key. Check it in Settings', 401);
  if (/credit/i.test(data.message)) throw new SearchError('Your Serper credits have run out', 402);
  if (!res.ok) throw new SearchError(`Serper failed (${res.status})`);
  return (data.images ?? []).filter((i) => /^https?:/.test(i.thumbnailUrl) && /^https?:/.test(i.link)).map(toResult);
}

/** Credits left on the account, or null when Serper doesn't say. Asking is free. */
export async function creditsLeft({ env, fetch }) {
  try {
    const res = await fetch(`${HOST}/account`, { headers: headers(env), signal: AbortSignal.timeout(10_000) });
    return res.ok ? ((await res.json()).balance ?? null) : null;
  } catch {
    return null;
  }
}

/** Asks for the account, which is free. Fails when the key doesn't work. */
export async function checkKey(key, { fetch = globalThis.fetch } = {}) {
  let res;
  try {
    res = await fetch(`${HOST}/account`, { headers: headers({ [envName]: key }), signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new SearchError('Could not reach Serper');
  }
  if (res.status === 401 || res.status === 403) throw new SearchError('Serper did not accept that key', 400);
  if (!res.ok) throw new SearchError(`Serper failed (${res.status})`);
}

function toResult(i) {
  return {
    id: `serper:${i.imageUrl ?? i.thumbnailUrl}`,
    title: i.title ?? '',
    thumbUrl: i.thumbnailUrl,
    imageUrl: i.imageUrl ?? i.thumbnailUrl,
    pageUrl: i.link,
    source: i.source || new URL(i.link).hostname,
    artist: null,
    license: null,
    width: i.imageWidth ?? null,
    height: i.imageHeight ?? null,
  };
}
