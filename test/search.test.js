import test from 'node:test';
import assert from 'node:assert/strict';
import { getSearchesLeft, listProviders, searchByImage, searchImages, SearchError } from '../src/search/index.js';
import { services } from '../src/search/services.js';

const env = { WEB_SEARCH: 'on', SERPAPI_KEY: 'secret-key', SMITHSONIAN_KEY: 'secret-key', EUROPEANA_KEY: 'secret-key' };
const respond = (body, status = 200) => new Response(JSON.stringify(body), { status });
const reply = (body, status) => async () => respond(body, status);
const FIELDS = ['artist', 'height', 'id', 'imageUrl', 'license', 'pageUrl', 'source', 'thumbUrl', 'title', 'width'];

const google = {
  images_results: [{ title: 'Poster', thumbnail: 'https://t/1', original: 'https://o/1', link: 'https://www.pinterest.com/pin/1/', source: 'Pinterest' }],
  serpapi_pagination: { next: 'https://serpapi.com/next' },
};

const publicDomain = [{ content: 'https://creativecommons.org/publicdomain/mark/1.0/' }];
const rijksObject = (id, rights) => ({
  id: `https://id.rijksmuseum.nl/${id}`,
  identified_by: [{ type: 'Name', content: 'The Milkmaid' }],
  subject_of: [{ digitally_carried_by: [{ access_point: [{ id: 'https://iiif.micr.io/abc/full/max/0/default.jpg' }], referred_to_by: rights }] }],
});
const wellcomeImage = (id, license) => ({
  id, source: { id: 'w', title: 'Plate' }, thumbnail: { url: `https://iiif/image/${id}/info.json`, license: { id: license } },
});

const smithsonianRow = (id, access) => ({ content: {
  descriptiveNonRepeating: { record_ID: id, title: { content: 'Poster' }, guid: 'https://g/1', data_source: 'Cooper Hewitt', online_media: { media: [{ type: 'Images', idsId: id, usage: { access } }] } },
} });

// Each museum answers with one usable image and, where it can happen, one that must be left out.
const museumSites = {
  'collectionapi.metmuseum.org': (url) => {
    if (url.pathname.endsWith('/search')) return { total: 2, objectIDs: [1, 2] };
    return { objectID: 1, title: 'Print', primaryImageSmall: 'https://i/1', objectURL: 'https://m/1', isPublicDomain: url.pathname.endsWith('/1') };
  },
  'data.rijksmuseum.nl': (url) => ({
    orderedItems: url.searchParams.has('title') ? [{ id: 'https://id.rijksmuseum.nl/1' }, { id: 'https://id.rijksmuseum.nl/2' }] : [],
  }),
  'id.rijksmuseum.nl': (url) => rijksObject(1, url.pathname === '/1' ? publicDomain : []),
  'api.artic.edu': () => ({
    data: [
      { id: 1, title: 'Print', image_id: 'a', is_public_domain: true },
      { id: 2, title: 'In copyright', image_id: 'b', is_public_domain: false },
      { id: 3, title: 'No image', image_id: null, is_public_domain: true },
    ],
    pagination: { total_pages: 1 },
    config: { iiif_url: 'https://iiif' },
  }),
  'openaccess-api.clevelandart.org': () => ({
    data: [
      { id: 7, title: 'Print', url: 'https://m/7', share_license_status: 'CC0', images: { web: { url: 'https://i/7', width: '600', height: '900' } } },
      { id: 9, title: 'In copyright', url: 'https://m/9', share_license_status: 'Copyrighted', images: { web: { url: 'https://i/9' } } },
    ],
    info: { total: 2 },
  }),
  'api.si.edu': () => ({ response: { rowCount: 2, rows: [smithsonianRow('a', 'CC0'), smithsonianRow('b', 'Usage conditions apply')] } }),
  'api.wellcomecollection.org': () => ({ totalPages: 1, results: [wellcomeImage('a', 'pdm'), wellcomeImage('b', 'cc-by-nc')] }),
  'api.vam.ac.uk': () => ({
    info: { pages: 1 },
    records: [{ systemNumber: 'O1', objectType: 'Poster', _images: { _iiif_image_base_url: 'https://i/v/' } }],
  }),
  'search.artsmia.org': () => ({ hits: { total: { value: 3 }, hits: [
    { _source: { id: 1, title: 'Print', rights_type: 'Public Domain', image: 'valid', image_width: 1600, image_height: 800 } },
    { _source: { id: 2, title: 'In copyright', rights_type: 'In Copyright', image: 'valid', image_width: 9, image_height: 9 } },
    { _source: { id: 3, title: 'No image', rights_type: 'Public Domain', image: 'invalid' } },
  ] } }),
  'data.artmuseum.princeton.edu': () => ({ hits: { total: 2, hits: [
    { _source: { objectid: 1, displaytitle: 'Print', primaryimage: ['https://iiif/p'] } },
    { _source: { objectid: 2, displaytitle: 'No image', primaryimage: '' } },
  ] } }),
  'www.digitalcommonwealth.org': () => ({
    meta: { pages: { 'last_page?': true } },
    data: [
      { attributes: { id: 'commonwealth:1', title_info_primary_tsi: 'Print', exemplary_image_ssi: 'commonwealth:9' } },
      { attributes: { id: 'commonwealth:2', title_info_primary_tsi: 'No image' } },
    ],
  }),
  'www.loc.gov': () => ({ search: { hits: 4 }, results: [
    { pk: '1', title: 'Print /', created_published_date: '[1898]', collection: ['pos'], image: { full: 'https://i/1r.jpg' }, links: { item: 'https://m/1' } },
    { pk: '2', title: 'Too new', created_published_date: 'between 1920 and 1975', collection: ['pos'], image: { full: 'https://i/2r.jpg' }, links: { item: 'https://m/2' } },
    { pk: '3', title: 'No date', collection: ['pga'], image: { full: 'https://i/3r.jpg' }, links: { item: 'https://m/3' } },
    { pk: '4', title: 'Small picture only', created_published_date: '1898', collection: ['pos'], image: { full: 'https://i/4_150px.jpg' }, links: { item: 'https://m/4' } },
  ] }),
  'jpsearch.go.jp': () => ({ hit: 2, list: [
    { common: { id: '1', title: 'Print', contentsRightsType: 'ccby', thumbnailUrl: ['https://i/slideshow_s/1.jpg'], linkUrl: 'https://colbase/tnm/1' } },
    { common: { id: '2', title: 'In copyright', contentsRightsType: 'incr', thumbnailUrl: ['https://i/slideshow_s/2.jpg'], linkUrl: 'https://colbase/tnm/2' } },
  ] }),
  'query.wikidata.org': () => ({ results: { bindings: [{
    i: { value: 'http://www.wikidata.org/entity/Q1' }, img: { value: 'http://commons.wikimedia.org/wiki/Special:FilePath/Print.jpg' },
    museum: { value: 'http://www.wikidata.org/entity/Q23402' }, title: { value: 'Print' }, date: { value: '1889-01-01T00:00:00Z' },
  }] } }),
  'api.europeana.eu': () => ({ totalResults: 2, items: [
    { id: '/1/a', title: ['Print'], edmPreview: ['https://t/1?x=1'], rights: ['http://creativecommons.org/publicdomain/mark/1.0/'] },
    { id: '/1/b', title: ['No image'] },
  ] }),
};
const museumFetch = (down = []) => async (input) => {
  const url = new URL(input);
  if (down.includes(url.hostname)) return respond({}, 503);
  return respond(museumSites[url.hostname](url));
};
const museumIds = listProviders(env).filter((p) => p.kind === 'museum' && p.id !== 'museums').map((p) => p.id);

// The National Gallery is searched in a list on this computer, where these words fit one work.
const ONE = 'Saint James Major Tancredi';

test('every service returns the same shape and leaves out images it may not use', async () => {
  const web = await searchImages({ query: ONE, provider: 'serpapi' }, { env, fetch: reply(google) });
  assert.deepEqual(Object.keys(web.results[0]).sort(), FIELDS);
  for (const provider of museumIds) {
    const { results } = await searchImages({ query: ONE, provider }, { env, fetch: museumFetch() });
    assert.equal(results.length, 1, provider);
    assert.deepEqual(Object.keys(results[0]).sort(), FIELDS, provider);
    assert.ok(results[0].license, provider);
  }
});

test('all museums are searched together, and one being down does not stop the rest', async () => {
  const all = await searchImages({ query: ONE, provider: 'museums' }, { env, fetch: museumFetch() });
  assert.equal(new Set(all.results.map((r) => r.source)).size, museumIds.length);
  assert.deepEqual(all.unavailable, []);

  const some = await searchImages({ query: ONE, provider: 'museums' }, { env, fetch: museumFetch(['api.vam.ac.uk']) });
  assert.deepEqual(some.unavailable, ['V&A']);
  assert.equal(some.results.length, museumIds.length - 1);

  const none = museumFetch(Object.keys(museumSites));
  await assert.rejects(searchImages({ query: ONE, provider: 'museums' }, { env, fetch: none }), /None of the museums/);

  const noKeys = await searchImages({ query: ONE, provider: 'museums' }, { env: { WEB_SEARCH: 'on' }, fetch: museumFetch() });
  assert.equal(noKeys.results.length, museumIds.length - 2); // Smithsonian and Europeana need keys
  assert.deepEqual(noKeys.unavailable, []);
});

test('without web search, only museums are asked and only free works come back', async () => {
  const open = { ...env, WEB_SEARCH: undefined };
  const hosts = new Set();
  const watch = museumFetch();
  const fetch = (url, options) => {
    hosts.add(new URL(url).hostname);
    return watch(url, options);
  };
  const { provider, results } = await searchImages({ query: ONE }, { env: open, fetch });
  assert.equal(provider, 'museums');
  assert.ok(results.length >= 8);
  assert.ok(results.every((r) => ['Public domain', 'CC0'].includes(r.license)));
  for (const host of ['api.vam.ac.uk', 'data.artmuseum.princeton.edu', 'www.digitalcommonwealth.org', 'jpsearch.go.jp']) assert.ok(!hosts.has(host), host);

  const none = () => assert.fail('should not ask');
  for (const provider of ['serpapi', 'serper', 'vam', 'princeton']) await assert.rejects(searchImages({ query: ONE, provider }, { env: open, fetch: none }), { status: 403 });
  await assert.rejects(searchByImage({ image: Buffer.from([0xff, 0xd8]) }, { env: open, fetch: none }), { status: 403 });
  assert.deepEqual(await getSearchesLeft({ env: open, fetch: none }), { left: null, perMonth: null });
  assert.ok(listProviders(open).every((p) => ['museum', 'film'].includes(p.kind)));
});

test('the National Gallery list finds words in any order, without accents, and in pages', async () => {
  const find = async (query, page = 0) => searchImages({ query, page, provider: 'nga' }, { env: {} });
  assert.match((await find('horses tempesta')).results[0].artist, /Tempesta/);
  assert.ok((await find('cezanne')).results.length);
  assert.deepEqual((await find('cezanne')).results, (await find('Cézanne')).results);
  const [first, second] = [await find('portrait'), await find('portrait', 1)];
  assert.equal(first.hasMore, true);
  assert.notEqual(first.results[0].id, second.results[0].id);
  assert.deepEqual((await find('?!')).results, []);
});

test('museums are only asked again while they have more pages', async () => {
  const { hasMore } = await searchImages({ query: ONE, provider: 'museums' }, { env, fetch: museumFetch() });
  assert.equal(hasMore, false);
});

test('the default service is chosen by a setting', async () => {
  const out = await searchImages({ query: 'x' }, { env: { SEARCH_PROVIDER: 'cleveland' }, fetch: museumFetch() });
  assert.equal(out.provider, 'cleveland');
});

test('site limits and pages reach SerpApi', async () => {
  let asked;
  const fetch = async (url) => { asked = new URL(url); return respond(google); };
  await searchImages({ query: 'poster', site: 'pinterest.com', page: 2, provider: 'serpapi' }, { env, fetch });
  assert.equal(asked.searchParams.get('q'), 'poster site:pinterest.com');
  assert.equal(asked.searchParams.get('ijn'), '2');
});

test('errors never contain the key', async () => {
  const failures = [
    async (url) => { throw new Error(`failed ${url}`); },
    reply({ error: 'bad key secret-key' }, 401),
    reply({ error: 'oops secret-key' }),
  ];
  for (const fetch of failures) {
    await assert.rejects(searchImages({ query: 'x', provider: 'serpapi' }, { env, fetch }),
      (err) => !String(err.stack).includes('secret-key') && !err.cause);
  }
  const refused = async (url) => { throw new Error(`failed ${url}`); };
  await assert.rejects(searchImages({ query: 'x', provider: 'smithsonian' }, { env, fetch: refused }),
    (err) => !String(err.stack).includes('secret-key'));
  let asked;
  await searchImages({ query: 'x', provider: 'smithsonian' }, { env, fetch: (url) => { asked = url; return museumFetch()(url); } });
  assert.ok(!asked.includes('secret-key'));
  assert.ok(!JSON.stringify(listProviders(env)).includes('secret-key'));
});

test('an empty search result is not an error', async () => {
  const fetch = reply({ error: "Google hasn't returned any results for this query." });
  const out = await searchImages({ query: 'x', provider: 'serpapi' }, { env, fetch });
  assert.deepEqual(out.results, []);
});

test('bad input is refused before any search is spent', async () => {
  const fetch = () => assert.fail('should not search');
  const bad = [{ query: ' ' }, { query: 'x', site: 'a b' }, { query: 'x', page: -1 }, { query: 'x', provider: 'nope' }, { query: 'x', provider: 'museums', site: 'a.com' }];
  for (const input of bad) await assert.rejects(searchImages(input, { env, fetch }), { status: 400 });
  await assert.rejects(searchImages({ query: 'x', provider: 'serpapi' }, { env: { WEB_SEARCH: 'on' }, fetch }), /needs an API key/);
});

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const lensMatch = (link) => ({ title: 'Poster', thumbnail: `https://t/${link}`, image: `https://o/${link}`, link, source: 'Site' });
const lensFetch = (calls) => async (input, init) => {
  const url = new URL(input);
  calls.push({ url, init });
  if (url.pathname === '/image') return respond({ image_id: 'abc' });
  return respond({ visual_matches: ['https://in.pinterest.com/pin/1/', 'https://notpinterest.com/1', 'https://www.moma.org/1'].map(lensMatch) });
};

test('searching by image uploads it, then returns the shared shape', async () => {
  const calls = [];
  const { results } = await searchByImage({ image: jpeg, query: ' art nouveau ' }, { env, fetch: lensFetch(calls) });
  assert.equal(results.length, 3);
  assert.deepEqual(Object.keys(results[0]).sort(), FIELDS);
  assert.deepEqual(Buffer.from(await calls[0].init.body.get('image').arrayBuffer()), jpeg);
  assert.equal(calls[1].url.searchParams.get('image_id'), 'abc');
  assert.equal(calls[1].url.searchParams.get('q'), 'art nouveau');
});

test('searching by image can keep to one site', async () => {
  const calls = [];
  const { results } = await searchByImage({ image: jpeg, site: 'pinterest.com' }, { env, fetch: lensFetch(calls) });
  assert.deepEqual(results.map((r) => r.pageUrl), ['https://in.pinterest.com/pin/1/']);
  assert.equal(calls[1].url.searchParams.get('q'), 'pinterest');
});

test('searching by image refuses bad files before spending a search, and never shows the key', async () => {
  const fetch = () => assert.fail('should not search');
  for (const image of [undefined, Buffer.alloc(0), Buffer.from('<html>')]) {
    await assert.rejects(searchByImage({ image }, { env, fetch }), { status: 400 });
  }
  await assert.rejects(searchByImage({ image: Buffer.concat([jpeg, Buffer.alloc(500_000)]) }, { env, fetch }), { status: 413 });
  await assert.rejects(searchByImage({ image: jpeg }, { env: { WEB_SEARCH: 'on' }, fetch }), /needs an API key/);
  const refused = async (url) => { throw new Error(`failed ${url} secret-key`); };
  await assert.rejects(searchByImage({ image: jpeg }, { env, fetch: refused }), (err) => !String(err.stack).includes('secret-key'));
});

test('the searches left count carries no account details', async () => {
  const account = { api_key: 'secret-key', account_email: 'someone@example.com', total_searches_left: 12, searches_per_month: 250 };
  assert.deepEqual(await getSearchesLeft({ env, fetch: reply(account) }), { left: 12, perMonth: 250 });
  assert.deepEqual(await getSearchesLeft({ env: { WEB_SEARCH: 'on' }, fetch: () => assert.fail('should not ask') }), { left: null, perMonth: null });
});

test('every search service checks its own key and never repeats it', async () => {
  const refuse = async () => new Response('{}', { status: 401 });
  for (const service of services) {
    await assert.rejects(service.checkKey('secret-key', { fetch: refuse }), (err) => err instanceof SearchError && !/secret/.test(err.message), service.id);
  }
  const accept = async () => Response.json({ balance: 5, total_searches_left: 5, response: { rows: [], rowCount: 0 }, items: [], totalResults: 0 });
  for (const service of services) await service.checkKey('secret-key', { fetch: accept });
});

test('Serper steps in when SerpApi has no key or no searches left', async () => {
  const asked = [];
  const fetch = async (url, options = {}) => {
    asked.push(url);
    if (url.includes('serpapi.com')) return Response.json({}, { status: 429 });
    const { page } = JSON.parse(options.body);
    return Response.json({ images: [{ title: 'x', imageUrl: `https://o/${page}`, thumbnailUrl: `https://t/${page}`, link: 'https://www.pinterest.com/pin/1' }] });
  };
  const search = (keys) => searchImages({ query: 'poster', site: 'pinterest.com', provider: 'serpapi' }, { env: { WEB_SEARCH: 'on', ...keys }, fetch });
  assert.equal((await search({ SERPAPI_KEY: 'a', SERPER_KEY: 'b' })).results.length, 4);
  assert.match(asked[0], /serpapi/);
  assert.equal((await search({ SERPER_KEY: 'b' })).results.length, 4);
  await assert.rejects(search({ SERPAPI_KEY: 'a' }), { status: 429 });
  await assert.rejects(search({}), { status: 428 });
});
