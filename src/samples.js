import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { makeSamples } from '../web/demo/samples.js';

const DEMO = new URL('../web/demo/', import.meta.url);

/** Puts a few sample projects in a new, empty app. Once there have been projects, it never adds any. */
export async function addSamples(folder, { store, runs }) {
  if (await access(join(folder, 'projects')).then(() => true, () => false)) return false;
  const library = JSON.parse(await readFile(new URL('library.json', DEMO), 'utf8'));
  const keep = async (path) => (await store.addFile(await readFile(new URL(`public/${path}`, DEMO)))).url;
  const files = Object.fromEntries(await Promise.all(Object.entries(library.images).map(async ([id, { file }]) => [id, await keep(file)])));
  const results = await Promise.all([1, 2, 3, 4].map((n) => keep(`results/create-${n}.webp`)));

  const picture = (id) => {
    const { file: _, ...image } = library.images[id];
    return { ...image, thumbUrl: files[id], imageUrl: files[id] };
  };
  const { projects, runs: made } = makeSamples(library, picture, (n) => results[n]);
  await runs.bringBack(projects[0].id, made);
  for (const project of projects) await store.save(project.id, project);
  return true;
}
