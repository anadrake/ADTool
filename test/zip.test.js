import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { zip } from '../web/src/zip.js';

test('a zip opens with the usual tools and gives the same files back', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'zip-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const files = [{ name: 'one.txt', bytes: Buffer.from('first') }, { name: 'Café 2.bin', bytes: Buffer.from([0, 255, 7, 0]) }];
  writeFileSync(join(folder, 'all.zip'), Buffer.concat(await Array.fromAsync(zip(files))));
  execFileSync('unzip', ['-tq', 'all.zip'], { cwd: folder });
  execFileSync('unzip', ['-q', 'all.zip', 'one.txt'], { cwd: folder });
  assert.equal(readFileSync(join(folder, 'one.txt'), 'utf8'), 'first');
});
