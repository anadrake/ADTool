import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { addFiles, copyProject, deleteProject, listProjects, restoreProject } from './api.js';
import { moveBackground } from './background.js';
import { ImageSearch, ImageSearchButton } from './ImageSearch.jsx';
import { Letters } from './Letters.jsx';
import { LibraryContext, Shelves } from './Library.jsx';
import { isCalm, Presence, Thumb, useGlide } from './motion.jsx';
import { isFilm } from './project.js';
import { fitting, mediaFor } from './video.js';
import { hide, Icon, RemoveButton, useDismiss, useFirst, when } from './ui.jsx';

const WAYS = [
  { id: 'prompt', label: 'Prompt', hint: 'Describe an image', icon: 'prompt', word: 'Describe' },
  { id: 'search', label: 'Search', hint: 'Find inspiration', icon: 'search', word: 'Discover' },
  { id: 'blank', label: 'Blank', hint: 'Explore on an empty canvas', icon: 'blank', word: 'Begin' },
];
const PAGE = 60; // projects shown before See More

/** intro: 'default', or 'letters' for the page with the huge letters. That one has no Blank, and its tabs are in the text box. */
export function Start({ look, intro, error, onBegin: start, onOpen, onDelete }) {
  const [make, setMake] = useState('image');
  const video = make === 'video';
  const media = video ? 'images or videos' : 'images';
  const onBegin = (how) => start({ make, ...how });
  const big = intro === 'letters';
  const [way, setWay] = useState(big ? 'prompt' : 'search');
  const [before, setBefore] = useState(''); // the way that was open until now, so its word can leave
  const [text, setText] = useState('');
  const [taken, setImages] = useState([]); // added to the prompt
  const images = video ? taken : taken.filter((i) => !isFilm(i)); // videos wait for a video prompt
  const [adding, setAdding] = useState(0); // images on their way
  const [problem, setProblem] = useState('');
  const [projects, setProjects] = useState([]);
  const [many, setMany] = useState(PAGE);
  const [deleted, setDeleted] = useState(null);
  const [shelf, setShelf] = useState(''); // the Library's open tab, or '' for the projects
  const [opened, setOpened] = useState(false); // from here on there is room to scroll all the way
  const [swapped, setSwapped] = useState(false); // one took the other's place, so it comes in with a move
  const { items, pinterest } = useContext(LibraryContext);
  const saved = items.length > 0 || pinterest.on;
  const [byImage, setByImage] = useState(null); // { file }, while searching by image
  const [choosing, setChoosing] = useState(false);
  const canvas = useRef(null);
  const page = useRef(null);
  const files = useRef(null);
  const list = useRef(null);
  const input = useRef(null);
  const [roomy, setRoomy] = useState(false); // the text box is a bit taller once you click into it or type
  const first = useFirst('start'); // coming back is quicker
  const over = useFilesOver();
  const [bar, leaving] = useSlide(WAYS.findIndex((w) => w.id === way));

  const [fresh, setFresh] = useState(0); // counts up for a new canvas, after the computer took the graphics away
  const tries = useRef(0);
  useEffect(() => {
    if (big) return undefined;
    let again;
    const retry = () => { again = setTimeout(() => setFresh((n) => n + 1), Math.min(30_000, 400 * 2 ** tries.current++)); };
    const stop = moveBackground(canvas.current, look, retry);
    if (!stop && tries.current && tries.current < 12) retry();
    const calm = stop && setTimeout(() => { tries.current = 0; }, 60_000);
    return () => {
      clearTimeout(again);
      clearTimeout(calm);
      stop?.();
    };
  }, [look, fresh, big]);
  useEffect(() => {
    listProjects().then(setProjects, (err) => setProblem(err.message));
  }, []);

  /** Changes the saved projects, then reads the list again. */
  async function tidy(job) {
    setProblem('');
    try {
      await job();
      setProjects(await listProjects());
    } catch (err) {
      setProblem(err.message);
    }
  }
  const remove = (p) => tidy(async () => {
    await deleteProject(p.id);
    onDelete(p.id);
    setDeleted(p);
  });
  const bringBack = () => tidy(async () => {
    await restoreProject(deleted.id);
    setDeleted(null);
  });

  function choose(id) {
    if (id === way) return;
    setProblem('');
    leaving();
    setBefore(way);
    setRoomy(false);
    setWay(id);
  }

  const ready = way === 'blank' || Boolean(text.trim()) || (way === 'prompt' && images.length > 0);
  function submit(e) {
    e.preventDefault();
    const words = text.trim();
    if (way === 'blank') onBegin({});
    else if (!ready || adding) input.current.focus();
    else onBegin(way === 'search' ? { query: words } : { text: words, images });
  }

  async function add(chosen) {
    if (!chosen.length) return;
    setProblem('');
    let fit;
    try {
      fit = fitting(chosen, make);
    } catch (err) {
      return setProblem(err.message);
    }
    const count = fit.length;
    setAdding((n) => n + count);
    try {
      const added = await addFiles(fit);
      setImages((now) => [...new Map([...now, ...added].map((i) => [i.id, i])).values()]);
    } catch (err) {
      setProblem(err.message);
    }
    setAdding((n) => n - count);
    input.current?.focus();
  }
  /** Files dropped anywhere go to the box that is open: a search looks for images like it, a prompt takes them along. */
  function take(e) {
    const dropped = [...(e.dataTransfer ?? e.clipboardData).files];
    if (!dropped.length) return;
    e.preventDefault();
    if (way === 'search') return setByImage({ file: dropped.find((f) => f.type.startsWith('image/')) ?? dropped[0] });
    if (way === 'blank') choose('prompt');
    add(dropped);
  }

  /** The projects and the Library both glide up to the same place, however much is in them. */
  function show(tab) {
    if (Boolean(tab) !== Boolean(shelf)) setSwapped(true);
    setOpened(true);
    setShelf(tab);
    requestAnimationFrame(() => page.current.scrollTo({ top: page.current.scrollTop + list.current.getBoundingClientRect().top - 74, behavior: isCalm() ? 'auto' : 'smooth' }));
  }

  const words = way !== 'blank' && (
    <div key={way} className="words">
      {way === 'search' ? <ImageSearchButton onClick={() => setByImage({})} /> : (
        <>
          <button type="button" className="round by-image" aria-label={`Add ${media}`} title={`Add ${media} to your prompt, or drop them here`} onClick={() => files.current.click()}><Icon name="plus" size={20} weight={2} /></button>
          <input ref={files} type="file" hidden accept={mediaFor(make)} multiple onChange={(e) => { add([...e.target.files]); e.target.value = ''; }} />
          {(images.length > 0 || adding > 0) && (
            <ul className="taken" aria-label="Added to your prompt">
              {images.map((image) => (
                <li key={image.id}>
                  <img src={image.thumbUrl} alt={image.title} title={image.title} />
                  <RemoveButton label={`Remove ${image.title}`} size={9} onClick={() => setImages((now) => now.filter((i) => i.id !== image.id))} />
                </li>
              ))}
              {Array.from({ length: adding }, (_, i) => <li key={i} className="coming" />)}
            </ul>
          )}
        </>
      )}
      <input
        ref={input} autoFocus value={text}
        aria-label={way === 'search' ? 'Search for references' : 'Prompt'}
        placeholder={over ? (way === 'search' ? 'Drop an image to search with it' : `Drop ${media} to add them`) : way === 'search' ? `Find reference ${video ? 'videos' : 'images'} to describe your idea` : images.length ? 'Describe what to make with them' : `Describe the ${make} you see in your head`}
        onChange={(e) => { setText(e.target.value); setRoomy(true); }}
      />
    </div>
  );
  const links = (
    <nav className="links" aria-label="Your work" inert={choosing}>
      {projects.length > 0 && <button type="button" onClick={() => show('')}>Projects</button>}
      {saved && <button type="button" onClick={() => show('all')}>Library</button>}
    </nav>
  );

  return (
    <div className={`start ${first ? 'first' : ''} ${big ? 'letters' : ''}`} ref={page} onDragOver={(e) => e.preventDefault()} onDrop={take}>
      {big ? <Letters way={way} text={text} /> : <canvas key={`${look} ${fresh}`} ref={canvas} aria-hidden="true" width="1440" height="900" />}
      <main>
        <h1>I want to make <MakePicker make={make} onMake={setMake} open={choosing} onOpen={setChoosing} /></h1>
        <div className="rest" inert={choosing}>
          {!big && (
            <>
              <div className="behind" aria-hidden="true">
                {WAYS.map((w) => <b key={w.id} className={w.id === way ? 'on' : w.id === before ? 'out' : ''}>{w.word}</b>)}
              </div>
              <div className="ways" role="group" aria-label="Start with">
                {WAYS.map((w) => (
                  <button key={w.id} type="button" aria-pressed={way === w.id} onClick={() => choose(w.id)}>
                    <Icon name={w.icon} size={22} weight={2} />
                    <b>{w.label}</b>
                    <span>{video && w.id === 'prompt' ? 'Describe a video' : w.hint}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {/* The bar stays while its words slide the way you moved. For Blank it closes around its button. */}
          <div
            className="bar" ref={bar} data-blank={way === 'blank' ? '' : undefined} data-over={over && way !== 'blank' ? '' : undefined} data-roomy={roomy ? '' : undefined}
            onClick={(e) => { if (way !== 'blank' && !e.target.closest('button')) { setRoomy(true); input.current.focus(); } }}
            onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setRoomy(false)}
          >
            <i className="bar-glass" />
            <form onSubmit={submit} onPaste={take}>
              {big && (
                <>
                  <div className="modes" role="group" aria-label="Start with">
                    <Thumb />
                    {WAYS.slice(0, 2).map((w) => <button key={w.id} type="button" aria-pressed={way === w.id} onClick={() => choose(w.id)}><Icon name={w.icon} size={18} weight={2} /><b>{w.label}</b></button>)}
                  </div>
                  <i className="line" />
                </>
              )}
              {big ? <div className="field">{words}</div> : words}
              <button className="accent"><span key={way}>{way === 'blank' ? 'Let’s Go' : way === 'search' ? 'Search' : 'Start'}</span></button>
            </form>
          </div>
          {(problem || error) && <p className="problem" role="alert">{problem || error}</p>}
          <section ref={list} data-opened={opened ? '' : undefined} data-swapped={swapped ? '' : undefined}>
            {big && links}
            {shelf ? (
              <>
                <h2>Library</h2>
                <div className="library"><Shelves tab={shelf} onTab={setShelf} without="projects" onPick={(box) => onBegin({ box })} /></div>
              </>
            ) : projects.length > 0 && (
              <>
                <h2>Pick up where you left off</h2>
                <Cards>
                  {projects.slice(0, many).map((p) => <Card key={p.id} project={p} onOpen={() => onOpen(p.id)} onCopy={() => tidy(() => copyProject(p.id))} onDelete={() => remove(p)} />)}
                </Cards>
                {projects.length > many && <button type="button" className="see-more" onClick={() => setMany(many + PAGE)}>See More</button>}
              </>
            )}
          </section>
        </div>
      </main>
      {!big && links}
      {deleted && <p key={deleted.id} className="toast gone" role="status" onAnimationEnd={(e) => e.animationName === 'fade-away' && setDeleted(null)}>Deleted {deleted.name}<button type="button" onClick={bringBack}>Undo</button></p>}
      <Presence when={Boolean(byImage)}>
        <ImageSearch
          file={byImage?.file}
          ready={projects.flatMap((p) => [...p.results, ...p.pictures].map((url) => ({ id: url, title: `an image from ${p.name}`, thumbUrl: url, imageUrl: url })))} readyLabel="Or use one from your projects"
          onSearch={(like, match) => onBegin({ like, match })} onClose={() => setByImage(null)}
        />
      </Presence>
    </div>
  );
}

/**
 * Slides the words in the text box left or right, the way you moved between the tiles.
 * Returns the box's ref, and what to call right before another tile is picked.
 */
function useSlide(picked) {
  const box = useRef(null);
  const last = useRef({ picked });
  const leaving = () => {
    last.current.old = box.current.querySelector('.words:not(.old)')?.cloneNode(true);
    last.current.button = box.current.querySelector('.accent').offsetWidth;
  };
  useLayoutEffect(() => {
    const { picked: before, old, button } = last.current;
    last.current = { picked };
    if (before === picked) return;
    box.current.querySelectorAll('.old').forEach((el) => el.remove());
    if (isCalm()) return;
    const way = picked > before ? 1 : -1;
    const slide = (el, frames, duration, delay = 0, more) => el.animate(frames, { duration, delay, easing: getComputedStyle(box.current).getPropertyValue('--smooth'), fill: 'backwards', ...more });
    const accent = box.current.querySelector('.accent');
    slide(accent, [{ width: `${button}px` }, { width: `${accent.offsetWidth}px` }], 500);
    slide(accent.firstChild, [{ opacity: 0 }, { opacity: 1 }], 400, 80);
    [...(box.current.querySelector('.words')?.children ?? [])].forEach((el, i) => {
      slide(el, [{ translate: `${way * (i ? 240 : 190)}px 0`, opacity: 0 }, { translate: '0 0', opacity: 1 }], 760, old ? 40 : 220); // coming from Blank, the box opens first
    });
    if (!old) return;
    old.classList.add('old');
    old.inert = true;
    old.ariaHidden = 'true';
    const field = box.current.querySelector('.field');
    if (field) field.append(old);
    else accent.before(old);
    slide(old, [{ translate: '0 0', opacity: 1 }, { translate: `${way * -150}px 0`, opacity: 0 }], 380, 0, { fill: 'both' }).finished.then(() => old.remove(), () => {});
  }, [picked]);
  return [box, leaving];
}

/** True while files from the computer are dragged over the window. */
function useFilesOver() {
  const [over, setOver] = useState(false);
  useEffect(() => {
    let timer;
    // Dragging tells this over and over, so when it goes quiet the files have left or were dropped.
    const move = (e) => {
      if (!e.dataTransfer.types.includes('Files')) return;
      setOver(true);
      clearTimeout(timer);
      timer = setTimeout(() => setOver(false), 200);
    };
    document.addEventListener('dragover', move);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('dragover', move);
    };
  }, []);
  return over;
}

const Cards = ({ children }) => <ul className="projects" ref={useGlide(':scope > [data-key]')}>{children}</ul>;

/** 4 outputs, today */
const about = ({ made, updatedAt }) => (made ? `${made} ${made === 1 ? 'output' : 'outputs'}, ${when(updatedAt).replace(/^(Today|Yesterday)$/, (day) => day.toLowerCase())}` : when(updatedAt));

/** The whole card opens the project. The rest is in its menu. */
function Card({ project, onOpen, onCopy, onDelete }) {
  const [menu, setMenu] = useState(false);
  const pictures = project.made ? project.results : project.pictures;
  const box = useDismiss(menu, () => setMenu(false));
  const pick = (job) => () => {
    setMenu(false);
    job();
  };
  return (
    <li data-key={project.id}>
      <button type="button" className="card" aria-label={`Open ${project.name}`} onClick={onOpen}>
        <span className={`cover n${pictures.length}`}>{pictures.map((src) => <img key={src} src={src} alt="" loading="lazy" onError={hide} />)}</span>
        <span className="title"><b>{project.name}</b> <span>{about(project)}</span></span>
      </button>
      <div className="more-menu" ref={box}>
        <button type="button" className="round" aria-label={`More for ${project.name}`} title="More" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="more" weight={3.6} /></button>
        <Presence when={menu}>
          <div className="menu">
            <button type="button" onClick={pick(onCopy)}><Icon name="copy" size={16} />Duplicate</button>
            <button type="button" onClick={pick(onDelete)}><Icon name="trash" size={16} />Delete</button>
          </div>
        </Presence>
      </div>
    </li>
  );
}

/** The word in the title that opens into a list. The rest of the screen steps aside while it is open. */
function MakePicker({ make, onMake, open, onOpen }) {
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    // Waits for the whole click, so it can't also land on something that is coming back.
    const click = (e) => !box.current.contains(e.target) && onOpen(false);
    const key = (e) => e.key === 'Escape' && onOpen(false);
    document.addEventListener('click', click);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('click', click);
      document.removeEventListener('keydown', key);
    };
  }, [open, onOpen]);
  return (
    <span className={`make ${open ? 'choosing' : ''}`} ref={box}>
      <button type="button" aria-expanded={open} onClick={() => onOpen(!open)}>
        <span>{make === 'video' ? 'video' : 'images'}</span>
        <Icon name="down" size={30} weight={2.4} />
      </button>
      <span className="others" role="list" aria-hidden={!open}>
        <span role="listitem"><button type="button" tabIndex={open ? 0 : -1} onClick={() => { onMake(make === 'video' ? 'image' : 'video'); onOpen(false); }}>{make === 'video' ? 'images' : 'video'}</button></span>
        <span role="listitem">3D <small>Coming soon</small></span>
      </span>
    </span>
  );
}
