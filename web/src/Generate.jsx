import { useState } from 'react';
import { Balance, CreditNote, dollars, isOut, leftText } from './Credit.jsx';
import { Presence, useRegroup } from './motion.jsx';
import { Icon, useDismiss } from './ui.jsx';

const COUNTS = [1, 2, 4, 8];
const SHAPES = ['1:1', '3:4', '4:3', '9:16', '16:9'];
const SIZES = ['1K', '2K', '4K'];
export const DEFAULT_SETTINGS = { model: 'google', count: 4, shape: '3:4', size: '1K', variance: 'medium' };
export const DEFAULT_VIDEO = { model: 'omni', count: 1, shape: '16:9', size: '720p', seconds: 5, variance: 'medium' };
const VIDEO_COUNTS = [1, 2, 4];

const VARIANCES = { low: ['Low', 'Close to what you ask for'], medium: ['Medium', 'Small differences'], high: ['High', 'Each one a different take'] };

const counted = (thing) => (n) => `${n} ${thing}${n === 1 ? '' : 's'}`;

/** The bar at the bottom of the canvas. */
export function GenerateBar({ make, settings, models, usage, recipe, boxes, busy, problem, onChange, onConnect, onUsage, onGenerate }) {
  const model = models.find((m) => m.id === settings.model);
  const video = make === 'video';
  const plural = counted(video ? 'video' : 'image');
  const inSeconds = (n) => (video ? `${n} sec` : '');
  const cost = model?.costs ? model.costs[settings.size] * (video ? settings.seconds : 1) * settings.count : null;
  const creditOf = (m) => (m?.connected ? usage?.credit?.[m.account] : undefined);
  const credit = creditOf(model);
  const low = isOut(credit) || (Number.isFinite(credit?.left) && (credit.left < cost || credit.left < 1));
  // Another way to go on when this one is out of credit.
  const other = models.find((m) => m.connected && m.account !== model?.account && !isOut(creditOf(m)));
  return (
    <div className="generate">
      {(problem || recipe?.left > 0) && (
        <p className={problem ? 'note problem' : 'note'} role="status">
          {problem || `${model?.label} takes ${model?.maxReferences} images, so ${recipe.left} ${recipe.left === 1 ? 'image is' : 'images are'} left out.`}
        </p>
      )}
      <CreditNote credit={credit} account={model?.account} cost={cost} other={other} onSwitch={(id) => onChange({ model: id })} />
      <div className="controls" role="group" aria-label="Generate" ref={useRegroup()}>
        <Pick
          label="Model" wide
          shown={<span><b>{model?.label ?? 'Model'}</b><small className={low ? 'close' : ''} title={usage ? `This app spent ${dollars(usage.spent)} this month${credit?.live === false && credit.left !== null ? '. What is left is an estimate' : ''}` : undefined}>{!usage ? ' ' : isOut(credit) ? 'Out of credits' : leftText(credit) || (credit ? 'Set credit left' : 'Not connected')}</small></span>}
        >
          {(done) => <>{credit && !credit.live && credit.left === null && <div className="model"><Balance account={model.account} credit={credit} onUsage={onUsage} startOpen /></div>}{models.map((m) => (
            <div key={m.id} className={`choice ${m.id === settings.model ? 'chosen' : ''}`}>
              <button type="button" disabled={!m.connected} aria-pressed={m.id === settings.model} onClick={() => { onChange({ model: m.id }); done(); }}>
                <i className={m.connected ? 'on' : ''} />
                <span><b>{m.label}</b><small>{m.prices ? `${m.connected ? '' : `Needs an ${m.service ?? 'API'} key, `}${dollars(m.prices[m.sizes[0]])} a second` : m.connected ? (isOut(creditOf(m)) ? 'Out of credits' : leftText(creditOf(m)) || 'Connected, your key') : m.service ? `Needs an ${m.service} key` : 'Not connected'}</small></span>
                {m.id === settings.model && m.connected && <Icon name="check" size={17} weight={2.4} />}
              </button>
              {!m.connected && <button type="button" className="connect" onClick={() => { done(); onConnect(); }}>Connect</button>}
            </div>
          ))}
</>}
        </Pick>
        <Pick label={video ? 'Videos' : 'Images'} shown={cost ? <span><b>{plural(settings.count)}</b><small title="An estimate">{dollars(cost)}</small></span> : plural(settings.count)} options={video ? VIDEO_COUNTS : COUNTS} name={plural} value={settings.count} onPick={(count) => onChange({ count })} />
        <Pick
          label="Variance" shown={<span><b>{VARIANCES[settings.variance][0]}</b><small>Variance</small></span>} said={VARIANCES[settings.variance][0]}
          options={Object.keys(VARIANCES)} name={(v) => <span><b>{VARIANCES[v][0]}</b><small>{VARIANCES[v][1]}</small></span>} value={settings.variance} onPick={(variance) => onChange({ variance })}
        />
        <Pick
          label="Shape and size" said={[settings.shape, settings.size, inSeconds(settings.seconds)].filter(Boolean).join(', ')}
          shown={<span><b>{settings.shape}</b><small>{settings.size}{video && `, ${settings.seconds}s`}</small></span>}
        >
          {() => (
            <div className="format">
              <Row label="Shape" options={model?.shapes ?? SHAPES} value={settings.shape} onPick={(shape) => onChange({ shape })} />
              <Row label="Size" options={model?.sizes ?? SIZES} value={settings.size} onPick={(size) => onChange({ size })} />
              {video && <Row label="Length" options={model?.lengths ?? [5]} name={inSeconds} value={settings.seconds} onPick={(seconds) => onChange({ seconds })} />}
            </div>
          )}
        </Pick>
        <button type="button" className="accent" disabled={!recipe || busy} onClick={model?.connected ? onGenerate : onConnect}>
          {recipe ? <>Generate<i>{boxes}</i></> : boxes ? 'Add a prompt or image' : 'Add something first'}
        </button>
      </div>
    </div>
  );
}

function Pick({ label, shown, said = typeof shown === 'string' ? shown : '', wide, options, name = String, value, onPick, children }) {
  const [open, setOpen] = useState(false);
  const box = useDismiss(open, () => setOpen(false));
  const done = () => setOpen(false);
  return (
    <div className="pick" ref={box}>
      <button type="button" aria-label={said ? `${label}: ${said}` : label} aria-expanded={open} onClick={() => setOpen(!open)}>
        {shown}<Icon name="down" size={12} weight={2.4} />
      </button>
      <Presence when={open}>
        <div className={`menu ${wide ? 'wide' : ''}`} role="group" aria-label={label}>
          {children ? children(done) : options.map((o) => (
            <button key={o} type="button" aria-pressed={o === value} onClick={() => { onPick(o); done(); }}>
              {name(o)}
            </button>
          ))}
        </div>
      </Presence>
    </div>
  );
}

/** One line of choices in the menu for shape and size. The menu stays open, as more than one may change. */
function Row({ label, options, name = String, value, onPick }) {
  return (
    <div role="group" aria-label={label}>
      <small>{label}</small>
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={o === value} onClick={() => onPick(o)}>
          {label === 'Shape' && <em style={{ aspectRatio: o.replace(':', ' / ') }} />}{name(o)}
        </button>
      ))}
    </div>
  );
}
