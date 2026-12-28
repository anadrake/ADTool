import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openSimilar, plan } from '../src/similar/index.js';
import { rank } from '../src/similar/rank.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const env = { WEB_SEARCH: 'on', GEMINI_API_KEY: 'google-key', SERPER_KEY: 'serper-key' };
const start = { thumbUrl: 'https://t/start.jpg', imageUrl: 'https://o/start.jpg' };

test('ten searches a click, shared over the chosen sites', () => {
  const phrases = ['a', 'b', 'c', 'd', 'e'];
  const one = plan(phrases, ['pinterest.com'], 0);
  assert.equal(one.length, 10);
  assert.deepEqual(one.filter((j) => j.query === 'a').map((j) => j.page), [1, 2]);
  assert.deepEqual(plan(phrases, ['pinterest.com'], 1).filter((j) => j.query === 'a').map((j) => j.page), [3, 4]);
  for (const sites of [['x.com', ''], ['x.com', '', 'y.com'], ['x.com', '', 'y.com', 'z.com']]) {
    const jobs = plan(phrases, sites, 0);
    assert.equal(jobs.length, 10);
    assert.equal(new Set(jobs.map((j) => j.site)).size, sites.length);
    assert.equal(new Set(jobs.map((j) => JSON.stringify(j))).size, 10, 'no search is paid for twice');
  }
});

test('ranking puts the closest first and drops copies', () => {
  const at = (deg) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  const image = (title, deg) => ({ title, look: [at(deg), at(deg)] });
  const images = [image('far', 100), image('near', 40), image('same picture', 5), image('near again', 42), image('middle', 70)];
  assert.deepEqual(rank(images, [at(0), at(0)]).map((i) => i.title), ['near', 'middle', 'far']);
  assert.deepEqual(rank(images, [at(0), at(0)], { least: 0.6 }).map((i) => i.title), ['near', 'middle']);
  const scans = [image('Aristide Bruant, in His Cabaret, 1893', 40), image('Aristide Bruant, dans son cabaret, 1893', 88), image('Moulin Rouge, 1891', 87)];
  assert.equal(rank(scans, [at(0), at(0)], { copy: 0.75 }).length, 2);
  assert.deepEqual(rank([], [at(0), at(0)]), []);
});

function fake({ serper = {}, style } = {}) {
  const calls = [];
  const fetch = async (url, options = {}) => {
    calls.push([url, options.body]);
    if (url.includes('generativelanguage')) {
      const words = style?.(options.body) ?? { web: ['one', 'two', 'three', 'four', 'five'], museum: [] };
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(words) }] } }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 100 } });
    }
    if (url.endsWith('/account')) return Response.json({ balance: 90 });
    if (url.includes('serper')) {
      const { q, page } = JSON.parse(options.body);
      return Response.json(serper.body ?? { images: [{ title: q, imageUrl: `https://o/${q}${page}`, thumbnailUrl: `https://t/${q}${page}`, link: 'https://www.pinterest.com/pin/1' }] }, { status: serper.status ?? 200 });
    }
    return new Response(JPEG);
  };
  const costs = [];
  const charge = async (job) => {
    const answer = await job();
    costs.push(answer.cost);
    return answer;
  };
  let n = 0;
  const look = async () => [[1, n++ / 100], [0, 1 - 2 * (n % 2)]];
  return { calls, costs, similar: openSimilar({ look, charge, store: {}, env, fetch }) };
}

test('asking twice for the same image is paid once', async () => {
  const { calls, costs, similar } = fake();
  const request = { image: start, words: '', sites: ['pinterest.com'] };
  const { results, credits } = await similar.web(request);
  await similar.web(request);
  assert.ok(results.length);
  assert.equal(results[0].look, undefined, 'the numbers stay on the server');
  assert.equal(credits, 90);
  assert.equal(calls.filter(([url]) => url.endsWith('/images')).length, 10);
  assert.ok(calls.some(([, body]) => body?.includes('site:pinterest.com')));
  assert.equal(costs.length, 1);
  assert.ok(Math.abs(costs[0] - 0.0004) < 1e-9);
});

test('running out of credits is said plainly, without the key', async () => {
  const { similar } = fake({ serper: { status: 400, body: { message: 'Not enough credits serper-key' } } });
  await assert.rejects(similar.web({ image: start, sites: [''] }), /^SearchError: Your Serper credits have run out$|credits have run out$/);
});

test('a group is described once, from at most eight images, and its cost counts', async () => {
  const seen = [];
  const { similar, costs } = fake({ style: (body) => { seen.push(JSON.parse(body).contents[0].parts.length - 1); return { style: 'gold on black. ' }; } });
  const images = Array.from({ length: 10 }, (_, i) => ({ thumbUrl: `https://t/${i}`, imageUrl: `https://o/${i}` }));
  assert.deepEqual(await similar.style({ images }), { style: 'gold on black' });
  await similar.style({ images: [...images.slice(0, 8)].reverse() });
  assert.deepEqual(seen, [8]);
  assert.equal(costs.length, 1);
  await assert.rejects(similar.style({ images: images.slice(0, 1) }), { status: 400 });
});

test('an image search asks for what should match, and refuses anything else', async () => {
  const { similar, calls } = fake();
  await similar.web({ image: start, match: ['colors', 'subject'], sites: [''] });
  const asked = () => calls.filter(([url]) => url.includes('generativelanguage')).map(([, body]) => JSON.parse(body).contents[0].parts[0].text);
  assert.match(asked()[0], /its colors: .*; and its subject: /);
  assert.doesNotMatch(asked()[0], /its style/);
  await similar.web({ image: start, sites: [''] });
  assert.match(asked()[1], /its style: /);
  await assert.rejects(similar.web({ image: start, match: ['price'], sites: [''] }), { status: 400 });
});

test('a group is searched as a whole, and copies of its images are left out', async () => {
  const { similar, calls } = fake();
  const other = { thumbUrl: 'https://t/other.jpg', imageUrl: 'https://o/other.jpg' };
  await similar.web({ image: { ...start, group: [start, other] }, sites: [''] });
  const [, body] = calls.find(([url]) => url.includes('generativelanguage'));
  const { parts } = JSON.parse(body).contents[0];
  assert.equal(parts.length, 3, 'the words and both images');
  assert.match(parts[0].text, /these\. They were grouped/);
  await assert.rejects(similar.web({ image: { ...start, group: 'x' }, sites: [''] }), { status: 400 });

  const image = (title, look) => ({ title, look: [look, look] });
  const kept = rank([image('copy of the second', [0, 1]), image('new', [0.6, 0.8])], [[0.7, 0.7], [0.7, 0.7]], { known: [[[1, 0], [1, 0]], [[0, 1], [0, 1]]] });
  assert.deepEqual(kept.map((i) => i.title), ['new']);
});
