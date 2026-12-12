// Imperative card effects: flights between screen positions, flips and landing bumps.
//
// Board slots sit inside fronts with overflow: hidden, so a card can't visibly travel from
// the hand to the board inside the normal layout. Instead, a slot that has just mounted
// hides itself, a clone flies from the source position to it on a fixed-position layer
// above the page, and the slot reappears when the clone lands (a FLIP animation).

export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Last on-screen rect of each card in the player's hand, keyed by unit id. */
export const handRects = new Map();
/** Where a dragged card was released, keyed by unit id. Takes priority over handRects. */
export const dropRects = new Map();
/** The unit being dragged out of the hand, if any. */
export const drag = { u: null };

const FLIGHT_MS = 380;
const FLIP_MS = 560;

/** Where enemy cards come from: the last card back in the enemy hand. */
export function enemyHandRect() {
  const el = document.querySelector('.enemy-hand .hidden-card:last-child') || document.querySelector('.enemy-hand');
  return el?.getBoundingClientRect();
}

/** Where a unit of the player's came from, if it just left the hand. */
export function takePlayerSource(u) {
  const rect = dropRects.get(u) || handRects.get(u);
  dropRects.delete(u);
  return rect;
}

/**
 * Fly a copy of `target` from the `from` rect to where `target` sits, then reveal `target`.
 * `prepare` can adjust the copy (e.g. turn it face down). Resolves when it has landed.
 */
export function flyCard(target, from, { delay = 0, prepare } = {}) {
  const to = target.getBoundingClientRect();
  if (reducedMotion() || !from || !to.width) return Promise.resolve();

  const clone = target.cloneNode(true);
  clone.classList.add('fx-flyer');
  prepare?.(clone);
  Object.assign(clone.style, {
    left: `${to.left}px`,
    top: `${to.top}px`,
    width: `${to.width}px`,
    height: `${to.height}px`,
  });
  document.body.append(clone);
  target.style.visibility = 'hidden';

  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  const sx = from.width / to.width;
  const sy = from.height / to.height;
  const flight = clone.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy}) rotate(-6deg)`, boxShadow: '0 18px 30px #000c' },
      { transform: 'translate(0, -10px) scale(1.12) rotate(1deg)', boxShadow: '0 14px 24px #000b', offset: 0.78 },
      { transform: 'none', boxShadow: '0 2px 4px #0008' },
    ],
    { duration: FLIGHT_MS, delay, easing: 'cubic-bezier(.25,.75,.3,1)', fill: 'both' },
  );
  return flight.finished
    .catch(() => {})
    .then(() => {
      clone.remove();
      target.style.visibility = '';
      bump(target);
    });
}

/** A small squash when a card lands. */
export function bump(el) {
  if (reducedMotion()) return;
  el.animate(
    [{ transform: 'scale(1.08)' }, { transform: 'scale(.97)' }, { transform: 'none' }],
    { duration: 220, easing: 'ease-out' },
  );
}

/** Brief glow on a face-up card as deployments are revealed. */
export function revealPulse(el, delay = 0) {
  if (reducedMotion()) return;
  el.animate(
    [{ filter: 'brightness(1)' }, { filter: 'brightness(1.6)', offset: 0.3 }, { filter: 'brightness(1)' }],
    { duration: 500, delay, easing: 'ease-out' },
  );
}

/**
 * Turn a face-down card (its .flip-inner showing the back) face up.
 *
 * Only the transform animates on .flip-inner: any filter there would flatten its 3D
 * context, and both faces would then show (the front mirrored). The flash of light runs
 * on the slot instead.
 */
export function flipUp(slot, delay = 0) {
  const inner = slot.querySelector('.flip-inner');
  if (!inner) return;
  if (reducedMotion()) {
    inner.style.transform = '';
    return;
  }
  inner.style.transform = 'rotateY(180deg)';
  const run = () => {
    inner.style.transform = '';
    inner.animate(
      [
        { transform: 'rotateY(180deg) scale(1)' },
        { transform: 'rotateY(90deg) scale(1.12)', offset: 0.5 },
        { transform: 'rotateY(0deg) scale(1)' },
      ],
      { duration: FLIP_MS, easing: 'cubic-bezier(.45,.05,.35,1)' },
    );
    slot.animate(
      [
        { filter: 'brightness(1)' },
        { filter: 'brightness(1.5)', offset: 0.55 },
        { filter: 'brightness(1)' },
      ],
      { duration: FLIP_MS + 150, easing: 'ease-out' },
    );
  };
  if (delay) setTimeout(run, delay);
  else run();
}

/** Show a slot's back face, for copies that should fly face down. */
export const faceDown = (el) => {
  const inner = el.querySelector('.flip-inner');
  if (inner) inner.style.transform = 'rotateY(180deg)';
};

// ---------------------------------------------------------------- leaving the board

/** Where board units were when their slot unmounted, for units that moved lanes. */
const boardRects = new Map();

export function rememberBoardRect(u, rect) {
  boardRects.set(u, { rect, at: performance.now() });
}

/** Where a unit that just moved lanes came from (only if it moved this instant). */
export function takeBoardSource(u) {
  const hit = boardRects.get(u);
  boardRects.delete(u);
  return hit && performance.now() - hit.at < 500 ? hit.rect : null;
}

/**
 * Play a card leaving the board, on a copy (the real slot is already being removed).
 * kind: 'destroyed' (flash, shake, crumple), 'hand' (lifts away towards the bottom),
 * 'removed' (fades out).
 */
export function leaveBoard(el, kind, attackerId = null) {
  if (reducedMotion()) return;
  const rect = el.getBoundingClientRect();
  if (!rect.width) return;
  const clone = el.cloneNode(true);
  clone.classList.add('fx-flyer');
  clone.classList.remove('resolving');
  Object.assign(clone.style, {
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    visibility: 'visible',
  });
  document.body.append(clone);
  const frames = {
    destroyed: [
      { transform: 'none', filter: 'brightness(1)', opacity: 1 },
      { transform: 'translateX(-4px) rotate(-3deg)', filter: 'brightness(2.2) sepia(1) saturate(4) hue-rotate(-30deg)', opacity: 1, offset: 0.15 },
      { transform: 'translateX(4px) rotate(3deg)', filter: 'brightness(1.6) sepia(1) saturate(3) hue-rotate(-30deg)', opacity: 1, offset: 0.3 },
      { transform: 'translateY(10px) scale(.82) rotate(-8deg)', filter: 'brightness(.4) grayscale(1)', opacity: 0.9, offset: 0.65 },
      { transform: 'translateY(26px) scale(.6) rotate(-14deg)', filter: 'brightness(.2) grayscale(1)', opacity: 0 },
    ],
    hand: [
      { transform: 'none', opacity: 1 },
      { transform: 'translateY(60px) scale(.8)', opacity: 0 },
    ],
    removed: [
      { transform: 'none', opacity: 1 },
      { transform: 'scale(1.15)', opacity: 0, filter: 'brightness(2)' },
    ],
  }[kind];
  if (kind === 'destroyed') {
    const attacker = attackerId != null && document.querySelector(`.wb-slots .slot[data-u="${attackerId}"]`);
    if (attacker && attacker !== el) muzzleFlash(attacker);
    sparks(rect);
    smoke(rect);
  }
  const anim = clone.animate(frames, { duration: kind === 'destroyed' ? 750 : 450, easing: 'ease-in', fill: 'forwards' });
  anim.finished.catch(() => {}).then(() => clone.remove());
}

/** Pop a changed power number: green if it went up, red if down. */
export function powerPop(el, up) {
  if (reducedMotion() || !el) return;
  el.animate(
    [
      { transform: 'scale(1)', color: '' },
      { transform: 'scale(1.7)', color: up ? '#b9f28c' : '#ff8a73', offset: 0.35 },
      { transform: 'scale(1)', color: '' },
    ],
    { duration: 650, easing: 'ease-out' },
  );
}

// ---------------------------------------------------------------- combat effects

/** A short-lived element on the fixed effects layer, removed when its animation ends. */
function puff(className, rect, frames, options, style = {}) {
  const el = document.createElement('div');
  el.className = `fx-particle ${className}`;
  Object.assign(el.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, ...style });
  document.body.append(el);
  const anim = el.animate(frames, { fill: 'forwards', ...options });
  anim.finished.catch(() => {}).then(() => el.remove());
  return el;
}

/** Muzzle flash on the card doing the shooting. */
export function muzzleFlash(el) {
  if (reducedMotion() || !el) return;
  const r = el.getBoundingClientRect();
  if (!r.width) return;
  const size = r.width * 1.6;
  puff('fx-flash', { left: r.left + r.width / 2 - size / 2, top: r.top + r.height / 2 - size / 2, width: size, height: size }, [
    { opacity: 0, transform: 'scale(.3)' },
    { opacity: 1, transform: 'scale(1)', offset: 0.18 },
    { opacity: 0, transform: 'scale(1.25)' },
  ], { duration: 380, easing: 'ease-out' });
}

/** Sparks thrown out from a hit card. */
export function sparks(rect) {
  if (reducedMotion()) return;
  const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + 0.3 * Math.sin(i * 7.1);
    const dist = rect.width * (0.6 + 0.5 * ((i * 37) % 10) / 10);
    puff('fx-spark', { left: cx - 2, top: cy - 2, width: 4, height: 4 }, [
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist + 18}px) scale(.3)`, opacity: 0 },
    ], { duration: 450 + (i % 3) * 90, easing: 'cubic-bezier(.2,.7,.4,1)' });
  }
}

/** Smoke rising where a card was destroyed. */
export function smoke(rect) {
  if (reducedMotion()) return;
  for (let i = 0; i < 3; i++) {
    const size = rect.width * (0.9 + i * 0.25);
    puff('fx-smoke', {
      left: rect.left + rect.width / 2 - size / 2 + (i - 1) * rect.width * 0.2,
      top: rect.top + rect.height / 2 - size / 2,
      width: size,
      height: size,
    }, [
      { opacity: 0, transform: 'translateY(0) scale(.4)' },
      { opacity: 0.75, transform: 'translateY(-8px) scale(.8)', offset: 0.25 },
      { opacity: 0, transform: `translateY(-${40 + i * 14}px) scale(1.4)` },
    ], { duration: 1500 + i * 250, delay: 120 + i * 140, easing: 'ease-out' });
  }
}

/** Shake a front when control changes; tinted for who now holds it. */
export function shake(el, who) {
  if (reducedMotion() || !el) return;
  const glow = who === 'ally' ? '#9fd27a' : who === 'enemy' ? '#ff6b52' : '#e8d39a';
  el.animate([
    { transform: 'translate(0,0)', boxShadow: '0 0 0 0 transparent' },
    { transform: 'translate(-5px,2px)', boxShadow: `0 0 0 3px ${glow}`, offset: 0.12 },
    { transform: 'translate(5px,-2px)', offset: 0.28 },
    { transform: 'translate(-3px,1px)', offset: 0.45 },
    { transform: 'translate(2px,0)', boxShadow: `0 0 18px 2px ${glow}`, offset: 0.62 },
    { transform: 'translate(0,0)', boxShadow: '0 0 0 0 transparent' },
  ], { duration: 520, easing: 'ease-out' });
}

// ---------------------------------------------------------------- depot

/** Copy of an element on the fixed effects layer, at the same place. */
function ghost(el) {
  const rect = el.getBoundingClientRect();
  const clone = el.cloneNode(true);
  clone.classList.add('fx-flyer');
  Object.assign(clone.style, {
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    margin: 0,
  });
  document.body.append(clone);
  return { clone, rect };
}

/** A recruited card flies into the roster. */
export function flyToTarget(el, target) {
  if (reducedMotion() || !el || !target) return;
  const { clone, rect } = ghost(el);
  const to = target.getBoundingClientRect();
  const dx = to.left + to.width / 2 - (rect.left + rect.width / 2);
  const dy = to.top + to.height / 2 - (rect.top + rect.height / 2);
  const anim = clone.animate([
    { transform: 'translate(0,0) scale(1) rotate(0)', opacity: 1 },
    { transform: `translate(${dx * 0.35}px, ${dy * 0.35 - 60}px) scale(.8) rotate(-6deg)`, opacity: 1, offset: 0.4 },
    { transform: `translate(${dx}px, ${dy}px) scale(.12) rotate(4deg)`, opacity: 0.2 },
  ], { duration: 700, easing: 'cubic-bezier(.4,0,.5,1)', fill: 'forwards' });
  anim.finished.catch(() => {}).then(() => {
    clone.remove();
    target.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)', filter: 'brightness(1.4)' }, { transform: 'scale(1)' }], { duration: 300 });
  });
}

/** Old offers are swept off the crates before new ones are dealt. */
export function sweepAway(els) {
  if (reducedMotion()) return;
  els.forEach((el, i) => {
    const { clone } = ghost(el);
    const anim = clone.animate([
      { transform: 'translate(0,0) rotate(0)', opacity: 1 },
      { transform: `translate(${-260 - i * 60}px, ${40 + i * 25}px) rotate(${-20 - i * 8}deg)`, opacity: 0 },
    ], { duration: 420, delay: i * 60, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'both' });
    anim.finished.catch(() => {}).then(() => clone.remove());
  });
}
