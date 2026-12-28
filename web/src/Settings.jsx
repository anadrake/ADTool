import { useState } from 'react';
import { BACKUP, bringBackup, connectModel, setLimit } from './api.js';
import { KEPT, saveBackup } from './ask.js';
import { Presence, Thumb } from './motion.jsx';
import { Icon, useDismiss } from './ui.jsx';

const STEP = 5;
const LOOKS = [['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']];

export function Settings({ look, onLook, open, onOpen, models, onModels, usage, onUsage }) {
  const box = useDismiss(open, () => onOpen(false));
  const limitTo = (limit) => setLimit(limit).then(onUsage, () => {});
  // Models that share one key are one row, and connect together.
  const rowOf = (m) => m.service ?? m.id;
  const update = (row, connected) => onModels((all) => all.map((m) => (rowOf(m) === row ? { ...m, connected } : m)));

  const list = (kind) => models.filter((m, i) => m.kind === kind && models.findIndex((x) => rowOf(x) === rowOf(m)) === i).map((m) => {
    const shared = m.service && { label: m.service, use: models.filter((x) => x.service === m.service).map((x) => x.label).join(', ') };
    return <Model key={rowOf(m)} model={{ ...m, ...shared }} onChange={(connected) => update(rowOf(m), connected)} />;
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
          <h3>Models</h3>
          {list('image')}
          {usage && (
            <div className="limit" role="group" aria-label="Monthly limit">
              <b>Monthly limit</b>
              <button type="button" className="round" aria-label="Lower the limit" disabled={usage.limit < STEP} onClick={() => limitTo(usage.limit - STEP)}>−</button>
              <output>${usage.limit}</output>
              <button type="button" className="round" aria-label="Raise the limit" onClick={() => limitTo(usage.limit + STEP)}>+</button>
            </div>
          )}
          {models.some((m) => m.kind === 'search') && <h3>Search</h3>}
          {list('search')}
          <Backup />
          <small className="kept">{KEPT}</small>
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

function Model({ model, onChange }) {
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
        <span><b>{model.label}</b><small>{model.connected ? 'Connected, your key' : (model.use ?? 'Not connected')}</small></span>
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
    </div>
  );
}
