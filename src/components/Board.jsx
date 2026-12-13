import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CAMPAIGN_LENGTH, D, opNames, mapIndex } from '../data.js';
import { S, names, tactical, terrainArt, total, legal, unitCost, queuedAt, act, imm, picked, ui, setOverlay } from '../engine.js';
import { radioCue, soundCue } from '../audio.js';
import { reducedMotion, shake } from '../fx.js';
import { speedFactor } from '../prefs.js';
import { SettingsButton } from './Buttons.jsx';
import GameModal from './GameModal.jsx';
import { CardBack } from './Card.jsx';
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
      <div className="wb-terrain" style={{ backgroundImage: `url(${art[l][1]})` }}>
        <h2>{names[l]}</h2>
        <span>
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
          {S.winner === 0 ? 'VICTORY' : S.winner === 1 ? 'DEFEAT' : 'STALEMATE'} · ★ +{S.earnedStars}
        </h2>
        <p>Final positions are recorded. Inspect any unit before proceeding.</p>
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
        <div className="wb-top">
          <button className="discard-panel enemy-discard" onClick={() => act('discard-view', 1)}>
            <span className="pile-icon">▤</span>
            <span>ENEMY DISCARD<br /><b>{S.destroyed[1].length}</b></span>
          </button>
          <div className="enemy-hand">
            <small>ENEMY HAND · {S.hand[1].length} &nbsp; | &nbsp; DECK {S.pile[1].length}</small>
            <div>
              {S.hand[1].map((u) => <i key={u.u} className="hidden-card"><CardBack /></i>)}
            </div>
          </div>
          <div className="turn-plate">
            <SettingsButton className="settings-mini" title="Settings">⚙</SettingsButton>
            TURN <b>{S.round} / 7</b>
            <small>OPERATION {S.battle} / {CAMPAIGN_LENGTH}</small>
          </div>
        </div>
        <div className="wb-middle">
          <div className="wb-fronts">
            {names.map((_, l) => (
              <Front key={l} l={l} phase={phase} sel={sel} remain={remain} review={review} focus={focus === l} tally={tallyOf(l)} />
            ))}
          </div>
          <aside className="wb-rail">
            <div className="supply-crate"><small>SUPPLY</small><b><Ticker value={remain} /></b></div>
            <div className="wb-status">★ <Ticker value={S.stars} /> &nbsp; ♥ <Ticker value={3 - S.score[1]} />/3</div>
            <button
              className="wb-deploy"
              onClick={() => act(phase === 'resolved' ? 'next' : phase === 'resolve' ? 'skip' : 'reveal')}
              disabled={!['deploy', 'resolve', 'resolved'].includes(phase) || (phase === 'resolve' && (S.fast || !!S.pending))}
              style={review ? { display: 'none' } : undefined}
              title={phase === 'resolve' ? 'Resolve the rest of this round instantly' : undefined}
            >
              {phase === 'resolved'
                ? (S.round === 7 ? 'FINISH BATTLE' : 'NEXT TURN')
                : phase === 'resolve' ? 'SKIP »' : 'DEPLOY »'}
            </button>
            <button className="btn" onClick={() => setOverlay('guide', true)}>FIELD GUIDE</button>
            <button className="btn" onClick={() => act('undo')} disabled={phase !== 'deploy' || !S.q[0].length}>
              UNDO ORDER
            </button>
            <div className="wb-log" title={S.logs.join(' • ')}>{S.logs[0] || ''}</div>
            <button className="discard-panel player-discard" onClick={() => act('discard-view', 0)}>
              <span className="pile-icon">▤</span>
              <span>PLAYER DISCARD<br /><b>{S.destroyed[0].length}</b></span>
            </button>
          </aside>
        </div>
        {review ? <ReviewSummary tallying={tally < 3} onSkip={finishTally} /> : <Hand phase={phase} sel={sel} remain={remain} />}
        {intro && !ui.tutorial && !(S.trainingStep?.startsWith('battle-card') || S.trainingStep === 'battle-control') && <BattleIntro onDone={() => setIntro(false)} setFocus={setFocus} />}
        {!review && !intro && !(S.trainingStep?.startsWith('battle-card') || S.trainingStep === 'battle-control') && S.phase === 'deploy' && <RoundBanner key={`${S.battle}-${S.round}`} />}
      </main>
      <GameModal />
    </>
  );
}
