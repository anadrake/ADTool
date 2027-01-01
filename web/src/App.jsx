import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from './api.js';
import { LibraryContext, useLibrary } from './Library.jsx';
import { Nav } from './Nav.jsx';
import { changeScreen } from './motion.jsx';
import { addOwnImages, addPrompt, newProject, placeBox, searchByImage, setMake, startSearch, upgrade } from './project.js';
import { Settings } from './Settings.jsx';
import { Start } from './Start.jsx';
import { Workspace } from './Workspace.jsx';

const TABS = 'adtool-tabs';
const LOOK = 'adtool-look';
const INTRO = 'adtool-intro';
const DARK = matchMedia('(prefers-color-scheme: dark)');
const BASE = import.meta.env.BASE_URL; // '/', except in the online version
const idFromAddress = () => location.pathname.slice(BASE.length - 1).match(/^\/p\/([\w-]+)$/)?.[1];

export function App() {
  const [project, setProject] = useState(null);
  const [error, setError] = useState('');
  const [arriving, setArriving] = useState(() => Boolean(idFromAddress())); // a project from the address is on its way
  const [settings, setSettings] = useState(false);
  const [models, setModels] = useState([]);
  const [usage, setUsage] = useState(null);
  const [tabs, setTabs] = useState(() => JSON.parse(localStorage.getItem(TABS)) ?? []); // { id, name, picture }

  const [look, setLook] = useLook();
  const [intro, setIntro] = useState(() => (localStorage.getItem(INTRO) === 'letters' ? 'letters' : 'default'));
  const pickIntro = (id) => {
    localStorage.setItem(INTRO, id);
    changeScreen(() => setIntro(id));
  };
  const library = useLibrary();

  useEffect(() => localStorage.setItem(TABS, JSON.stringify(tabs)), [tabs]);
  const dropTab = useCallback((id) => setTabs((all) => all.filter((t) => t.id !== id)), []);
  // An open project adds itself, and keeps its name and picture up to date.
  const keepTab = useCallback((tab) => setTabs((all) => (all.some((t) => t.id === tab.id) ? all.map((t) => (t.id === tab.id ? tab : t)) : [...all, tab])), []);

  const here = useRef(null);
  here.current = project;
  const open = useCallback(async (id) => {
    // Loading and changing the screen take a moment. Whoever has gone somewhere else by then stays there.
    const current = () => idFromAddress() === id;
    try {
      const next = id ? upgrade(await api.loadProject(id)) : null;
      if (!current()) return;
      if (next || here.current) changeScreen(() => current() && setProject(next), !next ? 'home' : here.current ? 'fade' : 'open');
      setError('');
    } catch (err) {
      if (!current()) return;
      setProject(null);
      setError(err.message);
      if (err.status === 404) dropTab(id);
    }
    setArriving(false);
  }, [dropTab]);

  useEffect(() => {
    api.listModels().then(setModels, () => {});
    api.getUsage().then(setUsage, () => {});
  }, []);
  useEffect(() => {
    const go = () => open(idFromAddress());
    go();
    addEventListener('popstate', go);
    return () => removeEventListener('popstate', go);
  }, [open]);

  /** Starts a project. It is named later, on the canvas. */
  const beginning = useRef(false); // a double click starts one project, not two
  async function begin({ make, query, text, images, like, match, box }, name) {
    let p = newProject(name);
    if (make) p = setMake(p, make);
    if (query) p = startSearch(p, { query });
    if (like) p = searchByImage(p, like, match);
    if (text) p = addPrompt(p, text);
    if (images) p = addOwnImages(p, images);
    if (box) p = placeBox(p, box);
    if (beginning.current) return undefined;
    beginning.current = true;
    try {
      await api.saveProject(p);
    } catch (err) {
      return setError(err.message);
    } finally {
      beginning.current = false;
    }
    history.pushState(null, '', `${BASE}p/${p.id}`);
    setError('');
    return changeScreen(() => setProject(p), here.current ? 'fade' : 'open');
  }

  const visit = (path) => {
    history.pushState(null, '', BASE + path);
    open(idFromAddress());
  };

  function closeTab(id) {
    const at = tabs.findIndex((t) => t.id === id);
    const next = tabs[at + 1] ?? tabs[at - 1];
    dropTab(id);
    if (id === project.id) visit(next ? `p/${next.id}` : '');
  }

  return (
    <LibraryContext value={library}>
      <div className="app" data-look={look}>
        {project && <Nav tabs={tabs} current={project.id} onOpen={(id) => visit(`p/${id}`)} onNew={() => begin({})} onClose={closeTab} onHome={() => visit('')} />}
        {project && error && <p className="toast gone" role="alert" onAnimationEnd={(e) => e.animationName === 'fade-away' && setError('')}>{error}</p>}
        {project ? (
          <Workspace key={project.id} initial={project} models={models} usage={usage} onUsage={setUsage} onConnect={() => setSettings(true)} onTab={keepTab} onOpenProject={(id) => visit(`p/${id}`)} onHome={() => visit('')} />
        ) : !arriving && (
          <Start key={intro} intro={intro} look={look} error={error} onBegin={begin} onOpen={(id) => visit(`p/${id}`)} onDelete={dropTab} />
        )}
        <Settings look={look} onLook={setLook} intro={intro} onIntro={pickIntro} open={settings} onOpen={setSettings} models={models} onModels={setModels} usage={usage} onUsage={setUsage} />
      </div>
    </LibraryContext>
  );
}

/** Light or dark. Follows the computer until one is picked here. */
function useLook() {
  const [picked, setPicked] = useState(() => localStorage.getItem(LOOK));
  const [dark, setDark] = useState(DARK.matches);
  useEffect(() => {
    const follow = () => setDark(DARK.matches);
    DARK.addEventListener('change', follow);
    return () => DARK.removeEventListener('change', follow);
  }, []);
  const pick = (look) => {
    localStorage.setItem(LOOK, look);
    changeScreen(() => setPicked(look));
  };
  return [picked ?? (dark ? 'dark' : 'light'), pick];
}

/** Saves a project a moment after each change, one save at a time, and reports trouble. */
export function useAutosave(project) {
  const [failed, setFailed] = useState(false);
  const state = useRef({ saved: project, latest: project, busy: false });
  state.current.latest = project;

  const flush = useCallback(async () => {
    const s = state.current;
    if (s.busy || s.saved === s.latest) return;
    s.busy = true;
    const sending = s.latest;
    try {
      await api.saveProject({ ...sending, updatedAt: Date.now() });
      s.saved = sending;
      setFailed(false);
    } catch {
      setFailed(true);
    }
    s.busy = false;
    if (s.saved !== s.latest) setTimeout(flush, s.saved === sending ? 0 : 3000);
  }, []);

  useEffect(() => {
    const timer = setTimeout(flush, 400);
    return () => clearTimeout(timer);
  }, [project, flush]);
  useEffect(() => {
    document.addEventListener('visibilitychange', flush);
    return () => {
      document.removeEventListener('visibilitychange', flush);
      flush();
    };
  }, [flush]);
  return failed;
}
