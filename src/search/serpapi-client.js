import { SearchError } from './http.js';

const HOST = 'https://serpapi.com';

export const isConfigured = (env) => Boolean(env.SERPAPI_KEY);

export function runSearch(params, { env, fetch }) {
  return call(`${HOST}/search.json?${new URLSearchParams({ ...params, api_key: env.SERPAPI_KEY })}`, {}, fetch);
}

/** How many searches the account has left. Asking is free. The answer also holds private account details, so only the counts leave here. */
export async function searchesLeft({ env, fetch }) {
  const data = await call(`${HOST}/account.json?${new URLSearchParams({ api_key: env.SERPAPI_KEY })}`, {}, fetch);
  return { left: data.total_searches_left ?? null, perMonth: data.searches_per_month ?? null };
}

/** Uploads a picture for a Google Lens search. The returned id works for 10 minutes. */
export async function uploadImage(image, { env, fetch }) {
  const body = new FormData();
  body.set('image', new Blob([image], { type: 'image/jpeg' }), 'image.jpg');
  body.set('api_key', env.SERPAPI_KEY);
  const data = await call(`${HOST}/image`, { method: 'POST', body }, fetch);
  if (!data.image_id) throw new SearchError('SerpApi could not use this image');
  return data.image_id;
}

async function call(url, init, fetch) {
  let res;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(45_000) });
  } catch {
    // The original error can contain the URL, and the URL contains the key.
    throw new SearchError('Could not reach SerpApi');
  }
  if (res.status === 401) throw new SearchError('SerpApi rejected the API key', 401);
  if (res.status === 429) throw new SearchError('SerpApi search limit reached', 429);

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new SearchError(`SerpApi failed (${res.status})`);
  // SerpApi reports "no results" through the error field on a successful response.
  if (data.error && !/hasn't returned any results/i.test(data.error)) {
    throw new SearchError('SerpApi could not run this search');
  }
  return data;
}
