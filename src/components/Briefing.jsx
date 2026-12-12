import { useEffect } from 'react';
import { paperCue } from '../audio.js';
import Typewriter from './Typewriter.jsx';
import { opNames, mapIndex } from '../data.js';
import { S, stages, picked, imm } from '../engine.js';
import HqBar from './HqBar.jsx';
import IntelSummary from './IntelSummary.jsx';

function Emblem({ name }) {
  if (name.includes('Aerial') || name.includes('Sky')) return <span className="insignia air">✦</span>;
  if (name.includes('Armored') || name.includes('Steel')) return <span className="insignia armor">▰</span>;
  return <span className="insignia">✚</span>;
}

export default function Briefing() {
  const v = stages.find((x) => x.mapId === picked);
  useEffect(() => {
    const t = setTimeout(paperCue, 120);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="hqscreen">
      <HqBar title="Operations briefing" />
      <div className="scene">
        <article className="paper briefpaper">
          <span className="stamp">TOP SECRET</span>
          <h3>FIELD ORDER NO. {String(S.battle + 1).padStart(2, '0')}</h3>
          <h2>{opNames[mapIndex(picked)]}</h2>
          <p>
            <Emblem name={v.n} /> &nbsp; Enemy intelligence: <b>{v.n}</b> · {v.d.length} units
          </p>
          <p>
            <Typewriter
              delay={700}
              text="Secure at least two of the three fronts over seven rounds. Every captured front earns one campaign star. Maintain your forces and prepare for the next operation."
            />
          </p>
          <p>
            <b>Available forces:</b> {S.decks[0].length} cards &nbsp; | &nbsp; <b>Reserve stars:</b> {S.stars}
          </p>
          <IntelSummary stage={v} />{' '}
          <button className="btn" onClick={() => imm('intel')}>View Enemy Deck</button>{' '}
          <button className="btn" onClick={() => imm('map')}>Return to map</button>{' '}
          <button className="btn primary" onClick={() => imm('launch')}>Execute mission orders ▸</button>
        </article>
      </div>
    </div>
  );
}
