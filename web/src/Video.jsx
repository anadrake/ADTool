import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isAdded, isOnCanvas } from './project.js';
import { Icon, useDismiss } from './ui.jsx';
import { Presence } from './motion.jsx';
import { CLIP, clock, collectFrames, fill } from './video.js';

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

const playOrPause = (video) => (video.paused ? video.play().catch(() => {}) : video.pause());

/** 2.43 seconds as 0:02.4 */
const exact = (at) => `${clock(at)}.${Math.floor((at % 1) * 10)}`;

/**
 * A strip of the video's own frames to scrub through. It goes below the `video` it steers.
 * While it is dragged, a small picture of each moment lies over the video until the video itself has got there.
 */
export function Timeline({ video, src, poster, seconds }) {
  const bar = useRef(null);
  const strip = useRef(null);
  const reader = useRef(null);
  const slider = useRef(null);
  const label = useRef(null);
  const over = useRef(null);
  const frames = useRef([]); // { picture, at }
  const held = useRef(null); // while the strip is held: whether the video was playing
  const next = useRef(null); // where to go once the frame before it has arrived
  const length = () => (Number.isFinite(video.duration) ? video.duration : seconds) || 0;

  const show = (at) => {
    if (!bar.current) return;
    const all = length();
    bar.current.style.setProperty('--at', all ? at / all : 0);
    slider.current.max = all || 1;
    slider.current.value = at;
    slider.current.setAttribute('aria-valuetext', `${clock(at)} of ${clock(all)}`);
    label.current.textContent = exact(at);
  };
  useEffect(() => {
    let frame;
    const follow = () => {
      if (held.current === null && next.current === null) show(video.currentTime);
      if (!video.paused) frame = requestAnimationFrame(follow);
    };
    const state = () => {
      cancelAnimationFrame(frame);
      follow();
    };
    const arrived = () => {
      if (next.current === null) {
        // The video shows the exact moment now, so the small picture can go.
        requestAnimationFrame(() => requestAnimationFrame(() => { if (next.current === null && !video.seeking && over.current) over.current.hidden = true; }));
        if (held.current === null) show(video.currentTime);
        return;
      }
      video.currentTime = next.current;
      next.current = null;
    };
    const events = [['play', state], ['pause', state], ['loadedmetadata', state], ['seeked', arrived]];
    events.forEach(([name, on]) => video.addEventListener(name, on));
    state();
    return () => {
      cancelAnimationFrame(frame);
      events.forEach(([name, on]) => video.removeEventListener(name, on));
    };
  }, [video]);
  useEffect(() => {
    const stop = new AbortController();
    const canvas = strip.current;
    const { width, height } = canvas.getBoundingClientRect();
    const sharp = Math.min(2, devicePixelRatio);
    Object.assign(canvas, { width: Math.round(width * sharp), height: Math.round(height * sharp) });
    const paint = canvas.getContext('2d');
    let drawn = 0;
    collectFrames(reader.current, src, (picture, at, all) => {
      frames.current.push({ picture, at });
      const count = Math.max(3, Math.min(14, Math.round(width / height / Math.min(1.4, picture.width / picture.height))));
      const each = canvas.width / count;
      for (; drawn < count && at >= Math.min(((drawn + 0.5) / count) * all, all - 0.1); drawn += 1) fill(paint, picture, drawn * each, 0, each, canvas.height);
    }, stop.signal).catch(() => {}); // Without the frames it is still a timeline.
    return () => {
      stop.abort();
      frames.current.forEach((f) => f.picture.close?.());
      frames.current = [];
    };
  }, [src]);

  /** Shows the collected picture that is closest to a moment. */
  const peek = (at) => {
    const canvas = over.current;
    const near = frames.current.reduce((best, f) => (!best || Math.abs(f.at - at) < Math.abs(best.at - at) ? f : best), null);
    if (!near || Math.abs(near.at - at) > 0.5) return;
    if (canvas.width !== near.picture.width || canvas.height !== near.picture.height) Object.assign(canvas, { width: near.picture.width, height: near.picture.height });
    canvas.getContext('2d').drawImage(near.picture, 0, 0);
    canvas.hidden = false;
  };
  const go = (to) => {
    const at = Math.max(0, Math.min(to, length()));
    show(at);
    peek(at);
    if (video.seeking) next.current = at;
    else video.currentTime = at;
  };
  const follow = (e) => {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    go(((e.clientX - left) / width) * length());
  };
  const hold = (e) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.dataset.held = '';
    held.current = !video.paused;
    video.pause();
    video.controls = false; // They would lie over the picture.
    // An iPhone loads nothing until a video plays.
    if (video.readyState < 2) video.load();
    video.removeAttribute('poster');
    follow(e);
  };
  const release = () => {
    if (held.current === null) return;
    const wasPlaying = held.current;
    held.current = null;
    delete bar.current?.dataset.held;
    video.controls = true;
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
    <>
      {createPortal(<canvas className="peek" ref={over} hidden aria-hidden="true" />, video.parentElement)}
      <div className="frames" ref={bar} onPointerDown={hold} onPointerMove={(e) => held.current !== null && follow(e)} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
        <div style={{ backgroundImage: poster && `url("${poster}")` }}>
          <video ref={reader} muted playsInline aria-hidden="true" tabIndex={-1} />
          <canvas ref={strip} aria-hidden="true" />
        </div>
        <span><small ref={label} /></span>
        <input ref={slider} type="range" min="0" step="any" defaultValue="0" aria-label="Timeline" onInput={(e) => go(Number(e.currentTarget.value))} onKeyDown={keys} />
      </div>
    </>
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
