import Star from './Star.jsx';
import { useEffect, useRef } from 'react';
import { D, TYPE_NAMES } from '../data.js';
import { cardBack } from '../assets.js';
import { reducedMotion } from '../fx.js';
import { stampCue } from '../audio.js';
import { S, names, act, previewCard, visiblePower } from '../engine.js';
import { Card, CardImage } from './Card.jsx';

const TYPES = ['G', 'F', 'A'];
const copies = (id, deck = S.decks[0]) => deck.filter((x) => x === id).length;

/** The roster's unique cards in display order: by type, then supply cost, then name. */
export function rosterOrder(deck = S.decks[0]) {
  const ids = [...new Set(deck)].filter((id) => D[id]);
  return TYPES.flatMap((t) =>
    ids.filter((id) => D[id].t === t).sort((a, b) => D[a].c - D[b].c || D[a].n.localeCompare(D[b].n)),
  );
}

/** Totals, type mix, average cost and a supply-cost curve for the player's army. */
function ArmySummary() {
  const deck = S.decks[0].filter((id) => D[id]);
  const costs = Array.from({ length: 8 }, (_, c) => deck.filter((id) => Math.min(7, D[id].c) === c).length);
  const peak = Math.max(1, ...costs);
  const avg = deck.length ? deck.reduce((n, id) => n + D[id].c, 0) / deck.length : 0;
  return (
    <div className="army-summary">
      <div className="summary-total">
        <b>{deck.length}</b>
        <span>units</span>
      </div>
      <div className="summary-types">
        {TYPES.map((t) => (
          <span key={t} className={`type-chip type-${t}`}>
            {TYPE_NAMES[t]} <b>{deck.filter((id) => D[id].t === t).length}</b>
          </span>
        ))}
        <span className="summary-avg">Avg. supply <b>{avg.toFixed(1)}</b></span>
      </div>
      <div className="cost-curve" aria-label="Units by supply cost">
        {costs.map((n, c) => (
          <div key={c} className="cost-col" title={`${n} unit${n === 1 ? '' : 's'} costing ${c}${c === 7 ? '+' : ''}`}>
            <span className="cost-n">{n || ''}</span>
            <i style={{ height: `${(n / peak) * 100}%` }} />
            <span className="cost-c">{c}{c === 7 ? '+' : ''}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The player's army grouped by type, one entry per unit with a copy badge and a stack of
 * card edges behind duplicates. Used by the roster (click inspects) and the discharge
 * dialog (click removes one copy).
 */
function DeckGrid({ action }) {
  const deck = S.decks[0];
  const busy = useRef(false);
  const order = rosterOrder(deck);
  const fresh = S.phase === 'draft' ? S.rewardPicked : null;
  // Discharging stamps the card and tears it away before the unit is removed. Further
  // clicks are ignored until then, so a double click can't discharge two units.
  const pick = (ev, id) => {
    if (action !== 'remove-card' || reducedMotion()) return act(action, id);
    if (busy.current) return;
    busy.current = true;
    const holder = ev.currentTarget.closest('.deck-entry');
    holder.classList.add('discharging');
    setTimeout(stampCue, 120);
    setTimeout(() => {
      busy.current = false;
      holder.classList.remove('discharging');
      act(action, id);
    }, 900);
  };
  return (
    <div className="roster" style={{ '--card-back': `url('${cardBack}')` }}>
      {TYPES.map((t) => {
        const ids = order.filter((id) => D[id].t === t);
        if (!ids.length) return null;
        const total = ids.reduce((n, id) => n + copies(id, deck), 0);
        return (
          <section key={t} className={`roster-section type-${t}`}>
            <h3>{TYPE_NAMES[t]} <span>· {total}</span></h3>
            <div className="roster-grid">
              {ids.map((id) => {
                const n = copies(id, deck);
                return (
                  <div key={id} className={`deck-entry ${n > 1 ? 'stack-1' : ''} ${n > 2 ? 'stack-2' : ''}`}>
                    <div className="deck-card">
                      <Card id={id} onClick={(ev) => pick(ev, id)} />
                      {n > 1 && <span className="copy-badge">×{n}</span>}
                      {id === fresh && <span className="new-tag">NEW</span>}
                      {action === 'remove-card' && (
                        <span className="discharge-stamp" aria-hidden="true">DISCHARGED</span>
                      )}
                    </div>
                    <p className="deck-name">{D[id].n}</p>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Dialog frame; a click on the dark backdrop runs onBackdrop. */
function Dialog({ className = '', onBackdrop, children }) {
  return (
    <div className="modal" onClick={(ev) => ev.target === ev.currentTarget && onBackdrop?.()}>
      <div className={`dialog ${className}`}>{children}</div>
    </div>
  );
}

/** One card large, with its stats, and (from the roster) ‹ › to step through the army. */
function CardView({ id }) {
  const d = D[id];
  const order = S.viewDeck ? rosterOrder() : [];
  const at = order.indexOf(id);
  // Read the shown card at key time, so quick repeated presses each move one step.
  const step = (k) => {
    const i = order.indexOf(S.preview);
    if (i >= 0 && order.length > 1) act('preview', order[(i + k + order.length) % order.length]);
  };
  const keys = useRef();
  keys.current = (ev) => {
    if (ev.key === 'ArrowLeft') step(-1);
    else if (ev.key === 'ArrowRight') step(1);
  };
  useEffect(() => {
    const on = (ev) => keys.current(ev);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  const n = copies(id);
  return (
    <Dialog className="card-view" onBackdrop={() => act('close')}>
      {at >= 0 && order.length > 1 && (
        <button className="view-step prev" onClick={() => step(-1)} aria-label="Previous card">‹</button>
      )}
      <div className="card-view-body">
        <CardImage id={id} className="preview" currentPower={S.previewPower} />
        <div className="card-view-info">
          <small>{at >= 0 ? `Army roster · ${at + 1} of ${order.length}` : 'Unit dossier'}</small>
          <h2>{d.n}</h2>
          <span className={`type-chip type-${d.t}`}>{TYPE_NAMES[d.t]} unit</span>
          <div className="stat-boxes">
            <div><span>Supply</span><b>{d.c}</b></div>
            <div><span>Power</span><b>{S.previewPower ?? d.p}</b></div>
          </div>
          <p className="card-view-ability">{d.a || 'No special ability.'}</p>
          <p className="card-view-owned">{n ? <>In your army: <b>× {n}</b></> : 'Not in your army'}</p>
          <button className="btn" onClick={() => act('close')}>Close</button>
        </div>
      </div>
      {at >= 0 && order.length > 1 && (
        <button className="view-step next" onClick={() => step(1)} aria-label="Next card">›</button>
      )}
    </Dialog>
  );
}

/** The in-game dialog stack: discard piles, card preview, roster, choices, unit removal. */
export default function GameModal() {
  useEffect(() => {
    const on = (ev) => {
      if (ev.key !== 'Escape' || S.pending) return;
      if (S.preview || S.viewDeck || S.discardView !== undefined) act('close');
      else if (S.removing) act('cancel-remove');
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  if (S.discardView !== undefined && !S.preview) {
    const side = S.discardView;
    const pile = S.destroyed[side];
    return (
      <Dialog>
        <h2>{side ? 'ENEMY' : 'PLAYER'} DISCARD · {pile.length}</h2>
        <div className="hand">
          {pile.length
            ? pile.map((u) => <Card key={u.u} id={u.id} currentPower={D[u.id].p + (u.bonus || 0)} onClick={() => previewCard(u.id, D[u.id].p + (u.bonus || 0))} />)
            : 'Discard pile is empty.'}
        </div>
        <button className="btn" onClick={() => act('close')}>Close</button>
      </Dialog>
    );
  }
  if (S.preview) return <CardView key={S.preview} id={S.preview} />;
  if (S.viewDeck) {
    return (
      <Dialog className="roster-dialog" onBackdrop={() => act('close')}>
        <h2>YOUR ARMY</h2>
        <ArmySummary />
        <DeckGrid action="preview" />
        <button className="btn" onClick={() => act('close')}>Close</button>
      </Dialog>
    );
  }
  if (S.pending) {
    const p = S.pending;
    return (
      <Dialog>
        <small>Issue orders</small>
        <h2>{p.prompt}</h2>
        <div className="hand">
          {p.opts.map((v, i) =>
            typeof v === 'number' ? (
              <button key={i} className="btn choice" onClick={() => act('resolve', i)}>{names[v]}</button>
            ) : (
              <Card key={v.u} id={v.id} currentPower={visiblePower(v)} onClick={() => act('resolve', i)} />
            ),
          )}
        </div>
        {p.skip && <button className="btn" onClick={() => act('resolve', -1)}>Skip</button>}
      </Dialog>
    );
  }
  if (S.phase === 'draft' && S.removing) {
    return (
      <Dialog className="remove-dialog roster-dialog" onBackdrop={() => act('cancel-remove')}>
        <h2>REMOVE A UNIT</h2>
        <p><Star /> {S.stars} · Spend 3 stars to permanently discharge one copy.</p>
        <DeckGrid action="remove-card" />
        <button className="btn" onClick={() => act('cancel-remove')}>Cancel</button>
      </Dialog>
    );
  }
  return null;
}
