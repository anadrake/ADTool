import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import model from '../../src/upscale/real-esrgan.onnx?url';

env.wasm.wasmPaths = { wasm };
env.wasm.numThreads = 1; // More need headers that GitHub Pages can't send, so upscale-worker.js starts several of these instead.
const loading = InferenceSession.create(model, { executionProviders: ['wasm'] });
loading.catch(() => {}); // The first piece reports it.

onmessage = async ({ data: { tile, width, height } }) => {
  try {
    const session = await loading;
    const { larger } = await session.run({ image: new Tensor('float32', tile, [1, 3, height, width]) });
    const large = larger.data.slice();
    postMessage({ large }, [large.buffer]);
  } catch (err) {
    console.error(err);
    postMessage({ failed: true });
  }
};
