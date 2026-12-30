import { useRef, useState } from 'react';
import { addFiles } from './api.js';
import { UPSCALE_WAIT } from './ask.js';
import { Refill } from './Credit.jsx';
import { SaveButton } from './Library.jsx';
import { Making } from './Making.jsx';
import { useGlide } from './motion.jsx';
import { isFilm, noteOn } from './project.js';
import { PanelButton } from './Panels.jsx';
import { Ink, MARK, StepButtons, useSteps } from './Sketch.jsx';
import { carried, carry, Icon, RemoveButton } from './ui.jsx';
import { Film, Timeline } from './Video.jsx';
import { fitting, mediaFor } from './video.js';
import { zip } from './zip.js';

/**
 * Finished images: one large, the rest small beside it.
 * mode: 'open' beside other panels, 'shut' as a strip, or 'full' with the window to itself.
 */
export function Output({ project, runs, chosen, mode, busy, panels, onChoose, onOpen, onEdit, onAgain, onUpscale, onBack, onNote, onPreview }) {
  const all = runs.flatMap((run) => run.images.map((image) => ({ run, image })));
  const current = all.find((x) => x.image.id === chosen) ?? all[0];
  const thumb = ({ run, image }) => <Small key={image.id} run={run} image={image} chosen={image === current?.image} onClick={() => onChoose(image.id)} />;

  /** Shows the chosen image as large as the window, with the other finished ones a step away. */
  const preview = (e) => {
    const done = all.filter((x) => x.image.status === 'done');
    onPreview(done.map(({ run, image }) => {
      const [width, height] = run.shape.split(':').map(Number);
      return { ...asInput(run, image), made: image.id, width, height };
    }), done.findIndex((x) => x.image === current.image), e);
  };

  const shut = mode === 'shut';
  const runsHolder = useGlide();
  const large = useGlide('.large', false);
  const full = mode === 'full';
  return (
    <div className="pane is-output">
      <aside className={`output ${mode}`} aria-label="Output" inert={shut}>
        <header>
          <h2>Output</h2>
          <ExportAll project={project} runs={runs} />
          <PanelButton panel="output" panels={panels} />
        </header>
        <div className="runs"><div ref={runsHolder}>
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
        </div></div>
        <div className="shown" ref={large}>{current && <Large key={current.image.id} {...current} onNote={onNote} project={project} runs={runs} busy={busy} onEdit={onEdit} onAgain={onAgain} onUpscale={onUpscale} onBack={onBack} onPreview={preview} />}</div>
      </aside>
      <aside className="strip-pane" aria-label="Output, folded" inert={!shut}>
        <PanelButton panel="output" open={false} panels={panels} />
        <b>Output</b>
        {all.map(({ run, image }) => <Small key={image.id} run={run} image={image} onClick={() => { onChoose(image.id); onOpen(); }} />)}
      </aside>
    </div>
  );
}

const nameOf = (project, runs, image) => {
  const version = versionOf(runs, image.id);
  return `${project.name} ${version > 1 ? `v${version} ` : ''}${image.id.slice(0, 4)}.${image.url?.split('.').pop()}`.replaceAll('/', '-');
};

/** Saves every finished image of the project as one zip. */
function ExportAll({ project, runs }) {
  const [state, setState] = useState('');
  const done = runs.flatMap((r) => r.images).filter((i) => i.status === 'done');
  if (done.length < 2) return null;
  const save = async () => {
    setState('busy');
    try {
      const files = await Promise.all(done.map(async (image) => {
        const res = await fetch(image.url);
        if (!res.ok) throw new Error('A file could not be read');
        return { name: nameOf(project, runs, image), bytes: new Uint8Array(await res.arrayBuffer()) };
      }));
      const parts = [];
      for await (const part of zip(files)) parts.push(part);
      const url = URL.createObjectURL(new Blob(parts, { type: 'application/zip' }));
      Object.assign(document.createElement('a'), { href: url, download: `${project.name} output.zip`.replaceAll('/', '-') }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setState('');
    } catch {
      setState('failed');
    }
  };
  return (
    <button type="button" className="quiet" disabled={state === 'busy'} title={`Saves all ${done.length} in one zip file`} onClick={save}>
      {state === 'busy' ? 'Exporting…' : state === 'failed' ? 'Try Export Again' : 'Export All'}
    </button>
  );
}

const isVideo = (run) => run.kind === 'video';
const ratio = (run) => run.shape.replace(':', ' / ');

function Small({ run, image, chosen, onClick }) {
  const label = image.status === 'working' ? 'Being made' : image.status === 'failed' ? `Failed: ${image.error}` : run.note || (isVideo(run) ? 'Generated video' : 'Generated image');
  return (
    <button type="button" data-key={image.id} className={`small ${image.status}`} aria-label={label} aria-pressed={chosen} title={image.error} onClick={onClick}>
      {image.poster ? <Film image={asInput(run, image)}><img src={image.poster} alt="" style={{ aspectRatio: ratio(run) }} /></Film> : image.url && !isVideo(run) ? <img src={image.thumb ?? image.url} alt="" style={{ aspectRatio: ratio(run) }} /> : <span style={{ aspectRatio: ratio(run) }}>{image.status === 'failed' && <Icon name="x" size={18} />}</span>}
      <Making status={image.status} />
    </button>
  );
}

function Large({ run, image, project, runs, busy, onEdit, onAgain, onUpscale, onBack, onNote, onPreview }) {
  // What was written and drawn here is kept with the project, also after it was sent.
  const { text: change = '', ink = '', media = [] } = noteOn(project, image.id);
  const setChange = (text) => onNote(image.id, { text });
  const setInk = (to) => onNote(image.id, { ink: to });
  const [problem, setProblem] = useState('');
  const [adding, setAdding] = useState(0); // files on their way
  const picker = useRef(null);
  const [drawing, setDrawing] = useState(false);
  const wasWorking = useRef(image.status === 'working'); // then a video plays by itself when it is done
  const marks = useSteps({ ink }, (to) => setInk(to.ink));
  const video = isVideo(run);
  const [player, setPlayer] = useState(null);
  const [shape, setShape] = useState(null); // the image's height for a width of 1000
  const version = versionOf(runs, image.id);
  const asked = askedFor(runs, run);
  const stuck = busy || adding > 0 || (!change.trim() && !ink) || image.status !== 'done';

  // Dragging a finished image onto the canvas makes it an input like any other.
  const drag = (e) => carry(e, asInput(run, image));
  const attach = (more) => onNote(image.id, ({ media: now = [] }) => ({ media: [...new Map([...now, ...more].map((i) => [i.id, i])).values()] }));
  const add = async (files) => {
    setProblem('');
    let count = 0;
    try {
      if (!video && files.every((f) => f.type.startsWith('video/'))) throw new Error('A note on an image takes images only');
      const fit = fitting(files, video ? 'video' : 'image');
      count = fit.length;
      setAdding((n) => n + count);
      attach(await addFiles(fit));
    } catch (err) {
      setProblem(err.message);
    }
    setAdding((n) => n - count);
  };
  // Files, or an image from the search, the canvas or another result
  const drop = (e) => {
    const one = carried(e);
    if (!one && !e.dataTransfer.files.length) return;
    e.preventDefault();
    e.stopPropagation();
    if (one) attach([one]);
    else add([...e.dataTransfer.files]);
  };
  const submit = async (e) => {
    e.preventDefault();
    setProblem((await onEdit(run, image, change.trim(), ink, media)) ?? '');
  };
  return (
    <div className="large" data-key={image.id}>
      <figure ref={marks.area} className={`${image.status} ${video ? 'is-video' : ''}`}>
        {image.status === 'done' && video && <video ref={setPlayer} src={image.url} poster={image.poster} controls loop autoPlay={wasWorking.current} muted={wasWorking.current} playsInline style={{ aspectRatio: ratio(run) }} draggable={Boolean(image.poster)} onDragStart={drag} />}
        {image.status === 'done' && !video && <img src={image.url} alt={run.note || 'Generated image'} draggable={!drawing} role="button" tabIndex={0} title="See it at full size" onClick={onPreview} onKeyDown={(e) => e.key === 'Enter' && onPreview(e)} style={{ aspectRatio: `auto ${ratio(run)}` }} onDragStart={drag} onLoad={(e) => setShape(Math.round((1000 * e.target.naturalHeight) / e.target.naturalWidth))} />}
        {shape && (drawing || ink) && <Marks ink={ink} height={shape} on={drawing} onInk={(to) => marks.set({ ink: to })} />}
        {image.status === 'working' && <div style={{ aspectRatio: ratio(run) }} />}
        {image.status === 'failed' && <div style={{ aspectRatio: ratio(run) }}><p role="alert">{image.error}{image.out && <><small>Nothing was lost. Add credits, then try again.</small><Refill account={image.out} /></>}</p></div>}
        <Making status={image.status}><p role="status">{video ? 'Making your video… This takes a minute or more' : run.upscaledFrom ? UPSCALE_WAIT : 'Making your image…'}</p></Making>
        {image.status === 'done' && (
          <>
            {version > 1 && <b>Version {version}{run.upscaledFrom && ' · 4K'}</b>}
            {!video && <div className="draw">
              <button type="button" className="round" aria-label="Draw on the image" title="Draw where it should change" aria-pressed={drawing} onClick={() => setDrawing(!drawing)}><Icon name="pencil" size={17} /></button>
              {(drawing || ink) && <StepButtons steps={marks} />}
            </div>}
            {!video && !drawing && run.size !== '4K' && <button type="button" className="round upscale" disabled={busy} title="Makes it larger and sharper, up to 4K. Free, and the picture stays the same" onClick={async () => setProblem((await onUpscale(image.id)) ?? '')}>Upscale</button>}
            {(!video || image.poster) && <SaveButton box={{ name: 'Added Image', images: [asInput(run, image)] }} size={17} />}
            <a className="round" href={image.url} download={nameOf(project, runs, image)} aria-label="Download"><Icon name="download" size={17} /></a>
          </>
        )}
      </figure>
      {image.status === 'done' && video && player && <Timeline video={player} src={image.url} poster={image.poster} seconds={run.seconds} />}
      <div className="made-with" hidden={image.status === 'working'}>
        {run.references.slice(0, 4).map((r) => <img key={r.id} src={r.thumbUrl} alt="" />)}
        <i />
        {run.boxes && <button type="button" className="quiet" title="Puts the canvas back as it was for this image" onClick={() => onBack(run)}>Use These Inputs</button>}
        {(!run.upscaledFrom || image.status === 'failed') && <button type="button" className="quiet" disabled={busy} title="Same inputs and settings, new result" onClick={async () => setProblem((await (run.upscaledFrom ? onUpscale(run.parent) : onAgain(run, 1))) ?? '')}>{image.status === 'failed' ? 'Try Again' : 'Make Another'}</button>}
      </div>
      {run.missing > 0 && <small>{run.missing} of {run.references.length} references could not be read and were left out.</small>}
      {problem && <small className="problem" role="alert">{problem}</small>}
      {asked.length > 0 && <ol className="asked" aria-label="Your notes so far">{asked.map(({ id, version: v, note }) => <li key={id}><b>Version {v}</b> {note}</li>)}</ol>}
      <form
        onSubmit={submit} onDragOver={(e) => e.preventDefault()} onDrop={drop}
        onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); add([...e.clipboardData.files]); } }}
      >
        {(media.length > 0 || adding > 0) && (
          <ul className="taken" aria-label="Added to your note">
            {media.map((i) => (
              <li key={i.id}>
                <img src={i.thumbUrl} alt={i.title} title={isFilm(i) ? `${i.title}. A change can only use a still picture of a video` : i.title} />
                <RemoveButton label={`Remove ${i.title}`} size={9} onClick={() => onNote(image.id, ({ media: now = [] }) => ({ media: now.filter((m) => m.id !== i.id) }))} />
              </li>
            ))}
            {Array.from({ length: adding }, (_, i) => <li key={i} className="coming" />)}
          </ul>
        )}
        <textarea
          aria-label="What should change" placeholder={media.length ? 'Say what to use from it, and where' : ink ? 'Say what should change there' : 'Say what should change'} title="Command + Return makes the image" value={change} disabled={image.status !== 'done'}
          onChange={(e) => setChange(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !stuck && e.currentTarget.form.requestSubmit()}
        />
        <div>
          <button type="button" className="round" disabled={image.status !== 'done'} aria-label={video ? 'Add images or videos' : 'Add images'} title={`${video ? 'Add images or videos' : 'Add images'} to your note, or drop them here`} onClick={() => picker.current.click()}><Icon name="plus" size={19} weight={2} /></button>
          <input ref={picker} type="file" hidden accept={mediaFor(video ? 'video' : 'image')} multiple onChange={(e) => { add([...e.target.files]); e.target.value = ''; }} />
          <button className="accent" disabled={stuck}>Generate</button>
        </div>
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
  const film = isVideo(run) && { video: image.url, duration: run.seconds, from: 0 };
  const still = film ? image.poster : image.url;
  return { ...film, id: `made:${image.id}`, title: run.note || (film ? 'Generated video' : 'Generated image'), thumbUrl: image.thumb ?? still, imageUrl: still, pageUrl: '', source: 'Made here', artist: null, license: null, width: null, height: null };
}

/** The notes that led to this version, the first one first. */
export function askedFor(runs, run) {
  const notes = [];
  for (let at = run; at?.parent; at = runs.find((r) => r.images.some((i) => i.id === at.parent))) {
    if (at.note) notes.unshift({ id: at.id, version: versionOf(runs, at.images[0].id), note: at.note });
  }
  return notes;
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
