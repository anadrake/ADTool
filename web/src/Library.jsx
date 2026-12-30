import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import * as api from './api.js';
import { Presence, Thumb, useGlide } from './motion.jsx';
import { Picker, Strips, Swatches } from './Palette.jsx';
import { isGroup, isSketch, keyOf, kindOf, nameOfBox } from './project.js';
import { Boards, Pinterest, usePinterest } from './Pinterest.jsx';
import { Ink, SketchPad, StepButtons, useSteps } from './Sketch.jsx';
import { MEDIA } from './video.js';
import { carry, carryBox, hide, Icon, Picture, RemoveButton, useDismiss, when } from './ui.jsx';

const KINDS = [
  { id: 'projects', label: 'Projects', first: 3, empty: 'Your projects show up here.' },
  { id: 'pinterest', label: 'Pinterest', first: 3 },
  { id: 'prompts', label: 'Prompts', first: 2, empty: 'Save a prompt with the bookmark in its corner on the canvas.' },
  { id: 'palettes', label: 'Palettes', first: 3, empty: 'Save a color palette with the bookmark in its corner on the canvas.' },
  { id: 'sketches', label: 'Sketches', first: 3, empty: 'Save a sketch with the bookmark in its corner on the canvas.' },
  { id: 'images', label: 'Images', first: 4, empty: 'Add your own images, or save an image or a group with its bookmark on the canvas.' },
];

export const LibraryContext = createContext(null);

/** What is saved for any project. It is read once, and kept up to date here. */
export function useLibrary() {
  const [items, setItems] = useState([]);
  const pinterest = usePinterest();
  const [problem, setProblem] = useState('');
  useEffect(() => {
    api.listLibrary().then(setItems, () => {});
  }, []);
  const attempt = useCallback(async (job) => {
    setProblem('');
    try {
      await job();
    } catch (err) {
      setProblem(err.message);
    }
  }, []);
  const add = useCallback(({ id: _, x, y, ...box }, old) => attempt(async () => {
    const item = await api.saveToLibrary({ ...old, box });
    setItems((all) => [item, ...all.filter((i) => i.id !== item.id)].sort((a, b) => b.savedAt - a.savedAt));
  }), [attempt]);
  const remove = useCallback((item) => attempt(async () => {
    await api.removeFromLibrary(item.id);
    setItems((all) => all.filter((i) => i.id !== item.id));
  }), [attempt]);
  const find = (box) => items.find((i) => keyOf(i.box) === keyOf(box));
  const toggle = (box) => (find(box) ? remove(find(box)) : add(box));
  return { items, pinterest, problem, add, remove, find, toggle };
}

/** Lit once something is in the Library. Another click takes it out again. */
export function SaveButton({ box, className = '', size = 16 }) {
  const library = useContext(LibraryContext);
  const saved = Boolean(library.find(box));
  const label = saved ? 'Saved in your Library' : 'Save to your Library';
  return (
    <button type="button" className={`round save nodrag ${className}`} aria-label={label} title={label} aria-pressed={saved} onClick={() => library.toggle(box)}>
      <Icon name="bookmark" size={size} weight={2} />
    </button>
  );
}

/** The Library, in place of the search. A click or a drag puts something on the canvas, and a project opens. */
export function Library({ current, pins, onPlace, onOpenProject, onHome, onClose, ...rest }) {
  const library = useContext(LibraryContext);
  const [tab, setTab] = useState('all');
  const [making, setMaking] = useState('');
  const [problem, setProblem] = useState('');
  const files = useRef(null);
  const choose = () => files.current.click();
  const start = { projects: onHome, prompts: () => setMaking('prompts'), palettes: () => setMaking('palettes'), sketches: () => setMaking('sketches'), images: choose };

  async function upload(list) {
    setProblem('');
    try {
      for (const image of await api.addFiles(list)) await library.add({ name: 'Added Image', images: [image] });
    } catch (err) {
      setProblem(err.message);
    }
  }
  const save = async (box) => {
    await library.add(box);
    setMaking('');
  };

  if (making) return <Make key={making} kind={making} onSave={save} onBack={() => setMaking('')} onClose={onClose} {...rest} />;
  return (
    <section {...rest} className="library" aria-label="Library">
      <header>
        <h2>Library</h2>
        <small>{tab === 'projects' ? 'Pick one to open it' : 'Drag onto the canvas'}</small>
        <AddButton tab={tab} start={start} />
        <button type="button" className="round shut-library" aria-label="Close the Library" title="Close" onClick={onClose}><Icon name="x" size={14} weight={2.2} /></button>
      </header>
      <input ref={files} type="file" hidden accept={MEDIA} multiple onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} />
      {(problem || library.problem) && <p className="problem" role="alert">{problem || library.problem}</p>}
      <Shelves tab={tab} onTab={setTab} pins={pins} current={current} onPick={onPlace} onOpenProject={(id) => (id === current ? onClose() : onOpenProject(id))} />
    </section>
  );
}

function AddButton({ tab, start }) {
  const [open, setOpen] = useState(false);
  const box = useDismiss(open, () => setOpen(false));
  if (tab === 'pinterest') return null;
  const names = { projects: 'New Project', prompts: 'New Prompt', palettes: 'New Palette', sketches: 'New Sketch', images: 'Add Images' };
  return (
    <div className="add-to" ref={box}>
      <button type="button" aria-expanded={tab === 'all' ? open : undefined} onClick={() => (tab === 'all' ? setOpen(!open) : start[tab]())}><Icon name="plus" size={14} weight={2.4} />{names[tab] ?? 'Add'}</button>
      <Presence when={open}>
        <div className="menu">
          {Object.entries(names).map(([id, name]) => <button key={id} type="button" onClick={() => { setOpen(false); start[id](); }}>{name}</button>)}
        </div>
      </Presence>
    </div>
  );
}

const NEW = { prompts: 'New Prompt', palettes: 'New Palette', sketches: 'New Sketch' };

function Make({ kind, onSave, onBack, onClose, ...rest }) {
  const [text, setText] = useState('');
  const [ink, setInk] = useState('');
  const [colors, setColors] = useState([]);
  const [chosen, setChosen] = useState(-1);
  const sketch = kind === 'sketches';
  const palette = kind === 'palettes';
  const steps = useSteps(palette ? { colors } : { ink }, (to) => (palette ? setColors(to.colors) : setInk(to.ink)));
  const made = sketch ? { name: 'Sketch', ink } : palette ? { name: 'Color Palette', colors } : { name: 'Prompt', text: text.trim() };
  const at = Math.min(chosen, colors.length - 1);
  return (
    <section {...rest} ref={steps.area} className="library making" aria-label="Library">
      <header>
        <button type="button" className="round" aria-label="Back to the Library" title="Back" onClick={onBack}><Icon name="left" size={16} weight={2.4} /></button>
        <h2>{NEW[kind]}</h2>
        <button type="button" className="round shut-library" aria-label="Close the Library" title="Close" onClick={onClose}><Icon name="x" size={14} weight={2.2} /></button>
      </header>
      {sketch
        ? <SketchPad ink={ink} onInk={(to) => steps.set({ ink: to })} />
        : palette ? <div className="making-palette"><Strips colors={colors} chosen={at} onChoose={setChosen} onMore={() => setChosen(-1)} /><Picker colors={colors} chosen={at} onChosen={setChosen} steps={steps} onLive={(to) => setColors(to.colors)} /></div>
        : <textarea autoFocus aria-label="Prompt" placeholder="Describe the image you want" value={text} onChange={(e) => setText(e.target.value)} />}
      <footer>
        {sketch && <StepButtons steps={steps} />}
        <button type="button" className="accent" disabled={!(sketch ? ink : palette ? colors.length : text.trim())} onClick={() => onSave(made)}>Save to Library</button>
      </footer>
    </section>
  );
}

/**
 * The tabs and what is on them. `without` leaves out a kind that is shown elsewhere on the screen.
 * `pins` tells which pins are on the canvas, and puts one there or takes it off. Without it, a pin is picked like anything else.
 */
export function Shelves({ tab, onTab, current, pins, without, onPick, onOpenProject }) {
  const library = useContext(LibraryContext);
  const [projects, setProjects] = useState(null); // null while they load
  const [gone, setGone] = useState(null);
  const [board, setBoard] = useState(null); // the Pinterest board that is open
  const { pinterest } = library;
  const kinds = KINDS.filter((k) => k.id !== without && (k.id !== 'pinterest' || pinterest.on));
  const go = (id, next = null) => {
    setBoard(next);
    onTab(id);
  };
  useEffect(() => {
    if (without !== 'projects') api.listProjects().then(setProjects, () => setProjects([]));
  }, [without]);
  const remove = (item) => {
    library.remove(item);
    setGone(item);
  };
  const inKind = (kind) => (kind === 'projects' ? projects ?? [] : kind === 'pinterest' ? pinterest.boards : library.items.filter((i) => kindOf(i.box) === kind));
  // All shows only what has something in it. What a tab is for is said on the tab itself.
  const shown = kinds.filter((k) => (tab === 'all' ? inKind(k.id).length : tab === k.id));
  const loading = without !== 'projects' && !projects;

  return (
    <>
      <div className="tabs" role="group" aria-label="Show">
        <Thumb />
        {[{ id: 'all', label: 'All' }, ...kinds].map((k) => <button key={k.id} type="button" aria-pressed={tab === k.id} onClick={() => go(k.id)}>{k.label}</button>)}
      </div>
      <div className="shelves">
        {!shown.length && !loading && <p className="nothing">Nothing saved yet. Save anything on the canvas with the bookmark in its corner.</p>}
        {tab === 'pinterest' && <Pinterest board={board} onBoard={setBoard} pins={pins} onPick={onPick} />}
        {shown.filter((k) => k.id !== 'pinterest' || tab === 'all').map((kind) => {
          const all = inKind(kind.id);
          const some = tab === 'all' ? all.slice(0, kind.first) : all;
          return (
            <section key={kind.id} aria-label={kind.label}>
              {tab === 'all' && (
                <header>
                  <h3>{kind.label}</h3>
                  {all.length > some.length && <button type="button" onClick={() => go(kind.id)}>View All</button>}
                </header>
              )}
              {!all.length && !(kind.id === 'projects' && loading) && <p className="nothing">{kind.empty}</p>}
              {kind.id === 'pinterest' ? <Boards boards={some} onOpen={(b) => go('pinterest', b)} /> : <Shelf kind={kind.id}>
                {some.map((x) => (kind.id === 'projects'
                  ? <ProjectCard key={x.id} project={x} here={x.id === current} onOpen={() => onOpenProject(x.id)} />
                  : <Item key={x.id} id={x.id} box={x.box} onPick={() => onPick(x.box)} onRemove={() => remove(x)} />))}
              </Shelf>}
            </section>
          );
        })}
      </div>
      {gone && (
        <p key={gone.id} className="toast gone" role="status" onAnimationEnd={(e) => e.animationName === 'fade-away' && setGone(null)}>
          Removed {nameOfBox(gone.box)}<button type="button" onClick={() => { library.add(gone.box, { id: gone.id, savedAt: gone.savedAt }); setGone(null); }}>Undo</button>
        </p>
      )}
    </>
  );
}

function Shelf({ kind, children }) {
  return <ul className={`shelf of-${kind}`} ref={useGlide(':scope > [data-key]')}>{children}</ul>;
}

function ProjectCard({ project, here, onOpen }) {
  return (
    <li data-key={project.id}>
      <button type="button" title={here ? `${project.name}, open now` : `Open ${project.name}`} onClick={onOpen}>
        <span className={`cover n${project.pictures.length}`}>{project.pictures.map((src) => <img key={src} src={src} alt="" draggable={false} onError={hide} />)}</span>
        <b>{project.name}</b>
        <small>{here ? 'Open now' : when(project.updatedAt)}</small>
      </button>
    </li>
  );
}

function Item({ id, box, onPick, onRemove }) {
  const kind = kindOf(box);
  const name = nameOfBox(box);
  const group = isGroup(box);
  const drag = (e) => (kind === 'images' && !group ? carry(e, box.images[0]) : carryBox(e, box));
  return (
    <li data-key={id} className={group ? 'group' : undefined} draggable onDragStart={drag}>
      <button type="button" title={name} aria-label={`Use ${name}`} onClick={onPick}>
        {group && <><span className="row">{box.images.slice(0, 3).map((i) => <Picture key={i.id} image={i} />)}</span><b>{name}</b></>}
        {kind === 'palettes' && <><Swatches colors={box.colors} /><b>{name}</b></>}
        {kind === 'prompts' && <p>{box.text}</p>}
        {isSketch(box) && <span className="paper">{box.picture && <img src={box.picture.thumbUrl} alt="" draggable={false} />}<Ink ink={box.ink} /></span>}
        {kind === 'images' && !group && <Picture image={box.images[0]} />}
      </button>
      <RemoveButton label={`Remove ${name} from the Library`} size={11} onClick={onRemove} />
    </li>
  );
}
