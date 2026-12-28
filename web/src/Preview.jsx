import { useEffect, useLayoutEffect, useRef } from 'react';
import { isCalm, spring } from './motion.jsx';
import { isAdded } from './project.js';
import { Icon, Picture } from './ui.jsx';

/** The small picture on the page that this one came from. */
const sourceOf = (id) => [...document.querySelectorAll(`[data-key="${CSS.escape(id)}"] img`)].find((el) => {
  const { top, bottom, width } = el.getBoundingClientRect();
  return width && top < innerHeight && bottom > 60 && !el.closest('[inert]');
});

/** How the large picture looks while it lies exactly on the small one, cropped the same way. */
function over(large, small) {
  const to = large.getBoundingClientRect();
  const from = small.getBoundingClientRect();
  const scale = Math.max(from.width / to.width, from.height / to.height);
  const x = Math.max(0, (to.width - from.width / scale) / 2);
  const y = Math.max(0, (to.height - from.height / scale) / 2);
  return { transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${scale})`, clipPath: `inset(${y}px ${x}px)` };
}
const FLAT = { transform: 'none', clipPath: 'inset(0px 0px)' };

/** A picture grows out of its place on the page, and goes back into it. */
export function Preview({ image, preview, project, onMove, onAdd, onClose }) {
  const dialog = useRef(null);
  const closing = useRef(false);
  const picture = () => dialog.current.querySelector(':scope > img');

  useLayoutEffect(() => {
    dialog.current.showModal();
    const small = sourceOf(image.id);
    if (small && !isCalm()) picture().animate([over(picture(), small), FLAT], spring('smooth'));
    // Only as it opens. The next pictures come in on their own.
  }, []);
  // Its place on the page stays empty meanwhile.
  useLayoutEffect(() => {
    const small = sourceOf(image.id);
    if (!small || isCalm()) return undefined;
    small.style.visibility = 'hidden';
    return () => { small.style.visibility = ''; };
  }, [image.id]);

  function close() {
    if (closing.current) return;
    closing.current = true;
    if (isCalm()) return void onClose();
    const large = picture();
    const small = sourceOf(image.id);
    const { transform, clipPath } = getComputedStyle(large);
    const now = { transform, clipPath: clipPath === 'none' ? FLAT.clipPath : clipPath };
    large.getAnimations().forEach((a) => a.cancel());
    dialog.current.dataset.leaving = '';
    const back = large.animate([now, small ? over(large, small) : { ...now, opacity: 0, scale: 0.94 }], { ...spring(small ? 'smooth' : 'quick'), fill: 'forwards' });
    // The last bit of a spring is too small to see, so the page is free a little sooner.
    setTimeout(onClose, back.effect.getComputedTiming().duration * (small ? 0.72 : 0.6));
  }
  const added = preview.found && isAdded(project, image.id);
  const keys = (e) => {
    if (e.key === 'ArrowRight') onMove(1);
    if (e.key === 'ArrowLeft') onMove(-1);
  };
  const linked = /^https?:/.test(image.pageUrl);
  return (
    <dialog ref={dialog} className="preview" aria-label={image.title} onCancel={(e) => { e.preventDefault(); close(); }} onKeyDown={keys} onClick={(e) => e.target === dialog.current && close()}>
      <i className="sheet" />
      {/* The small copy shows until the large one arrives. */}
      <Picture key={image.id} image={image} large style={{ backgroundImage: `url(${JSON.stringify(image.thumbUrl)})`, aspectRatio: image.width && image.height ? `${image.width} / ${image.height}` : undefined }} />
      <footer>
        <div>
          <b>{image.title}</b>
          <span>{[image.artist, image.source, image.license].filter(Boolean).join(' · ')}</span>
        </div>
        {preview.images.length > 1 && (
          <>
            <button type="button" className="round" aria-label="Previous image" onClick={() => onMove(-1)}><Icon name="left" /></button>
            <button type="button" className="round" aria-label="Next image" onClick={() => onMove(1)}><Icon name="right" /></button>
          </>
        )}
        {linked && <a href={image.pageUrl} target="_blank" rel="noreferrer">Source<Icon name="out" size={16} /></a>}
        {preview.found && <button type="button" className="accent" disabled={added} onClick={onAdd}>{added ? 'Added' : 'Add'}</button>}
        <button type="button" className="round" aria-label="Close" onClick={close}><Icon name="x" /></button>
      </footer>
    </dialog>
  );
}
