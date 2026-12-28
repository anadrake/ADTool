import { useEffect, useRef } from 'react';
import { isAdded } from './project.js';
import { Icon, Picture } from './ui.jsx';

export function Preview({ image, preview, project, onMove, onAdd, onClose }) {
  const dialog = useRef(null);
  useEffect(() => dialog.current.showModal(), []);
  const added = preview.found && isAdded(project, image.id);
  const keys = (e) => {
    if (e.key === 'ArrowRight') onMove(1);
    if (e.key === 'ArrowLeft') onMove(-1);
  };
  const linked = /^https?:/.test(image.pageUrl);
  return (
    <dialog ref={dialog} className="preview" aria-label={image.title} onClose={onClose} onKeyDown={keys} onClick={(e) => e.target === dialog.current && onClose()}>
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
        <button type="button" className="round" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
      </footer>
    </dialog>
  );
}
