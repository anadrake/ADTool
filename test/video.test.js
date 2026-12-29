import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as omni from '../src/models/omni.js';
import { models } from '../src/models/openrouter-video.js';
import { openStore } from '../src/projects.js';
import { openRuns } from '../src/runs.js';
import { searchImages } from '../src/search/index.js';
import { openSite } from '../src/site.js';
import { fitting } from '../web/src/video.js';
import { addPrompt, addToPrompt, bringBack, heightOf, makeOf, newProject, putImage, recipeOf, searchOf, setKind, setMake, startSearch, toggleUse, widthOf, noteOn, restore, setNote, upgrade } from '../web/src/project.js';

const MP4 = Buffer.from('\0\0\0\x18ftypisom and the rest', 'latin1');
const PNG = Buffer.from('\x89PNG and the rest', 'latin1');
const json = (body) => new Response(JSON.stringify(body));
const folder = () => mkdtemp(join(tmpdir(), 'adtool-'));
const pic = (id, more) => ({ id, title: id, thumbUrl: `https://t/${id}`, imageUrl: `https://o/${id}`, ...more });

test('Gemini Omni gets images before videos, is asked until it is done, and forgets the job', async () => {
  const asked = [];
  let turn = 0;
  const fetch = async (url, { method = 'GET', body, headers } = {}) => {
    asked.push([method, url.split('/v1beta/')[1], body && JSON.parse(body)]);
    assert.equal(headers['x-goog-api-key'], 'k');
    if (method === 'POST') return json({ id: 'job', status: 'in_progress' });
    if (method === 'DELETE') return json({});
    turn += 1;
    if (turn === 1) throw new Error('offline for a moment');
    return json(turn < 3 ? { id: 'job', status: 'in_progress' } : { status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'video', data: MP4.toString('base64') }] }] });
  };
  const references = [{ type: 'video/mp4', bytes: MP4 }, { type: 'image/png', bytes: PNG }];
  const { bytes, cost } = await omni.makeVideo({ prompt: 'A lily', references, shape: '9:16', size: '720p', seconds: 5 }, 'k', { fetch, every: 1 });
  assert.deepEqual(bytes, MP4);
  assert.ok(cost > 0.34 && cost < 0.36);
  const [, , sent] = asked[0];
  assert.deepEqual(sent.input.map((i) => i.type), ['image', 'video', 'text']);
  assert.equal(sent.generation_config.video_config.task, 'reference_to_video');
  assert.deepEqual(sent.response_format, { type: 'video', resolution: '720p', aspect_ratio: '9:16', duration: '5s' });
  assert.deepEqual(asked.at(-1).slice(0, 2), ['DELETE', 'interactions/job']);
});

test('a video that was refused says why', async () => {
  const fetch = async () => json({ id: 'job', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'Not this one' }] }] });
  await assert.rejects(omni.makeVideo({ prompt: 'x', shape: '16:9', size: '720p', seconds: 3 }, 'k', { fetch }), { message: 'Not this one' });
});

test('OpenRouter videos are downloaded with the key, and cost what it says', async () => {
  const [seedance] = models;
  const fetch = async (url, { method, headers }) => {
    assert.equal(headers.Authorization, 'Bearer k');
    if (method === 'POST') return json({ id: 'v', status: 'pending' });
    return url.includes('/content') ? new Response(MP4) : json({ status: 'completed', unsigned_urls: ['https://openrouter.ai/api/v1/videos/v/content?index=0'], usage: { cost: 0.5 } });
  };
  assert.deepEqual(await seedance.makeVideo({ prompt: 'x', shape: '1:1', size: '720p', seconds: 5 }, 'k', { fetch, every: 1 }), { bytes: MP4, cost: 0.5 });
});

test('a video run checks its settings, keeps its length and takes a still picture', async () => {
  const dir = await folder();
  const store = openStore(dir);
  const project = newProject();
  const seen = [];
  const model = { ...omni, id: 'omni', envName: 'K', makeVideo: async (r) => { seen.push(r); return { bytes: MP4, cost: 0.3 }; } };
  const runs = openRuns(dir, store, new Map([['omni', model], ['seedance', { ...models[0], envName: 'K' }]]), { env: { K: 'k' } });
  const clip = (await store.addFile(MP4)).url;
  const request = { model: 'omni', prompt: 'x', count: 1, shape: '16:9', size: '720p', seconds: 5, references: [pic('a', { video: clip })] };
  for (const wrong of [{ seconds: 4 }, { shape: '1:1' }, { size: '1K' }, { count: 8 }, { seconds: 15, references: Array(2).fill(request.references[0]) }, { model: 'seedance', references: [], parent: 'b' }]) {
    await assert.rejects(runs.start(project.id, { ...request, ...wrong }), { status: 400 });
  }
  const run = await runs.start(project.id, request);
  await run.done;
  assert.deepEqual(seen[0].references, [{ type: 'video/mp4', bytes: MP4 }]);
  assert.deepEqual([run.kind, run.seconds, run.images[0].status], ['video', 5, 'done']);
  assert.match(run.images[0].url, /\.mp4$/);
  const still = (await store.addFile(PNG)).url;
  await runs.setPoster(project.id, run.images[0].id, still);
  assert.equal((await runs.list(project.id))[0].images[0].poster, still);
  await assert.rejects(runs.setPoster(project.id, run.images[0].id, 'https://elsewhere/x.png'), { status: 404 });
});

test('stored videos are sent in pieces, and only film archives are passed on', async () => {
  const store = openStore(await folder());
  const { url } = await store.addFile(MP4);
  const respond = openSite({ store, answer: null, backup: null });
  const get = (path, range) => respond({ method: 'GET', url: new URL(path, 'http://localhost'), range });
  const piece = await get(url, 'bytes=4-7');
  assert.deepEqual([piece.status, piece.body.toString(), piece.headers['Content-Range']], [206, 'ftyp', `bytes 4-7/${MP4.length}`]);
  assert.equal((await get(url)).status, 200);
  assert.equal((await get(url, 'bytes=9999-')).status, 416);
  for (const far of ['http://archive.org/x.mp4', 'https://localhost/x', 'https://notarchive.org/x', 'https://archive.org.evil.com/x', 'nonsense']) {
    assert.equal((await get(`/far?url=${encodeURIComponent(far)}`)).status, 404, far);
  }
});

test('videos in a recipe are counted apart, up to what the model takes, and the rest are pictures', () => {
  let p = setMake(newProject(), 'video');
  p = addPrompt(p, 'A dancer');
  p = putImage(p, pic('a', { video: 'https://v/a' }));
  p = putImage(p, pic('b'));
  p = putImage(p, pic('c', { clip: 'https://v/c' }));
  p = toggleUse(p, p.boxes.at(-1).id, 'motion');
  const { prompt, references } = recipeOf(p, 6, { make: 'video', videos: 1 });
  assert.match(prompt, /Video 1: move like it: its action, camera and pace\./);
  assert.match(prompt, /Image 1, Image 2: separate references/);
  assert.deepEqual(references.map((r) => Boolean(r.moving)), [false, false, true]);
  // For an image every video is a picture, and what it was chosen for doesn't apply.
  const still = recipeOf(p, 6);
  assert.doesNotMatch(still.prompt, /Video|move like/);
  assert.match(still.prompt, /Image 1, Image 2, Image 3: separate references/);
});

test('switching what a project makes takes an unused search along, and bringing a run back switches too', () => {
  const p = setMake(newProject(), 'video');
  assert.deepEqual([searchOf(p).kind, searchOf(p).sources[0]], ['video', 'films']);
  const ran = startSearch(newProject(), { query: 'moon', ran: 'moon' });
  assert.equal(searchOf(setMake(ran, 'video')).kind, undefined);
  assert.deepEqual([searchOf(setKind(ran, 'video')).query, searchOf(setKind(ran, 'video')).kind], ['moon', 'video']);
  const back = bringBack(p, { boxes: [], model: 'google', shape: '1:1', size: '1K', images: [1] });
  assert.equal(makeOf(back), 'image');
});

test('film archives answer with a file, a still from the same moment, and only free films in public', async () => {
  const fetch = async (url) => {
    if (url.includes('advancedsearch')) return json({ response: { numFound: 1, docs: [{ identifier: 'film', title: 'Loie', date: '1902-01-01', licenseurl: 'http://creativecommons.org/publicdomain/mark/1.0/' }] } });
    if (url.includes('/metadata/')) return json({ result: [{ name: 'a big.mp4', size: '900', width: '640', height: '480', length: '100' }, { name: 'a_512kb.mp4', size: '90', width: '320', length: '100' }, ...[1, 20, 30].map((n) => ({ name: `film.thumbs/a_0000${String(n).padStart(2, '0')}.jpg` }))] });
    const file = (pageid, license) => ({ pageid, index: pageid, title: 'File:A dance.webm', videoinfo: [{ url: 'https://u/o.webm', thumburl: 'https://u/t.jpg', descriptionurl: 'https://c/p', duration: 9.6, width: 1920, height: 1080, extmetadata: { LicenseShortName: { value: license } }, derivatives: [{ src: 'https://u/480.webm', type: 'video/webm', height: 480 }, { src: 'https://u/1080.webm', type: 'video/webm', height: 1080 }] }] });
    return json({ query: { pages: { 1: file(1, 'CC BY-SA 4.0'), 2: file(2, 'Public domain') } } });
  };
  const busy = async (url) => (url.includes('wikimedia') ? json({ error: { code: 'cirrussearch-too-busy-error' } }) : fetch(url));
  assert.deepEqual((await searchImages({ query: 'dance', provider: 'films' }, { env: {}, fetch: busy })).unavailable, ['Wikimedia Commons']);
  const { results } = await searchImages({ query: 'dance', provider: 'films' }, { env: {}, fetch });
  assert.deepEqual(results.map((r) => r.id), ['archive:film', 'commons:2']);
  assert.deepEqual([results[0].video, results[0].from, results[0].thumbUrl.slice(-6)], ['https://archive.org/download/film/a%20big.mp4', 20, '20.jpg']);
  assert.equal(results[1].video, 'https://u/480.webm');
  for (const provider of ['pexels', 'serpapi-videos']) await assert.rejects(searchImages({ query: 'dance', provider }, { env: {} }), { status: 403 });
});

test('what is added to a prompt stands beside it, clear of the other boxes', () => {
  let p = addPrompt(newProject());
  const [prompt] = p.boxes;
  const own = (n) => ({ id: `file:/files/${n}.png`, title: `${n}`, thumbUrl: 'x', imageUrl: 'x' });
  p = addToPrompt(p, [1, 2, 3, 4, 5, 6, 7, 8, 9].map(own), prompt.id);
  assert.equal(p.boxes.length, 10);
  assert.deepEqual([p.boxes[1].x > prompt.x + 300, p.boxes[1].y], [true, prompt.y]);
  for (const a of p.boxes) for (const b of p.boxes) if (a !== b) assert.ok(a.x + widthOf(a) <= b.x || b.x + widthOf(b) <= a.x || a.y + heightOf(a) <= b.y || b.y + heightOf(b) <= a.y);
});

test('an image prompt takes images, a video prompt takes both', () => {
  const files = [{ type: 'image/png' }, { type: 'video/mp4' }, { type: 'text/plain' }];
  assert.equal(fitting(files, 'image').length, 1);
  assert.equal(fitting(files, 'video').length, 2);
  assert.throws(() => fitting(files.slice(1), 'image'), /images only/);
});

test('notes on a finished image or video stay with the project until they are emptied', () => {
  const noted = setNote(setNote(newProject('Notes'), 'a', { text: 'Slower' }), 'a', { ink: 'M1 1L2 2' });
  assert.deepEqual(noteOn(upgrade(JSON.parse(JSON.stringify(noted))), 'a'), { text: 'Slower', ink: 'M1 1L2 2' });
  assert.deepEqual(noteOn(restore(noted, newProject()), 'a').text, 'Slower'); // Undo on the canvas leaves them alone.
  assert.deepEqual(setNote(setNote(noted, 'a', { text: '' }), 'a', { ink: '' }).notes, {});
  const withMedia = setNote(newProject(), 'a', ({ media = [] }) => ({ media: [...media, { id: 'm' }] }));
  assert.equal(noteOn(withMedia, 'a').media.length, 1);
  assert.deepEqual(setNote(withMedia, 'a', { media: [] }).notes, {});
});
