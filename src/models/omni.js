import { moneyTrouble } from '../accounts.js';
import { SearchError } from '../search/index.js';
import { envName as googleKey, keyPage as googlePage } from './google.js';
import { call } from './http.js';

const API = 'https://generativelanguage.googleapis.com/v1beta';
const MODEL = 'gemini-omni-1.2-flash';

export const id = 'omni';
export const kind = 'video';
export const label = 'Gemini Omni';
export const envName = googleKey;
export const keyPage = googlePage;
// From https://aistudio.google.com/docs/omni (read December 2026).
export const maxReferences = 6;
/** Moving references are at most 3 seconds each. Longer results take only one. */
export const maxVideos = (seconds) => (seconds > 10 ? 1 : 3);
export const edits = true;
export const shapes = ['16:9', '9:16'];
export const lengths = [3, 5, 8, 10, 15];
// Dollars a second, with sound, from https://aistudio.google.com/docs/pricing.
export const prices = { '720p': 0.0695, '1080p': 0.1043, '4K': 0.2085 };
export const sizes = Object.keys(prices);

export const estimate = ({ size, seconds }) => prices[size] * seconds;

const reasons = {
  403: 'Google won’t let this key make videos',
  404: 'This key can’t use Gemini Omni',
  429: 'Google says a limit is reached. Check billing and the spend cap in AI Studio',
};

/** Looks the model up, which is free, to see whether the key works. */
export async function checkKey(key, { fetch = globalThis.fetch } = {}) {
  await call('Google', `${API}/models/${MODEL}`, { fetch, reasons, headers: { 'x-goog-api-key': key } });
}

/**
 * Makes one video. It takes minutes, so Google works on it in the background and is asked now and then.
 * That only works when Google keeps the job, so it is deleted there as soon as the video is here.
 * @param {{ prompt: string, references?: { type: string, bytes: Buffer }[], shape: string, size: string, seconds: number, edit?: boolean }} request
 * @returns {Promise<{ bytes: Buffer, cost: number }>} cost in dollars, from Google's price list
 */
export async function makeVideo({ prompt, references = [], shape, size, seconds, edit }, key, { fetch = globalThis.fetch, every = 5000 } = {}) {
  const headers = { 'x-goog-api-key': key, 'Content-Type': 'application/json' };
  const isVideo = (r) => r.type.startsWith('video/');
  // The prompt counts images and videos separately, each in this order.
  const media = [...references.filter((r) => !isVideo(r)), ...references.filter(isVideo)];
  const started = await call('Google', `${API}/interactions`, {
    fetch,
    reasons,
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: MODEL,
      background: true,
      store: true,
      input: [
        ...media.map((r) => ({ type: isVideo(r) ? 'video' : 'image', mime_type: r.type, ...(r.url ? { uri: r.url } : { data: r.bytes.toString('base64') }) })),
        { type: 'text', text: prompt },
      ],
      // Without this, Google may take a lone reference video for one to change, or two pictures for a first and last frame.
      ...(media.length && { generation_config: { video_config: { task: edit ? 'edit' : 'reference_to_video' } } }),
      // A changed video keeps its own shape and length.
      response_format: { type: 'video', resolution: size === '4K' ? '4k' : size, ...(!edit && { aspect_ratio: shape, duration: `${seconds}s` }) },
    }),
  });
  const job = `${API}/interactions/${started?.id}`;
  try {
    const done = await waitFor(started, () => call('Google', job, { fetch, reasons, headers }), { every, busy: ['in_progress', 'queued'] });
    const parts = (done.steps ?? []).filter((s) => s.type === 'model_output').flatMap((s) => s.content ?? []);
    const video = parts.find((p) => p.type === 'video');
    if (!video) {
      const { message, code } = done.errors?.[0] ?? done.error ?? {};
      const money = moneyTrouble('Google', Number(code) === 402 ? 402 : 429, { message });
      if (money) throw money;
      const why = parts.find((p) => p.text)?.text ?? message;
      // Google's own words matter most here, so all but the media goes to the log.
      if (!why) console.error('Gemini Omni sent no video:', JSON.stringify(done, (name, value) => (name === 'data' ? '…' : value)).slice(0, 4000));
      throw new SearchError(why ?? `Google sent no video back (${code ?? done.status}). It may have refused the prompt or a reference`);
    }
    const bytes = video.data ? Buffer.from(video.data, 'base64') : await download('Google', video.uri, { fetch, headers: { 'x-goog-api-key': key } });
    return { bytes, cost: estimate({ size, seconds }) };
  } finally {
    if (started?.id) await fetch(job, { method: 'DELETE', headers }).catch(() => {});
  }
}

const LONGEST_WAIT = 20 * 60_000;

/** Asks for a job until it is no longer busy. A few failed questions in a row don't end it, because the video is already being paid for. */
export async function waitFor(first, ask, { every, busy }) {
  let job = first;
  let failed = 0;
  for (const start = Date.now(); busy.includes(job?.status);) {
    if (Date.now() - start > LONGEST_WAIT) throw new SearchError('The video took too long');
    await new Promise((done) => { setTimeout(done, every); });
    try {
      job = await ask();
      failed = 0;
    } catch (err) {
      failed += 1;
      if (failed > 5) throw err;
    }
  }
  return job;
}

export async function download(service, url, { fetch, headers }) {
  for (let turn = 0; ; turn += 1) {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(240_000) }).catch(() => null);
    if (res?.ok) return Buffer.from(await res.arrayBuffer());
    if (turn === 3) throw new SearchError(`The video could not be downloaded from ${service}`);
    await new Promise((done) => { setTimeout(done, 1000 * turn); });
  }
}
