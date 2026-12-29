import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isAdded, isOnCanvas } from './project.js';
import { Icon, useDismiss } from './ui.jsx';
import { Presence } from './motion.jsx';
import { CLIP, clock, drawStrip } from './video.js';

const PART = 8; // seconds of a long video that play over and over

/** Plays a video in place of its still picture while the pointer is on it, or on the buttons over it. */
export function Film({ image, children }) {
  const holder = useRef(null);
  const [on, setOn] = useState(false);
  const [ready, setReady] = useState(false);
  const [bare, setBare] = useState(false); // its still picture is gone, so its own first frame takes the place
  const src = image.clip ?? image.video;
  const from = image.clip ? 0 : image.from ?? 0;
  useEffect(() => {
    const area = holder.current.closest('[data-key]') ?? holder.current;
    if (!src) return undefined;
    let timer;
    // Passing over on the way to something else starts nothing.
    const enter = () => { timer = setTimeout(() => setOn(true), 120); };
    const leave = () => {
      clearTimeout(timer);
      setOn(false);
      setReady(false);
    };
    const lost = (e) => e.target.tagName === 'IMG' && setBare(true);
    const here = holder.current;
    here.addEventListener('error', lost, true);
    area.addEventListener('pointerenter', enter);
    area.addEventListener('pointerleave', leave);
    return () => {
      leave();
      here.removeEventListener('error', lost, true);
      area.removeEventListener('pointerenter', enter);
      area.removeEventListener('pointerleave', leave);
    };
  }, [src]);
  return (
    <span className="film" ref={holder} data-bare={bare ? '' : undefined}>
      {children}
      {bare && !on && <video src={`${src}#t=${from || 0.1}`} muted playsInline preload="metadata" data-ready="" />}
      {on && (
        <video
          src={src} muted loop autoPlay playsInline data-ready={ready ? '' : undefined}
          onLoadedMetadata={(e) => { if (from) e.currentTarget.currentTime = from; }} onPlaying={() => setReady(true)}
          onTimeUpdate={(e) => { if (e.currentTarget.currentTime > from + PART) e.currentTarget.currentTime = from; }}
        />
      )}
      <small>{image.duration ? clock(image.duration) : <Icon name="play" size={11} weight={2.4} />}</small>
    </span>
  );
}

/** A video on its own, with sound and controls. `onFrom` picks the seconds a model may see. */
export function VideoPreview({ image, preview, project, onMove, onAdd, onFrom, onClose }) {
  const dialog = useRef(null);
  const player = useRef(null);
  const [lost, setLost] = useState(false);
  useLayoutEffect(() => dialog.current.showModal(), []);
  const close = () => {
    dialog.current.dataset.leaving = '';
    setTimeout(onClose, 180);
  };
  const added = preview.found && isAdded(project, image.id);
  const src = lost ? null : image.video ?? image.clip;
  const canPick = Boolean(image.video) && image.duration > CLIP && isOnCanvas(project, image.id);
  const keys = (e) => {
    // On the player itself the arrows wind the video.
    if (e.target === player.current) return;
    if (e.key === 'ArrowRight') onMove(1);
    if (e.key === 'ArrowLeft') onMove(-1);
  };
  return (
    <dialog ref={dialog} className="preview is-video" aria-label={image.title} onCancel={(e) => { e.preventDefault(); close(); }} onKeyDown={keys} onClick={(e) => e.target === dialog.current && close()}>
      <i className="sheet" />
      {src
        ? <video key={src} ref={player} src={src} poster={image.thumbUrl} controls autoPlay loop playsInline onLoadedMetadata={(e) => { if (image.from) e.currentTarget.currentTime = image.from; }} onError={() => setLost(true)} />
        : <img src={image.thumbUrl} alt={image.title} />}
      <footer>
        <div>
          <b>{image.title}</b>
          <span>{canPick ? `References use the ${CLIP} seconds from ${clock(image.from ?? 0)}` : [image.artist, image.source, image.license, !image.video && 'Preview only'].filter(Boolean).join(' · ')}</span>
        </div>
        {canPick && <button type="button" className="quiet" title={`A video model sees ${CLIP} seconds of a reference`} onClick={() => onFrom(Math.floor(player.current.currentTime * 10) / 10)}>Use From Here</button>}
        {preview.images.length > 1 && (
          <>
            <button type="button" className="round" aria-label="Previous" onClick={() => onMove(-1)}><Icon name="left" /></button>
            <button type="button" className="round" aria-label="Next" onClick={() => onMove(1)}><Icon name="right" /></button>
          </>
        )}
        {/^https?:/.test(image.pageUrl) && <a href={image.pageUrl} target="_blank" rel="noreferrer">Source<Icon name="out" size={16} /></a>}
        {preview.found && <button type="button" className="accent" disabled={added} onClick={onAdd}>{added ? 'Added' : 'Add'}</button>}
        <button type="button" className="round" aria-label="Close" onClick={close}><Icon name="x" /></button>
      </footer>
    </dialog>
  );
}

export const playOrPause = (video) => (video.paused ? video.play().catch(() => {}) : video.pause());

/** Play, pause and a strip of the video's own frames to scrub through. It goes below the `video` it steers. */
export function Timeline({ video, src }) {
  const bar = useRef(null);
  const strip = useRef(null);
  const slider = useRef(null);
  const time = useRef(null);
  const held = useRef(null); // while the strip is held: whether the video was playing
  const next = useRef(null); // where to go once the frame before it has arrived
  const [playing, setPlaying] = useState(!video.paused);
  const [muted, setMuted] = useState(video.muted);

  const show = (at) => {
    const length = video.duration || 0;
    bar.current?.style.setProperty('--at', length ? at / length : 0);
    if (!slider.current) return;
    slider.current.max = length || 1;
    slider.current.value = at;
    slider.current.setAttribute('aria-valuetext', `${clock(at)} of ${clock(length)}`);
    time.current.textContent = `${clock(at)} / ${clock(Math.round(length))}`;
  };
  useEffect(() => {
    let frame;
    const follow = () => {
      if (held.current === null) show(video.currentTime);
      if (!video.paused) frame = requestAnimationFrame(follow);
    };
    const state = () => {
      // Holding the strip only stops the video for a moment.
      if (held.current === null) setPlaying(!video.paused);
      cancelAnimationFrame(frame);
      follow();
    };
    const sound = () => setMuted(video.muted);
    const arrived = () => {
      if (next.current === null) {
        if (held.current === null) show(video.currentTime);
        return;
      }
      video.currentTime = next.current;
      next.current = null;
    };
    const events = [['play', state], ['pause', state], ['loadedmetadata', state], ['seeked', arrived], ['volumechange', sound]];
    events.forEach(([name, on]) => video.addEventListener(name, on));
    state();
    return () => {
      cancelAnimationFrame(frame);
      events.forEach(([name, on]) => video.removeEventListener(name, on));
    };
  }, [video]);
  useEffect(() => {
    const stop = new AbortController();
    drawStrip(src, strip.current, stop.signal).catch(() => {}); // Without the frames it is still a timeline.
    return () => stop.abort();
  }, [src]);

  const go = (to) => {
    const at = Math.max(0, Math.min(to, video.duration || 0));
    show(at);
    if (video.seeking) next.current = at;
    else video.currentTime = at;
  };
  const follow = (e) => {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    go(((e.clientX - left) / width) * (video.duration || 0));
  };
  const hold = (e) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    held.current = !video.paused;
    video.pause();
    follow(e);
  };
  const release = () => {
    if (held.current === null) return;
    const wasPlaying = held.current;
    held.current = null;
    if (wasPlaying) video.play().catch(() => {});
  };
  const keys = (e) => {
    const by = { ArrowLeft: -0.1, ArrowDown: -0.1, ArrowRight: 0.1, ArrowUp: 0.1 }[e.key];
    if (e.key === ' ') playOrPause(video);
    else if (by) go((next.current ?? video.currentTime) + by * (e.shiftKey ? 10 : 1));
    else return;
    e.preventDefault();
  };
  return (
    <div className="timeline" ref={bar}><div>
      <button type="button" className="round" aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause' : 'Play'} onClick={() => playOrPause(video)}><Icon name={playing ? 'pause' : 'play'} size={18} weight={2.2} /></button>
      <div className="frames" onPointerDown={hold} onPointerMove={(e) => held.current !== null && follow(e)} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
        <canvas ref={strip} aria-hidden="true" />
        <i />
        <input ref={slider} type="range" min="0" step="any" defaultValue="0" aria-label="Timeline" onInput={(e) => go(Number(e.currentTarget.value))} onKeyDown={keys} />
      </div>
      <time ref={time}>0:00</time>
      <button type="button" className="round" aria-label={muted ? 'Turn sound on' : 'Turn sound off'} title={muted ? 'Turn sound on' : 'Turn sound off'} onClick={() => { video.muted = !video.muted; }}><Icon name={muted ? 'muted' : 'sound'} size={18} /></button>
      <button type="button" className="round" aria-label="Full screen" title="Full screen" onClick={() => (video.requestFullscreen ?? video.webkitEnterFullscreen)?.call(video)}><Icon name="expand" size={17} /></button>
    </div></div>
  );
}

const MAKES = [['image', 'Image', 'image'], ['video', 'Video', 'video']];

/** What the project makes, at the top right of the canvas. */
export function OutputMenu({ make, onPick }) {
  const [open, setOpen] = useState(false);
  const box = useDismiss(open, () => setOpen(false));
  return (
    <div className="output-menu" ref={box}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><span>Output </span>{make === 'video' ? 'Video' : 'Image'}<Icon name="down" size={14} weight={2.2} /></button>
      <Presence when={open}>
        <div className="menu" role="group" aria-label="What to make">
          {MAKES.map(([id, label, icon]) => (
            <button key={id} type="button" aria-pressed={make === id} onClick={() => { setOpen(false); onPick(id); }}><Icon name={icon} size={18} />{label}{make === id && <Icon name="check" size={16} weight={2.4} />}</button>
          ))}
        </div>
      </Presence>
    </div>
  );
}
