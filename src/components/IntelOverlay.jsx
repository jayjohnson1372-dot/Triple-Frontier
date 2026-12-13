import Star from './Star.jsx';
import { paperCue } from '../audio.js';
import { useEffect, useRef, useState } from 'react';
import { D } from '../data.js';
import { S, stages, setOverlay, setTrainingStep, imm, picked, intelSummary } from '../engine.js';
import { CardImage } from './Card.jsx';
import EnemyPortrait from './EnemyPortrait.jsx';
import './intel.css';

/** Enemy dossier for the next operation, with an expandable full deck list. */
export default function IntelOverlay() {
  useEffect(() => paperCue(), []);
  const [expanded, setExpanded] = useState(false);
  const firstButton = useRef(null);
  const deckRef = useRef(null);
  useEffect(() => firstButton.current?.focus(), []);
  useEffect(() => {
    if (expanded) deckRef.current?.scrollIntoView({ block: 'nearest' });
  }, [expanded]);

  const v = stages[S.battle];
  if (!v) return null;
  const close = () => { if (['intel-hint', 'intel-viewed'].includes(S.trainingStep)) setTrainingStep('map-ready'); setOverlay('intel', false); };
  const launch = () => { const fromMap = S.phase === 'map' && picked === S.battle; close(); if (fromMap) imm('launch'); };
  const ids = [...new Set(v.d.filter((id) => D[id]))];
  const summary = intelSummary(v);
  const counts = { G: 0, F: 0, A: 0 };
  v.d.forEach((id) => D[id] && counts[D[id].t]++);

  return (
    <div className="modal" onClick={(ev) => ev.target === ev.currentTarget && close()}>
      <article className="dialog dossier enemy-dossier" role="dialog" aria-modal="true" aria-label="Enemy intelligence">
        <h1 className="intel-title">ENEMY INTELLIGENCE</h1>
        <div className="dossier-brief">
          <div className="intel-photo">
            <EnemyPortrait name={v.n} />
            <small>ENEMY DIVISION · FIELD REPORT</small>
          </div>
          <div className="dossier-copy">
            <h2>{v.n}</h2>
            <p className="intel-meta">{summary.boss ? 'HIGH COMMAND · ' : ''}{summary.type} · {Array.from({length: summary.rating}, (_, i) => <Star key={i} />)} · {summary.count} cards</p>
            <div className="force-counts">
              <span>GROUND <b>{counts.G}</b></span>
              <span>AIRCRAFT <b>{counts.F}</b></span>
              <span>ARMORED <b>{counts.A}</b></span>
            </div>
          </div>
        </div>
        {S.trainingStep === 'intel-hint' && <p className="intel-training-note"><b>INTELLIGENCE:</b> Inspect the enemy’s full deck before choosing your approach.</p>}
        <div className="dossier-actions">
          <button ref={firstButton} className="btn" onClick={() => { if (!expanded && S.trainingStep === 'intel-hint') setTrainingStep('intel-viewed'); setExpanded(!expanded); }}>
            {expanded ? 'Hide enemy deck' : 'View full enemy deck ▸'}
          </button>
          <button className="btn primary" onClick={launch}>Understood ▸</button>
        </div>
        <section className="dossier-deck" hidden={!expanded} ref={deckRef}>
          <h3>ENEMY ORDER OF BATTLE</h3>
          <div className="intel-grid">
            {ids.map((id) => (
              <div className="intel-unit" key={id}>
                <CardImage id={id} />
                <b>× {v.d.filter((x) => x === id).length} · {D[id].n}</b>
              </div>
            ))}
          </div>
        </section>
      </article>
    </div>
  );
}
