import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStore } from '../src/projects.js';
import { openRuns } from '../src/runs.js';
import { addSamples } from '../src/samples.js';

test('a new app starts with sample projects, and only once', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'adtool-'));
  const store = openStore(folder);
  const runs = openRuns(folder, store, new Map());
  assert.equal(await addSamples(folder, { store, runs }), true);
  const projects = await store.list();
  assert.equal(projects.length, 4);
  for (const { id } of projects) {
    const { searches, boxes } = await store.load(id);
    for (const image of [...searches[0].results, ...boxes.flatMap((b) => b.images ?? [])]) {
      assert.match(image.license, /^(Public domain|CC0)$/);
      assert.ok((await store.readFile(image.imageUrl.split('/').pop())).bytes.length);
    }
  }
  assert.equal((await runs.list(projects[0].id))[0].images.length, 4);

  // Deleting them all keeps them away.
  for (const { id } of projects) await store.remove(id);
  assert.equal(await addSamples(folder, { store, runs }), false);
  assert.deepEqual(await store.list(), []);
});

test('the sample images all come from the museums, with their license', async () => {
  const { images } = JSON.parse(await readFile(new URL('../web/demo/library.json', import.meta.url), 'utf8'));
  for (const image of Object.values(images)) assert.match(image.license, /^(Public domain|CC0)$/, image.id);
});
