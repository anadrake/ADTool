import { EXAMPLES } from './api.js';
import './demo.css';

/** On the start screen: what this is, and searches that work. */
export function DemoNote({ onTry }) {
  return (
    <aside className="demo-note" aria-label="About this demo">
      <p><b>This is a demo.</b> Searches and results were saved ahead of time. Try one:</p>
      {EXAMPLES.map((name) => <button key={name} type="button" onClick={() => onTry(name)}>{name}</button>)}
    </aside>
  );
}

export const DemoTag = () => <small className="demo-tag" title="Searches and results were saved ahead of time">Demo, saved images</small>;
