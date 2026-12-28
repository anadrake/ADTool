import { useContext, useRef, useState } from 'react';
import { codesIn, fromHex, inkOn, MOST_COLORS, putCodes, toHex } from './colors.js';
import { LibraryContext } from './Library.jsx';
import { Thumb } from './motion.jsx';
import { kindOf } from './project.js';
import { Icon } from './ui.jsx';

const clamp = (n) => Math.max(0, Math.min(1, n));
const START = [212, 0.72, 0.72];

/** The colors side by side. A press on one opens the picker on it. */
export function Strips({ colors, chosen, onChoose, onMore }) {
  const [over, setOver] = useState(null);
  const before = useRef(colors.length);
  const old = before.current;
  before.current = colors.length;
  return (
    <>
      <div className="strips" onPointerLeave={() => setOver(null)}>
        {colors.map((color, i) => (
          <button
            key={i} type="button" className={`nodrag ${i >= old ? 'new' : ''}`} aria-label={`Change ${color}`} aria-pressed={i === chosen}
            style={{ background: color, color: inkOn(color) }} onPointerEnter={() => setOver(i)} onFocus={() => setOver(i)} onBlur={() => setOver(null)} onClick={() => onChoose(i)}
          ><i /></button>
        ))}
        {colors.length < MOST_COLORS && <button type="button" className="nodrag more-colors" aria-label="Add a color" onClick={onMore}><Icon name="plus" size={16} weight={2.2} />{!colors.length && 'Add a Color'}</button>}
      </div>
      <p className="strips-note">{colors[over] ? <b>{colors[over]}</b> : colors.length ? `${colors.length} color${colors.length > 1 ? 's' : ''}` : 'No colors yet'}</p>
    </>
  );
}

/**
 * Chooses the colors of a palette. `steps` is its undo, and `onLive` takes the changes in the middle of a drag, which aren't steps.
 * With `library` on, a saved palette can take its place.
 */
export function Picker({ colors, chosen, onChosen, steps, onLive, library, ...rest }) {
  const [tab, setTab] = useState('pick');
  const saved = useContext(LibraryContext).items.filter((i) => kindOf(i.box) === 'palettes');
  const current = colors[chosen];
  const [hsv, setHsv] = useState(START);
  // Undo, a code or another strip changes the color from outside.
  const shown = current && toHex(hsv) !== current ? fromHex(current, hsv[0]) : hsv;
  const latest = useRef();
  latest.current = { colors, chosen, hsv: shown };
  const fresh = useRef(true); // The next change starts a new step.

  function pick(change) {
    const now = latest.current;
    const next = change(now.hsv);
    const color = toHex(next);
    if (now.chosen < 0 && now.colors.length >= MOST_COLORS) return;
    const at = now.chosen < 0 ? now.colors.length : now.chosen;
    const all = [...now.colors];
    all[at] = color;
    // Several of these can come before the next drawing.
    latest.current = { colors: all, chosen: at, hsv: next };
    setHsv(next);
    if (at !== now.chosen) onChosen(at);
    if (fresh.current) steps.set({ colors: all });
    else onLive({ colors: all });
    fresh.current = false;
  }
  const field = (e) => {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    pick(([h]) => [h, clamp((e.clientX - left) / width), 1 - clamp((e.clientY - top) / height)]);
  };
  const arrows = (e) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    fresh.current = !e.repeat;
    pick(([h, s, v]) => [h, clamp(s + step[0] * 0.03), clamp(v + step[1] * 0.03)]);
  };
  function put(text) {
    const codes = codesIn(text);
    if (!codes.length || (codes.length === 1 && codes[0] === current)) return;
    const next = putCodes(colors, chosen, codes);
    steps.set({ colors: next.colors });
    onChosen(next.chosen);
  }
  function remove() {
    steps.set({ colors: colors.filter((_, i) => i !== chosen) });
    onChosen(Math.min(chosen, colors.length - 2));
  }
  const begin = () => { fresh.current = true; };

  return (
    <div {...rest} className={`picker nodrag nopan nowheel ${rest.className ?? ''}`}>
      {library && (
        <div className="picker-tabs" role="group" aria-label="Where colors come from">
          <Thumb />
          {[['pick', 'Pick'], ['library', 'Library']].map(([id, label]) => <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}
        </div>
      )}
      {tab === 'pick' ? (
        <>
          <div
            className="field" role="application" tabIndex={0} aria-label="Shade, arrow keys move" style={{ '--hue': shown[0] }}
            onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); begin(); field(e); }}
            onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && field(e)} onKeyDown={arrows}
          >
            <i style={{ left: `${shown[1] * 100}%`, top: `${(1 - shown[2]) * 100}%`, background: toHex(shown) }} />
          </div>
          <input type="range" className="hue" min="0" max="359" aria-label="Hue" value={Math.round(shown[0])} onPointerDown={begin} onKeyDown={(e) => !e.repeat && begin()} onChange={(e) => pick(([, s, v]) => [Number(e.target.value), s, v])} />
          <input
            key={current ?? 'none'} className="code" aria-label="Color code" placeholder="Type or paste codes" defaultValue={current ?? ''} spellCheck={false} autoComplete="off"
            onBlur={(e) => put(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            onPaste={(e) => {
              const text = e.clipboardData.getData('text');
              if (codesIn(text).length < 2) return;
              e.preventDefault();
              put(text);
            }}
          />
          <footer>
            <button type="button" disabled={!current || colors.length >= MOST_COLORS} onClick={() => onChosen(-1)}>Add Another</button>
            <button type="button" className="round" aria-label="Remove this color" title="Remove this color" disabled={!current} onClick={remove}><Icon name="trash" size={17} /></button>
            <button type="button" className="round" aria-label="Undo" title="Undo (Command + Z)" disabled={!steps.undo} onClick={steps.undo}><Icon name="undo" size={16} /></button>
          </footer>
        </>
      ) : (
        <div className="saved-palettes">
          {saved.map(({ id, box }) => (
            <button key={id} type="button" onClick={() => { steps.set({ colors: box.colors, name: box.name }); onChosen(-1); }}>{box.name}<Swatches colors={box.colors} /></button>
          ))}
          {!saved.length && <p>Palettes you save with the bookmark show up here.</p>}
        </div>
      )}
    </div>
  );
}

export const Swatches = ({ colors }) => <span className="swatches">{colors.map((c, i) => <i key={i} style={{ background: c }} />)}</span>;
