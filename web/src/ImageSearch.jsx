import { useEffect, useRef, useState } from 'react';
import { addFiles, LIKE_HINT } from './api.js';
import { Icon, Picture } from './ui.jsx';

const PARTS = [['style', 'Style'], ['colors', 'Colors'], ['subject', 'Subject'], ['layout', 'Layout']];

/** The button in a search bar that starts a search from an image. */
export function ImageSearchButton({ onClick }) {
  return <button type="button" className="round by-image" aria-label="Search by image" title="Search by image" onClick={onClick}><Icon name="lens" size={20} /></button>;
}

/** Two steps: choose an image, then what the results should share with it. `ready` are images already in the app, and `file` is one that was dropped. */
export function ImageSearch({ ready, readyLabel, file, onSearch, onClose, ...rest }) {
  const dialog = useRef(null);
  const [image, setImage] = useState(null);
  const [match, setMatch] = useState(['style', 'colors']);
  const [problem, setProblem] = useState('');
  const choices = [...new Map(ready.map((r) => [r.thumbUrl, r])).values()].slice(0, 5);
  useEffect(() => dialog.current.showModal(), []);
  useEffect(() => {
    if (file) take([file]);
  }, []);

  async function take(files) {
    const file = [...files].find((f) => f.type.startsWith('image/'));
    if (!file) return setProblem('Use a JPG, PNG or WebP image');
    setProblem('');
    try {
      const [added] = await addFiles([await smaller(file)]);
      return setImage({ ...added, title: file.name });
    } catch (err) {
      return setProblem(err.message);
    }
  }
  const flip = (id) => setMatch((now) => {
    const next = now.includes(id) ? now.filter((m) => m !== id) : [...now, id];
    return next.length ? next : now;
  });

  return (
    <dialog
      {...rest} ref={dialog} className="image-search" aria-label="Search by image" onCancel={(e) => { e.preventDefault(); onClose(); }} onClose={onClose} onClick={(e) => e.target === dialog.current && onClose()}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); take(e.dataTransfer.files); }}
    >
      <header>
        <h2>Search by image</h2>
        <button type="button" className="round" aria-label="Close" onClick={onClose}><Icon name="x" size={14} weight={2.2} /></button>
      </header>
      {image ? (
        <>
          <div className="matching">
            <Picture image={image} />
            <div>
              <p>What should match?</p>
              <div role="group" aria-label="What should match?">
                {PARTS.map(([id, label]) => <button key={id} type="button" aria-pressed={match.includes(id)} onClick={() => flip(id)}>{label}</button>)}
              </div>
            </div>
          </div>
          <button type="button" className="other" onClick={() => setImage(null)}><Icon name="swap" size={15} weight={2.2} />Change Image</button>
          <button type="button" className="accent" title={LIKE_HINT} onClick={() => { onClose(); onSearch(image, match); }}>Search</button>
        </>
      ) : (
        <>
          <label className="choose">
            <Icon name="image" size={26} />Drop an image, or choose a file
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => take(e.target.files)} />
          </label>
          {choices.length > 0 && (
            <>
              <p>{readyLabel}</p>
              <div className="ready">
                {choices.map((r) => <button key={r.id} type="button" aria-label={`Use ${r.title}`} title={r.title} onClick={() => setImage(r)}><Picture image={r} /></button>)}
              </div>
            </>
          )}
        </>
      )}
      {problem && <p className="problem" role="alert">{problem}</p>}
    </dialog>
  );
}

const LONGEST = 1024;
/** Photos can be too large to compare. A smaller copy finds the same things. */
async function smaller(file) {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error('That image could not be opened. Use a JPG, PNG or WebP image');
  });
  const scale = LONGEST / Math.max(picture.width, picture.height);
  if (scale >= 1) return file;
  const canvas = new OffscreenCanvas(Math.round(picture.width * scale), Math.round(picture.height * scale));
  const paint = canvas.getContext('2d');
  paint.fillStyle = '#fff';
  paint.fillRect(0, 0, canvas.width, canvas.height);
  paint.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
}
