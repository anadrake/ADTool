import { readFile, rename, writeFile } from 'node:fs/promises';
import { SearchError } from './search/index.js';

/** Keeps a key in .env, which git ignores. An empty value removes it. Nothing here ever sends a key to the page. */
export async function saveKey(path, name, value, env = process.env) {
  if (value && !/^[\w.-]{6,400}$/.test(value)) throw new SearchError('That doesn’t look like an API key', 400);
  const old = await readFile(path, 'utf8').catch((err) => {
    if (err.code === 'ENOENT') return '';
    throw err;
  });
  const lines = old.split('\n').filter((l) => !l.startsWith(`${name}=`));
  while (lines.at(-1) === '') lines.pop();
  if (value) lines.push(`${name}=${value}`);
  await writeFile(`${path}.tmp`, `${lines.join('\n')}\n`, { mode: 0o600 });
  await rename(`${path}.tmp`, path);
  if (value) env[name] = value;
  else delete env[name];
}
