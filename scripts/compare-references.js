// Step 1.1 of the plan: do references steer the result?
// Makes 6 images with the newest project's ticked references and 6 without, from the same prompt,
// then writes a page that shows them side by side.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import * as google from '../src/models/google.js';
import * as openai from '../src/models/openai.js';
import { openStore } from '../src/projects.js';
import { loadReference } from '../src/references.js';

const EACH = 6;
const MAX_REFERENCES = 6; // References cost money too.
const STOP_AT = 2; // Dollars.
const model = process.argv[2] === 'openai' ? openai : google;
const folder = process.env.DATA_DIR || fileURLToPath(new URL('../data', import.meta.url));
const stop = (message) => {
  console.error(message);
  process.exit(1);
};

const key = process.env[model.envName];
if (!key) stop(`Add your ${model.keyPage.name} key first: run npm start, open Settings (bottom left) and paste it there.`);

const store = openStore(folder);
const [newest] = await store.list();
if (!newest) stop('Make a project first: run npm start, add a few images to the canvas and write a prompt.');
const project = await store.load(newest.id);
const used = project.boxes.filter((b) => b.on);
const prompt = used.filter((b) => b.type === 'prompt').map((b) => b.text.trim()).filter(Boolean).join('\n\n');
const pictures = used.flatMap((b) => b.images ?? []).slice(0, MAX_REFERENCES);
if (!prompt || !pictures.length) stop(`"${project.name}" needs a ticked prompt and at least one ticked image on its canvas.`);

const references = (await Promise.all(pictures.map((p) => loadReference(p, store)))).filter(Boolean);
if (!references.length) stop('None of the reference images could be read.');
console.log(`Project: ${project.name}\nPrompt: ${prompt}\nReferences: ${references.length} of ${pictures.length} could be read`);

const estimate = (EACH * (model.estimate({ references: references.length }) + model.estimate({}))).toFixed(2);
const ask = createInterface({ input: process.stdin, output: process.stdout });
const answer = await ask.question(`This makes ${2 * EACH} images on ${model.label}, about $${estimate}. Go ahead? (y/n) `);
ask.close();
if (!/^y/i.test(answer.trim())) stop('Nothing was made.');

const out = join(folder, 'image-test', new Date().toISOString().slice(0, 19).replaceAll(':', '-'));
await mkdir(out, { recursive: true });
const steered = `${prompt}\n\nUse the attached images as style references: follow their color, light, line, texture, layout and lettering, but do not copy their subjects or words.`;

let spent = 0;
async function make(name, request) {
  try {
    if (spent >= STOP_AT) throw new Error(`stopped at $${STOP_AT}`);
    const { bytes, cost } = await model.makeImage(request, key);
    spent += cost;
    await writeFile(join(out, name), bytes);
    console.log(`Made ${name}`);
    return name;
  } catch (err) {
    console.error(`${name} failed: ${err.message}`);
    return null;
  }
}

const rows = { 'With references': [], 'Without references': [] };
// Two at a time, to stay inside a new account's limits.
for (let i = 1; i <= EACH; i++) {
  const [a, b] = await Promise.all([make(`with-${i}.png`, { prompt: steered, references }), make(`without-${i}.png`, { prompt })]);
  rows['With references'].push(a);
  rows['Without references'].push(b);
}

const safe = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const images = (list) => list.filter(Boolean).map((src) => `<img src="${safe(src)}" alt="">`).join('');
const page = `<!doctype html><meta charset="utf-8"><title>Image test</title>
<style>body{margin:32px;font:16px system-ui;background:#dddce1}div{display:grid;grid-template-columns:repeat(${EACH},1fr);gap:8px}img{width:100%}.small{grid-template-columns:repeat(${MAX_REFERENCES * 2},1fr)}</style>
<h1>${safe(project.name)}</h1><p>${safe(prompt)}</p>
<h2>References</h2><div class="small">${images(pictures.map((p) => (p.thumbUrl.startsWith('/files/') ? `../../files/${p.thumbUrl.slice(7)}` : p.thumbUrl)))}</div>
${Object.entries(rows).map(([title, list]) => `<h2>${title}</h2><div>${images(list)}</div>`).join('\n')}`;
await writeFile(join(out, 'index.html'), page);
console.log(`\nDone, for about $${spent.toFixed(2)}. Open ${join(out, 'index.html')}`);
