// Colors are hex codes in capitals, such as #0F3557. The picker works in hue (0 to 360), saturation and brightness (0 to 1).

export const MOST_COLORS = 8;

export function toHex([h, s, v]) {
  const part = (n) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${part(5)}${part(3)}${part(1)}`.toUpperCase();
}

const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** A gray has no hue of its own, so it keeps `hue`. */
export function fromHex(hex, hue = 0) {
  const [r, g, b] = parts(hex).map((n) => n / 255);
  const most = Math.max(r, g, b);
  const range = most - Math.min(r, g, b);
  const h = !range ? hue : most === r ? 60 * (((g - b) / range + 6) % 6) : most === g ? 60 * ((b - r) / range + 2) : 60 * ((r - g) / range + 4);
  return [h, most ? range / most : 0, most];
}

/** Black or white, whichever is easier to see on this color. */
export function inkOn(hex) {
  const [r, g, b] = parts(hex);
  return r * 0.3 + g * 0.59 + b * 0.11 > 150 ? '#09070d' : '#fff';
}

/** Every color code in a text, with 3 or 6 digits, with or without #. */
export const codesIn = (text) => (text.match(/(?<![0-9a-z])(?:[0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-z])/gi) ?? [])
  .map((code) => `#${code.length === 3 ? [...code].map((c) => c + c).join('') : code}`.toUpperCase());

/** Puts typed or pasted codes in a palette: the first in the place of the chosen color, the others after the last. */
export function putCodes(colors, chosen, codes) {
  if (!codes.length) return { colors, chosen };
  const next = [...colors];
  const rest = [...codes];
  if (chosen >= 0) next[chosen] = rest.shift();
  const fresh = [...new Set(rest)].filter((c) => !next.includes(c)).slice(0, MOST_COLORS - next.length);
  next.push(...fresh);
  return { colors: next, chosen: fresh.length ? next.length - 1 : chosen >= 0 ? chosen : next.indexOf(codes[0]) };
}
