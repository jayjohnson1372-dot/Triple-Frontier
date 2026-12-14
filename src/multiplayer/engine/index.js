// A match contains only serializable data. Pending choices store continuations as
// actions so that either client can resume the same battle from a snapshot.
import {modifiers as MODIFIERS} from '../../data.js';
import {CARDS, DECKS, customDeckProblem, validDeckCards} from './catalog.js';
import {LOCATION_NAMES} from './locations.js';

const LANES = [0, 1, 2];
const SEATS = [0, 1];
const CAMPAIGN_WINS = 5;
const GARRISON_MASK_BASE = 32;
const HAND_LIMIT = 7;
// Keep all randomness inside the persisted match. Both commanders must see
// identical draws and Scout knowledge after reloading or replaying a turn.
function seedValue(seed) {
  if (seed == null) {
    if (!globalThis.crypto?.getRandomValues) throw new Error('Provide a match seed.');
    return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
  }
  if (Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff) return seed;
  if (typeof seed !== 'string' || seed.length < 1 || seed.length > 256) {
    throw new Error('Provide a seed string of up to 256 characters or an unsigned 32-bit seed.');
  }
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  return hash >>> 0;
}
function nextRandom(g) {
  g.rngState = (g.rngState + 0x6d2b79f5) >>> 0;
  let n = g.rngState;
  n = Math.imul(n ^ (n >>> 15), n | 1);
  n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
  return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
}
const shuffle = (list, g) => {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom(g) * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};
const unit = (g, u) => g.units[u];
const card = (g, u) => CARDS[unit(g, u).id];
const named = (g, u, id) => unit(g, u).id === id;
const ofType = (g, u, t) => card(g, u).t === t;
const location = (g, s, u) => g.board[s].findIndex(row => row.includes(u));
const count = (arr, pred) => arr.filter(pred).length;
const remove = (arr, v) => {
  const i = arr.indexOf(v);
  if (i >= 0) arr.splice(i, 1);
};
// Use a separate random stream for scenery so neither card draws nor Scout
// intel changes. Take a fresh group of three for each battle in the series.
function battleLocations(g) {
  const battle=(g.campaign?.battle ?? 1)-1;
  const perCycle=Math.floor(LOCATION_NAMES.length / LANES.length);
  const cycle=Math.floor(battle / perCycle);
  const start=(battle % perCycle)*LANES.length;
  const scenery={rngState:seedValue('fronts:'+g.seed+':'+cycle)};
  return shuffle(LOCATION_NAMES.map((_,i)=>i),scenery).slice(start,start+LANES.length);
}
const front = (g,lane) => LOCATION_NAMES[g.locations[lane]];
const addFirst = (g, ...tasks) => g.todo.unshift(...tasks);

function log(g, message, audience = null) {
  g.logs.unshift({message, audience});
  if (g.logs.length > 64) g.logs.pop();
}

function effect(g, kind, seat, lane, u) {
  const event = {seq: ++g.seq, kind, seat, lane};
  if (u != null) {
    event.card = unit(g, u).id;
    event.unit = u;
  }
  g.events.push(event);
  if (g.events.length > 48) g.events.shift();
}

function draw(g, seat, number) {
  while (number-- > 0 && g.pile[seat].length && g.hand[seat].length < HAND_LIMIT) {
    g.hand[seat].push(g.pile[seat].pop());
  }
}

function starterCards(deck) {
  if (typeof deck === 'string') return DECKS.find(d => d.id === deck)?.cards;
  if (deck && validDeckCards(deck.cards)) return deck.cards;
}

function createGame(deckIds, options = {}) {
  if (!Array.isArray(deckIds) || deckIds.length !== 2) throw new Error('Choose a deck for each seat.');
  if (!deckIds.every(deck => starterCards(deck))) throw new Error('Unknown or incomplete starting deck.');
  const seed = seedValue(options.seed);
  const g = {schema: 3, seed, rngState: seed, decks:deckIds.map(d => typeof d === 'string' ? d : {id:d.id,name:d.name,cards:[...d.cards]}), seq:0};
  if (options.mode === 'campaign') {
    g.campaign = {
      battle:1, wins:[0,0], additions:[[],[]], offers:[[],[]], picks:[null,null], lastWinner:null
    };
  }
  beginBattle(g, options.tactical);
  return g;
}

function beginBattle(g, tactical) {
  let next = 0;
  const units = {};
  const pile = g.decks.map((deckId, seat) => {
    const starter = starterCards(deckId);
    const ids = starter.concat(g.campaign?.additions[seat] || []);
    return shuffle(ids.map(id => {
      const u = ++next;
      units[u] = {u, id, bonus:0, ready:false};
      return u;
    }), g);
  });
  Object.assign(g, {
    units, pile, hand:[[],[]], discard:[[],[]], unused:[0,0], locations:battleLocations(g),
    board:[[[],[],[]],[[],[],[]]], orders:[[],[]], played:[[],[]], delayed:[],
    blocked:[[0,0,0],[0,0,0]], blockStarts:[[0,0,0],[0,0,0]], supply:[0,0], extra:[0,0], spent:[0,0],
    committed:[false,false], todo:[], prompt:null, events:[], logs:[],
    round:1, phase:'plan', winner:null, reason:null,
    mods:tactical ? shuffle(MODIFIERS,g).slice(0,3) : [null,null,null]
  });
  SEATS.forEach(s => draw(g,s,5));
  openPlanning(g);
}

function openPlanning(g) {
  g.phase = 'plan';
  g.orders = [[],[]];
  g.spent = [0,0];
  g.committed = [false,false];
  g.delayed = g.delayed.filter(x => !x.used && x.round >= g.round);
  SEATS.forEach(s => {
    const active = g.board[s].flat();
    g.supply[s] = g.round + g.extra[s] + count(active,u => named(g,u,'truck'));
    g.extra[s] = 0;
    const otherHand = g.hand[1-s];
    for (const u of active) {
      if (named(g,u,'scout') && otherHand.length) {
        const peek = otherHand[Math.floor(nextRandom(g) * otherHand.length)];
        log(g, 'Scout spotted ' + card(g,peek).n + ' in the opposing hand.', s);
      }
    }
  });
  log(g, 'Turn ' + g.round + ' · issue orders.');
}

// Include orders already placed at this front, just as in the solo campaign.
function unitCost(g,s,u,l) {
  const d = card(g,u);
  if (d.id !== 'airchief') return d.c;
  const aircraft = count(g.board[s][l],v=>ofType(g,v,'F')) +
    count(g.orders[s],o=>o.lane===l && ofType(g,o.u,'F'));
  return Math.max(0,d.c - 2*aircraft);
}

function power(g, u, s, l, handSize = g.hand[s].length) {
  const a = g.board[s][l], e = g.board[1-s][l], d = card(g,u);
  const same = (row,id) => count(row,v => v !== u && named(g,v,id));
  const allies = id => same(a,id);
  const enemies = t => count(e,v => ofType(g,v,t));
  let p = d.p + unit(g,u).bonus;
  if (d.t === 'G') p += 2*allies('commander') - allies('gas') - same(e,'gas');
  if (d.t === 'A') p += 2*allies('goliath');
  if (d.t === 'F') p += 2*allies('warblimp');
  switch (d.id) {
    case 'machine': p += allies('infantry'); break;
    case 'anti': if (enemies('A')) p += 3; break;
    case 'artillery': p += 2*enemies('G'); break;
    case 'jeep': if (a.some(v => ofType(g,v,'G'))) p += 2; break;
    case 'siege': p += 5 - e.length; break;
    case 'interceptor': if (enemies('F')) p += 3; break;
    case 'escort': p += 2*count(a,v => v!==u && ofType(g,v,'F')); break;
    case 'mad': p += 2*count(a,v => ofType(g,v,'A')); break;
    case 'huntsman': p += enemies('A'); break;
    case 'rifle': case 'infantry': p += allies('armescort'); break;
    case 'squadleader': p -= handSize; break;
    case 'valor': if (a.length === 1) p += 3; break;
    case 'raptor': p += g.unused[s]; break;
  }
  if (g.mods[l]?.t === d.t) p += g.mods[l].p;
  if (d.t === 'F' && same(e,'flak')) p = Math.max(0,p-2*same(e,'flak'));
  return p;
}

function total(g,s,l,handSize) {
  const local = g.board[s][l].reduce((t,u) => t + power(g,u,s,l,handSize), 0);
  return local + 3 * g.board[s].reduce((t,row,k) => t + (k === l ? 0 : count(row,u => named(g,u,'rocket'))), 0);
}

function canDeploy(g, s, u, l, includeOrders = false) {
  if (!LANES.includes(l) || (g.blockStarts[s][l] <= g.round && g.blocked[s][l] >= g.round)) return false;
  const a = g.board[s][l].slice();
  if (includeOrders) a.push(...g.orders[s].filter(o => o.lane === l).map(o => o.u));
  if (a.length >= 5) return false;
  if (named(g,u,'abrahm') && a.some(v => ofType(g,v,'G'))) return false;
  return !ofType(g,u,'G') || !a.some(v => named(g,v,'abrahm'));
}

function discardUnit(g,s,u) {
  remove(g.hand[s],u);
  g.discard[s].push(u);
  log(g,card(g,u).n+' discarded.');
  for (const v of g.board[1-s].flat()) if (named(g,v,'scrapper') && unit(g,v).ready) draw(g,1-s,1);
  // Resolve discard triggers after any immediate continuation (Panzer, etc.).
  if (named(g,u,'shadow')) addFirst(g,{kind:'discardPrompt',s:1-s,after:{kind:'discardPrompt',s:1-s}});
  if (named(g,u,'survivor')) addFirst(g,{kind:'survivor',s,u});
}

// Return true only for actual destruction, so Chief-Captain and Dog Fighter
// cannot claim a shielded or evacuated unit.
function destroy(g,s,l,u,source,self=false) {
  const row = g.board[s][l];
  if (!row.includes(u)) return false;
  if (!self && named(g,u,'support') && ['G','A'].includes(card(g,source).t)) return false;
  remove(row,u);
  if (g.hand[s].length < HAND_LIMIT && ofType(g,u,'G') && row.some(v => named(g,v,'medic') && unit(g,v).ready)) {
    g.hand[s].push(u);
    log(g,card(g,u).n+' evacuated by Field Medic.');
    return false;
  }
  g.discard[s].push(u);
  effect(g,'destroy',s,l,u);
  log(g,card(g,u).n+' destroyed.');
  if (named(g,u,'searchparty')) {
    draw(g,s,1);
    g.extra[s] += 3;
    log(g,'Search Party secured +3 Supply next turn.');
  }
  if (ofType(g,u,'G')) for (const player of SEATS) {
    for (const v of g.board[player][l]) if (named(g,v,'planner')) draw(g,player,1);
  }
  return true;
}

function move(g,s,u,to) {
  const l = location(g,s,u);
  if (l < 0 || l === to || g.board[s][to].length >= 5) return;
  remove(g.board[s][l],u);
  g.board[s][to].push(u);
  effect(g,'move',s,to,u);
  log(g,card(g,u).n+' moved to '+front(g,to)+'.');
}

// Identical cards in hand can carry different Arms-Dealer bonuses. Show
// their current value before the player commits a discard or summon.
function unitChoice(g,u,action,zone) {
  const d=card(g,u);
  const strength=action.kind==='transportDest' ? power(g,u,action.s,action.l) : d.p+unit(g,u).bonus;
  const label=d.n+' · '+strength+' power'+(action.kind==='discard' ? ' · '+d.c+' supply' : '');
  return {label:zone ? label+' · '+zone : label,id:d.id,action};
}
const laneChoice = (g,lane,action) => ({label:front(g,lane),lane,action});
function ask(g,s,message,options,skip=false) {
  if (!options.length) return;
  const copies=new Map();
  for (const o of options) if (o.id) {
    if (!copies.has(o.id)) copies.set(o.id,[]);
    copies.get(o.id).push(o);
  }
  for (const group of copies.values()) if (group.length>1) {
    group.forEach((o,i)=>{ o.label+=' · '+(i+1)+' of '+group.length; });
  }
  g.prompt = {s,message,options,skip};
}

function chooseTarget(g,s,l,u,options) {
  ask(g,s,'Choose the enemy unit to destroy',options.map(v => ({
    ...unitChoice(g,v,{kind:'kill',s:1-s,l,u:v,source:u}),
    label:card(g,v).n+' · '+power(g,v,1-s,l)+' power'
  })));
}

function cheapestPower(g,list,s,l) {
  const min = Math.min(...list.map(v => power(g,v,s,l)));
  return list.filter(v => power(g,v,s,l) === min);
}

function revealOrders(g) {
  g.phase = 'resolve';
  for (const s of SEATS) g.unused[s] += Math.max(0, g.supply[s]-g.spent[s]);
  g.played = g.orders.map(orders => orders.map(o => ({...o})));
  for (const s of SEATS) for (const {u,lane} of g.orders[s]) {
    g.board[s][lane].push(u);
    unit(g,u).ready = false;
    effect(g,'deploy',s,lane,u);
  }
  log(g,'Turn '+g.round+' · both orders revealed.');
  const priority = g.round % 2 ? [1,0] : [0,1];
  g.todo = priority.flatMap(s => g.orders[s].map(({u}) => ({kind:'reveal',s,u})));
  g.todo.push({kind:'endEffects'},{kind:'advance'});
  run(g);
}

function revealUnit(g,s,u,repeat) {
  const l = location(g,s,u);
  if (l < 0) return;
  const d = card(g,u), a = g.board[s][l], e = g.board[1-s][l];
  if (!repeat) {
    const ready = (row,id) => count(row,v => v!==u && named(g,v,id) && unit(g,v).ready);
    if (d.t === 'G') unit(g,u).bonus += ready(a,'drill');
    if (d.t === 'F') unit(g,u).bonus += 2*ready(a,'coms');
    for (const x of g.delayed) {
      if (x.used || x.s!==s || x.l!==l || x.round!==g.round) continue;
      if (x.id==='foxtrot' && !['G','F'].includes(d.t)) continue;
      x.used=true;
      unit(g,u).bonus += x.id==='pacifier' ? 1 : power(g,u,s,l);
    }
    if (d.t==='A' && d.a.startsWith('When revealed')) {
      for (let i=0;i<ready(a,'outpost');i++) addFirst(g,{kind:'reveal',s,u,repeat:true});
    }
    if (d.t==='F') for (let i=0;i<ready(e,'repellant');i++) addFirst(g,{kind:'discardPrompt',s});
  }
  effect(g,'reveal',s,l,u);
  ability(g,s,l,u);
  unit(g,u).ready = true;
}

function destinations(g,s,l,adjacent=false) {
  return LANES.filter(k => k!==l && g.board[s][k].length<5 && (!adjacent || Math.abs(k-l)===1));
}

function ability(g,s,l,u) {
  const id=unit(g,u).id, a=g.board[s][l], e=g.board[1-s][l];
  const enemyType = t => e.filter(v=>ofType(g,v,t));
  const played = (seat,t,v) => g.played[seat].some(o=>o.lane===l && (!t || ofType(g,o.u,t)) && (v==null || v===o.u));
  switch (id) {
    case 'recon': case 'footman': case 'veteran': draw(g,s,1); break;
    case 'bulldozer': draw(g,s,2); break;
    case 'cruiser': draw(g,s,3); break;
    case 'commando': case 'skirmisher':
      if (id==='skirmisher') remove(a,u);
      ask(g,s,'Remove one card from this battle',[...g.hand[s],...g.discard[s]].map(v=>
        unitChoice(g,v,{kind:'remove',s,u:v},g.hand[s].includes(v)?'hand':'discard')));
      break;
    case 'bugger':
      if (g.hand[s].length >= HAND_LIMIT) break;
      ask(g,s,'Choose an Aircraft from your deck',[...g.pile[s]].filter(v=>ofType(g,v,'F')).sort((a,b)=>a-b).map(v=>unitChoice(g,v,{kind:'fetch',s,u:v})));
      break;
    case 'deployer': draw(g,s,1); addFirst(g,{kind:'summonPrompt',s,l,max:4,left:1,skip:false}); break;
    case 'junker': addFirst(g,{kind:'summonPrompt',s,l,max:3,left:2,skip:true}); break;
    case 'pacifier': case 'foxtrot': g.delayed.push({s,l,round:g.round+1,id,used:false}); break;
    case 'bombadier':
      for (const v of a) if (ofType(g,v,'G')) unit(g,v).bonus+=2;
      break;
    case 'fracker': case 'flamethrower': case 'littleman': addFirst(g,{kind:'discardPrompt',s:1-s}); break;
    case 'sweeper': addFirst(g,{kind:'discardPrompt',s:1-s,after:{kind:'discardPrompt',s:1-s}}); break;
    case 'harley': if (played(s,'G')) unit(g,u).bonus+=2; break;
    case 'incindiary': {
      const options=SEATS.flatMap(seat=>g.board[seat][l].filter(v=>ofType(g,v,'G')).map(v=>({v,seat,p:power(g,v,seat,l)})));
      const low=Math.min(...options.map(x=>x.p));
      effect(g,'blast',s,l,u);
      for (const x of options) if (x.p===low) destroy(g,x.seat,l,x.v,u);
      break;
    }
    case 'engineer': addFirst(g,{kind:'discardPrompt',s,after:{kind:'draw',s,n:2}}); break;
    case 'reinforce': draw(g,s,3); addFirst(g,{kind:'discardPrompt',s}); break;
    case 'gladiator': if (played(1-s,'F')) unit(g,u).bonus+=power(g,u,s,l); break;
    case 'grumman':
      for (const v of [...e]) if (g.hand[1-s].length < HAND_LIMIT && played(1-s,'G',v)) {
        remove(e,v); g.hand[1-s].push(v); log(g,card(g,v).n+' returned to hand.');
      }
      break;
    case 'rescue':
      if (a.length<5) ask(g,s,'Return a Ground Unit from discard',g.discard[s].filter(v=>ofType(g,v,'G')).map(v=>unitChoice(g,v,{kind:'rescue',s,l,u:v})));
      break;
    case 'rover': draw(g,s,2); g.extra[s]++; break;
    case 'supplyplane': draw(g,s,1); g.extra[s]++; break;
    case 'dummy': if (g.orders[1-s].some(o=>o.lane===l)) { destroy(g,s,l,u,u,true); draw(g,s,2); } break;
    case 'sniper': chooseTarget(g,s,l,u,enemyType('G').filter(v=>power(g,v,1-s,l)<=2)); break;
    case 'mortar': effect(g,'blast',s,l,u); chooseTarget(g,s,l,u,cheapestPower(g,enemyType('G'),1-s,l)); break;
    case 'fighter': chooseTarget(g,s,l,u,enemyType('F').filter(v=>card(g,v).c<=3)); break;
    case 'turret': chooseTarget(g,s,l,u,enemyType('F').filter(v=>power(g,v,1-s,l)<=4)); break;
    case 'carpet':
      effect(g,'blast',s,l,u);
      enemyType('G').filter(v=>power(g,v,1-s,l)<=2).forEach(v=>destroy(g,1-s,l,v,u));
      break;
    case 'dive': effect(g,'blast',s,l,u); chooseTarget(g,s,l,u,cheapestPower(g,enemyType('A'),1-s,l)); break;
    case 'sherman': chooseTarget(g,s,l,u,enemyType('G').filter(v=>power(g,v,1-s,l)>=3)); break;
    case 'panzer': addFirst(g,{kind:'discardPrompt',s,after:{kind:'panzer',s,l,u}}); break;
    case 'hellcat': for (const v of e) unit(g,v).bonus--; break;
    case 'saboteur': if (e.length<5) { remove(a,u); e.push(u); } break;
    case 'special': case 'para':
      ask(g,s,'Choose a destination',destinations(g,s,l,id==='para').map(to=>laneChoice(g,to,{kind:'move',s,u,to})),id==='special');
      break;
    case 'transport': addFirst(g,{kind:'transportPrompt',s,l,left:2}); break;
    case 'mine': chooseTarget(g,s,l,u,enemyType('A').filter(v=>played(1-s,'A',v))); break;
    case 'fieldcommander':
      // Preserve board order. Never retrigger a Commander or a unit still
      // waiting for its first reveal, even with two Commanders together.
      addFirst(g,...a.filter(v=>unit(g,v).ready && !named(g,v,'fieldcommander') &&
        ofType(g,v,'G') && card(g,v).a.startsWith('When revealed'))
        .map(v=>({kind:'reveal',s,u:v,repeat:true})));
      break;
    case 'chief':
      for (const v of [...a]) if (v!==u && destroy(g,s,l,v,u,true)) g.extra[s]++;
      break;
    case 'armsdealer':
      for (const v of g.hand[s]) unit(g,v).bonus++;
      break;
    case 'airstriker': chooseTarget(g,s,l,u,enemyType('G')); break;
    case 'twinster':
      if (a.length < 5) {
        const copy = Math.max(...Object.keys(g.units).map(Number)) + 1;
        g.units[copy] = {u:copy,id,bonus:unit(g,u).bonus,ready:true};
        a.push(copy);
        effect(g,'deploy',s,l,copy);
        log(g,'Twin-sters deployed a copy.');
      }
      break;
    case 'pathrazer':
      addFirst(g,{kind:'summonPrompt',s,l,type:'F',max:4,left:1,skip:true});
      break;
    case 'dogfighter':
      chooseTarget(g,s,l,u,enemyType('F').filter(v=>card(g,v).c<=2));
      break;
    case 'salvado':
      if (a.length < 5) {
        const options = enemyType('F').filter(v=>power(g,v,1-s,l) < power(g,u,s,l));
        ask(g,s,'Choose an aircraft to capture',options.map(v=>({
          ...unitChoice(g,v,{kind:'capture',s,l,u:v}),
          label:card(g,v).n+' · '+power(g,v,1-s,l)+' power'
        })));
      }
      break;
    case 'presser': if (!played(1-s)) unit(g,u).bonus+=2; break;
    case 'bunker': {
      const options = a.filter(v => ofType(g,v,'G')).map(v => {
        const strength = power(g,v,s,l);
        return {
          ...unitChoice(g,v,{kind:'absorb',s,l,u,target:v}),
          u:v, power:strength, label:card(g,v).n+' · '+strength+' power'
        };
      });
      if (options.length) {
        g.prompt = {s, kind:'garrison', message:'Choose ground troops for the Field Bunker', options, skip:true};
      }
      break;
    }
    case 'shockmortar':
      if (g.blocked[1-s][l] < g.round) g.blockStarts[1-s][l]=g.round+1;
      g.blocked[1-s][l]=g.round+1;
      effect(g,'suppress',s,l,u);
      log(g,front(g,l)+' closed to opposing deployments on turn '+(g.round+1)+'.');
      break;
  }
}

function score(g) {
  let wins=[0,0];
  for (const l of LANES) {
    const a=total(g,0,l), b=total(g,1,l);
    if (a>b) wins[0]++;
    if (b>a) wins[1]++;
  }
  g.winner=wins[0]>=2?0:wins[1]>=2?1:-1;
  g.phase='finished';
  g.reason='score';
  effect(g,'score',g.winner,-1);
  log(g,'Final fronts · '+wins[0]+' to '+wins[1]+'.');
  const c = g.campaign;
  if (!c) return;
  c.lastWinner = g.winner;
  if (g.winner !== -1 && ++c.wins[g.winner] === CAMPAIGN_WINS) return;
  g.phase = 'reward';
  g.winner = null;
  g.reason = null;
  const pool = Object.keys(CARDS);
  c.offers = SEATS.map(() => shuffle(pool,g).slice(0,3));
  c.picks = [null,null];
}

function draftReward(g, s, index) {
  const c = g.campaign;
  if (!Number.isInteger(index) || index < 0 || index >= c.offers[s].length) throw new Error('Choose an offered card.');
  if (c.picks[s] !== null) throw new Error('You already chose a card for this battle.');
  c.picks[s] = c.offers[s][index];
  if (c.picks.some(p => p === null)) return;
  SEATS.forEach(seat => c.additions[seat].push(c.picks[seat]));
  c.battle++;
  c.offers = [[],[]];
  c.picks = [null,null];
  beginBattle(g,g.mods.some(Boolean));
}

function task(g,t) {
  const {s,l,u}=t;
  switch (t.kind) {
    case 'reveal': revealUnit(g,s,u,!!t.repeat); break;
    case 'draw': draw(g,s,t.n); break;
    case 'kill':
      if (destroy(g,s,l,u,t.source) && named(g,t.source,'dogfighter')) {
        destroy(g,1-s,l,t.source,t.source,true);
      }
      break;
    case 'capture':
      if (g.board[s][l].length < 5 && g.board[1-s][l].includes(u)) {
        remove(g.board[1-s][l],u);
        g.board[s][l].push(u);
        unit(g,u).ready=true;
        effect(g,'move',s,l,u);
        log(g,card(g,u).n+' captured by Salvado.');
      }
      break;
    case 'move': move(g,s,u,t.to); break;
    case 'remove':
      remove(g.hand[s],u);
      remove(g.discard[s],u);
      log(g,card(g,u).n+' removed from the battle.',s);
      break;
    case 'fetch': remove(g.pile[s],u); g.hand[s].push(u); break;
    case 'survivor':
      if (g.discard[s].includes(u)) {
        const lanes=LANES.filter(k=>canDeploy(g,s,u,k));
        ask(g,s,'Deploy Lone Survivor',lanes.map(k=>laneChoice(g,k,{kind:'rescue',s,l:k,u,fromDiscard:true})));
      }
      break;
    case 'rescue':
      remove(g.discard[s],u);
      g.board[s][l].push(u);
      if (t.fromDiscard) unit(g,u).ready=true;
      effect(g,'deploy',s,l,u);
      log(g,t.fromDiscard ? 'Lone Survivor deployed from discard.' : card(g,u).n+' rescued.');
      break;
    case 'absorb': {
      const targets = t.targets || [t.target];
      const strength = targets.reduce((sum,v) => sum + power(g,v,s,l), 0);
      for (const v of targets) remove(g.board[s][l],v);
      unit(g,u).bonus+=strength;
      effect(g,'fortify',s,l,u);
      log(g,'Field Bunker absorbed '+targets.map(v => card(g,v).n).join(', ')+' ('+strength+' power).');
      break;
    }
    case 'discardPrompt':
      ask(g,s,'Choose a card to discard',g.hand[s].map(v=>unitChoice(g,v,{kind:'discard',s,u:v,after:t.after||null})));
      break;
    case 'discard':
      discardUnit(g,s,u);
      if (t.after) addFirst(g,{...t.after,discarded:u});
      break;
    case 'panzer':
      chooseTarget(g,s,l,u,g.board[1-s][l].filter(v=>power(g,v,1-s,l)===card(g,t.discarded).c));
      break;
    case 'summonPrompt': {
      const options=g.hand[s].filter(v=>ofType(g,v,t.type || 'G') && card(g,v).c<=t.max && canDeploy(g,s,v,l));
      const label=t.type==='F' ? 'Deploy an aircraft from your hand' : 'Deploy a ground unit from your hand';
      ask(g,s,label,options.map(v=>unitChoice(g,v,{...t,kind:'summon',u:v})),t.skip);
      break;
    }
    case 'summon':
      remove(g.hand[s],u);
      g.board[s][l].push(u);
      g.played[s].push({u,lane:l});
      unit(g,u).ready=false;
      effect(g,'deploy',s,l,u);
      addFirst(g,{kind:'reveal',s,u});
      if (t.left>1) addFirst(g,{kind:'summonPrompt',s,l,left:t.left-1,max:t.max,skip:t.skip});
      break;
    case 'transportPrompt': {
      if (!destinations(g,s,l).length) break;
      const options=g.board[s][l].filter(v=>ofType(g,v,'G'));
      ask(g,s,'Choose a Ground Unit to transport',options.map(v=>unitChoice(g,v,{kind:'transportDest',s,l,u:v,left:t.left})),true);
      break;
    }
    case 'transportDest':
      ask(g,s,'Choose a destination',destinations(g,s,l).map(to=>laneChoice(g,to,{kind:'transportMove',s,l,u,to,left:t.left})),true);
      break;
    case 'transportMove':
      move(g,s,u,t.to);
      if (t.left>1) addFirst(g,{kind:'transportPrompt',s,l,left:t.left-1});
      break;
    case 'endEffects': {
      // Run once after all reveals (including summons) and before Dingo or
      // scoring. Build the discard queue in stable seat and board order.
      const discards=[];
      for (const seat of SEATS) for (const v of g.board[seat].flat()) {
        if (named(g,v,'agitator')) {
          unit(g,v).bonus+=power(g,v,seat,location(g,seat,v));
          log(g,'Agitator doubled its power.');
        }
        if (named(g,v,'basterds') && unit(g,v).ready) discards.push({kind:'discardPrompt',s:seat});
      }
      addFirst(g,...discards);
      break;
    }
    case 'advance':
      if (g.round<7) {
        g.round++;
        SEATS.forEach(seat=>draw(g,seat,1));
        openPlanning(g);
      } else {
        const dingos=SEATS.flatMap(seat=>g.board[seat].flat().filter(v=>named(g,v,'dingo')).map(v=>({kind:'dingo',s:seat,u:v})));
        addFirst(g,...dingos,{kind:'score'});
      }
      break;
    case 'dingo': {
      const lane=location(g,s,u);
      if (lane>=0) ask(g,s,'Move Dingo before scoring?',destinations(g,s,lane).map(to=>laneChoice(g,to,{kind:'move',s,u,to})),true);
      break;
    }
    case 'score': score(g); break;
    default: throw new Error('Unknown battle effect.');
  }
}

function run(g) {
  while (g.phase==='resolve' && !g.prompt && g.todo.length) task(g,g.todo.shift());
}

function applyAction(g, s, action) {
  if (!SEATS.includes(s) || !action || typeof action!=='object') throw new Error('Invalid order.');
  if (g.phase==='finished') throw new Error('This battle is complete.');
  if (action.type==='resign') {
    g.phase='finished'; g.winner=1-s; g.reason='resign';
    g.prompt=null; g.todo=[];
    log(g,'A commander conceded the battle.');
    return g;
  }
  if (g.phase === 'reward') {
    if (action.type !== 'choose') throw new Error('Choose a card before the next battle.');
    draftReward(g,s,action.option);
    return g;
  }
  if (action.type==='choose') {
    const p=g.prompt, i=action.option;
    if (g.phase!=='resolve' || !p || p.s!==s) throw new Error('No decision is pending for this seat.');
    if (!Number.isInteger(i)) throw new Error('Choose one of the available options.');
    if (p.kind === 'garrison' && i >= GARRISON_MASK_BASE) {
      // Single option indexes below 32 remain valid for previously recorded battles.
      const mask = i - GARRISON_MASK_BASE;
      if (mask >= 2 ** p.options.length) throw new Error('Choose troops at this front.');
      const targets = p.options.filter((_,index) => mask & (1 << index)).map(o => o.action.target);
      if (targets.length) addFirst(g,{...p.options[0].action,targets});
    } else {
      if (i < (p.skip ? -1 : 0) || i>=p.options.length) throw new Error('Choose one of the available options.');
      if (i>=0) addFirst(g,p.options[i].action);
    }
    g.prompt=null;
    run(g);
    return g;
  }
  if (g.phase!=='plan' || g.committed[s]) throw new Error('Orders are locked.');
  switch (action.type) {
    case 'place': {
      const {unit:u,lane}=action;
      if (!Number.isInteger(u) || !g.hand[s].includes(u)) throw new Error('Select a card from your hand.');
      if (!canDeploy(g,s,u,lane,true)) throw new Error('This unit cannot deploy at that front.');
      const cost=unitCost(g,s,u,lane);
      if (cost>g.supply[s]-g.spent[s]) throw new Error('Insufficient supply.');
      g.spent[s]+=cost;
      remove(g.hand[s],u);
      g.orders[s].push({u,lane,cost});
      break;
    }
    case 'undo': {
      const last=g.orders[s].pop();
      if (!last) throw new Error('No order to undo.');
      g.hand[s].push(last.u);
      g.spent[s]-=last.cost;
      break;
    }
    case 'commit':
      g.committed[s]=true;
      if (g.committed.every(Boolean)) revealOrders(g);
      break;
    default: throw new Error('Unknown battle order.');
  }
  return g;
}

function viewFor(g,s) {
  if (!SEATS.includes(s)) throw new Error('Invalid seat.');
  const visible=u=>({u,id:unit(g,u).id});
  const inHand=u=>({...visible(u),power:card(g,u).p+unit(g,u).bonus});
  const ownPrompt=g.phase==='resolve' && g.prompt?.s===s ? g.prompt : null;
  const planning=g.phase==='plan';
  const handCounts=SEATS.map(seat=>g.hand[seat].length + (planning && seat!==s ? g.orders[seat].length : 0));
  const enemyOrders=planning ? g.orders[1-s].flatMap(({u,lane})=>{
    const scanned=ofType(g,u,'A') && g.board[s][lane].some(v=>named(g,v,'scanner'));
    // Only the Spy Plane sees enemy orders during simultaneous planning.
    return scanned ? [{lane,id:unit(g,u).id}] : [];
  }) : [];
  const c = g.campaign;
  return {
    seat:s,round:g.round,phase:g.phase,winner:g.winner,reason:g.reason,decks:g.decks.map(d => d.id || d),
    locations:[...g.locations],
    roster:starterCards(g.decks[s]).concat(c?.additions[s] || []),
    campaign:c ? {
      battle:c.battle,target:CAMPAIGN_WINS,wins:[...c.wins],lastWinner:c.lastWinner,
      deckSizes:g.decks.map((id,seat) => starterCards(id).length+c.additions[seat].length),
      additions:[...c.additions[s]],offers:[...c.offers[s]],ready:c.picks.map(p => p!==null),pick:c.picks[s]
    } : null,
    supply:g.supply[s],spent:g.spent[s],unused:g.unused[s],committed:[...g.committed],handCounts,
    pileCounts:g.pile.map(p=>p.length),discard:g.discard.map(p=>p.map(visible)),
    // Squad Leader must not leak hidden opposing orders through its power.
    board:g.board.map((lanes,seat)=>lanes.map((row,l)=>row.map(u=>({...visible(u),power:power(g,u,seat,l,handCounts[seat])})))),
    totals:SEATS.map(seat=>LANES.map(l=>total(g,seat,l,handCounts[seat]))),
    hand:g.hand[s].map(u=>{
      const costs=LANES.map(l=>unitCost(g,s,u,l));
      const legalLanes=planning && !g.committed[s] ?
        LANES.filter(l=>costs[l]<=g.supply[s]-g.spent[s] && canDeploy(g,s,u,l,true)) : [];
      return {...inHand(u),costs,legalLanes};
    }),
    queued:planning ? g.orders[s].map(({u,lane,cost})=>({...inHand(u),lane,cost})) : [],
    enemyOrders, blocked:g.blocked.map(row=>[...row]),mods:g.mods.map(m=>m?{...m}:null),
    prompt:ownPrompt ? {kind:ownPrompt.kind,message:ownPrompt.message,skip:ownPrompt.skip,options:ownPrompt.options.map(({action,...o})=>o)} : null,
    waitingChoiceSeat:g.prompt?.s ?? null,logs:g.logs.filter(x=>x.audience==null || x.audience===s).map(x=>x.message),
    events:g.events.map(e=>({...e}))
  };
}

const createMatch = (a,b,options) => createGame([a,b],options);
const resultOf = g => g.phase === 'finished' ? {winner:g.winner === -1 ? null : g.winner} : null;

export {DECKS,CARDS,customDeckProblem,validDeckCards,createGame,applyAction,viewFor,createMatch,resultOf};
export default {DECKS,CARDS,customDeckProblem,validDeckCards,createGame,applyAction,viewFor,createMatch,resultOf};
