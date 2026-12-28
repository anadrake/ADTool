const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  return c;
});

function checksum(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = (c >>> 8) ^ TABLE[(c ^ b) & 255];
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Packs files into one zip. They are stored as they are, since images are compressed already.
 * @param {{ name: string, bytes: Uint8Array }[]} files
 * @returns {Uint8Array[]} parts for a Blob
 */
export function zip(files) {
  const parts = [];
  const index = [];
  let at = 0;
  for (const { name, bytes } of files) {
    const title = new TextEncoder().encode(name);
    // Version 20, names in UTF-8, no compression, and January 1, 1980 as the date.
    const about = [20, 0x0800, 0, 0, 0x21];
    const sizes = [checksum(bytes), bytes.length, bytes.length];
    const local = record(0x04034b50, about, sizes, [title.length, 0]);
    index.push(record(0x02014b50, [20, ...about], sizes, [title.length, 0, 0, 0, 0], [0, at]), title);
    parts.push(local, title, bytes);
    at += local.length + title.length + bytes.length;
  }
  const length = index.reduce((n, part) => n + part.length, 0);
  return [...parts, ...index, record(0x06054b50, [0, 0, files.length, files.length], [length, at], [0])];
}

/** A signature, then lists that take turns: 2 byte numbers, 4 byte numbers, and so on. */
function record(signature, ...lists) {
  const bytes = new Uint8Array(4 + lists.reduce((n, list, i) => n + list.length * (i % 2 ? 4 : 2), 0));
  const view = new DataView(bytes.buffer);
  view.setUint32(0, signature, true);
  let at = 4;
  lists.forEach((list, i) => list.forEach((value) => {
    if (i % 2) view.setUint32(at, value, true);
    else view.setUint16(at, value, true);
    at += i % 2 ? 4 : 2;
  }));
  return bytes;
}
