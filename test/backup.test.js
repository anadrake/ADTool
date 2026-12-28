import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openBackup } from '../src/backup.js';
import { openLibrary } from '../src/library.js';
import { openStore } from '../src/projects.js';
import { openRuns } from '../src/runs.js';
import { zip } from '../web/src/zip.js';

const PNG = Buffer.from('\x89PNG\r\n\x1a\n rest', 'latin1');
const project = (id, name) => ({ id, name, updatedAt: 1, searches: [], boxes: [] });

async function computer() {
  const folder = await mkdtemp(join(tmpdir(), 'backup-'));
  const parts = { store: openStore(folder), runs: openRuns(folder, null, new Map()), library: openLibrary(folder) };
  return { ...parts, ...openBackup(folder, parts) };
}
const pack = async (parts) => Buffer.concat(await Array.fromAsync(parts));

test('a backup brings everything to another computer and never replaces what is there', async () => {
  const old = await computer();
  const { url } = await old.store.addFile(PNG);
  await old.store.save('project-1', project('project-1', 'Lilies'));
  await old.store.save('project-2', project('project-2', 'Moths'));
  await old.runs.bringBack('project-1', [{ id: 'r', images: [{ id: 'i', status: 'done', url }] }]);
  await old.library.add({ box: { name: 'Prompt', text: 'A lily' } });
  const file = await pack(await old.make());

  const next = await computer();
  await next.store.save('project-2', project('project-2', 'Changed since'));
  assert.deepEqual(await next.bringBack(file), { projects: 1, items: 1, already: 1 });
  assert.equal((await next.store.load('project-1')).name, 'Lilies');
  assert.equal((await next.store.load('project-2')).name, 'Changed since');
  assert.equal((await next.runs.list('project-1'))[0].images[0].url, url);
  assert.deepEqual((await next.store.readFile(url.split('/').pop())).bytes, PNG);
  assert.deepEqual(await next.bringBack(file), { projects: 0, items: 0, already: 2 });
});

test('other files are refused, and nothing outside the app’s folders is touched', async () => {
  const { bringBack, make } = await computer();
  await assert.rejects(make(), { status: 400 });
  await assert.rejects(bringBack(Buffer.from('not a zip')), /not a backup/);
  await assert.rejects(bringBack(await pack(zip([{ name: '../../.env', bytes: Buffer.from('X=1') }]))), /not a backup/);
});
