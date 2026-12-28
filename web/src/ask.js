/** Asks the app's server. The online version has its own ask.js (in web/demo), which answers in the page. */
export async function ask(url, options) {
  const res = await fetch(url, options);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error ?? 'Something went wrong'), { status: res.status });
  return body;
}

/** The server sends the backup itself, so the link is enough. */
export const saveBackup = undefined;
/** Comparing pictures needs a download the first time. */
export const LIKE_WAIT = 'Looking for images like yours. The first time takes a minute or two…';
export const KEPT = 'Keys are saved only on this computer.';
