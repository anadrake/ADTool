import { useEffect, useState } from 'react';
import { BACKUP, bringBackup, connectModel, getUsage, searchesLeft } from './api.js';
import { KEPT, saveBackup } from './ask.js';
import { Balance } from './Credit.jsx';
import { Presence, Thumb } from './motion.jsx';
import { Icon, useDismiss } from './ui.jsx';

const LOOKS = [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']];
const INTROS = [['default', 'Default'], ['letters', 'Big Letters']];

export function Settings({ look, onLook, intro, onIntro, open, onOpen, models, onModels, usage, onUsage }) {
  const box = useDismiss(open, () => onOpen(false));
  // What is left can change outside the app, so it is looked up whenever Settings opens.
  const [searches, setSearches] = useState({});
  useEffect(() => {
    if (!open) return;
    getUsage().then(onUsage, () => {});
    searchesLeft().then(setSearches, () => setSearches({}));
  }, [open, models, onUsage]);
  const number = (n) => n.toLocaleString('en-US');
  const leftAt = {
    serpapi: searches.left != null && `${number(searches.left)} ${searches.perMonth ? `of ${number(searches.perMonth)} ` : ''}searches left`,
    serper: searches.serper != null && `${number(searches.serper)} credits left`,
  };
  // Models that share one key are one row, and connect together.
  const rowOf = (m) => m.account ?? m.id;
  const update = (row, connected) => onModels((all) => all.map((m) => (rowOf(m) === row ? { ...m, connected } : m)));

  const list = (kind) => models.filter((m, i) => m.kind === kind && models.findIndex((x) => rowOf(x) === rowOf(m)) === i).map((m) => {
    const shared = m.service && { label: m.service, use: models.filter((x) => x.service === m.service).map((x) => x.label).join(', ') };
    return (
      <Model key={rowOf(m)} model={{ ...m, ...shared, left: leftAt[m.account] }} onChange={(connected) => update(rowOf(m), connected)}>
        {m.connected && <Balance account={m.account} credit={usage?.credit?.[m.account]} onUsage={onUsage} />}
      </Model>
    );
  });

  return (
    <div className="settings" ref={box}>
      <Presence when={open}>
        <section aria-label="Settings">
          <h2>Settings</h2>
          <h3>Appearance</h3>
          <div className="looks" role="group" aria-label="Appearance">
            <Thumb />
            {LOOKS.map(([id, label, icon]) => (
              <button key={id} type="button" aria-pressed={look === id} onClick={() => onLook(id)}><Icon name={icon} weight={2} />{label}</button>
            ))}
          </div>
          <h3>Fun</h3>
          <div className="looks" role="group" aria-label="Start page">
            <Thumb />
            {INTROS.map(([id, label]) => <button key={id} type="button" aria-pressed={intro === id} title={`The ${label.toLowerCase()} start page`} onClick={() => intro !== id && onIntro(id)}>{label}</button>)}
          </div>
          <h3>Models</h3>
          {list('image')}
          {models.some((m) => m.kind === 'search') && <h3>Search</h3>}
          {list('search')}
          <Backup />
          <small className="kept">{KEPT} <a href="https://anadrake.github.io/ADTool/privacy" target="_blank" rel="noreferrer">Privacy Policy</a></small>
        </section>
      </Presence>
      <button type="button" className="round" aria-label="Settings" aria-expanded={open} onClick={() => onOpen(!open)}><Icon name="settings" size={22} /></button>
    </div>
  );
}

const count = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`;

/** Saves all projects, results and the Library in one file, and adds them back from one. */
function Backup() {
  const [state, setState] = useState({});
  async function add(file) {
    if (!file) return;
    setState({ busy: true });
    try {
      const { projects, items, already } = await bringBackup(file);
      const added = [projects && count(projects, 'project'), items && count(items, 'Library item')].filter(Boolean).join(' and ');
      setState({ added: Boolean(added), text: added ? `Added ${added}.${already ? ' What was already here stayed as it was.' : ''}` : 'Everything in that backup is already here.' });
    } catch (err) {
      setState({ problem: err.message });
    }
  }
  return (
    <>
      <h3>Backup</h3>
      <div className="backup">
        <a href={BACKUP} download onClick={saveBackup} title="Every project, result and Library item in one file. Your keys are not in it">Save Backup</a>
        <label title="Adds what is missing here. Nothing is replaced">{state.busy ? 'Adding…' : 'Add from Backup'}<input type="file" accept=".zip,application/zip" disabled={state.busy} onChange={(e) => { add(e.target.files[0]); e.target.value = ''; }} /></label>
      </div>
      {state.text && <p role="status">{state.text}{state.added && <> <a href={import.meta.env.BASE_URL}>See Projects</a></>}</p>}
      {state.problem && <p className="problem" role="alert">{state.problem}</p>}
    </>
  );
}

function Model({ model, onChange, children }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [adding, setAdding] = useState(false);
  const page = model.keyPage;

  async function send(value) {
    setBusy(true);
    setProblem('');
    try {
      const { connected } = await connectModel(model.id, value);
      setKey('');
      setAdding(false);
      onChange(connected);
    } catch (err) {
      setProblem(err.message);
    }
    setBusy(false);
  }

  return (
    <div className="model">
      <div>
        <i className={model.connected ? 'on' : ''} />
        <span><b>{model.label}</b><small>{model.connected ? model.left || 'Connected, your key' : (model.use ?? 'Not connected')}</small></span>
        {model.connected
          ? <button type="button" disabled={busy} onClick={() => send('')}>Remove</button>
          : <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)}>Add Key</button>}
      </div>
      {adding && (
        <>
          <a href={page.url} target="_blank" rel="noreferrer">Get a Key from {page.name}<Icon name="out" size={16} /></a>
          <form onSubmit={(e) => { e.preventDefault(); send(key.trim()); }}>
            <input type="password" autoFocus autoComplete="off" aria-label={`${model.label} API key`} placeholder="Paste your key" value={key} onChange={(e) => setKey(e.target.value)} />
            <button disabled={busy || !key.trim()}>{busy ? 'Checking…' : 'Connect'}</button>
          </form>
        </>
      )}
      {problem && <p className="problem" role="alert">{problem}</p>}
      {children}
    </div>
  );
}
