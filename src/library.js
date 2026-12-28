import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SearchError } from './search/index.js';

/** Things kept for any project: boxes as they were on a canvas, newest first, in one file on this computer. */
export function openLibrary(folder) {
  const path = join(folder, 'library.json');
  let turn = Promise.resolve();

  async function list() {
    try {
      return JSON.parse(await readFile(path, 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') return [];
      throw err;
    }
  }

  // One change at a time, so two quick clicks can't lose one of them.
  function change(edit) {
    turn = turn.catch(() => {}).then(async () => {
      const items = edit(await list());
      await mkdir(folder, { recursive: true });
      await writeFile(`${path}.tmp`, JSON.stringify(items));
      await rename(`${path}.tmp`, path);
    });
    return turn;
  }

  return {
    list,

    async add({ box, id = randomUUID(), savedAt = Date.now() }) {
      const some = box?.images?.length || box?.ink || box?.picture || box?.colors?.length || (typeof box?.text === 'string' && box.text.trim());
      if (!some) throw new SearchError('There is nothing in it to save', 400);
      const item = { id: String(id), savedAt: Number(savedAt), box };
      // One that comes back takes its old place.
      await change((items) => [item, ...items.filter((i) => i.id !== item.id)].sort((a, b) => b.savedAt - a.savedAt));
      return item;
    },

    remove: (id) => change((items) => items.filter((i) => i.id !== id)),
  };
}
