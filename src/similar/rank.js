const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);

function spread(values) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return [mean, Math.sqrt(values.reduce((s, x) => s + (x - mean) ** 2, 0) / values.length) || 1];
}

const namesIn = (title) => new Set((title ?? '').toLowerCase().match(/\p{L}{4,}/gu) ?? []);

/** Whether two titles share at least two words, and half of the shorter title. */
function sameTitle(a, b) {
  const [x, y] = [namesIn(a), namesIn(b)];
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared >= 2 && shared * 2 >= Math.min(x.size, y.size);
}

/**
 * Sorts images by how close they look to the target, and leaves out copies of it and of each other.
 * @param {{ title: string, look: number[][] }[]} images  look is [CLIP, DINOv2]
 * @param {{ copy?: number, least?: number }} limits  copy: how alike two images are before one is dropped.
 *   known: images to leave out copies of, when the target is a mix of several. least: the lowest CLIP plus DINOv2 closeness that is kept.
 */
export function rank(images, target, { copy = 0.9, least = -Infinity, known = [target] } = {}) {
  const scored = images.map((image) => ({ image, near: image.look.map((v, k) => dot(v, target[k])) }));
  if (!scored.length) return [];
  const scale = [0, 1].map((k) => spread(scored.map((s) => s.near[k])));
  const score = (s) => s.near.reduce((sum, x, k) => sum + (x - scale[k][0]) / scale[k][1], 0);

  const kept = [];
  for (const s of scored.sort((a, b) => score(b) - score(a))) {
    if (known.some((k) => dot(k[1], s.image.look[1]) >= 0.85) || s.near[0] + s.near[1] < least) continue;
    const isCopy = kept.some((k) => {
      const alike = dot(k.image.look[1], s.image.look[1]);
      // Scans of one print can differ a lot in color, so a matching title counts too.
      return alike > copy || (alike > 0.6 && copy < 0.9 && sameTitle(k.image.title, s.image.title));
    });
    if (!isCopy) kept.push(s);
  }
  return kept.map((s) => s.image);
}
