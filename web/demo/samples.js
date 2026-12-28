import { styleKey } from '../src/project.js';

const uid = () => crypto.randomUUID();
const DAY = 86_400_000;

/**
 * The sample projects, all made from museum images that are in the public domain or CC0.
 * `picture` turns an image's id into a canvas image, and `result` gives the address of a finished image by number.
 * @returns {{ projects: object[], runs: object[] }} newest first. The runs belong to the first project.
 */
export function makeSamples({ topics }, picture, result) {
  const box = (x, y, topic, picks) => {
    const images = picks.map((n) => picture(topics[topic].images[n]));
    const made = { id: uid(), x, y, name: topics[topic].name, images };
    return images.length > 1 ? { ...made, style: { of: styleKey(made), text: topics[topic].style } } : made;
  };
  const words = (x, y, text) => ({ id: uid(), x, y, name: 'Prompt', text });
  const project = (days, name, topic, boxes) => {
    const at = Date.now() - days * DAY;
    const { name: query, images } = topics[topic];
    const sources = ['museums'];
    const search = { id: uid(), query, ran: query, hasRun: true, sources, ranSources: sources, page: 0, more: [], missing: [], results: images.map(picture), gone: [], into: null };
    return { id: uid(), name, createdAt: at, updatedAt: at, searches: [search], boxes, settings: { model: 'google', count: 4, shape: '1:1', size: '1K' } };
  };
  const note = 'A poster with the word Create in the center, with bold flowers around it';
  const projects = [
    project(0, 'Create poster', 2, [box(0, 0, 2, [1, 5, 6]), box(328, 0, 1, [4, 7, 2]), words(0, 262, note)]),
    project(1, 'Tea packaging', 0, [box(0, 0, 0, [3, 0, 10]), box(328, 0, 3, [1, 5, 9]), words(0, 262, 'A label for green tea, calm and simple')]),
    project(4, 'Theater season', 4, [box(0, 0, 4, [0, 3, 5]), box(328, 0, 5, [2])]),
    project(9, 'Textile ideas', 3, [box(0, 0, 3, [21, 0, 2]), box(328, 0, 3, [4])]),
  ];
  const run = {
    id: uid(), createdAt: Date.now() - DAY / 24, model: 'google', prompt: note, note, shape: '1:1', size: '1K', parent: null,
    references: projects[0].boxes.flatMap((b) => b.images ?? []), images: [0, 1, 2, 3].map((n) => ({ id: uid(), status: 'done', url: result(n) })),
  };
  return { projects, runs: [run] };
}
