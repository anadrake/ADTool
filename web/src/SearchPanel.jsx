import { accounts } from '../../src/accounts.js';
import { Refill } from './Credit.jsx';
import { useLayoutEffect, useRef, useState } from 'react';
import { LIKE_COST, LIKE_HINT, SOURCES, sourcesFor, SPARE_COST } from './api.js';
import { LIKE_WAIT } from './ask.js';
import { Swatches } from './Palette.jsx';
import { PaletteSearch } from './PaletteSearch.jsx';
import { ImageSearch, ImageSearchButton } from './ImageSearch.jsx';
import { isAlone } from './panels.js';
import { fly, Presence, useGlide } from './motion.jsx';
import { findPalettes } from './palettes.js';
import { PanelButton } from './Panels.jsx';
import { editSearch, hasRun, inUse, isAdded, isEdited, isFilm, isGroup, isPalette, isSketch, nameOf, searchAgain, searchByImage, searchLike, searchOf, setKind, showPalettes, startSearch, toggleImage, visible } from './project.js';
import { carry, Icon, Picture, RemoveButton, useDismiss, useFirst } from './ui.jsx';

export function SearchPanel(props) {
  const { project, panels, shelf, change } = props;
  const folded = !panels.open.search;
  return (
    <div className="pane is-search">
      <section className="searches" aria-label={shelf ? 'Library' : 'Search'} data-shelf={shelf ? '' : undefined} inert={folded}>
        <header>
          <h2>Search</h2>
          <PanelButton panel="search" panels={panels} />
        </header>
        <Search key={searchOf(project).id} {...props} />
        <Presence when={Boolean(shelf)}>{shelf}</Presence>
        <Presence when={isAlone(panels.open, 'search') && inUse(project).length > 0}><Summary project={project} onStart={() => panels.toggle('canvas')} /></Presence>
      </section>
      <Rail search={searchOf(project)} panels={panels} inert={!folded || !panels.rail} onClear={() => change((p) => startSearch(p))} />
    </div>
  );
}

function Search(props) {
  const { palettes, kind } = searchOf(props.project);
  const kinds = <Kinds chosen={palettes?.shown ? 'palettes' : kind ?? 'image'} onChoose={(to) => props.change((p) => (to === 'palettes' ? showPalettes(p) : setKind(p, to)))} />;
  return palettes?.shown ? <PaletteSearch {...props}>{kinds}</PaletteSearch> : <MediaSearch {...props}>{kinds}</MediaSearch>;
}

const KINDS = [['image', 'Images', 'image'], ['video', 'Videos', 'video'], ['palettes', 'Color Palettes', 'color']];
const Kinds = ({ chosen, onChoose }) => (
  <div className="kinds" role="group" aria-label="What to look for">
    {KINDS.map(([kind, label, icon]) => <button key={kind} type="button" className="round" aria-label={label} title={label} aria-pressed={kind === chosen} onClick={() => kind !== chosen && onChoose(kind)}><Icon name={icon} size={17} /></button>)}
  </div>
);

function MediaSearch({ project, status, left, spare, credits, scale, box, canUndo, locked, change, update, onUndo, onRun, onConnect, onPreview, onScale, children }) {
  const search = searchOf(project);
  const { id } = search;
  const images = visible(search);
  const video = search.kind === 'video';
  const waiting = SOURCES.filter((s) => search.sources.includes(s.id) && locked.ids.includes(s.id));
  // With nothing else chosen, a source without its key was asked too.
  const edited = isEdited(search, waiting.length < search.sources.length ? (s) => !locked.ids.includes(s) : undefined);
  const done = hasRun(search);
  const renamed = search.query.trim() !== search.ran;
  const [byImage, setByImage] = useState(false);
  const feed = useRef(null);
  const columns = useColumns(feed, scale);
  const tiles = useGlide();

  // New words take the place of the last search. Its groups stay on the canvas, and Undo brings it back.
  const go = () => {
    if (!search.query.trim() && !search.like) return;
    if (done && edited) change((p) => searchAgain(p));
    else if (!done || status.error) onRun(id);
  };
  return (
    <article>
      <div className="find">
        <form className="query" onSubmit={(e) => { e.preventDefault(); go(); document.activeElement.blur(); }}>
          <ImageSearchButton onClick={() => setByImage(true)} />
          {search.like ? <Picture image={search.like} /> : <Icon name="search" size={16} />}
          <input
            ref={box} aria-label="Search" title="Type and press Enter for a new search" autoFocus={!search.query && !search.like}
            placeholder={search.like ? 'Similar images, add words' : 'What are you looking for?'} value={search.query}
            onChange={(e) => update((p) => editSearch(p, id, { query: e.target.value }))}
          />
          {(search.query || search.like) && <RemoveButton label="Clear this search" onClick={() => change((p) => startSearch(p))} />}
        </form>
        <button type="button" className="round" aria-label="Undo" title="Undo" disabled={!canUndo} onClick={onUndo}><Icon name="undo" /></button>
      </div>
      <Presence when={byImage}>
        <ImageSearch
          ready={project.boxes.flatMap((b) => b.images ?? [])} readyLabel="Or use one from your canvas"
          onSearch={(image, match) => change((p) => searchByImage(p, image, match))} onClose={() => setByImage(false)}
        />
      </Presence>
      <div className="tools">
        {children}
        <Sources kind={search.kind} like={Boolean(search.like)} spare={spare && !video} credits={credits} chosen={search.sources} onChange={(sources) => update((p) => editSearch(p, id, { sources }))} />
        {status.museums && <small role="status">Museums coming…</small>}
        {left !== null && (!spare || video) && <small className="left" title={video ? 'Google Videos, Pinterest, Instagram and TikTok each use one search. Film Archives and Pexels are free.' : 'Pinterest, Google Images, Instagram and Behance each use one search. Museums are free.'}>{left} <span>searches </span>left</small>}
        <label className="scale" title="Image size">
          <input type="range" min="0.5" max="2.4" step="0.05" aria-label="Image size" value={scale} onChange={(e) => onScale(Number(e.target.value))} />
          <svg aria-hidden="true" width="26" height="16" viewBox="0 0 26 16" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="1" y="8" width="7" height="7" rx="1.5" /><rect x="11" y="1" width="14" height="14" rx="2.5" /></svg>
        </label>
      </div>
      {!status.busy && (status.needsKey || waiting.length > 0) && (
        <p className="needs-key">
          {!status.needsKey && `${names(waiting)} ${waiting.length > 1 ? 'need' : 'needs'} a ${locked.service.label} key.`}
          <button type="button" onClick={onConnect}>Add Key</button>
        </p>
      )}
      {!status.busy && status.out && (
        <p className="needs-key" role="status">
          <span>{`You’re out of ${accounts[status.out].label} ${accounts[status.out].unit ?? 'credits'}. ${status.out === 'google' ? 'More Like This needs them.' : video ? 'Film Archives still work.' : 'Museums still work.'}`}</span>
          <Refill account={status.out} />
        </p>
      )}
      <div className="feed" ref={feed}>
        <div className="masonry" ref={tiles}>
          {columns > 0 && intoColumns(images, columns).map((column, i) => (
            <div key={i}>
              {column.map((image, row) => (
                <Tile
                  key={image.id} image={image} order={row * columns + i} searchId={id} added={isAdded(project, image.id)}
                  onAdd={(e) => {
                    if (!isAdded(project, image.id)) fly(e.currentTarget.parentElement.querySelector('img'), () => document.querySelector(`.box [data-key="${CSS.escape(image.id)}"] img`));
                    change((p) => toggleImage(p, image));
                  }}
                  onLike={() => change((p) => searchLike(p, image))}
                  onOpen={(e) => onPreview(images, images.indexOf(image), e)}
                />
              ))}
            </div>
          ))}
        </div>
        <p className="status" role="status">
          {status.busy ? (search.like ? LIKE_WAIT : 'Searching…') : status.out && status.error ? '' : status.error ?? (done && !images.length ? `No ${video ? 'videos' : 'images'} found. Try other words.` : '')}
          {!status.busy && search.missing.length > 0 && ` Not answering right now: ${search.missing.join(', ')}.`}
        </p>
        {!status.busy && !status.museums && !edited && done && search.more.length > 0 && (
          <button type="button" className="more" title={search.like && search.more.some((m) => m !== 'museums') ? LIKE_HINT : undefined} onClick={() => onRun(id, search.page + 1)}>Load More</button>
        )}
      </div>
      {done && edited && (search.query.trim() || search.like) && !status.busy && (
        <button type="button" className="rerun" onClick={go}><Icon name={renamed ? 'search' : 'rerun'} />{renamed ? 'Search' : 'Rerun'}</button>
      )}
    </article>
  );
}

function Tile({ image, order, searchId, added, onAdd, onLike, onOpen }) {
  const first = useFirst(`${searchId} ${image.id}`);
  return (
    <div
      className={`tile ${added ? 'added' : ''} ${first ? 'new' : ''}`} data-key={image.id} style={{ animationDelay: `${Math.min(order, 14) * 28}ms` }}
      draggable onDragStart={(e) => carry(e, image)}
    >
      <button type="button" className="open" aria-label={`Open ${image.title}`} onClick={onOpen}>
        <Picture image={image} loading="lazy" style={image.width && image.height ? { aspectRatio: `${image.width} / ${image.height}` } : undefined} />
      </button>
      <button type="button" className="round add" aria-label={added ? 'Take off the canvas' : 'Add to the canvas'} title={added ? 'Take off the canvas' : 'Add to the canvas, or drag it there'} aria-pressed={added} onClick={onAdd}><Icon name="plus" weight={2.4} /></button>
      <button type="button" className="like" title={isFilm(image) ? `Finds images like this frame. ${LIKE_HINT}` : LIKE_HINT} onClick={onLike}><Icon name="image" size={16} />More Like This</button>
    </div>
  );
}

function Sources({ kind, like, spare, credits, chosen, onChange }) {
  const [open, setOpen] = useState(false);
  const box = useDismiss(open, () => setOpen(false));
  const places = sourcesFor(kind);
  const names = places.filter((s) => chosen.includes(s.id)).map((s) => s.label);
  const label = names.length === places.filter((s) => !s.off).length && names.length > 1 ? 'All sources' : names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2}` : '');
  const flip = (id) => {
    const next = chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id];
    if (next.length) onChange(next);
  };
  const cost = places.filter((s) => s.web && chosen.includes(s.id)).length;
  return (
    <div className="sources" ref={box}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{label}<Icon name="down" size={14} weight={2.2} /></button>
      <Presence when={open}>
        <div className="menu" role="group" aria-label="Where to search">
          {places.map((s) => (
            <button key={s.id} type="button" disabled={s.off} title={s.off ? 'Not part of this version' : undefined} aria-pressed={chosen.includes(s.id)} onClick={() => flip(s.id)}>
              {s.label}<i><Icon name="check" size={13} weight={3} /></i>
            </button>
          ))}
          <small>
            {!cost && (places.some((s) => s.off) ? `This version searches ${kind === 'video' ? 'film archives' : 'museums'} only, and shows works that are public domain or CC0` : 'Free, no searches used')}
            {cost > 0 && (like ? `Uses ${LIKE_COST} Serper credits each time${credits === null ? '' : `, ${credits.toLocaleString('en-US')} left`}` : spare ? `Uses ${cost * SPARE_COST} Serper credits each time` : `Uses ${cost} of your searches each time`)}
          </small>
        </div>
      </Presence>
    </div>
  );
}

const names = (sources) => new Intl.ListFormat('en').format(sources.map((s) => s.label));

const capital = (s) => s && s[0].toUpperCase() + s.slice(1);

function foldedPalettes({ words, family }) {
  const [first] = findPalettes(words, family);
  return { name: capital(words.trim() || (family && `${family} palettes`) || 'palettes'), colors: first?.colors.map((c) => c.hex) ?? [] };
}

/** The search, folded beside a full width canvas. Clearing it puts the whole panel away, until Search in the Add menu brings it back. */
function Rail({ search: now, panels, inert, onClear }) {
  // What was cleared still shows while the panel moves out.
  const last = useRef(now);
  if (panels.rail) last.current = now;
  const search = last.current;
  const pictures = visible(search).slice(0, 4);
  const palettes = search.palettes?.shown && foldedPalettes(search.palettes);
  return (
    <nav className="strip-pane rail" aria-label="Search, folded" inert={inert}>
      <PanelButton panel="search" open={false} panels={panels} />
      <b>Search</b>
      {(pictures.length > 0 || nameOf(search) || palettes) && (
        <>
          <button type="button" className="folded" onClick={() => panels.toggle('search')}>
            {palettes ? <Swatches colors={palettes.colors} /> : <span>{pictures.map((i) => <Picture key={i.id} image={i} />)}</span>}
            {palettes ? palettes.name : capital(nameOf(search)) || 'Like your image'}
          </button>
          <RemoveButton label="Clear this search" size={13} onClick={onClear} />
        </>
      )}
    </nav>
  );
}

/** What is on the canvas so far, shown while the search fills the screen. */
function Summary({ project, onStart, ...rest }) {
  const boxes = inUse(project);
  return (
    <aside {...rest} className="summary" aria-label="On the canvas">
      {boxes.slice(0, 4).map((b) => (
        <div key={b.id}>
          <h3>{b.images && !isGroup(b) ? 'Image' : b.name}</h3>
          {b.images ? <span>{b.images.slice(0, 3).map((i) => <Picture key={i.id} image={i} />)}</span> : isPalette(b) ? <Swatches colors={b.colors} /> : isSketch(b) ? <p>Your drawing</p> : <p>{b.text}</p>}
        </div>
      ))}
      <button type="button" className="accent" onClick={onStart}>Go to Canvas<i>{boxes.length}</i></button>
    </aside>
  );
}

/** Each image goes to the shortest column, so the page fills evenly from the top. */
export function intoColumns(images, count) {
  const columns = Array.from({ length: count }, () => ({ height: 0, images: [] }));
  for (const image of images) {
    const shortest = columns.reduce((a, b) => (b.height < a.height - 0.01 ? b : a));
    shortest.images.push(image);
    shortest.height += image.width && image.height ? image.height / image.width : 1;
  }
  return columns.map((c) => c.images);
}

/** Wide searches start with larger images, as in the design. 0 until the width is known, so that no image is ever put in the wrong place first. */
export function useColumns(ref, scale) {
  const [count, setCount] = useState(0);
  useLayoutEffect(() => {
    const fit = () => {
      const width = ref.current.clientWidth;
      setCount(Math.max(1, Math.round(width / ((width > 500 ? 230 : 154) * scale))));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [ref, scale]);
  return count;
}
