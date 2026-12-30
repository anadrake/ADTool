import { fileURLToPath } from 'node:url';
import { SearchError } from '../search/http.js';
import { enlarge } from './tiles.js';

const MODEL = fileURLToPath(new URL('real-esrgan.onnx', import.meta.url));

/** Loads the upscaler, on this computer. It is free. @returns a function that turns image bytes into a larger JPG */
export function openUpscaler() {
  let loading;
  async function load() {
    const [{ InferenceSession, Tensor }, { default: sharp }] = await Promise.all([import('onnxruntime-node'), import('sharp')]);
    return { session: await InferenceSession.create(MODEL), Tensor, sharp };
  }
  return async function upscale(bytes) {
    loading ??= load();
    const { session, Tensor, sharp } = await loading.catch((err) => {
      loading = null;
      console.error(err);
      throw new SearchError('The upscaler could not start. Close the app and open it again');
    });
    const { data, info } = await sharp(bytes).flatten({ background: '#fff' }).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const large = await enlarge({ data, width: info.width, height: info.height }, async (tile, width, height) => {
      const answer = await session.run({ image: new Tensor('float32', tile, [1, 3, height, width]) });
      return answer.larger.data;
    });
    return sharp(large.data, { raw: { width: large.width, height: large.height, channels: 4 } }).removeAlpha().jpeg({ quality: 93, chromaSubsampling: '4:4:4' }).toBuffer();
  };
}
