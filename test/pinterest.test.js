import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openApp } from '../src/app.js';
import { boardAddress, openPinterest, readFeed } from '../src/pinterest.js';

const folder = () => mkdtemp(join(tmpdir(), 'adtool-'));
const item = (n) => `<item><title>Lily &amp;amp; moth ${n}</title><link>https://www.pinterest.com/pin/${n}/</link><description>&lt;a href=&quot;x&quot;&gt;&lt;img src=&quot;https://i.pinimg.com/236x/aa/bb/cc/${n}.jpg&quot;&gt;&lt;/a&gt;</description></item>`;
const FEED = `<?xml version="1.0"?><rss><channel><title>Art &amp; Ink</title>${item(1)}${item(2)}<item><title>No picture</title><link>https://www.pinterest.com/pin/3/</link><description></description></item></channel></rss>`;

test('a feed becomes a named board whose pins lead back to Pinterest', () => {
  const { name, pins } = readFeed(FEED);
  assert.equal(name, 'Art & Ink');
  assert.equal(pins.length, 2);
  assert.deepEqual([pins[0].title, pins[0].thumbUrl, pins[0].imageUrl, pins[0].pageUrl], ['Lily & moth 1', 'https://i.pinimg.com/474x/aa/bb/cc/1.jpg', 'https://i.pinimg.com/736x/aa/bb/cc/1.jpg', 'https://www.pinterest.com/pin/1/']);
});

test('any copied link becomes the plain address of a board, and nothing outside Pinterest is opened', async () => {
  const never = () => assert.fail('nothing should be opened');
  const board = 'https://www.pinterest.com/ana/art-ink/';
  for (const text of ['pinterest.com/ana/art-ink', 'https://www.pinterest.co.uk/ana/art-ink/?invite=1', 'https://de.pinterest.com/ana/art-ink/a-section/']) assert.equal(await boardAddress(text, never), board);
  assert.equal(await boardAddress('https://www.pinterest.com/ana/_saved/', never), 'https://www.pinterest.com/ana/');
  for (const text of ['', 'flowers', 'https://pinterest.com.evil.com/a/b', 'https://www.pinterest.com/pin/123/', 'http://127.0.0.1/a/b', 'https://evil.com/pinterest.com/a']) await assert.rejects(boardAddress(text, never), { status: 400 });
  const hop = (to) => async () => new Response(null, { status: 302, headers: { location: to } });
  assert.equal(await boardAddress('https://pin.it/abc', hop(`${board}?x=1`)), board);
  await assert.rejects(boardAddress('https://pin.it/abc', hop('http://192.168.0.1/a/b')), { status: 400 });
});

test('a board is linked only if it opens, once, and can be unlinked', async () => {
  const asked = [];
  const fetch = async (url) => {
    asked.push(url);
    return url.includes('secret') ? new Response('', { status: 404 }) : new Response(FEED);
  };
  const home = await folder();
  const pinterest = openPinterest(home, { fetch });
  const { id } = await pinterest.link('pinterest.com/ana/art-ink');
  assert.equal((await pinterest.link('https://www.pinterest.com/ana/art-ink/')).id, id);
  await assert.rejects(pinterest.link('pinterest.com/ana/secret'), { status: 404 });
  const { boards } = await openPinterest(home, { fetch }).list();
  assert.deepEqual(boards.map((b) => [b.id, b.name, b.pictures.length]), [[id, 'Art & Ink', 2]]);
  assert.equal(asked[0], 'https://www.pinterest.com/ana/art-ink.rss');
  assert.equal((await pinterest.open(id)).pins.length, 2);
  assert.doesNotMatch(await readFile(join(home, 'pinterest.json'), 'utf8'), /Ink|pinimg/); // Pinterest's own data isn't kept
  await pinterest.unlink(id);
  assert.equal((await pinterest.list()).boards.length, 0);
});

/** A small Pinterest: one account with two pages of boards. */
function account({ personal = false, tokens = ['first', 'second'] } = {}) {
  const seen = [];
  const fetch = async (address, { headers, body } = {}) => {
    const url = new URL(address);
    seen.push({ path: url.pathname, auth: headers?.Authorization, body: body && Object.fromEntries(body) });
    if (url.pathname === '/v5/oauth/token') return Response.json({ access_token: tokens.shift(), refresh_token: 'again', expires_in: 2_592_000 });
    if (url.pathname === '/v5/user_account') return Response.json({ username: 'ana' });
    if (personal) return Response.json({ code: 6410 }, { status: 403 });
    if (headers.Authorization !== 'Bearer first' && headers.Authorization !== 'Bearer second') return new Response('{}', { status: 401 });
    const next = url.searchParams.get('bookmark');
    if (url.pathname === '/v5/boards') return Response.json(next ? { items: [{ id: '2', name: 'Type', pin_count: 3, privacy: 'SECRET' }], bookmark: null } : { items: [{ id: '1', name: 'Color', pin_count: 120, media: { image_cover_url: 'https://i.pinimg.com/400x300/a.jpg', pin_thumbnail_urls: [] } }], bookmark: 'b' });
    const picture = (n) => ({ '600x': { url: `https://i.pinimg.com/600x/${n}.jpg`, width: 600, height: 900 }, '1200x': { url: `https://i.pinimg.com/1200x/${n}.jpg`, width: 1200, height: 1800 } });
    return Response.json(next ? { items: [{ id: '12', media: { media_type: 'multiple_images', items: [{ images: picture('c') }] } }] } : { items: [{ id: '11', title: 'Lily', media: { media_type: 'image', images: picture('b') } }, { id: '13', media: {} }], bookmark: 'more' });
  };
  return { fetch, seen };
}
const app = { id: '1234567', secret: 'abcdef0123456789' };
/** Node's own fetch plays the browser that comes back from Pinterest. */
async function signIn(pinterest, port, words = {}) {
  const { url } = await pinterest.connect(app);
  const asked = new URL(url).searchParams;
  return globalThis.fetch(`http://localhost:${port}/?${new URLSearchParams({ code: 'yes', state: asked.get('state'), ...words })}`);
}

test('an account connects, and shows every board and pin, a page at a time', async () => {
  const { fetch, seen } = account();
  const home = await folder();
  const pinterest = openPinterest(home, { fetch, port: 43181 });
  assert.equal((await signIn(pinterest, 43181, { state: 'someone else' })).status, 404);
  assert.equal((await pinterest.list()).account, null);
  assert.match(await (await signIn(pinterest, 43181)).text(), /is connected/);
  assert.equal(seen[0].body.redirect_uri, 'http://localhost:4318/');
  const state = await pinterest.list();
  assert.deepEqual([state.account, state.waiting, state.boards.map((b) => b.name)], ['ana', false, ['All Pins', 'Color', 'Type']]);
  assert.doesNotMatch(JSON.stringify(state), /abcdef0123456789|first|again/); // the page never gets the keys
  assert.equal((await stat(join(home, 'pinterest.json'))).mode & 0o777, 0o600);
  const { pins, after } = await pinterest.open('1');
  assert.deepEqual([pins.length, pins[0].title, pins[0].width, after], [1, 'Lily', 1200, 'more']);
  assert.equal((await pinterest.open('1', after)).pins[0].imageUrl, 'https://i.pinimg.com/1200x/c.jpg');
  await assert.rejects(pinterest.open('../user_account'), { status: 404 });
  await pinterest.disconnect();
  assert.doesNotMatch(await readFile(join(home, 'pinterest.json'), 'utf8'), /secret|token/);
});

test('a sign-in that ran out is renewed once, and a personal account is told what to change', async () => {
  const old = account({ tokens: ['expired', 'second'] });
  const first = openPinterest(await folder(), { fetch: old.fetch, port: 43182 });
  await signIn(first, 43182);
  assert.equal((await first.list()).boards.length, 3);
  assert.equal(old.seen.filter((s) => s.body?.grant_type === 'refresh_token').length, 1);
  const second = openPinterest(await folder(), { fetch: account({ personal: true }).fetch, port: 43183 });
  await signIn(second, 43183);
  assert.match((await second.list()).problem, /business account/);
});

test('without a computer of its own the app has no Pinterest, and board links can be left out', async () => {
  const { answer } = openApp({ folder: await folder(), envFile: '', look: null, env: {} });
  assert.deepEqual(await answer({ path: '/api/pinterest' }), { on: false, boards: [] });
  const plain = openPinterest(await folder(), { links: () => false, fetch: () => assert.fail('nothing should be opened') });
  assert.equal((await plain.list()).links, false);
  await assert.rejects(plain.link('pinterest.com/ana/art-ink'), { status: 404 });
});
