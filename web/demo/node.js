// The parts of Node that the app uses, for the online version, where the app's own code runs in the page.
// Files live in the browser's own storage (IndexedDB), under the same paths as on a computer.

const HEX = Array.from({ length: 256 }, (_, n) => n.toString(16).padStart(2, '0'));

/** The few things the app does with a Buffer. */
export class Bytes extends Uint8Array {
  static from(from, encoding = 'utf8') {
    if (typeof from !== 'string') return new Bytes(from);
    if (encoding === 'utf8') return new Bytes(new TextEncoder().encode(from).buffer);
    const text = encoding === 'base64' ? atob(from) : from;
    const bytes = new Bytes(text.length);
    for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
    return bytes;
  }

  toString(encoding = 'utf8', from = 0, to = this.length) {
    const part = this.subarray(from, to);
    if (encoding === 'utf8') return new TextDecoder().decode(part);
    if (encoding === 'hex') return Array.from(part, (b) => HEX[b]).join('');
    let text = '';
    for (let i = 0; i < part.length; i += 0x8000) text += String.fromCharCode(...part.subarray(i, i + 0x8000));
    return encoding === 'base64' ? btoa(text) : text;
  }

  readUInt16LE(at) { return this[at] | (this[at + 1] << 8); }
  readUInt32LE(at) { return (this.readUInt16LE(at) | (this.readUInt16LE(at + 2) << 16)) >>> 0; }

  lastIndexOf(bytes) {
    if (typeof bytes === 'number') return super.lastIndexOf(bytes);
    for (let at = this.length - bytes.length; at >= 0; at--) if (bytes.every((b, i) => this[at + i] === b)) return at;
    return -1;
  }
}

globalThis.Buffer ??= Bytes;

// Files

let opening;
const open = () => (opening ??= new Promise((done, fail) => {
  const request = indexedDB.open('adtool', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('files');
  request.onsuccess = () => done(request.result);
  request.onerror = () => fail(request.error);
}));

/** Runs one step on the stored files, and waits until it is really saved. */
async function files(mode, step) {
  const at = (await open()).transaction('files', mode);
  return new Promise((done, fail) => {
    let answer;
    step(at.objectStore('files'), (value) => { answer = value; });
    at.oncomplete = () => done(answer);
    at.onerror = at.onabort = () => fail(at.error);
  });
}

const missing = (path) => Object.assign(new Error(`${path} is not there`), { code: 'ENOENT' });

async function load(path) {
  const found = await files('readonly', (all, give) => { all.get(path).onsuccess = (e) => give(e.target.result); });
  if (found === undefined) throw missing(path);
  return found;
}

/** Reads a stored file, or with a URL, one that came with the app. */
export async function readFile(path, encoding) {
  if (path instanceof URL) {
    const res = await fetch(path);
    if (!res.ok) throw missing(path);
    return Bytes.from(await res.arrayBuffer());
  }
  const found = await load(path);
  if (encoding) return typeof found === 'string' ? found : Bytes.from(found).toString(encoding);
  return Bytes.from(found);
}
// A plain copy, because storage doesn't know the class above.
export const writeFile = (path, data) => files('readwrite', (all) => { all.put(typeof data === 'string' ? data : new Uint8Array(data), path); });
export const mkdir = async () => {};
export const access = async (path) => { await load(path); };
export const stat = async (path) => ({ size: Bytes.from(await load(path)).length });

export async function rename(from, to) {
  const moved = await files('readwrite', (all, give) => {
    all.get(from).onsuccess = ({ target: { result } }) => {
      if (result === undefined) return;
      all.put(result, to);
      all.delete(from);
      give(true);
    };
  });
  if (!moved) throw missing(from);
}

export async function readdir(folder) {
  const start = `${folder}/`;
  const paths = await files('readonly', (all, give) => { all.getAllKeys(IDBKeyRange.bound(start, `${start}\uffff`)).onsuccess = (e) => give(e.target.result); });
  return paths.map((p) => p.slice(start.length)).filter((name) => !name.includes('/'));
}

export const join = (...parts) => parts.join('/');

// Other tools

export const randomUUID = () => crypto.randomUUID();
export const promisify = (work) => (...values) => new Promise((done, fail) => { work(...values, (err, value) => (err ? fail(err) : done(value))); });

/** Some hosts unpack a .gz file on the way, and then there is nothing left to do. */
export function gunzip(bytes, done) {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return done(null, bytes);
  const open = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(open).arrayBuffer().then((all) => done(null, Bytes.from(all)), done);
}

/** Backups made by the app aren't compressed, so this only comes up when one was unpacked and zipped again. */
export function inflateRawSync() {
  throw new Error('Not in a browser');
}

/** SHA-256. The browser has its own, but only one that answers later, and the app asks for the answer at once. */
export function createHash() {
  const parts = [];
  return {
    update(bytes) { parts.push(bytes); return this; },
    digest: () => sha256(Bytes.from(parts[0])).toString('hex'),
  };
}

const primes = Array.from({ length: 312 }, (_, n) => n).filter((n) => n > 1 && !Array.from({ length: n }, (_, d) => d).some((d) => d > 1 && n % d === 0));
const bits = (n, root) => ((n ** (1 / root) % 1) * 2 ** 32) | 0;
const START = primes.slice(0, 8).map((p) => bits(p, 2));
const ROUNDS = primes.map((p) => bits(p, 3));
const turn = (x, n) => (x >>> n) | (x << (32 - n));

function sha256(bytes) {
  const all = new Uint8Array(((bytes.length + 72) >> 6) << 6);
  all.set(bytes);
  all[bytes.length] = 0x80;
  const view = new DataView(all.buffer);
  view.setUint32(all.length - 8, Math.floor(bytes.length / 2 ** 29));
  view.setUint32(all.length - 4, bytes.length << 3);

  const sum = Int32Array.from(START);
  const w = new Int32Array(64);
  for (let at = 0; at < all.length; at += 64) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) w[i] = view.getInt32(at + i * 4);
      else {
        const [a, b] = [w[i - 15], w[i - 2]];
        w[i] = w[i - 16] + w[i - 7] + (turn(a, 7) ^ turn(a, 18) ^ (a >>> 3)) + (turn(b, 17) ^ turn(b, 19) ^ (b >>> 10));
      }
    }
    let [a, b, c, d, e, f, g, h] = sum;
    for (let i = 0; i < 64; i++) {
      const one = (h + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + ROUNDS[i] + w[i]) | 0;
      const two = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      [h, g, f, e, d, c, b, a] = [g, f, e, (d + one) | 0, c, b, a, (one + two) | 0];
    }
    [a, b, c, d, e, f, g, h].forEach((n, i) => { sum[i] += n; });
  }
  const out = new Bytes(32);
  sum.forEach((n, i) => new DataView(out.buffer).setInt32(i * 4, n));
  return out;
}
