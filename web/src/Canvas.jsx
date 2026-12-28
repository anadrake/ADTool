import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ReactFlow, ReactFlowProvider, useNodesState, useReactFlow, useViewport } from '@xyflow/react';
import { addFiles, LIKE_COST } from './api.js';
import { addOwnImages, addPrompt, addSketch, editBox, heightOf, isGroup, isSketch, placeBox, putImage, removeBox, removeImage, styleOf, toggleUse, USES, usesOf, useWords, widthOf } from './project.js';
import { SaveButton } from './Library.jsx';
import { fly, isCalm, leave, Presence, smooth, spring, Thumb, useGlide, useGrow } from './motion.jsx';
import { SketchPad, StepButtons, useSteps } from './Sketch.jsx';
import { cameFrom, carried, carriedBox, carriesBox, carry, Icon, Picture, RemoveButton, useFirst } from './ui.jsx';

const nodeTypes = { box: Box };
// Which box has its "Use for" menu open, and where the menu goes.
const UseMenu = createContext(null);
const MENU = { width: 224, gap: 8 };
// Leaves room for the Add strip and the top bar.
const HOME = { x: 100, y: 84, zoom: 1 };

export function Canvas(props) {
  return <ReactFlowProvider><Board {...props} /></ReactFlowProvider>;
}

function Board({ project, layout, folded, viewport, panels, change, update, shelf, onFindMore, onMoreLike, onLibrary, onUndo, onPreview, children }) {
  const flow = useReactFlow();
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [problem, setProblem] = useState('');
  const open = useRef(onPreview);
  open.current = onPreview;
  const more = useRef(onMoreLike);
  more.current = onMoreLike;
  const actions = useMemo(() => ({ change, update, onPreview: (...args) => open.current(...args), onMoreLike: (box) => more.current(box) }), [change, update]);

  // The project holds the boxes. React Flow keeps its own copy, so dragging stays smooth.
  useLayoutEffect(() => {
    const here = new Map([...stage.current.querySelectorAll('.box[data-id]')].map((el) => [el.dataset.id, el]));
    for (const [id, el] of here) if (!project.boxes.some((b) => b.id === id)) leave(el.closest('.react-flow__node'), el.closest('.react-flow__nodes'));
    // One that was moved by something other than the mouse, such as Undo, glides there.
    for (const { id, data: { box: was }, position } of nodes) {
      const box = project.boxes.find((b) => b.id === id);
      if (box && here.has(id) && (box.x !== was.x || box.y !== was.y) && (box.x !== position.x || box.y !== position.y) && !isCalm()) {
        here.get(id).animate([{ transform: `translate(${position.x - box.x}px, ${position.y - box.y}px)` }, { transform: 'none' }], spring('smooth'));
      }
    }
    setNodes((old) => project.boxes.map((box) => ({
      ...old.find((n) => n.id === box.id), id: box.id, type: 'box', dragHandle: '.box', position: { x: box.x, y: box.y }, data: { box, ...actions },
    })));
    // Only when the boxes change, not each time one is dragged a little.
  }, [project.boxes, actions, setNodes]);

  /** The size of the canvas, or the one it is about to have while the panels are still moving. */
  const room = () => {
    const panes = stage.current.closest('.workspace');
    const side = (open, inside, strip) => panes.querySelector(open ? inside : strip)?.offsetWidth ?? 0;
    const width = panes.offsetWidth - side(panels.open.search, '.searches', '.is-search > .strip-pane') - side(panels.open.output, '.output', '.is-output > .strip-pane');
    return { width, height: stage.current.offsetHeight };
  };

  // The Generate bar wraps in a narrow canvas, so its height varies.
  const barRoom = () => stage.current.querySelector('.generate').offsetHeight + 36;

  /** The view that shows every box, clear of the Add strip and the Generate bar, and never enlarged. */
  function framing(boxes) {
    const { width, height } = room();
    const left = Math.min(...boxes.map((b) => b.x));
    const top = Math.min(...boxes.map((b) => b.y));
    const right = Math.max(...boxes.map((b) => b.x + widthOf(b)));
    const bottom = Math.max(...boxes.map((b) => b.y + heightOf(b)));
    const zoom = Math.max(0.25, Math.min(1, (width - HOME.x - 20) / (right - left), (height - HOME.y - barRoom()) / (bottom - top)));
    return { x: HOME.x - left * zoom, y: HOME.y - top * zoom, zoom };
  }

  // A box added out of sight is brought into view.
  const known = useRef(new Set(project.boxes.map((b) => b.id)));
  // Also holds the ones that are gone, which Undo can bring back.
  const seen = useRef(new Set(known.current));
  const stage = useRef(null);
  useEffect(() => {
    const now = new Set(project.boxes.map((b) => b.id));
    const added = project.boxes.find((b) => !known.current.has(b.id));
    const alone = now.size && project.boxes.filter((b) => !seen.current.has(b.id)).length === 1;
    const fresh = added && !seen.current.has(added.id);
    known.current = now;
    now.forEach((id) => seen.current.add(id));
    if (!added || folded) return;
    // Asks once what a new image is for, when the box and the view have come to rest.
    const ask = (wait) => {
      if (added.images && fresh && alone) asking.current = setTimeout(() => openUse(added.id), wait);
    };
    const { width, height } = room();
    const { x, y, zoom } = flow.getViewport();
    const left = added.x * zoom + x;
    const top = added.y * zoom + y;
    if (left >= HOME.x - 10 && top >= HOME.y - 14 && left + widthOf(added) * zoom <= width && top + heightOf(added) * zoom <= height - barRoom()) return void ask(320);
    const all = framing(project.boxes);
    if (all.zoom >= 0.5) flow.setViewport(all, smooth);
    else flow.setCenter(added.x + widthOf(added) / 2, added.y + heightOf(added) / 2, { zoom, ...smooth });
    ask(smooth.duration + 60);
  }, [project.boxes, flow]);

  const [use, setUse] = useState(null);
  const asking = useRef(0);
  /** Opens the "Use for" menu beside its box, so the pictures stay in sight, or under the button when there is no room. */
  function openUse(id) {
    const box = stage.current?.querySelector(`.box[data-id="${id}"]`);
    if (!box) return;
    const area = stage.current.getBoundingClientRect();
    const card = box.getBoundingClientRect();
    const button = box.querySelector('.use').getBoundingClientRect();
    const need = MENU.width + MENU.gap * 2;
    const strip = stage.current.querySelector('.strip').getBoundingClientRect().right;
    const side = area.right - card.right >= need ? 'right' : card.left - strip >= need ? 'left' : 'under';
    const left = side === 'under' ? Math.max(strip + MENU.gap, Math.min(button.left, area.right - need)) - card.left : 0;
    setUse({ id, side, left, top: side === 'under' ? button.bottom + 6 - card.top : 0, from: card.top - area.top, floor: area.height - barRoom() });
  }
  useEffect(() => {
    // A new image asks only if nothing else is touched first.
    const away = (e) => {
      clearTimeout(asking.current);
      if (!e.target.closest?.('.use, .use-menu')) setUse(null);
    };
    const key = (e) => e.key === 'Escape' && setUse(null);
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key);
    return () => {
      clearTimeout(asking.current);
      document.removeEventListener('pointerdown', away, true);
      document.removeEventListener('keydown', key);
    };
  }, []);
  const menu = { use, toggle: (id) => (use?.id === id ? setUse(null) : openUse(id)) };

  async function addPictures(files, place) {
    if (!files.length) return;
    setProblem('');
    try {
      const images = await addFiles(files);
      change((p) => addOwnImages(p, images, place));
    } catch (err) {
      setProblem(err.message);
    }
  }

  // The box that would take an image dropped here lights up.
  const target = useRef(null);
  const aim = (x, y, not) => {
    const box = document.elementsFromPoint(x, y).map((el) => el.closest?.('.box.images')).find((el) => el && !not(el.dataset.id));
    if (box !== target.current) {
      target.current?.classList.remove('over');
      box?.classList.add('over');
      target.current = box;
    }
  };
  const land = () => {
    const id = target.current?.dataset.id;
    aim(-1, -1);
    return id;
  };

  function drop(e) {
    e.preventDefault();
    const to = land();
    const { x, y } = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const kept = carriedBox(e);
    if (kept) return change((p) => placeBox(p, kept, { x: Math.round(x - widthOf(kept) / 2), y: Math.round(y - 60) }));
    const image = carried(e);
    const place = to ? { to } : { at: { x: Math.round(x - widthOf({ images: [1] }) / 2), y: Math.round(y - 80) } };
    if (!image) return void addPictures(e.dataTransfer.files, place);
    // Letting go over its own group changes nothing.
    const under = document.elementsFromPoint(e.clientX, e.clientY).map((el) => el.closest?.('.box.images')).find(Boolean);
    if (!to && under && cameFrom(e, under.dataset.id)) return undefined;
    return change((p) => putImage(p, image, place));
  }

  // A single image is moved like any box. Let go of it over other images and it joins them.
  const single = (node) => node.data.box.images?.length === 1;
  const dragBox = (e, node) => single(node) && aim(e.clientX, e.clientY, (id) => id === node.id);
  const dropBox = (e, node) => {
    const to = land();
    if (to) {
      const image = node.data.box.images[0];
      const old = stage.current.querySelector(`[data-id="${node.id}"] img`);
      fly(old, () => stage.current.querySelector(`[data-id="${to}"] [data-key="${CSS.escape(image.id)}"] img`));
      change((p) => putImage(p, image, { to }));
    }
    else if (node.position.x !== node.data.box.x || node.position.y !== node.data.box.y) change((p) => editBox(p, node.id, node.position));
  };

  // The output side takes part of the canvas. Zoom out if that would hide a box.
  // Once there is room again, the boxes go back to how they were, unless the view was moved since.
  const shrunk = useRef(null);
  const settled = useRef(false);
  useEffect(() => {
    if (!layout || folded || !project.boxes.length) return;
    const { width } = room();
    // The first look is there at once. After that the boxes move together with the panels.
    const move = settled.current ? smooth : undefined;
    settled.current = true;
    const was = shrunk.current;
    const same = was && (was.zoom === flow.getZoom() || was.until > Date.now());
    const before = same ? was.before : flow.getViewport();
    shrunk.current = null;
    const { x, zoom } = before;
    const right = Math.max(...project.boxes.map((b) => b.x + widthOf(b)));
    if (right * zoom + x <= width) return void (same && flow.setViewport(before, move));
    const next = framing(project.boxes);
    shrunk.current = { zoom: next.zoom, before, until: Date.now() + smooth.duration };
    flow.setViewport(next, move);
    // Only when the layout changes, never while boxes are being moved.
  }, [layout]);

  return (
    <section
      className="canvas" aria-label="Canvas" ref={stage} inert={folded}
      onDragOver={(e) => { e.preventDefault(); aim(e.clientX, e.clientY, (id) => carriesBox(e) || cameFrom(e, id)); }} onDragLeave={(e) => !stage.current.contains(e.relatedTarget) && land()} onDrop={drop}
    >
      <UseMenu value={menu}><ReactFlow
        nodes={nodes} edges={[]} nodeTypes={nodeTypes} defaultViewport={viewport.current ?? HOME} colorMode="light" minZoom={0.25} maxZoom={2}
        nodesConnectable={false} elementsSelectable={false} nodesFocusable={false} deleteKeyCode={null}
        proOptions={{ hideAttribution: true }}
        panOnDrag panOnScroll selectionOnDrag={false} zoomOnDoubleClick={false} onlyRenderVisibleElements
        onMoveEnd={(_, place) => { viewport.current = place; }}
        onNodesChange={onNodesChange}
        onNodeDrag={dragBox} onNodeDragStop={dropBox}
      /></UseMenu>
      <header>
        <input
          className="project-name" aria-label="Project name" value={project.name}
          onChange={(e) => update((p) => ({ ...p, name: e.target.value }))}
          onBlur={() => !project.name.trim() && update((p) => ({ ...p, name: 'Untitled project' }))}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        {!panels.open.search && onUndo && <button type="button" className="round" aria-label="Undo" title="Undo" onClick={onUndo}><Icon name="undo" size={16} /></button>}
        {problem && <span className="problem" role="alert">{problem}</span>}
      </header>
      {!project.boxes.length && <p className="empty">{panels.open.search ? 'Drag images here to start' : 'Add a prompt, search, sketch or images to start'}</p>}
      <div className="strip" role="group" aria-label="Add inputs">
        <span>Add</span>
        <button type="button" title="Prompt" onClick={() => change((p) => addPrompt(p))}><Icon name="prompt" size={20} />Prompt</button>
        <button type="button" title="Search" onClick={onFindMore}><Icon name="search" size={20} />Search</button>
        <button type="button" title="Sketch" onClick={() => change((p) => addSketch(p))}><Icon name="pencil" size={20} />Sketch</button>
        <label title="Images"><Icon name="image" size={20} />Images<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => { addPictures([...e.target.files]); e.target.value = ''; }} /></label>
        <button type="button" title="Library" aria-pressed={shelf} onClick={onLibrary}><Icon name="folder" size={20} />Library</button>
      </div>
      {children}
    </section>
  );
}

function Box({ data: { box, change, update, onPreview, onMoreLike } }) {
  const first = useFirst(box.id);
  const size = useGrow();
  const images = useGlide();
  const group = isGroup(box);
  const sketch = isSketch(box);
  const kind = sketch ? 'sketch' : !box.images ? 'prompt' : group ? 'images' : 'images one';
  return (
    <section ref={size} className={`box ${kind} ${first ? 'new' : ''}`} data-id={box.id} aria-label={box.images && !group ? 'Added Image' : box.name}>
      <header>
        <RemoveButton label={group ? 'Remove this group' : 'Remove'} size={13} onClick={() => change((p) => removeBox(p, box.id))} />
        {!group ? <h2>{box.images ? 'Added Image' : box.name}</h2> : (
          <input className="nodrag" aria-label="Name" value={box.name} onChange={(e) => update((p) => editBox(p, box.id, { name: e.target.value }))} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        )}
        {(box.images || box.ink || box.picture || box.text?.trim()) && <SaveButton box={box} size={15} />}
      </header>
      {box.images && <UseFor box={box} name={group ? box.name : 'this image'} onPick={(use) => change((p) => toggleUse(p, box.id, use))} />}
      {box.images ? (
        <>
          <ul ref={images}>
            {box.images.map((image, i) => (
              <BoxImage key={image.id} box={box} image={image} group={group} onOpen={(e) => onPreview(box.images, i, e)} onRemove={() => change((p) => removeImage(p, box.id, image.id))} />
            ))}
          </ul>
          {group && <button type="button" className="like nodrag" title={`Finds images like this whole group. Uses ${LIKE_COST} Serper credits`} onClick={() => onMoreLike(box)}><Icon name="image" size={16} />More Like These</button>}
        </>
      ) : sketch ? <Sketch box={box} change={change} /> : (
        <textarea className="nodrag nowheel" aria-label="Prompt" placeholder="Describe the image you want" value={box.text} onChange={(e) => update((p) => editBox(p, box.id, { text: e.target.value }))} />
      )}
    </section>
  );
}

/** What the image model takes from an image or a group. */
function UseFor({ box, name, onPick }) {
  const { use, toggle } = useContext(UseMenu);
  const open = use?.id === box.id;
  const words = useWords(box);
  return (
    <>
      <button type="button" className="use nodrag" aria-label={`Use ${name} for: ${words}`} aria-expanded={open} onClick={() => toggle(box.id)}>
        <span>Use for</span><b>{words}</b><Icon name="down" size={13} weight={2.4} />
      </button>
      <Presence when={open}><UseChoices box={box} name={name} place={use} onPick={onPick} /></Presence>
    </>
  );
}

function UseChoices({ box, name, place, onPick }) {
  // Never smaller than on the page, however far the canvas is zoomed out.
  const { zoom } = useViewport();
  const list = useRef(null);
  const [up, setUp] = useState(0);
  const uses = usesOf(box);
  useLayoutEffect(() => {
    const height = list.current.offsetHeight;
    setUp(Math.max(0, Math.min(place.from + place.top + height - place.floor, place.from + place.top - 60)));
  }, [place]);
  return (
    <div
      ref={list} className="menu use-menu nodrag" role="group" aria-label={`Use ${name} for`} data-side={place.side}
      style={{ zoom: 1 / zoom, top: place.top - up, left: place.side === 'under' ? place.left : undefined, '--from': `${place.side === 'under' ? up : up + 60}px` }}
    >
      {USES.map(({ id, label }) => (
        <button key={id} type="button" aria-pressed={uses.includes(id)} onClick={() => uses.join() !== id && onPick(id)}>
          <Icon name={id} size={19} />
          <span>{label}{id === 'style' && isGroup(box) && styleOf(box) && <small>{styleOf(box)}</small>}</span>
          <i><Icon name="check" size={12} weight={3} /></i>
        </button>
      ))}
    </div>
  );
}

const FOLLOW = [['loosely', 'Loosely', 'Just the rough layout'], ['closely', 'Closely', 'Shapes stay in place']];

function Sketch({ box, change }) {
  const [problem, setProblem] = useState('');
  const edit = (what) => change((p) => editBox(p, box.id, what));
  const steps = useSteps({ ink: box.ink ?? '', picture: box.picture }, edit);
  async function upload(files) {
    setProblem('');
    try {
      const [picture] = await addFiles(files);
      steps.set({ picture });
    } catch (err) {
      setProblem(err.message);
    }
  }
  return (
    <div ref={steps.area}>
      <div className="steps"><StepButtons steps={steps} /></div>
      <SketchPad ink={box.ink} picture={box.picture} onInk={(ink) => steps.set({ ink })} />
      <div className="follow">
        <div role="group" aria-label="How closely to follow it">
          <Thumb />
          {FOLLOW.map(([id, label, hint]) => <button key={id} type="button" className="nodrag" title={hint} aria-pressed={(box.follow ?? 'loosely') === id} onClick={() => edit({ follow: id })}>{label}</button>)}
        </div>
        {box.ink || box.picture
          ? <button type="button" className="nodrag" onClick={() => steps.set({ ink: '', picture: undefined })}>Clear</button>
          : <label className="nodrag">Upload<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} /></label>}
      </div>
      {problem && <small className="problem" role="alert">{problem}</small>}
    </div>
  );
}

/** Inside a group an image can be dragged out. A single one moves with its box. */
function BoxImage({ box, image, group, onOpen, onRemove }) {
  const first = useFirst(`${box.id} ${image.id}`);
  return (
    <li data-key={image.id} className={`${first ? 'new' : ''} ${group ? 'nodrag' : ''}`} draggable={group} onDragStart={(e) => carry(e, image, box.id)}>
      <button type="button" className="open" aria-label={`Open ${image.title}`} onClick={onOpen}><Picture image={image} /></button>
      {group && <RemoveButton label="Remove" size={11} onClick={onRemove} />}
    </li>
  );
}
