import { useLayoutEffect, useRef, useState } from 'react';
import { hideLines, showLines } from './lines.js';

/**
 * Lies over an image or video while it is being made, and turns into it when it is there.
 * Something that was finished from the start shows nothing.
 */
export function Making({ status, children }) {
  const canvas = useRef(null);
  const frame = useRef(null);
  const [over, setOver] = useState(status !== 'working');
  const [plain, setPlain] = useState(false);
  useLayoutEffect(() => {
    if (over) return undefined;
    frame.current = showLines(canvas.current, 'working', () => setOver(true));
    if (!frame.current) setPlain(true);
    return () => hideLines(frame.current);
  }, [over]);
  useLayoutEffect(() => {
    if (frame.current) frame.current.state = status;
    else if (plain && status !== 'working') setOver(true);
  }, [status, plain]);
  if (over) return null;
  return <span className={`making ${plain ? 'plain' : ''}`} data-status={status}><canvas ref={canvas} aria-hidden="true" />{children}</span>;
}
