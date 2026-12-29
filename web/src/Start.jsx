import { useContext, useEffect, useRef, useState } from 'react';
import { addFiles, copyProject, deleteProject, listProjects, restoreProject } from './api.js';
import { moveBackground } from './background.js';
import { ImageSearch, ImageSearchButton } from './ImageSearch.jsx';
import { LibraryContext, Shelves } from './Library.jsx';
import { isCalm, Presence, useGlide } from './motion.jsx';
import { isFilm } from './project.js';
import { fitting, mediaFor } from './video.js';
import { hide, Icon, RemoveButton, useDismiss, useFirst, when } from './ui.jsx';

const WAYS = [
  { id: 'prompt', label: 'Prompt', hint: 'Describe an image', icon: 'prompt', word: 'Describe' },
  { id: 'search', label: 'Search', hint: 'Find inspiration', icon: 'search', word: 'Discover' },
  { id: 'blank', label: 'Blank', hint: 'Explore on an empty canvas', icon: 'blank', word: 'Begin' },
];
const PAGE = 60; // projects shown before See More

export function Start({ look, error, onBegin: start, onOpen, onDelete }) {
  const [make, setMake] = useState('image');
  const video = make === 'video';
  const media = video ? 'images or videos' : 'images';
  const onBegin = (how) => start({ make, ...how });
  const [way, setWay] = useState('search');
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
  const saved = useContext(LibraryContext).items.length > 0;
  const [byImage, setByImage] = useState(null); // { file }, while searching by image
  const [choosing, setChoosing] = useState(false);
  const canvas = useRef(null);
  const page = useRef(null);
  const files = useRef(null);
  const list = useRef(null);
  const input = useRef(null);
  const first = useFirst('start'); // coming back is quicker
  const over = useFilesOver();

  useEffect(() => moveBackground(canvas.current, look), [look]);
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
    setBefore(way);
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

  return (
    <div className={`start ${first ? 'first' : ''}`} ref={page} onDragOver={(e) => e.preventDefault()} onDrop={take}>
      <canvas key={look} ref={canvas} aria-hidden="true" width="1440" height="900" />
      <main>
        <h1>I want to make <MakePicker make={make} onMake={setMake} open={choosing} onOpen={setChoosing} /></h1>
        <div className="rest" inert={choosing}>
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
          {/* What is in the bar is made again for every tile, so it always comes in the same way. */}
          {way === 'blank' ? (
            <form key="go" className="lets-go" onSubmit={submit}><button className="accent">Let’s Go</button></form>
          ) : (
            <div key="bar" className="bar" data-over={over ? '' : undefined}>
              <form key={way} onSubmit={submit} onPaste={take}>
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
                  onChange={(e) => setText(e.target.value)}
                />
                <button className="accent">{way === 'search' ? 'Search' : 'Start'}</button>
              </form>
            </div>
          )}
          {(problem || error) && <p className="problem" role="alert">{problem || error}</p>}
          <section ref={list} data-opened={opened ? '' : undefined} data-swapped={swapped ? '' : undefined}>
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
      <nav className="links" aria-label="Your work" inert={choosing}>
        {projects.length > 0 && <button type="button" onClick={() => show('')}>Projects</button>}
        {saved && <button type="button" onClick={() => show('all')}>Library</button>}
      </nav>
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
