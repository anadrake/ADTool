import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openStore } from '../src/projects.js';
import { openRuns } from '../src/runs.js';

test('high variance gives every image its own direction, medium leaves the prompt alone', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'adtool-'));
  let sent = [];
  const model = { id: 'fake', label: 'Fake', envName: 'K', maxReferences: 2, makeImage: async ({ prompt }) => { sent.push(prompt); return { bytes: Buffer.from('\x89PNG and the rest', 'latin1'), cost: 0 }; } };
  const runs = openRuns(dir, openStore(dir), new Map([['fake', model]]), { env: { K: 'k' } });
  const make = async (more) => {
    sent = [];
    const run = await runs.start('project-1', { model: 'fake', prompt: 'A lily', count: 8, shape: '3:4', size: '1K', ...more });
    await run.done;
    return run;
  };
  const run = await make({ variance: 'high' });
  assert.equal(new Set(sent).size, 8);
  assert.ok(sent.every((p) => p.startsWith('A lily\n\n')));
  assert.deepEqual([run.prompt, run.variance], ['A lily', 'high']); // the added words are not kept as yours
  await make({ variance: 'low' });
  assert.equal(new Set(sent).size, 1);
  assert.match(sent[0], /^A lily\n\nStay as close/);
  await make({});
  assert.deepEqual([...new Set(sent)], ['A lily']);
  await assert.rejects(runs.start('project-1', { model: 'fake', prompt: 'A lily', count: 1, shape: '3:4', size: '1K', variance: 'wild' }), { status: 400 });
});
