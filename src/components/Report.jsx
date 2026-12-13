import Star from './Star.jsx';
import { useEffect, useRef, useState } from 'react';
import { paperCue, soundCue } from '../audio.js';
import { reducedMotion } from '../fx.js';
import { S, names, total, imm, setOverlay, ui } from '../engine.js';
import HqBar from './HqBar.jsx';
import frontlineVictory from '../assets/img/newspapers/frontline-victory.png';
import frontlineDefeat from '../assets/img/newspapers/frontline-defeat.png';
import dispatchVictory from '../assets/img/newspapers/dispatch-victory.png';
import dispatchDefeat from '../assets/img/newspapers/dispatch-defeat.png';
import heraldStalemate from '../assets/img/newspapers/herald-stalemate.png';

export default function Report() {
  const end = S.phase === 'end';
  const won = S.winner === 0;
  const headline = end ? S.score[1] >= 3 ? 'CAMPAIGN LOST' : 'CAMPAIGN COMPLETE'
    : won ? 'ALLIED FORCES ADVANCE' : S.winner === 1 ? 'FORCES ORDERED TO WITHDRAW' : 'FRONTS REMAIN CONTESTED';
  const result = won ? 'Victory' : S.winner === 1 ? 'Defeat' : 'Stalemate';
  const earned = S.earnedStars;
  const base = Math.max(0, S.stars - earned);
  const [displayStars, setDisplayStars] = useState(() => reducedMotion() ? S.stars : base);
  const [showAwards, setShowAwards] = useState(() => reducedMotion());
  const [done, setDone] = useState(() => reducedMotion());
  const awardsRef = useRef(null);
  // Alternate publishers while always matching the actual battle outcome.
  const alternate = S.battle % 2 === 0;
  const newspaper = S.winner === -1 ? heraldStalemate
    : won ? (alternate ? dispatchVictory : frontlineVictory)
      : (alternate ? dispatchDefeat : frontlineDefeat);

  useEffect(() => {
    if (reducedMotion()) {
      if (S.trainingStep !== 'post-lives') setOverlay('reportAnimating', false);
      return undefined;
    }
    if (!ui.reportAnimating) setOverlay('reportAnimating', true);
    paperCue();
    const timers = [];
    const flyers = new Set();
    const after = (fn, ms) => { const timer = setTimeout(fn, ms); timers.push(timer); };
    after(() => setShowAwards(true), 1150);
    for (let i = 0; i < earned; i++) {
      const start = 1900 + i * 320;
      after(() => {
        const star = awardsRef.current?.querySelectorAll('.reward-star')[i];
        const counter = document.querySelector('.hq-stars');
        if (star && counter) {
          const from = star.getBoundingClientRect(), to = counter.getBoundingClientRect();
          const dx = to.left + to.width / 2 - from.left - from.width / 2;
          const dy = to.top + to.height / 2 - from.top - from.height / 2;
          const flyer = star.cloneNode(true);
          Object.assign(flyer.style, { position: 'fixed', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, zIndex: '1000', pointerEvents: 'none' });
          document.body.append(flyer);
          flyers.add(flyer);
          star.style.visibility = 'hidden';
          flyer.animate([
            { transform: 'translate(0,0) scale(1)', opacity: 1 },
            { transform: `translate(${dx * .5}px,${dy * .5 - 35}px) scale(1.3)`, opacity: 1, offset: .5 },
            { transform: `translate(${dx}px,${dy}px) scale(.35)`, opacity: 0 },
          ], { duration: 700, easing: 'ease-in-out', fill: 'forwards' }).finished.catch(() => {}).then(() => { flyer.remove(); flyers.delete(flyer); });
        }
      }, start);
      after(() => { setDisplayStars(base + i + 1); soundCue('click'); }, start + 700);
    }
    after(() => {
      setDisplayStars(S.stars);
      setDone(true);
      // Give the player the newspaper for as long as they want before training resumes.
      if (S.trainingStep !== 'post-lives') setOverlay('reportAnimating', false);
    }, earned ? 1900 + (earned - 1) * 320 + 1050 : 1650);
    return () => { timers.forEach(clearTimeout); flyers.forEach((flyer) => flyer.remove()); ui.reportAnimating = false; };
  }, []);

  return <div className="hqscreen">
    <HqBar title="After-action dispatch" stars={displayStars} />
    <div className="report-scene">
      <div className="report-spread">
        <article className="report-front-page" aria-label={`${result}: ${headline}`}>
          <img className="report-front-image" src={newspaper} alt="Illustrated World War II newspaper front page" />
        </article>
        <aside className="report-ledger" aria-label="Battle results">
          <small>FIELD REPORT · {String(S.battle).padStart(2, '0')}</small>
          <h2>{headline}</h2>
          <div className="report-fronts">{names.map((name, l) => { const a = total(0, l), b = total(1, l); return <div key={name}><span>{name}</span><b>{a} – {b}</b><small>{a > b ? 'SECURED' : a < b ? 'LOST' : 'CONTESTED'}</small></div>; })}</div>
          <div className={`report-awards ${showAwards ? 'visible' : ''}`} ref={awardsRef} aria-live="polite">
            <b>{earned ? `${earned} STAR${earned === 1 ? '' : 'S'} EARNED` : 'NO STARS EARNED'}</b>
            {earned > 0 && <div className="reward-stars" aria-hidden="true">{Array.from({ length: earned }, (_, i) => <span className="reward-star" key={i}><Star /></span>)}</div>}
          </div>
          <button className="btn primary" disabled={!done} onClick={() => {
            if (S.trainingStep === 'post-lives' && ui.reportAnimating) setOverlay('reportAnimating', false);
            else imm(end ? 'new' : 'depot');
          }}>{S.trainingStep === 'post-lives' && ui.reportAnimating ? 'Continue to briefing' : end ? 'Start new campaign' : 'Proceed to Supply Depot'} ▸</button>
        </aside>
      </div>
    </div>
  </div>;
}
