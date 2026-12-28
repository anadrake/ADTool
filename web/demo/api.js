// Stands in for ../src/api.js in the demo, which has no server. Searches and results were saved ahead of time,
// and projects stay in the visitor's own browser. Nothing here can reach a paid service or take a key.
import { LIKE_COST, SOURCES, SPARE_COST } from '../src/api.js';
import { styleKey } from '../src/project.js';
import library from './library.json';

export { LIKE_COST, SOURCES, SPARE_COST };
export const BACKUP = null;
export const bringBackup = async () => ({});
export const lockedSources = () => ({ ids: [] });

const BASE = import.meta.env.BASE_URL;
const STORE = 'adtool-demo';
const RESULTS = 12;
const PAGE = 14;
const COST = 0.04;
const uid = () => crypto.randomUUID();
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });

const { topics } = library;
export const EXAMPLES = topics.map((t) => t.name);

function picture(id) {
  const { file, ...image } = library.images[id];
  return { ...image, thumbUrl: BASE + file, imageUrl: BASE + file };
}
const resultUrl = (n) => `${BASE}results/create-${(n % RESULTS) + 1}.webp`;

let data = read() ?? start();

function read() {
  try {
    return JSON.parse(localStorage.getItem(STORE));
  } catch {
    return null;
  }
}
function keep() {
  try {
    localStorage.setItem(STORE, JSON.stringify(data));
  } catch {
    // The browser's storage is full or off. The demo still works until the page is closed.
  }
}

/** The projects a visitor finds on the first visit. */
function start() {
  const box = (x, y, topic, picks) => {
    const images = picks.map((n) => picture(topics[topic].images[n]));
    const made = { id: uid(), x, y, name: topics[topic].name, images };
    return images.length > 1 ? { ...made, style: { of: styleKey(made), text: topics[topic].style } } : made;
  };
  const words = (x, y, text) => ({ id: uid(), x, y, name: 'Prompt', text });
  const project = (days, name, topic, boxes) => {
    const at = Date.now() - days * 86_400_000;
    const { name: query, images } = topics[topic];
    const sources = ['museums', 'pinterest'];
    const search = { id: uid(), query, ran: query, hasRun: true, sources, ranSources: sources, page: 0, more: [], missing: [], results: images.map(picture), gone: [], into: null };
    return { id: uid(), name, createdAt: at, updatedAt: at, searches: [search], boxes, settings: { model: 'google', count: 4, shape: '1:1', size: '1K' } };
  };
  const note = 'A poster with the word Create in the center, with bold flowers around it';
  const all = [
    project(0, 'Create poster', 2, [box(0, 0, 2, [1, 5, 6]), box(328, 0, 1, [4, 7, 2]), words(0, 262, note)]),
    project(1, 'Tea packaging', 0, [box(0, 0, 0, [3, 0, 10]), box(328, 0, 3, [1, 5, 9]), words(0, 262, 'A label for green tea, calm and simple')]),
    project(4, 'Theater season', 4, [box(0, 0, 4, [0, 3, 5]), box(328, 0, 5, [2])]),
    project(9, 'Textile ideas', 3, [box(0, 0, 3, [21, 0, 2]), box(328, 0, 3, [4])]),
  ];
  const run = {
    id: uid(), createdAt: Date.now() - 3_600_000, model: 'google', prompt: note, note, shape: '1:1', size: '1K', parent: null,
    references: all[0].boxes.flatMap((b) => b.images ?? []), images: [0, 1, 2, 3].map((n) => ({ id: uid(), status: 'done', url: resultUrl(n) })),
  };
  return { projects: Object.fromEntries(all.map((p) => [p.id, p])), deleted: {}, runs: { [all[0].id]: [run] }, made: 4, usage: { spent: 3.42, limit: 20 }, left: 212 };
}

function find(id) {
  const project = data.projects[id];
  if (!project) throw Object.assign(new Error('That project is not in this demo'), { status: 404 });
  return project;
}

export const listProjects = async () => Object.values(data.projects).sort((a, b) => b.updatedAt - a.updatedAt).map((p) => ({
  id: p.id, name: p.name, updatedAt: p.updatedAt, note: '', pictures: p.boxes.flatMap((b) => b.images ?? []).slice(0, 3).map((i) => i.thumbUrl),
}));
export const loadProject = async (id) => structuredClone(find(id));
export async function saveProject(project) {
  data.projects[project.id] = structuredClone(project);
  keep();
}
export async function copyProject(id) {
  const project = structuredClone(find(id));
  const twin = { ...project, id: uid(), name: `${project.name} copy`, createdAt: Date.now(), updatedAt: Date.now() };
  data.projects[twin.id] = twin;
  data.runs[twin.id] = structuredClone(data.runs[id] ?? []);
  keep();
  return { id: twin.id };
}
export async function deleteProject(id) {
  data.deleted[id] = find(id);
  delete data.projects[id];
  keep();
}
export async function restoreProject(id) {
  data.projects[id] = data.deleted[id];
  delete data.deleted[id];
  keep();
}

/** What a visitor finds in the Library, until they save something of their own. */
function shelf() {
  const kept = (days, box) => ({ id: uid(), savedAt: Date.now() - days * 86_400_000, box });
  const group = (topic, picks) => {
    const made = { name: topics[topic].name, images: picks.map((n) => picture(topics[topic].images[n])) };
    return { ...made, style: { of: styleKey(made), text: topics[topic].style } };
  };
  return [
    kept(0, group(2, [1, 5, 6])), kept(1, { name: 'Prompt', text: 'White lily in full bloom, seen at night from slightly below' }), kept(1, group(0, [3, 0, 10])),
    kept(2, { name: 'Sketch', follow: 'loosely', ink: 'M40 280L150 276L260 282L440 278M170 276L172 190L168 120M170 200L130 170L112 178L136 206L170 212M170 160L210 128L230 136L208 164L170 176M168 120L140 84L150 60L170 78L190 58L200 84L168 120M340 110L352 86L378 80L400 96L402 124L382 144L356 140L340 110' }),
    kept(3, { name: 'Prompt', text: 'A giant moth crossing the full moon' }), kept(4, group(4, [0, 3, 5])), kept(5, { name: 'Added Image', images: [picture(topics[5].images[2])] }),
  ];
}
export async function listLibrary() {
  data.library ??= shelf();
  keep();
  return structuredClone(data.library);
}
export async function saveToLibrary({ box, id = uid(), savedAt = Date.now() }) {
  const item = { id, savedAt, box: structuredClone(box) };
  data.library = [item, ...data.library.filter((i) => i.id !== id)].sort((a, b) => b.savedAt - a.savedAt);
  keep();
  return item;
}
export async function removeFromLibrary(id) {
  data.library = data.library.filter((i) => i.id !== id);
  keep();
}

export const searchesLeft = async () => ({ left: data.left });
export const getUsage = async () => ({ ...data.usage });
export async function setLimit(limit) {
  data.usage.limit = Math.max(0, limit);
  keep();
  return getUsage();
}
// Both show as connected, so the demo never asks anyone for a key.
export const listModels = async () => [['google', 'Nano Banana'], ['openai', 'GPT Image']].map(([id, label]) => ({ id, label, kind: 'image', keyPage: { name: '', url: '' }, maxReferences: 14, connected: true }));
export async function connectModel() {
  throw new Error('This demo uses no keys, so there is nothing to change here');
}

export async function listRuns(projectId) {
  const runs = data.runs[projectId] ?? [];
  for (const image of runs.flatMap((r) => r.images)) {
    if (image.status === 'working' && Date.now() >= image.ready) Object.assign(image, { status: 'done', url: resultUrl(image.n) });
  }
  keep();
  return { runs: structuredClone(runs), usage: await getUsage() };
}
export async function startRun(projectId, { count, ...request }) {
  // The saved results are all square.
  const run = {
    ...request, id: uid(), createdAt: Date.now(), parent: request.parent ?? null, shape: '1:1',
    images: Array.from({ length: count }, (_, i) => ({ id: uid(), status: 'working', n: data.made + i, ready: Date.now() + 2500 + i * 700 })),
  };
  data.made += count;
  data.usage.spent += count * COST;
  (data.runs[projectId] ??= []).unshift(run);
  keep();
  return structuredClone(run);
}

const pageOf = (ids, page) => ({
  images: ids.slice(page * PAGE, (page + 1) * PAGE).map(picture), more: ids.length > (page + 1) * PAGE ? ['museums'] : [], missing: [],
});

export async function searchSources(query, sourceIds, page) {
  await wait(700);
  const said = query.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
  const score = (t) => said.filter((w) => t.words.includes(w) || t.name.toLowerCase().split(' ').includes(w)).length;
  const best = topics.reduce((a, b) => (score(b) > score(a) ? b : a));
  if (!score(best)) throw new Error(`This demo only has a few saved searches. Try ${EXAMPLES.slice(0, -1).join(', ')} or ${EXAMPLES.at(-1)}.`);
  if (!page) data.left -= 1;
  return pageOf(best.images, page);
}

/** More of the same topic. An image that isn't from the demo gets a topic by chance. */
export function findLike(image, match, words, sourceIds, page) {
  const topic = topics.find((t) => t.images.includes(image.id)) ?? topics[image.id.length % topics.length];
  const others = topic.images.filter((id) => id !== image.id && !image.group?.some((i) => i.id === id));
  const turn = topic.images.indexOf(image.id) + 1;
  return { web: wait(1200).then(() => ({ ...pageOf([...others.slice(turn), ...others.slice(0, turn)], page), credits: 2437 })), museums: null };
}

export async function describeStyle(images) {
  await wait(600);
  const count = (t) => images.filter((i) => t.images.includes(i.id)).length;
  const best = topics.reduce((a, b) => (count(b) > count(a) ? b : a));
  if (!count(best)) throw new Error('No saved summary');
  return { style: best.style };
}

/** Your own pictures stay in the browser, made smaller so that they fit in its storage. */
export async function addFiles(files) {
  const pictures = [...files].filter((f) => f.type.startsWith('image/'));
  if (!pictures.length) throw new Error('Use JPG, PNG or WebP images');
  return Promise.all(pictures.map(async (file) => {
    const bitmap = await createImageBitmap(file);
    const by = Math.min(1, 700 / Math.max(bitmap.width, bitmap.height));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bitmap.width * by), height: Math.round(bitmap.height * by) });
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/jpeg', 0.8);
    return { id: `file:${uid()}`, title: file.name, thumbUrl: url, imageUrl: url, pageUrl: '', source: 'Your image', artist: null, license: null, width: canvas.width, height: canvas.height };
  }));
}
