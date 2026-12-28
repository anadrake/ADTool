// Three panels: search, canvas and output. Each is open, or folded to a strip. No more than two are open at once.

export const START = { search: true, canvas: true, output: false };
export const BLANK = { search: false, canvas: true, output: false };
export const MAKING = { search: false, canvas: true, output: true };
const only = (panel) => ({ search: false, canvas: false, output: false, [panel]: true });

/**
 * One click: folds an open panel, or opens a folded one. At least one panel is open, and at most two.
 * A third one folds the panel farthest from it. Search and output are equally far from the canvas, so there `last`,
 * the panel opened most recently, stays.
 */
export function togglePanel(open, panel, last) {
  const next = { ...open, [panel]: !open[panel] };
  const panels = Object.values(next);
  if (!panels.some(Boolean)) return only(panel === 'canvas' ? 'search' : 'canvas');
  if (!panels.every(Boolean)) return next;
  const farthest = { search: 'output', output: 'search', canvas: last === 'search' ? 'output' : 'search' }[panel];
  return { ...next, [farthest]: false };
}

export const isAlone = (open, panel) => Object.entries(open).every(([name, on]) => on === (name === panel));

/** A double click: the panel takes all the room, or gives it back. */
export function fillPanel(open, panel) {
  if (!isAlone(open, panel)) return only(panel);
  return panel === 'output' ? MAKING : START;
}
