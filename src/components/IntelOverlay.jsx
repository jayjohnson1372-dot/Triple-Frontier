import { paperCue } from '../audio.js';
import { useEffect, useRef, useState } from 'react';
import { D } from '../data.js';
import { S, stages, setOverlay, setTrainingStep } from '../engine.js';
import { CardImage } from './Card.jsx';
import EnemyPortrait from './EnemyPortrait.jsx';
import IntelSummary from './IntelSummary.jsx';
import { enemyPlan } from '../enemyPlans.js';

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
  const ids = [...new Set(v.d.filter((id) => D[id]))];
  const counts = { G: 0, F: 0, A: 0 };
  v.d.forEach((id) => D[id] && counts[D[id].t]++);

  return (
    <div className="modal" onClick={(ev) => ev.target === ev.currentTarget && close()}>
      <article className="dialog dossier enemy-dossier" role="dialog" aria-modal="true" aria-label="Enemy intelligence">
        <div className="dossier-banner">ENEMY INTELLIGENCE</div>
        <div className="dossier-brief">
          <div className="intel-photo">
            <EnemyPortrait name={v.n} />
            <small>ENEMY DIVISION · FIELD REPORT</small>
          </div>
          <div className="dossier-copy">
            <p className="dossier-kicker">RESTRICTED · FIELD ORDER {String(S.battle + 1).padStart(2, '0')}</p>
            <h2>{v.n}</h2>
            <IntelSummary stage={v} />
            <div className="force-counts">
              <span>GROUND <b>{counts.G}</b></span>
              <span>AIRCRAFT <b>{counts.F}</b></span>
              <span>ARMORED <b>{counts.A}</b></span>
            </div>
            <p><b>GAME PLAN:</b> {enemyPlan(v)}</p>
          </div>
        </div>
        {S.trainingStep === 'intel-hint' && <p className="intel-training-note"><b>INTELLIGENCE:</b> Inspect the enemy’s full deck before choosing your approach.</p>}
        <div className="dossier-actions">
          <button ref={firstButton} className="btn" onClick={() => { if (!expanded && S.trainingStep === 'intel-hint') setTrainingStep('intel-viewed'); setExpanded(!expanded); }}>
            {expanded ? 'Hide enemy deck' : 'View full enemy deck ▸'}
          </button>
          <button className="btn primary" onClick={close}>Understood ▸</button>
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
