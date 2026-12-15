import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { S, setTrainingStep, ui, imm } from '../engine.js';
import { TYPE_NAMES, D } from '../data.js';
import { CardImage } from './Card.jsx';
import trainingArt from '../assets/img/campaign/training-gritty.png';

const lessons = {
  'post-lives': { label: 'CASUALTIES', title: 'Keep your campaign alive', text: () => `A lost battle costs one life. You have ${Math.max(0, 3 - S.score[1])} of 3 remaining. A draw costs no life.`, next: 'post-stars' },
  'post-stars': { label: 'COMMENDATIONS', title: 'Secure fronts. Earn stars.', text: () => `Each location you controlled earned one star. You earned ${S.earnedStars} this battle. Your earnings appear in the field report and are available at the depot.`, next: 'depot-intro', target: '.report-awards', view: 'report' },
  'depot-intro': { label: 'REINFORCEMENTS', title: 'Build your force', text: () => 'At each depot, you can add new cards to your deck for the battles ahead.', next: 'depot-recruit', target: '.depot .hand', view: 'depot' },
  'depot-recruit': { label: 'RECRUITMENT', title: 'The first recruit is free', text: () => 'Your first card at each depot is free. Each additional card in the same visit costs one more star than the previous one.', next: 'depot-reroll', target: '.depot .crate:not(.taken) .card', view: 'depot' },
  'depot-reroll': { label: 'NEW OPTIONS', title: 'Reroll the offers', text: () => 'Reroll to replace the recruits. The first reroll costs 1 star; each additional reroll in the same visit costs one more.', next: 'depot-discharge', target: '.reroll-control', view: 'depot' },
  'depot-discharge': { label: 'ROSTER MANAGEMENT', title: 'Discharge a unit', text: () => 'Spend 3 stars to permanently remove a card from your campaign deck. Your deck must retain at least one card.', next: 'depot-goodluck', target: '.discharge-card', view: 'depot' },
  'depot-goodluck': { label: 'ORDERS COMPLETE', title: 'Good luck, Commander.', text: () => 'Build your force and advance to High Command.', next: null, view: 'depot' },
};
const cardSteps = {
  'battle-card': { label: 'SUPPLY COST', description: (u) => <>The number at the top left is the Supply needed to play this card. This unit costs <b>{u.c}</b>.</>, pointer: 'Cost', pointerClass: 'training-cost', next: 'battle-card-power' },
  'battle-card-power': { label: 'POWER', description: (u) => <>The number at the top right is the unit’s Power. This unit adds <b>{u.p}</b> Power to its location.</>, pointer: 'Power', pointerClass: 'training-power', next: 'battle-card-type' },
  'battle-card-type': { label: 'UNIT TYPE', description: (u) => <>The strip below the artwork names the type. This is a <b>{TYPE_NAMES[u.t]}</b> unit. The three types are Ground, Aircraft, and Armored.</>, pointer: 'Type', pointerClass: 'training-type', next: 'battle-control' },
};

export default function TrainingOverlay({ view }) {
  const step = S.trainingStep;
  const target = lessons[step]?.view === view ? lessons[step]?.target : null;
  const [rect, setRect] = useState(null);
  const cardRef = useRef(null);
  useEffect(() => {
    if (step !== 'battle-card-wait' || view !== 'board') return undefined;
    const timer = setTimeout(() => setTrainingStep('battle-card'), window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 500 : 2600);
    return () => clearTimeout(timer);
  }, [step, view]);
  useLayoutEffect(() => {
    if (!target) { setRect(null); return undefined; }
    const update = () => {
      const el = document.querySelector(target);
      if (!el) { setRect(null); return; }
      const r = el.getBoundingClientRect();
      setRect({ left: r.left - 5, top: r.top - 5, width: r.width + 10, height: r.height + 10 });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => { window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [target, view]);
  useLayoutEffect(() => {
    if (step !== 'battle-card' || view !== 'board' || !cardRef.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const source = document.querySelector(`.wb-hand .card[data-u="${S.selected}"]`);
    if (!source) return;
    const from = source.getBoundingClientRect(), to = cardRef.current.getBoundingClientRect();
    cardRef.current.animate([
      { transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${from.width / to.width})`, opacity: .5 },
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    ], { duration: 850, easing: 'cubic-bezier(.2,.75,.2,1)', fill: 'both' });
  }, [step, view]);
  if (!step || ui.settings || ui.guide || ui.intel || ui.tutorial || (view === 'report' && ui.reportAnimating)) return null;
  if (step === 'battle-card-wait' && view === 'board') return <div className="training-wait" aria-hidden="true" />;
  if (step === 'map-banner' && view === 'map') return <aside className="training-prompt map-banner-prompt" role="status"><span>Select the banner to inspect the enemy before battle.</span><button onClick={() => setTrainingStep(null)}>Skip training</button></aside>;
  if (step === 'map-goal' && view === 'map') return <div className="modal training-modal"><article className="dialog dossier training-dialog" role="dialog" aria-modal="true" aria-label="Campaign objective"><div className="training-heading"><span>FIELD ORDERS</span><button onClick={() => setTrainingStep(null)} aria-label="Skip training">✕</button></div><div className="training-goal"><img src={trainingArt} alt="Allied command studying a campaign map" /><div><small>YOUR OBJECTIVE</small><h2>Advance to High Command</h2><p>Win battles, recruit units along the way, and build a force capable of facing the final enemy.</p></div></div><div className="training-actions map-training-actions"><button type="button" className="btn" onClick={() => imm('menu')}>Main menu</button><button className="btn" onClick={() => setTrainingStep(null)}>Skip training</button><button className="btn primary" onClick={() => setTrainingStep('map-travel')}>Begin ▸</button></div></article></div>;
  if (cardSteps[step] && view === 'board') {
    const id = S.trainingCardId, unit = D[id], item = cardSteps[step];
    if (!unit) return null;
    return <div className="modal training-modal card-training-entry"><article className="dialog dossier training-dialog card-training" role="dialog" aria-modal="true" aria-label={item.label}><div className="training-heading"><span>{item.label}</span><button onClick={() => setTrainingStep(null)} aria-label="Skip training">✕</button></div><div className="training-card-layout"><div ref={cardRef} className="training-card-frame"><CardImage id={id} /><span className={`training-focus ${item.pointerClass}`} aria-hidden="true" /><span className={`training-pointer ${item.pointerClass}`}>{item.pointer}</span></div><div className="training-card-copy"><h2>{unit.n}</h2><p>{item.description(unit)}</p></div></div><div className="training-actions"><button className="btn" onClick={() => setTrainingStep(null)}>Skip training</button><button className="btn primary" onClick={() => setTrainingStep(item.next)}>Next ▸</button></div></article></div>;
  }
  if (step === 'battle-control' && view === 'board') return <div className="modal training-modal"><article className="dialog battle-objective" role="dialog" aria-modal="true" aria-label="Battle objective"><div className="training-heading"><span>YOUR ORDERS</span><button onClick={() => setTrainingStep(null)} aria-label="Skip training">✕</button></div><h2>Hold two of three fronts</h2><p>By the end of round 7, have more total Power at two or more locations to win. Select an affordable unit, place it on a front, then press Deploy.</p><div className="training-actions"><button className="btn" onClick={() => setTrainingStep(null)}>Skip training</button><button className="btn primary" onClick={() => setTrainingStep('battle-active')}>Understood ▸</button></div></article></div>;
  const item = lessons[step];
  if (item && view === (item.view || 'report')) return <div className={`modal training-modal ${target ? 'spotlight-modal' : ''}`}>
    {target && rect && <div className="training-spotlight" style={rect} aria-hidden="true" />}
    <article className={`dialog dossier training-dialog ${target ? 'training-floater' : ''}`} role="dialog" aria-modal="true" aria-label={item.title}><div className="training-heading"><span>{item.label}</span><button onClick={() => setTrainingStep(null)} aria-label="Skip training">✕</button></div><h2>{item.title}</h2><p>{item.text()}</p><div className="training-actions"><button className="btn" onClick={() => setTrainingStep(null)}>Skip training</button><button className="btn primary" onClick={() => { setTrainingStep(item.next); if (item.next === 'depot-intro') imm('depot'); }}>{item.next === 'depot-intro' ? 'To the depot ▸' : item.next ? 'Next ▸' : 'Continue ▸'}</button></div></article>
  </div>;
  return null;
}
