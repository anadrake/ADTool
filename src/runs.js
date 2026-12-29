import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadReference } from './references.js';
import { SearchError } from './search/index.js';

export const DEFAULT_LIMIT = 20;
export const COUNTS = [1, 2, 4, 8];
export const SHAPES = ['1:1', '3:4', '4:3', '9:16', '16:9'];
export const VIDEO_COUNTS = [1, 2, 4];
export const SIZES = ['1K', '2K', '4K'];
const LONGEST_PROMPT = 8000;

/**
 * Makes images and videos, keeps them with the recipe that made them, and tracks the month's spending.
 * The work happens here and not in the page, so closing the page never loses an image that was paid for.
 */
export function openRuns(folder, store, models, { env = process.env, fetch = globalThis.fetch, now = () => new Date() } = {}) {
  const runsFolder = join(folder, 'runs');
  const usagePath = join(folder, 'usage.json');
  const projects = new Map(); // project id: promise of its runs, newest first
  let usage; // { limit, months: { '2026-12': dollars } }
  let reserved = 0;
  let working = 0;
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
  const loadUsage = async () => (usage ??= await read(usagePath, { limit: DEFAULT_LIMIT, months: {} }));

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

  async function getUsage() {
    await loadUsage();
    return { spent: spent(), limit: usage.limit };
  }

  async function setLimit(limit) {
    if (!Number.isFinite(limit) || limit < 0 || limit > 1000) throw new SearchError('Choose a limit from $0 to $1,000', 400);
    await loadUsage();
    usage.limit = limit;
    await write(usagePath, usage);
    return getUsage();
  }

  /** Runs a small paid job, such as describing an image, and adds its cost to the month. */
  async function charge(job) {
    await loadUsage();
    if (spent() + reserved >= usage.limit) throw new SearchError(`You have reached your $${usage.limit} monthly limit. You can raise it in Settings`, 402);
    const answer = await job();
    usage.months[month()] = spent() + answer.cost;
    await write(usagePath, usage);
    return answer;
  }

  /** Starts a run and returns it straight away. Its images fill in as they finish. */
  async function start(projectId, request) {
    const model = models.get(request.model);
    const { prompt, count, shape, size, references = [], parent = null, note = '', boxes = null, seconds = null } = request;
    if (!model) throw new SearchError('Choose a model', 400);
    const key = env[model.envName];
    if (!key) throw new SearchError(`Connect ${model.label} first`, 400);
    if (typeof prompt !== 'string' || !prompt.trim()) throw new SearchError('Write a prompt first', 400);
    if (prompt.length > LONGEST_PROMPT) throw new SearchError('That prompt is too long', 400);
    const video = model.kind === 'video';
    if (video) checkVideo(model, { count, shape, size, seconds, references, parent });
    else if (!COUNTS.includes(count) || !SHAPES.includes(shape) || !SIZES.includes(size)) throw new SearchError('Choose a number, shape and size', 400);
    if (!video && model.sizes && !model.sizes.includes(size)) throw new SearchError(`${model.label} makes images up to ${model.sizes.at(-1)}`, 400);
    if (!Array.isArray(references) || references.length > model.maxReferences) throw new SearchError(`${model.label} takes up to ${model.maxReferences} images`, 400);

    const runs = await list(projectId);
    await loadUsage();
    const each = model.estimate({ size, seconds, references: references.length });
    if (spent() + reserved + each * count > usage.limit) {
      throw new SearchError(`This would pass your $${usage.limit} monthly limit. You can raise it in Settings`, 402);
    }
    reserved += each * count;

    const run = {
      id: randomUUID(), createdAt: now().getTime(), model: model.id, prompt, note, shape, size, references, parent,
      ...(video && { kind: 'video', seconds }),
      // What was on the canvas, so that it can be put back.
      ...(Array.isArray(boxes) && { boxes }),
      images: Array.from({ length: count }, () => ({ id: randomUUID(), status: 'working' })),
    };
    runs.unshift(run);
    const save = () => write(pathOf(projectId), runs);
    await save();
    working += 1;
    run.done = work({ run, model, key, each, save }).finally(() => { working -= 1; });
    // The promise is for tests. It is left out of what is saved and sent.
    Object.defineProperty(run, 'done', { enumerable: false });
    return run;
  }

  async function work({ run, model, key, each, save }) {
    const loaded = await Promise.all(run.references.map((r) => loadReference(r, store, { fetch })));
    const missing = loaded.filter((r) => !r).length;
    if (missing) run.missing = missing;
    // An edit without its picture would make something unrelated.
    const stop = run.parent && !loaded[0] ? 'The image to change could not be read' : missing && missing === loaded.length ? 'None of the reference images could be read' : null;

    await Promise.all(run.images.map(async (image) => {
      try {
        if (stop) throw new SearchError(stop);
        const make = model.makeVideo ?? model.makeImage;
        const { bytes, cost } = await make({ prompt: run.prompt, references: loaded.filter(Boolean), shape: run.shape, size: run.size, seconds: run.seconds, edit: Boolean(run.parent) }, key, { fetch });
        usage.months[month()] = spent() + cost;
        const { url } = await store.addFile(bytes);
        Object.assign(image, { status: 'done', url, cost });
      } catch (err) {
        if (!(err instanceof SearchError)) console.error(err);
        Object.assign(image, { status: 'failed', error: err instanceof SearchError ? err.message : 'Something went wrong' });
      }
      reserved -= each;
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

  return { list, setPoster, copy, bringBack, start, charge, getUsage, setLimit, isWorking };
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
