import { useEffect, useRef } from 'react';
import { Icon } from './ui.jsx';

const NAMES = { search: 'Search', canvas: 'Canvas', output: 'Output' };

/** Tells one click from two, so filling a panel doesn't fold it first. */
function useClicks(once, twice) {
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    onClick: (e) => {
      clearTimeout(timer.current);
      // Pressing Enter also counts as a click, with no number.
      if (!e.detail) once();
      else if (e.detail === 1) timer.current = setTimeout(once, 220);
    },
    onDoubleClick: twice,
  };
}

/** The round button in the corner of a panel. Its arrow points the way the panel folds, or opens. */
export function PanelButton({ panel, open = true, panels }) {
  const clicks = useClicks(() => panels.toggle(panel), () => panels.fill(panel));
  const name = NAMES[panel];
  // Search folds to the left and output to the right. A folded canvas opens toward the panel that gives it room.
  const left = panel === 'canvas' ? panels.open.search && !(panels.open.output && panels.last === 'search') : (panel === 'search') === open;
  return (
    <button type="button" className={`panel-button of-${panel}`} aria-label={open ? `Fold ${name}` : `Open ${name}`} title={open ? `${name}: click to fold, double click to fill` : `Open ${name}`} {...clicks}>
      <Icon name={left ? 'left' : 'right'} size={16} weight={2.4} />
    </button>
  );
}

const STEP = 24;
// The least room for each panel, as in the styles.
const LEAST = { search: 280, canvas: 320, output: 300 };

/**
 * The border beside the canvas. Drag it to resize. Far enough to one side folds the panel, and to the other fills it.
 * `side` is the panel it belongs to: search on the left, or output on the right.
 */
export function Border({ side, onResize, panels }) {
  const bar = useRef(null);

  /** How wide the panel is now. */
  const widthOf = (workspace) => workspace.querySelector(`.pane > .${side === 'search' ? 'searches' : 'output'}`).getBoundingClientRect().width;

  /** The share of the window that gives this panel `room`, with enough left for the canvas and the folded panel. */
  function shares(workspace, room) {
    const { width } = workspace.getBoundingClientRect();
    const strip = (side === 'output' ? panels.rail : panels.made) ? 96 : 0;
    const mine = Math.max(LEAST[side], Math.min(width - LEAST.canvas - strip, room));
    return { [side]: (mine / width) * 100 };
  }

  function press(e) {
    if (e.button) return;
    e.preventDefault();
    const workspace = bar.current.parentElement;
    const { left, right, width } = workspace.getBoundingClientRect();
    const start = shares(workspace, widthOf(workspace));
    let next = null;
    // Listens on the window, because folding a panel takes this border away.
    const move = (m) => {
      const room = side === 'search' ? m.clientX - left : right - m.clientX;
      if (room < 180) return end(() => panels.toggle(side));
      if (width - room < 200) return end(() => panels.fill(side));
      next = shares(workspace, room);
      workspace.style.setProperty(`--${side}`, `${next[side]}vw`);
      return undefined;
    };
    const end = (then) => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      document.body.classList.remove('resizing');
      // A panel that folds or fills comes back as wide as it was.
      if (next) onResize(then ? start : next);
      then?.();
    };
    const up = () => end();
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    document.body.classList.add('resizing');
  }

  function keys(e) {
    const way = { ArrowLeft: -STEP, ArrowRight: STEP }[e.key];
    if (!way) return;
    e.preventDefault();
    const workspace = bar.current.parentElement;
    onResize(shares(workspace, widthOf(workspace) + (side === 'search' ? way : -way)));
  }

  return (
    <div
      ref={bar} className={`border beside-${side}`} role="separator" aria-orientation="vertical" aria-label={`Resize ${NAMES[side]}`} title="Drag to resize, double click to reset" tabIndex={0}
      onPointerDown={press} onKeyDown={keys} onDoubleClick={() => onResize({ search: undefined, output: undefined })}
    >
      <span><i /><i /><i /></span>
    </div>
  );
}
