// Game engine: rules, AI and campaign flow, ported from the original single-file build.
//
// The engine keeps one mutable state object `S` (as the original did). Every call to
// `render()` bumps a version number and notifies React (see useGame in App.jsx), which
// re-renders from the current state. Units carry a stable `u` id, used as React keys so
// components can animate units as they enter, move and leave.
import {
  D, rows, modifiers, enemyTiers,
  CAMPAIGN_LENGTH, STARTER_DECK, BASE_RECRUITS,
} from './data.js';
import { locationSheets } from './assets.js';
import { audioState, soundCue, playPing } from './audio.js';
import { reducedMotion } from './fx.js';
import { prefs, speedFactor } from './prefs.js';

// ---------------------------------------------------------------- store

let version = 0;
const listeners = new Set();
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));
export const getVersion = () => version;
export function render() {
  version++;
  listeners.forEach((fn) => fn());
}

// ---------------------------------------------------------------- state

/** Main game state. Replaced wholesale by start(). */
export let S;
/** Enemy line-up for each of the campaign's operations. */
export let stages = [];
/** Names of the three fronts in the current battle. */
export const names = ['Ruined Village', 'River Crossing', 'Eastern Front'];
/** Tactical mode adds a random terrain modifier per front (off in the shipped game). */
export let tactical = false;
export let mainMenu = true;
/** Campaign map location the player picked for the next operation. */
export let picked = null;
/** Overlays that sit on top of any screen. */
export const ui = { intel: false, settings: false, tutorial: false, guide: false };

let uid = 0;

const locationNames = [
  'River Crossing', 'Train Yard', 'Coastal Defense', 'Forest Ambush', 'Village Ruins', 'Airfield',
  'Factory Complex', 'Hill 412', 'River Docks', 'Snowbound Pass', 'Desert Outpost', 'City Offensive',
  'Mountain Stronghold', 'Railway Junction', 'Beach Landing', 'Farmland', 'Canyon Pass', 'Oil Refinery',
  'Bunker Line', 'Bridgehead', 'Airfield Raid', 'Town Square', 'Frozen Front', 'Jungle Outpost',
  'Ruined Cathedral Square', 'Power Plant', 'Canal Locks', 'Quarry', 'Lighthouse Point', 'Radar Station',
  'Bridge Ruins', 'Munitions Depot', 'Frozen River', 'Volcanic Ridge', 'Tea Plantation', 'Desert Airstrip',
];
export const locationPool = locationNames.map((name, index) => [name, locationSheets[Math.floor(index / 12)], index % 12]);
/** The selected locations remain fixed for the whole battle and its report. */
export const terrainArt = () => S.locations || locationPool.slice(0, 3);

// ---------------------------------------------------------------- helpers

export const def = (u) => D[u.id];
const mk = (id) => ({ id, u: ++uid });
export const shuffle = (a) => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

function terrainPower(t, l) {
  const m = S.mods?.[l];
  return tactical && m?.t === t ? m.p : 0;
}

function log(t) {
  S.logSeq = (S.logSeq || 0) + 1;
  S.logs.unshift(t);
  S.logs = S.logs.slice(0, 40);
}

const discoveryKey = 'triple-frontier-discovered-v1';
const encounterKey = 'triple-frontier-encountered-v1';
function rememberCards(ids) {
  let changed = false;
  for (const id of ids) if (D[id] && !S.discovered.has(id)) { S.discovered.add(id); changed = true; }
  if (changed) try { localStorage.setItem(discoveryKey, JSON.stringify([...S.discovered])); } catch { /* storage may be unavailable */ }
}

function draw(s, n) {
  while (n-- && S.pile[s].length && S.hand[s].length < 7) S.hand[s].push(S.pile[s].pop());
}

// ---------------------------------------------------------------- campaign

function campaignStages() {
  const first = shuffle(enemyTiers[0]).slice(0, 5);
  const second = shuffle(enemyTiers[1]).slice(0, 5);
  const third = shuffle(enemyTiers[2]).slice(0, 6);
  return [...first, ...second, ...third];
}

export const stage = () => stages[Math.min(Math.max(S.battle - 1, 0), CAMPAIGN_LENGTH - 1)];

export function start(newCampaign = false) {
  mainMenu = true;
  picked = null;
  ui.reportAnimating = false;
  const allStages = enemyTiers.flat();
  const orderKey = 'triple-frontier-order-v2';
  let saved;
  try { saved = !newCampaign && JSON.parse(localStorage.getItem(orderKey)); } catch { /* storage unavailable */ }
  const restored = Array.isArray(saved) && saved.length === CAMPAIGN_LENGTH ? saved.map((name) => allStages.find((v) => v.n === name)) : [];
  const validOrder = restored.length === CAMPAIGN_LENGTH && restored.every((entry, i) =>
    entry && enemyTiers[Math.min(2, Math.floor(i / 5))].includes(entry)) && new Set(saved).size === CAMPAIGN_LENGTH;
  stages = validOrder ? restored : campaignStages();
  try { localStorage.setItem(orderKey, JSON.stringify(stages.map((v) => v.n))); } catch { /* storage unavailable */ }
  stages.forEach((v, i) => (v.mapId = i));
  let discovered = [], encountered = [];
  try {
    if (newCampaign) { localStorage.removeItem(discoveryKey); localStorage.removeItem(encounterKey); }
    else { discovered = JSON.parse(localStorage.getItem(discoveryKey) || '[]'); encountered = JSON.parse(localStorage.getItem(encounterKey) || '[]'); }
  } catch { /* storage may be unavailable */ }
  S = {
    discovered: new Set([...STARTER_DECK, ...(Array.isArray(discovered) ? discovered.filter((id) => D[id]) : [])]),
    encountered: new Set(Array.isArray(encountered) ? encountered.filter((name) => allStages.some((enemy) => enemy.n === name)) : []),
    decks: [[...STARTER_DECK], [...STARTER_DECK]],
    score: [0, 0],
    stars: 0,
    battle: 0,
    logs: [],
    preview: null,
    history: [],
    trainingStep: prefs.tutorialEnabled !== false ? 'map-goal' : null,
    phase: 'map',
  };
  render();
}

function battle() {
  S.battle++;
  if (stage()) { S.encountered.add(stage().n); try { localStorage.setItem(encounterKey, JSON.stringify([...S.encountered])); } catch { /* storage may be unavailable */ } }
  S.locations = shuffle(locationPool).slice(0, 3);
  terrainArt().forEach(([n], l) => (names[l] = n));
  S.dingosDone = false;
  S.decks[1] = stage().d.filter((id) => D[id]);
  S.mods = shuffle(modifiers).slice(0, 3);
  S.round = 1;
  S.extra = [0, 0];
  S.played = [[], []];
  S.board = [[[], [], []], [[], [], []]];
  S.destroyed = [[], []];
  S.delayed = [];
  S.unused = [0, 0]; // supply left unspent this battle, per side (Raptor-27)
  S.pile = S.decks.map((x) => shuffle(x).map(mk));
  S.hand = [[], []];
  draw(0, 5);
  draw(1, 5);
  log('Battle ' + S.battle + ' begins — ' + stage().n + ' (' + S.decks[1].length + ' enemy cards).');
  begin();
  if (S.battle === 1 && S.trainingStep) {
    S.trainingStep = 'battle-card-wait';
    const example = S.hand[0][0];
    S.trainingCardId = example?.id;
    S.selected = example?.u ?? null;
    render();
  }
}

function begin() {
  S.q = [[], []];
  S.budget = [0, 1].map((s) => S.round + S.extra[s] + S.board[s].flat().filter((u) => u.id === 'truck').length);
  S.extra = [0, 0];
  S.spent = 0;
  S.selected = null;
  S.phase = 'deploy';
  S.pending = null;
  S.endEffectsDone = false;
  S.known = [];
  S.scouted = [];
  S.flips = new Map();
  S.active = null;
  clearTimeout(stepTimer);
  for (const s of [0, 1]) {
    for (const u of S.board[s].flat().filter((v) => v.id === 'scout')) {
      const h = S.hand[1 - s];
      if (h.length && s === 0) log('Scout revealed ' + def(h[Math.floor(Math.random() * h.length)]).n + ' in the enemy hand.');
    }
  }
  S.enemyCommitted = S.round % 2 === 0 || S.board[0].flat().some((v) => v.id === 'scanner');
  if (S.enemyCommitted) S.q[1] = plan();
  render();
}

// ---------------------------------------------------------------- power

/** Supply cost of unit u at location l for side s, given units already queued there. */
export function unitCost(u, s, l, queued = []) {
  const discount = u.id === 'airchief'
    ? 2 * S.board[s][l].concat(queued).filter((v) => v !== u && def(v).t === 'F').length
    : 0;
  return Math.max(0, def(u).c - discount);
}

/** Units the player has queued at location l this round. */
export const queuedAt = (l) => S.q[0].filter((x) => x.l === l).map((x) => x.u);

export function power(u, s, l) {
  const a = S.board[s][l], e = S.board[1 - s][l], d = def(u);
  let p = d.p + (u.bonus || 0);
  if (d.t === 'G') p += 2 * a.filter((v) => v !== u && v.id === 'commander').length;
  if (d.t === 'A') p += 2 * a.filter((v) => v !== u && v.id === 'goliath').length;
  if (u.id === 'machine') p += a.filter((v) => v.id === 'infantry').length;
  if (u.id === 'anti' && e.some((v) => def(v).t === 'A')) p += 3;
  if (u.id === 'artillery') p += 2 * e.filter((v) => def(v).t === 'G').length;
  if (u.id === 'jeep' && a.some((v) => def(v).t === 'G')) p += 2;
  if (u.id === 'siege') p += 5 - e.length;
  if (u.id === 'interceptor' && e.some((v) => def(v).t === 'F')) p += 3;
  if (u.id === 'squadron') p += 2 * a.filter((v) => v !== u && def(v).t === 'F').length;
  if (u.id === 'escort') p += 2 * a.filter((v) => v !== u && def(v).t === 'F').length;
  if (d.t === 'F') p += 2 * a.filter((v) => v !== u && v.id === 'warblimp').length;
  if (u.id === 'mad') p += 2 * a.filter((v) => def(v).t === 'A').length;
  if (u.id === 'huntsman') p += e.filter((v) => def(v).t === 'A').length;
  if (['infantry', 'rifle'].includes(u.id)) p += a.filter((v) => v.id === 'armescort').length;
  if (d.t === 'G') p -= a.concat(e).filter((v) => v !== u && v.id === 'gas').length;
  if (u.id === 'squadleader') p -= S.hand[s].length;
  if (u.id === 'valor' && a.length === 1) p += 3;
  if (u.id === 'raptor') p += S.unused[s];
  p += terrainPower(d.t, l);
  if (d.t === 'F' && e.some((v) => v.id === 'flak')) p = Math.max(0, p - 2 * e.filter((v) => v.id === 'flak').length);
  return p;
}

/** Current value of a visible card, including location effects while it is in play. */
export function visiblePower(u) {
  for (let side = 0; side < (S.board?.length ?? 0); side++) {
    for (let lane = 0; lane < S.board[side].length; lane++) {
      if (S.board[side][lane].includes(u)) return power(u, side, lane);
    }
  }
  return def(u).p + (u.bonus || 0);
}

export const total = (s, l) =>
  S.board[s][l].reduce((n, u) => n + power(u, s, l), 0) +
  3 * S.board[s].reduce((n, a, k) => n + (k === l ? 0 : a.filter((v) => v.id === 'rocket').length), 0);

// ---------------------------------------------------------------- enemy AI

function plan() {
  let money = S.budget[1], q = [], pool = [...S.hand[1]];
  // Only public board information is used: queued player cards remain hidden.
  while (pool.length) {
    let best = null, bestScore = -Infinity;
    for (const u of pool) for (let l = 0; l < 3; l++) {
      const local = q.filter((x) => x.l === l).map((x) => x.u);
      const allies = S.board[1][l].concat(local), enemies = S.board[0][l];
      const cost = unitCost(u, 1, l, local), d = def(u);
      if (cost > money || !legal(u, 1, l, local)) continue;
      const enemyPower = (v) => power(v, 0, l);
      const targets = enemies.filter((v) => {
        const t = def(v).t, p = enemyPower(v);
        return (u.id === 'mortar' && t === 'G') || (u.id === 'sniper' && t === 'G' && p <= 2) ||
          (u.id === 'airstriker' && t === 'G') || (u.id === 'sherman' && t === 'G' && p >= 3) ||
          (u.id === 'fighter' && t === 'F' && def(v).c <= 3) || (u.id === 'turret' && t === 'F' && p <= 4) ||
          (u.id === 'dive' && t === 'A') || (u.id === 'carpet' && t === 'G' && p <= 2) ||
          (u.id === 'salvado' && t === 'F' && p < d.p);
      });
      const removers = ['mortar','sniper','airstriker','sherman','fighter','turret','dive','carpet','salvado'];
      let gain = Math.max(0, d.p + (u.bonus || 0) + terrainPower(d.t, l));
      if (u.id === 'saboteur') gain = 3;
      if (u.id === 'escort') gain += 2 * allies.filter((v) => def(v).t === 'F').length;
      if (u.id === 'commander') gain += 2 * allies.filter((v) => def(v).t === 'G').length;
      if (u.id === 'goliath') gain += 2 * allies.filter((v) => def(v).t === 'A').length;
      if (u.id === 'jeep' && allies.some((v) => def(v).t === 'G')) gain += 2;
      if (u.id === 'mad') gain += 2 * allies.filter((v) => def(v).t === 'A').length;
      if (u.id === 'harley' && local.some((v) => def(v).t === 'G')) gain += 2;
      if (u.id === 'flak') gain += enemies.filter((v) => def(v).t === 'F')
        .reduce((n, v) => n + Math.min(2, Math.max(0, enemyPower(v))), 0);
      if (u.id === 'armescort') gain += allies.filter((v) => ['infantry', 'rifle'].includes(v.id)).length;
      if (u.id === 'siege') gain += 5 - enemies.length;
      if (u.id === 'rocket') gain += 4;
      if (targets.length) gain += Math.max(...targets.map(enemyPower));
      const diff = total(1,l) + local.reduce((n,v) => n + Math.max(0,def(v).p + (v.bonus || 0)),0) - total(0,l);
      // The first few points that capture a front matter far more than excess power.
      let score = Math.min(gain, Math.max(0, 1 - diff)) * 1.8 + Math.min(gain, 4) * 0.4;
      if (diff > 4) score -= Math.min(diff - 4, 12) * 0.65;
      if (diff < -gain - 10) score -= 3;
      if (removers.includes(u.id)) score += targets.length ? 2 : -4;
      if (u.id === 'truck') score += Math.max(0, 7 - S.round) * 1.2;
      if (u.id === 'agitator') score += Math.max(0, 7 - S.round);
      if (u.id === 'armsdealer') score += Math.min(5, pool.length - 1) * 0.8;
      if (['recon','footman','veteran','rover','cruiser','bulldozer','supplyplane'].includes(u.id)) score += S.pile[1].length ? 1.5 : 0;
      if (['sweeper','littleman','flamethrower','fracker'].includes(u.id)) score += Math.min(S.hand[0].length, 2) * 0.7;
      if (u.id === 'chief') score += allies.reduce((n, v) => n - Math.max(1, def(v).p + (v.bonus || 0)) +
        (v.id === 'searchparty' && S.round < 7 ? 5 : 0), 0);
      if (u.id === 'hellcat') score += enemies.length;
      if (u.id === 'junker' || u.id === 'pathrazer' || u.id === 'deployer') {
        const open = Math.max(0, 4 - allies.length);
        const eligible = pool.filter((v) => v !== u && (u.id === 'pathrazer'
          ? def(v).t === 'F' && def(v).c <= 4
          : def(v).t === 'G' && def(v).c <= (u.id === 'junker' ? 3 : 4)));
        score += Math.min(open, eligible.length, u.id === 'junker' ? 2 : 1) * 1.5;
      }
      if (u.id === 'outpost' && S.round >= 6) score -= 3;
      if (u.id === 'airchief') score += (d.c - cost) * 0.5;
      if (u.id === 'twinster' && allies.length < 4) score += 4;
      if (['junker','deployer','pathrazer','twinster'].includes(u.id) && allies.length >= 4) score -= 4;
      if (allies.length >= 4 && pool.some((v) => v.id === 'airchief') && u.id !== 'airchief' && S.round < 6) score -= 2;
      score += Math.random() * 0.12 + cost * 0.08;
      if (score > bestScore) { bestScore = score; best = { u, l, cost }; }
    }
    if (!best || bestScore < -1) break;
    q.push(best); money -= best.cost; pool = pool.filter((u) => u !== best.u);
  }
  return q;
}

function deploy(l) {
  const u = S.hand[0].find((x) => x.u === S.selected);
  if (S.phase !== 'deploy' || !u) return;
  const cost = unitCost(u, 0, l, queuedAt(l));
  if (cost > S.budget[0] - S.spent || !legal(u, 0, l, queuedAt(l))) return;
  u.ready = false;
  S.q[0].push({ u, l, cost });
  S.hand[0] = S.hand[0].filter((x) => x !== u);
  S.spent += cost;
  S.selected = null;
  soundCue('deploy');
  render();
}

function undo() {
  const x = S.q[0].pop();
  if (!x) return;
  if (S.hand[0].length >= 7) { S.q[0].push(x); return; }
  S.hand[0].push(x.u);
  S.spent -= x.cost;
  render();
}

/** Can unit u be placed at location l for side s, given units already queued there? */
export function legal(u, s, l, queued = []) {
  const a = S.board[s][l].concat(queued);
  return a.length < 5 &&
    !(u.id === 'abrahm' && a.some((v) => def(v).t === 'G')) &&
    !(def(u).t === 'G' && a.some((v) => v.id === 'abrahm'));
}

// ---------------------------------------------------------------- effects

/** Destroy u. Returns true if it went to the discard (not shielded or evacuated). */
function kill(u, s, l, source, self = false) {
  const a = S.board[s][l];
  if (!a.includes(u)) return false;
  if (!self && u.id === 'support' && ['G', 'A'].includes(def(source).t)) return false;
  a.splice(a.indexOf(u), 1);
  if (S.hand[s].length < 7 && def(u).t === 'G' && a.some((v) => v.id === 'medic' && v.ready)) {
    S.hand[s].push(u);
    log(def(u).n + ' evacuated by Field Medic.');
    return false;
  }
  S.destroyed[s].push(u);
  log(def(u).n + ' destroyed.');
  if (u.id === 'searchparty') {
    draw(s, 1);
    S.extra[s] += 3;
    log('Search Party: +3 Supply next turn.');
  }
  for (const k of [0, 1]) {
    for (const v of S.board[k][l]) {
      if (v.id === 'planner' && def(u).t === 'G') {
        draw(k, 1);
        log('Battle Planner drew a card.');
      }
    }
  }
  return true;
}

function move(u, s, l, to) {
  if (S.board[s][to].length >= 5 || !S.board[s][l].includes(u)) return;
  S.board[s][l].splice(S.board[s][l].indexOf(u), 1);
  S.board[s][to].push(u);
  log(def(u).n + ' moved to ' + names[to] + '.');
}

/** Ask the player to pick one of opts (units or location indexes). */
function choose(prompt, opts, fn, skip = false) {
  if (!opts.length) return;
  S.pending = { prompt, opts, fn, skip };
}

function target(u, s, l, opts) {
  if (!opts.length) return;
  if (s === 0 && opts.length === 1) kill(opts[0], 1 - s, l, u);
  else if (s === 0) choose('Select enemy unit', opts, (v) => kill(v, 1 - s, l, u));
  else kill(opts.sort((a, b) => power(b, 1 - s, l) - power(a, 1 - s, l))[0], 1 - s, l, u);
}

function discarded(s, v) {
  S.hand[s] = S.hand[s].filter((x) => x !== v);
  S.destroyed[s].push(v);
  log(def(v).n + ' discarded.');
  for (const x of S.board[1 - s].flat()) if (x.id === 'scrapper' && x.ready) draw(1 - s, 1);
  // Discard triggers wait in the reveal queue, so they never interrupt a choice in progress.
  if (v.id === 'shadow') S.res.unshift({ u: v, s, job: () => { log('Shadow Force was discarded: its opponent discards 2 cards.'); discard(1 - s, () => discard(1 - s)); } });
  if (v.id === 'survivor') S.res.unshift({ u: v, s, job: () => deploySurvivor(v, s) });
}

function deploySurvivor(v, s) {
  const opts = [0, 1, 2].filter((l) => legal(v, s, l));
  const put = (l) => {
    if (!S.destroyed[s].includes(v) || !legal(v, s, l)) return;
    S.destroyed[s] = S.destroyed[s].filter((x) => x !== v);
    S.board[s][l].push(v);
    v.ready = true;
    log('Lone Survivor deployed from discard.');
  };
  if (s === 0) choose('Deploy Lone Survivor', opts, put);
  else if (opts.length) put(opts.sort((a, b) => total(s, a) - total(1 - s, a) - total(s, b) + total(1 - s, b))[0]);
}

function discard(s, after, targetLocation = null) {
  if (!S.hand[s].length) return;
  if (s === 0) {
    choose('Select a card to discard', [...S.hand[s]], (v) => {
      discarded(s, v);
      after?.(v);
    });
  } else {
    const discardValue = (v) => (v.id === 'shadow' ? -12 : 0) + (v.id === 'survivor' && S.board[s].some((lane) => lane.length < 5) ? -10 : 0) + def(v).p + def(v).c * 0.4 - (targetLocation === null ? 0 : S.board[1-s][targetLocation].some((enemy) => power(enemy, 1-s, targetLocation) === def(v).c) ? 8 : 0);
    const v = [...S.hand[s]].sort((a, b) => discardValue(a) - discardValue(b))[0];
    discarded(s, v);
    after?.(v);
  }
}

function removePermanent(s, v) {
  for (const arr of [S.hand[s], S.destroyed[s], S.pile[s], ...S.board[s]]) {
    const i = arr.indexOf(v);
    if (i >= 0) arr.splice(i, 1);
  }
  const i = S.decks[s].indexOf(v.id);
  if (i >= 0) S.decks[s].splice(i, 1);
  log(def(v).n + ' removed from deck.');
}

function transport(u, s, l, n, used = []) {
  const opts = S.board[s][l].filter((v) => v !== u && def(v).t === 'G' && !used.includes(v));
  const dest = [0, 1, 2].filter((k) => k !== l && S.board[s][k].length < 5);
  if (!n || !opts.length || !dest.length) return;
  if (s === 0) {
    choose('Choose Ground unit to transport', opts, (v) =>
      choose('Choose destination', dest, (k) => {
        move(v, s, l, k);
        transport(u, s, l, n - 1, [...used, v]);
      }, true), true);
  } else {
    move(opts[0], s, l, dest.sort((a, b) => total(s, a) - total(1 - s, a) - total(s, b) + total(1 - s, b))[0]);
    transport(u, s, l, n - 1, [...used, opts[0]]);
  }
}

function summonFromHand(s, l, n, pred, label) {
  const opts = S.hand[s].filter((v) => pred(v) && legal(v, s, l));
  if (!n || !opts.length || S.board[s][l].length >= 5) return;
  const playOne = (v) => {
    if (!legal(v, s, l) || !S.hand[s].includes(v)) return;
    S.hand[s] = S.hand[s].filter((x) => x !== v);
    v.ready = false;
    S.board[s][l].push(v);
    S.played[s].push({ u: v, l });
    S.res.unshift({ u: v, s, l });
    log(def(v).n + ' deployed by ' + label + '.');
  };
  if (s === 0) {
    choose('Choose a unit to deploy', opts, (v) => {
      playOne(v);
      summonFromHand(s, l, n - 1, pred, label);
    }, label !== 'Deployer');
  } else {
    opts.sort((x, y) => def(y).p - def(x).p);
    playOne(opts[0]);
    summonFromHand(s, l, n - 1, pred, label);
  }
}

function battleValue(side) {
  let wins = 0, margin = 0;
  for (let k = 0; k < 3; k++) {
    const a = total(0, k), b = total(1, k);
    if (side === 0) {
      if (a > b) wins++;
      margin += a - b;
    } else {
      if (b > a) wins++;
      margin += b - a;
    }
  }
  return wins * 100 + margin;
}

function bestMoveDest(u, s, from) {
  const opts = [0, 1, 2].filter((k) => k !== from && S.board[s][k].length < 5);
  if (!opts.length) return from;
  let best = from, score = battleValue(s);
  S.board[s][from].splice(S.board[s][from].indexOf(u), 1);
  for (const k of opts) {
    S.board[s][k].push(u);
    const val = battleValue(s);
    S.board[s][k].pop();
    if (val > score) {
      score = val;
      best = k;
    }
  }
  S.board[s][from].push(u);
  return best;
}

/** "When revealed" and on-play abilities. */
function ability(u, s, l) {
  const id = u.id, e = S.board[1 - s][l], a = S.board[s][l];
  if (id === 'recon') draw(s, 1);
  if (id === 'commando' || id === 'skirmisher') {
    if (id === 'skirmisher') removePermanent(s, u);
    const opts = [...S.hand[s], ...S.destroyed[s]];
    if (s === 0) choose('Remove a card permanently', opts, (v) => removePermanent(s, v));
    else if (opts.length) removePermanent(s, opts.sort((a, b) => def(a).p - def(b).p)[0]);
  }
  if (id === 'bugger') {
    const opts = S.hand[s].length < 7 ? S.pile[s].filter((v) => def(v).t === 'F') : [];
    const take = (v) => {
      S.pile[s] = S.pile[s].filter((x) => x !== v);
      S.hand[s].push(v);
    };
    if (s === 0) choose('Choose Aircraft from deck', opts, take);
    else if (opts.length) take(opts[0]);
  }
  if (id === 'deployer') {
    draw(s, 1);
    summonFromHand(s, l, 1, (v) => def(v).t === 'G' && def(v).c <= 4, 'Deployer');
  }
  if (id === 'pacifier' || id === 'foxtrot') S.delayed.push({ s, l, round: S.round + 1, id, source: u });
  if (id === 'bombadier') for (const v of a.filter((v) => v !== u && def(v).t === 'G')) v.bonus = (v.bonus || 0) + 2;
  if (id === 'fracker') discard(1 - s);
  if (id === 'sweeper') discard(1 - s, () => discard(1 - s));
  if (id === 'bulldozer') draw(s, 2);
  if (id === 'cruiser') draw(s, 3);
  if (id === 'harley' && S.played[s].some((x) => x.l === l && def(x.u).t === 'G')) u.bonus = (u.bonus || 0) + 2;
  if (id === 'incindiary') {
    const opts = [...a, ...e].filter((v) => def(v).t === 'G');
    const side = (v) => (a.includes(v) ? s : 1 - s);
    const min = Math.min(...opts.map((v) => power(v, side(v), l)));
    const hits = opts.filter((v) => power(v, side(v), l) === min);
    for (const v of hits) kill(v, side(v), l, u);
  }
  if (id === 'engineer') discard(s, () => draw(s, 2));
  if (id === 'flamethrower') discard(1 - s);
  if (id === 'footman' || id === 'veteran') draw(s, 1);
  if (id === 'reinforce') {
    draw(s, 3);
    discard(s);
  }
  if (id === 'gladiator' && S.played[1 - s].some((x) => x.l === l && def(x.u).t === 'F')) u.bonus = (u.bonus || 0) + power(u, s, l);
  if (id === 'grumman') {
    for (const v of [...e]) {
      if (S.hand[1 - s].length < 7 && def(v).t === 'G' && S.played[1 - s].some((x) => x.u === v && x.l === l)) {
        e.splice(e.indexOf(v), 1);
        S.hand[1 - s].push(v);
        log(def(v).n + ' returned to hand.');
      }
    }
  }
  if (id === 'rescue' && a.length < 5) {
    const opts = S.destroyed[s].filter((v) => def(v).t === 'G');
    const restore = (v) => {
      S.destroyed[s] = S.destroyed[s].filter((x) => x !== v);
      a.push(v);
      log(def(v).n + ' rescued.');
    };
    if (s === 0) choose('Choose a Ground Unit from discard', opts, restore);
    else if (opts.length) restore(opts.sort((x, y) => def(y).p - def(x).p)[0]);
  }
  if (id === 'rover') {
    draw(s, 2);
    S.extra[s] += 1;
    log('Rover secured +1 Supply for next round.');
  }
  if (id === 'dummy' && S.q[1 - s].some((x) => x.l === l)) {
    kill(u, s, l, u, true);
    draw(s, 2);
  }
  if (id === 'sniper') target(u, s, l, e.filter((v) => def(v).t === 'G' && power(v, 1 - s, l) <= 2));
  if (id === 'mortar') {
    const ar = e.filter((v) => def(v).t === 'G');
    if (ar.length) target(u, s, l, ar.filter((v) => power(v, 1 - s, l) === Math.min(...ar.map((x) => power(x, 1 - s, l)))));
  }
  if (id === 'fighter') target(u, s, l, e.filter((v) => def(v).t === 'F' && def(v).c <= 3));
  if (id === 'turret') target(u, s, l, e.filter((v) => def(v).t === 'F' && power(v, 1 - s, l) <= 4));
  if (id === 'carpet') e.filter((v) => def(v).t === 'G' && power(v, 1 - s, l) <= 2).forEach((v) => kill(v, 1 - s, l, u));
  if (id === 'dive') {
    const ar = e.filter((v) => def(v).t === 'A');
    if (ar.length) target(u, s, l, ar.filter((v) => power(v, 1 - s, l) === Math.min(...ar.map((x) => power(x, 1 - s, l)))));
  }
  if (id === 'sherman') target(u, s, l, e.filter((v) => def(v).t === 'G' && power(v, 1 - s, l) >= 3));
  if (id === 'panzer') discard(s, (c) => target(u, s, l, e.filter((v) => power(v, 1 - s, l) === def(c).c)), l);
  if (id === 'hellcat' && e.length) {
    e.forEach((v) => (v.bonus = (v.bonus || 0) - 1));
    log('Hellcat suppressed enemy units for -1 Power.');
  }
  if (id === 'saboteur' && e.length < 5) {
    a.splice(a.indexOf(u), 1);
    e.push(u);
  }
  if (id === 'special' || id === 'para') {
    const opts = [0, 1, 2].filter((k) => k !== l && S.board[s][k].length < 5 && (id !== 'para' || Math.abs(k - l) === 1));
    if (s === 0) choose('Choose destination', opts, (k) => move(u, s, l, k), id === 'special');
    else if (opts.length) {
      const k = opts.sort((a, b) => total(s, a) - total(1 - s, a) - total(s, b) + total(1 - s, b))[0];
      if (id === 'para' || total(s, k) - total(1 - s, k) < total(s, l) - total(1 - s, l)) move(u, s, l, k);
    }
  }
  if (id === 'transport') transport(u, s, l, 2);
  if (id === 'drop') {
    S.extra[s] += 2;
    log('Supply Drop secured +2 Supplies for next round.');
  }
  if (id === 'supplyplane') {
    draw(s, 1);
    S.extra[s] += 1;
    log('Supply Carrier: +1 Supply next round.');
  }
  if (id === 'mine') target(u, s, l, e.filter((v) => def(v).t === 'A' && S.played[1 - s].some((x) => x.u === v && x.l === l)));
  if (id === 'airtransport' && a.length < 5) summonFromHand(s, l, 1, (v) => def(v).t === 'G' && def(v).c <= 2, 'Transport Plane');
  if (id === 'junker' && a.length < 5) summonFromHand(s, l, 2, (v) => def(v).t === 'G' && def(v).c <= 3, 'Junker');
  if (id === 'fieldcommander') {
    for (const v of [...a].reverse()) {
      if (v !== u && v.ready && v.id !== 'fieldcommander' && def(v).t === 'G' && def(v).a.startsWith('When revealed')) {
        S.res.unshift({ u: v, s, l, repeat: true });
      }
    }
  }
  if (id === 'chief') for (const v of [...a]) if (v !== u && kill(v, s, l, u, true)) S.extra[s]++;
  if (id === 'armsdealer') for (const v of S.hand[s]) v.bonus = (v.bonus || 0) + 1;
  if (id === 'airstriker') target(u, s, l, e.filter((v) => def(v).t === 'G'));
  if (id === 'littleman') discard(1 - s);
  if (id === 'twinster' && a.length < 5) {
    a.push({ ...mk(id), bonus: u.bonus || 0, ready: true });
    log('Twin-sters deployed a copy.');
  }
  if (id === 'pathrazer') summonFromHand(s, l, 1, (v) => def(v).t === 'F' && def(v).c <= 4, 'Path-Razer');
  if (id === 'dogfighter') {
    const opts = e.filter((v) => def(v).t === 'F' && def(v).c <= 2);
    const hit = (v) => {
      if (kill(v, 1 - s, l, u)) kill(u, s, l, u, true);
    };
    if (s === 0 && opts.length === 1) hit(opts[0]);
    else if (s === 0) choose('Select enemy Aircraft', opts, hit);
    else if (opts.length) hit(opts.sort((x, y) => power(y, 1 - s, l) - power(x, 1 - s, l))[0]);
  }
  if (id === 'salvado' && a.length < 5) {
    const opts = e.filter((v) => def(v).t === 'F' && power(v, 1 - s, l) < power(u, s, l));
    const steal = (v) => {
      if (a.length >= 5 || !e.includes(v)) return;
      e.splice(e.indexOf(v), 1);
      a.push(v);
      v.ready = true;
      log(def(v).n + ' captured by Salvado.');
    };
    if (s === 0) choose('Select Aircraft to capture', opts, steal);
    else if (opts.length) steal(opts.sort((x, y) => power(y, 1 - s, l) - power(x, 1 - s, l))[0]);
  }
  if (id === 'presser' && !S.played[1 - s].some((x) => x.l === l)) u.bonus = (u.bonus || 0) + 2;
}

/** Queue "at the end of each turn" abilities, once per round after every reveal resolves. */
function queueEndEffects() {
  S.endEffectsDone = true;
  const units = [0, 1].flatMap((s) => S.board[s].flat().map((u) => ({ u, s })));
  for (const { u, s } of units.filter((x) => x.u.id === 'agitator')) {
    S.res.push({ u, s, job: () => {
      const l = S.board[s].findIndex((a) => a.includes(u));
      u.bonus = (u.bonus || 0) + power(u, s, l);
      log('Agitator doubled its Power.');
    } });
  }
  for (const { u, s } of units.filter((x) => x.u.id === 'basterds')) S.res.push({ u, s, job: () => { if (S.board[s].some((lane) => lane.includes(u)) && u.ready) { log('Basterds: its owner discards a card.'); discard(s); } } });
}

// ---------------------------------------------------------------- round flow

function reveal() {
  soundCue('reveal');
  if (!S.enemyCommitted) S.q[1] = plan();
  for (const s of [0, 1]) S.unused[s] += Math.max(0, S.budget[s] - S.q[s].reduce((n, x) => n + x.cost, 0));
  // Note which enemy cards were face down. They stay face down until their turn to resolve
  // (`pending`). `shown` means the card back was already on the board during deployment
  // (the enemy committed first); otherwise it is dealt in face down at the reveal.
  S.flips = new Map();
  S.q[1].forEach((x, i) => {
    const faceUp = S.known.includes(x.u.u) ||
      (def(x.u).t === 'A' && S.board[0][x.l].some((v) => v.id === 'scanner'));
    if (!faceUp) S.flips.set(x.u.u, { shown: S.enemyCommitted, i, pending: true });
  });
  for (const s of [0, 1]) {
    for (const x of S.q[s]) {
      x.u.ready = false;
      S.board[s][x.l].push(x.u);
      if (s === 1) S.hand[1] = S.hand[1].filter((v) => v !== x.u);
    }
  }
  S.played = S.q.map((q) => [...q]);
  S.phase = 'resolve';
  S.res = (S.round % 2 ? [1, 0] : [0, 1]).flatMap((s) => S.q[s].map((x) => ({ ...x, s })));
  S.fast = false;
  S.step = 0;
  log('Round ' + S.round + ' — deployments revealed.');
  if (instant()) {
    resolve();
    return;
  }
  // Let the cards land first (face-down enemy cards may still be flying in), then resolve.
  render();
  const dealt = [...S.flips.values()].filter((f) => !f.shown).length;
  clearTimeout(stepTimer);
  stepTimer = setTimeout(resolve, (dealt ? 450 + (dealt - 1) * 150 : 400) * Math.min(1, speedFactor()));
}

// ---------------------------------------------------------------- step-by-step resolution
//
// The reveal queue (S.res) is worked through one entry at a time, with a pause after each
// so the player can follow it. The rules are unchanged: every card still lands on the board
// at the reveal, and each entry does exactly what the old all-at-once loop did. Only the
// pacing differs. S.active describes the step on screen (which card, what happened).

/** Pauses (ms) after each kind of step. */
const STEP_MS = { flip: 650, ability: 1000, plain: 380, repel: 700 };
let stepTimer = null;

/** Resolve instantly: "reduce motion" is on, or the player pressed Skip. */
const instant = () => S.fast || reducedMotion();

/**
 * Resolve the next entry of the reveal queue. Returns how long to pause afterwards.
 * A face-down enemy card takes two steps: it flips, then its ability applies.
 */
function resolveStep() {
  const next = S.res[0];
  if (next.job) return jobStep(S.res.shift());
  const flip = next.s === 1 && !next.repeat && !next.repel && S.flips?.get(next.u.u);
  if (flip?.pending && S.board[1].some((a) => a.includes(next.u))) {
    flip.pending = false;
    rememberCards([next.u.id]);
    S.active = { id: ++S.step, u: next.u.u, s: 1, l: S.board[1].findIndex((a) => a.includes(next.u)), stage: 'flip', lines: [] };
    soundCue('reveal');
    return STEP_MS.flip;
  }

  const seq = S.logSeq || 0;
  const { u, s, l, repeat, repel } = S.res.shift();
  if (repel) {
    if (repel > 1) S.res.unshift({ u, s, l, repel: repel - 1 });
    discard(s);
    S.active = { id: ++S.step, u: u.u, s, l, stage: 'repel', lines: S.logs.slice(0, (S.logSeq || 0) - seq) };
    return STEP_MS.repel;
  }
  const actual = S.board[s].findIndex((a) => a.includes(u));
  if (actual === -1) return 0; // the unit left the board before its turn
  if (s === 1) rememberCards([u.id]);
  if (!repeat) {
    const d = def(u), a = S.board[s][actual], e = S.board[1 - s][actual];
    const bonus = d.t === 'G'
      ? a.filter((v) => v !== u && v.id === 'drill' && v.ready).length
      : d.t === 'F' ? 2 * a.filter((v) => v !== u && v.id === 'coms' && v.ready).length : 0;
    u.bonus = (u.bonus || 0) + bonus;
    for (const x of S.delayed.filter((x) => x.s === s && x.l === actual && x.round === S.round && !x.used &&
      (x.id === 'pacifier' || ['G', 'F'].includes(d.t)))) {
      x.used = true;
      u.bonus = (u.bonus || 0) + (x.id === 'pacifier' ? 1 : power(u, s, actual));
    }
    if (d.t === 'A' && d.a.startsWith('When revealed')) {
      const count = a.filter((v) => v !== u && v.id === 'outpost' && v.ready).length;
      for (let i = 0; i < count; i++) S.res.unshift({ u, s, l: actual, repeat: true });
    }
    if (d.t === 'F') {
      const count = e.filter((v) => v.id === 'repellant' && v.ready).length;
      if (count) S.res.unshift({ u, s, l: actual, repel: count });
    }
  }
  ability(u, s, actual);
  u.ready = true;
  const where = S.board[s].findIndex((a) => a.includes(u));
  const lines = S.logs.slice(0, (S.logSeq || 0) - seq);
  S.active = { id: ++S.step, u: u.u, s, l: where === -1 ? actual : where, stage: repeat ? 'repeat' : 'ability', lines };
  if (lines.length || S.pending) soundCue('deploy');
  const acts = def(u).a.startsWith('When revealed') || lines.length || S.pending;
  return acts ? STEP_MS.ability : STEP_MS.plain;
}

/** Resolve a discard or end-of-turn trigger: an action of u's that isn't its reveal. */
function jobStep({ u, s, job }) {
  const seq = S.logSeq || 0;
  job();
  const lines = S.logs.slice(0, (S.logSeq || 0) - seq);
  if (!lines.length && !S.pending) return 0;
  S.active = { id: ++S.step, u: u.u, s, l: S.board[s].findIndex((a) => a.includes(u)), stage: 'trigger', lines };
  soundCue('deploy');
  return STEP_MS.ability;
}

/** Work through the reveal queue, pausing between steps, until done or a choice is needed. */
function resolve() {
  clearTimeout(stepTimer);
  stepTimer = null;
  while (!S.pending && S.res.length) {
    const wait = resolveStep();
    if (wait && !instant() && !S.pending) {
      render();
      stepTimer = setTimeout(resolve, wait * speedFactor());
      return;
    }
  }
  if (!S.pending && !S.endEffectsDone) {
    queueEndEffects();
    if (S.res.length) {
      resolve();
      return;
    }
  }
  if (!S.pending) {
    S.active = null;
    while (S.hand[1].length > 7) {
      const v = [...S.hand[1]].sort((a, b) => def(a).p - def(b).p)[0];
      discarded(1, v);
    }
    if (S.res.length) {
      resolve();
      return;
    }
    if (S.hand[0].length > 7) {
      choose('Hand limit: discard down to seven cards (' + S.hand[0].length + '/7)', [...S.hand[0]], (v) => discarded(0, v));
    } else {
      S.phase = 'resolved';
      // Let the final reveal settle, then advance without another player click.
      // Capture the battle state so a pending timer cannot advance a new campaign.
      const state = S, round = S.round;
      stepTimer = setTimeout(() => {
        stepTimer = null;
        if (S === state && S.phase === 'resolved' && S.round === round && !S.pending) next();
      }, instant() ? 0 : 650 * speedFactor());
    }
  }
  render();
}

/** Finish the current reveal without pauses. */
function skipResolution() {
  if (S.phase !== 'resolve') return;
  S.fast = true;
  if (!S.pending) resolve();
}

function next() {
  if (S.round < 7) {
    S.round++;
    draw(0, 1);
    draw(1, 1);
    begin();
    return;
  }
  if (!S.dingosDone) {
    S.dingosDone = true;
    const pending = S.board[0].flat().filter((v) => v.id === 'dingo');
    const step = () => {
      const u = pending.shift();
      if (!u) {
        for (const v of S.board[1].flat().filter((v) => v.id === 'dingo')) {
          const l = S.board[1].findIndex((a) => a.includes(v)), k = bestMoveDest(v, 1, l);
          if (k !== l) move(v, 1, l, k);
        }
        finishBattle();
        return;
      }
      const l = S.board[0].findIndex((a) => a.includes(u));
      const opts = [0, 1, 2].filter((k) => k !== l && S.board[0][k].length < 5);
      if (!opts.length) {
        step();
        return;
      }
      S.pending = {
        prompt: 'Move Dingo before scoring?',
        opts,
        fn: (k) => {
          if (k !== undefined) move(u, 0, l, k);
          step();
        },
        skip: true,
        endMove: true,
      };
      render();
    };
    step();
    return;
  }
  finishBattle();
}

function finishBattle() {
  S.depotOpen = false;
  S.reviewing = true;
  soundCue('reveal');
  const w = [0, 0];
  for (let l = 0; l < 3; l++) {
    const a = total(0, l), b = total(1, l);
    if (a > b) w[0]++;
    if (b > a) w[1]++;
  }
  S.earnedStars = w[0];
  S.stars += w[0];
  S.rerolls = 0;
  S.rewardPicked = null;
  S.purchases = 0;
  S.removing = false;
  S.winner = w[0] >= 2 ? 0 : w[1] >= 2 ? 1 : -1;
  if (S.winner >= 0) S.score[S.winner]++;
  S.history.push({ name: stage().n, result: S.winner, stars: w[0] });
  if (S.battle === 1 && S.trainingStep) S.trainingStep = 'post-lives';
  S.phase = S.battle >= CAMPAIGN_LENGTH || S.score[1] >= 3 ? 'end' : 'draft';
  S.offers = S.phase === 'draft' ? rewardOffers() : [];
  log(S.winner === 0 ? 'Battle won.' : S.winner === 1 ? 'Battle lost.' : 'Battle drawn.');
  render();
}

// ---------------------------------------------------------------- supply depot

function rewardOffers(previous = []) {
  return shuffle(rows.map((x) => x[0]).filter((id) => !previous.includes(id) && !BASE_RECRUITS.has(id))).slice(0, 3);
}

function draft(id) {
  const cost = S.purchases || 0;
  if (S.phase !== 'draft' || !S.offers.includes(id) || S.stars < cost) return;
  S.stars -= cost;
  S.decks[0].push(id);
  S.rewardPicked = id;
  S.purchases = cost + 1;
  S.offers = S.offers.filter((v) => v !== id);
  log('Reinforcement acquired: ' + D[id].n + ' (' + cost + ' stars).');
  render();
}

function rerollRewards() {
  const cost = S.rerolls + 1;
  if (S.phase !== 'draft' || S.stars < cost) return;
  S.stars -= cost;
  S.rerolls++;
  S.offers = rewardOffers(S.offers);
  rememberCards(S.offers);
  render();
}

function removeRewardCard(id) {
  if (S.phase !== 'draft' || !S.removing || S.stars < 3 || S.decks[0].length <= 1) return;
  const i = S.decks[0].indexOf(id);
  if (i < 0) return;
  S.decks[0].splice(i, 1);
  S.stars -= 3;
  log('Discharged ' + D[id].n + ' from army.');
  S.removing = false;
  render();
}

function continueCampaign() {
  if (S.phase === 'draft' && !S.removing) {
    S.phase = 'map';
    render();
  }
}

function mapChoice(i) {
  if (S.phase !== 'map' || i !== S.battle || i >= CAMPAIGN_LENGTH) return;
  [stages[S.battle], stages[i]] = [stages[i], stages[S.battle]];
  battle();
}

// ---------------------------------------------------------------- views

/** Which screen to show for the current state. */
export function currentView() {
  if (S.reviewing && !mainMenu) return 'review';
  if (mainMenu) return 'menu';
  if (S.phase === 'brief') return 'brief';
  if (S.phase === 'map') return 'map';
  if (S.phase === 'end' || (S.phase === 'draft' && !S.depotOpen)) return 'report';
  if (S.phase === 'draft') return 'depot';
  return 'board';
}

/** Which ambience loop should be playing. */
export function ambienceScene() {
  if (!audioState.unlocked || !audioState.fx) return '';
  if (mainMenu) return 'hq';
  if (S.reviewing) return 'battle';
  if (S.phase === 'draft' && S.depotOpen) return 'depot';
  if (S.phase === 'map' || S.phase === 'tent') return 'map';
  if (['deploy', 'resolve', 'roundend'].includes(S.phase) || currentView() === 'board') return 'battle';
  return 'hq'; // map, briefing, report: synthesized wind and radio static
}

export function intelSummary(v) {
  const boss = S.battle === CAMPAIGN_LENGTH - 1;
  const counts = ['G', 'F', 'A'].map((t) => v.d.filter((id) => D[id]?.t === t).length);
  const type = ['Ground', 'Aircraft', 'Armored'][counts.indexOf(Math.max(...counts))];
  const strategy = {
    Ground: 'Infantry formations, officer bonuses and ground-unit removal.',
    Aircraft: 'Air superiority, aircraft synergies and aerial reinforcement.',
    Armored: 'Heavy vehicles, supply support and concentrated power.',
  }[type];
  const rating = boss ? 4 : 1 + Math.floor(S.battle / 5);
  return { boss, type, strategy: v.strategy || strategy, rating, count: v.d.filter((id) => D[id]).length };
}

// ---------------------------------------------------------------- input

/** In-game actions (the original's data-act buttons). */
export function act(name, key) {
  const n = Number(key);
  switch (name) {
    case 'select':
      if (S.phase === 'deploy') S.selected = S.selected === n ? null : n;
      break;
    case 'deploy': deploy(n); break;
    case 'undo': undo(); break;
    case 'reveal': if (S.phase === 'deploy') reveal(); break;
    case 'skip': skipResolution(); break;
    case 'next': next(); break;
    case 'resolve': {
      const p = S.pending;
      S.pending = null;
      if (p.endMove) {
        p.fn(n >= 0 ? p.opts[n] : undefined);
        break;
      }
      if (n >= 0) p.fn(p.opts[n]);
      resolve();
      break;
    }
    case 'draft': draft(key); break;
    case 'reroll': rerollRewards(); break;
    case 'remove-open':
      if (S.phase === 'draft' && S.stars >= 3 && S.decks[0].length > 1) S.removing = true;
      break;
    case 'cancel-remove': S.removing = false; break;
    case 'remove-card': removeRewardCard(key); break;
    case 'continue': continueCampaign(); break;
    case 'restart': start(); break;
    case 'discard-view': S.discardView = n; break;
    case 'preview': S.preview = key; S.previewPower = undefined; break;
    case 'deck': S.viewDeck = true; break;
    case 'close':
      if (S.preview) { S.preview = null; S.previewPower = undefined; }
      else {
        S.viewDeck = false;
        delete S.discardView;
      }
      break;
    default: break;
  }
  render();
}

/** Campaign/HQ navigation (the original's data-imm buttons). */
export function imm(name, key) {
  soundCue('click');
  switch (name) {
    case 'report': S.reviewing = false; ui.reportAnimating = true; break;
    case 'fx': audioState.fx = !audioState.fx; break;
    case 'enter':
      playPing();
      mainMenu = false;
      break;
    case 'new': start(true); break;
    case 'menu': mainMenu = true; break;
    case 'pick': {
      const id = Number(key);
      if (stages[S.battle]?.mapId === id) picked = id;
      break;
    }
    case 'brief':
      picked = S.battle;
      S.phase = 'brief';
      break;
    case 'map': S.phase = 'map'; break;
    case 'launch': {
      const i = stages.findIndex((v) => v.mapId === picked);
      S.phase = 'map';
      mapChoice(i);
      picked = null;
      break;
    }
    case 'depot': S.depotOpen = true; rememberCards(S.offers); break;
    case 'return-depot':
      if (S.phase === 'map' && S.battle > 0) {
        S.phase = 'draft'; S.depotOpen = true; S.rerolls ??= 0; S.purchases ??= 0;
        S.offers ??= rewardOffers(); S.removing = false; rememberCards(S.offers);
      }
      break;
    case 'intel': {
      const enemy = stages[S.battle];
      if (enemy) { S.encountered.add(enemy.n); try { localStorage.setItem(encounterKey, JSON.stringify([...S.encountered])); } catch { /* storage may be unavailable */ } }
      ui.intel = true; break;
    }
    default: break;
  }
  render();
}

/** Select a hand card outright (used when a drag starts). */
export function selectCard(u) {
  if (S.phase !== 'deploy' && u !== null) return;
  S.selected = u;
  render();
}

export function previewCard(id, currentPower) {
  S.preview = id;
  S.previewPower = currentPower;
  render();
}

export function setOverlay(name, open) {
  ui[name] = open;
  render();
}

/** Advance or dismiss the contextual first-campaign training. */
export function setTrainingStep(step) { S.trainingStep = step; render(); }
