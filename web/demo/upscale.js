import { SearchError } from '../../src/search/http.js';

/** Enlarges a picture beside the page, so the page keeps moving. Loads about 19 MB the first time. */
export function upscale(bytes) {
  return new Promise((done, fail) => {
    const worker = new Worker(new URL('./upscale-worker.js', import.meta.url), { type: 'module' });
    const end = (finish, value) => {
      worker.terminate();
      finish(value);
    };
    worker.onmessage = ({ data }) => (data.bytes ? end(done, Buffer.from(data.bytes)) : end(fail, new SearchError(data.error)));
    worker.onerror = () => end(fail, new SearchError('The upscaler could not start. Check your connection and try again'));
    worker.postMessage(bytes);
  });
}
