import { SearchError } from '../search/http.js';

const TILE = 384;
const EDGE = 34; // As far as the model looks around each pixel, so the seams between tiles can't be seen.
const MODEL = 4; // It always makes a picture four times as wide.
const SMALL = 2_000_000; // pixels. Up to here a picture becomes four times as wide, above it twice.
const LARGE = 7_000_000; // From here it is 4K already.

/**
 * Enlarges a picture piece by piece, so that a large one needs no more memory at once than a small one.
 * @param {{ data: Uint8Array, width: number, height: number }} picture  four bytes a pixel
 * @param {(tile: Float32Array, width: number, height: number) => Promise<Float32Array>} enlargeTile
 *   takes and gives all red, then all green, then all blue, from 0 to 1. What it gives is four times as wide and high
 * @param {number} [together]  how many pieces to do at once
 */
export async function enlarge({ data, width, height }, enlargeTile, together = 1) {
  if (width * height >= LARGE) throw new SearchError('This image is 4K already', 400);
  const times = width * height <= SMALL ? 4 : 2;
  const step = MODEL / times; // Each new pixel is the average of this many, both ways.
  const out = { width: width * times, height: height * times, data: new Uint8ClampedArray(width * height * times * times * 4).fill(255) };

  const tiles = [];
  for (let top = 0; top < height; top += TILE) for (let left = 0; left < width; left += TILE) tiles.push([left, top]);

  async function next() {
    if (!tiles.length) return;
    const [left, top] = tiles.shift();
    const right = Math.min(left + TILE, width);
    const bottom = Math.min(top + TILE, height);
    const x0 = Math.max(left - EDGE, 0);
    const y0 = Math.max(top - EDGE, 0);
    const w = Math.min(right + EDGE, width) - x0;
    const h = Math.min(bottom + EDGE, height) - y0;
    const tile = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const from = ((y0 + y) * width + x0 + x) * 4;
        for (let c = 0; c < 3; c++) tile[(c * h + y) * w + x] = data[from + c] / 255;
      }
    }
    const large = await enlargeTile(tile, w, h);
    const wide = w * MODEL;
    const plane = wide * h * MODEL;
    for (let y = top * times; y < bottom * times; y++) {
      for (let x = left * times; x < right * times; x++) {
        const at = (y - y0 * times) * step * wide + (x - x0 * times) * step;
        const to = (y * out.width + x) * 4;
        for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) sum += large[c * plane + at + j * wide + i];
          out.data[to + c] = (sum / (step * step)) * 255;
        }
      }
    }
    await next();
  }
  await Promise.all(Array.from({ length: together }, next));
  return out;
}
