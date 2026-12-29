import { moneyTrouble } from '../accounts.js';
import { SearchError } from '../search/index.js';

/** A reference as an address: the picture itself, or where the service can find it. */
export const addressOf = ({ type, bytes, url }) => url ?? `data:${type};base64,${bytes.toString('base64')}`;

/** Calls a model service and turns its failures into messages that are safe to show. */
export async function call(service, url, { fetch, reasons = {}, ...options }) {
  let res;
  try {
    res = await fetch(url, { ...options, signal: AbortSignal.timeout(300_000) });
  } catch {
    throw new SearchError(`Could not reach ${service}`);
  }
  const body = await res.json().catch(() => null);
  if (res.ok) return body;

  const { message = '', code = '' } = body?.error ?? {};
  const money = moneyTrouble(service, res.status, body?.error);
  if (money) throw money;
  // Some services answer a wrong key with a 400, and may repeat part of the key, so that text is never passed on.
  if (res.status === 401 || code === 'invalid_api_key' || /api key/i.test(message)) {
    throw new SearchError(`${service} did not accept that key. A new key can take a minute to work`, 400);
  }
  const reason = reasons[code] ?? reasons[res.status] ?? `${service} answered with an error (${res.status})`;
  throw new SearchError(message ? `${reason}: ${message}` : reason);
}
