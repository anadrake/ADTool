import { useState } from 'react';
import { accounts } from '../../src/accounts.js';
import { setCredit } from './api.js';
import { Icon } from './ui.jsx';

export const dollars = (n) => `$${n.toFixed(2)}`;
const some = (n) => dollars(Math.max(n, 0));
/** Such as "$0.35 of $10.00 left". Empty when it isn't known. */
export const leftText = (credit) => (Number.isFinite(credit?.left) ? `${some(credit.left)} ${credit.total > 0 ? `of ${dollars(credit.total)} ` : ''}left` : '');
/** Whether a service refused because of money, or has nothing left by its own count. */
export const isOut = (credit) => Boolean(credit && (credit.out || (credit.live && credit.left <= 0)));

/** Opens the page of a service where more can be bought. */
export function Refill({ account, capped }) {
  const { label, page, unit } = accounts[account];
  return <a className="refill" href={page} target="_blank" rel="noreferrer" title={`Opens ${label}’s billing page`}>{capped ? 'Open Billing' : unit === 'searches' ? 'Add Searches' : 'Add Credits'}<Icon name="out" size={15} weight={2} /></a>;
}

/** Above the Generate bar: the service has no credit left, or probably not enough for this. */
export function CreditNote({ credit, account, cost, other, onSwitch }) {
  if (!credit) return null;
  if (isOut(credit)) {
    return (
      <div className="note out" role="status">
        <span><b>{credit.capped ? `You’ve reached your spending limit at ${credit.label}` : `You’re out of ${credit.label} credits`}</b> {credit.capped ? 'Raise the limit' : 'Add credits'}, then press Generate again.</span>
        <Refill account={account} capped={credit.capped} />
        {other && <button type="button" className="quiet" onClick={() => onSwitch(other.id)}>Use {other.label}</button>}
      </div>
    );
  }
  if (!cost || !Number.isFinite(credit.left) || cost <= credit.left) return null;
  return (
    <div className="note out" role="status">
      <span>This costs about {dollars(cost)}, and you have {credit.live ? '' : 'about '}{some(credit.left)} left at {credit.label}.</span>
      <Refill account={account} />
    </div>
  );
}

/** In Settings, under a connected service: what is left there. Most services don't tell an app, so then it is typed in. */
export function Balance({ account, credit, onUsage }) {
  const [editing, setEditing] = useState(false);
  const [left, setLeft] = useState('');
  const [total, setTotal] = useState('');
  const [problem, setProblem] = useState('');
  if (!credit) return null;
  const known = Number.isFinite(credit.left);
  const edit = () => {
    setLeft(known ? Math.max(credit.left, 0).toFixed(2) : '');
    setTotal(known ? credit.total.toFixed(2) : '');
    setProblem('');
    setEditing(!editing);
  };
  const amount = (text) => (text.trim() ? Number(text.replace(/[$\s]/g, '').replace(',', '.')) : null);
  const save = async (e) => {
    e.preventDefault();
    try {
      onUsage(await setCredit(account, { left: amount(left), total: amount(total) }));
      setEditing(false);
    } catch (err) {
      setProblem(err.message);
    }
  };
  return (
    <div className="balance">
      <div>
        <span>
          <b>{isOut(credit) ? (credit.capped ? 'Spending limit reached' : 'Out of credits') : known ? leftText(credit) : 'Credit left: not set'}</b>
          <small>{isOut(credit) ? (credit.capped ? `Raise it at ${credit.label}, then generate again` : credit.live ? 'Add some, then generate again' : 'After adding some, type in the new amount') : credit.live ? `As ${credit.label} reports it` : known ? 'Estimate, counted down by this app' : `${credit.label} doesn’t share it with apps. Type it in once`}</small>
        </span>
        <Refill account={account} capped={credit.capped} />
        {!credit.live && <button type="button" aria-expanded={editing} onClick={edit}>{known ? 'Update' : 'Set'}</button>}
      </div>
      {known && credit.total > 0 && <i className="meter" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.max(0, (100 * credit.left) / credit.total))}%` }} /></i>}
      {editing && !credit.live && (
        <form onSubmit={save}>
          <label>$<input autoFocus inputMode="decimal" autoComplete="off" aria-label={`Dollars left at ${credit.label}`} placeholder="Left" value={left} onChange={(e) => setLeft(e.target.value)} /></label>
          <span>of</span>
          <label>$<input inputMode="decimal" autoComplete="off" aria-label={`Dollars bought at ${credit.label}`} placeholder="Bought" value={total} onChange={(e) => setTotal(e.target.value)} /></label>
          <button>Save</button>
        </form>
      )}
      {problem && <p className="problem" role="alert">{problem}</p>}
    </div>
  );
}
