import { useLayoutEffect, useRef, useState } from 'react';
import { isCalm, spring } from './motion.jsx';
import { isAdded } from './project.js';
import { Icon, Picture } from './ui.jsx';

/** The picture on the page that this one came from. A finished image comes from the large one in the Output panel. */
const sourceOf = ({ id, made }) => [...document.querySelectorAll(made ? `.large[data-key="${CSS.escape(made)}"] figure > img` : `[data-key="${CSS.escape(id)}"] img`)].find((el) => {
  const { top, bottom, width } = el.getBoundingClientRect();
  return width && top < innerHeight && bottom > 60 && !el.closest('[inert]');
});

/** The size a picture is drawn at. Some leave space around it to fit all of it in. */
function drawnSize(img) {
  const { offsetWidth: width, offsetHeight: height, naturalWidth, naturalHeight } = img;
  if (!naturalWidth || getComputedStyle(img).objectFit !== 'contain') return { width, height };
  const scale = Math.min(width / naturalWidth, height / naturalHeight);
  return { width: naturalWidth * scale, height: naturalHeight * scale };
}

/** Where a picture is drawn on the page. */
function drawnAt(img) {
  const box = img.getBoundingClientRect();
  if (getComputedStyle(img).objectFit !== 'contain') return box;
  const { width, height } = drawnSize(img);
  const atTop = getComputedStyle(img).objectPosition.endsWith(' 0%');
  return { left: box.left + (box.width - width) / 2, top: box.top + (atTop ? 0 : (box.height - height) / 2), width, height };
}

/** How the large picture looks while it lies exactly on the small one, cropped the same way. */
function over(large, small) {
  const to = large.getBoundingClientRect();
  const from = drawnAt(small);
  const drawn = drawnSize(large);
  const scale = Math.max(from.width / drawn.width, from.height / drawn.height);
  const x = Math.max(0, (to.width - from.width / scale) / 2);
  const y = Math.max(0, (to.height - from.height / scale) / 2);
  return { transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${scale})`, clipPath: `inset(${y}px ${x}px)` };
}
const FLAT = { transform: 'none', clipPath: 'inset(0px 0px)' };

// The room kept free under a picture at full size, for the words and buttons.
const FOOTER = 96;
const between = (low, value, high) => Math.min(high, Math.max(low, value));

/** Moves a picture at full size, but never further than its own edges. `center` is where its middle is when it fits the window. */
function within({ x, y, scale }, { center, width, height }) {
  const keep = (at, half, middle, room) => (half * 2 <= room ? room / 2 - middle : between(room - middle - half, at, half - middle));
  return { scale, x: keep(x, (width * scale) / 2, center.x, innerWidth), y: keep(y, (height * scale) / 2, center.y, innerHeight - FOOTER) };
}

/** A picture grows out of its place on the page, and goes back into it. */
export function Preview({ image, preview, project, onMove, onAdd, onClose }) {
  const dialog = useRef(null);
  const closing = useRef(false);
  const picture = () => dialog.current.querySelector(':scope > img');
  const [size, setSize] = useState(null); // of the picture itself, and how much larger that is than it is shown
  const [full, setFull] = useState(null); // at full size: { x, y, scale }
  const pull = useRef(null); // while the picture is dragged

  const measure = () => {
    const { naturalWidth: width, naturalHeight: height } = picture();
    if (width) setSize({ width, height, scale: width / drawnSize(picture()).width });
  };
  useLayoutEffect(() => {
    const again = () => {
      setFull(null);
      measure();
    };
    addEventListener('resize', again);
    return () => removeEventListener('resize', again);
  }, []);
  const canGrow = size?.scale > 1.05;
  // Where the picture lies when it fits the window, whatever it looks like now.
  const place = () => {
    const box = dialog.current.getBoundingClientRect();
    const img = picture();
    return { center: { x: box.left + img.offsetLeft + img.offsetWidth / 2, y: box.top + img.offsetTop + img.offsetHeight / 2 }, ...drawnSize(img) };
  };
  /** Shows every pixel, with the point that was clicked staying where it is. */
  const toggleFull = (e) => {
    if (full || !canGrow) return setFull(null);
    const at = place();
    const [x, y] = e?.clientX ? [e.clientX - at.center.x, e.clientY - at.center.y] : [0, 0];
    return setFull(within({ x: x * (1 - size.scale), y: y * (1 - size.scale), scale: size.scale }, at));
  };
  const move = (step) => {
    setFull(null);
    setSize(null);
    onMove(step);
  };
  const dragging = {
    onPointerDown: (e) => {
      if (e.button) return;
      pull.current = { x: e.clientX, y: e.clientY, from: full, moved: false };
      if (full) e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e) => {
      const start = pull.current;
      if (!start?.from) return;
      const [x, y] = [e.clientX - start.x, e.clientY - start.y];
      if (Math.hypot(x, y) > 4) start.moved = true;
      if (start.moved) setFull(within({ ...start.from, x: start.from.x + x, y: start.from.y + y }, place()));
    },
    onPointerCancel: () => { pull.current = null; },
    onClick: (e) => {
      const { moved } = pull.current ?? {};
      pull.current = null;
      if (!moved) toggleFull(e);
    },
    onWheel: (e) => full && setFull(within({ ...full, x: full.x - e.deltaX, y: full.y - e.deltaY }, place())),
  };

  useLayoutEffect(() => {
    dialog.current.showModal();
    const small = sourceOf(image);
    if (small && !isCalm()) picture().animate([over(picture(), small), FLAT], spring('smooth'));
    // Only as it opens. The next pictures come in on their own.
  }, []);
  // Its place on the page stays empty meanwhile.
  useLayoutEffect(() => {
    const small = sourceOf(image);
    if (!small || isCalm()) return undefined;
    small.style.visibility = 'hidden';
    return () => { small.style.visibility = ''; };
  }, [image.id]);

  function close() {
    if (closing.current) return;
    closing.current = true;
    if (isCalm()) return void onClose();
    const large = picture();
    const small = sourceOf(image);
    const { transform, clipPath } = getComputedStyle(large);
    const now = { transform, clipPath: clipPath === 'none' ? FLAT.clipPath : clipPath };
    large.getAnimations().forEach((a) => a.cancel());
    Object.assign(large.style, { transition: 'none', transform: 'none' });
    dialog.current.dataset.leaving = '';
    const back = large.animate([now, small ? over(large, small) : { ...now, opacity: 0, scale: 0.94 }], { ...spring(small ? 'smooth' : 'quick'), fill: 'forwards' });
    // The last bit of a spring is too small to see, so the page is free a little sooner.
    setTimeout(onClose, back.effect.getComputedTiming().duration * (small ? 0.72 : 0.6));
  }
  const added = preview.found && isAdded(project, image.id);
  const keys = (e) => {
    if (e.key === 'ArrowRight') move(1);
    if (e.key === 'ArrowLeft') move(-1);
  };
  const linked = /^https?:/.test(image.pageUrl);
  return (
    <dialog ref={dialog} className="preview" data-full={full ? '' : undefined} aria-label={image.title} onCancel={(e) => { e.preventDefault(); close(); }} onKeyDown={keys} onClick={(e) => e.target === dialog.current && close()}>
      <i className="sheet" />
      {/* The small copy shows until the large one arrives. */}
      <Picture
        key={image.id} image={image} large onLoad={measure} {...dragging} data-grows={canGrow ? '' : undefined}
        style={{ transform: full ? `translate(${full.x}px, ${full.y}px) scale(${full.scale})` : undefined, transition: pull.current?.moved ? 'none' : undefined, backgroundImage: `url(${JSON.stringify(image.thumbUrl)})`, aspectRatio: image.width && image.height ? `auto ${image.width} / ${image.height}` : undefined }}
      />
      <footer>
        <div>
          <b>{image.title}</b>
          <span>{[image.artist, image.source, image.license, image.made && size && `${size.width} × ${size.height}`].filter(Boolean).join(' · ')}</span>
        </div>
        {canGrow && <button type="button" className="quiet" onClick={() => toggleFull()}>{full ? 'Fit to Window' : 'Full Size'}</button>}
        {preview.images.length > 1 && (
          <>
            <button type="button" className="round" aria-label="Previous image" onClick={() => move(-1)}><Icon name="left" /></button>
            <button type="button" className="round" aria-label="Next image" onClick={() => move(1)}><Icon name="right" /></button>
          </>
        )}
        {linked && <a href={image.pageUrl} target="_blank" rel="noreferrer">Source<Icon name="out" size={16} /></a>}
        {preview.found && <button type="button" className="accent" disabled={added} onClick={onAdd}>{added ? 'Added' : 'Add'}</button>}
        <button type="button" className="round" aria-label="Close" onClick={close}><Icon name="x" /></button>
      </footer>
    </dialog>
  );
}
