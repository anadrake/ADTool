import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SearchError } from './search/index.js';

const PROJECT_ID = /^[a-z0-9-]{8,64}$/i;
const FILE_NAME = /^[a-f0-9]{64}\.(jpg|png|webp|mp4|webm)$/;
const TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm' };

/** Projects and pictures, kept as plain files in one folder on this computer. */
export function openStore(folder) {
  const projects = join(folder, 'projects');
  const files = join(folder, 'files');
  const deleted = join(folder, 'deleted');

  const projectPath = (id) => {
    if (!PROJECT_ID.test(id)) throw new SearchError('Unknown project', 404);
    return join(projects, `${id}.json`);
  };

  // Written beside the old copy and then swapped in, so a crash can't leave half a project.
  async function replace(path, data) {
    const draft = `${path}.${randomUUID()}.tmp`;
    await writeFile(draft, data);
    await rename(draft, path);
  }

  async function load(id) {
    try {
      return JSON.parse(await readFile(projectPath(id), 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') throw new SearchError('That project is not on this computer', 404);
      throw err;
    }
  }

  async function move(from, to) {
    await rename(from, to).catch((err) => {
      throw err.code === 'ENOENT' ? new SearchError('That project is not on this computer', 404) : err;
    });
  }

  return {
    load,

    async save(id, project) {
      const path = projectPath(id);
      if (project?.id !== id || !Array.isArray(project.searches) || !Array.isArray(project.boxes)) {
        throw new SearchError('That is not a project', 400);
      }
      await mkdir(projects, { recursive: true });
      await replace(path, JSON.stringify(project));
    },

    /** Copies a project under a new id. */
    async copy(id) {
      const project = await load(id);
      const now = Date.now();
      const twin = { ...project, id: randomUUID(), name: `${project.name} copy`, createdAt: now, updatedAt: now };
      await replace(projectPath(twin.id), JSON.stringify(twin));
      return { id: twin.id };
    },

    /** Moves a project out of the list. Its file is kept, so it can come back. */
    async remove(id) {
      const path = projectPath(id);
      await mkdir(deleted, { recursive: true });
      await move(path, join(deleted, `${id}.json`));
    },

    async restore(id) {
      const path = projectPath(id);
      await move(join(deleted, `${id}.json`), path);
    },

    /** Newest first, with a few pictures for each card. */
    async list() {
      const names = await readdir(projects).catch(() => []);
      const all = await Promise.all(names.filter((n) => n.endsWith('.json')).map((n) => load(n.slice(0, -5)).catch(() => null)));
      return all
        .filter(Boolean)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map((p) => ({
          id: p.id,
          name: p.name,
          updatedAt: p.updatedAt,
          note: p.searches.map((s) => s.query).filter(Boolean).join(', ') || p.boxes.find((b) => b.text)?.text || '',
          pictures: p.boxes.flatMap((b) => b.images ?? []).slice(0, 3).map((i) => i.thumbUrl),
        }));
    },

    /** Keeps a picture or video and returns the address the page can show it from. */
    async addFile(bytes) {
      const type = imageType(bytes) ?? videoType(bytes);
      if (!type) throw new SearchError('Use a JPG, PNG or WebP image, or an MP4 or WebM video', 400);
      const name = `${createHash('sha256').update(bytes).digest('hex')}.${type}`;
      await mkdir(files, { recursive: true });
      await replace(join(files, name), bytes);
      return { url: `/files/${name}` };
    },

    async readFile(name) {
      if (!FILE_NAME.test(name)) throw new SearchError('Not found', 404);
      try {
        return { type: TYPES[name.split('.')[1]], bytes: await readFile(join(files, name)) };
      } catch (err) {
        if (err.code === 'ENOENT') throw new SearchError('Not found', 404);
        throw err;
      }
    },
  };
}

export function imageType(b) {
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg';
  if (b.subarray(0, 4).toString('latin1') === '\x89PNG') return 'png';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

/** MP4 covers MOV files too, which are built the same way. */
export function videoType(b) {
  if (b.subarray(4, 8).toString('latin1') === 'ftyp') return 'mp4';
  if (b.subarray(0, 4).toString('latin1') === '\x1a\x45\xdf\xa3') return 'webm';
  return null;
}
