import { join } from 'node:path';
import { SearchError } from '../search/http.js';

// CLIP is good at subject and mood, DINOv2 at composition and texture. Together they sort by style better than either alone.
const MODELS = ['Xenova/clip-vit-base-patch32', 'Xenova/dinov2-small'];

/**
 * Loads the two models that compare images, on this computer. The first time downloads about 120 MB into the folder.
 * @returns a function that turns image bytes into two lists of numbers. Images that look alike get similar numbers.
 */
export function openLook(folder) {
  let loading;
  async function load() {
    const { pipeline, env, RawImage } = await import('@huggingface/transformers').catch(() => {
      throw new SearchError('More Like This needs one more install. Close the app and start it with Start AD Tool.command');
    });
    env.cacheDir = join(folder, 'models');
    const models = await Promise.all(MODELS.map((m) => pipeline('image-feature-extraction', m, { dtype: 'q8' }))).catch(() => {
      throw new SearchError('The models that compare images could not be downloaded. Check your connection and try again');
    });
    return { models, RawImage };
  }
  return async function look({ type, bytes }) {
    loading ??= load();
    const { models, RawImage } = await loading.catch((err) => {
      loading = null;
      throw err;
    });
    const image = await RawImage.fromBlob(new Blob([bytes], { type }));
    return Promise.all(models.map(async (model) => {
      const { data, dims } = await model(image, { pooling: 'cls' });
      const v = Array.from(data).slice(0, dims.at(-1));
      const length = Math.hypot(...v);
      return v.map((x) => x / length);
    }));
  };
}
