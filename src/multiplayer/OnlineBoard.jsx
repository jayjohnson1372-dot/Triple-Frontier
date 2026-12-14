import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { locationPool } from '../engine.js';
import { radioCue, soundCue } from '../audio.js';
import { reducedMotion, shake } from '../fx.js';
import { speedFactor } from '../prefs.js';
import { CardBack } from '../components/Card.jsx';
import Ticker from '../components/Ticker.jsx';
import supplyCrate from '../assets/img/campaign/supply-crate.png';
import { CARDS } from './engine/catalog.js';
import { BattleCard } from './BattleCard.jsx';
import BattleHand from './BattleHand.jsx';
import BattleSlots from './BattleSlots.jsx';
import '../components/BattleLayout.css';
import './OnlineBoard.css';

// Multiplayer is a view of one seat only. It never swaps in a different
// campaign state, simulates draws, or inspects a hidden enemy card.
function RoundBanner({ round }) {
  const [on,setOn] = useState(!reducedMotion());
  useEffect(() => {
    if (!on) return;
    radioCue();
    const timer = setTimeout(() => setOn(false),1500);
    return () => clearTimeout(timer);
  }, []);
  return on && <div className="round-banner" aria-live="polite"><div>
    <small>{round === 1 ? 'Engage' : round === 7 ? 'Final round' : 'Orders received'}</small>
    <b>ROUND {round} / 7</b>
  </div></div>;
}

function Pile({ frame, side, discard, actions }) {
  const enemy = side !== frame.seat;
  const count = discard ? frame.discard[side].length : frame.pileCounts[side];
  const top = discard && frame.discard[side].at(-1);
  const Tag = !discard && enemy ? 'div' : 'button';
  const label = (enemy ? 'Enemy ' : 'Your ') + (discard ? 'discard' : 'draw deck') + ', ' + count + ' cards';
  return <Tag className={'battle-pile '+(discard ? 'discard-pile' : 'draw-pile')} title={label}
    aria-label={label} onClick={Tag === 'button' ? () => actions.panel(discard ? 'discard' : 'roster',side) : undefined}>
    <span className="pile-caption">{discard ? 'DISCARD' : 'DECK'} · {count}</span>
    <span className="pile-card-face">{top ? <BattleCard id={top.id} /> :
      !discard && count ? <CardBack /> : <span className="pile-empty" />}</span>
  </Tag>;
}

// An atomic server update may contain several plays. Present their captions
// in order without delaying the next choice or blocking the opponent.
function useReveals(frame) {
  const [active,setActive] = useState(null);
  const last = frame.events.at(-1)?.seq ?? 0;
  const seen = useRef(last);
  useEffect(() => {
    const events = frame.events.filter(e=>e.seq>seen.current && e.kind==='reveal');
    seen.current = last;
    if (reducedMotion() || !events.length) { setActive(null); return; }
    const delay = Math.min(750*speedFactor(),2200/events.length);
    const timers = events.map((event,i)=>setTimeout(()=>{
      soundCue('reveal');
      setActive(event);
    },i*delay));
    timers.push(setTimeout(()=>setActive(null),events.length*delay));
    return () => timers.forEach(clearTimeout);
  },[last]);
  if (last > seen.current && !reducedMotion()) return frame.events.find(e=>e.seq>seen.current && e.kind==='reveal') || null;
  return active;
}

function Front({ frame, lane, selected, canPlan, actions, active, review }) {
  const me = frame.seat, other = 1-me;
  const [name, sheet, cell] = locationPool[frame.locations[lane]];
  const ours = frame.totals[me][lane], theirs = frame.totals[other][lane];
  const control = Math.sign(ours-theirs);
  const style = control > 0 ? 'secured' : control < 0 ? 'lost' : 'contested';
  const target = useRef(null);
  const last = useRef(control);
  useEffect(()=>{
    if (last.current !== control) shake(target.current, control>0 ? 'ally' : control<0 ? 'enemy' : 'even');
    last.current = control;
  },[control]);
  const legal = canPlan && selected?.legalLanes.includes(lane);
  const blocked = frame.blocked[me][lane] === frame.round;
  const deploy = () => { if (legal) actions.place(selected.u,lane); };
  const slots = (seat,orders) => <BattleSlots units={frame.board[seat][lane]} enemy={seat===other}
    orders={orders.filter(o=>o.lane===lane)} frame={frame} active={active?.unit ?? null} inspect={actions.inspect} />;
  const cost = selected?.costs[lane];
  const current = active?.lane === lane && CARDS[active.card];
  return <section ref={target} className={'wb-front front '+(legal?'active':'')} data-tf-lane={lane} aria-label={name}>
    <div className="wb-zone enemy">
      <div className="wb-power enemy-power" title="Enemy power"><Ticker value={theirs} /></div>
      <div className="wb-slots enemy-slots">{slots(other,frame.enemyOrders)}</div>
    </div>
    <div className="wb-terrain" style={{backgroundImage:'url("'+sheet+'")',backgroundSize:'300% 400%',
      backgroundPosition:(cell%3)*50+'% '+Math.floor(cell/3)*(100/3)+'%'}}>
      <h2 className="terrain-accessible-name">{name}</h2>
      <button className="ranked-inspect" aria-label={'Inspect '+name} onClick={()=>actions.panel('front',lane)} />
      <span className="terrain-control">{blocked ? 'SUPPRESSED' : control > 0 ? 'SECURED' : control < 0 ? 'ENEMY CONTROL' : 'CONTESTED'}
        {frame.mods[lane] && ' · '+frame.mods[lane].n}</span>
      {current && <div key={active.seq} className={'resolve-caption '+(active.seat===me?'ally':'enemy')}>
        <small>{active.seat===me?'Allied':'Enemy'} · Revealed</small><b>{current.n}</b>
        {current.a && <span className="resolve-ability">{current.a}</span>}
      </div>}
      {review && <div className={'front-stamp '+style}>{style.toUpperCase()}</div>}
    </div>
    <div className={'wb-zone ally '+(legal?'can-deploy':'')} data-lane={lane}
      onClick={e=>{ if (!e.target.closest('.slot:not(.empty),button')) deploy(); }}>
      <div className="wb-power ally-power" title="Your power"><Ticker value={ours} /></div>
      <div className="wb-slots ally-slots">{slots(me,frame.queued)}</div>
      <button className="deploy wb-place" data-tfon="place" data-key={lane} disabled={!legal} onClick={deploy}
        aria-label={'Deploy to '+name+(legal ? ' for '+cost+' supply' : '')}>
        {legal && <>PLACE <span>UNIT HERE · </span>{cost} SUPPLY</>}
      </button>
    </div>
    <div className="ranked-fx" data-fx-front="" data-battle-control={control>0?'friendly':control<0?'hostile':'contested'} />
  </section>;
}

export default function OnlineBoard({ frame, room, selectedId, actions, disabled, busy, overlay, paint, edition }) {
  const me = room.seat, other = 1-me;
  const series = frame.campaign;
  const selected = frame.hand.find(u=>u.u===selectedId);
  const review = room.status==='finished' || frame.phase==='finished' || frame.phase==='reward';
  const canPlan = !disabled && !review && frame.phase==='plan' && !frame.committed[me];
  const active = useReveals(frame);
  const table = useRef(null);
  const remain = frame.supply-frame.spent;
  const status = review ? 'Battle complete' : frame.prompt ? 'Choose an effect' :
    frame.waitingChoiceSeat===other ? 'Opponent choosing' : frame.committed[me] ? 'Orders locked' :
      frame.committed[other] ? 'Opponent ready' : selected ? selected.legalLanes.length ?
        'Select a front' : 'No eligible fronts' : 'Plan orders';
  const result = room.result;
  const score = result?.ratings?.[me];
  useLayoutEffect(()=>{
    const board=table.current;
    board.querySelectorAll('[data-fx-front]').forEach(el=>{ el.replaceChildren(); el.classList.remove('battle-focus'); });
    paint(board);
  },[frame,paint]);
  useEffect(()=>()=>document.querySelectorAll('.fx-flyer,.fx-particle').forEach(el=>el.remove()),[]);
  return <MotionConfig reducedMotion="user"><div className="ranked-game" inert={overlay || undefined}>
    <div className="ranked-strip">
      <button type="button" className="btn" data-tfon="field-info" onClick={()=>actions.panel('intel')}>☰ Intel</button>
      <strong title={room.players[other].name}>{room.players[other].name}</strong>
      {series && <span className="ranked-score" data-tf-series="" data-tf-battle={series.battle}
        title={edition+' · First to '+series.target+' wins'}>
        <span>Battle {series.battle} · </span>You {series.wins[me]}–{series.wins[other]}
      </span>}
      <span className="ranked-message" role="status">{status}</span>
      <button className="btn" onClick={actions.lobby} disabled={busy}>Lobby</button>
    </div>
    <main ref={table} className="warboard ranked-warboard">
      <div className="battle-row battle-enemy-row">
        <div className="battle-hand-row"><div className="enemy-hand"><div>
          {Array.from({length:frame.handCounts[other]},(_,i)=><i key={i} className="hidden-card"><CardBack /></i>)}
        </div></div></div>
        <aside className="battle-status">
          <div className="turn-plate tf-round">TURN <b>{frame.round} / 7</b></div>
          <div className="supply-art" style={{backgroundImage:'url("'+supplyCrate+'")'}} aria-label={remain+' supply remaining'}>
            <small>SUPPLY</small><b><Ticker value={remain} /></b>
          </div>
        </aside>
      </div>
      <div className="wb-middle">
        <aside className="battle-piles" aria-label="Draw and discard piles">
          <Pile frame={frame} side={other} discard actions={actions}/><Pile frame={frame} side={other} actions={actions}/>
          <Pile frame={frame} side={me} actions={actions}/><Pile frame={frame} side={me} discard actions={actions}/>
        </aside>
        <div className="wb-fronts">{frame.locations.map((i,lane)=><Front key={i} lane={lane} selected={selected}
          frame={frame} actions={actions} canPlan={canPlan} active={active} review={review} />)}</div>
      </div>
      <div className="battle-row battle-player-row">
        {review ? <div className="lower wb-bottom review-lower"><div className="review-summary result-in">
          <h2>{result ? result.winner == null ? 'STALEMATE' : result.winner===me ? 'VICTORY' : 'DEFEAT' : 'Tallying the fronts…'}</h2>
          {score && <span>{score.rank} · {score.after} Elo ({score.delta>0?'+':''}{score.delta})</span>}
          {result && <button className="btn primary" onClick={actions.lobby}>Return to lobby ▸</button>}
        </div></div> : <div className="battle-hand-row">
          <BattleHand hand={frame.hand} selected={selectedId} canPlan={canPlan} select={actions.select} place={actions.place} inspect={actions.inspect}/>
        </div>}
        <aside className="battle-actions" aria-label="Battle orders">
          {!review && <button className="wb-deploy" data-tfon="commit" onClick={actions.commit} disabled={!canPlan}
            title="Lock your orders for this turn">{frame.committed[me]?'LOCKED':'DEPLOY »'}</button>}
          <button className="btn" data-tfon="undo" onClick={actions.undo} disabled={!canPlan || !frame.queued.length}>UNDO ORDER</button>
        </aside>
      </div>
      {frame.phase==='plan' && <RoundBanner key={frame.round} round={frame.round} />}
    </main>
  </div></MotionConfig>;
}
