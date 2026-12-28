import { useState } from 'react';
import { SaveButton } from './Library.jsx';
import { PanelButton } from './Panels.jsx';
import { Ink, lessInk, MARK } from './Sketch.jsx';
import { carry, Icon } from './ui.jsx';

/**
 * Finished images: one large, the rest small beside it.
 * mode: 'open' beside other panels, 'shut' as a strip, or 'full' with the window to itself.
 */
export function Output({ project, runs, chosen, mode, busy, panels, onChoose, onOpen, onEdit }) {
  const all = runs.flatMap((run) => run.images.map((image) => ({ run, image })));
  const current = all.find((x) => x.image.id === chosen) ?? all[0];
  const thumb = ({ run, image }) => <Small key={image.id} run={run} image={image} chosen={image === current?.image} onClick={() => onChoose(image.id)} />;

  if (mode === 'shut') {
    return (
      <aside className="output shut" aria-label="Output">
        <PanelButton panel="output" open={false} panels={panels} />
        <b>Output</b>
        {all.map(({ run, image }) => <Small key={image.id} run={run} image={image} onClick={() => { onChoose(image.id); onOpen(); }} />)}
      </aside>
    );
  }
  const full = mode === 'full';
  return (
    <aside className={`output ${mode}`} aria-label="Output">
      <header>
        <h2>Output</h2>
        <PanelButton panel="output" panels={panels} />
      </header>
      <div className="runs">
        {runs.map((run) => (
          <section key={run.id}>
            {full && (
              <p>
                {run.references.slice(0, 4).map((r) => <img key={r.id} src={r.thumbUrl} alt="" />)}
                <span title={run.note}>{run.note || 'References only'}</span>
              </p>
            )}
            <div>{run.images.map((image) => thumb({ run, image }))}</div>
          </section>
        ))}
      </div>
      {current && <Large key={current.image.id} {...current} project={project} runs={runs} busy={busy} onEdit={onEdit} />}
    </aside>
  );
}

const ratio = (run) => run.shape.replace(':', ' / ');

function Small({ run, image, chosen, onClick }) {
  const label = image.status === 'working' ? 'Being made' : image.status === 'failed' ? `Failed: ${image.error}` : run.note || 'Generated image';
  return (
    <button type="button" className={`small ${image.status}`} aria-label={label} aria-pressed={chosen} title={image.error} onClick={onClick}>
      {image.url ? <img src={image.url} alt="" style={{ aspectRatio: ratio(run) }} /> : <span style={{ aspectRatio: ratio(run) }}>{image.status === 'failed' && <Icon name="x" size={18} />}</span>}
    </button>
  );
}

function Large({ run, image, project, runs, busy, onEdit }) {
  const [change, setChange] = useState('');
  const [problem, setProblem] = useState('');
  const [ink, setInk] = useState('');
  const [drawing, setDrawing] = useState(false);
  const [shape, setShape] = useState(null); // the image's height for a width of 1000
  const version = versionOf(runs, image.id);
  const stuck = busy || (!change.trim() && !ink) || image.status !== 'done';
  const type = image.url?.split('.').pop();
  const name = `${project.name} ${version > 1 ? `v${version} ` : ''}${image.id.slice(0, 4)}.${type}`.replaceAll('/', '-');

  // Dragging a finished image onto the canvas makes it an input like any other.
  const drag = (e) => carry(e, asInput(run, image));
  const submit = async (e) => {
    e.preventDefault();
    setProblem((await onEdit(run, image, change.trim(), ink)) ?? '');
  };
  return (
    <div className="large">
      <figure className={image.status}>
        {image.status === 'done' && <img src={image.url} alt={run.note || 'Generated image'} draggable={!drawing} onDragStart={drag} onLoad={(e) => setShape(Math.round((1000 * e.target.naturalHeight) / e.target.naturalWidth))} />}
        {shape && (drawing || ink) && <Marks ink={ink} height={shape} on={drawing} onInk={setInk} />}
        {image.status === 'working' && <div style={{ aspectRatio: ratio(run) }}><p role="status">Making your image…</p></div>}
        {image.status === 'failed' && <div style={{ aspectRatio: ratio(run) }}><p role="alert">{image.error}</p></div>}
        {image.status === 'done' && (
          <>
            {version > 1 && <b>Version {version}</b>}
            <div className="draw">
              <button type="button" className="round" aria-label="Draw on the image" title="Draw where it should change" aria-pressed={drawing} onClick={() => setDrawing(!drawing)}><Icon name="pencil" size={17} /></button>
              {ink && <button type="button" className="round" aria-label="Take back the last line" title="Undo the last line" onClick={() => setInk(lessInk(ink))}><Icon name="undo" size={16} /></button>}
            </div>
            <SaveButton box={{ name: 'Added Image', images: [asInput(run, image)] }} size={17} />
            <a className="round" href={image.url} download={name} aria-label="Download"><Icon name="download" size={17} /></a>
          </>
        )}
      </figure>
      {run.missing > 0 && <small>{run.missing} of {run.references.length} references could not be read and were left out.</small>}
      {problem && <small className="problem" role="alert">{problem}</small>}
      <form onSubmit={submit}>
        <textarea
          aria-label="What should change" placeholder={ink ? 'Say what should change there' : 'Say what should change'} title="Command + Return makes the image" value={change} disabled={image.status !== 'done'}
          onChange={(e) => setChange(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !stuck && e.currentTarget.form.requestSubmit()}
        />
        <button className="accent" disabled={stuck}>Generate</button>
      </form>
    </div>
  );
}

/** Lines drawn over the image. They lie exactly on it, however it is fitted into the panel. */
function Marks({ ink, height, on, onInk }) {
  const [stroke, setStroke] = useState('');
  const at = (e) => {
    const { x, y } = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM().inverse());
    return `${Math.round(x)} ${Math.round(y)}`;
  };
  const start = (e) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setStroke(`M${at(e)}L${at(e)}`);
  };
  const end = () => {
    if (stroke) onInk(ink + stroke);
    setStroke('');
  };
  return (
    <Ink
      className={on ? 'marks on' : 'marks'} aria-label="Your marks on the image" ink={ink + stroke} viewBox={`0 0 1000 ${height}`} preserveAspectRatio="xMidYMin meet" stroke={MARK} strokeWidth="9"
      onPointerDown={start} onPointerMove={(e) => { const to = at(e); setStroke((s) => (s ? `${s}L${to}` : s)); }} onPointerUp={end} onPointerCancel={end}
    />
  );
}

export function asInput(run, image) {
  return { id: `made:${image.id}`, title: run.note || 'Generated image', thumbUrl: image.url, imageUrl: image.url, pageUrl: '', source: 'Made here', artist: null, license: null, width: null, height: null };
}

/** The first image is version 1. Edits of it, or of its edits, count up in the order they were made. */
export function versionOf(runs, id) {
  const runWith = (imageId) => runs.find((r) => r.images.some((i) => i.id === imageId));
  const rootOf = (imageId) => {
    const parent = runWith(imageId)?.parent;
    return parent && runWith(parent) ? rootOf(parent) : imageId;
  };
  const root = rootOf(id);
  if (root === id) return 1;
  const family = [...runs].reverse().filter((r) => r.parent).flatMap((r) => r.images).filter((i) => rootOf(i.id) === root);
  return family.findIndex((i) => i.id === id) + 2;
}
