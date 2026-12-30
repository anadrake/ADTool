import { useCallback, useEffect, useRef, useState } from 'react';
import { useAutosave } from './App.jsx';
import { describeStyle, findLike, listRuns, lockedSources, savePoster, searchesLeft, searchSources, SOURCES, startRun, startUpscale } from './api.js';
import { Canvas } from './Canvas.jsx';
import { DEFAULT_SETTINGS, DEFAULT_VIDEO, GenerateBar } from './Generate.jsx';
import { Library } from './Library.jsx';
import { asInput, Output } from './Output.jsx';
import { Presence, useMoving } from './motion.jsx';
import { BLANK, fillPanel, isAlone, MAKING, START, togglePanel } from './panels.js';
import { Border, PanelButton } from './Panels.jsx';
import { Preview } from './Preview.jsx';
import { bringBack, editImage, fillSearch, givesStyle, hasRun, inUse, isEmptySearch, isFilm, isGroup, isOnCanvas, makeOf, mixIn, placeBox, recipeOf, restore, searchLikeGroup, searchOf, setMake, setNote, styleKey, takeOff, toggleImage, UNNAMED } from './project.js';
import { SearchPanel } from './SearchPanel.jsx';
import { markImage, sketchToImage } from './Sketch.jsx';
import { alreadyShown } from './ui.jsx';
import { cutClip, makeStill } from './video.js';
import { VideoPreview } from './Video.jsx';

const SCALE = 'adtool-image-size';
const WIDTHS = 'adtool-panel-widths';
const isBusy = (runs) => runs.some((r) => r.images.some((i) => i.status === 'working'));

export function Workspace({ initial, models, usage, onUsage, onConnect, onTab, onOpenProject, onHome }) {
  const [project, setProject] = useState(() => {
    alreadyShown([
      ...initial.searches.flatMap((s) => s.results.map((i) => `${s.id} ${i.id}`)),
      ...initial.boxes.flatMap((b) => [b.id, ...(b.images ?? []).map((i) => `${b.id} ${i.id}`)]),
    ]);
    return initial;
  });
  const [open, setOpen] = useState(() => (isEmptySearch(searchOf(initial)) ? BLANK : START));
  const [left, setLeft] = useState(null);
  const [credits, setCredits] = useState(null);
  const [status, setStatus] = useState({}); // search id: { busy }, { museums } while only those are awaited, or { error }
  const [preview, setPreview] = useState(null); // { found: from a search, images, index }
  const [shelf, setShelf] = useState(false); // the Library, in place of the search
  const [past, setPast] = useState([]);
  const [scale, setScale] = useState(() => Number(localStorage.getItem(SCALE)) || 1);
  const [widths, setWidths] = useState(() => JSON.parse(localStorage.getItem(WIDTHS)) ?? {}); // percent of the window
  const [runs, setRuns] = useState([]);
  const [chosen, setChosen] = useState(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState('');
  const viewport = useRef(null);
  const latest = useRef(project);
  latest.current = project;
  const unsaved = useAutosave(project);

  const name = project.name.trim() || UNNAMED;
  const picture = project.boxes.find((b) => b.images?.length)?.images[0].thumbUrl ?? null;
  useEffect(() => onTab({ id: initial.id, name, picture }), [onTab, initial.id, name, picture]);

  // `update` changes the project. `change` does too, and Undo can take it back.
  const update = useCallback((fn) => setProject((p) => fn(p)), []);
  const change = useCallback((fn) => {
    const before = latest.current;
    setPast((all) => [...all.slice(-49), before]);
    setProject((p) => fn(p));
  }, []);
  const undo = () => {
    const before = past.at(-1);
    setPast(past.slice(0, -1));
    // A search that was replaced before its answer came has to run again.
    const { id, ...search } = searchOf(before);
    if (!hasRun(search)) begun.current.delete(id);
    update((p) => restore(p, before));
  };

  const countSearches = useCallback(() => searchesLeft().then((s) => { setLeft(s.left); if (s.serper != null) setCredits(s.serper); }, () => setLeft(null)), []);

  // Sources that wait for a key are left out, as long as another one can be asked.
  const locked = useRef();
  locked.current = (search) => lockedSources(models, search).ids;

  const begun = useRef(new Set());
  const tries = useRef({});
  const run = useCallback(async (id, page = 0) => {
    const search = searchOf(latest.current);
    if (search.id !== id) return;
    const query = page ? search.ran : search.query.trim();
    const open = search.sources.filter((s) => !locked.current(search).includes(s));
    const sources = page ? search.ranSources : open.length ? open : search.sources;
    if (!query && !search.like) return;
    const turn = (tries.current[id] = (tries.current[id] ?? 0) + 1);
    const report = (value) => tries.current[id] === turn && setStatus((all) => ({ ...all, [id]: value }));
    report({ busy: true });
    try {
      // Later pages only go to sources that said they have more.
      const asked = page ? search.more : sources;
      const { web, museums } = search.like ? findLike(search.like, search.match, query, asked, page) : { web: searchSources(query, asked, page) };
      const late = web && museums?.then((answer) => ({ answer }), (err) => ({ err }));
      const answer = await (web ?? museums);
      if (answer.credits != null) setCredits(answer.credits);
      if (tries.current[id] !== turn) return;
      update((p) => fillSearch(p, id, { query, sources, page, ...answer }));
      if (late) {
        report({ museums: true });
        const { answer: art = { images: [], more: [], missing: ['Museums'] } } = await late;
        if (tries.current[id] !== turn) return;
        update((p) => mixIn(p, id, art, answer.images[0]?.id));
      }
      report({ out: answer.out });
    } catch (err) {
      report({ error: err.message, needsKey: err.status === 428, out: err.out });
    }
    if (!search.like && SOURCES.some((s) => s.web && sources.includes(s.id))) countSearches();
  }, [countSearches, update]);

  const counted = models.find((m) => m.id === 'serpapi')?.connected;
  useEffect(() => {
    countSearches();
  }, [countSearches, counted]);

  // A search that arrives ready to go: from the start screen, new words, or More Like This.
  const search = searchOf(project);
  useEffect(() => {
    if (begun.current.has(search.id)) return;
    begun.current.add(search.id);
    if (!hasRun(search) && (search.query || search.like)) run(search.id);
  }, [search, run]);

  // Sums up the style of each group used for it, a moment after its images change, one group at a time.
  const describer = models.some((m) => m.id === 'google' && m.connected);
  const failed = useRef(new Set());
  const [describing, setDescribing] = useState(false);
  const plain = describer && !describing && project.boxes.find((b) => givesStyle(b) && b.style?.of !== styleKey(b) && !failed.current.has(styleKey(b)));
  const waiting = plain ? styleKey(plain) : '';
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setTimeout(async () => {
      const box = latest.current.boxes.find((b) => isGroup(b) && styleKey(b) === waiting);
      if (!box) return;
      setDescribing(true);
      // Without a summary the images still set the style, so a failure needs no message, and isn't tried again.
      const answer = await describeStyle(box.images).catch(() => void failed.current.add(waiting));
      if (answer) update((p) => ({ ...p, boxes: p.boxes.map((b) => (isGroup(b) && styleKey(b) === waiting ? { ...b, style: { of: waiting, text: answer.style } } : b)) }));
      setDescribing(false);
    }, 1500);
    return () => clearTimeout(timer);
  }, [waiting, update]);

  const readRuns = useCallback(() => listRuns(initial.id).then((answer) => {
    setRuns(answer.runs);
    onUsage(answer.usage);
  }, () => {}), [initial.id, onUsage]);
  useEffect(() => {
    readRuns();
  }, [readRuns]);
  const working = isBusy(runs);
  useEffect(() => {
    if (!working) return undefined;
    const timer = setInterval(readRuns, 1500);
    return () => clearInterval(timer);
  }, [working, readRuns]);

  // Finished videos get a still picture, for the places that show them small.
  const posters = useRef(new Set());
  useEffect(() => {
    const plain = runs.filter((r) => r.kind === 'video').flatMap((r) => r.images).filter((i) => i.url && !i.poster && !posters.current.has(i.id));
    for (const { id, url } of plain) {
      posters.current.add(id);
      makeStill(url).then((still) => savePoster(initial.id, id, still.url)).then(readRuns, () => {});
    }
  }, [runs, initial.id, readRuns]);

  const make = makeOf(project);
  const makers = models.filter((m) => m.kind === make);
  const settingsFor = (kind) => {
    const all = models.filter((m) => m.kind === kind);
    const wanted = kind === 'video' ? { ...DEFAULT_VIDEO, ...project.video } : { ...DEFAULT_SETTINGS, ...project.settings };
    const by = all.find((m) => m.id === wanted.model);
    // Not every model makes every size, shape or length.
    const fit = (list, value, other) => (!list || list.includes(value) ? value : other);
    return {
      ...wanted, size: fit(by?.sizes, wanted.size, kind === 'video' ? by?.sizes?.[0] : by?.sizes?.at(-1)), shape: fit(by?.shapes, wanted.shape, by?.shapes?.[0]),
      ...(kind === 'video' && { seconds: fit(by?.lengths, wanted.seconds, by?.lengths?.find((n) => n >= wanted.seconds) ?? by?.lengths?.at(-1)) }),
    };
  };
  const settings = settingsFor(make);
  const model = makers.find((m) => m.id === settings.model);
  const recipe = recipeOf(project, model?.maxReferences ?? 14, { make, videos: model?.videosFor?.[model.lengths.indexOf(settings.seconds)] ?? 0 });

  // Returns a message when it could not start.
  const begin = (request) => launch(() => startRun(project.id, { model: settings.model, shape: settings.shape, size: settings.size, seconds: settings.seconds, ...request }));
  const upscale = (id) => launch(() => startUpscale(project.id, id));
  async function launch(start) {
    setStarting(true);
    try {
      const started = await start();
      setRuns((all) => [started, ...all]);
      setChosen(started.images[0].id);
      return null;
    } catch (err) {
      return err.message;
    } finally {
      setStarting(false);
    }
  }
  async function generate() {
    const { note, prompt, references, boxes } = recipe;
    // Drawings are turned into pictures now. The button stays off meanwhile.
    setStarting(true);
    let trouble;
    try {
      const pictures = await Promise.all(references.map((r) => (r.ink === undefined ? asReference(r) : sketchToImage(r))));
      trouble = await begin({ note, prompt, boxes, references: pictures, count: settings.count, variance: settings.variance });
    } catch (err) {
      setStarting(false);
      trouble = err.message;
    }
    setProblem(trouble ?? '');
    if (trouble) return;
    beforeShelf.current = null;
    setOpen(MAKING);
  }
  // The same request again, however the canvas has changed since.
  const again = ({ model: maker, prompt, note, shape, size, seconds, variance, references, parent, boxes }, count) => begin({ model: maker, prompt, note, shape, size, seconds, variance, references, parent, boxes, count });
  const goBack = (from) => {
    change((p) => bringBack(p, from));
    if (!open.canvas) panels.toggle('canvas');
  };
  // `ink` is what was drawn on the image, if anything. The model then also gets a copy with the marks on it.
  // `media` is what was added to the note. Google takes no second video for a change, so a video counts as its still picture.
  async function edit(from, image, words, ink, media) {
    const what = from.kind === 'video' ? 'video' : 'image';
    try {
      const marked = ink ? [await markImage(image.thumb ?? image.url, ink)] : [];
      const added = await Promise.all(media.map((m) => asReference({ ...m, moving: false })));
      const which = marked.length || (added.length && what === 'image') ? 'the first image' : `the attached ${what}`;
      return await begin({
        model: settingsFor(what).model, count: 1, shape: from.shape, size: from.upscaledFrom ?? from.size, seconds: from.seconds, parent: image.id, note: words || 'Your drawing',
        references: [asInput(from, image), ...marked, ...added],
        prompt: [
          `Edit ${which}: ${words || 'make the change that the marks show'}`,
          marked.length && 'The second image is the same picture with bright pink marks drawn on it. They show where to make the change, and roughly its shape. Leave the marks themselves out of the result.',
          added.length && `The ${what === 'video' ? 'attached' : 'other'} ${added.length > 1 ? 'images are references' : 'image is a reference'} for this change. Take from ${added.length > 1 ? 'them' : 'it'} only what the change asks for.`,
          `Keep everything else in ${which === 'the first image' ? which : `the ${what}`} the same.`,
        ].filter(Boolean).join('\n\n'),
      });
    } catch (err) {
      return err.message;
    }
  }

  const made = runs.length > 0;
  const last = useRef(null); // the panel opened most recently
  const beforeShelf = useRef(null); // the open panels before the Library, if it opened its own
  const show = (panel, next) => {
    if (next[panel]) last.current = panel;
    setOpen(next);
  };
  const rail = open.search || !isEmptySearch(search); // whether the search shows, open or folded
  const panels = {
    made, open, rail, last: last.current,
    toggle: (panel) => {
      if (panel === 'search') setShelf(false);
      beforeShelf.current = null;
      show(panel, togglePanel(open, panel, last.current));
    },
    fill: (panel) => show(panel, fillPanel(open, panel)),
  };
  const resize = (shares) => {
    const next = { ...widths, ...shares };
    setWidths(next);
    localStorage.setItem(WIDTHS, JSON.stringify(next));
  };

  const leaveShelf = () => {
    setShelf(false);
    beforeShelf.current = null;
  };
  // The Add strip's Search goes to the one search box.
  const box = useRef(null);
  const findMore = () => {
    leaveShelf();
    if (!open.search) panels.toggle('search');
    setTimeout(() => box.current?.select(), 120);
  };

  // Closing the Library always folds the panel it was in. If it took the place of another panel, that one comes back.
  const closeLibrary = () => {
    setOpen(beforeShelf.current ?? togglePanel(open, 'search', last.current));
    leaveShelf();
  };
  const openLibrary = () => {
    if (shelf && open.search) return closeLibrary();
    if (!open.search) {
      panels.toggle('search');
      beforeShelf.current = open;
    }
    return setShelf(true);
  };
  const findLikeGroup = (group) => {
    leaveShelf();
    change((p) => searchLikeGroup(p, group));
    if (!open.search) panels.toggle('search');
  };
  // A pin works like a search image: one click puts it on the canvas, another takes it off.
  const pins = {
    has: (id) => isOnCanvas(project, id),
    toggle: (pin) => (isOnCanvas(project, pin.id) ? change((p) => takeOff(p, pin.id)) : place({ images: [pin] })),
  };
  const place = (kept) => {
    change((p) => placeBox(p, kept));
    if (!open.canvas) panels.toggle('canvas');
  };

  const shown = preview?.images[preview.index];
  const moving = useMoving(`${made} ${rail} ${Object.values(open)}`);
  return (
    <div
      className={`workspace ${made ? 'made' : ''} ${rail ? '' : 'no-rail'} ${Object.keys(open).filter((panel) => open[panel]).map((panel) => `with-${panel}`).join(' ')}`}
      data-moving={moving ? '' : undefined} style={{ '--search': widths.search && `${widths.search}vw`, '--output': widths.output && `${widths.output}vw` }}
    >
      <SearchPanel
        project={project} left={left} spare={!(left > 0) && models.some((m) => m.id === 'serper' && m.connected)} credits={credits} status={status[search.id] ?? {}} scale={scale} canUndo={past.length > 0} panels={panels} box={box}
        shelf={shelf && <Library current={project.id} pins={pins} onPlace={place} onOpenProject={onOpenProject} onHome={onHome} onClose={closeLibrary} />}
        change={change} update={update} onRun={run} onUndo={undo}
        onScale={(value) => { setScale(value); localStorage.setItem(SCALE, value); }}
        locked={lockedSources(models, search)} onConnect={onConnect}
        onPreview={(images, index, e) => setPreview({ found: true, images, index, byMouse: e.detail > 0 })}
      />
      <div className="pane is-canvas">
        <Canvas
          project={project} layout={`${open.search} ${open.output} ${made} ${rail}`} viewport={viewport} panels={panels} change={change} update={update} shelf={shelf && open.search} onFindMore={findMore} folded={!open.canvas} onMoreLike={findLikeGroup} onLibrary={openLibrary} make={make} onMake={(kind) => { setProblem(''); update((p) => setMake(p, kind)); }}
          onUndo={past.length > 0 ? undo : null} onPreview={(images, index, e) => setPreview({ images, index, byMouse: e.detail > 0 })}
        >
          <GenerateBar
            make={make} settings={settings} models={makers} usage={usage} recipe={recipe} boxes={inUse(project).length} busy={starting} problem={problem}
            onChange={(change) => update((p) => ({ ...p, [make === 'video' ? 'video' : 'settings']: { ...settings, ...change } }))} onConnect={onConnect} onUsage={onUsage} onGenerate={generate}
          />
        </Canvas>
        <aside className="strip-pane" aria-label="Canvas, folded" inert={open.canvas}><PanelButton panel="canvas" open={false} panels={panels} /><b>Canvas</b></aside>
      </div>
      {made && (
        <Output
          project={project} runs={runs} chosen={chosen} mode={!open.output ? 'shut' : isAlone(open, 'output') ? 'full' : 'open'} busy={starting} panels={panels} onChoose={setChosen} onNote={(id, note) => update((p) => setNote(p, id, note))} onEdit={edit} onAgain={again} onUpscale={upscale} onBack={goBack}
          onOpen={() => panels.toggle('output')} onPreview={(images, index, e) => setPreview({ images, index, byMouse: e.detail > 0 })}
        />
      )}
      {open.canvas && open.search && <Border side="search" panels={panels} onResize={resize} />}
      {open.canvas && open.output && <Border side="output" panels={panels} onResize={resize} />}
      {shown && isFilm(shown) && (
        <VideoPreview
          key={shown.id} image={shown} preview={preview} project={project}
          onMove={(step) => setPreview({ ...preview, index: (preview.index + step + preview.images.length) % preview.images.length })}
          onAdd={() => change((p) => toggleImage(p, shown))}
          onFrom={(from) => {
            change((p) => editImage(p, shown.id, { from }));
            setPreview({ ...preview, images: preview.images.map((i) => (i.id === shown.id ? { ...i, from } : i)) });
          }}
          onClose={() => setPreview(null)}
        />
      )}
      {shown && !isFilm(shown) && (
        <Preview
          image={shown} preview={preview} project={project}
          onMove={(step) => {
            const index = (preview.index + step + preview.images.length) % preview.images.length;
            setPreview({ ...preview, index });
            // The Output panel follows, so the picture has a place to go back to.
            if (preview.images[index].made) setChosen(preview.images[index].made);
          }}
          onAdd={() => change((p) => toggleImage(p, shown))}
          onClose={() => {
            setPreview(null);
            // The browser puts focus back on the image. After a mouse click that only leaves a stray outline.
            if (preview.byMouse) requestAnimationFrame(() => document.activeElement?.blur());
          }}
        />
      )}
      {unsaved && <p className="toast" role="alert">Not saved. Is the app still running? Trying again…</p>}
    </div>
  );
}


/** A video goes to the model as a few seconds of itself when it may move, and else as a still picture. */
async function asReference({ video, clip, film, moving, ...image }) {
  if (!moving) return image;
  // One that can't be read, such as from a site that forbids it, still counts as a picture.
  const cut = await cutClip({ video, clip, ...image }).catch(() => null);
  return cut ? { ...image, video: cut } : image;
}
