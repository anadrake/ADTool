import { DemoTag } from './demo.jsx';
import { useGlide } from './motion.jsx';
import { hide, Icon } from './ui.jsx';

/** The bar above an open project: Home, the open projects as tabs, and a new one. */
export function Nav({ tabs, current, onOpen, onClose, onHome }) {
  return (
    <nav className="nav" aria-label="Projects">
      <button type="button" className="round" aria-label="Home" title="Home, all your projects" onClick={onHome}><Icon name="home" size={17} weight={2} /></button>
      <ul ref={useGlide()}>
        {tabs.map((t) => (
          <li key={t.id} data-key={t.id} className={t.id === current ? 'current' : ''}>
            <button type="button" className="tab" title={t.name} aria-current={t.id === current ? 'page' : undefined} onClick={() => t.id !== current && onOpen(t.id)}>
              {t.picture ? <img key={t.picture} src={t.picture} alt="" onError={hide} /> : <i />}
              <span>{t.name}</span>
            </button>
            <button type="button" className="shut-tab" aria-label={`Close ${t.name}`} title="Close tab" onClick={() => onClose(t.id)}><Icon name="x" size={10} weight={2.6} /></button>
          </li>
        ))}
      </ul>
      <button type="button" className="round" aria-label="New project" title="New project" onClick={onHome}><Icon name="plus" size={16} weight={2.4} /></button>
      <DemoTag />
    </nav>
  );
}
