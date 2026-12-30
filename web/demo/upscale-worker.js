import { SearchError } from '../../src/search/http.js';
import { enlarge } from '../../src/upscale/tiles.js';

const TOGETHER = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) - 1));
const free = [];
let started = 0;

/** Has one piece enlarged by a worker that is free. There are never more pieces on their way than workers. */
async function enlargeTile(tile, width, height) {
  if (!free.length && started < TOGETHER) {
    started += 1;
    free.push(new Worker(new URL('./upscale-tile.js', import.meta.url), { type: 'module' }));
  }
  const worker = free.pop();
  const { large } = await new Promise((done) => {
    worker.onmessage = ({ data }) => done(data);
    worker.onerror = () => done({});
    worker.postMessage({ tile, width, height }, [tile.buffer]);
  });
  if (!large) throw new SearchError('The upscaler could not start. Check your connection and try again');
  free.push(worker);
  return large;
}

onmessage = async ({ data: bytes }) => {
  try {
    const picture = await createImageBitmap(new Blob([bytes]));
    const { width, height } = picture;
    const canvas = new OffscreenCanvas(width, height);
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, width, height);
    pen.drawImage(picture, 0, 0);
    const large = await enlarge(pen.getImageData(0, 0, width, height), enlargeTile, TOGETHER);
    Object.assign(canvas, { width: large.width, height: large.height });
    canvas.getContext('2d').putImageData(new ImageData(large.data, large.width, large.height), 0, 0);
    const file = await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.93 })).arrayBuffer();
    postMessage({ bytes: file }, [file]);
  } catch (err) {
    console.error(err);
    postMessage({ error: err instanceof SearchError ? err.message : 'This image could not be upscaled here' });
  }
};
