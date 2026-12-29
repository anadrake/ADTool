import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { fits, zip } from '../web/src/zip.js';
import { SearchError } from './search/index.js';

const FOLDERS = ['projects', 'runs', 'files'];
const KEPT = /(?:^|\/)(?:(projects|runs)\/([a-z0-9-]{8,64})\.json|(files)\/([a-f0-9]{64}\.(?:jpg|png|webp|mp4|webm))|(library)\.json)$/i;

/** One file with every project, picture, result and saved thing. Keys are left out. */
export function openBackup(folder, { store, runs, library }) {
  async function make() {
    const inside = await Promise.all(FOLDERS.map(async (f) => (await readdir(join(folder, f)).catch(() => [])).map((name) => `${f}/${name}`)));
    const names = [...inside.flat(), 'library.json'].filter((name) => KEPT.test(name));
    const sizes = await Promise.all(names.map((name) => stat(join(folder, name)).then((s) => s.size, () => null)));
    const there = names.filter((_, i) => sizes[i] !== null);
    if (!there.length) throw new SearchError('There is nothing to back up yet', 400);
    if (!fits(there.length, sizes.reduce((a, b) => a + b, 0))) throw new SearchError('Your work is too large for one backup file. Copy the app’s data folder instead', 413);
    return zip((async function* read() {
      for (const name of there) yield { name, bytes: await readFile(join(folder, name)) };
    })());
  }

  /** Adds what a backup holds and this computer doesn't. Work that is already here is never replaced. */
  async function bringBack(bytes) {
    const found = { projects: new Map(), runs: new Map(), files: new Map(), library: [] };
    for (const { name, data } of unzip(bytes)) {
      const [, kind, id, files, picture, shelf] = KEPT.exec(name) ?? [];
      if (kind) found[kind].set(id, data);
      else if (files) found.files.set(picture, data);
      else if (shelf) found.library = parse(data());
    }
    if (!Array.isArray(found.library)) throw notOurs();
    const projects = [...found.projects].map(([id, data]) => [id, parse(data())]);
    if (!projects.length && !found.library.length) throw notOurs();

    for (const data of found.files.values()) await store.addFile(data());
    const here = new Set((await store.list()).map((p) => p.id));
    const fresh = projects.filter(([id]) => !here.has(id));
    for (const [id, project] of fresh) {
      const results = found.runs.has(id) ? parse(found.runs.get(id)()) : [];
      if (!Array.isArray(results)) throw notOurs();
      await store.save(id, project);
      if (results.length) await runs.bringBack(id, results);
    }
    const saved = new Set((await library.list()).map((i) => i.id));
    const items = found.library.filter((i) => !saved.has(i.id));
    for (const item of items) await library.add(item);
    return { projects: fresh.length, items: items.length, already: projects.length - fresh.length };
  }

  return { make, bringBack };
}

const notOurs = () => new SearchError('That is not a backup from this app', 400);

function parse(data) {
  try {
    return JSON.parse(data.toString('utf8'));
  } catch {
    throw notOurs();
  }
}

/** Lists the files in a zip, also one that was unpacked and zipped again. Each is only read when asked for. */
function unzip(bytes) {
  try {
    const end = bytes.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
    let at = bytes.readUInt32LE(end + 16);
    return Array.from({ length: bytes.readUInt16LE(end + 10) }, () => {
      if (bytes.readUInt32LE(at) !== 0x02014b50) throw notOurs();
      const [method, size, start] = [bytes.readUInt16LE(at + 10), bytes.readUInt32LE(at + 20), bytes.readUInt32LE(at + 42)];
      const [title, extra, note] = [28, 30, 32].map((o) => bytes.readUInt16LE(at + o));
      const name = bytes.toString('utf8', at + 46, at + 46 + title);
      at += 46 + title + extra + note;
      const data = () => {
        const from = start + 30 + bytes.readUInt16LE(start + 26) + bytes.readUInt16LE(start + 28);
        const packed = bytes.subarray(from, from + size);
        return method ? inflateRawSync(packed, { maxOutputLength: 200_000_000 }) : packed;
      };
      return { name, data };
    });
  } catch {
    throw notOurs();
  }
}
