import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

// The page's code needs a browser, so only the function that breaks the lines is read from it.
const code = await readFile(new URL('../web/src/Letters.jsx', import.meta.url), 'utf8');
const { linesOf } = await import(`data:text/javascript,${encodeURIComponent(code.slice(code.indexOf('const WIDE'), code.indexOf('/** Huge letters')))}`);

test('the big letters break into lines that fill the box', () => {
  const lines = (text) => linesOf(text).map((l) => l.line);
  assert.deepEqual(lines('Make something'), ['MAKE', 'SOMETHING']);
  assert.deepEqual(lines('fox'), ['FOX']);
  assert.deepEqual(lines('purple silk waves over a quiet sea'), ['PURPLE SILK', 'WAVES OVER A', 'QUIET SEA']);
  const long = linesOf('a very long prompt that keeps going on and on until nobody can read it anymore at all');
  assert.ok(long.length <= 4);
  assert.ok(long.map((l) => l.line).join(' ').length <= 70);
  assert.ok(Math.abs(long.at(-1).y - 571) < 1); // the last line stands at the bottom
  const comma = linesOf('a red fox,').at(-1);
  assert.ok(comma.y + comma.size * 0.125 < 584); // and a comma isn't cut off
});
