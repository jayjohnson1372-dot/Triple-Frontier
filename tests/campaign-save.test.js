import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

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
const game = await import('../src/engine.js').finally(()=>hooks.deregister());
const {installCampaignSave} = await import('../src/campaignSave.js');
const {act,imm,start,render,currentView} = game;

function session(t) {
  const storage = new Map([['triple-frontier.campaign.1','classic save']]);
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key,value) => storage.set(key,value),
    removeItem: key => storage.delete(key)
  };
  let stop;
  function reload() {
    stop?.();
    start();
    stop = installCampaignSave();
  }
  t.after(()=>{ stop?.(); delete globalThis.localStorage; });
  reload();
  return {reload,storage,slot:()=>[...storage.keys()].find(key=>key.startsWith('triple-frontier-solo-checkpoint-'))};
}

function launch() {
  imm('brief');
  imm('launch');
  assert.equal(currentView(),'board');
}

// Finish a real campaign battle with a known three-front outcome.
function finish(winner=0) {
  launch();
  const S=game.S;
  S.round=7;
  S.board[winner]=[0,1,2].map(i=>[{id:'infantry',u:900+i}]);
  act('next');
  assert.equal(currentView(),'review');
}

test('reload goes to the depot after a scored battle, with no live board or duplicate rewards',t=>{
  const {reload,storage}=session(t);
  imm('enter');
  finish();
  const offers=[...game.S.offers], order=game.stages.map(v=>v.n);
  reload();
  assert.equal(currentView(),'menu');
  assert.equal(game.S.battle,1);
  assert.equal(game.S.board,undefined);
  imm('enter');
  assert.equal(currentView(),'depot');
  assert.deepEqual(game.S.offers,offers);
  assert.ok(offers.every(id=>game.S.discovered.has(id)));
  assert.deepEqual(game.S.score,[1,0]);
  assert.equal(game.S.stars,3);
  act('draft',offers[0]);
  act('reroll');
  act('draft',game.S.offers[0]);
  const deck=[...game.S.decks[0]], remaining=[...game.S.offers];
  reload();
  imm('enter');
  assert.equal(currentView(),'depot');
  assert.equal(game.S.purchases,2);
  assert.equal(game.S.rerolls,1);
  assert.equal(game.S.stars,1);
  assert.deepEqual(game.S.offers,remaining);
  assert.deepEqual(game.S.decks[0],deck);
  assert.deepEqual(game.stages.map(v=>v.n),order);
  act('draft',remaining[0]); // the third recruit costs two stars
  assert.deepEqual(game.S.decks[0],deck);
  assert.equal(storage.get('triple-frontier.campaign.1'),'classic save');
});

test('returning to the main menu from the map preserves the campaign checkpoint',t=>{
  const {slot,storage}=session(t);
  imm('enter');
  finish();
  imm('report'); imm('depot');
  act('draft',game.S.offers[0]);
  act('continue');
  assert.equal(currentView(),'map');
  const saved=storage.get(slot()), deck=[...game.S.decks[0]], next=game.stages[game.S.battle];
  assert.ok(saved);
  imm('menu');
  assert.equal(currentView(),'menu');
  imm('enter');
  assert.equal(currentView(),'map');
  assert.equal(storage.get(slot()),saved);
  assert.deepEqual(game.S.decks[0],deck);
  assert.equal(game.stages[game.S.battle],next);
  assert.deepEqual(game.S.score,[1,0]);
});

test('partial battle, queued choices and in-battle deck edits never replace a map checkpoint',t=>{
  const {reload,slot,storage}=session(t);
  imm('enter');
  finish(1);
  imm('report'); imm('depot');
  act('draft',game.S.offers[0]);
  act('continue');
  const snapshot=storage.get(slot()), deck=[...game.S.decks[0]];
  launch();
  game.S.decks[0].pop();
  game.S.phase='resolve';
  game.S.pending={fn:()=>{}};
  render();
  assert.equal(storage.get(slot()),snapshot);
  reload();
  imm('enter');
  assert.equal(currentView(),'map');
  assert.deepEqual(game.S.decks[0],deck);
  assert.deepEqual(game.S.score,[0,1]);
  assert.equal(game.S.battle,1);
  launch();
  assert.equal(game.S.battle,2);
  assert.equal(game.S.round,1);
});

test('new campaign and third loss retire only the active checkpoint',t=>{
  const {reload,slot,storage}=session(t);
  imm('enter');
  finish();
  assert.ok(slot());
  imm('new');
  assert.equal(slot(),undefined);
  imm('enter');
  for(let i=1;i<=3;i++) {
    finish(1);
    if(i<3) { imm('report'); imm('depot'); act('continue'); }
  }
  assert.equal(game.S.phase,'end');
  assert.equal(slot(),undefined);
  reload();
  assert.equal(game.S.battle,0);
  assert.equal(storage.get('triple-frontier.campaign.1'),'classic save');
});

test('preserve newer, corrupt or unknown-card checkpoints and unrelated order keys',t=>{
  const {reload,slot,storage}=session(t);
  imm('enter');
  finish();
  const key=slot(), snapshot=JSON.parse(storage.get(key));
  const newer=JSON.stringify({...snapshot,phase:'map'});
  storage.set(key,newer);
  imm('report'); imm('depot');
  act('draft',game.S.offers[0]);
  assert.equal(storage.get(key),newer);
  for(const invalid of ['{',JSON.stringify({...snapshot,deck:['unknown']})]) {
    storage.set(key,invalid);
    reload();
    assert.equal(game.S.battle,0);
    imm('enter'); finish();
    assert.equal(storage.get(key),invalid);
  }
  storage.set(key,newer);
  const names=game.stages.map(v=>v.n);
  [names[0],names[1]]=[names[1],names[0]];
  storage.set('triple-frontier-order-v2',JSON.stringify(names));
  reload();
  assert.equal(game.S.battle,0);
  assert.equal(storage.get(key),newer);
});

test('campaign remains playable when the browser disallows storage',t=>{
  const {reload}=session(t);
  delete globalThis.localStorage;
  reload();
  imm('enter');
  finish();
  imm('report'); imm('depot');
  act('continue');
  assert.equal(currentView(),'map');
});
