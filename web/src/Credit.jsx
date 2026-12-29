import { useState } from 'react';
import { accounts } from '../../src/accounts.js';
import { setCredit } from './api.js';
import { Icon } from './ui.jsx';

export const dollars = (n) => `$${n.toFixed(2)}`;
const some = (n) => dollars(Math.max(n, 0));
/** Such as "$0.35 left". Empty when it isn't known. */
export const leftText = (credit) => (Number.isFinite(credit?.left) ? `${some(credit.left)} left` : '');
/** Whether a service refused because of money, or has nothing left by its own count. */
export const isOut = (credit) => Boolean(credit && (credit.out || (credit.live && credit.left <= 0)));

/** Opens the page of a service where more can be bought. */
export function Refill({ account, capped, look }) {
  const { label, page, unit } = accounts[account];
  return <a className="refill" href={page} target="_blank" rel="noreferrer" title={`Opens ${label}’s billing page`}>{look ? `See It at ${label}` : capped ? 'Open Billing' : unit === 'searches' ? 'Add Searches' : 'Add Credits'}<Icon name="out" size={15} weight={2} /></a>;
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
export function Balance({ account, credit, onUsage, startOpen = false }) {
  const [editing, setEditing] = useState(startOpen);
  const [left, setLeft] = useState('');
  const [problem, setProblem] = useState('');
  if (!credit) return null;
  const known = Number.isFinite(credit.left);
  const edit = () => {
    setLeft(known ? Math.max(credit.left, 0).toFixed(2) : '');
    setProblem('');
    setEditing(!editing);
  };
  const amount = (text) => (text.trim() ? Number(text.replace(/[$\s]/g, '').replace(',', '.')) : null);
  const save = async (e) => {
    e.preventDefault();
    try {
      onUsage(await setCredit(account, { left: amount(left) }));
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
        <Refill account={account} capped={credit.capped} look={!known && !isOut(credit)} />
        {!credit.live && !startOpen && <button type="button" aria-expanded={editing} onClick={edit}>{known ? 'Update' : 'Set'}</button>}
      </div>
      {editing && !credit.live && (
        <form onSubmit={save}>
          <label>$<input autoFocus={!startOpen} inputMode="decimal" autoComplete="off" aria-label={`Dollars left at ${credit.label}`} placeholder="What’s left" value={left} onChange={(e) => setLeft(e.target.value)} /></label>
          <button>Save</button>
        </form>
      )}
      {problem && <p className="problem" role="alert">{problem}</p>}
    </div>
  );
}
