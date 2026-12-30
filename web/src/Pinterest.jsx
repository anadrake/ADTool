import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import * as api from './api.js';
import { LibraryContext } from './Library.jsx';
import { useGlide } from './motion.jsx';
import { intoColumns, useColumns } from './SearchPanel.jsx';
import { carry, hide, Icon, Picture, RemoveButton } from './ui.jsx';

/** Your Pinterest boards. They are asked for again each time, because Pinterest doesn't want copies kept. */
export function usePinterest() {
  const [state, setState] = useState({ on: false, boards: [] });
  const reload = useCallback(async () => {
    const next = await api.listPinterest();
    setState(next);
    return next;
  }, []);
  useEffect(() => {
    reload().catch(() => {});
  }, [reload]);
  return { ...state, reload };
}

export function Boards({ boards, onOpen, onUnlink }) {
  return (
    <ul className="shelf of-boards" ref={useGlide(':scope > [data-key]')}>
      {boards.map((b) => (
        <li key={b.id} data-key={b.id}>
          <button type="button" title={b.problem ?? `Open ${b.name}`} onClick={() => onOpen(b)}>
            <span className={`cover n${b.pictures.length}`}>{b.pictures.map((src) => <img key={src} src={src} alt="" draggable={false} onError={hide} />)}</span>
            <b>{b.name}</b>
            <small>{b.problem ? 'Not opening right now' : b.count !== null ? `${b.count.toLocaleString('en-US')} pin${b.count === 1 ? '' : 's'}${b.secret ? ', secret' : ''}` : b.link ? 'Newest pins' : 'From every board'}</small>
          </button>
          {b.link && onUnlink && <RemoveButton label={`Unlink ${b.name}`} size={11} onClick={() => onUnlink(b)} />}
        </li>
      ))}
    </ul>
  );
}

/** The Pinterest tab: the boards, one open board, and the ways to link more. */
export function Pinterest({ board, onBoard, pins, onPick }) {
  const { pinterest } = useContext(LibraryContext);
  const [gone, setGone] = useState(null);
  const [problem, setProblem] = useState('');
  const { reload } = pinterest;
  // What changed at Pinterest shows up when the tab opens.
  useEffect(() => {
    reload().catch(() => {});
  }, [reload]);

  if (board) return <Board key={board.id} board={board} onBack={() => onBoard(null)} pins={pins} onPick={onPick} />;
  const attempt = async (job) => {
    setProblem('');
    try {
      await job();
      await reload();
    } catch (err) {
      setProblem(err.message);
    }
  };
  const unlink = (b) => attempt(async () => {
    await api.unlinkBoard(b.id);
    setGone(b);
  });
  return (
    <section className="pinterest" aria-label="Pinterest">
      {(problem || pinterest.problem) && <p className="problem" role="alert">{problem || pinterest.problem}</p>}
      {pinterest.boards.length > 0 && <Boards boards={pinterest.boards} onOpen={onBoard} onUnlink={unlink} />}
      {pinterest.links && <LinkForm onLinked={reload} />}
      <Account state={pinterest} onChange={reload} onDisconnect={() => attempt(api.disconnectPinterest)} />
      {gone && (
        <p key={gone.id} className="toast gone" role="status" onAnimationEnd={(e) => e.animationName === 'fade-away' && setGone(null)}>
          Unlinked {gone.name}<button type="button" onClick={() => { attempt(() => api.linkBoard(gone.link)); setGone(null); }}>Undo</button>
        </p>
      )}
    </section>
  );
}

function LinkForm({ onLinked }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function send(e) {
    e.preventDefault();
    setBusy(true);
    setProblem('');
    try {
      await api.linkBoard(url);
      await onLinked();
      setUrl('');
    } catch (err) {
      setProblem(err.message);
    }
    setBusy(false);
  }
  return (
    <div className="model">
      <h3>Link a public board</h3>
      <form onSubmit={send}>
        <input type="text" autoComplete="off" spellCheck={false} aria-label="Link to a Pinterest board" placeholder="Paste a board link" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button disabled={busy || !url.trim()}>{busy ? 'Linking…' : 'Link Board'}</button>
      </form>
      {problem ? <p className="problem" role="alert">{problem}</p> : <small>Shows the newest 25 pins. Your profile link works too.</small>}
    </div>
  );
}

function Account({ state, onChange, onDisconnect }) {
  const [adding, setAdding] = useState(false);
  const [id, setId] = useState(state.appId ?? '');
  const [secret, setSecret] = useState('');
  const [page, setPage] = useState(''); // Pinterest's page, while it is waiting for you
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  // The answer goes from Pinterest to the app, so this looks now and then whether it is there.
  useEffect(() => {
    if (!page) return undefined;
    const timer = setInterval(async () => {
      const next = await onChange().catch(() => null);
      if (next && !next.waiting) {
        setPage('');
        if (next.account) setAdding(false);
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [page, onChange]);

  async function connect(e) {
    e.preventDefault();
    setBusy(true);
    setProblem('');
    try {
      const { url } = await api.connectPinterest({ id, secret });
      setSecret('');
      setPage(url);
      window.open(url, '_blank', 'noreferrer');
    } catch (err) {
      setProblem(err.message);
    }
    setBusy(false);
  }

  return (
    <div className="model">
      <h3>Your account</h3>
      <div>
        <i className={state.account ? 'on' : ''} />
        <span><b>{state.account ?? 'All boards and all pins'}</b><small>{state.account ? 'Connected' : 'Secret boards too. Needs a business account'}</small></span>
        {state.account
          ? <button type="button" onClick={onDisconnect}>Disconnect</button>
          : <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)}>Connect</button>}
      </div>
      {adding && !state.account && (page ? (
        <>
          <p role="status">Allow AD Tool on the Pinterest page that just opened. Your boards show up here right after.</p>
          <a href={page} target="_blank" rel="noreferrer">Open Pinterest Again<Icon name="out" size={16} /></a>
        </>
      ) : (
        <>
          <ol>
            <li>Make an app at Pinterest. They look at it before you get its keys.</li>
            <li>Add this as its redirect link: <code>{state.returnTo}</code></li>
            <li>Paste its app ID and secret key here. They stay on this computer.</li>
          </ol>
          <a href="https://developers.pinterest.com/apps/" target="_blank" rel="noreferrer">Go to Pinterest Apps<Icon name="out" size={16} /></a>
          <form className="two" onSubmit={connect}>
            <input type="text" inputMode="numeric" autoComplete="off" aria-label="App ID" placeholder="App ID" value={id} onChange={(e) => setId(e.target.value)} />
            <input type="password" autoComplete="off" aria-label="App secret key" placeholder="Secret key" value={secret} onChange={(e) => setSecret(e.target.value)} />
            <button disabled={busy || !id.trim() || !secret.trim()}>{busy ? 'Checking…' : 'Connect'}</button>
          </form>
        </>
      ))}
      {problem && <p className="problem" role="alert">{problem}</p>}
    </div>
  );
}

function Board({ board, onBack, pins, onPick }) {
  const [shown, setShown] = useState([]);
  const [after, setAfter] = useState(null);
  const [busy, setBusy] = useState(true);
  const [problem, setProblem] = useState('');
  const feed = useRef(null);
  const end = useRef(null);
  const columns = useColumns(feed, 1);

  const load = useCallback(async (from) => {
    setBusy(true);
    setProblem('');
    try {
      const next = await api.openBoard(board.id, from);
      setShown((all) => {
        const seen = new Set(from ? all.map((i) => i.id) : []);
        return [...(from ? all : []), ...next.pins.filter((i) => !seen.has(i.id) && seen.add(i.id))];
      });
      setAfter(next.after);
    } catch (err) {
      setProblem(err.message);
    }
    setBusy(false);
  }, [board.id]);
  useEffect(() => {
    load();
  }, [load]);

  // The next pins come by themselves near the end of the page.
  useEffect(() => {
    if (!after || busy || problem) return undefined;
    const watch = new IntersectionObserver(([e]) => e.isIntersecting && load(after), { rootMargin: '600px' });
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [after, busy, problem, load]);

  return (
    <section className="board" aria-label={board.name} ref={feed}>
      <header>
        <button type="button" className="round" aria-label="All boards" title="All boards" onClick={onBack}><Icon name="left" size={16} weight={2.4} /></button>
        <h3>{board.name}</h3>
        {board.link && <a href={board.link} target="_blank" rel="noreferrer">Pinterest<Icon name="out" size={14} /></a>}
      </header>
      <div className="masonry">
        {columns > 0 && intoColumns(shown, columns).map((column, i) => (
          <div key={i}>{column.map((pin) => <Pin key={pin.id} pin={pin} pins={pins} onPick={onPick} />)}</div>
        ))}
      </div>
      <p className="nothing" role="status">{busy ? 'Loading pins…' : !problem && !shown.length ? 'There are no pins on this board yet.' : board.link && !problem && shown.length >= 25 ? 'These are the newest pins. Pinterest shows the rest once your account is connected.' : ''}</p>
      {problem && <p className="problem" role="alert">{problem} <button type="button" onClick={() => load(after)}>Try Again</button></p>}
      <div ref={end} />
    </section>
  );
}

function Pin({ pin, pins, onPick }) {
  const added = Boolean(pins?.has(pin.id));
  const label = added ? 'Take off the canvas' : pins ? 'Add to the canvas, or drag it there' : 'Start a project with it';
  return (
    <div className={`tile ${added ? 'added' : ''}`} data-key={pin.id} draggable onDragStart={(e) => carry(e, pin)}>
      <button type="button" className="open" title={label} aria-label={`${label}: ${pin.title}`} aria-pressed={pins ? added : undefined} onClick={() => (pins ? pins.toggle(pin) : onPick({ images: [pin] }))}>
        <Picture image={pin} loading="lazy" style={pin.width && pin.height ? { aspectRatio: `${pin.width} / ${pin.height}` } : undefined} />
      </button>
      <span className="round add" aria-hidden="true"><Icon name="plus" weight={2.4} /></span>
      <a className="source" href={pin.pageUrl} target="_blank" rel="noreferrer" title="Open on Pinterest" aria-label={`Open ${pin.title} on Pinterest`}><Icon name="out" size={14} weight={2.2} /></a>
    </div>
  );
}
