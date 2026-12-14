import {BASE_RECRUITS, CAMPAIGN_LENGTH, D, STARTER_DECK} from './data.js';
import {S, stages, mainMenu, imm, subscribe} from './engine.js';
import {prefs} from './prefs.js';

// A checkpoint belongs to exactly one ordered campaign. Never read a save from
// the old single-file edition or replace the engine's order and discovery keys.
const slot = () => 'triple-frontier-solo-checkpoint-v1:' + JSON.stringify(stages.map(v => v.n));
const isCard = id => typeof id === 'string' && Object.hasOwn(D, id);
const integer = n => Number.isSafeInteger(n) && n >= 0;
const depotSteps = ['depot-intro','depot-recruit','depot-reroll','depot-discharge','depot-goodluck'];

function checkpoint() {
  return {
    phase: S.phase, deck: S.decks[0], stars: S.stars, offers: S.offers,
    purchases: S.purchases, rerolls: S.rerolls, rewardPicked: S.rewardPicked,
    history: S.history.map(({name,result,stars}) => ({name,result,stars})),
    training: S.phase === 'draft' && S.trainingStep
      ? (depotSteps.includes(S.trainingStep) ? S.trainingStep : 'depot-intro') : null,
  };
}

function valid(c) {
  if (!c || !['map','draft'].includes(c.phase) || !Array.isArray(c.history)) return false;
  const battle = c.history.length;
  if (!battle || battle >= CAMPAIGN_LENGTH || !c.history.every((h,i) =>
    h?.name === stages[i].n && [-1,0,1].includes(h.result) && integer(h.stars) && h.stars <= 3 &&
    (h.result === 0) === (h.stars >= 2))) return false;
  if (c.history.filter(h => h.result === 1).length >= 3) return false;
  const earned = c.history.reduce((n,h) => n + h.stars, 0);
  if (![c.stars,c.rerolls,c.purchases].every(integer) ||
    c.stars + c.rerolls*(c.rerolls+1)/2 + c.purchases*(c.purchases-1)/2 > earned) return false;
  return Array.isArray(c.deck) && c.deck.length <= STARTER_DECK.length + battle + earned && c.deck.every(isCard) &&
    Array.isArray(c.offers) && c.offers.length <= 3 && new Set(c.offers).size === c.offers.length &&
    c.offers.every(id => isCard(id) && !BASE_RECRUITS.has(id)) &&
    (c.rewardPicked === null || isCard(c.rewardPicked)) &&
    (c.training === null || depotSteps.includes(c.training));
}

function restore(c) {
  // Use a fresh engine state. Never deserialize live units, callbacks, timers
  // or partial orders. A battle interrupted in progress restarts at the map.
  S.battle = c.history.length;
  S.history = c.history;
  S.score = [0,1].map(s => c.history.filter(h => h.result === s).length);
  S.decks[0] = c.deck;
  S.stars = c.stars;
  S.earnedStars = c.history.at(-1).stars;
  S.winner = c.history.at(-1).result;
  S.offers = c.offers;
  S.purchases = c.purchases;
  S.rerolls = c.rerolls;
  S.rewardPicked = c.rewardPicked;
  S.trainingStep = prefs.tutorialEnabled === false ? null : c.training;
}

/** Install once after start(), before React subscribes to the engine. */
export function installCampaignSave() {
  let state = S, key = slot(), previous, resumeDepot = false;
  try {
    previous = localStorage.getItem(key);
    if (previous !== null) {
      const saved = JSON.parse(previous);
      if (!valid(saved)) previous = undefined; // preserve an incompatible slot
      else {
        restore(saved);
        resumeDepot = saved.phase === 'draft';
      }
    }
  } catch { previous = undefined; }

  function write(next) {
    // An older tab must not roll back a checkpoint updated by a newer tab.
    if (previous === undefined || previous === next) return;
    try {
      if (localStorage.getItem(key) !== previous) return;
      if (next === null) localStorage.removeItem(key);
      else localStorage.setItem(key, next);
      previous = next;
    } catch { /* Play can continue without storage. */ }
  }

  return subscribe(() => {
    if (state !== S) {
      // Only the engine's explicit reset/new campaign replaces S.
      write(null);
      state = S;
      key = slot();
      previous = null;
      resumeDepot = false;
    }
    if (S.phase === 'end') return write(null);
    if (mainMenu || !S.battle || S.pending || !['draft','map'].includes(S.phase)) return;
    if (resumeDepot) {
      resumeDepot = false;
      // Enter through the normal action so the field guide sees these offers.
      imm('return-depot');
      return;
    }
    const next = checkpoint();
    if (valid(next)) write(JSON.stringify(next));
  });
}
