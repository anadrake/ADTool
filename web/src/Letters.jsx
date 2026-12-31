import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import poster from './letters/waves.jpg';
import waves from './letters/waves.mp4';
import { isCalm } from './motion.jsx';
import './letters.css';

const WIDE = 1234; // the numbers of Ana's board. The box can have any size, the letters stretch along
const HIGH = 569;
const GAP = 20; // between lines
const CAPS = 0.862; // how high Anton's capitals are for their font size
const LONGEST = 70;
const DIP = 14; // how far the film reaches below the last line, for round letters
/** What hangs lower than that, for its font size: a comma, the tail of a Q. */
const HANGS = [[/[ÇŞŢĄĘĮ]/, 0.32], [/_/, 0.19], [/[,;]/, 0.125], [/[Q()[\]{}]/, 0.095], [/[@$|]/, 0.08]];

/** Breaks words into up to four lines and gives each its size: shorter lines are taller, and all are as wide as the box. */
export function linesOf(text) {
  const words = text.trim().slice(0, LONGEST).trim().toUpperCase().split(/\s+/);
  const length = words.join(' ').length;
  const most = Math.min(words.length, length > 44 ? 4 : length > 20 ? 3 : 2);
  const lines = [];
  for (const word of words) {
    const line = lines.at(-1);
    if (!line || (lines.length < most && `${line} ${word}`.length > (length / most) * 1.15)) lines.push(word);
    else lines[lines.length - 1] = `${line} ${word}`;
  }
  const shares = lines.map((line) => (1 / Math.max(3, line.length)) ** 0.45);
  const all = shares.reduce((a, b) => a + b, 0);
  // Something hanging from the last line makes all of it a little smaller, so it isn't cut off.
  const hangs = HANGS.find(([what]) => what.test(lines.at(-1)))?.[1] ?? 0;
  const room = HIGH - GAP * (lines.length - 1);
  const tall = Math.min(room, (room + DIP - 2) / (1 + (hangs * shares.at(-1)) / all / CAPS));
  let y = 2;
  return lines.map((line, i) => {
    const height = (tall * shares[i]) / all;
    const at = { line, y: y + height, size: height / CAPS };
    y += height + GAP;
    return at;
  });
}

/** Huge letters with Ana's waves moving inside them. They say what you type, or else what the open tab does. */
export function Letters({ way, text }) {
  const says = text.trim() || (way === 'search' ? 'Find something' : 'Make something');
  const [shown, setShown] = useState({ way, says });
  const box = useRef(null);
  const film = useRef(null);
  const lid = useRef(null);

  // Typing shows right away. Another tab covers the letters for a moment, and the words change under the cover.
  const changing = way !== shown.way && says !== shown.says && !isCalm();
  useLayoutEffect(() => {
    if (!changing) return setShown((now) => (now.way === way && now.says === says ? now : { way, says }));
    const cover = lid.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-in', fill: 'forwards' });
    cover.finished.then(() => {
      setShown({ way, says });
      lid.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 760, easing: 'cubic-bezier(.3,.6,.2,1)' });
      cover.cancel();
    }, () => {});
    return () => cover.cancel();
  }, [way, says, changing]);

  // The film moves a little with the pointer, and by itself when the pointer rests. It all stops when it can't be seen.
  useEffect(() => {
    const video = film.current;
    if (isCalm()) return undefined;
    video.muted = true;
    video.defaultPlaybackRate = 2;
    video.playbackRate = 2;
    const at = { x: 0.5, y: 0.5 };
    let to = at;
    let moved = -9;
    let due = 0;
    let last = 0;
    let time = 0;
    let seen = true;
    const tick = (now) => {
      due = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      time += dt;
      const rests = time - moved > 2.4;
      if (rests) to = { x: 0.5 + 0.36 * Math.sin(time * 0.42), y: 0.47 + 0.24 * Math.sin(time * 0.63 + 1) };
      const k = 1 - (rests ? 0.2 : 0.002) ** dt;
      at.x += (to.x - at.x) * k;
      at.y += (to.y - at.y) * k;
      video.style.translate = `${((0.5 - at.x) * 2.9).toFixed(3)}% ${((0.5 - at.y) * 4.2).toFixed(3)}%`;
    };
    const wake = () => {
      cancelAnimationFrame(due);
      if (!seen || document.hidden) return video.pause();
      video.play().catch(() => {});
      due = requestAnimationFrame(tick);
    };
    const move = (e) => {
      to = { x: e.clientX / innerWidth, y: e.clientY / innerHeight };
      moved = time;
    };
    const eye = new IntersectionObserver((all) => {
      seen = all.at(-1).isIntersecting;
      wake();
    });
    eye.observe(box.current);
    document.addEventListener('visibilitychange', wake);
    document.addEventListener('pointermove', move);
    return () => {
      cancelAnimationFrame(due);
      eye.disconnect();
      document.removeEventListener('visibilitychange', wake);
      document.removeEventListener('pointermove', move);
      video.pause();
    };
  }, []);

  return (
    <div className="huge" aria-hidden="true" ref={box}>
      <span><video ref={film} src={waves} poster={poster} muted loop playsInline preload="auto" /></span>
      {/* The page's color with the letters cut out. It reaches past the film on every side, or a thin line of it would show. */}
      <svg viewBox={`0 0 ${WIDE} ${HIGH}`} preserveAspectRatio="none">
        <mask id="huge-letters" maskUnits="userSpaceOnUse" x="-14" y="-14" width={WIDE + 28} height={HIGH + DIP + 28}>
          <rect x="-14" y="-14" width={WIDE + 28} height={HIGH + DIP + 28} fill="#fff" />
          {linesOf(shown.says).map(({ line, y, size }, i) => <text key={i} x="5" y={y} fontSize={size} textLength={WIDE - 13} lengthAdjust="spacingAndGlyphs">{line}</text>)}
        </mask>
        <rect x="-14" y="-14" width={WIDE + 28} height={HIGH + DIP + 28} mask="url(#huge-letters)" />
      </svg>
      <b ref={lid} />
    </div>
  );
}
