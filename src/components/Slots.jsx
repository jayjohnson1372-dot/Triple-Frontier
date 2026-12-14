import { useLayoutEffect, useRef } from 'react';
import { S, def, power, act, currentView, previewCard } from '../engine.js';
import {
  flyCard, flipUp, faceDown, revealPulse, takePlayerSource, enemyHandRect,
  leaveBoard, powerPop, rememberBoardRect, takeBoardSource,
} from '../fx.js';
import { CardBack, CardImage } from './Card.jsx';

const STAGGER_MS = 150;

const onBoard = (u) => S.board.some((side) => side.some((lane) => lane.includes(u)));

/**
 * A unit on the board. Every board slot carries both faces so it can flip.
 * - An enemy card played face down stays face down (flying in from the enemy hand if its
 *   back wasn't on the board yet) until its turn to resolve comes, then flips up.
 * - A unit that just left the player's hand (put into play by an ability) or moved from
 *   another front flies in.
 * - A card revealed this round pulses; the card currently resolving is highlighted.
 * - When it leaves the board, it crumples (destroyed), drops towards the hand, or fades.
 * - Its power number pops when it changes.
 */
function BoardSlot({ u, s, l, phase }) {
  const ref = useRef(null);
  const flip = s === 1 ? S.flips?.get(u.u) : undefined;
  const faceDownNow = !!flip?.pending;
  const pw = power(u, s, l);
  const lastPower = useRef(pw);

  // Arrival.
  useLayoutEffect(() => {
    const el = ref.current;
    if (faceDownNow) {
      faceDown(el);
      if (!flip.shown) flyCard(el, enemyHandRect(), { delay: flip.i * STAGGER_MS, prepare: faceDown });
      return;
    }
    const from = (s === 0 && takePlayerSource(u.u)) || takeBoardSource(u.u);
    if (from) {
      flyCard(el, from);
      return;
    }
    const index = phase === 'deploy' ? -1 : (S.played?.[s] ?? []).findIndex((x) => x.u === u);
    if (index >= 0) revealPulse(el, index * 120);
  }, []);

  // Turn face up when its step comes (faceDownNow goes from true to false).
  const wasFaceDown = useRef(faceDownNow);
  useLayoutEffect(() => {
    if (wasFaceDown.current && !faceDownNow) flipUp(ref.current);
    wasFaceDown.current = faceDownNow;
  }, [faceDownNow]);

  // Power changes.
  useLayoutEffect(() => {
    if (pw !== lastPower.current) powerPop(ref.current?.querySelector('strong'), pw > lastPower.current);
    lastPower.current = pw;
  }, [pw]);

  // Departure. Runs while the slot is still in the page.
  useLayoutEffect(() => () => {
    const el = ref.current;
    if (!el) return;
    // The whole battlefield is closing (end of battle): no exit effects over the next screen.
    if (!['board', 'review'].includes(currentView())) return;
    if (onBoard(u)) {
      // Moved to another front (or the whole board is closing): let the new slot fly from here.
      rememberBoardRect(u.u, el.getBoundingClientRect());
      return;
    }
    const kind = S.destroyed.some((pile) => pile.includes(u)) ? 'destroyed'
      : S.hand.some((h) => h.includes(u)) ? 'hand' : 'removed';
    leaveBoard(el, kind, S.active?.u);
  }, []);

  const resolving = S.active?.u === u.u;
  return (
    <div
      ref={ref}
      data-u={u.u}
      className={`slot flip-slot ${resolving ? 'resolving' : ''}`}
      onClick={() => previewCard(u.id, pw)}
    >
      <div className="flip-inner" style={faceDownNow ? { transform: 'rotateY(180deg)' } : undefined}>
        <div className="flip-face flip-front">
          <CardImage id={u.id} currentPower={pw} />
          <strong>{pw}</strong>
        </div>
        <div className="flip-face flip-back"><CardBack /></div>
      </div>
    </div>
  );
}

/**
 * A face-up order queued this round. The player's flies in from the hand (or from where it
 * was dropped); a known enemy order is dealt from the enemy hand.
 */
function QueuedSlot({ u, enemyIndex }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (enemyIndex === undefined) flyCard(ref.current, takePlayerSource(u.u));
    else flyCard(ref.current, enemyHandRect(), { delay: enemyIndex * 150 });
  }, []);
  return (
    <div ref={ref} className="slot" onClick={() => previewCard(u.id, def(u).p + (u.bonus || 0))}>
      <CardImage id={u.id} currentPower={def(u).p + (u.bonus || 0)} />
      <strong>•</strong>
    </div>
  );
}

/** An enemy order queued face down: its back is dealt from the enemy hand. */
function EnemyBackSlot({ index }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    flyCard(ref.current, enemyHandRect(), { delay: index * 150 });
  }, []);
  return <div ref={ref} className="slot back"><CardBack /></div>;
}

/**
 * Slots for one side of one front: units on the board, then (during deployment) queued
 * orders, then empty slots up to five. Keys are per unit, so each slot mounts (and animates)
 * once when its unit is queued or arrives on the board.
 */
export default function Slots({ s, l, phase }) {
  const items = S.board[s][l].map((u) => <BoardSlot key={`b${u.u}`} u={u} s={s} l={l} phase={phase} />);
  if (phase === 'deploy') {
    S.q[s].forEach((x, index) => {
      if (x.l !== l) return;
      const visible = s === 0 || S.known.includes(x.u.u) ||
        (def(x.u).t === 'A' && S.board[0][l].some((v) => v.id === 'scanner'));
      items.push(
        visible
          ? <QueuedSlot key={`q${x.u.u}`} u={x.u} enemyIndex={s === 1 ? index : undefined} />
          : <EnemyBackSlot key={`q${x.u.u}`} index={index} />,
      );
    });
  }
  for (let i = items.length; i < 5; i++) items.push(<div key={`e${i}`} className="slot empty" />);
  return items;
}
