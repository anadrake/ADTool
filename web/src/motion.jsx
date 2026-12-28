import { cloneElement, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

/** True when the computer asks for less motion. */
export const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One of the springs in styles.css, for motion that starts here: smooth, quick or bouncy. */
export function spring(name) {
  const style = getComputedStyle(document.documentElement);
  return { easing: style.getPropertyValue(`--${name}`).trim(), duration: parseFloat(style.getPropertyValue(`--${name}-t`)) * 1000 };
}

/** The smooth spring as a function, for the canvas's own zooming. */
export const smooth = { duration: 560, ease: (t) => 1 - Math.exp(-9.3 * t) * (1 + 9.3 * t) };

/**
 * Changes the whole screen. `kind` says how: `open` grows out of what was pressed, `home` goes back, and `fade` stays in place.
 * Only the screen as a whole is a picture meanwhile, never one part, so shadows and glass look the same throughout.
 */
export function changeScreen(change, kind = 'fade') {
  if (!document.startViewTransition || isCalm()) return change();
  const root = document.documentElement;
  root.dataset.screen = kind;
  const { left, top, right, bottom } = pressed ?? { left: innerWidth * 0.3, top: innerHeight * 0.3, right: innerWidth * 0.7, bottom: innerHeight * 0.7 };
  root.style.setProperty('--out-of', `inset(${Math.max(0, top)}px ${Math.max(0, innerWidth - right)}px ${Math.max(0, innerHeight - bottom)}px ${Math.max(0, left)}px round 16px)`);
  const moving = document.startViewTransition(() => flushSync(change));
  // Rejects when the browser skips the motion, such as in a hidden tab. The change itself still happens.
  moving.ready.catch(() => {});
  return undefined;
}

// What was pressed last, so a screen can grow out of it.
let pressed = null;
addEventListener('pointerdown', (e) => {
  pressed = e.target.closest?.('.card, .bar, .shelf li, button')?.getBoundingClientRect() ?? null;
}, true);

/** Keeps its one child for a moment after `when` turns false, marked `data-leaving`, so it can move out. */
export function Presence({ when, children }) {
  const [here, setHere] = useState(when);
  const last = useRef(children);
  if (when) last.current = children;
  if (when && !here) setHere(true);
  useEffect(() => {
    if (when || !here) return undefined;
    const timer = setTimeout(() => setHere(false), isCalm() ? 0 : 240);
    return () => clearTimeout(timer);
  }, [when, here]);
  if (when) return children;
  return here && last.current ? cloneElement(last.current, { 'data-leaving': '', inert: true }) : null;
}

/** True for a moment after `key` changes. */
export function useMoving(key) {
  const [seen, setSeen] = useState(key);
  const [moving, setMoving] = useState(false);
  if (key !== seen) {
    setSeen(key);
    setMoving(true);
  }
  useEffect(() => {
    if (!moving) return undefined;
    const timer = setTimeout(() => setMoving(false), 700);
    return () => clearTimeout(timer);
  }, [moving, key]);
  return moving;
}

const isMoving = (motion) => ['running', 'paused'].includes(motion?.playState);
const mix = (a, b, p) => a + (b - a) * p;
/** Where a moving thing is right now: part of the way from `from` to `at`. */
function placeNow({ from, at, motion }) {
  const p = isMoving(motion) ? motion.effect.getComputedTiming().progress ?? 1 : 1;
  return { x: mix(from.x, at.x, p), y: mix(from.y, at.y, p), w: mix(from.w, at.w, p), h: mix(from.h, at.h, p) };
}

/**
 * Makes the things in a list glide to their new places when the list changes, instead of jumping there.
 * Put the ref on the element that holds them, and `data-key` on each. One that is taken away shrinks out of sight.
 * With `scales` off they keep their size, and one that is taken away only fades.
 * A change in the middle of a motion carries on from wherever everything is.
 */
export function useGlide(selector = '[data-key]', scales = true) {
  const holder = useRef(null);
  const known = useRef(new Map());

  const read = (el) => {
    let x = 0;
    let y = 0;
    for (let up = el; up && up !== holder.current; up = up.offsetParent) {
      x += up.offsetLeft;
      y += up.offsetTop;
    }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight };
  };

  useLayoutEffect(() => {
    if (!holder.current) return;
    const still = isCalm() || document.body.classList.contains('resizing');
    const before = known.current;
    const now = new Map();
    const frame = holder.current.getBoundingClientRect();
    const inSight = ({ y, h }) => frame.top + y < innerHeight + 200 && frame.top + y + h > -200;
    const timing = spring('smooth');
    for (const el of holder.current.querySelectorAll(selector)) {
      const at = read(el);
      const old = before.get(el.dataset.key);
      const same = old && (scales ? ['x', 'y', 'w', 'h'] : ['x', 'y']).every((side) => Math.abs(old.at[side] - at[side]) < 1);
      if (same && old.el === el) {
        now.set(el.dataset.key, old);
        continue;
      }
      const item = { el, at, from: at };
      now.set(el.dataset.key, item);
      if (!old || still || !at.w || !old.at.w) continue;
      const from = placeNow(old);
      old.motion?.cancel();
      if (!inSight(from) && !inSight(at)) continue;
      item.from = from;
      item.motion = el.animate([
        { transformOrigin: '0 0', transform: `translate(${from.x - at.x}px, ${from.y - at.y}px) ${scales ? `scale(${from.w / at.w}, ${from.h / at.h})` : ''}` },
        { transformOrigin: '0 0', transform: 'none' },
      ], timing);
    }
    const gone = [...before].filter(([key]) => !now.has(key));
    // A list that was replaced as a whole has nothing to follow.
    if (!still && gone.length && (gone.length === 1 || gone.length < before.size / 2)) {
      for (const [, item] of gone) {
        const place = placeNow(item);
        if (place.w && inSight(place)) leave(item.el, holder.current, place, scales ? 0.88 : 1);
      }
    }
    known.current = now;
  });

  // Pictures that load and windows that change size move things too. That is only noted, not animated.
  useEffect(() => {
    if (!holder.current) return undefined;
    const watch = new ResizeObserver(() => {
      for (const item of known.current.values()) {
        if (!item.el.isConnected) continue;
        const at = read(item.el);
        if (!isMoving(item.motion)) item.from = at;
        item.at = at;
      }
    });
    watch.observe(holder.current);
    return () => watch.disconnect();
  }, []);
  return holder;
}

/** Shows a copy of something that was just taken away, shrinking out of sight where it was. */
export function leave(el, holder, place, scale = 0.88) {
  if (isCalm()) return;
  const copy = el.cloneNode(true);
  copy.inert = true;
  copy.removeAttribute('data-key');
  copy.removeAttribute('data-id');
  copy.classList.add('gone-copy');
  if (place) Object.assign(copy.style, { position: 'absolute', left: `${place.x}px`, top: `${place.y}px`, width: `${place.w}px`, height: `${place.h}px`, margin: 0 });
  const texts = el.querySelectorAll('textarea');
  copy.querySelectorAll('textarea').forEach((t, i) => { t.value = texts[i].value; });
  holder.append(copy);
  // `scale` leaves a place set with `transform` alone.
  copy.animate([{}, { opacity: 0, scale }], { ...spring('quick'), fill: 'forwards' }).finished.finally(() => copy.remove());
}

/** Grows or shrinks a box to its new height when what is in it changes. */
export function useGrow() {
  const box = useRef(null);
  const last = useRef({});
  useLayoutEffect(() => {
    const el = box.current;
    const { motion, height } = last.current;
    const running = isMoving(motion);
    const from = running ? el.offsetHeight : height;
    if (running) motion.cancel();
    const to = el.offsetHeight;
    last.current = { height: to };
    if (from === undefined || Math.abs(from - to) < 2 || isCalm()) return;
    last.current.motion = el.animate([{ height: `${from}px`, overflow: 'clip' }, { height: `${to}px`, overflow: 'clip' }], spring('smooth'));
  });
  // The corner of a prompt can be pulled, which is not a change to follow.
  useEffect(() => {
    const watch = new ResizeObserver(() => {
      if (!isMoving(last.current.motion)) last.current.height = box.current.offsetHeight;
    });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  return box;
}

/**
 * Flies a picture from `img` to where the change puts it. `find` returns its new picture once that is there.
 * The copy follows its goal, so it lands well even when the canvas moves meanwhile.
 */
export function fly(img, find) {
  const start = img?.getBoundingClientRect();
  if (!start?.width || isCalm()) return;
  const copy = Object.assign(document.createElement('img'), { src: img.currentSrc || img.src, className: 'flying', alt: '' });
  const put = (r) => Object.assign(copy.style, { translate: `${r.x}px ${r.y}px`, width: `${r.width}px`, height: `${r.height}px` });
  put(start);
  let began = 0;
  let goal = null;
  const step = (time) => {
    began ||= time;
    goal = goal?.isConnected ? goal : find();
    const p = Math.min(1, (time - began) / smooth.duration);
    // It never showed up, such as in a folded canvas.
    if (!goal && p > 0.2) return copy.remove();
    if (goal) {
      copy.isConnected || document.body.append(copy);
      goal.style.visibility = 'hidden';
      const end = goal.getBoundingClientRect();
      const e = smooth.ease(p);
      put({ x: mix(start.x, end.x, e), y: mix(start.y, end.y, e) - Math.sin(Math.PI * e) * 14, width: mix(start.width, end.width, e), height: mix(start.height, end.height, e) });
    }
    if (p < 1) return void requestAnimationFrame(step);
    if (goal) goal.style.visibility = '';
    return copy.remove();
  };
  requestAnimationFrame(step);
}

/** The fill behind the chosen button of a small group. It slides from one to the next. Goes first inside the group. */
export function Thumb() {
  const thumb = useRef(null);
  const place = (slide) => {
    const el = thumb.current;
    const on = el.parentElement.querySelector('[aria-pressed=true]');
    el.hidden = !on;
    if (!on) return;
    if (!slide) el.style.transition = 'none';
    Object.assign(el.style, { translate: `${on.offsetLeft}px ${on.offsetTop}px`, width: `${on.offsetWidth}px`, height: `${on.offsetHeight}px` });
    if (!slide) {
      el.getBoundingClientRect();
      el.style.transition = '';
    }
  };
  const placed = useRef(false);
  useLayoutEffect(() => {
    place(placed.current);
    placed.current = true;
  });
  useEffect(() => {
    let first = true;
    const watch = new ResizeObserver(() => {
      if (!first) place(false);
      first = false;
    });
    watch.observe(thumb.current.parentElement);
    return () => watch.disconnect();
  }, []);
  return <i className="thumb" ref={thumb} aria-hidden="true" />;
}

/**
 * For a bar whose parts stand in one row or in two, by the width of what it is in. When that flips, the bar grows
 * to its new size and each part slides to its new place.
 */
export function useRegroup() {
  const bar = useRef(null);
  useEffect(() => {
    const el = bar.current;
    const look = () => {
      const whole = el.getBoundingClientRect();
      return { rows: getComputedStyle(el).flexWrap, width: whole.width, height: whole.height, parts: [...el.children].map((part) => ({ part, ...part.getBoundingClientRect().toJSON() })) };
    };
    let last = look();
    const watch = new ResizeObserver(() => {
      if (getComputedStyle(el).flexWrap === last.rows || isCalm()) {
        last = look();
        return;
      }
      const before = last;
      last = look();
      const timing = spring('smooth');
      // From here the measurements are those of the first frame, so each part starts right where it was.
      el.animate([{ width: `${before.width}px`, height: `${before.height}px` }, { width: `${last.width}px`, height: `${last.height}px` }], timing);
      const middle = ({ left, width }) => left + width / 2;
      const frame = el.getBoundingClientRect();
      for (const { part, left, top, width } of before.parts) {
        const at = part.getBoundingClientRect();
        if (!at.width) continue;
        const grows = part.matches('.accent');
        // The bar never sticks out of a narrow canvas, so neither do its parts.
        const from = Math.max(frame.left + 8, Math.min(left, frame.right - width - 8));
        const x = grows ? middle({ left: from, width }) - middle(at) : from - at.left;
        part.animate([{ transform: `translate(${x}px, ${top - at.top}px)` }, { transform: 'none' }], timing);
        if (grows) {
          const cut = Math.max(0, (at.width - width) / 2);
          part.animate([{ clipPath: `inset(0 ${cut}px round 999px)` }, { clipPath: 'inset(0 0px round 999px)' }], timing);
        }
      }
    });
    watch.observe(el.closest('.canvas'));
    return () => watch.disconnect();
  }, []);
  return bar;
}
