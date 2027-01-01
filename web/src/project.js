// A project is plain data. Every function here takes one and returns a changed copy.
// It holds one search, and boxes on the canvas: a prompt, a single image, or a group of images that sets one style.

import { WEB_SEARCH } from './edition.js';

export const BOX_WIDTH = 316;
export const IMAGE_WIDTH = 188;
const PALETTE_WIDTH = 270;
const GAP = 12;
const uid = () => crypto.randomUUID();

export const DEFAULT_SOURCES = WEB_SEARCH ? ['museums', 'pinterest'] : ['museums'];

export const VIDEO_SOURCES = WEB_SEARCH ? ['films', 'web-video'] : ['films'];
const defaultsFor = (kind) => (kind === 'video' ? VIDEO_SOURCES : DEFAULT_SOURCES);

/** A search looks for images unless its kind is 'video'. */
const search = (start) => ({
  id: uid(), query: '', ran: '', sources: defaultsFor(start?.kind), ranSources: [], page: 0, more: [], missing: [], results: [], gone: [], into: null, ...start,
});

export const UNNAMED = 'Untitled project';

/** Whether something on the canvas or in a search is a video. Some come with only a short preview (clip), or not even that. */
export const isFilm = (image) => Boolean(image?.video || image?.clip || image?.film);
/** Whether there is something moving that a model can see. */
const canMove = (image) => Boolean(image.video || image.clip);

/** What a project makes: 'image' or 'video'. */
export const makeOf = (p) => p.make ?? 'image';
/** Switches what a project makes. A search that hasn't started yet goes along. */
export const setMake = (p, make) => (isEmptySearch(searchOf(p)) && !searchOf(p).palettes?.shown ? setKind({ ...p, make }, make) : { ...p, make });

export function newProject(name = '') {
  const now = Date.now();
  return { id: uid(), name: name.trim() || UNNAMED, createdAt: now, updatedAt: now, searches: [search()], boxes: [] };
}

/** Brings a project saved by an older version up to date: it could hold several searches and unticked boxes. */
export function upgrade(p) {
  const last = p.searches.findLast(hasRun) ?? p.searches.at(-1);
  const { marked = [], ...kept } = last ?? {};
  // A project from a version with web search still opens here, with its images.
  if (!WEB_SEARCH && last) Object.assign(kept, { sources: defaultsFor(last.kind), ranSources: last.ranSources?.length ? defaultsFor(last.kind) : [], more: last.more?.filter((id) => defaultsFor(last.kind).includes(id)) ?? [] });
  const into = kept.into ?? p.boxes.find((b) => last && b.searchId === last.id)?.id ?? null;
  return {
    ...p,
    searches: [search({ ...kept, gone: [...(kept.gone ?? []), ...marked], into })],
    boxes: p.boxes.map(({ on, type, searchId, ...box }) => box),
  };
}

export const searchOf = (p) => p.searches[0];

/** Starts a new search in place of the old one. What came from the old one stays on the canvas. */
export function startSearch(p, start = {}) {
  const { like, sources, kind } = searchOf(p);
  return { ...p, searches: [search({ ...(kind && { kind }), sources: like ? defaultsFor(kind) : sources, ...start })] };
}

/** Looks for color palettes. The search for images waits behind it, as it was. Palettes have their own words, and a color family. */
export const showPalettes = (p) => editSearch(p, searchOf(p).id, (s) => ({ palettes: { words: '', family: '', ...s.palettes, shown: true } }));
const hidePalettes = (p) => (searchOf(p).palettes?.shown ? editSearch(p, searchOf(p).id, (s) => ({ palettes: { ...s.palettes, shown: false } })) : p);

/** Looks for images or for videos, with the words that are there. */
export const setKind = (p, kind) => ((searchOf(p).kind ?? 'image') === kind ? hidePalettes(p) : startSearch(p, { kind, query: searchOf(p).query, sources: defaultsFor(kind) }));

/** Runs the words now in the search box. The same words in other places keep filling the same group. */
export function searchAgain(p) {
  const { query, ran, sources, like, likeOf, match, into } = searchOf(p);
  return startSearch(p, { query, sources, like, likeOf, match, into: query.trim() === ran ? into : null });
}

/** "More like this": a search that starts from an image. Its words start empty and are optional. */
export function searchLike(p, image) {
  const from = searchOf(p);
  return startSearch(p, { like: image, likeOf: from.ran || from.likeOf || '', kind: 'image', sources: DEFAULT_SOURCES });
}

/** Refines a group: finds more images like all of its images together. What gets added joins the same group. */
export function searchLikeGroup(p, box) {
  const group = box.images.map(({ id, thumbUrl, imageUrl }) => ({ id, thumbUrl, imageUrl }));
  return startSearch(p, { like: { ...box.images[0], group }, likeOf: box.name, into: box.id, kind: 'image', sources: DEFAULT_SOURCES });
}

/** Starts a search from any image. `match` says what the results should share with it: style, colors, subject or layout. */
export const searchByImage = (p, image, match) => startSearch(p, { like: image, match, kind: 'image', sources: DEFAULT_SOURCES });

/** Nothing on the canvas, and no search yet. */
/** Nothing was typed, given or found. Folded, such a search isn't shown at all. */
export const isEmptySearch = (s) => !s.query.trim() && !s.like && !hasRun(s) && !(s.palettes?.shown && (s.palettes.words.trim() || s.palettes.family));

export function isBlank(p) {
  const { query, like } = searchOf(p);
  return !p.boxes.length && !query && !like;
}

export function editSearch(p, id, change) {
  return { ...p, searches: p.searches.map((s) => (s.id === id ? { ...s, ...(typeof change === 'function' ? change(s) : change) } : s)) };
}

/** Puts an answer into a search: page 0 starts it over, later pages add to it. */
export function fillSearch(p, id, { query, sources, page, images, more, missing }) {
  return editSearch(p, id, (s) => {
    const old = page ? s.results : [];
    const gone = page ? s.gone : [];
    const seen = new Set([...old.map((i) => i.id), ...gone]);
    const fresh = images.filter((i) => !seen.has(i.id) && seen.add(i.id));
    return { hasRun: true, ran: query, ranSources: sources, page, more, missing, results: [...old, ...fresh], gone };
  });
}

/**
 * Adds images that arrived after the rest of the same answer. They are mixed in below the first rows,
 * so nothing moves under the pointer.
 */
export function mixIn(p, id, { images, more, missing }, first) {
  const ROWS = 24;
  return editSearch(p, id, (s) => {
    const seen = new Set([...s.results.map((i) => i.id), ...s.gone]);
    const fresh = images.filter((i) => !seen.has(i.id));
    const at = Math.max(0, s.results.findIndex((i) => i.id === first)) + ROWS;
    const rest = s.results.slice(at);
    const mixed = Array.from({ length: Math.max(rest.length, fresh.length) }, (_, i) => [fresh[i], rest[i]]).flat().filter(Boolean);
    return { results: [...s.results.slice(0, at), ...mixed], more: [...new Set([...s.more, ...more])], missing: [...s.missing, ...missing] };
  });
}

/** Different from what last ran. `ready` tells if a source can be asked: one that waits for its key doesn't count until it has it. */
export const isEdited = (s, ready = () => true) => s.query.trim() !== s.ran || s.sources.filter(ready).sort().join() !== [...s.ranSources].sort().join();
export const hasRun = (s) => Boolean(s.hasRun || s.ran);
export const nameOf = (s) => (s.like && (s.ran || s.likeOf) ? `more ${s.ran || s.likeOf}` : s.ran || '');
export const visible = (s) => s.results.filter((i) => !s.gone.includes(i.id));

/** What an image or a group can be a reference for, with the words for the image model about one picture and about several, and for leaving it out (`rest`). */
export const USES = [
  { id: 'style', label: 'Style', rest: 'medium and texture', one: 'copy how it is made: medium, line, texture and mood', many: 'copy how they are made: medium, line, texture and mood' },
  { id: 'color', label: 'Color', rest: 'colors', one: 'use its colors', many: 'use their colors' },
  { id: 'composition', label: 'Composition', rest: 'layout', one: 'follow its layout and framing', many: 'follow their layout and framing' },
  { id: 'subject', label: 'Subject', rest: 'subject or objects', one: 'show what is in it', many: 'show what is in them' },
  { id: 'motion', label: 'Motion', rest: 'movement', one: 'move like it: its action, camera and pace', many: 'move like them: their action, camera and pace' },
  { id: 'lighting', label: 'Lighting', rest: 'lighting', one: 'light the picture like it', many: 'light the picture like them' },
  { id: 'lettering', label: 'Lettering', rest: 'lettering', one: 'draw letters like it', many: 'draw letters like them' },
];
/** Empty until something is chosen. Then the image or group is used in a general way. */
export const usesOf = (box) => box.use ?? [];

/** Turns a choice on or off. */
export const toggleUse = (p, id, use) => editBox(p, id, (b) => ({ use: usesOf(b).includes(use) ? usesOf(b).filter((u) => u !== use) : [...usesOf(b), use] }));

/** Tells if the look of a group is used as a whole. */
export const givesStyle = (box) => isGroup(box) && (!usesOf(box).length || usesOf(box).includes('style'));

const either = (words) => new Intl.ListFormat('en', { type: 'disjunction' }).format(words);
const listed = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]);

/** The choices as words for a button, such as "Color and composition". Empty when there are none. */
export function useWords(box) {
  const words = USES.filter((u) => usesOf(box).includes(u.id)).map((u, i) => (i ? u.label.toLowerCase() : u.label));
  return words.length > 3 ? `${words[0]}, ${words[1]} + ${words.length - 2} more` : words.length ? listed(words) : '';
}

export const isGroup = (box) => box.images?.length > 1;
export const isSketch = (box) => box.ink !== undefined;
export const isPalette = (box) => box.colors !== undefined;
export const paletteOf = (p) => p.boxes.find(isPalette);
const boxWith = (p, imageId) => p.boxes.find((b) => b.images?.some((i) => i.id === imageId));
export const isOnCanvas = (p, imageId) => Boolean(boxWith(p, imageId));
export const isAdded = (p, imageId) => Boolean(boxWith(p, imageId));

/**
 * Puts an image on the canvas, or moves it there from another box.
 * @param {{ to?: string, at?: { x: number, y: number }, use?: string[] }} place the box to join. Without one, the image stands alone at `at` or in a free spot.
 */
export function putImage(p, image, { to, at, use } = {}) {
  const from = boxWith(p, image.id);
  if (from && from.id === to) return p;
  if (from && !to && !isGroup(from)) return at ? editBox(p, from.id, at) : p;

  const fromSearch = !from && searchOf(p).results.some((i) => i.id === image.id);
  const rest = from ? removeImage(p, from.id, image.id) : p;
  const id = to ?? uid();
  // Out of a group, an image is still used for the same thing.
  const same = use ?? from?.use;
  const next = to
    ? editBox(rest, to, (b) => ({ images: [...b.images, image] }))
    : addBox(rest, { id, name: freeName(rest, from ? from.name : topicOf(searchOf(p))), images: [image], ...(same && { use: same }) }, at);
  return fromSearch ? editSearch(next, searchOf(p).id, { into: id }) : next;
}

/** Takes an image off the canvas, wherever it is. */
export function takeOff(p, imageId) {
  const box = boxWith(p, imageId);
  return box ? removeImage(p, box.id, imageId) : p;
}

/** A click on a search image: adds it to the group that this search is filling, or takes it off the canvas. */
export function toggleImage(p, image) {
  const box = boxWith(p, image.id);
  if (box) return removeImage(p, box.id, image.id);
  const { into } = searchOf(p);
  const next = putImage(p, image, { to: p.boxes.some((b) => b.id === into) ? into : undefined });
  // A group that grew over its neighbor moves to a free spot.
  const grown = boxWith(next, image.id);
  const others = next.boxes.filter((b) => b !== grown);
  return others.some((b) => touches(b, grown)) ? editBox(next, grown.id, freeSpot(others, grown)) : next;
}

const capital = (s) => s[0].toUpperCase() + s.slice(1);
const topicOf = (s) => capital(nameOf(s) || (s.like ? 'like your image' : 'New group'));

function freeName(p, name) {
  const taken = new Set(p.boxes.map((b) => b.name));
  const plain = name.replace(/ \d+$/, '');
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${plain} ${n}`)) n += 1;
  return `${plain} ${n}`;
}

/** Removes an image from a box. An empty box goes too. */
export function removeImage(p, boxId, imageId) {
  const boxes = p.boxes.map((b) => (b.id === boxId ? { ...b, images: b.images.filter((i) => i.id !== imageId) } : b));
  return { ...p, boxes: boxes.filter((b) => !b.images || b.images.length) };
}

/** Changes one image on the canvas. */
export const editImage = (p, imageId, change) => ({ ...p, boxes: p.boxes.map((b) => (b.images ? { ...b, images: b.images.map((i) => (i.id === imageId ? { ...i, ...change } : i)) } : b)) });

/** The X on a search image: takes it out of the search, and off the canvas. */
export function dropImage(p, image) {
  const box = boxWith(p, image.id);
  const next = box ? removeImage(p, box.id, image.id) : p;
  return editSearch(next, searchOf(p).id, (s) => ({ gone: [...s.gone, image.id] }));
}

export const addPrompt = (p, text = '', at) => addBox(p, { name: 'Prompt', text }, at);
/** Your own files. Each stands alone, unless they are dropped on a group. */
export function addOwnImages(p, images, { to, at } = {}) {
  return images.reduce((next, image, i) => putImage(next, image, { to, at: at && { x: at.x + i * 24, y: at.y + i * 24 } }), p);
}
/** Files added to a prompt: each stands beside it, where there is room. */
export const addToPrompt = (p, images, id) => images.reduce((next, image) => putImage(next, image, { at: besidePrompt(next, id, image) }), p);
export function besidePrompt(p, id, image) {
  const prompt = p.boxes.find((b) => b.id === id);
  const box = { images: [image] };
  const others = p.boxes.filter((b) => !(b.images?.length === 1 && b.images[0].id === image.id));
  const right = widthOf(prompt) + GAP;
  const under = heightOf(prompt) + GAP;
  const next = IMAGE_WIDTH + GAP;
  const spots = [[right, 0], [right + next, 0], [0, under], [next, under], [right, heightOf(box) + GAP], [right + next, heightOf(box) + GAP], [-next, 0]];
  const free = spots.map(([x, y]) => ({ x: prompt.x + x, y: prompt.y + y })).find((at) => !others.some((b) => touches(b, { ...box, ...at })));
  return free ?? freeSpot(others, box);
}
/** There is one palette on a canvas, for the whole picture. */
export const addPalette = (p, at) => (paletteOf(p) ? p : addBox(p, { name: 'Color Palette', colors: [] }, at));
export const addSketch = (p, at) => addBox(p, { name: 'Sketch', ink: '', follow: 'loosely' }, at);

/** Puts something saved in the Library on the canvas. Images that are already there move into it. */
export function placeBox(p, box, at) {
  if (box.images?.length === 1) return putImage(p, box.images[0], { at, use: box.use });
  // A palette takes the place of the one that is there.
  if (isPalette(box) && paletteOf(p)) return editBox(p, paletteOf(p).id, { name: box.name, colors: box.colors, ...at });
  const rest = (box.images ?? []).reduce((next, { id }) => {
    const from = boxWith(next, id);
    return from ? removeImage(next, from.id, id) : next;
  }, p);
  return addBox(rest, box.images ? { ...box, name: freeName(rest, box.name) } : box, at);
}

/** Where a box goes in the Library. */
export const kindOf = (box) => (isPalette(box) ? 'palettes' : isSketch(box) ? 'sketches' : !box.images ? 'prompts' : 'images');
/** The same for two boxes that hold the same things. */
export const keyOf = (box) => `${kindOf(box)} ${isPalette(box) ? box.colors.join(' ') : isSketch(box) ? `${box.ink} ${box.picture?.id ?? ''}` : box.images ? styleKey(box) : box.text.trim()}`;
export const nameOfBox = (box) => (box.images && !isGroup(box) ? box.images[0].title || 'Added Image' : kindOf(box) === 'prompts' ? box.text : box.name);

export const editBox = (p, id, change) => ({ ...p, boxes: p.boxes.map((b) => (b.id === id ? { ...b, ...(typeof change === 'function' ? change(b) : change) } : b)) });
export const removeBox = (p, id) => ({ ...p, boxes: p.boxes.filter((b) => b.id !== id) });

function addBox(p, box, at) {
  return { ...p, boxes: [...p.boxes, { id: uid(), ...(at ?? freeSpot(p.boxes, box)), ...box }] };
}

/** Roughly how large a box is drawn, for finding room beside it. */
export const widthOf = (box) => (isPalette(box) ? PALETTE_WIDTH : box.images && !isGroup(box) ? IMAGE_WIDTH : BOX_WIDTH);
export const heightOf = (box) => (isPalette(box) ? 184 : isSketch(box) ? 330 : !box.images ? 190 : isGroup(box) ? 110 + Math.ceil(box.images.length / 3) * 140 : 230);

const touches = (a, b) => a.x < b.x + widthOf(b) && b.x < a.x + widthOf(a) && a.y < b.y + heightOf(b) && b.y < a.y + heightOf(a);

function freeSpot(boxes, box) {
  const second = BOX_WIDTH + GAP;
  const columns = widthOf(box) !== IMAGE_WIDTH ? [0, second] : [0, IMAGE_WIDTH + GAP, second, second + BOX_WIDTH - IMAGE_WIDTH];
  for (let y = 0; ; y += 20) {
    for (const x of columns) if (!boxes.some((b) => touches(b, { ...box, x: x - GAP / 2, y: y - GAP / 2 }) || touches(b, { ...box, x, y }))) return { x, y };
  }
}

/** Undo brings back choices, but keeps pictures that arrived since. A replaced search comes back as it last ran. */
export function restore(now, before) {
  const old = searchOf(before);
  const current = searchOf(now);
  const back = old.id === current.id ? { ...current, gone: old.gone, into: old.into } : hasRun(old) ? { ...old, query: old.ran, sources: old.ranSources } : old;
  return { ...now, searches: [back], boxes: before.boxes };
}

/** Puts the canvas back as it was when a run was made. */
export const bringBack = (p, { boxes, model, shape, size, images, kind = 'image', seconds, variance = 'medium' }) => {
  const slot = kind === 'video' ? 'video' : 'settings';
  return { ...p, boxes, make: kind, [slot]: { ...p[slot], model, shape, size, variance, count: images.length, ...(seconds && { seconds }) } };
};

const NOTHING = {};
/** What someone wrote, drew and added on a finished image or video: { text, ink, media } */
export const noteOn = (p, imageId) => p.notes?.[imageId] ?? NOTHING;
export function setNote(p, imageId, change) {
  const { [imageId]: before, ...others } = p.notes ?? {};
  const note = { ...before, ...(typeof change === 'function' ? change(before ?? NOTHING) : change) };
  return { ...p, notes: note.text || note.ink || note.media?.length ? { ...others, [imageId]: note } : others };
}

/** The boxes that would be used: all with something in them. */
export const inUse = (p) => p.boxes.filter((b) => (b.images ? b.images.length : isPalette(b) ? b.colors.length : isSketch(b) ? b.ink || b.picture : b.text.trim()));

/** Changes when the images in a group do, so an old summary is never used for new images. */
export const styleKey = (box) => box.images.map((i) => i.id).sort().join(' ');
export const styleOf = (box) => (isGroup(box) && box.style?.of === styleKey(box) ? box.style.text : '');

/**
 * Turns the canvas into what a model needs. Returns null when there is nothing on it, or only colors.
 * Each group is described as one style, and two or more groups as a blend. A single image is only a reference.
 * An image or group with choices is used for those alone.
 * A palette decides the colors, whatever the images show.
 * For a video, `videos` says how many references may move. Those are counted apart from the images, and every other video is a still picture.
 * When there are too many images, every box gets a fair share, and `left` says how many didn't fit.
 */
export function recipeOf(p, most, { make = 'image', videos = 0 } = {}) {
  const boxes = inUse(p);
  const what = make === 'video' ? 'video' : 'image';
  if (boxes.every(isPalette)) return null;
  const colors = boxes.find(isPalette)?.colors;
  const note = boxes.filter((b) => kindOf(b) === 'prompts').map((b) => b.text.trim()).join('\n\n');
  // Groups come first, so that single images are never the ones that push a style out.
  const pictures = boxes.filter((b) => b.images).map((b) => (usesOf(b).includes('motion') && !(videos && b.images.some(canMove)) ? { ...b, use: usesOf(b).filter((u) => u !== 'motion') } : b));
  const picked = [...pictures.filter(isGroup), ...pictures.filter((b) => !isGroup(b))].map((box) => ({ box, images: [] }));
  const sketches = boxes.filter(isSketch).slice(0, most);
  const room = most - sketches.length;
  const total = picked.reduce((n, { box }) => n + box.images.length, 0);
  for (let i = 0, used = 0; used < Math.min(room, total); i++) {
    for (const { box, images } of picked) {
      if (!box.images[i] || used >= room) continue;
      images.push(box.images[i]);
      used += 1;
    }
  }

  // Videos that were chosen for their motion come first, then the ones that stand alone.
  const moving = new Set(picked
    .map(({ box, images }) => ({ images, rank: usesOf(box).includes('motion') ? 0 : isGroup(box) ? 2 : 1 }))
    .sort((a, b) => a.rank - b.rank).flatMap(({ images }) => images.filter(canMove)).slice(0, videos));
  const next = { Image: 1, Video: 1 };
  const name = (word, n) => {
    const from = next[word];
    next[word] += n;
    return n > 1 ? `${word}s ${from} to ${from + n - 1}` : `${word} ${from}`;
  };
  const used = picked.filter(({ images }) => images.length).map(({ box, images }) => {
    const films = images.filter((i) => moving.has(i)).length;
    const which = [images.length > films && name('Image', images.length - films), films && name('Video', films)].filter(Boolean).join(' and ');
    return { box, which, one: images.length === 1, films };
  });
  const refined = used.filter(({ box }) => usesOf(box).length);
  const styles = used.filter(({ box }) => givesStyle(box));
  const singles = used.filter(({ box }) => !isGroup(box) && !usesOf(box).length);
  const guide = styles.filter((x) => !refined.includes(x)).map(({ box, which, one }) => {
    const shared = styleOf(box);
    return `${which} ${one ? 'shows' : 'together show'} ${styles.length > 1 ? `style ${styles.findIndex((x) => x.box === box) + 1}` : 'the style'}${shared ? `: ${shared}` : ''}. Follow what these images have in common in color, light, line, texture, layout and lettering, not any one of them, and do not copy their subjects or words.`;
  });
  // What has choices gets its own line, so it isn't used for anything else.
  for (const { box, which, one, films } of refined) {
    const uses = usesOf(box);
    const words = USES.filter((u) => uses.includes(u.id)).map((u) => (one ? u.one : u.many) + (colors && u.id === 'color' ? ' only to decide where color goes' : ''));
    const shared = uses.includes('style') && styleOf(box);
    if (shared) words[0] += ` (${shared})`;
    const tag = styles.length > 1 && givesStyle(box) ? ` (style ${styles.findIndex((x) => x.box === box) + 1})` : '';
    // Named one by one. "Ignore the rest" let the colors and medium of a picture used for its subject through.
    const rest = USES.filter((u) => !uses.includes(u.id) && (films || u.id !== 'motion')).map((u) => u.rest);
    const common = !one && uses.some((id) => id !== 'subject') ? ' Follow what they have in common, not any one of them.' : '';
    guide.push(`${which}${tag}: ${listed(words)}.${common}${rest.length ? ` Take nothing else from ${one ? 'this picture' : 'these pictures'}: not the ${either(rest)}.` : ''}`);
  }
  if (styles.length > 1) guide.push(`Blend these ${styles.length} styles into one new look, with a clear part of each in it.`);
  if (singles.length) {
    guide.push(`${singles.map((x) => x.which).join(', ')}: ${singles.length > 1 ? 'separate references, each on its own' : 'a single reference'}. Use what ${singles.length > 1 ? 'each one shows' : 'it shows'} where it fits${styles.length ? `, but let the ${styles.length > 1 ? 'blended styles' : 'style'} set the look` : ''}.`);
  }
  sketches.forEach((box) => {
    guide.push(`${name('Image', 1)}: a rough sketch of the layout. ${box.follow === 'closely' ? 'Keep every shape where it is drawn, at the same size.' : 'Follow its general layout, and move things where that looks better.'} Turn its shapes into finished things. Do not copy its drawn lines or its empty paper.`);
  });
  if (colors) {
    guide.push(`Use only these colors: ${colors.join(', ')}. Lighter and darker shades are fine.${used.length ? ` They decide the exact colors, not the image${used.length > 1 || !used[0].one ? 's' : ''}.` : ''}`);
  }
  return {
    note, boxes,
    prompt: [note || (styles.length ? `Make a new ${what} in this style.` : (used.length ? `Make a new ${what} inspired by the references.` : `Make a finished ${what} from the sketch.`)), guide.join('\n')].filter(Boolean).join('\n\n'),
    // A sketch goes as its drawing. It becomes a picture when the images are made.
    references: [...picked.flatMap(({ images }) => images).map((i) => (moving.has(i) ? { ...i, moving: true } : i)), ...sketches.map(({ id, ink, picture }) => ({ id, ink, picture }))],
    left: Math.max(0, total - room),
  };
}
