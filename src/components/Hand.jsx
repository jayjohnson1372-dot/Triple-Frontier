import { useLayoutEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { audioState } from '../audio.js';
import { D } from '../data.js';
import { S, unitCost, queuedAt, act, imm, selectCard, previewCard } from '../engine.js';
import { drag, dropRects, handRects, reducedMotion } from '../fx.js';
import { MusicButton } from './Buttons.jsx';
import { CardImage } from './Card.jsx';

const DRAG_THRESHOLD = 6;

/** Cards arrive from the deck, off to the right of the hand. */
const DRAWN_FROM = { opacity: 0, x: 180, y: 60, rotate: 14, scale: 0.8 };

/**
 * Start dragging a hand card once the pointer has moved a few pixels. A copy follows the
 * pointer; the fronts you can deploy to light up, and the one under the pointer is marked.
 * Dropping on a lit front deploys there, anywhere else sends the card back to the hand.
 */
function startPointerDrag(ev, el, u, onDragged) {
  const start = { x: ev.clientX, y: ev.clientY };
  let ghost = null, origin, offset, hover = null, lastX = start.x;

  const setHover = (zone) => {
    if (zone === hover) return;
    if (hover) delete hover.dataset.dropHover;
    hover = zone;
    if (hover) hover.dataset.dropHover = '';
  };

  const move = (e) => {
    if (!ghost) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_THRESHOLD) return;
      origin = el.getBoundingClientRect();
      offset = { x: start.x - origin.left, y: start.y - origin.top };
      ghost = el.cloneNode(true);
      ghost.classList.remove('selected', 'drag-source');
      ghost.querySelector('.card-lift')?.style.removeProperty('transform');
      ghost.classList.add('fx-flyer', 'fx-drag');
      Object.assign(ghost.style, {
        left: `${origin.left}px`,
        top: `${origin.top}px`,
        width: `${origin.width}px`,
        height: `${origin.height}px`,
        transform: 'none',
      });
      document.body.append(ghost);
      drag.u = u.u;
      selectCard(u.u);
    }
    // Tilt slightly in the direction of travel.
    const tilt = Math.max(-12, Math.min(12, (e.clientX - lastX) * 0.8));
    lastX = e.clientX;
    const x = e.clientX - offset.x - origin.left;
    const y = e.clientY - offset.y - origin.top;
    ghost.style.transform = `translate(${x}px, ${y}px) rotate(${tilt}deg) scale(1.08)`;
    setHover(document.elementFromPoint(e.clientX, e.clientY)?.closest('.wb-zone.ally') ?? null);
  };

  const end = (e) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    if (!ghost) return;
    onDragged();
    const zone = hover;
    setHover(null);
    drag.u = null;
    if (e.type === 'pointerup' && zone?.classList.contains('can-deploy')) {
      dropRects.set(u.u, ghost.getBoundingClientRect());
      ghost.remove();
      act('deploy', Number(zone.dataset.lane));
      return;
    }
    // Not a valid front: return to the hand.
    const home = el.getBoundingClientRect();
    const now = ghost.getBoundingClientRect();
    const back = reducedMotion() ? null : ghost.animate(
      [
        { transform: ghost.style.transform },
        { transform: `translate(${home.left - origin.left}px, ${home.top - origin.top}px)` },
      ],
      { duration: 240, easing: 'cubic-bezier(.3,.7,.3,1)' },
    );
    if (back && now.width) back.finished.catch(() => {}).then(() => ghost.remove());
    else ghost.remove();
    selectCard(null);
  };

  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
}

function HandCard({ u, delay, selected, poor, canDrag }) {
  const ref = useRef(null);
  const justDragged = useRef(false);
  const d = D[u.id];
  const cls = `card ${selected ? 'selected' : ''} ${poor ? 'poor' : ''} ${drag.u === u.u ? 'drag-source' : ''}`;
  return (
    <motion.button
      ref={ref}
      layout
      data-u={u.u}
      className={cls}
      title={`${d.n}: ${d.a || 'No ability'}`}
      initial={delay === undefined ? false : DRAWN_FROM}
      animate={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }}
      transition={{
        default: { type: 'spring', stiffness: 320, damping: 26, delay: delay ?? 0 },
        layout: { type: 'spring', stiffness: 500, damping: 40 },
      }}
      onPointerDown={(ev) => {
        if (ev.button !== 0 || !canDrag) return;
        startPointerDrag(ev, ref.current, u, () => {
          justDragged.current = true;
          setTimeout(() => (justDragged.current = false));
        });
      }}
      onClick={() => {
        if (!justDragged.current) act('select', u.u);
      }}
      onContextMenu={(ev) => {
        ev.preventDefault();
        previewCard(u.id);
      }}
    >
      {/* The hover/selected lift moves this inner layer only. Moving the button itself would
          slide it out from under the pointer at its edges and make it jitter. */}
      <span className="card-lift">
        <CardImage id={u.id} />
      </span>
    </motion.button>
  );
}

/** The player's hand. Newly drawn cards are dealt in one after another. */
export default function Hand({ phase, sel, remain }) {
  const hand = S.hand[0];
  const seen = useRef(null);

  // Cards not in the previous render were just drawn (or returned): stagger them in.
  const delays = new Map();
  let n = 0;
  for (const u of hand) if (!seen.current?.has(u.u)) delays.set(u.u, n++ * 0.09);

  useLayoutEffect(() => {
    seen.current = new Set(hand.map((u) => u.u));
    // Remember where each card is, so a card that leaves the hand can fly from there.
    handRects.clear();
    document.querySelectorAll('.wb-hand .card[data-u]').forEach((el) => {
      handRects.set(Number(el.dataset.u), el.getBoundingClientRect());
    });
  });

  return (
    <div className="lower wb-bottom">
      <div className="wb-handbar">
        <b>YOUR HAND · {hand.length}</b>
        <span>
          {sel
            ? 'Drop or click on a highlighted front'
            : phase === 'deploy' ? 'Drag a unit onto a front, or click a unit then a front' : 'Review the battlefield'}
        </span>
        <button className="btn" onClick={() => act('deck')}>Roster {S.decks[0].length}</button>
        <MusicButton />
        <button className="btn" onClick={() => imm('fx')}>FX {audioState.fx ? 'ON' : 'OFF'}</button>
      </div>
      <div className={`hand wb-hand ${phase === 'deploy' ? 'can-drag' : ''}`} style={{ '--hc': Math.max(1, hand.length) }}>
        {hand.length
          ? hand.map((u) => (
            <HandCard
              key={u.u}
              u={u}
              delay={delays.get(u.u)}
              selected={S.selected === u.u}
              poor={[0, 1, 2].every((l) => unitCost(u, 0, l, queuedAt(l)) > remain)}
              canDrag={phase === 'deploy'}
            />
          ))
          : 'No cards in hand.'}
      </div>
    </div>
  );
}
