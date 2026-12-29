import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import * as google from '../src/models/google.js';
import * as omni from '../src/models/omni.js';
import * as openai from '../src/models/openai.js';
import { models as openrouter } from '../src/models/openrouter.js';
import { openStore } from '../src/projects.js';
import { openRuns } from '../src/runs.js';
import { searchImages } from '../src/search/index.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const refuse = (status, error) => async () => Response.json({ error }, { status });
const image = { prompt: 'A lily', shape: '1:1', size: '1K' };

test('running out of credit is told apart from other limits', async () => {
  const flux = openrouter.find((m) => m.id === 'flux');
  await assert.rejects(google.makeImage(image, 'k', { fetch: refuse(402, {}) }), { out: 'google', message: 'You’re out of Google credits' });
  await assert.rejects(google.makeImage(image, 'k', { fetch: refuse(429, { message: 'Your prepayment credits are depleted.' }) }), { out: 'google' });
  await assert.rejects(google.makeImage(image, 'k', { fetch: refuse(429, { message: 'Too many requests' }) }), (err) => !err.out);
  await assert.rejects(omni.makeVideo({ ...image, shape: '16:9', size: '720p', seconds: 5 }, 'k', { fetch: refuse(402, {}) }), { out: 'google' });
  await assert.rejects(openai.makeImage(image, 'k', { fetch: refuse(429, { code: 'credit_balance_exhausted', type: 'insufficient_quota' }) }), { out: 'openai', capped: false });
  await assert.rejects(openai.makeImage(image, 'k', { fetch: refuse(429, { code: 'project_spend_limit_exceeded', type: 'insufficient_quota' }) }), { out: 'openai', capped: true });
  await assert.rejects(openai.makeImage(image, 'k', { fetch: refuse(429, { code: 'slow_down' }) }), (err) => !err.out);
  await assert.rejects(flux.makeImage(image, 'k', { fetch: refuse(402, { metadata: { limit_source: 'openrouter_credits' } }) }), { out: 'openrouter', capped: false });
  await assert.rejects(flux.makeImage(image, 'k', { fetch: refuse(402, { metadata: { limit_source: 'openrouter_in_flight_budget' } }) }), (err) => !err.out);
});

test('only a used up SerpApi account counts as out of searches', async () => {
  const search = (error) => searchImages({ query: 'x', provider: 'serpapi' }, { env: { WEB_SEARCH: 'on', SERPAPI_KEY: 'a' }, fetch: async () => Response.json({ error }, { status: 429 }) });
  await assert.rejects(search('Your account has run out of searches.'), { out: 'serpapi', status: 429 });
  await assert.rejects(search('Hourly throughput limit'), (err) => !err.out && err.status === 429);
});

test('images and videos count down from one balance, until the service says it is gone', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'credit-'));
  let full = true;
  const answer = (bytes, cost) => async () => {
    if (!full) return google.makeImage(image, 'k', { fetch: refuse(402, {}) });
    return { bytes, cost };
  };
  const base = { envName: 'GEMINI_API_KEY', maxReferences: 2, estimate: () => 1 };
  const models = new Map([
    ['still', { ...base, id: 'still', label: 'Still', makeImage: answer(PNG, 0.25) }],
    ['film', { ...base, id: 'film', label: 'Film', kind: 'video', shapes: ['16:9'], sizes: ['720p'], lengths: [5], maxVideos: () => 0, makeVideo: answer(PNG, 0.5) }],
  ]);
  const open = () => openRuns(dir, openStore(dir), models, { env: { GEMINI_API_KEY: 'k' } });
  const runs = open();
  const make = async (model, more) => {
    const run = await runs.start('project-1', { ...image, model, count: 1, ...more });
    await run.done;
    return run.images[0];
  };
  const film = { shape: '16:9', size: '720p', seconds: 5 };
  assert.equal((await runs.getUsage()).credit.google.left, null);
  await runs.setCredit('google', { left: 1, total: 10 });
  await make('still');
  await make('film', film);
  const { google: now } = (await open().getUsage()).credit;
  assert.deepEqual([now.left, now.total, now.out, now.live], [0.25, 10, false, false]);

  full = false;
  const failed = await make('film', film);
  assert.deepEqual([failed.status, failed.out], ['failed', 'google']);
  assert.deepEqual((({ left, out }) => [left, out])((await open().getUsage()).credit.google), [0, true]);
  await assert.rejects(runs.charge(() => google.makeImage(image, 'k', { fetch: refuse(402, {}) })), { out: 'google' });

  // Trying again after a top-up is enough. Typing the new amount in works too.
  full = true;
  await make('still');
  assert.equal((await runs.getUsage()).credit.google.out, false);
  assert.equal((await runs.setCredit('google', { left: 25 })).credit.google.total, 25);
  await assert.rejects(runs.setCredit('google', { left: NaN }), { status: 400 });
  await assert.rejects(runs.setCredit('serper', { left: 1 }), { status: 404 });
});

test('OpenRouter tells what is left when the key may see it', async () => {
  const usage = async (answers) => {
    const dir = await mkdtemp(join(tmpdir(), 'credit-'));
    const fetch = async (url) => (answers[url.split('/').pop()] ? Response.json({ data: answers[url.split('/').pop()] }) : Response.json({}, { status: 403 }));
    return (await openRuns(dir, openStore(dir), new Map(), { env: { OPENROUTER_API_KEY: 'k' }, fetch }).getUsage()).credit.openrouter;
  };
  const all = await usage({ credits: { total_credits: 10, total_usage: 7.5 } });
  assert.deepEqual([all.left, all.total, all.live], [2.5, 10, true]);
  const own = await usage({ key: { limit: 5, limit_remaining: 1 } });
  assert.deepEqual([own.left, own.total, own.live], [1, 5, true]);
  const none = await usage({ key: { limit: null, limit_remaining: null } });
  assert.deepEqual([none.left, none.live], [null, false]);
});
