/** Asks the app's server. The online version has its own ask.js (in web/demo), which answers in the page. */
export async function ask(url, options) {
  const res = await fetch(url, options);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error ?? 'Something went wrong'), { status: res.status, out: body.out });
  return body;
}

/** The server sends the backup itself, so the link is enough. */
export const saveBackup = undefined;
/** Comparing pictures needs a download the first time. */
export const LIKE_WAIT = 'Looking for images like yours. The first time takes a minute or two…';
export const UPSCALE_WAIT = 'Upscaling your image…';
export const KEPT = 'Keys are saved only on this computer.';

// These places let a page show their videos but not read them, so the server passes them on.
const THROUGH = /^https:\/\/([\w-]+\.)*(archive\.org|pexels\.com)\//;
/** An address of a video that the page may read. */
export const readable = (src) => (THROUGH.test(src) ? `/far?url=${encodeURIComponent(src)}` : src);
