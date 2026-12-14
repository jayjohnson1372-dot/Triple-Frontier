import { useLayoutEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { dropRects, handRects, reducedMotion } from '../fx.js';
import { CARDS } from './engine/catalog.js';
import { BattleCard } from './BattleCard.jsx';

const DRAWN_FROM = { opacity: 0, x: 180, y: 60, rotate: 14, scale: 0.8 };
const DRAG_THRESHOLD = 6;

// A snapshot may arrive between pointerdown and release. Look up the latest
// legal fronts and callbacks for this unit instead of closing over old orders.
function startDrag(event, active, latest, dragged) {
  const el = event.currentTarget;
  const board = el.closest('.warboard');
  const { pointerId, clientX: startX, clientY: startY } = event;
  const controller = new AbortController();
  const { signal } = controller;
  el.setPointerCapture?.(pointerId);
  let ghost, origin, returning, hover, lastX = startX;

  function frontAt(e) {
    const zone = document.elementFromPoint(e.clientX, e.clientY)?.closest('.wb-zone.ally[data-lane]');
    return zone && board?.contains(zone) ? zone : null;
  }
  function setHover(zone) {
    if (zone === hover) return;
    if (hover) delete hover.dataset.dropHover;
    hover = zone;
    if (hover) hover.dataset.dropHover = '';
  }
  function finish() {
    controller.abort();
    if (el.hasPointerCapture?.(pointerId)) el.releasePointerCapture(pointerId);
    setHover(null);
    returning?.cancel();
    ghost?.remove();
    el.classList.remove('drag-source');
    if (active.current === finish) active.current = null;
  }
  function cancel(e) {
    if (e.pointerId != null && e.pointerId !== pointerId) return;
    finish();
    if (ghost) latest.current.select(null);
  }
  function move(e) {
    if (e.pointerId !== pointerId) return;
    if (!ghost) {
      if (Math.hypot(e.clientX - startX, e.clientY - startY) < DRAG_THRESHOLD) return;
      dragged.current = true;
      origin = el.getBoundingClientRect();
      ghost = el.cloneNode(true);
      ghost.classList.remove('selected');
      ghost.classList.add('fx-flyer', 'fx-drag');
      ghost.removeAttribute('data-tfon');
      ghost.removeAttribute('data-key');
      ghost.inert = true;
      Object.assign(ghost.style, {
        left: `${origin.left}px`, top: `${origin.top}px`,
        width: `${origin.width}px`, height: `${origin.height}px`,
        pointerEvents: 'none', opacity: 1,
      });
      document.body.append(ghost);
      const { unit, selected, select } = latest.current;
      if (!selected) select(unit.u);
      if (signal.aborted) return;
      el.classList.add('drag-source');
    }
    const tilt = reducedMotion() ? 0 : Math.max(-12, Math.min(12, (e.clientX - lastX) * 0.8));
    lastX = e.clientX;
    ghost.style.transform = `translate(${e.clientX - startX}px, ${e.clientY - startY}px) rotate(${tilt}deg) scale(1.08)`;
    setHover(frontAt(e));
  }
  function end(e) {
    if (e.pointerId !== pointerId) return;
    if (!ghost) return finish();
    controller.abort();
    setHover(null);
    const { unit, select, place } = latest.current;
    const lane = Number(frontAt(e)?.dataset.lane);
    if (unit.legalLanes.includes(lane)) {
      dropRects.set(unit.u, ghost.getBoundingClientRect());
      finish();
      place(unit.u, lane);
      return;
    }
    // Mirror the solo hand's return flight for a release outside a legal front.
    if (!reducedMotion() && ghost.animate) {
      const home = el.getBoundingClientRect();
      returning = ghost.animate([
        { transform: ghost.style.transform },
        { transform: `translate(${home.left - origin.left}px, ${home.top - origin.top}px)` },
      ], { duration: 240, easing: 'cubic-bezier(.3,.7,.3,1)' });
      returning.finished.then(finish, () => {});
    } else finish();
    select(null);
  }
  active.current = finish;
  window.addEventListener('pointermove', move, { signal });
  window.addEventListener('pointerup', end, { signal });
  window.addEventListener('pointercancel', cancel, { signal });
  el.addEventListener('lostpointercapture', cancel, { signal });
  window.addEventListener('blur', cancel, { signal });
}

function HandCard({ unit, delay, selected, canPlan, select, place, inspect }) {
  const button = useRef(null);
  const active = useRef(null);
  const dragged = useRef(false);
  const latest = useRef(null);
  useLayoutEffect(() => {
    latest.current = { unit, selected, select, place };
    if (active.current && dragged.current) button.current.classList.add('drag-source');
  });
  useLayoutEffect(() => () => active.current?.(), [canPlan]);
  const card = CARDS[unit.id];
  const poor = canPlan && !unit.legalLanes.length;
  const view = () => inspect(unit.id, unit.power);
  return (
    <motion.button
      type="button" ref={button} layout data-u={unit.u} data-tfon="select" data-key={unit.u}
      className={`card ${selected ? 'selected' : ''} ${poor ? 'poor' : ''}`}
      title={`${card.n}: ${card.a || 'No ability'}`}
      aria-pressed={selected}
      initial={delay === undefined || reducedMotion() ? false : DRAWN_FROM}
      animate={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }}
      transition={{
        default: { type: 'spring', stiffness: 320, damping: 26, delay: delay ?? 0 },
        layout: { type: 'spring', stiffness: 500, damping: 40 },
      }}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        active.current?.();
        dragged.current = false;
        if (canPlan && !poor) startDrag(e, active, latest, dragged);
      }}
      onClick={(e) => {
        if (dragged.current && e.detail !== 0) return;
        if (!canPlan || selected) view();
        else select(unit.u);
      }}
      onContextMenu={(e) => { e.preventDefault(); active.current?.(); view(); }}
    >
      <span className="card-lift">
        <BattleCard id={unit.id} currentPower={unit.power} />
      </span>
    </motion.button>
  );
}

export default function BattleHand({ hand, selected, canPlan, select, place, inspect }) {
  const seen = useRef(new Set());
  const row = useRef(null);
  let drawn = 0;
  useLayoutEffect(() => {
    seen.current = new Set(hand.map(unit => unit.u));
    handRects.clear();
    row.current.querySelectorAll('.card[data-u]').forEach(el => {
      handRects.set(Number(el.dataset.u), el.getBoundingClientRect());
    });
  });
  useLayoutEffect(() => () => { handRects.clear(); dropRects.clear(); }, []);
  return (
    <div className="lower wb-bottom">
      <div ref={row} className={`hand wb-hand ${canPlan ? 'can-drag' : ''}`} style={{ '--hc': Math.max(1, hand.length) }}>
        {hand.length ? hand.map(unit => (
          <HandCard key={unit.u} unit={unit} selected={selected === unit.u}
            delay={seen.current.has(unit.u) ? undefined : drawn++ * 0.09}
            canPlan={canPlan} select={select} place={place} inspect={inspect} />
        )) : 'No cards in hand.'}
      </div>
    </div>
  );
}
