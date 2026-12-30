import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { openStore } from '../src/projects.js';
import { openRuns } from '../src/runs.js';
import { openUpscaler } from '../src/upscale/index.js';
import { enlarge } from '../src/upscale/tiles.js';

/** Stands in for the model: every pixel becomes four by four of the same. */
const plain = async (tile, w, h) => Float32Array.from({ length: w * h * 48 }, (_, i) => {
  const plane = w * h * 16;
  const at = i % plane;
  return tile[(Math.floor(i / plane) * h + Math.floor(at / (w * 4) / 4)) * w + Math.floor((at % (w * 4)) / 4)];
});

test('the pieces of an upscaled picture end up where they belong', async () => {
  for (const [width, height, times] of [[500, 430, 4], [1700, 1300, 2]]) {
    const data = Uint8Array.from({ length: width * height * 4 }, (_, i) => (i % 4 === 3 ? 255 : (i * 7 + (i >> 9)) % 256));
    const large = await enlarge({ data, width, height }, plain, 3);
    assert.deepEqual([large.width, large.height], [width * times, height * times]);
    let wrong = 0;
    for (let y = 0; y < large.height; y += 3) {
      for (let x = 0; x < large.width; x += 3) {
        const [to, from] = [(y * large.width + x) * 4, (Math.floor(y / times) * width + Math.floor(x / times)) * 4];
        for (let c = 0; c < 4; c++) wrong += Math.abs(large.data[to + c] - data[from + c]) > 1;
      }
    }
    assert.equal(wrong, 0);
  }
  await assert.rejects(enlarge({ width: 4096, height: 4096 }, plain), /4K already/);
});

test('upscaling keeps the picture, makes a new version and costs nothing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'adtool-'));
  const store = openStore(dir);
  const picture = await sharp({ create: { width: 90, height: 120, channels: 3, background: '#d04020' } }).png().toBuffer();
  const model = { id: 'fake', label: 'Fake', envName: 'K', maxReferences: 2, makeImage: async () => ({ bytes: picture, cost: 0.5 }) };
  const runs = openRuns(dir, store, new Map([['fake', model]]), { env: { K: 'k' }, upscaler: openUpscaler() });
  const first = await runs.start('project-1', { model: 'fake', prompt: 'Red', count: 1, shape: '3:4', size: '1K' });
  await first.done;
  const larger = await runs.upscale('project-1', first.images[0].id);
  await larger.done;
  const [image] = larger.images;
  assert.deepEqual([image.status, image.thumb, larger.parent, larger.size, larger.upscaledFrom], ['done', first.images[0].url, first.images[0].id, '4K', '1K']);
  const { bytes } = await store.readFile(image.url.slice(7));
  const { width, height } = await sharp(bytes).metadata();
  assert.deepEqual([width, height], [360, 480]);
  const { channels } = await sharp(bytes).stats();
  assert.ok([0xd0, 0x40, 0x20].every((want, i) => Math.abs(channels[i].mean - want) < 8), channels.map((c) => c.mean).join(' '));
  assert.equal((await runs.getUsage()).spent, 0.5);
  await assert.rejects(runs.upscale('project-1', image.id), /4K already/);
  await assert.rejects(runs.upscale('project-1', 'nothing'), { status: 404 });
});
