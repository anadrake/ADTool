// Searches the color combinations of Sanzo Wada by words. Everything happens on this computer.

import { COLORS, COMBINATIONS } from './wada/colors.js';

/** The color dots. A palette has a family when one of its colors belongs to it. */
export const FAMILIES = { red: '#d5302c', orange: '#ec8a2f', yellow: '#f2cf3b', green: '#4f8f57', blue: '#2f6fb3', purple: '#7a559f', pink: '#f0a3b8', brown: '#7b4e33', white: '#fbf8ef', gray: '#9a9a98', black: '#1b191d' };

/** Things and moods, with the colors they stand for. Add more here. */
const THINGS = {
  moss: '5d6b33', forest: '24452f 4d6b3c', jungle: '1f5a3a 6a8f3a', garden: '5b8c4a e58aa5', sea: '1f6f8b 8cc5c8', ocean: '12466b 3a8fa8', sky: '9cc9e6', storm: '4a5568 8a94a3',
  dusk: '5a3e78 d98a6a', sunset: 'e8633a f3b14b b2456e', dawn: 'f3c6b5 b9b3dc', night: '141b3c 3a3560', midnight: '141b3c',
  autumn: 'b5521f d9962b 6b3a1e', fall: 'b5521f d9962b 6b3a1e', spring: 'b9d777 f4b6c6', summer: 'f6c52f 2fa3c7', winter: 'dbe5ee 7d93ad', snow: 'eef3f6', ice: 'd5ecf3',
  rose: 'c94f6d f2b8c2', lavender: 'b6a3d9', lilac: 'c3a6d6', plum: '5d2a55', wine: '5e1a2e', berry: '8e2450', cherry: 'b3162f', peach: 'f8c3a0', lemon: 'f5e04a', honey: 'e0a030', mint: 'a8dcc0',
  sand: 'd9c29a', desert: 'd6a46c b4552d', clay: 'b5694a', rust: '9c4221', copper: 'b3693c', gold: 'd4a12c', stone: '8d8a83', earth: '6b4a2f 9a7b4f', fire: 'd62f1f f28c1e', smoke: '8c8f94', ink: '1c1f2b',
  coffee: '4b2e20 b08a68', chocolate: '4b2a1c', mustard: 'cf9f2b', candy: 'f48fb1 7fd1e0', coral: 'f2785c', teal: '1d7874', turquoise: '3ab5b0', navy: '17274d', cream: 'f4ead0', beige: 'e3d3b4', grey: '8f8f8f',
};
const SKIPPED = ['and', 'with', 'like', 'a', 'the', 'or', 'at', 'in', 'of'];
const FAR = 21; // a palette this far from a word isn't a match

/** Lightness, red to green and blue to yellow: distances in these numbers are close to what the eye sees. */
function labOf(hex) {
  const [r, g, b] = [0, 2, 4].map((k) => {
    const v = parseInt(hex.slice(k, k + 2), 16) / 255;
    return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92;
  });
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function familyOf(light, strong, hue) {
  if (strong < 9) return light > 82 ? 'white' : light < 30 ? 'black' : 'gray';
  if (hue < 12 || hue >= 335) return light > 62 ? 'pink' : 'red';
  if (hue < 48) return light > 72 ? 'pink' : light < 42 || strong < 32 ? 'brown' : strong > 50 && hue < 40 ? 'red' : 'orange';
  if (hue < 74) return light < 52 || strong < 26 ? 'brown' : 'orange';
  if (hue < 103) return light < 48 ? 'brown' : 'yellow';
  return hue < 185 ? 'green' : hue < 288 ? 'blue' : 'purple';
}

const colors = COLORS.map(([name, hex]) => {
  const lab = labOf(hex);
  const strong = Math.hypot(lab[1], lab[2]);
  const hue = ((Math.atan2(lab[2], lab[1]) * 180) / Math.PI + 360) % 360;
  return { name, hex: `#${hex}`, lab, strong, family: familyOf(lab[0], strong, hue) };
});

/** All palettes, in the order of the book. */
export const PALETTES = COMBINATIONS.map((places, i) => ({ id: `wada-${i + 1}`, name: `Wada ${i + 1}`, colors: places.map((at) => colors[at]) }));

// Where each palette stands among all of them, from 0 to 1.
const ranks = {};
const average = (p, of) => p.colors.reduce((sum, c) => sum + of(c), 0) / p.colors.length;
const lights = (p) => p.colors.map((c) => c.lab[0]);
for (const [what, measure] of Object.entries({
  light: (p) => average(p, (c) => c.lab[0]),
  warm: (p) => average(p, (c) => c.lab[1] * 0.6 + c.lab[2]),
  bold: (p) => average(p, (c) => c.strong) + (Math.max(...lights(p)) - Math.min(...lights(p))) * 0.35,
})) ranks[what] = new Map(PALETTES.map((p) => [p, measure(p)]).sort((a, b) => a[1] - b[1]).map(([p], i) => [p, i / (PALETTES.length - 1)]));

const most = (what) => (p) => (1 - ranks[what].get(p)) * 60;
const least = (what) => (p) => ranks[what].get(p) * 60;
/** Words that compare palettes with each other. */
const MEASURES = {
  light: most('light'), dark: least('light'), warm: most('warm'), cool: least('warm'), cold: least('warm'),
  bold: most('bold'), bright: most('bold'), loud: most('bold'), vivid: most('bold'), calm: least('bold'), quiet: least('bold'), soft: least('bold'), muted: least('bold'),
  pastel: (p) => (1 - ranks.light.get(p)) * 45 + ranks.bold.get(p) * 25,
};

const targets = {};
const nearThing = (word) => {
  const wanted = (targets[word] ??= THINGS[word].split(' ').map(labOf));
  const far = (c, t) => Math.hypot((c.lab[0] - t[0]) * 0.8, c.lab[1] - t[1], c.lab[2] - t[2]);
  return (p) => wanted.reduce((sum, t) => sum + Math.min(...p.colors.map((c) => far(c, t))), 0) / wanted.length;
};
const inNames = (word) => word.length > 2 && colors.some((c) => c.name.toLowerCase().includes(word));
const has = (list, word) => Object.hasOwn(list, word);

/** How far a palette is from a word, or null for a word that means nothing here. */
function meaning(word) {
  if (has(FAMILIES, word)) return (p) => (p.colors.some((c) => c.family === word) ? 0 : 99);
  if (has(MEASURES, word)) return MEASURES[word];
  if (has(THINGS, word)) return nearThing(word);
  if (inNames(word)) return (p) => (p.colors.some((c) => c.name.toLowerCase().includes(word)) ? 0 : 99);
  return null;
}
const KNOWN = [...Object.keys(FAMILIES), ...Object.keys(MEASURES), ...Object.keys(THINGS)];

/** The palettes that fit all the words, best first. `family` keeps those with such a color. */
export function findPalettes(text, family = '') {
  const words = text.toLowerCase().split(/[\s,.]+/).filter((w) => w && !SKIPPED.includes(w));
  // The last word may not be finished yet.
  if (words.at(-1)?.length < 3) words.pop();
  const wanted = words.map((word, i) => meaning(word)
    ?? (word.endsWith('s') ? meaning(word.slice(0, -1)) : null)
    ?? (i === words.length - 1 ? meaning(KNOWN.find((known) => known.startsWith(word)) ?? '') : null)
    ?? (() => 99));
  return PALETTES
    .filter((p) => !family || p.colors.some((c) => c.family === family))
    .map((p) => [p, Math.max(0, ...wanted.map((far) => far(p)))])
    .filter(([, far]) => far < FAR)
    .sort((a, b) => a[1] - b[1])
    .map(([p]) => p);
}
