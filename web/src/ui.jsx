import { useEffect, useRef, useState } from 'react';
import { isFilm } from './project.js';
import { Film } from './Video.jsx';

const PATHS = {
  x: 'M5 5l14 14M19 5L5 19',
  style: 'M4 20c3.2 0 5.5-.8 5.5-3.8A2.7 2.7 0 0 0 6.8 13.5C4.5 13.5 5.5 17.5 4 20zM9.3 14.5L19 4l1.5 1.3-9.3 10.9',
  color: 'M12 3.5c3.6 4.5 5.5 7.3 5.5 10.5a5.5 5.5 0 0 1-11 0c0-3.2 1.9-6 5.5-10.5z',
  composition: 'M4 4h16v16H4zM4 14h16M10.5 4v16',
  subject: 'M5.5 18.5C4 10 10 4.5 20 4.5c0 10-5.5 15.5-14.5 14zM4 20.5l9-9.5',
  lighting: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  lettering: 'M5 7V4h14v3M12 4v16M9 20h6',
  check: 'M4 12.5l5.5 5.5L20 6.5',
  undo: 'M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2',
  redo: 'M15 7l5 5-5 5M20 12H9a5 5 0 0 0 0 10h2',
  plus: 'M12 4v16M4 12h16',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L21 21',
  down: 'M6 9l6 6 6-6',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  prompt: 'M5 7V4h14v3M12 4v16M9 20h6',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4',
  video: 'M3 6h12v12H3zM15 11l6-4v10l-6-4z',
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M8.5 5v14M15.5 5v14',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  muted: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  motion: 'M3 8h9M3 12h6M3 16h9M14 6l6 6-6 6',
  cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  shrink: 'M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  bookmark: 'M6 4h12v16l-6-4.5L6 20z',
  folder: 'M3 6h6l2 2.5h10V19H3z',
  pencil: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5',
  blank: 'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z',
  lens: 'M21 11V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h6M3 15l4.5-4.5 4 4M20 15.5a3.5 3.5 0 1 0-7 0 3.5 3.5 0 1 0 7 0M19.2 18.2L22 21',
  swap: 'M4 9h15M15 5l4 4-4 4M20 16H5M9 12l-4 4 4 4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4',
  rerun: 'M20 11a8 8 0 1 0-1.5 6M20 4v7h-7',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  out: 'M7 17L17 7M9 7h8v8',
  settings: 'M10.19 5.24L10.33 2.55L13.67 2.55L13.81 5.24L15.50 5.94L17.51 4.14L19.86 6.49L18.06 8.50L18.76 10.19L21.45 10.33L21.45 13.67L18.76 13.81L18.06 15.50L19.86 17.51L17.51 19.86L15.50 18.06L13.81 18.76L13.67 21.45L10.33 21.45L10.19 18.76L8.50 18.06L6.49 19.86L4.14 17.51L5.94 15.50L5.24 13.81L2.55 13.67L2.55 10.33L5.24 10.19L5.94 8.50L4.14 6.49L6.49 4.14L8.50 5.94zM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
};

export function Icon({ name, size = 18, weight = 1.8 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** Hides a picture that won't load, so only its empty space shows. */
export const hide = (e) => e.currentTarget.classList.add('lost');

/** The X that takes something away. One click, and Undo brings it back. */
export function RemoveButton({ label, onClick, className = '', size = 16 }) {
  return <button type="button" className={`round remove nodrag ${className}`} aria-label={label} title={label} onClick={onClick}><Icon name="x" size={size} weight={2.2} /></button>;
}

const CARRIED = 'application/x-adtool';
/** Starts dragging an image that can be dropped on the canvas. `from` is the group it is in, if any. */
export function carry(e, image, from = '') {
  e.stopPropagation();
  e.dataTransfer.setData(CARRIED, JSON.stringify(image));
  // While dragging, a page can only see the kinds of data. This one lets the canvas tell the image's own group from the others.
  if (from) e.dataTransfer.setData(`${CARRIED}-${from}`, '1');
  e.dataTransfer.effectAllowed = 'copyMove';
}
export const carried = (e) => {
  const text = e.dataTransfer.getData(CARRIED);
  return text ? JSON.parse(text) : null;
};
const CARRIED_BOX = `${CARRIED}-box`;
/** Starts dragging something from the Library that is more than one image. */
export function carryBox(e, box) {
  e.dataTransfer.setData(CARRIED_BOX, JSON.stringify(box));
  e.dataTransfer.effectAllowed = 'copyMove';
}
export const carriesBox = (e) => e.dataTransfer.types.includes(CARRIED_BOX);
export const carriedBox = (e) => (carriesBox(e) ? JSON.parse(e.dataTransfer.getData(CARRIED_BOX)) : null);
export const cameFrom = (e, box) => e.dataTransfer.types.includes(`${CARRIED}-${box}`);

/** Closes a pop-up on Escape or a press outside it. */
export function useDismiss(open, close) {
  const box = useRef(null);
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return undefined;
    const key = (e) => e.key === 'Escape' && latest.current();
    const press = (e) => !box.current?.contains(e.target) && latest.current();
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', press, true);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', press, true);
    };
  }, [open]);
  return box;
}

/** A web image, or a video that plays while the pointer is on it. */
export const Picture = (props) => (isFilm(props.image) && !props.large ? <Film image={props.image}><Still {...props} /></Film> : <Still {...props} />);

/** A web image that falls back to its small copy when the large one won't load. */
function Still({ image, large, ...rest }) {
  // A large copy that won't load falls back to the small one. If that fails too, only the empty space shows.
  const [failed, setFailed] = useState(0);
  const lost = failed > (large ? 1 : 0);
  return (
    <img
      {...rest} className={lost ? 'lost' : undefined} src={large && !failed ? image.imageUrl : image.thumbUrl}
      alt={image.title} draggable={false} onError={() => setFailed(failed + 1)}
    />
  );
}

const shown = new Set();
/** For things that were there before the page showed them, such as those of a saved project. They don't animate in. */
export const alreadyShown = (ids) => ids.forEach((id) => shown.add(id));
/** True the first time something is on screen, so it can animate in then and not each time it is drawn again. */
export function useFirst(id) {
  const [first] = useState(() => !shown.has(id));
  useEffect(() => {
    shown.add(id);
  }, [id]);
  return first;
}

export function when(time) {
  const day = (t) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((day(Date.now()) - day(time)) / 86_400_000);
  if (days < 2) return days ? 'Yesterday' : 'Today';
  return new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
