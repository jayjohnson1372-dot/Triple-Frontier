import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {D} from '../src/data.js';
import {createGame, applyAction, viewFor} from '../src/multiplayer/engine/index.js';
import {LOCATION_NAMES} from '../src/multiplayer/engine/locations.js';

// Import the actual campaign rules. Only browser dependencies are substituted.
const mocks = new Map([
  ['assets', 'export const locationSheets = [];'],
  ['audio', 'export const audioState = {}, soundCue = () => {}, playPing = () => {};'],
  ['fx', 'export const reducedMotion = () => true;']
].map(([name, source]) => [new URL('../src/'+name+'.js',import.meta.url).href,source]));
const hooks = registerHooks({
  load(url, context, next) {
    return mocks.has(url) ? {format:'module',source:mocks.get(url),shortCircuit:true} : next(url,context);
  }
});
const solo = await import('../src/engine.js').finally(()=>hooks.deregister());

test('online location names and tile indices match the campaign terrain sheets',()=>{
  assert.deepEqual(LOCATION_NAMES,solo.locationPool.map(([name])=>name));
  assert.equal(new Set(LOCATION_NAMES).size,36);
  for(const [i,entry] of solo.locationPool.entries()) assert.equal(entry[2],i%12);
});

// Keep the enemy's queued plays passive and its discard options identical so
// we compare rule outcomes independently of the campaign AI's preferences.
const fixtures = [
  {allies:[], enemies:[], incoming:[], hand:['rifle','twinster']},
  {allies:['searchparty','armsdealer','infantry'], enemies:['infantry','officer','hawker','light'],
    incoming:['firefly'], hand:['shadow','survivor','recon','rifle']},
  {allies:['coms','outpost'], enemies:['support','scout','tank'],
    incoming:['light','infantry'], hand:['survivor','twinster','footman','infantry','officer','rifle']}
];

function prepare(id, {allies,enemies,incoming,hand}) {
  const g=createGame(['vanguard','airwing'],{seed:'parity'});
  const S=solo.S;
  let serial=1000;
  g.units={};
  function make(ids,ready=false) {
    return ids.map(card=>{
      const u=++serial;
      g.units[u]={id:card,u,bonus:0,ready};
      return u;
    });
  }
  // Abrahm cannot deploy alongside friendly Ground units.
  const friendly=id==='abrahm' ? allies.filter(v=>D[v].t!=='G') : allies;
  const [actor]=make([id]), enemyOrders=make(incoming);
  Object.assign(g,{
    round:4, supply:[10,10], unused:[2,2],
    board:[[make(friendly,true),[],[]],[make(enemies,true),[],[]]],
    hand:[[actor,...make(hand)],[...enemyOrders,...make(['rifle','rifle','rifle'])]],
    discard:[make(['medic']),[]],
    pile:[make(['infantry','firefly','veteran','rifle']),make(['rifle','rifle'])]
  });

  // Campaign zones store unit objects, multiplayer zones store their IDs.
  const units=structuredClone(g.units);
  const cards=ids=>ids.map(u=>units[u]);
  Object.assign(S,{
    phase:'deploy', round:g.round, budget:[...g.supply], unused:[...g.unused], spent:0,
    board:g.board.map(lanes=>lanes.map(cards)), hand:g.hand.map(cards),
    pile:g.pile.map(cards), destroyed:g.discard.map(cards), extra:[0,0], delayed:[],
    q:[[],cards(enemyOrders).map(u=>({u,l:0,cost:D[u.id].c}))],
    known:[], enemyCommitted:true, endEffectsDone:false, pending:null, selected:null
  });
  solo.act('select',actor);
  solo.act('deploy',0);
  applyAction(g,0,{type:'place',unit:actor,lane:0});
  for(const unit of enemyOrders) applyAction(g,1,{type:'place',unit,lane:0});
  assert.equal(S.q[0].length,1);
  assert.equal(S.spent,g.spent[0]);
  return g;
}

test('every campaign card resolves consistently online on open, contested and reinforced fronts',t=>{
  // Run the normal end-of-turn callback synchronously after all prompts.
  let advance;
  t.mock.method(globalThis,'setTimeout',fn=>{ advance=fn; return null; });
  solo.start();
  const S=solo.S;
  const stats=u=>[u.id,u.bonus||0];
  for(const id of Object.keys(D)) for(const [i,fixture] of fixtures.entries()) {
    const label=id+' in fixture '+i;
    const g=prepare(id,fixture);
    advance=null;
    solo.act('reveal');
    let choices=0;
    while(S.pending) {
      assert.ok(++choices<50,label);
      solo.act('resolve',0);
    }
    assert.equal(S.phase,'resolved',label);
    advance();
    for(const s of [0,1]) applyAction(g,s,{type:'commit'});
    while(g.prompt) {
      assert.ok(++choices<100,label);
      applyAction(g,g.prompt.s,{type:'choose',option:0});
    }
    const view=viewFor(g,0);
    assert.equal(g.round,S.round,label);
    assert.deepEqual(g.supply,S.budget,label);
    assert.deepEqual(g.unused,S.unused,label);
    for(const s of [0,1]) {
      for(const [online,local] of [[g.hand,S.hand],[g.pile,S.pile],[g.discard,S.destroyed]]) {
        assert.deepEqual(online[s].map(u=>stats(g.units[u])),local[s].map(stats),label);
      }
      for(const l of [0,1,2]) {
        assert.deepEqual(view.board[s][l].map(u=>[u.id,u.power]),
          S.board[s][l].map(u=>[u.id,solo.power(u,s,l)]),label);
        assert.equal(view.totals[s][l],solo.total(s,l),label);
      }
    }
  }
});
