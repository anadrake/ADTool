import { useContext, useEffect, useRef, useState } from 'react';
import { addFiles, copyProject, deleteProject, listProjects, restoreProject } from './api.js';
import { moveBackground } from './background.js';
import { DemoNote } from './demo.jsx';
import { ImageSearch, ImageSearchButton } from './ImageSearch.jsx';
import { LibraryContext, Shelves } from './Library.jsx';
import { Presence, Thumb, useGlide } from './motion.jsx';
import { hide, Icon, useDismiss, useFirst, when } from './ui.jsx';

const WAYS = [
  { id: 'prompt', label: 'Prompt', hint: 'Describe an image', icon: 'prompt' },
  { id: 'search', label: 'Search', hint: 'Find references', icon: 'search' },
  { id: 'images', label: 'Images', hint: 'Upload your own', icon: 'image' },
  { id: 'blank', label: 'Blank', hint: 'Explore on an empty canvas', icon: 'blank' },
];

export function Start({ look, error, onBegin, onOpen, onDelete }) {
  const [name, setName] = useState('');
  const [way, setWay] = useState('search');
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [projects, setProjects] = useState([]);
  const [deleted, setDeleted] = useState(null);
  const [shelf, setShelf] = useState(''); // the Library's open tab, or '' for the projects
  const saved = useContext(LibraryContext).items.length > 0;
  const [byImage, setByImage] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const canvas = useRef(null);
  const first = useFirst('start'); // coming back is quicker

  useEffect(() => moveBackground(canvas.current, look), [look]);
  useEffect(() => {
    listProjects().then(setProjects, () => {});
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

  // Blank needs nothing more, so it opens at once.
  function choose(id) {
    setProblem('');
    if (id === 'blank') onBegin(name, {});
    else setWay(id);
  }

  function submit(e) {
    e.preventDefault();
    const words = text.trim();
    if (words) onBegin(name, way === 'search' ? { query: words } : { text: words });
  }

  async function upload(files) {
    if (!files.length) return;
    try {
      onBegin(name, { images: await addFiles(files) });
    } catch (err) {
      setProblem(err.message);
    }
  }

  return (
    <div className={`start ${first ? 'first' : ''}`}>
      <canvas key={look} ref={canvas} aria-hidden="true" width="1440" height="900" />
      <main>
        <h1>I want to make <MakePicker open={choosing} onOpen={setChoosing} /></h1>
        <div className="rest" inert={choosing}>
          <label className="name">
            <span>Project name</span>
            <input value={name} placeholder="Untitled project" onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="ways" role="group" aria-label="Start with">
            {WAYS.map((w) => (
              <button key={w.id} type="button" aria-pressed={w.id === 'blank' ? undefined : way === w.id} onClick={() => choose(w.id)}>
                <Icon name={w.icon} size={24} />
                <b>{w.label}</b>
                <span>{w.hint}</span>
              </button>
            ))}
          </div>
          {/* The bar stays, and what is in it is made again for every tile, so it always comes in the same way. */}
          <div className="bar">
            {way === 'images' ? (
              <label key={way} className="drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }}>
                <span>Drop images here to use as references</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => upload(e.target.files)} />
                <span className="accent">Choose Images</span>
              </label>
            ) : (
              <form key={way} onSubmit={submit}>
                {way === 'search' && <ImageSearchButton onClick={() => setByImage(true)} />}
                <input
                  autoFocus
                  value={text}
                  aria-label={way === 'search' ? 'Search for references' : 'Prompt'}
                  placeholder={way === 'search' ? "Or describe what you're looking for" : 'Describe the image you want'}
                  onChange={(e) => setText(e.target.value)}
                />
                <button className="accent">{way === 'search' ? 'Search' : 'Start'}</button>
              </form>
            )}
          </div>
          <DemoNote onTry={(query) => onBegin(name || query, { query })} />
          {(problem || error) && <p className="problem" role="alert">{problem || error}</p>}
          {(projects.length > 0 || saved) && (
            <section>
              <header>
                <h2>Pick up where you left off</h2>
                {saved && (
                  <div className="tabs" role="group" aria-label="Show">
                    <Thumb />
                    <button type="button" aria-pressed={!shelf} onClick={() => setShelf('')}>Projects</button>
                    <button type="button" aria-pressed={Boolean(shelf)} onClick={() => setShelf('all')}>Library</button>
                  </div>
                )}
              </header>
              {shelf && saved ? (
                <div className="library"><Shelves tab={shelf} onTab={setShelf} without="projects" onPick={(box) => onBegin(name, { box })} /></div>
              ) : (
                <Cards>
                  {projects.map((p) => <Card key={p.id} project={p} onOpen={() => onOpen(p.id)} onCopy={() => tidy(() => copyProject(p.id))} onDelete={() => remove(p)} />)}
                </Cards>
              )}
            </section>
          )}
        </div>
      </main>
      {deleted && <p key={deleted.id} className="toast gone" role="status" onAnimationEnd={(e) => e.animationName === 'fade-away' && setDeleted(null)}>Deleted {deleted.name}<button type="button" onClick={bringBack}>Undo</button></p>}
      <Presence when={byImage}>
        <ImageSearch
          ready={projects.flatMap((p) => p.pictures.map((url) => ({ id: url, title: `an image from ${p.name}`, thumbUrl: url, imageUrl: url })))} readyLabel="Or use one from your projects"
          onSearch={(like, match) => onBegin(name, { like, match })} onClose={() => setByImage(false)}
        />
      </Presence>
    </div>
  );
}

const Cards = ({ children }) => <ul className="projects" ref={useGlide(':scope > [data-key]')}>{children}</ul>;

/** The whole card opens the project. The rest is in its menu. */
function Card({ project, onOpen, onCopy, onDelete }) {
  const [menu, setMenu] = useState(false);
  const box = useDismiss(menu, () => setMenu(false));
  const pick = (job) => () => {
    setMenu(false);
    job();
  };
  return (
    <li data-key={project.id}>
      <button type="button" className="card" aria-label={`Open ${project.name}`} onClick={onOpen}>
        <span className={`cover n${project.pictures.length}`}>{project.pictures.map((src) => <img key={src} src={src} alt="" onError={hide} />)}</span>
        <span className="title"><b>{project.name}</b> {when(project.updatedAt)}</span>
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
function MakePicker({ open, onOpen }) {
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
        <span>images</span>
        <Icon name="down" size={30} weight={2.4} />
      </button>
      <span className="others" role="list" aria-hidden={!open}>
        {['video', '3D'].map((word) => <span key={word} role="listitem">{word} <small>Coming soon</small></span>)}
      </span>
    </span>
  );
}
