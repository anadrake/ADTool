import { useState } from 'react';
import { Presence, useRegroup } from './motion.jsx';
import { Icon, useDismiss } from './ui.jsx';

const COUNTS = [1, 2, 4, 8];
const SHAPES = ['1:1', '3:4', '4:3', '9:16', '16:9'];
const SIZES = ['1K', '2K', '4K'];
export const DEFAULT_SETTINGS = { model: 'google', count: 4, shape: '3:4', size: '1K' };
export const DEFAULT_VIDEO = { model: 'omni', count: 1, shape: '16:9', size: '720p', seconds: 5 };
const VIDEO_COUNTS = [1, 2, 4];

const counted = (thing) => (n) => `${n} ${thing}${n === 1 ? '' : 's'}`;
export const dollars = (n) => `$${n.toFixed(2)}`;

/** The bar at the bottom of the canvas. */
export function GenerateBar({ make, settings, models, usage, recipe, boxes, busy, problem, onChange, onConnect, onGenerate }) {
  const model = models.find((m) => m.id === settings.model);
  const video = make === 'video';
  const plural = counted(video ? 'video' : 'image');
  const inSeconds = (n) => (video ? `${n} sec` : '');
  const cost = video && model?.prices ? model.prices[settings.size] * settings.seconds * settings.count : null;
  const close = usage && usage.spent >= usage.limit * 0.75;
  return (
    <div className="generate">
      {(problem || recipe?.left > 0) && (
        <p className={problem ? 'note problem' : 'note'} role="status">
          {problem || `${model?.label} takes ${model?.maxReferences} images, so ${recipe.left} ${recipe.left === 1 ? 'image is' : 'images are'} left out.`}
        </p>
      )}
      <div className="controls" role="group" aria-label="Generate" ref={useRegroup()}>
        <Pick
          label="Model" wide
          shown={<span><b>{model?.label ?? 'Model'}</b><small className={close ? 'close' : ''} title={usage ? `${dollars(usage.spent)} of $${usage.limit} used this month` : undefined}>{!usage ? ' ' : cost ? `About ${dollars(cost)}` : `${dollars(usage.spent)} of $${usage.limit}`}</small></span>}
        >
          {(done) => models.map((m) => (
            <div key={m.id} className={`choice ${m.id === settings.model ? 'chosen' : ''}`}>
              <button type="button" disabled={!m.connected} aria-pressed={m.id === settings.model} onClick={() => { onChange({ model: m.id }); done(); }}>
                <i className={m.connected ? 'on' : ''} />
                <span><b>{m.label}</b><small>{m.prices ? `${m.connected ? '' : `Needs an ${m.service ?? 'API'} key, `}${dollars(m.prices[m.sizes[0]])} a second` : m.connected ? 'Connected, your key' : m.service ? `Needs an ${m.service} key` : 'Not connected'}</small></span>
                {m.id === settings.model && m.connected && <Icon name="check" size={17} weight={2.4} />}
              </button>
              {!m.connected && <button type="button" className="connect" onClick={() => { done(); onConnect(); }}>Connect</button>}
            </div>
          ))}
        </Pick>
        <Pick label={video ? 'Videos' : 'Images'} shown={plural(settings.count)} options={video ? VIDEO_COUNTS : COUNTS} name={plural} value={settings.count} onPick={(count) => onChange({ count })} />
        {video && <Pick label="Length" shown={inSeconds(settings.seconds)} options={model?.lengths ?? [5]} name={inSeconds} value={settings.seconds} onPick={(seconds) => onChange({ seconds })} />}
        <Pick label="Shape" shown={settings.shape} options={model?.shapes ?? SHAPES} value={settings.shape} onPick={(shape) => onChange({ shape })} />
        <Pick label="Size" shown={settings.size} options={model?.sizes ?? SIZES} value={settings.size} onPick={(size) => onChange({ size })} />
        <button type="button" className="accent" disabled={!recipe || busy} onClick={model?.connected ? onGenerate : onConnect}>
          {recipe ? <>Generate<i>{boxes}</i></> : boxes ? 'Add a prompt or image' : 'Add something first'}
        </button>
      </div>
    </div>
  );
}

function Pick({ label, shown, wide, options, name = String, value, onPick, children }) {
  const [open, setOpen] = useState(false);
  const box = useDismiss(open, () => setOpen(false));
  const done = () => setOpen(false);
  return (
    <div className="pick" ref={box}>
      <button type="button" aria-label={typeof shown === 'string' ? `${label}: ${shown}` : label} aria-expanded={open} onClick={() => setOpen(!open)}>
        {shown}<Icon name="down" size={14} weight={2.2} />
      </button>
      <Presence when={open}>
        <div className={`menu ${wide ? 'wide' : ''}`} role="group" aria-label={label}>
          {children ? children(done) : options.map((o) => (
            <button key={o} type="button" aria-pressed={o === value} onClick={() => { onPick(o); done(); }}>
              {label === 'Shape' && <em style={{ aspectRatio: o.replace(':', ' / ') }} />}{name(o)}
            </button>
          ))}
        </div>
      </Presence>
    </div>
  );
}
