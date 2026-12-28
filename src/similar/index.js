import { loadReference } from '../references.js';
import { NEEDS_KEY, searchImages, SearchError } from '../search/index.js';
import { rank } from './rank.js';
import { creditsLeft, envName, findImages } from './serper.js';
import { MATCHES, sharedStyle, styleWords } from './words.js';

const SEARCHES = 10; // Per click. Each brings ten images for one Serper credit.
const PER_TERM = 24; // Museum pictures to compare for each search term.
const SHOW = 60;
const GROUP = 8; // Images to look at when describing a group. More would cost more and say the same.
// Museum scans of one print vary more than web copies do, and museums always answer, however far off.
const MUSEUM_LIMITS = { copy: 0.75, least: 0.75 };

/**
 * "More Like This": describes an image's style in words, searches for those words, and sorts what comes back
 * by how close it looks. The web and the museums are asked separately, because museums are much slower.
 */
export function openSimilar({ look, store, charge, env = process.env, fetch = globalThis.fetch }) {
  const deps = { env, fetch };
  // Answers are kept while the app runs, so asking again is free.
  const kept = new Map();
  function once(key, work) {
    const id = JSON.stringify(key);
    if (!kept.has(id)) {
      const pending = work();
      kept.set(id, pending);
      pending.catch(() => kept.delete(id));
    }
    return kept.get(id);
  }

  const begin = (image, match, words) => once(['begin', image.thumbUrl, match, words], async () => {
    const copy = await loadReference(image, store, { fetch, smallFirst: true });
    if (!copy) throw new SearchError('That image could not be read, so there is nothing to compare with');
    const [style, target] = await Promise.all([
      once(['words', image.thumbUrl, match, words], () => charge(() => styleWords(copy, match, words, deps))),
      look(copy),
    ]);
    return { style, target };
  });

  // One batch at a time, so the first to arrive isn't slowed down by the next.
  let queue = Promise.resolve();
  async function sort(images, target, limits, patience) {
    const files = new Map();
    await each(images, 24, async (image) => {
      const file = await loadReference({ thumbUrl: image.thumbUrl, imageUrl: image.thumbUrl }, store, { fetch, smallFirst: true, patience });
      if (file) files.set(image, file);
    });
    const sorted = queue.then(async () => {
      const seen = [];
      for (const [image, file] of files) {
        const numbers = await look(file).catch(() => null);
        if (numbers) seen.push({ ...image, look: numbers });
      }
      return rank(seen, target, limits).map(({ look: _, ...image }) => image);
    });
    queue = sorted.catch(() => {});
    return sorted;
  }

  function check(image, match = ['style']) {
    if (!Array.isArray(match) || !match.length || !match.every((m) => Object.hasOwn(MATCHES, m))) throw new SearchError('Choose what should match', 400);
    if (typeof image?.thumbUrl !== 'string' || typeof image?.imageUrl !== 'string') throw new SearchError('Choose an image first', 400);
    if (!env.GEMINI_API_KEY) throw new SearchError('More Like This needs Nano Banana connected. Add the key in Settings', NEEDS_KEY);
  }

  async function web({ image, match = ['style'], words = '', sites = [], page = 0 }) {
    check(image, match);
    if (!env[envName]) throw new SearchError('More Like This needs a Serper key. Add yours in Settings', NEEDS_KEY);
    const { results, hasMore } = await once(['web', image.thumbUrl, match, words, sites, page], async () => {
      const { style, target } = await begin(image, match, words);
      const found = await Promise.allSettled(plan(style.web, sites, page).map((job) => findImages(job, deps)));
      const ok = found.filter((f) => f.status === 'fulfilled').map((f) => f.value);
      if (!ok.length) throw found[0]?.reason ?? new SearchError('Google could not describe that image');
      const images = unique(ok.flat());
      return { results: await sort(images, target), hasMore: images.length >= 20 };
    });
    return { results, hasMore, credits: await creditsLeft(deps) };
  }

  /** What the images of a group have in common. */
  async function style({ images }) {
    if (!Array.isArray(images) || images.length < 2) throw new SearchError('Choose two or more images', 400);
    const some = images.slice(0, GROUP);
    some.forEach((image) => check(image));
    return once(['style', ...some.map((i) => i.thumbUrl).sort()], async () => {
      const copies = (await Promise.all(some.map((i) => loadReference(i, store, { fetch, smallFirst: true })))).filter(Boolean);
      if (copies.length < 2) throw new SearchError('Those images could not be read');
      const { style: shared } = await charge(() => sharedStyle(copies, deps));
      return { style: shared };
    });
  }

  async function museums({ image, match = ['style'], words = '', page = 0 }) {
    check(image, match);
    return once(['museums', image.thumbUrl, match, words, page], async () => {
      const { style, target } = await begin(image, match, words);
      const found = await Promise.allSettled(style.museum.map((query) => searchImages({ query, provider: 'museums', page }, deps)));
      const ok = found.filter((f) => f.status === 'fulfilled').map((f) => f.value);
      if (!ok.length) throw found[0]?.reason ?? new SearchError('Google could not describe that image');
      const images = unique(ok.flatMap((r) => r.results.slice(0, PER_TERM)));
      return { results: (await sort(images, target, MUSEUM_LIMITS, 6_000)).slice(0, SHOW), hasMore: ok.some((r) => r.hasMore) };
    });
  }

  return { web, museums, style };
}

/** Shares a click's searches over the phrases and the chosen sites, so choosing more sites doesn't cost more. */
export function plan(phrases, sites, page) {
  const counts = new Map();
  return Array.from({ length: phrases.length ? SEARCHES : 0 }, (_, i) => {
    const query = phrases[i % phrases.length];
    // The extra step on the second round gives a phrase another site than the first time.
    const site = sites[(i + Math.floor(i / phrases.length)) % sites.length] ?? '';
    const key = `${query} ${site}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return { query, site, page: page * 2 + counts.get(key) };
  });
}

const unique = (images) => [...new Map(images.map((i) => [i.id, i])).values()];

async function each(list, atOnce, work) {
  let next = 0;
  await Promise.all(Array.from({ length: atOnce }, async () => {
    while (next < list.length) await work(list[next++]);
  }));
}
