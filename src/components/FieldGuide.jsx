import { useEffect, useMemo, useRef, useState } from 'react';
import { D, TYPE_NAMES, enemyTiers, BASE_RECRUITS } from '../data.js';
import { S, setOverlay } from '../engine.js';
import { CardImage } from './Card.jsx';
import { enemyPlan } from '../enemyPlans.js';
import EnemyPortrait from './EnemyPortrait.jsx';

const enemies = enemyTiers.flatMap((tier, index) => tier.map((enemy) => ({ ...enemy, tier: index })));
const ranks = ['REGULAR', 'VETERAN', 'ELITE', 'HIGH COMMAND'];


export default function FieldGuide() {
  const [tab, setTab] = useState('units');
  const [query, setQuery] = useState('');
  const [unitId, setUnitId] = useState('infantry');
  const [unitType, setUnitType] = useState('G');
  const [enemyName, setEnemyName] = useState(() => enemies.find((e) => S.encountered.has(e.n))?.n || null);
  const closeRef = useRef(null);
  useEffect(() => closeRef.current?.focus(), []);
  const close = () => setOverlay('guide', false);
  const q = query.trim().toLowerCase();
  const units = useMemo(() => Object.values(D).filter((u) => u.t === unitType && (S.discovered.has(u.id) ? `${u.n} ${TYPE_NAMES[u.t]}` : 'unknown').toLowerCase().includes(q)).sort((a, b) => (BASE_RECRUITS.has(b.id) - BASE_RECRUITS.has(a.id)) || (S.discovered.has(b.id) - S.discovered.has(a.id)) || a.n.localeCompare(b.n)), [q, unitType]);
  const shownEnemies = useMemo(() => enemies.filter((e) => (S.encountered.has(e.n) ? `${e.n} ${ranks[e.tier]}` : '').toLowerCase().includes(q)).sort((a, b) => S.encountered.has(b.n) - S.encountered.has(a.n)), [q]);
  const unit = D[unitId];
  const enemy = enemies.find((v) => v.n === enemyName);
  const counts = enemy ? enemy.d.reduce((a, id) => (a[id] = (a[id] || 0) + 1, a), {}) : {};
  return <div className="modal guide-modal" onClick={(e) => e.target === e.currentTarget && close()}>
    <article className="dialog field-guide" role="dialog" aria-modal="true" aria-label="Field guide">
      <button ref={closeRef} className="guide-close" onClick={close} aria-label="Close field guide">✕</button>
      <div className="guide-tabs" role="tablist" aria-label="Field guide sections">
        <button role="tab" aria-selected={tab === 'units'} onClick={() => { setTab('units'); setQuery(''); }}>UNIT ENCYCLOPEDIA</button>
        <button role="tab" aria-selected={tab === 'enemies'} onClick={() => { setTab('enemies'); setQuery(''); }}>ENEMY DOSSIERS</button>
      </div>
      <div className="guide-book"><section className="guide-index" aria-label={tab === 'units' ? 'Unit index' : 'Enemy index'}>
        <label className="guide-search"><span>SEARCH THE FILES</span><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tab === 'units' ? 'Name or unit type' : 'Name or difficulty'} /></label>
        {tab === 'units' && <div className="guide-type-filters" aria-label="Filter units by type">{[['G', 'GROUND'], ['F', 'AIRCRAFT'], ['A', 'ARMORED']].map(([type, label]) => <button key={type} aria-pressed={unitType === type} onClick={() => { setUnitType(type); const first = Object.values(D).find((u) => u.t === type && S.discovered.has(u.id)); if (first) setUnitId(first.id); }}>{label}</button>)}</div>}
        <div className="guide-grid" key={tab}>
          {tab === 'units' ? units.map((u) => S.discovered.has(u.id) ? <button className={`guide-tile ${u.id === unitId ? 'selected' : ''}`} key={u.id} onClick={() => setUnitId(u.id)} aria-label={u.n} aria-pressed={u.id === unitId}><CardImage id={u.id} /></button> : <div className="guide-tile guide-unknown" key={u.id} aria-label="Undiscovered unit"><span aria-hidden="true">?</span></div>) : shownEnemies.map((e) => {
            return S.encountered.has(e.n) ? <button className={`guide-tile enemy-tile ${e.n === enemyName ? 'selected' : ''}`} key={e.n} onClick={() => setEnemyName(e.n)} aria-label={e.n} aria-pressed={e.n}><EnemyPortrait name={e.n} /><span>{e.n}</span><small>{ranks[e.tier]}</small></button> : <div className="guide-tile guide-unknown" key={e.n} aria-label="Undiscovered enemy"><span aria-hidden="true">?</span></div>;
          })}
          {!(tab === 'units' ? units.length : shownEnemies.length) && <p>No matching entries.</p>}
        </div>
      </section>
      <section className="guide-detail" aria-live="polite" key={tab === 'units' ? unitId : enemyName}>
        {tab === 'units' ? <><p className="guide-stamp">UNIT FILE · {TYPE_NAMES[unit.t].toUpperCase()}</p><div className="guide-detail-main"><div className="guide-card"><CardImage id={unit.id} /></div><div><h2>{unit.n}</h2><div className="guide-stats"><span>SUPPLY <b>{unit.c}</b></span><span>POWER <b>{unit.p}</b></span></div><h3>FIELD NOTES</h3><p>{unit.a || 'No special ability. Deploy this unit for its Power.'}</p></div></div></> : enemy ? <><p className="guide-stamp">{ranks[enemy.tier]} · {enemy.d.length} UNITS</p><div className="guide-detail-main enemy-detail-main"><div className="guide-card enemy-feature"><EnemyPortrait name={enemy.n} /></div><div><h2>{enemy.n}</h2><h3>GAME PLAN</h3><p>{enemyPlan(enemy)}</p><div className="guide-type-counts">{Object.entries(TYPE_NAMES).map(([t, name]) => <span key={t}>{name} <b>{enemy.d.filter((id) => D[id].t === t).length}</b></span>)}</div></div></div><div className="guide-roster"><h3>ORDER OF BATTLE</h3><div>{Object.entries(counts).map(([id, count]) => <button key={id} disabled={!S.discovered.has(id)} onClick={() => { setUnitId(id); setUnitType(D[id].t); setTab('units'); setQuery(''); }} title={`View ${D[id].n} unit file`}><b>×{count}</b> {D[id].n}</button>)}</div></div></> : <p className="guide-empty-detail">Encounter an enemy division to open its dossier.</p>}
      </section></div>
    </article>
  </div>;
}
