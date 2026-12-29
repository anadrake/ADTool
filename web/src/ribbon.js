import { isCalm } from './motion.jsx';

/**
 * Moves what lies behind the start screen: the ribbon floats and leans away from the pointer, and the big word goes the other way.
 * Scrolling down covers them with a veil, so the projects stand out. Returns a function that stops it.
 * To put another ribbon here, replace ribbon.webp, or the picture in Start.jsx.
 */
export function moveRibbon(page) {
  const [word, ribbon, veil] = ['.behind', '.ribbon', '.veil'].map((name) => page.querySelector(name));
  const calm = isCalm();
  const aim = { x: 0, y: 0 };
  const at = { x: 0, y: 0 };
  let frame = 0;
  let last = 0;
  let time = 0;

  function draw(now) {
    frame = 0;
    const down = page.scrollTop;
    const step = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    time += step;
    const near = 1 - 0.02 ** step;
    at.x += (aim.x - at.x) * near;
    at.y += (aim.y - at.y) * near;
    const covered = Math.min(1, down / 520);
    veil.style.opacity = covered;
    word.style.opacity = Math.max(0, 1 - down / 380);
    word.style.transform = `translate(${at.x * 30}px, ${at.y * 14 - down * 0.55}px)`;
    ribbon.style.transform = `translate(${at.x * -50}px, ${at.y * -28 + Math.sin(time * 0.7) * 9 - Math.min(down, 520) * 0.25}px) rotate(${Math.sin(time * 0.45) * 0.7}deg)`;
    // Under the full veil it hardly shows, so it rests there.
    if (!calm && covered < 1) wake();
    else last = 0;
  }
  function wake() {
    frame ||= requestAnimationFrame(draw);
  }
  const point = (e) => {
    aim.x = e.clientX / innerWidth - 0.5;
    aim.y = e.clientY / innerHeight - 0.5;
  };
  if (!calm) page.addEventListener('pointermove', point);
  page.addEventListener('scroll', wake, { passive: true });
  wake();
  return () => {
    cancelAnimationFrame(frame);
    page.removeEventListener('pointermove', point);
    page.removeEventListener('scroll', wake);
  };
}
