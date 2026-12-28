import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { saveKey } from '../src/keys.js';
import * as google from '../src/models/google.js';
import * as openai from '../src/models/openai.js';
import { models as openrouter } from '../src/models/openrouter.js';
import { openStore } from '../src/projects.js';
import { loadReference } from '../src/references.js';
import { openRuns } from '../src/runs.js';
import { SearchError } from '../src/search/index.js';
import { fillPanel, MAKING, START, togglePanel } from '../web/src/panels.js';
import { addOwnImages, addPalette, addPrompt, dropImage, editBox, fillSearch, inUse, isAdded, isBlank, isEmptySearch, isPalette, mixIn, newProject, placeBox, putImage, recipeOf, removeImage, restore, searchAgain, searchByImage, searchLike, searchOf, startSearch, styleKey, toggleImage, toggleUse, upgrade, usesOf, useWords, visible } from '../web/src/project.js';

const folder = () => mkdtemp(join(tmpdir(), 'adtool-'));
const pic = (id) => ({ id, title: id, thumbUrl: `https://t/${id}`, imageUrl: `https://o/${id}` });
const PNG = Buffer.from('\x89PNG and the rest', 'latin1');
const answer = (images, page = 0) => ({ query: 'moon', sources: ['museums'], page, images, more: ['museums'], missing: [] });

function withSearch(...ids) {
  const p = startSearch(newProject('Night'), { query: 'moon' });
  const { id } = searchOf(p);
  return [fillSearch(p, id, answer(ids.map(pic))), id];
}
const shown = (p) => visible(searchOf(p)).map((i) => i.id);
const boxes = (p) => p.boxes.map((b) => b.images?.map((i) => i.id).join('') ?? b.text);

test('clicked images collect in one group per search, and an empty group goes', () => {
  let [p] = withSearch('a', 'b');
  p = toggleImage(toggleImage(p, pic('a')), pic('b'));
  assert.deepEqual(boxes(p), ['ab']);
  assert.equal(p.boxes[0].name, 'Moon');
  p = removeImage(p, p.boxes[0].id, 'a');
  assert.equal(isAdded(p, 'a'), false);
  assert.deepEqual(toggleImage(p, pic('b')).boxes, []);
});

test('a new search replaces the last one, keeps its group and starts another', () => {
  let [p, id] = withSearch('a', 'b');
  p = toggleImage(p, pic('a'));
  p = searchAgain({ ...p, searches: [{ ...searchOf(p), query: 'sun' }] });
  assert.equal(p.searches.length, 1);
  assert.notEqual(searchOf(p).id, id);
  p = toggleImage(fillSearch(p, searchOf(p).id, { ...answer([pic('c')]), query: 'sun' }), pic('c'));
  assert.deepEqual(boxes(p), ['a', 'c']);
  // The same words in other places keep filling the same group.
  p = searchAgain({ ...p, searches: [{ ...searchOf(p), sources: ['web'] }] });
  p = toggleImage(fillSearch(p, searchOf(p).id, { ...answer([pic('d')]), query: 'sun' }), pic('d'));
  assert.deepEqual(boxes(p), ['a', 'cd']);
});

test('images are dragged onto a group, onto empty canvas, and between groups', () => {
  let [p] = withSearch('a', 'b', 'c');
  p = putImage(p, pic('a'), { at: { x: 5, y: 6 } });
  const [{ id: first, x, y }] = p.boxes;
  assert.deepEqual([x, y], [5, 6]);
  p = putImage(p, pic('b'), { to: first });
  p = putImage(p, pic('c'), { at: { x: 400, y: 0 } });
  assert.deepEqual(boxes(p), ['ab', 'c']);
  assert.deepEqual(p.boxes.map((b) => b.name), ['Moon', 'Moon 2']);
  // The last drop decides which group the next click fills.
  assert.equal(searchOf(p).into, p.boxes[1].id);
  assert.deepEqual(boxes(putImage(p, pic('a'), { to: p.boxes[1].id })), ['b', 'ca']);
  assert.deepEqual(boxes(putImage(p, pic('a'), { at: { x: 0, y: 500 } })), ['b', 'c', 'a']);
  assert.deepEqual(boxes(putImage(p, pic('c'), { to: first })), ['abc']);
  const moved = putImage(p, pic('c'), { at: { x: 1, y: 2 } });
  assert.deepEqual([moved.boxes.length, moved.boxes[1].x, moved.boxes[1].id], [2, 1, p.boxes[1].id]);
  assert.equal(putImage(p, pic('a'), { to: first }), p);
});

test('your own images each stand alone, unless dropped on a group', () => {
  let p = addOwnImages(newProject(''), [pic('a'), pic('b')]);
  assert.deepEqual(boxes(p), ['a', 'b']);
  p = addOwnImages(p, [pic('c'), pic('d')], { to: p.boxes[0].id });
  assert.deepEqual(boxes(p), ['acd', 'b']);
});

test('the X takes an image out of the search and off the canvas, for good', () => {
  let [p, id] = withSearch('a', 'b');
  p = dropImage(toggleImage(p, pic('a')), pic('a'));
  assert.equal(isAdded(p, 'a'), false);
  assert.deepEqual(shown(p), ['b']);
  p = fillSearch(p, id, answer(['a', 'b', 'c'].map(pic), 1));
  assert.deepEqual(shown(p), ['b', 'c']);
});

test('new boxes never land on top of each other', () => {
  let p = newProject('');
  for (let i = 0; i < 6; i++) p = i % 2 ? addPrompt(p) : addOwnImages(p, [pic(`a${i}`), pic(`b${i}`)]);
  assert.equal(new Set(p.boxes.map((b) => `${b.x},${b.y}`)).size, 9);
  assert.equal(p.name, 'Untitled project');
});

test('a group that grows over its neighbor by clicks moves away', () => {
  let [p] = withSearch('a', 'b');
  p = addPrompt(toggleImage(p, pic('a')), 'x', { x: 184, y: 0 });
  p = toggleImage(p, pic('b'));
  assert.deepEqual(boxes(p), ['ab', 'x']);
  assert.notDeepEqual([p.boxes[0].x, p.boxes[0].y], [0, 0]);
});

test('undo brings back choices but keeps new pictures', () => {
  const [before, id] = withSearch('a');
  let now = dropImage(before, pic('a'));
  now = fillSearch(now, id, answer([pic('b')], 1));
  assert.deepEqual(shown(restore(now, before)), ['a', 'b']);
  // A replaced search comes back as it last ran.
  const typed = { ...before, searches: [{ ...searchOf(before), query: 'sun' }] };
  const back = restore(searchAgain(typed), typed);
  assert.equal(searchOf(back).query, 'moon');
  assert.deepEqual(shown(back), ['a']);
});

test('projects from before still open: one search, and no ticks', () => {
  const [p, id] = withSearch('a', 'b');
  const old = {
    ...p,
    searches: [{ ...searchOf(p), marked: ['b'], into: undefined }, { id: 'empty', query: '', ran: '', sources: ['web'], results: [], marked: [], gone: [] }],
    boxes: [{ id: 'box', type: 'look', searchId: id, on: false, name: 'Moon', images: [pic('a')], x: 0, y: 0 }],
  };
  const now = upgrade(old);
  assert.equal(now.searches.length, 1);
  assert.deepEqual(shown(now), ['a']);
  assert.equal(searchOf(now).into, 'box');
  assert.deepEqual(now.boxes, [{ id: 'box', name: 'Moon', images: [pic('a')], x: 0, y: 0 }]);
  assert.deepEqual(upgrade(now), now);
  assert.equal(upgrade({ ...old, searches: [], boxes: [] }).searches.length, 1);
});

test('panels fold, open and fill in one way', () => {
  const names = (open) => Object.entries(open).filter(([, on]) => on).map(([n]) => n).join();
  assert.equal(names(togglePanel(START, 'search')), 'canvas');
  assert.equal(names(togglePanel(START, 'canvas')), 'search');
  // Never three at once: the farthest one folds.
  assert.equal(names(togglePanel(START, 'output')), 'canvas,output');
  assert.equal(names(togglePanel(MAKING, 'search')), 'search,canvas');
  const sides = togglePanel(fillPanel(START, 'search'), 'output');
  assert.equal(names(sides), 'search,output');
  assert.equal(names(togglePanel(sides, 'canvas', 'output')), 'canvas,output');
  assert.equal(names(togglePanel(sides, 'canvas', 'search')), 'search,canvas');
  for (const [panel, back] of [['search', 'search,canvas'], ['canvas', 'search,canvas'], ['output', 'canvas,output']]) {
    const full = fillPanel(START, panel);
    assert.equal(names(full), panel);
    assert.equal(names(fillPanel(full, panel)), back);
    assert.notEqual(names(togglePanel(full, panel)), '', 'something is always open');
  }
});

test('projects are saved, listed newest first, and guarded', async () => {
  const store = openStore(await folder());
  assert.deepEqual(await store.list(), []);
  const [p] = withSearch('a');
  const one = { ...toggleImage(p, pic('a')), updatedAt: 1 };
  const two = { ...newProject('Two'), updatedAt: 2 };
  await store.save(one.id, one);
  await store.save(two.id, two);
  assert.deepEqual(await store.load(one.id), one);
  assert.deepEqual((await store.list()).map((x) => [x.name, x.note, x.pictures]), [['Two', '', []], ['Night', 'moon', ['https://t/a']]]);
  await assert.rejects(store.load('../../.env'), { status: 404 });
  await assert.rejects(store.load('not-here-at-all'), { status: 404 });
  await assert.rejects(store.save(one.id, { id: 'other' }), { status: 400 });
});

test('files are checked by content and can be used as references', async () => {
  const store = openStore(await folder());
  const { url } = await store.addFile(PNG);
  assert.deepEqual((await store.readFile(url.slice(7))).bytes, PNG);
  await assert.rejects(store.addFile(Buffer.from('<svg>')), { status: 400 });
  await assert.rejects(store.readFile('../projects/x.json'), { status: 404 });
  assert.equal((await loadReference({ imageUrl: url, thumbUrl: url }, store)).type, 'image/png');
});

test('a reference falls back to its thumbnail', async () => {
  const fetch = async (url) => (url === 'https://t/a' ? new Response(PNG) : new Response('no', { status: 403 }));
  assert.deepEqual((await loadReference(pic('a'), null, { fetch })).bytes, PNG);
  assert.equal(await loadReference(pic('b'), null, { fetch }), null);
});

test('saving a key leaves the other lines of .env alone', async () => {
  const path = join(await folder(), '.env');
  const env = {};
  await writeFile(path, 'SERPAPI_KEY=one\n\n# note\n');
  await saveKey(path, 'GEMINI_API_KEY', 'a'.repeat(20), env);
  assert.equal(await readFile(path, 'utf8'), `SERPAPI_KEY=one\n\n# note\nGEMINI_API_KEY=${'a'.repeat(20)}\n`);
  assert.equal(env.GEMINI_API_KEY, 'a'.repeat(20));
  await assert.rejects(saveKey(path, 'GEMINI_API_KEY', 'x\nSERPAPI_KEY=two', env), { status: 400 });
  await saveKey(path, 'GEMINI_API_KEY', '', env);
  assert.equal(await readFile(path, 'utf8'), 'SERPAPI_KEY=one\n\n# note\n');
  assert.deepEqual(env, {});
});

test('Google gets the prompt, references and shape, and errors never show the key', async () => {
  let sent;
  const fetch = async (url, options) => {
    sent = { url, ...options, body: JSON.parse(options.body) };
    return Response.json({ steps: [{ type: 'model_output', content: [{ type: 'image', data: PNG.toString('base64') }] }] });
  };
  const { bytes } = await google.makeImage({ prompt: 'A lily', references: [{ type: 'image/png', bytes: PNG }], shape: '3:4' }, 'secret', { fetch });
  assert.deepEqual(bytes, PNG);
  assert.equal(sent.headers['x-goog-api-key'], 'secret');
  assert.deepEqual(sent.body.input.map((i) => i.type), ['text', 'image']);
  assert.deepEqual(sent.body.response_format, { type: 'image', aspect_ratio: '3:4', image_size: '1K' });

  const refuse = async () => Response.json({ error: { message: 'API key not valid' } }, { status: 400 });
  for (const model of [google, openai, openrouter[0]]) {
    await assert.rejects(model.checkKey('secret', { fetch: refuse }), (err) => /did not accept that key/.test(err.message) && !/secret/.test(err.message));
  }
});

test('OpenAI gets references as edits, and the cost comes from the tokens it reports', async () => {
  const sent = [];
  const usage = { input_tokens_details: { text_tokens: 100, image_tokens: 1000 }, output_tokens: 1449 };
  const fetch = async (url, options) => {
    sent.push({ url, body: JSON.parse(options.body) });
    return Response.json({ data: [{ b64_json: PNG.toString('base64') }], usage });
  };
  const { bytes, cost } = await openai.makeImage({ prompt: 'A lily', references: [{ type: 'image/png', bytes: PNG }], shape: '3:4' }, 'k', { fetch });
  await openai.makeImage({ prompt: 'A lily' }, 'k', { fetch });
  assert.deepEqual(bytes, PNG);
  assert.equal(cost.toFixed(5), '0.05197');
  assert.match(sent[0].url, /images\/edits$/);
  assert.equal(sent[0].body.size, '1152x1536');
  assert.match(sent[0].body.images[0].image_url, /^data:image\/png;base64,/);
  assert.match(sent[1].url, /images\/generations$/);
  assert.equal('images' in sent[1].body, false);
});

test('OpenRouter gets the model, shape and references, and reports the cost', async () => {
  let sent;
  const fetch = async (url, options) => {
    sent = { url, body: JSON.parse(options.body) };
    return Response.json({ data: [{ b64_json: PNG.toString('base64') }], usage: { cost: 0.02 } });
  };
  const flux = openrouter.find((m) => m.id === 'flux');
  const { bytes, cost } = await flux.makeImage({ prompt: 'A lily', references: [{ type: 'image/png', bytes: PNG }], shape: '3:4', size: '2K' }, 'k', { fetch });
  assert.deepEqual(bytes, PNG);
  assert.equal(cost, 0.02);
  assert.match(sent.url, /\/api\/v1\/images$/);
  assert.equal(sent.body.model, 'black-forest-labs/flux-3-1-image');
  assert.equal(sent.body.resolution, '2K');
  assert.equal(sent.body.aspect_ratio, '3:4');
  assert.match(sent.body.input_references[0].image_url.url, /^data:image\/png;base64,/);
});

test('a run makes images, keeps its recipe and counts the cost', async () => {
  const dir = await folder();
  const store = openStore(dir);
  const { url } = await store.addFile(PNG);
  const calls = [];
  const model = {
    id: 'fake', label: 'Fake', envName: 'FAKE_KEY', maxReferences: 2, estimate: () => 5,
    async makeImage(request) {
      calls.push(request);
      if (calls.length === 2) throw new SearchError('Refused');
      return { bytes: PNG, cost: 4 };
    },
  };
  const open = () => openRuns(dir, store, new Map([['fake', model]]), { env: { FAKE_KEY: 'k' } });
  const runs = open();
  const request = { model: 'fake', prompt: 'A lily', count: 2, shape: '3:4', size: '1K', references: [{ imageUrl: url, thumbUrl: url }] };
  const run = await runs.start('project-1', request);
  assert.deepEqual(run.images.map((i) => i.status), ['working', 'working']);
  // Both images are set aside for, so a second click can't slip past the limit.
  await assert.rejects(runs.start('project-1', { ...request, count: 4 }), { status: 402 });
  await run.done;
  assert.deepEqual(run.images.map((i) => i.status).sort(), ['done', 'failed']);
  assert.equal(calls[0].references.length, 1);
  assert.deepEqual(await runs.getUsage(), { spent: 4, limit: 20 });

  const [saved] = await open().list('project-1');
  assert.equal(saved.prompt, 'A lily');
  assert.equal(saved.images.find((i) => i.status === 'failed').error, 'Refused');
  assert.equal((await open().getUsage()).spent, 4);
  await runs.setLimit(5);
  await assert.rejects(runs.start('project-1', { ...request, count: 1 }), /\$5 monthly limit/);
  await assert.rejects(runs.start('project-1', { ...request, count: 3 }), { status: 400 });
  await assert.rejects(async () => runs.list('../../x'), { status: 404 });
});

test('an edit stops when the image to change can’t be read, without spending', async () => {
  const dir = await folder();
  let made = 0;
  const model = { id: 'fake', label: 'Fake', envName: 'K', maxReferences: 2, estimate: () => 1, makeImage: async () => { made++; } };
  const runs = openRuns(dir, openStore(dir), new Map([['fake', model]]), { env: { K: 'k' } });
  const gone = `/files/${'a'.repeat(64)}.png`;
  const run = await runs.start('project-1', { model: 'fake', prompt: 'Bluer', count: 1, shape: '1:1', size: '1K', parent: 'x', references: [{ imageUrl: gone, thumbUrl: gone }] });
  await run.done;
  assert.equal(run.images[0].status, 'failed');
  assert.equal(made, 0);
});

test('a group is one style, two groups are a blend, and a single image is only a reference', () => {
  let [p] = withSearch('a', 'b');
  p = addOwnImages(addPrompt(p, 'A lily'), [pic('mine')]);
  p = toggleImage(toggleImage(p, pic('a')), pic('b'));
  let recipe = recipeOf(p, 14);
  assert.equal(recipe.note, 'A lily');
  assert.deepEqual(recipe.references.map((r) => r.id), ['a', 'b', 'mine']);
  assert.match(recipe.prompt, /^A lily\n\nImages 1 to 2 together show the style\. /);
  assert.match(recipe.prompt, /Image 3: a single reference\..* let the style set the look/);
  assert.doesNotMatch(recipe.prompt, /Blend/);

  const group = p.boxes.find((b) => b.images?.length === 2);
  p = editBox(p, group.id, { style: { of: styleKey(group), text: 'gold on black' } });
  p = addOwnImages(p, [pic('c')], { to: p.boxes.find((b) => b.images?.length === 1).id });
  recipe = recipeOf(p, 14);
  assert.match(recipe.prompt, /together show style \d: gold on black\. /);
  assert.match(recipe.prompt, /Blend these 2 styles into one new look/);
  // Too many images: every box still gets a share.
  assert.deepEqual(recipeOf(p, 2).references.map((r) => r.id).sort(), ['a', 'mine']);
  assert.equal(recipeOf(p, 2).left, 2);
  // An old summary is not used once the images change.
  assert.doesNotMatch(recipeOf(toggleImage(p, pic('b')), 14).prompt, /gold on black/);

  const loose = recipeOf(addOwnImages(newProject(''), [pic('x'), pic('y')]), 14);
  assert.match(loose.prompt, /inspired by the references[^]*Image 1, Image 2: separate references/);
  assert.doesNotMatch(loose.prompt, /style/);
  assert.equal(recipeOf(newProject(''), 14), null);
});

test('choosing what an image is used for is optional, and stays with it between groups', () => {
  let p = addOwnImages(newProject(''), [pic('a')]);
  const id = p.boxes[0].id;
  p = addOwnImages(p, [pic('b')], { to: id });
  p = editBox(p, id, { style: { of: styleKey(p.boxes[0]), text: 'gold on black' } });
  const general = recipeOf(p, 14).prompt;
  assert.equal(useWords(p.boxes[0]), '');
  assert.doesNotMatch(general, /Take nothing else/);

  p = toggleUse(p, id, 'style');
  assert.match(recipeOf(p, 14).prompt, /Images 1 to 2: copy how they are made: .* \(gold on black\)\. .*Take nothing else from these pictures: not the colors, layout, subject or objects, lighting, or lettering\.$/);
  p = toggleUse(toggleUse(p, id, 'composition'), id, 'color');
  assert.equal(useWords(p.boxes[0]), 'Style, color and composition');
  p = toggleUse(p, id, 'style');
  assert.equal(recipeOf(p, 14).prompt, 'Make a new image inspired by the references.\n\nImages 1 to 2: use their colors and follow their layout and framing. Follow what they have in common, not any one of them. Take nothing else from these pictures: not the medium and texture, subject or objects, lighting, or lettering.');

  p = putImage(p, pic('b'), { at: { x: 900, y: 0 } });
  assert.deepEqual(p.boxes.map(useWords), ['Color and composition', 'Color and composition']);
  p = toggleUse(toggleUse(toggleUse(p, id, 'subject'), id, 'lighting'), id, 'lettering');
  assert.equal(useWords(p.boxes[0]), 'Color, composition + 3 more');
  // It takes the choices of the group it joins.
  p = putImage(p, pic('b'), { to: id });
  assert.equal(p.boxes.length, 1);
  assert.equal(usesOf(p.boxes[0]).length, 5);
  // With all of them off again, everything is as before.
  for (const use of usesOf(p.boxes[0])) p = toggleUse(p, id, use);
  assert.equal(recipeOf(p, 14).prompt, general);
  assert.deepEqual(usesOf(placeBox(newProject(''), { name: 'x', images: [pic('c')], use: ['color'] }).boxes[0]), ['color']);
});

test('a group with choices and one without can be used together', () => {
  let p = addOwnImages(newProject(''), [pic('a'), pic('c'), pic('e')]);
  const [one, two, three] = p.boxes.map((b) => b.id);
  p = addOwnImages(addOwnImages(p, [pic('b')], { to: one }), [pic('d')], { to: two });
  p = toggleUse(toggleUse(p, two, 'color'), three, 'subject');
  const { prompt } = recipeOf(p, 14);
  assert.match(prompt, /Images 1 to 2 together show the style\. [^]*\nImages 3 to 4: use their colors\. [^]*\nImage 5: show what is in it\. Take nothing else from this picture: not the medium and texture, colors, layout, lighting, or lettering\.$/);
  assert.doesNotMatch(prompt, /Blend/);
  assert.match(recipeOf(toggleUse(p, two, 'style'), 14).prompt, /show style 1\. [^]*Images 3 to 4 \(style 2\): copy [^]*Blend these 2 styles/);
});

test('more like this starts a search from an image, named after the search it came from', () => {
  let [p] = withSearch('a');
  p = searchLike(p, pic('a'));
  const like = searchOf(p);
  assert.equal(like.like.id, 'a');
  assert.equal(like.query, '');
  p = toggleImage(fillSearch(p, like.id, { ...answer([pic('z')]), query: '' }), pic('z'));
  assert.equal(p.boxes[0].name, 'More moon');
  assert.equal(searchOf(searchLike(p, pic('z'))).likeOf, 'moon');
});

test('a search by image keeps what should match when words are added', () => {
  let p = searchByImage(newProject(''), pic('mine'), ['colors']);
  p = fillSearch(p, searchOf(p).id, { ...answer([pic('z')]), query: '' });
  assert.equal(toggleImage(p, pic('z')).boxes[0].name, 'Like your image');
  p = searchAgain({ ...p, searches: [{ ...searchOf(p), query: 'poster' }] });
  assert.deepEqual([searchOf(p).like.id, searchOf(p).match, searchOf(p).query], ['mine', ['colors'], 'poster']);
});

test('a project can be copied with its images, deleted, and brought back', async () => {
  const dir = await folder();
  const store = openStore(dir);
  const one = addPrompt(newProject('Night'), 'moon');
  await store.save(one.id, one);
  await mkdir(join(dir, 'runs'), { recursive: true });
  await writeFile(join(dir, 'runs', `${one.id}.json`), JSON.stringify([{ id: 'r', images: [{ id: 'i', status: 'done' }] }]));
  const runs = openRuns(dir, store, new Map());
  const { id } = await store.copy(one.id);
  await runs.copy(one.id, id);
  assert.equal((await store.load(id)).name, 'Night copy');
  assert.equal((await openRuns(dir, store, new Map()).list(id))[0].images[0].id, 'i');
  await store.remove(one.id);
  assert.deepEqual((await store.list()).map((p) => p.id), [id]);
  await store.restore(one.id);
  assert.deepEqual(await store.load(one.id), one);
  await assert.rejects(store.restore(one.id), { status: 404 });
  await assert.rejects(store.remove('../../x'), { status: 404 });
});

test('a project is blank until it has a search or something on the canvas', () => {
  const p = newProject('');
  assert.equal(isBlank(p), true);
  assert.equal(isBlank(startSearch(p, { query: 'poster' })), false);
  assert.equal(isBlank(addPrompt(p, '')), false);
  // Folded, a search with nothing in it isn't shown, whatever is on the canvas.
  assert.equal(isEmptySearch(searchOf(addPrompt(p, ''))), true);
  assert.equal(isEmptySearch(searchOf(startSearch(p, { query: 'poster' }))), false);
});

test('late images are mixed in below the first rows', () => {
  let [p, id] = withSearch(...Array.from({ length: 30 }, (_, i) => `w${i}`));
  p = mixIn(p, id, { images: ['w1', 'm1', 'm2'].map(pic), more: ['museums'], missing: [] }, 'w0');
  assert.deepEqual(shown(p).slice(22, 29), ['w22', 'w23', 'm1', 'w24', 'm2', 'w25', 'w26']);
  assert.equal(shown(p).length, 32);
});

test('color codes are read the way people write them, and the picker agrees with them', async () => {
  const { codesIn, fromHex, putCodes, toHex } = await import('../web/src/colors.js');
  assert.deepEqual(codesIn('#0f3557, 3C7F9C and #fb4; not 12345 or decade1'), ['#0F3557', '#3C7F9C', '#FFBB44']);
  for (const hex of ['#0F3557', '#F2B74B', '#000000', '#FFFFFF', '#7F7F7F', '#D94EFF']) assert.equal(toHex(fromHex(hex)), hex);
  assert.equal(fromHex('#808080', 200)[0], 200);
  assert.deepEqual(putCodes(['#111111', '#222222'], 0, ['#333333', '#222222', '#444444']), { colors: ['#333333', '#222222', '#444444'], chosen: 2 });
  assert.equal(putCodes([], -1, Array.from({ length: 12 }, (_, i) => `#0000${i + 10}`)).colors.length, 8);
});

test('there is one palette on a canvas, and it decides the colors', () => {
  let p = addPalette(newProject());
  assert.equal(addPalette(p).boxes.length, 1);
  assert.equal(inUse(p).length, 0, 'an empty one is not used');
  p = placeBox(p, { name: 'Harbor', colors: ['#1F3A44', '#E8B98A'] });
  assert.deepEqual(p.boxes.map((b) => [b.name, b.colors.length]), [['Harbor', 2]]);
  assert.equal(recipeOf(p, 14), null, 'colors alone are not enough');
  assert.equal(inUse(p).length, 1);
  p = addPrompt(p, 'A lighthouse');
  assert.equal(recipeOf(p, 14).prompt, 'A lighthouse\n\nUse only these colors: #1F3A44, #E8B98A. Lighter and darker shades are fine.');
  p = putImage(p, { id: 'a', title: 'a', thumbUrl: 't', imageUrl: 'i' });
  p = toggleUse(p, p.boxes.at(-1).id, 'color');
  const { prompt, boxes } = recipeOf(p, 14);
  assert.match(prompt, /use its colors only to decide where color goes/);
  assert.match(prompt, /They decide the exact colors, not the image\.$/);
  assert.ok(boxes.some(isPalette), 'it comes back with Use These Inputs');
});
