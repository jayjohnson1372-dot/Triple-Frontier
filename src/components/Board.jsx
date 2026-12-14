import Star from './Star.jsx';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CAMPAIGN_LENGTH, D, opNames, mapIndex } from '../data.js';
import { S, names, tactical, terrainArt, total, legal, unitCost, queuedAt, act, imm, picked, ui, setOverlay } from '../engine.js';
import { radioCue, soundCue } from '../audio.js';
import { reducedMotion, shake } from '../fx.js';
import { speedFactor } from '../prefs.js';
import { SettingsButton } from './Buttons.jsx';
import GameModal from './GameModal.jsx';
import { CardBack, CardImage } from './Card.jsx';
import supplyCrate from '../assets/img/campaign/supply-crate.png';
import './BattleLayout.css';
import Hand from './Hand.jsx';
import Slots from './Slots.jsx';
import Ticker from './Ticker.jsx';

/** What the card currently resolving here did, shown over the front's terrain strip. */
function ResolveCaption({ step }) {
  const unit = [...S.board[0], ...S.board[1], ...S.destroyed, ...S.hand].flat().find((v) => v.u === step.u);
  if (!unit) return null;
  const d = D[unit.id];
  const lines = step.stage === 'flip' ? [] : [...step.lines].reverse();
  return (
    <div key={step.id} className={`resolve-caption ${step.s ? 'enemy' : 'ally'}`}>
      <small>{step.s ? 'Enemy' : 'Allied'} · {step.stage === 'flip' ? 'revealed' : step.stage === 'repel' ? 'repelled' : 'resolving'}</small>
      <b>{d.n}</b>
      {step.stage !== 'flip' && d.a && <span className="resolve-ability">{d.a}</span>}
      {lines.map((t, i) => <span key={i} className="resolve-result">» {t}</span>)}
    </div>
  );
}

/**
 * tally: where this front is in the end-of-battle count. 'pending' (not counted yet: powers
 * hidden), 'active' (powers count up, then the result is stamped), 'done', or null in play.
 */
function Front({ l, phase, sel, remain, review, focus, tally }) {
  const art = terrainArt();
  const ref = useRef(null);
  const realP = total(0, l);
  // Don't give away face-down enemy cards: hide the enemy total until they've flipped.
  const hidden = S.board[1][l].some((u) => S.flips?.get(u.u)?.pending);
  const realE = hidden ? '?' : total(1, l);
  const p = tally === 'pending' ? 0 : realP;
  const e = tally === 'pending' ? 0 : realE;

  // Shake the front when it changes hands during resolution.
  const control = hidden ? null : Math.sign(realP - realE);
  const lastControl = useRef(control);
  useEffect(() => {
    const before = lastControl.current;
    lastControl.current = control;
    if (control === null || before === null || before === control) return;
    if (!['resolve', 'resolved'].includes(phase)) return;
    shake(ref.current, control > 0 ? 'ally' : control < 0 ? 'enemy' : 'even');
    soundCue('reveal');
  }, [control]);

  const result = realP > realE ? 'secured' : realP < realE ? 'lost' : 'contested';
  const cost = sel && phase === 'deploy' ? unitCost(sel, 0, l, queuedAt(l)) : Infinity;
  const ok = cost <= remain && legal(sel, 0, l, queuedAt(l));
  // Clicking anywhere on a highlighted zone (except a unit) places the selected unit.
  const onZoneClick = (ev) => {
    if (ok && !ev.target.closest('.slot:not(.empty), button')) act('deploy', l);
  };
  return (
    <section
      ref={ref}
      className={`wb-front front ${ok ? 'active' : ''} ${focus ? 'intro-focus' : ''} ${tally ? 'tally-' + tally : ''}`}
    >
      <div className="wb-zone enemy">
        <div className="wb-power enemy-power" title="Enemy power"><Ticker value={e} /></div>
        <div className="wb-slots enemy-slots"><Slots s={1} l={l} phase={phase} /></div>
      </div>
      <div className="wb-terrain" style={{ backgroundImage: `url(${art[l][1]})`, backgroundSize: '300% 400%', backgroundPosition: `${(art[l][2] % 3) * 50}% ${Math.floor(art[l][2] / 3) * (100 / 3)}%` }}>
        <h2 className="terrain-accessible-name">{names[l]}</h2>
        <span className="terrain-control">
          {hidden ? 'REVEALING…' : p === e ? 'CONTESTED' : p > e ? 'SECURED' : 'ENEMY CONTROL'}
          {tactical ? ' · ' + S.mods[l].n : ''}
        </span>
        {S.active?.l === l && <ResolveCaption step={S.active} />}
        {review && (tally === 'active' || tally === 'done') && (
          <div className={`front-stamp ${result} ${tally === 'done' ? 'settled' : ''}`}>
            {result === 'lost' ? 'LOST' : result.toUpperCase()}
          </div>
        )}
      </div>
      <div className={`wb-zone ally ${ok ? 'can-deploy' : ''}`} data-lane={l} onClick={onZoneClick}>
        <div className="wb-power ally-power" title="Your power"><Ticker value={p} /></div>
        <div className="wb-slots ally-slots"><Slots s={0} l={l} phase={phase} /></div>
        <button
          className="deploy wb-place"
          onClick={() => act('deploy', l)}
          disabled={!ok}
          style={review ? { display: 'none' } : undefined}
        >
          {ok ? `PLACE UNIT HERE · ${cost} SUPPLY` : 'SELECT A UNIT'}
        </button>
      </div>
    </section>
  );
}

function ReviewSummary({ tallying, onSkip }) {
  if (tallying) {
    return (
      <div className="lower wb-bottom review-lower">
        <div className="review-summary tallying">
          <h2>Tallying the fronts…</h2>
          <button className="btn" onClick={onSkip}>Skip ▸</button>
        </div>
      </div>
    );
  }
  return (
    <div className="lower wb-bottom review-lower">
      <div className="review-summary result-in">
        <h2>
          {S.winner === 0 ? 'VICTORY' : S.winner === 1 ? 'DEFEAT' : 'STALEMATE'} · <Star /> +{S.earnedStars}
        </h2>

        <button className="btn primary" onClick={() => imm('report')}>Read after-action dispatch ▸</button>
      </div>
    </div>
  );
}

/** The battlefield. With `review`, shows the final positions after a battle. */
/** Timing of the battle intro (ms): title, then each front in turn, then fade out. */
const INTRO = { front: 550, firstFront: 700, hold: 650 };

/**
 * Opening of a battle: the board dims, the operation is announced, and each front is lit
 * and named in turn. Click to skip. Calls onDone when finished.
 */
function BattleIntro({ onDone, setFocus }) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const timers = [];
    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    names.forEach((_, l) => at(INTRO.firstFront + l * INTRO.front, () => {
      setFocus(l);
      soundCue('reveal');
    }));
    const end = INTRO.firstFront + names.length * INTRO.front + INTRO.hold;
    at(end - 350, () => {
      setFocus(null);
      setLeaving(true);
    });
    at(end, onDone);
    return () => timers.forEach(clearTimeout);
  }, []);
  const skip = () => {
    setFocus(null);
    onDone();
  };
  return (
    <>
      <div className={`battle-intro ${leaving ? 'leaving' : ''}`} onClick={skip} title="Click to skip" />
      <div className={`intro-title ${leaving ? 'leaving' : ''}`}>
        <small>Operation {S.battle} / {CAMPAIGN_LENGTH}</small>
        <b>{opNames[mapIndex(picked)] || 'Operation'}</b>
        <span>Secure two of three fronts · click to skip</span>
      </div>
    </>
  );
}

/** "ROUND n / 7" stamped across the board at the start of each turn. */
function RoundBanner() {
  const [on, setOn] = useState(!reducedMotion());
  useEffect(() => {
    if (!on) return undefined;
    radioCue();
    const t = setTimeout(() => setOn(false), 1500);
    return () => clearTimeout(t);
  }, []);
  if (!on) return null;
  return (
    <div className="round-banner" aria-live="polite">
      <div>
        <small>{S.round === 1 ? 'Engage' : S.round === 7 ? 'Final round' : 'Orders received'}</small>
        <b>ROUND {S.round} / 7</b>
      </div>
    </div>
  );
}

/** Deck and discard flank each hand in matching positions. */
function Pile({ side, discard = false }) {
  const pile = discard ? S.destroyed[side] : S.pile[side];
  const top = discard ? pile[pile.length - 1] : null;
  const label = `${side ? 'Enemy' : 'Your'} ${discard ? 'discard' : 'draw deck'}: ${pile.length} cards`;
  const content = <><span className="pile-caption">{discard ? 'DISCARD' : 'DECK'} · {pile.length}</span><span className="pile-card-face">{top ? <CardImage id={top.id} currentPower={D[top.id].p + (top.bonus || 0)} /> : !discard && pile.length ? <CardBack /> : <span className="pile-empty" aria-hidden="true" />}</span></>;
  if (discard) return <button className="battle-pile discard-pile" aria-label={label} title={label} onClick={() => act('discard-view', side)}>{content}</button>;
  if (!side) return <button className="battle-pile draw-pile" aria-label={label} title="View your roster" onClick={() => act('deck')}>{content}</button>;
  return <div className="battle-pile draw-pile" aria-label={label} role="img">{content}</div>;
}

function EnemyHand() {
  return <div className="enemy-hand"><div>{S.hand[1].map((u) => <i key={u.u} className="hidden-card"><CardBack /></i>)}</div></div>;
}

export default function Board({ review = false }) {
  // The full battlefield introduction plays only in the first operation.
  const [intro, setIntro] = useState(
    () => !review && !S.trainingStep && S.battle === 1 && S.round === 1 && S.phase === 'deploy' && !S.q[0].length && !reducedMotion(),
  );
  const [focus, setFocus] = useState(null);


  // End-of-battle count: each front in turn (index of the front being counted; 3 = done).
  const [tally, setTally] = useState(3);
  const tallyTimers = useRef([]);
  const finishTally = () => {
    tallyTimers.current.forEach(clearTimeout);
    setTally(3);
  };
  useLayoutEffect(() => {
    if (!review || reducedMotion()) {
      setTally(3);
      return undefined;
    }
    const f = speedFactor();
    setTally(-1);
    const timers = [0, 1, 2, 3].map((i) => setTimeout(() => {
      setTally(i);
      if (i < 3) setTimeout(() => soundCue('reveal'), 650 * f);
    }, (450 + i * 1100) * f));
    tallyTimers.current = timers;
    return () => timers.forEach(clearTimeout);
  }, [review]);
  const tallyOf = (l) => (!review || tally >= 3 ? (review ? 'done' : null)
    : l < tally ? 'done' : l === tally ? 'active' : 'pending');
  // Card copies still in flight when the battlefield closes would hang over the next screen.
  useEffect(() => () => document.querySelectorAll('.fx-flyer, .fx-particle').forEach((el) => el.remove()), []);
  const phase = review ? 'review' : S.phase;
  const sel = S.hand[0].find((u) => u.u === S.selected);
  const remain = S.budget[0] - S.spent;
  return (
    <>
      <main className="warboard">
        <SettingsButton className="hq-menu-toggle" title="Settings">☰</SettingsButton>
        <div className="battle-row battle-enemy-row">
          <div className="battle-hand-row"><EnemyHand /></div>
          <aside className="battle-status"><div className="turn-plate">TURN <b>{S.round} / 7</b></div><div className="supply-art" style={{ backgroundImage: `url(${supplyCrate})` }} aria-label={`${remain} supply remaining`}><small>SUPPLY</small><b><Ticker value={remain} /></b></div></aside>
        </div>
        <div className="wb-middle"><aside className="battle-piles" aria-label="Draw and discard piles"><Pile side={1} discard /><Pile side={1} /><Pile side={0} /><Pile side={0} discard /></aside><div className="wb-fronts">{names.map((_, l) => <Front key={l} l={l} phase={phase} sel={sel} remain={remain} review={review} focus={focus === l} tally={tallyOf(l)} />)}</div></div>
        <div className="battle-row battle-player-row">
          {review ? <ReviewSummary tallying={tally < 3} onSkip={finishTally} /> : <div className="battle-hand-row"><Hand phase={phase} sel={sel} remain={remain} /></div>}
          <aside className="battle-actions" aria-label="Battle orders"><button className="wb-deploy" onClick={() => act(phase === 'resolve' ? 'skip' : 'reveal')} disabled={!['deploy', 'resolve'].includes(phase) || (phase === 'resolve' && (S.fast || !!S.pending))} style={review ? { display: 'none' } : undefined}>{phase === 'resolved' ? 'RESOLVING…' : phase === 'resolve' ? 'SKIP »' : 'DEPLOY »'}</button><button className="btn" onClick={() => act('undo')} disabled={review || phase !== 'deploy' || !S.q[0].length}>UNDO ORDER</button></aside>
        </div>
        {intro && !ui.tutorial && !(S.trainingStep?.startsWith('battle-card') || S.trainingStep === 'battle-control') && <BattleIntro onDone={() => setIntro(false)} setFocus={setFocus} />}
        {!review && !intro && !(S.trainingStep?.startsWith('battle-card') || S.trainingStep === 'battle-control') && S.phase === 'deploy' && <RoundBanner key={`${S.battle}-${S.round}`} />}
      </main>
      <GameModal />
    </>
  );
}
