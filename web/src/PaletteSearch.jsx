import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Swatches } from './Palette.jsx';
import { fly, useGlide } from './motion.jsx';
import { FAMILIES, findPalettes } from './palettes.js';
import { editSearch, paletteOf, placeBox, removeBox, searchOf } from './project.js';
import { carryBox, Icon, RemoveButton } from './ui.jsx';

const ROUND = 24; // how many show at first, and how many more on scrolling down

/** Searches color palettes by words, in the place of the search for images. Nothing is asked anywhere, so the answer is there while typing. */
export function PaletteSearch({ project, box, canUndo, change, update, onUndo, children }) {
  const { id, palettes: { words, family } } = searchOf(project);
  const found = useMemo(() => findPalettes(words, family), [words, family]);
  const [many, setMany] = useState(ROUND);
  const feed = useRef(null);
  const tiles = useGlide();
  const across = useAcross(feed);
  const used = paletteOf(project)?.colors.join();

  const look = (next) => {
    update((p) => editSearch(p, id, (s) => ({ palettes: { ...s.palettes, ...next } })));
    setMany(ROUND);
    feed.current.scrollTop = 0;
  };
  const fill = () => {
    const { scrollTop, clientHeight, scrollHeight } = feed.current;
    if (many < found.length && scrollTop + clientHeight > scrollHeight - 300) setMany(many + ROUND);
  };
  useLayoutEffect(fill); // a tall window takes more than one round

  // There is one palette on a canvas, so this one takes its place. Undo brings the other back.
  const pick = (palette, colors, strip) => {
    if (colors.join() === used) return change((p) => removeBox(p, paletteOf(p).id));
    fly(strip, () => document.querySelector('.box.palette .strips'));
    return change((p) => placeBox(p, { name: palette.name, colors }));
  };
  return (
    <article className="palette-search">
      <div className="find">
        <form className="query" onSubmit={(e) => { e.preventDefault(); document.activeElement.blur(); }}>
          <Icon name="search" size={16} />
          <input ref={box} aria-label="Search palettes" placeholder="A color, a mood, or a thing" autoFocus={!words} value={words} onChange={(e) => look({ words: e.target.value })} />
          {words && <RemoveButton label="Clear this search" onClick={() => { look({ words: '' }); box.current?.focus(); }} />}
        </form>
        <button type="button" className="round" aria-label="Undo" title="Undo" disabled={!canUndo} onClick={onUndo}><Icon name="undo" /></button>
      </div>
      <div className="tools">
        {children}
        <div className="dots" role="group" aria-label="With a color">
          {Object.entries(FAMILIES).map(([name, color]) => (
            <button key={name} type="button" aria-label={`With ${name}`} title={`With ${name}`} aria-pressed={family === name} onClick={() => look({ family: family === name ? '' : name })}><i style={{ background: color }} /></button>
          ))}
        </div>
        <small role="status">{found.length > 0 && `${found.length} palette${found.length > 1 ? 's' : ''}`}</small>
      </div>
      <div className="feed" ref={feed} onScroll={fill}>
        <div className="found-palettes" ref={tiles} style={{ '--across': across }}>
          {found.slice(0, many).map((p) => <Found key={p.id} palette={p} used={used} onPick={pick} />)}
        </div>
        {!found.length && <p className="status" role="status">{words.trim() ? `No palettes for “${words.trim()}”${family && ` with ${family}`}. Try a color like olive, or a word like dusk or moss.` : 'No palettes found.'}</p>}
      </div>
    </article>
  );
}

function Found({ palette, used, onPick }) {
  const [over, setOver] = useState(-1);
  const colors = palette.colors.map((c) => c.hex);
  const added = colors.join() === used;
  const names = palette.colors.map((c) => c.name).join(', ');
  const at = palette.colors[over];
  return (
    <div className={`tile new ${added ? 'added' : ''}`} data-key={palette.id} draggable onDragStart={(e) => carryBox(e, { name: palette.name, colors })}>
      <button
        type="button" className="open" aria-pressed={added} aria-label={`${added ? 'Take off the canvas' : 'Add to the canvas'}: ${names}`} title={added ? 'Take off the canvas' : 'Add to the canvas, or drag it there'}
        onPointerMove={(e) => setOver([...e.currentTarget.firstChild.children].indexOf(e.target))} onPointerLeave={() => setOver(-1)}
        onClick={(e) => onPick(palette, colors, e.currentTarget.firstChild)}
      >
        <Swatches colors={colors} />
      </button>
      <span className="round add" aria-hidden="true"><Icon name="plus" weight={2.4} /></span>
      <p>{at ? <><b>{at.name}</b> {at.hex}</> : names}</p>
    </div>
  );
}

/** How many fit side by side. */
function useAcross(ref) {
  const [across, setAcross] = useState(3);
  useLayoutEffect(() => {
    const fit = () => setAcross(ref.current.clientWidth > 900 ? 5 : ref.current.clientWidth > 480 ? 3 : 2);
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [ref]);
  return across;
}
