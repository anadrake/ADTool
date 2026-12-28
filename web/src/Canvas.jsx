import { useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlow, ReactFlowProvider, useNodesState, useReactFlow } from '@xyflow/react';
import { addFiles } from './api.js';
import { addOwnImages, addPrompt, editBox, heightOf, isGroup, putImage, removeBox, removeImage, styleOf, widthOf } from './project.js';
import { cameFrom, carried, carry, Icon, Picture, RemoveButton, useFirst } from './ui.jsx';

const nodeTypes = { box: Box };
// Leaves room for the Add strip and the top bar.
const HOME = { x: 100, y: 84, zoom: 1 };

export function Canvas(props) {
  return <ReactFlowProvider><Board {...props} /></ReactFlowProvider>;
}

function Board({ project, layout, viewport, panels, change, update, onFindMore, onUndo, onPreview, children }) {
  const flow = useReactFlow();
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [problem, setProblem] = useState('');
  const open = useRef(onPreview);
  open.current = onPreview;
  const actions = useMemo(() => ({ change, update, onPreview: (...args) => open.current(...args) }), [change, update]);

  // The project holds the boxes. React Flow keeps its own copy, so dragging stays smooth.
  useEffect(() => {
    setNodes((old) => project.boxes.map((box) => ({
      ...old.find((n) => n.id === box.id), id: box.id, type: 'box', dragHandle: '.box', position: { x: box.x, y: box.y }, data: { box, ...actions },
    })));
  }, [project.boxes, actions, setNodes]);

  // The Generate bar wraps in a narrow canvas, so its height varies.
  const barRoom = () => stage.current.querySelector('.generate').offsetHeight + 36;

  /** The view that shows every box, clear of the Add strip and the Generate bar, and never enlarged. */
  function framing(boxes) {
    const { width, height } = stage.current.getBoundingClientRect();
    const left = Math.min(...boxes.map((b) => b.x));
    const top = Math.min(...boxes.map((b) => b.y));
    const right = Math.max(...boxes.map((b) => b.x + widthOf(b)));
    const bottom = Math.max(...boxes.map((b) => b.y + heightOf(b)));
    const zoom = Math.max(0.25, Math.min(1, (width - HOME.x - 20) / (right - left), (height - HOME.y - barRoom()) / (bottom - top)));
    return { x: HOME.x - left * zoom, y: HOME.y - top * zoom, zoom };
  }

  // A box added out of sight is brought into view.
  const known = useRef(new Set(project.boxes.map((b) => b.id)));
  const stage = useRef(null);
  useEffect(() => {
    const added = project.boxes.find((b) => !known.current.has(b.id));
    known.current = new Set(project.boxes.map((b) => b.id));
    if (!added) return;
    const { width, height } = stage.current.getBoundingClientRect();
    const { x, y, zoom } = flow.getViewport();
    const left = added.x * zoom + x;
    const top = added.y * zoom + y;
    if (left >= HOME.x - 10 && top >= HOME.y - 14 && left + widthOf(added) * zoom <= width && top + heightOf(added) * zoom <= height - barRoom()) return;
    const all = framing(project.boxes);
    if (all.zoom >= 0.5) flow.setViewport(all, { duration: 300 });
    else flow.setCenter(added.x + widthOf(added) / 2, added.y + heightOf(added) / 2, { zoom, duration: 300 });
  }, [project.boxes, flow]);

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
    const image = carried(e);
    const { x, y } = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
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
    if (to) change((p) => putImage(p, node.data.box.images[0], { to }));
    else if (node.position.x !== node.data.box.x || node.position.y !== node.data.box.y) change((p) => editBox(p, node.id, node.position));
  };

  // The output side takes part of the canvas. Zoom out if that would hide a box.
  // Once there is room again, the boxes go back to how they were, unless the view was moved since.
  const shrunk = useRef(null);
  useEffect(() => {
    if (!layout || !project.boxes.length) return;
    const { width } = stage.current.getBoundingClientRect();
    if (shrunk.current?.zoom === flow.getZoom()) flow.setViewport(shrunk.current.before);
    shrunk.current = null;
    const before = flow.getViewport();
    const { x, zoom } = before;
    const right = Math.max(...project.boxes.map((b) => b.x + widthOf(b)));
    if (right * zoom + x <= width) return;
    const next = framing(project.boxes);
    shrunk.current = { zoom: next.zoom, before };
    flow.setViewport(next);
    // Only when the layout changes, never while boxes are being moved.
  }, [layout]);

  return (
    <section
      className="canvas" aria-label="Canvas" ref={stage}
      onDragOver={(e) => { e.preventDefault(); aim(e.clientX, e.clientY, (id) => cameFrom(e, id)); }} onDragLeave={(e) => !stage.current.contains(e.relatedTarget) && land()} onDrop={drop}
    >
      <ReactFlow
        nodes={nodes} edges={[]} nodeTypes={nodeTypes} defaultViewport={viewport.current ?? HOME} colorMode="light" minZoom={0.25} maxZoom={2}
        nodesConnectable={false} elementsSelectable={false} nodesFocusable={false} deleteKeyCode={null}
        panOnDrag panOnScroll selectionOnDrag={false} zoomOnDoubleClick={false} onlyRenderVisibleElements
        onMoveEnd={(_, place) => { viewport.current = place; }}
        onNodesChange={onNodesChange}
        onNodeDrag={dragBox} onNodeDragStop={dropBox}
      />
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
      {!project.boxes.length && <p className="empty">{panels.open.search ? 'Drag images here to start' : 'Add a prompt, search or images to start'}</p>}
      <div className="strip" role="group" aria-label="Add inputs">
        <span>Add</span>
        <button type="button" onClick={() => change((p) => addPrompt(p))}><Icon name="prompt" size={20} />Prompt</button>
        <button type="button" onClick={onFindMore}><Icon name="search" size={20} />Search</button>
        <label><Icon name="image" size={20} />Images<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => { addPictures([...e.target.files]); e.target.value = ''; }} /></label>
      </div>
      {children}
    </section>
  );
}

function Box({ data: { box, change, update, onPreview } }) {
  const first = useFirst(box.id);
  const group = isGroup(box);
  const style = group && styleOf(box);
  const kind = !box.images ? 'prompt' : group ? 'images' : 'images one';
  return (
    <section className={`box ${kind} ${first ? 'new' : ''}`} data-id={box.id} aria-label={box.images && !group ? 'Added Image' : box.name}>
      <header>
        <RemoveButton label={group ? 'Remove this group' : 'Remove'} size={13} onClick={() => change((p) => removeBox(p, box.id))} />
        {!group ? <h2>{box.images ? 'Added Image' : 'Prompt'}</h2> : (
          <input className="nodrag" aria-label="Name" value={box.name} onChange={(e) => update((p) => editBox(p, box.id, { name: e.target.value }))} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        )}
      </header>
      {group && <p title={style}>{style ? `Style: ${style}` : `${box.images.length} images, one style`}</p>}
      {box.images ? (
        <ul>
          {box.images.map((image, i) => (
            <BoxImage key={image.id} box={box} image={image} group={group} onOpen={(e) => onPreview(box.images, i, e)} onRemove={() => change((p) => removeImage(p, box.id, image.id))} />
          ))}
        </ul>
      ) : (
        <textarea className="nodrag nowheel" aria-label="Prompt" placeholder="Describe the image you want" value={box.text} onChange={(e) => update((p) => editBox(p, box.id, { text: e.target.value }))} />
      )}
    </section>
  );
}

/** Inside a group an image can be dragged out. A single one moves with its box. */
function BoxImage({ box, image, group, onOpen, onRemove }) {
  const first = useFirst(`${box.id} ${image.id}`);
  return (
    <li className={`${first ? 'new' : ''} ${group ? 'nodrag' : ''}`} draggable={group} onDragStart={(e) => carry(e, image, box.id)}>
      <button type="button" className="open" aria-label={`Open ${image.title}`} onClick={onOpen}><Picture image={image} /></button>
      {group && <RemoveButton label="Remove" size={11} onClick={onRemove} />}
    </li>
  );
}
