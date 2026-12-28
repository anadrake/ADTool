import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openLibrary } from '../src/library.js';
import { addPrompt, addSketch, editBox, keyOf, kindOf, newProject, placeBox, putImage, recipeOf } from '../web/src/project.js';

const image = (id) => ({ id, title: id, thumbUrl: `/files/${id}`, imageUrl: `/files/${id}` });

test('the library keeps things newest first, and an undone removal takes its old place', async () => {
  const library = openLibrary(await mkdtemp(join(tmpdir(), 'adtool-')));
  assert.deepEqual(await library.list(), []);
  const first = await library.add({ box: { name: 'Prompt', text: 'A lily' }, savedAt: 1 });
  await Promise.all([library.add({ box: { name: 'Prompt', text: 'A moth' }, savedAt: 2 }), library.add({ box: { name: 'Sketch', ink: 'M1 1L2 2' }, savedAt: 3 })]);
  await library.remove(first.id);
  assert.equal((await library.list()).length, 2);
  await library.add(first);
  assert.deepEqual((await library.list()).map((i) => i.savedAt), [3, 2, 1]);
  await assert.rejects(library.add({ box: { name: 'Prompt', text: ' ' } }), { status: 400 });
});

test('something saved is known by what it holds, not by where it lies', () => {
  const p = addPrompt(newProject(''), ' A lily ');
  assert.equal(keyOf(p.boxes[0]), keyOf({ name: 'Prompt', text: 'A lily' }));
  assert.deepEqual([{ text: 'x' }, { ink: '' }, { images: [image('a')] }, { images: [image('a'), image('b')] }].map(kindOf), ['prompts', 'sketches', 'images', 'searches']);
});

test('a saved group comes back whole, and its images are never on the canvas twice', () => {
  const p = putImage(newProject(''), image('a'));
  const next = placeBox(p, { name: 'Lilies', images: [image('a'), image('b')] }, { x: 40, y: 50 });
  assert.equal(next.boxes.length, 1);
  assert.deepEqual([next.boxes[0].name, next.boxes[0].images.length, next.boxes[0].x], ['Lilies', 2, 40]);
  assert.equal(placeBox(next, { name: 'Added Image', images: [image('a')] }, { x: 500, y: 0 }).boxes.length, 2);
});

test('a sketch is used once it has a drawing, and always gets a place among the references', () => {
  let p = addSketch(newProject(''));
  assert.equal(recipeOf(p, 14), null);
  p = editBox(p, p.boxes[0].id, { ink: 'M1 1L9 9' });
  assert.match(recipeOf(p, 14).prompt, /^Image 1: a rough sketch.*general layout[^]*\n\nMake a finished image from the sketch\.$/);
  p = editBox(p, p.boxes[0].id, { follow: 'closely' });
  p = placeBox(p, { name: 'Lilies', images: ['a', 'b', 'c'].map(image) });
  const recipe = recipeOf(p, 3);
  assert.deepEqual([recipe.references.length, recipe.references[2].ink, recipe.left], [3, 'M1 1L9 9', 1]);
  assert.match(recipe.prompt, /Images 1 to 2: copy.*Image 3: a rough sketch.*Keep every shape/s);
});
