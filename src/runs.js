import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { accountOf, accounts } from './accounts.js';
import { loadReference } from './references.js';
import { SearchError } from './search/index.js';
import { VARIANCES, varied } from './variance.js';

export const COUNTS = [1, 2, 4, 8];
export const SHAPES = ['1:1', '3:4', '4:3', '9:16', '16:9'];
export const VIDEO_COUNTS = [1, 2, 4];
export const SIZES = ['1K', '2K', '4K'];
const LONGEST_PROMPT = 8000;
const LARGEST_FILE = 60_000_000;

/**
 * Makes images and videos, keeps them with the recipe that made them, and tracks what is spent and what is left.
 * The work happens here and not in the page, so closing the page never loses an image that was paid for.
 */
export function openRuns(folder, store, models, { env = process.env, fetch = globalThis.fetch, now = () => new Date(), upscaler = null } = {}) {
  const runsFolder = join(folder, 'runs');
  const usagePath = join(folder, 'usage.json');
  const projects = new Map(); // project id: promise of its runs, newest first
  // months: { '2026-12': dollars }, credit: { google: { left, out, capped } }
  // Google and OpenAI don't tell an app what is left, so that is typed in once and counted down from here.
  let usage;
  const seen = new Map(); // account: what the service itself says, for those that do
  let working = 0;
  let upscaling = Promise.resolve();
  let writing = Promise.resolve();

  // One write at a time, each beside the old copy and then swapped in.
  function write(path, data) {
    const text = JSON.stringify(data);
    writing = writing.catch(() => {}).then(async () => {
      await mkdir(runsFolder, { recursive: true });
      await writeFile(`${path}.tmp`, text);
      await rename(`${path}.tmp`, path);
    });
    return writing;
  }

  async function read(path, fallback) {
    try {
      return JSON.parse(await readFile(path, 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') return fallback;
      throw err;
    }
  }

  const pathOf = (projectId) => join(runsFolder, `${projectId}.json`);
  const month = () => now().toISOString().slice(0, 7);
  const spent = () => usage.months[month()] ?? 0;
  const loadUsage = async () => (usage ??= await read(usagePath, { months: {} }));

  function list(projectId) {
    if (!/^[a-z0-9-]{8,64}$/i.test(projectId)) throw new SearchError('Unknown project', 404);
    if (!projects.has(projectId)) {
      const loading = read(pathOf(projectId), []).then((runs) => {
        // Nothing can still be running when the app has only just started.
        for (const image of runs.flatMap((r) => r.images)) {
          if (image.status === 'working') Object.assign(image, { status: 'failed', error: 'The app was closed before this one finished' });
        }
        return runs;
      });
      projects.set(projectId, loading);
      loading.catch(() => projects.delete(projectId));
    }
    return projects.get(projectId);
  }

  /** Gives a copied project the finished images of the first one. This spends nothing. */
  async function copy(from, to) {
    const done = structuredClone(await list(from))
      .map((run) => ({ ...run, images: run.images.filter((i) => i.status !== 'working') }))
      .filter((run) => run.images.length);
    projects.set(to, Promise.resolve(done));
    await write(pathOf(to), done);
  }

  /** Brings the results of a project back from a backup, unless there are some already. */
  async function bringBack(projectId, saved) {
    if ((await list(projectId)).length) return;
    projects.set(projectId, Promise.resolve(saved));
    await write(pathOf(projectId), saved);
  }

  const creditOf = (id) => ((usage.credit ??= {})[id] ??= {});

  /** What was spent this month, and what is left at each service that has a key. */
  async function getUsage() {
    await loadUsage();
    const connected = Object.entries(accounts).filter(([, a]) => !a.unit && env[a.envName]);
    const credit = await Promise.all(connected.map(async ([id, { label, page, read: ask, envName }]) => {
      const live = ask && await reread(id, () => ask(env[envName], { fetch }));
      const { left = null, out = false, capped = false } = usage.credit?.[id] ?? {};
      return [id, { label, page, left, out, capped, ...live, live: Boolean(live) }];
    }));
    return { spent: spent(), credit: Object.fromEntries(credit) };
  }

  /** The page asks often while something is being made, so the service is asked once a minute, and again after a payment. */
  function reread(id, ask) {
    const key = env[accounts[id].envName];
    const last = seen.get(id);
    if (last?.key === key && now() - last.at < 60_000) return last.answer;
    const answer = ask().catch(() => null);
    seen.set(id, { key, at: now().getTime(), answer });
    return answer;
  }

  /** Sets what is left at a service, as its billing page says. Without an amount it is forgotten. */
  async function setCredit(id, { left = null } = {}) {
    if (!Object.hasOwn(accounts, id) || accounts[id].unit) throw new SearchError('Unknown service', 404);
    if (left !== null && !(Number.isFinite(left) && left >= 0 && left <= 100_000)) throw new SearchError('Type an amount in dollars, such as 10', 400);
    await loadUsage();
    (usage.credit ??= {})[id] = left === null ? {} : { left };
    await write(usagePath, usage);
    return getUsage();
  }

  /** Counts a payment. The service took it, so it isn't out of credit. */
  function pay(id, cost) {
    usage.months[month()] = spent() + cost;
    if (!id) return;
    const credit = creditOf(id);
    // Below zero is kept, because Google does the same and takes it off the next top-up.
    if (Number.isFinite(credit.left)) credit.left -= cost;
    delete credit.out;
    delete credit.capped;
    seen.delete(id);
  }

  /** Remembers that a service refused because of money, until it works again or a new amount is typed in. */
  function noteRefusal(err) {
    if (!err.out || accounts[err.out].unit) return;
    const credit = creditOf(err.out);
    Object.assign(credit, { out: true, capped: Boolean(err.capped) });
    if (!err.capped && credit.left > 0) credit.left = 0;
    seen.delete(err.out);
  }

  /** Runs a small paid job on the Google key, such as describing an image, and counts its cost. */
  async function charge(job) {
    await loadUsage();
    try {
      const answer = await job();
      pay('google', answer.cost);
      return answer;
    } catch (err) {
      noteRefusal(err);
      throw err;
    } finally {
      await write(usagePath, usage);
    }
  }

  /** Starts a run and returns it straight away. Its images fill in as they finish. */
  async function start(projectId, request) {
    const model = models.get(request.model);
    const { prompt, count, shape, size, references = [], parent = null, note = '', boxes = null, seconds = null, variance = 'medium' } = request;
    if (!model) throw new SearchError('Choose a model', 400);
    const key = env[model.envName];
    if (!key) throw new SearchError(`Connect ${model.label} first`, 400);
    if (typeof prompt !== 'string' || !prompt.trim()) throw new SearchError('Write a prompt first', 400);
    if (prompt.length > LONGEST_PROMPT) throw new SearchError('That prompt is too long', 400);
    const video = model.kind === 'video';
    if (video) checkVideo(model, { count, shape, size, seconds, references, parent });
    else if (!COUNTS.includes(count) || !SHAPES.includes(shape) || !SIZES.includes(size)) throw new SearchError('Choose a number, shape and size', 400);
    if (!video && model.sizes && !model.sizes.includes(size)) throw new SearchError(`${model.label} makes images up to ${model.sizes.at(-1)}`, 400);
    if (!VARIANCES.includes(variance)) throw new SearchError('Choose how much to vary', 400);
    if (!Array.isArray(references) || references.length > model.maxReferences) throw new SearchError(`${model.label} takes up to ${model.maxReferences} images`, 400);

    const runs = await list(projectId);
    await loadUsage();

    const run = {
      id: randomUUID(), createdAt: now().getTime(), model: model.id, prompt, note, shape, size, variance, references, parent,
      ...(video && { kind: 'video', seconds }),
      // What was on the canvas, so that it can be put back.
      ...(Array.isArray(boxes) && { boxes }),
      images: Array.from({ length: count }, () => ({ id: randomUUID(), status: 'working' })),
    };
    return begin(projectId, runs, run, (save) => work({ run, model, key, save }));
  }

  async function begin(projectId, runs, run, job) {
    runs.unshift(run);
    const save = () => write(pathOf(projectId), runs);
    await save();
    working += 1;
    run.done = job(save).finally(() => { working -= 1; });
    // The promise is for tests. It is left out of what is saved and sent.
    Object.defineProperty(run, 'done', { enumerable: false });
    return run;
  }

  /** Makes a finished image larger and sharper, without a service and for free. It becomes a new version of that image. */
  async function upscale(projectId, imageId) {
    const runs = await list(projectId);
    const from = runs.find((r) => r.images.some((i) => i.id === imageId));
    const source = from?.images.find((i) => i.id === imageId);
    if (source?.status !== 'done') throw new SearchError('Not found', 404);
    if (from.kind === 'video') throw new SearchError('Only images can be upscaled', 400);
    if (from.size === '4K') throw new SearchError('This image is 4K already', 400);
    const image = { id: randomUUID(), status: 'working' };
    const run = {
      id: randomUUID(), createdAt: now().getTime(), model: from.model, prompt: from.prompt, note: 'Upscaled to 4K', shape: from.shape, size: '4K',
      upscaledFrom: from.size, // Changes to this image are made in that size again.
      references: [], parent: imageId, images: [image],
    };
    return begin(projectId, runs, run, async (save) => {
      // One at a time, because each uses the whole computer.
      upscaling = upscaling.then(async () => {
        try {
          const picture = await loadReference({ imageUrl: source.url, thumbUrl: source.url }, store, { fetch, maxBytes: LARGEST_FILE, byAddress: false });
          if (!picture) throw new SearchError('The image to upscale could not be read');
          const { url } = await store.addFile(await upscaler(picture.bytes));
          Object.assign(image, { status: 'done', url, thumb: source.url, cost: 0 });
        } catch (err) {
          if (!(err instanceof SearchError)) console.error(err);
          Object.assign(image, { status: 'failed', error: err instanceof SearchError ? err.message : 'Something went wrong' });
        }
        await save().catch((err) => console.error(err));
      });
      await upscaling;
    });
  }

  async function work({ run, model, key, save }) {
    const loaded = await Promise.all(run.references.map((r) => loadReference(r, store, { fetch })));
    const missing = loaded.filter((r) => !r).length;
    if (missing) run.missing = missing;
    // An edit without its picture would make something unrelated.
    const stop = run.parent && !loaded[0] ? 'The image to change could not be read' : missing && missing === loaded.length ? 'None of the reference images could be read' : null;

    const from = Math.floor(Math.random() * 8);
    await Promise.all(run.images.map(async (image, i) => {
      try {
        if (stop) throw new SearchError(stop);
        const make = model.makeVideo ?? model.makeImage;
        const { bytes, cost } = await make({ prompt: run.parent ? run.prompt : varied(run.prompt, run.variance, i, from), references: loaded.filter(Boolean), shape: run.shape, size: run.size, seconds: run.seconds, edit: Boolean(run.parent) }, key, { fetch });
        pay(accountOf(model.envName), cost);
        const { url } = await store.addFile(bytes);
        Object.assign(image, { status: 'done', url, cost });
      } catch (err) {
        if (!(err instanceof SearchError)) console.error(err);
        noteRefusal(err);
        Object.assign(image, { status: 'failed', error: err instanceof SearchError ? err.message : 'Something went wrong', ...(err.out && { out: err.out }) });
      }
      await Promise.all([save(), write(usagePath, usage)]).catch((err) => console.error(err));
    }));
  }

  /** Keeps a still picture of a finished video, for the places that show it small. The page makes it. */
  async function setPoster(projectId, imageId, poster) {
    const runs = await list(projectId);
    const image = runs.flatMap((r) => r.images).find((i) => i.id === imageId);
    if (!image || !/^\/files\/[a-f0-9]{64}\.(jpg|png|webp)$/.test(poster)) throw new SearchError('Not found', 404);
    image.poster = poster;
    await write(pathOf(projectId), runs);
  }

  /** Whether images are being made right now. */
  const isWorking = () => working > 0;

  return { list, setPoster, copy, bringBack, start, upscale, charge, getUsage, setCredit, isWorking };
}

function checkVideo(model, { count, shape, size, seconds, references, parent }) {
  if (!VIDEO_COUNTS.includes(count) || !model.shapes.includes(shape) || !model.sizes.includes(size) || !model.lengths.includes(seconds)) {
    // A video that is changed keeps its own settings, which may come from another model.
    throw new SearchError(parent ? `${model.label} can’t make a video in this shape, size and length` : 'Choose a number, shape, size and length', 400);
  }
  if (parent && !model.edits) throw new SearchError(`${model.label} can’t change a finished video. Choose Gemini Omni for that`, 400);
  const moving = Array.isArray(references) ? references.filter((r) => r.video).length : 0;
  if (moving > model.maxVideos(seconds)) throw new SearchError(`${model.label} takes up to ${model.maxVideos(seconds)} videos for this length`, 400);
}
