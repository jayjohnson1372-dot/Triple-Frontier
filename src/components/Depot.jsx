import Star from './Star.jsx';
import { useEffect, useRef, useState } from 'react';
import { depotArt } from '../assets.js';
import { D, TYPE_NAMES } from '../data.js';
import { S, stages, act, imm, intelSummary } from '../engine.js';
import { Card, CardBack } from './Card.jsx';
import { flyToTarget, sweepAway } from '../fx.js';
import { paperCue, stampCue, crateCue } from '../audio.js';
import GameModal from './GameModal.jsx';
import HqBar from './HqBar.jsx';
import Ticker from './Ticker.jsx';

const TYPES = ['G', 'F', 'A'];

/** Whether a card's ability names the given enemy unit type (e.g. "enemy Aircraft Unit"). */
const counters = (id, type) => !!type && new RegExp(`enemy ${TYPE_NAMES[type]} Unit`, 'i').test(D[id]?.a || '');

/** The army's Ground / Aircraft / Armored mix and the next enemy's force type. */
function ArmySlip({ nextStage, nextType }) {
  const deck = S.decks[0];
  const counts = TYPES.map((t) => deck.filter((id) => D[id]?.t === t).length);
  return (
    <div className="army-slip">
      <b className="army-slip-title">YOUR ARMY · <Ticker value={deck.length} /></b>
      {TYPES.map((t, i) => (
        <div className={`army-row type-${t}`} key={t}>
          <span>{TYPE_NAMES[t]}</span>
          <i><em style={{ width: `${deck.length ? (counts[i] / deck.length) * 100 : 0}%` }} /></i>
          <b><Ticker value={counts[i]} /></b>
        </div>
      ))}
      {nextStage && (
        <p className="army-next">
          Next: <b>{nextStage.n}</b>
          <br />
          {TYPE_NAMES[nextType]} forces
        </p>
      )}
    </div>
  );
}

export default function Depot() {
  const rerollCost = S.rerolls + 1;
  const recruitCost = S.purchases || 0;
  const canDischarge = S.stars >= 3 && S.decks[0].length > 1;
  const nextStage = stages[S.battle];
  const nextType = nextStage ? { Ground: 'G', Aircraft: 'F', Armored: 'A' }[intelSummary(nextStage).type] : null;

  // The crates dealt for this requisition, in order. A recruited card leaves an empty,
  // stamped crate in its place so the others don't slide around.
  const lineup = useRef({ rerolls: -1, ids: [] });
  if (lineup.current.rerolls !== S.rerolls) lineup.current = { rerolls: S.rerolls, ids: [...S.offers] };
  const crates = lineup.current.ids;

  // The depot cards are large enough to read, so a click selects one instead of opening
  // the inspect view. Selection is per requisition: a reroll deals a fresh, unselected set.
  const [selected, setSelected] = useState(null);
  const selKey = selected && selected.rerolls === S.rerolls && S.offers.includes(selected.id) ? selected.id : null;
  const toggle = (id) => setSelected(selKey === id ? null : { id, rerolls: S.rerolls });

  const recruit = (id) => {
    if (!S.offers.includes(id) || S.stars < recruitCost) return;
    const crate = document.querySelector(`.depot .crate[data-id="${id}"] .crate-card`);
    if (crate) flyToTarget(crate, document.querySelector('.depot .roster-button'));
    stampCue();
    setSelected(null);
    act('draft', id);
  };
  const reroll = () => {
    if (S.stars < rerollCost) return;
    sweepAway([...document.querySelectorAll('.depot .crate:not(.taken) .crate-card')]);
    paperCue();
    setSelected(null);
    act('reroll');
  };

  // A knock as each crate of a fresh requisition lands (matches the crateDeal timing).
  useEffect(() => {
    const timers = crates.map((_, i) => setTimeout(crateCue, 260 + i * 140));
    return () => timers.forEach(clearTimeout);
  }, [S.rerolls]);

  // Keys: 1/2/3 pick a crate, Enter recruits it, R rerolls, Esc clears the selection.
  const keys = useRef();
  keys.current = (ev) => {
    if (S.preview || S.viewDeck || S.removing || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const n = Number(ev.key);
    if (n >= 1 && n <= crates.length && S.offers.includes(crates[n - 1])) toggle(crates[n - 1]);
    else if (ev.key === 'Enter' && selKey) recruit(selKey);
    else if (ev.key === 'r' || ev.key === 'R') reroll();
    else if (ev.key === 'Escape') setSelected(null);
    else return;
    ev.preventDefault();
  };
  useEffect(() => {
    const on = (ev) => keys.current(ev);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const sel = selKey && D[selKey];
  const owned = sel ? S.decks[0].filter((x) => x === selKey).length : 0;
  return (
    <div className="hqscreen">
      <HqBar title="Field Supply Depot · Quartermaster" />
      <section className="depot" style={{ '--depot-art': `url('${depotArt}')` }}>

        <h2>FIELD SUPPLY DEPOT</h2>
        <p className="star"><Star /><b>{S.stars}</b></p>
        <div className="depot-floor">
          <button
            className="reroll-control"
            onClick={reroll}
            disabled={S.stars < rerollCost}
            title={S.stars < rerollCost ? `Need ${rerollCost} stars` : 'Deal three new offers (R)'}
          >
            <span className="reroll-icon">⟳</span>
            <b>REROLL</b>
            <span className="cost-stars"><Star /> {rerollCost}</span>
          </button>
          <div className="hand">
            {crates.length ? (
              crates.map((id, i) =>
                S.offers.includes(id) ? (
                  // Keyed by reroll count too, so a fresh requisition is dealt in again.
                  <div
                    className={`crate ${selKey === id ? 'selected' : ''}`}
                    key={`${S.rerolls}-${id}`}
                    data-id={id}
                    style={{ '--deal': i }}
                  >
                    <span className="recruit-cost" aria-label={`Recruit cost ${recruitCost} stars`}><Star /> {recruitCost}</span>
                    {counters(id, nextType) && (
                      <span className="crate-ribbon">✦ Good vs {TYPE_NAMES[nextType]}</span>
                    )}
                    <div className="crate-card">
                      <Card
                        id={id}
                        className={selKey === id ? 'selected' : ''}
                        onClick={() => recruit(id)}
                        onContextMenu={(ev) => {
                          ev.preventDefault();
                          act('preview', id);
                        }}
                      />
                      <div className="crate-back" aria-hidden="true"><CardBack /></div>
                    </div>
                  </div>
                ) : (
                  <div className="crate taken" key={`${S.rerolls}-${id}`} style={{ '--deal': i }}>
                    <div className="crate-card">
                      <div className="card taken-back"><CardBack /></div>
                      <span className="taken-stamp">REQUISITIONED</span>
                    </div>
                    <div className="taken-name">{D[id]?.n} · sent to the front</div>
                  </div>
                ),
              )
            ) : (
              <p>Crates empty. Requisition fresh supplies or return to HQ.</p>
            )}
          </div>
          <div className="depot-side">
            <ArmySlip nextStage={nextStage} nextType={nextType} />
          <button
            className="discharge-card"
            onClick={() => act('remove-open')}
            disabled={!canDischarge}
            title={canDischarge ? undefined : S.decks[0].length > 1 ? 'Need 3 stars' : 'Your army needs at least one unit'}
            aria-label="Discharge a unit for three stars"
          >
            <span>DISCHARGE</span>
            <svg viewBox="0 0 100 115" aria-hidden="true">
              <path
                fill="#302e24"
                d="M26 43Q25 17 50 14Q75 17 74 43L80 47H68L65 62L58 68L58 77Q83 82 89 109H11Q17 82 42 77V68L35 62L32 47H20Z"
              />
              <path d="M20 26L80 92M80 26L20 92" stroke="#a12e24" strokeWidth="11" strokeLinecap="square" />
            </svg>
            <b>REMOVE UNIT</b>
            <span className="cost-stars"><Star /><Star /><Star /></span>
          </button>
          </div>
        </div>
        <div className="shop-actions">
          <button className="btn roster-button" onClick={() => act('deck')}>Army roster · {S.decks[0].length}</button>
          <button className="btn primary" onClick={() => act('continue')}>Return to campaign map ▸</button>
        </div>

      </section>
      {(S.preview || S.viewDeck || S.removing) && <GameModal />}
    </div>
  );
}
