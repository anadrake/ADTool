import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findPalettes, PALETTES } from '../web/src/palettes.js';
import { addPalette, editSearch, isEmptySearch, newProject, paletteOf, placeBox, searchOf, setKind, setMake, showPalettes, startSearch } from '../web/src/project.js';

const count = (words, family) => findPalettes(words, family).length;

test('palettes are found by colors, moods, things and names', () => {
  assert.equal(PALETTES.length, 348);
  assert.equal(count(''), 348);
  const found = { moss: 57, dusk: 27, warm: 122, pastel: 72, night: 39, olive: 42, 'red and blue': 27 };
  for (const [words, many] of Object.entries(found)) assert.equal(count(words), many, words);
  assert.equal(count('', 'green'), 119);
  assert.ok(findPalettes('dusk', 'green').every((p) => p.colors.some((c) => c.family === 'green')));
  assert.equal(count('bicycle'), 0);
  assert.equal(count('constructor'), 0);
});

test('a palette search copes with unfinished words and plurals', () => {
  assert.equal(count('autum'), count('autumn'));
  assert.equal(count('warm gr'), count('warm'));
  assert.equal(count('Blues'), count('blue'));
});

test('looking for palettes leaves the image search as it was', () => {
  const searched = editSearch(newProject(), undefined, {});
  const p = editSearch(searched, searchOf(searched).id, { query: 'owl', ran: 'owl', hasRun: true });
  const looking = showPalettes(p);
  assert.ok(searchOf(looking).palettes.shown);
  assert.equal(searchOf(looking).query, 'owl');
  const back = setKind(looking, 'image');
  assert.equal(searchOf(back).palettes.shown, false);
  assert.equal(searchOf(back).id, searchOf(p).id);
  assert.ok(!searchOf(setKind(looking, 'video')).palettes?.shown);
  assert.ok(!searchOf(startSearch(looking)).palettes);
  const blank = showPalettes(newProject());
  assert.ok(isEmptySearch(searchOf(blank)));
  assert.ok(searchOf(setMake(blank, 'video')).palettes.shown);
  assert.ok(!isEmptySearch(searchOf(editSearch(blank, searchOf(blank).id, { palettes: { shown: true, words: 'dusk', family: '' } }))));
});

test('a found palette takes the place of the one on the canvas', () => {
  const { name, colors } = findPalettes('dusk')[0];
  const p = placeBox(addPalette(newProject()), { name, colors: colors.map((c) => c.hex) });
  assert.equal(p.boxes.length, 1);
  assert.equal(paletteOf(p).name, name);
});
