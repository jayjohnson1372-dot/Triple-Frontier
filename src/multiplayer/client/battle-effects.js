/* Transient visual state. No cosmetic detail can change a ranked result. */
import FrontierBattleGazette from './battle-gazette.js';

const terrains = ['village', 'bridge', 'airfield'];
const abilityTypes = {
  shockmortar: 'barrage', carpet: 'barrage', incindiary: 'barrage', rocket: 'barrage', chief: 'barrage',
  reinforce: 'reinforce', rescue: 'reinforce', deployer: 'reinforce', junker: 'reinforce',
  fieldcommander: 'reinforce', armsdealer: 'reinforce', twinster: 'reinforce', pathrazer: 'reinforce'
};
const priorities = {guard: 1, strike: 2, barrage: 3, capture: 4};
const cacheKey = 'tf-ranked-effects-v2';

function create() {
  return {controls: null, scars: terrains.map(() => []), moment: null, seq: 0};
}

function load(key) {
  try {
    const data = JSON.parse(localStorage.getItem(cacheKey) || '{}')[key];
    const moment = data?.moment;
    if (Number.isInteger(data?.seq) && Array.isArray(data.scars) && data.scars.length === terrains.length &&
        data.scars.every(row => Array.isArray(row) && row.length <= 8 && row.every(mark => mark && Number.isFinite(mark.x) && Number.isFinite(mark.y))) &&
        (!moment || (Array.isArray(moment.ownUnits) && Array.isArray(moment.foeUnits) && Number.isInteger(moment.round)))) return data;
  } catch { /* Cosmetic history is optional when storage is unavailable. */ }
  return create();
}

function save(key, state) {
  try {
    const history = Object.entries(JSON.parse(localStorage.getItem(cacheKey) || '{}'))
      .filter(([id]) => id !== key).slice(-11);
    history.push([key, state]);
    localStorage.setItem(cacheKey, JSON.stringify(Object.fromEntries(history)));
  } catch { /* A full or unavailable store never interrupts an order. */ }
}

function kind(event) {
  switch (event.kind) {
    case 'deploy': return event.card === 'survivor' ? 'reinforce' : 'enter';
    case 'move': return 'enter';
    case 'fortify': return 'guard';
    case 'suppress': return 'barrage';
    case 'blast': return abilityTypes[event.card] === 'barrage' ? 'barrage' : 'strike';
    case 'destroy': return abilityTypes[event.source] === 'barrage' ? 'barrage' : 'strike';
    case 'reveal': return abilityTypes[event.card] === 'reinforce' ? 'reinforce' : null;
    case 'reinforce': return 'reinforce';
    default: return null;
  }
}

function preferredMoment(state, type, lane, frame) {
  const priority = priorities[type];
  if (!priority || priority < (priorities[state.moment?.type] || 0)) return;
  const enemy = 1 - frame.mine;
  state.moment = {
    lane, type, round: frame.round, own: frame.totals[frame.mine][lane], foe: frame.totals[enemy][lane],
    ownUnits: frame.board[frame.mine][lane].map(unit => unit.id),
    foeUnits: frame.board[enemy][lane].map(unit => unit.id), scars: state.scars[lane].length
  };
}

function absorb(state, events, frame, {historical = false, checkControl = true} = {}) {
  const beats = [];
  const slots = terrains.map(() => 0);
  const now = Date.now();

  for (const event of events) {
    if (Number.isInteger(event.seq)) {
      if (event.seq <= state.seq) continue;
      state.seq = event.seq;
    }
    const {lane, seat} = event;
    const type = kind(event);
    if (!type || !terrains[lane] || ![0, 1].includes(seat)) continue;
    const targetSide = ['suppress', 'blast'].includes(event.kind) ? 1 - seat : seat;
    const own = targetSide === frame.mine;
    const slot = Number.isInteger(event.slot) && event.slot >= 0 ? Math.min(event.slot, 4) : null;
    const x = slot === null ? 42 + (slots[lane] % 3) * 9 : 11 + slot * 19.5;
    const y = own ? 70 : 29;
    const heavy = type === 'barrage' || event.heavy === true;
    const delay = Math.min(slots[lane]++, 5) * 110 + (['strike', 'barrage'].includes(type) ? 160 : 0);
    if (event.kind === 'destroy' || event.kind === 'suppress') {
      const scars = state.scars[lane];
      scars.push({x, y, heavy, at: historical ? 0 : now + delay, rotation: (scars.length % 3 - 1) * 17});
      if (scars.length > 8) scars.shift();
    }
    if (!historical) {
      preferredMoment(state, type, lane, frame);
      if (slots[lane] <= 10) {
        beats.push({...event, type, x, y, heavy, delay, own, expires: now + delay + 1000});
      }
    }
  }

  if (checkControl) {
    const controls = terrains.map((_, lane) => Math.sign(frame.totals[frame.mine][lane] - frame.totals[1 - frame.mine][lane]));
    if (!historical && state.controls) controls.forEach((control, lane) => {
      if (!control || !state.controls[lane] || control === state.controls[lane]) return;
      const delay = 230 + Math.min(slots[lane], 4) * 95;
      preferredMoment(state, 'capture', lane, frame);
      beats.push({type: 'capture', lane, x: 50, y: 51, own: control > 0, delay, expires: now + delay + 1000});
    });
    // The last side to lead the front remains the reference through a tie.
    state.controls = controls.map((control, lane) => control || state.controls?.[lane] || 0);
  }
  return beats;
}

function paint(root, state, beats, {selector, enabled, art}) {
  const fronts = root.querySelectorAll(selector);
  if (fronts.length !== terrains.length) return;
  const now = Date.now();

  fronts.forEach((front, lane) => {
    front.dataset.battleTerrain = terrains[lane];
    front.dataset.battleMotion = enabled ? 'on' : 'off';
    const header = front.querySelector('.tf-control');
    const banner = document.createElement('i');
    banner.className = 'battle-banner';
    banner.setAttribute('aria-hidden', 'true');
    header?.prepend(banner);

    const atmosphere = document.createElement('div');
    atmosphere.className = 'battle-atmosphere';
    atmosphere.setAttribute('aria-hidden', 'true');
    const scars = document.createElement('div');
    scars.className = 'battle-scars';
    scars.setAttribute('aria-hidden', 'true');
    for (const mark of state.scars[lane]) {
      const scar = document.createElement('i');
      scar.className = 'battle-scar' + (mark.heavy ? ' battle-scar-heavy' : '') +
        (enabled && mark.at > now - 1400 ? ' battle-scar-hot' : '');
      place(scar, mark.x, mark.y, Math.max(0, mark.at - now));
      scar.style.setProperty('--scar-rotation', mark.rotation + 'deg');
      scars.append(scar);
    }
    front.prepend(atmosphere, scars);
    if (!enabled) return;
    const animatedUnits = new Set();
    for (const beat of beats) {
      if (beat.lane !== lane || beat.expires <= now) continue;
      const delay = beat.expires - 1000 - now;
      if (beat.type === 'enter' || beat.type === 'guard' || beat.type === 'reinforce') {
        const unit = [...front.querySelectorAll('[data-battle-card]')].reverse().find(el => !animatedUnits.has(el) &&
          el.dataset.battleCard === beat.card && Number(el.dataset.battleSeat) === beat.seat &&
          (beat.unit == null || Number(el.dataset.battleUnit) === beat.unit));
        if (unit) {
          animatedUnits.add(unit);
          unit.classList.add('battle-enter');
          unit.style.setProperty('--beat-delay', delay + 'ms');
        }
      }
      if (beat.type === 'enter') continue;
      const mark = document.createElement('div');
      mark.className = 'battle-beat battle-beat-' + beat.type;
      mark.dataset.battleSide = beat.own ? 'friendly' : 'hostile';
      mark.setAttribute('aria-hidden', 'true');
      place(mark, beat.x, beat.y, delay);
      mark.append(document.createElement('i'));
      front.append(mark);
      if (beat.type === 'capture' || beat.heavy) {
        front.classList.add('battle-focus');
        front.style.setProperty('--beat-delay', delay + 'ms');
      }
      if (beat.type === 'capture') front.classList.add('battle-capture');
      if (beat.kind === 'destroy' && art(beat.card)) {
        const ghost = document.createElement('div');
        ghost.className = 'battle-ghost';
        ghost.dataset.battleSide = beat.own ? 'friendly' : 'hostile';
        ghost.setAttribute('aria-hidden', 'true');
        place(ghost, beat.x, beat.y, delay);
        const image = document.createElement('img');
        image.src = art(beat.card);
        image.alt = '';
        ghost.append(image);
        front.append(ghost);
        setTimeout(() => ghost.remove(), beat.expires - now);
      }
      setTimeout(() => mark.remove(), beat.expires - now);
    }
  });
}

function place(el, x, y, delay) {
  el.style.setProperty('--x', x + '%');
  el.style.setProperty('--y', y + '%');
  el.style.setProperty('--beat-delay', delay + 'ms');
}

function gazette(state, frame, names, art, outcome) {
  const enemy = 1 - frame.mine;
  const moment = state?.moment;
  return FrontierBattleGazette.panel({
    outcome, round: moment?.round || frame.round, focus: moment?.lane, moment: moment?.type, momentRound: moment?.round,
    fronts: names.map((name, lane) => {
      const scene = moment?.lane === lane ? moment : {
        own: frame.totals[frame.mine][lane], foe: frame.totals[enemy][lane],
        ownUnits: frame.board[frame.mine][lane].map(unit => unit.id),
        foeUnits: frame.board[enemy][lane].map(unit => unit.id), scars: state?.scars[lane]?.length || 0
      };
      return {
        ...scene, name, terrain: art(terrains[lane]),
        ownUnits: scene.ownUnits.map(art).filter(Boolean),
        foeUnits: scene.foeUnits.map(art).filter(Boolean)
      };
    })
  });
}

export default Object.freeze({create, load, save, absorb, paint, gazette});
