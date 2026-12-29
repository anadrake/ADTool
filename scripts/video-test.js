// Two short real videos, one from words and one from a moving reference. This costs about $0.28 on the Google key.
// Use: node --env-file=.env scripts/video-test.js <folder for the results>
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { makeVideo } from '../src/models/omni.js';

const [folder, reference] = process.argv.slice(2);
const run = async (name, request) => {
  const start = Date.now();
  try {
    const { bytes } = await makeVideo({ shape: '16:9', seconds: 3, ...request }, process.env.GEMINI_API_KEY);
    await writeFile(join(folder, `${name}.mp4`), bytes);
    console.log(`${name}: ${bytes.length} bytes in ${Math.round((Date.now() - start) / 1000)} seconds`);
  } catch (err) {
    console.log(`${name} failed: ${err.message}`);
  }
};
await run('words', { size: '360p', prompt: 'A paper crane unfolds on a dark table, one continuous shot' });
if (reference) await run('reference', { size: '720p', references: [{ type: 'video/mp4', bytes: await readFile(reference) }], prompt: 'A new video of a dancer made of folded paper.\n\nVideo 1: move like it: its action, camera and pace. Take nothing else from this picture: not the colors, subject or objects.' });
