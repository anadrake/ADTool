/** The status of an answer that can't come until a key is added. */
export const NEEDS_KEY = 428;

/** An error whose message is safe to show the person searching. */
export class SearchError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

export async function getJson(label, url, { fetch, headers, timeout = 15_000 }) {
  const signal = AbortSignal.timeout(timeout);
  const ask = () => fetch(url, { headers, signal });
  // Museums sometimes drop a request, so a failed one gets a second try.
  const res = await ask().catch(async () => {
    await new Promise((done) => { setTimeout(done, signal.aborted ? 0 : 400); });
    return ask();
  }).catch(() => {
    throw new SearchError(`Could not reach ${label}`);
  });
  if (!res.ok) throw new SearchError(`${label} search failed (${res.status})`);
  try {
    return await res.json();
  } catch {
    throw new SearchError(`${label} sent an unreadable answer`);
  }
}

/**
 * For museums whose search returns only ids: loads each record, a few at a time.
 * Records that fail are left out. If every one fails, the search fails.
 */
export async function loadRecords(ids, load, concurrency = 12) {
  const records = new Array(ids.length).fill(null);
  let next = 0;
  let lastError;
  const worker = async () => {
    while (next < ids.length) {
      const i = next++;
      try {
        records[i] = await load(ids[i]);
      } catch (err) {
        lastError = err;
      }
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  const loaded = records.filter(Boolean);
  if (ids.length && !loaded.length && lastError) throw lastError;
  return loaded;
}
