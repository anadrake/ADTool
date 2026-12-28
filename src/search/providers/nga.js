import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import { SearchError } from '../http.js';

export const id = 'nga';
export const label = 'National Gallery of Art, Washington';
export const kind = 'museum';
export const supportsSite = false;
export const isConfigured = () => true;
export const local = true; // Searched on this computer, only its pictures come from the web.

const PER_PAGE = 60;

// The gallery has no search service, but it publishes its catalog as CC0 files.
// scripts/build-nga-index.py turned those into this list of its open access images.
let works;
async function load() {
  works ??= readFile(new URL('../catalogs/nga.json.gz', import.meta.url)).then(promisify(gunzip)).then((text) =>
    JSON.parse(text).map((w) => ({ w, name: plain(`${w[1]} ${w[2]}`), all: plain(w.slice(1, 7).join(' ')) })),
  );
  try {
    return await works;
  } catch {
    works = undefined;
    throw new SearchError(`Could not open the ${label} catalog`);
  }
}

export async function search({ query, page }) {
  // "posters" also finds "poster".
  const words = plain(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w));
  if (!words.length) return { results: [], hasMore: false };
  const found = (await load()).filter((x) => words.every((w) => startsWord(x.all, w)));
  // Works with the words in their title or artist come first.
  const score = (x) => words.filter((w) => startsWord(x.name, w)).length;
  found.sort((a, b) => score(b) - score(a));
  const from = page * PER_PAGE;
  return { results: found.slice(from, from + PER_PAGE).map((x) => toResult(x.w)), hasMore: from + PER_PAGE < found.length };
}

const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const startsWord = (text, word) => {
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) if (!i || !/[\p{L}\p{N}]/u.test(text[i - 1])) return true;
  return false;
};

function toResult([objectId, title, artist, date, , , , image, width, height]) {
  const base = `https://api.nga.gov/iiif/${image}`;
  return {
    id: `nga:${objectId}`,
    title: [title, date].filter(Boolean).join(', '),
    thumbUrl: `${base}/full/!400,400/0/default.jpg`,
    imageUrl: `${base}/full/!2000,2000/0/default.jpg`,
    pageUrl: `https://www.nga.gov/artworks/${objectId}`,
    source: label,
    artist: artist || null,
    license: 'CC0',
    width: Number(width) || null,
    height: Number(height) || null,
  };
}
