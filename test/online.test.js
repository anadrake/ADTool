import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import * as online from '../web/demo/node.js';
import { loadReference } from '../src/references.js';
import { openSimilar } from '../src/similar/index.js';

const some = (length) => Uint8Array.from({ length }, (_, i) => (i * 31 + (i >> 3)) % 256);

test('the online version names files the same way as Node does', () => {
  for (const length of [0, 1, 55, 56, 63, 64, 65, 119, 120, 5000]) {
    const bytes = some(length);
    assert.equal(online.createHash('sha256').update(bytes).digest('hex'), createHash('sha256').update(bytes).digest('hex'), `${length} bytes`);
  }
});

test('its bytes read and write like a Buffer', () => {
  const ours = online.Bytes.from(some(70_000).buffer);
  const nodes = Buffer.from(some(70_000));
  assert.equal(ours.toString('base64'), nodes.toString('base64'));
  assert.deepEqual([...online.Bytes.from(nodes.toString('base64'), 'base64')], [...nodes]);
  assert.equal(online.Bytes.from('Städte ✓').toString(), 'Städte ✓');
  assert.equal(ours.subarray(4, 9).toString('latin1'), nodes.subarray(4, 9).toString('latin1'));
  assert.equal(ours.readUInt16LE(200), nodes.readUInt16LE(200));
  assert.equal(ours.readUInt32LE(201), nodes.readUInt32LE(201));
  assert.equal(online.Bytes.from('abcabc').lastIndexOf(online.Bytes.from('bc')), 4);
  assert.equal(online.Bytes.from('abc').lastIndexOf(online.Bytes.from('x')), -1);
});

test('a picture the page may not read goes to the model by its address', async () => {
  const image = { thumbUrl: 'https://museum/small.jpg', imageUrl: 'https://museum/large.jpg' };
  const fetch = async () => { throw new TypeError('Failed to fetch'); };
  assert.deepEqual(await loadReference(image, null, { fetch, byAddress: true }), { type: 'image/jpeg', url: image.thumbUrl });
  assert.equal(await loadReference(image, null, { fetch }), null);
});

test('without comparing by look, More Like This mixes the answers to its words', async () => {
  const asked = [];
  const fetch = async (url) => {
    if (url.includes('generativelanguage')) {
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ web: [], museum: ['poster', 'print'] }) }] } }], usageMetadata: {} });
    }
    if (url.startsWith('https://m/')) return new Response(Uint8Array.of(0xff, 0xd8, 0xff));
    if (!url.includes('artsmia')) throw new TypeError('Failed to fetch');
    asked.push(url);
    return Response.json({ hits: { total: 0, hits: [] } });
  };
  const similar = openSimilar({ look: null, store: {}, charge: (job) => job(), env: { GEMINI_API_KEY: 'k' }, fetch });
  const { results } = await similar.museums({ image: { thumbUrl: 'https://m/a.jpg', imageUrl: 'https://m/a.jpg' } });
  assert.equal(asked.length, 2);
  assert.ok(results.length > 1);
});
