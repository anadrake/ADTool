import { useEffect, useRef, useState } from 'react';
import { addFiles } from './api.js';
import { Icon } from './ui.jsx';

export const WIDE = 480;
export const HIGH = 360;
const INK = '#09070d';

/** Paper to draw on. `ink` is one SVG path in a 480 by 360 space, and `picture` can lie under it. */
export function SketchPad({ ink, picture, onInk, label = 'Sketch' }) {
  const [stroke, setStroke] = useState('');
  const line = useRef('');
  const at = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * WIDE, ((e.clientY - r.top) / r.height) * HIGH].map(Math.round);
  };
  const start = (e) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = at(e);
    // A line to the same point, so a tap leaves a dot.
    line.current = `M${x} ${y}L${x} ${y}`;
    setStroke(line.current);
  };
  const move = (e) => {
    if (!line.current) return;
    const [x, y] = at(e);
    if (line.current.endsWith(`L${x} ${y}`)) return;
    line.current += `L${x} ${y}`;
    setStroke(line.current);
  };
  const end = () => {
    if (line.current) onInk(ink + line.current);
    line.current = '';
    setStroke('');
  };
  return (
    <div className="pad nodrag nopan nowheel">
      {picture && <img src={picture.thumbUrl} alt="" draggable={false} />}
      <Ink ink={ink + stroke} aria-label={label} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
      {!ink && !stroke && !picture && <span>Draw here</span>}
    </div>
  );
}

export function Ink({ ink, ...rest }) {
  return (
    <svg role="img" viewBox={`0 0 ${WIDE} ${HIGH}`} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" {...rest}>
      <path d={ink || 'M0 0'} />
    </svg>
  );
}

/** The same drawing without its last line. */
const lessInk = (ink) => ink.slice(0, Math.max(0, ink.lastIndexOf('M')));

/**
 * Undo and redo for one drawing, `{ ink, picture }`, or one palette, `{ colors, name }`. Command + Z works after a press inside `area`, until a press outside it.
 * A drawing from an earlier visit has no steps yet, so its lines come off one by one.
 */
export function useSteps(drawing, onChange) {
  const [steps, setSteps] = useState({ past: [], future: [] });
  const area = useRef(null);
  const latest = useRef();
  const isNow = (d) => (d.ink ?? '') === (drawing.ink ?? '') && d.picture?.id === drawing.picture?.id && `${d.colors}` === `${drawing.colors}`;
  // The canvas has its own Undo, which can already have taken a step back.
  const past = steps.past.slice(0, steps.past.findLastIndex((d) => !isNow(d)) + 1);
  const back = past.at(-1) ?? (drawing.ink ? { ...drawing, ink: lessInk(drawing.ink) } : null);
  const next = steps.future.at(-1) ?? null;
  const set = (what) => {
    const { drawing: now, past: before, onChange: tell } = latest.current;
    setSteps({ past: [...before.slice(-99), now], future: [] });
    tell({ ...now, ...what });
  };
  const undo = () => {
    if (!back) return;
    setSteps({ past: past.slice(0, -1), future: [...steps.future, drawing] });
    onChange(back);
  };
  const redo = () => {
    if (!next) return;
    setSteps({ past: [...past, drawing], future: steps.future.slice(0, -1) });
    onChange(next);
  };
  latest.current = { drawing, past, onChange, undo, redo };

  useEffect(() => {
    let active = false;
    const press = (e) => { active = Boolean(area.current?.contains(e.target)); };
    const key = (e) => {
      if (!active || !(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'z') return;
      if (e.target.closest?.('textarea, input:not([type=file], [type=range])')) return;
      e.preventDefault();
      latest.current[e.shiftKey ? 'redo' : 'undo']();
    };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('keydown', key);
    };
  }, []);
  return { area, set, undo: back && undo, redo: next && redo };
}

export function StepButtons({ steps }) {
  return (
    <>
      <button type="button" className="round nodrag" aria-label="Undo" title="Undo (Command + Z)" disabled={!steps.undo} onClick={steps.undo}><Icon name="undo" size={16} /></button>
      <button type="button" className="round nodrag" aria-label="Redo" title="Redo (Shift + Command + Z)" disabled={!steps.redo} onClick={steps.redo}><Icon name="redo" size={16} /></button>
    </>
  );
}

/** Turns a drawing into a picture file that a model can see, and returns it as a canvas image. */
export async function sketchToImage({ ink = '', picture }) {
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDE * 2, height: HIGH * 2 });
  const paint = canvas.getContext('2d');
  paint.fillStyle = '#fff';
  paint.fillRect(0, 0, canvas.width, canvas.height);
  if (picture) {
    const image = await load(picture.imageUrl);
    const by = Math.min(canvas.width / image.width, canvas.height / image.height);
    paint.drawImage(image, (canvas.width - image.width * by) / 2, (canvas.height - image.height * by) / 2, image.width * by, image.height * by);
  }
  draw(paint, ink, { scaleX: 2, scaleY: 2, color: INK, width: 4 });
  return save(canvas, 'Sketch');
}

export const MARK = '#ff2fd0';
/** A copy of a finished image with the marks someone drew on it. The marks use a 1000 wide space. */
export async function markImage(url, ink) {
  const image = await load(url);
  const by = Math.min(1, 1536 / Math.max(image.width, image.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * by), height: Math.round(image.height * by) });
  const paint = canvas.getContext('2d');
  paint.drawImage(image, 0, 0, canvas.width, canvas.height);
  const scale = canvas.width / 1000;
  draw(paint, ink, { scaleX: scale, scaleY: scale, color: MARK, width: 9 });
  return save(canvas, 'Marked image');
}

function draw(paint, ink, { scaleX, scaleY, color, width }) {
  paint.scale(scaleX, scaleY);
  Object.assign(paint, { strokeStyle: color, lineWidth: width, lineCap: 'round', lineJoin: 'round' });
  paint.stroke(new Path2D(ink));
}

async function save(canvas, title) {
  const blob = await new Promise((done) => { canvas.toBlob(done, 'image/png'); });
  const [image] = await addFiles([new File([blob], title, { type: 'image/png' })]);
  return image;
}

function load(url) {
  return new Promise((done, fail) => {
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = () => fail(new Error('That image could not be opened'));
    image.src = url;
  });
}
