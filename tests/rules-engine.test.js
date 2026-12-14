import test from 'node:test';
import assert from 'node:assert/strict';
import {BUILD_TEMPLATES, DECKS} from '../src/multiplayer/engine/catalog.js';
import {createGame, applyAction, viewFor, resultOf} from '../src/multiplayer/engine/index.js';
import {LOCATION_NAMES} from '../src/multiplayer/engine/locations.js';

const play = (g,s,unit,lane=0) => applyAction(g,s,{type:'place',unit,lane});
const commit = (g,s) => applyAction(g,s,{type:'commit'});
function reveal(g) { commit(g,0); commit(g,1); }
const choose = (g,s,option=0) => applyAction(g,s,{type:'choose',option});
const reconnect = g => JSON.parse(JSON.stringify(g));

function fixture(round=4) {
  const g=createGame(['vanguard','airwing'],{seed:'fixture'});
  Object.assign(g,{units:{},hand:[[],[]],pile:[[],[]],round,supply:[25,25]});
  let id=0;
  function add(s,cardId,zone='hand',lane=0,bonus=0) {
    const u=++id;
    g.units[u]={u,id:cardId,bonus,ready:zone==='board'};
    const target=zone==='board'?g.board[s][lane]:g[zone][s];
    target.push(u);
    return u;
  }
  return {g,add};
}

test('both seats see the same three fronts per battle without shifting gameplay randomness',()=>{
  const decks=['vanguard','airwing'];
  const g=createGame(decks,{seed:42,mode:'campaign'});
  // Baseline before terrain selection was added.
  assert.equal(g.rngState,3407366880);
  assert.deepEqual(g.hand,[[10,7,12,9,3],[25,27,32,17,22]]);
  assert.deepEqual(g.locations,createGame(decks,{seed:42}).locations);
  const visited=[];
  for(let i=0;i<13;i++) {
    const indices=viewFor(g,0).locations;
    assert.equal(new Set(indices).size,3);
    assert.ok(indices.every(k=>Number.isInteger(k) && LOCATION_NAMES[k]));
    assert.deepEqual(indices,viewFor(reconnect(g),1).locations);
    if(i<12) visited.push(...indices);
    for(let turn=1;turn<=7;turn++) reveal(g);
    assert.deepEqual(viewFor(g,0).locations,indices);
    choose(g,0); choose(g,1);
  }
  assert.equal(new Set(visited).size,36);
});

test('movement choices and suppression logs reference the selected front art',()=>{
  const {g,add}=fixture();
  const names=g.locations.map(i=>LOCATION_NAMES[i]);
  play(g,0,add(0,'shockmortar'));
  play(g,0,add(0,'special'));
  reveal(g);
  assert.deepEqual(viewFor(g,0).prompt.options.map(o=>o.label),names.slice(1));
  choose(g,0,1);
  for(const seat of [0,1]) {
    const {logs}=viewFor(g,seat);
    assert.ok(logs.includes(names[0]+' closed to opposing deployments on turn 5.'));
    assert.ok(logs.includes('Marine moved to '+names[2]+'.'));
  }
});

test('Commander repeats only ready friendly Ground reveals, in order and without recursion',()=>{
  const {g,add}=fixture();
  add(0,'fieldcommander','board');
  add(0,'veteran','board');
  add(0,'armsdealer','board');
  const first=add(0,'infantry','pile'), second=add(0,'rifle','pile');
  play(g,0,add(0,'fieldcommander'));
  play(g,0,add(0,'armsdealer'));
  reveal(g);
  assert.equal(g.round,5);
  assert.deepEqual(g.hand[0],[second,first]);
  assert.deepEqual(viewFor(g,0).hand.map(c=>c.power),[6,2]);
  assert.equal(g.events.filter(e=>e.kind==='reveal' && e.card==='fieldcommander').length,1);
});

test('discard choices distinguish duplicate cards with different hand bonuses',()=>{
  const {g,add}=fixture();
  const buffed=add(0,'rifle','hand',0,1), plain=add(0,'rifle');
  play(g,1,add(1,'littleman'));
  reveal(g);
  const labels=viewFor(g,0).prompt.options.map(o=>o.label);
  assert.match(labels[0],/5 power.*1 of 2/);
  assert.match(labels[1],/4 power.*2 of 2/);
  choose(g,0,1);
  assert.deepEqual(g.hand[0],[buffed]);
  assert.deepEqual(g.discard[0],[plain]);
});

test('Chief-Captain counts actual destruction, including Bulldog, then Search Party rewards',()=>{
  const {g,add}=fixture();
  const evacuated=add(0,'infantry','board');
  const medic=add(0,'medic','board'), support=add(0,'support','board');
  const party=add(0,'searchparty','board');
  const reward=add(0,'rifle','pile');
  play(g,0,add(0,'chief'));
  reveal(g);
  assert.deepEqual(g.hand[0],[evacuated,reward]);
  assert.deepEqual(g.discard[0],[medic,support,party]);
  assert.equal(g.supply[0],5+3+3);
});

test('Air Striker targeting respects the defending Medic and the seven-card cap',()=>{
  for(const handSize of [6,7]) {
    const {g,add}=fixture();
    const victim=add(1,'searchparty','board');
    add(1,'medic','board');
    add(1,'tank','board');
    for(let i=0;i<handSize;i++) add(1,'infantry');
    add(1,'infantry','pile');
    play(g,0,add(0,'airstriker'));
    reveal(g);
    assert.deepEqual(viewFor(g,0).prompt.options.map(o=>o.id),['searchparty','medic']);
    assert.equal(viewFor(g,1).prompt,null);
    assert.throws(()=>choose(g,1));
    choose(g,0);
    assert.equal(g.hand[1].length,7);
    assert.equal(g.pile[1].length,1);
    assert.equal(g.hand[1].includes(victim),handSize===6);
    assert.equal(g.supply[1],handSize===6?5:8);
  }
});

test('Squad Leader conceals opponent queue size and Man of Valor checks friendly units only',()=>{
  const {g,add}=fixture();
  add(0,'squadleader','board');
  add(0,'valor','board',1);
  add(1,'infantry','board',1);
  const extra=add(0,'easycompany');
  const before=viewFor(g,1);
  assert.deepEqual(before.totals[0],[5,8,0]);
  play(g,0,extra,1);
  assert.deepEqual(viewFor(g,1),before);
  assert.equal(viewFor(g,0).totals[0][0],6);
  reveal(g);
  assert.deepEqual(viewFor(g,1).totals[0],[6,5+9,0]);
});

test('Agitator doubles once before each score and Basterds triggers a resumable discard chain',()=>{
  const {g,add}=fixture(6);
  add(0,'basterds','board');
  add(0,'shadow');
  const survivor=add(1,'survivor'), other=add(1,'rifle');
  add(1,'abrahm','board',1);
  g.blockStarts[1][2]=6; g.blocked[1][2]=6;
  play(g,0,add(0,'agitator'),1);
  reveal(g);
  assert.equal(viewFor(g,0).totals[0][1],2);
  choose(g,0); // Shadow Force
  choose(g,1); // Lone Survivor waits for the second discard
  assert.equal(g.prompt.options[0].id,'rifle');
  choose(g,1);
  assert.deepEqual(viewFor(g,1).prompt.options.map(o=>o.lane),[0]);
  const saved=reconnect(g);
  for(const game of [g,saved]) {
    choose(game,1);
    assert.ok(game.board[1][0].includes(survivor));
    assert.deepEqual(game.discard[1],[other]);
    reveal(game);
    assert.equal(game.phase,'finished');
    assert.equal(viewFor(game,0).totals[0][1],4);
  }
  assert.deepEqual(saved,g);
});

test('Little-Man makes its opponent discard and Presser checks the current front only',()=>{
  const {g,add}=fixture();
  play(g,0,add(0,'presser'),0);
  play(g,0,add(0,'presser'),1);
  const victim=add(0,'tank');
  play(g,1,add(1,'littleman'),1);
  reveal(g);
  choose(g,0);
  assert.deepEqual(g.discard[0],[victim]);
  assert.deepEqual(viewFor(g,0).totals[0],[4,2,0]);
});

test('Path-Razer summons only affordable aircraft and Twin-sters copies bonuses within capacity',()=>{
  for(const occupied of [1,3]) {
    const {g,add}=fixture();
    for(let i=0;i<occupied;i++) add(0,i?'rifle':'coms','board');
    add(0,'salvado'); add(0,'rifle'); add(0,'twinster','hand',0,1);
    play(g,0,add(0,'pathrazer'));
    reveal(g);
    assert.ok(g.prompt.skip);
    assert.deepEqual(g.prompt.options.map(o=>o.id),['twinster']);
    choose(g,0);
    const twins=viewFor(g,0).board[0][0].filter(c=>c.id==='twinster');
    assert.equal(twins.length,occupied===1?2:1);
    assert.equal(new Set(twins.map(c=>c.u)).size,twins.length);
    assert.ok(twins.every(c=>c.power===7));
  }
});

test('Dog Fighter trades itself only for a legal target',()=>{
  for(const target of ['fighter','hawker']) {
    const {g,add}=fixture();
    const enemy=add(1,target,'board'), dog=add(0,'dogfighter');
    play(g,0,dog);
    reveal(g);
    if(g.prompt) choose(g,0);
    assert.equal(g.discard[0].includes(dog),target==='hawker');
    assert.equal(g.discard[1].includes(enemy),target==='hawker');
  }
});

test('Salvado captures only strictly weaker aircraft and cancels their pending reveal',()=>{
  const {g,add}=fixture();
  add(1,'hawker','board');
  add(1,'infantry','board');
  const victim=add(1,'littleman');
  const safe=add(0,'tank');
  play(g,0,add(0,'salvado'));
  play(g,1,victim);
  reveal(g);
  assert.deepEqual(g.prompt.options.map(o=>o.id),['littleman']);
  choose(g,0);
  assert.deepEqual(g.hand[0],[safe]);
  assert.ok(g.board[0][0].includes(victim));
  assert.ok(!g.board[1][0].includes(victim));
});

test('Air-Chieftan uses lane discounts and exact undo costs, Raptor-27 accumulates unused supply',()=>{
  const {g,add}=fixture();
  add(0,'raptor','board');
  add(0,'firefly','board');
  g.supply[0]=3;
  const chief=add(0,'airchief');
  assert.throws(()=>play(g,0,chief));
  assert.equal(g.spent[0],0);
  play(g,0,add(0,'firefly'));
  play(g,0,add(0,'firefly'));
  assert.deepEqual(viewFor(g,0).hand[0].costs,[0,8,8]);
  assert.deepEqual(viewFor(g,0).hand[0].legalLanes,[0]);
  play(g,0,chief);
  applyAction(g,0,{type:'undo'});
  applyAction(g,0,{type:'undo'});
  play(g,0,chief);
  assert.equal(g.spent[0],2);
  assert.equal(viewFor(g,0).queued.at(-1).cost,2);
  reveal(g);
  assert.equal(g.unused[0],1);
  reveal(g);
  assert.equal(viewFor(g,0).unused,6);
  assert.equal(viewFor(g,0).board[0][0][0].power,8);
});

test('all premades and builder templates replay the same battle through reconnects',()=>{
  const starters=BUILD_TEMPLATES.map(d=>DECKS.includes(d)?d.id:d);
  let seed=514;
  const pick=items=>items[(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%items.length];
  for(const left of starters) for(const right of starters) {
    const config={seed,tactical:true};
    const game=createGame([left,right],config);
    let peer=createGame(reconnect([left,right]),config), steps=0;
    function send(s,action) {
      applyAction(game,s,action);
      peer=reconnect(peer);
      applyAction(peer,s,action);
      assert.equal(JSON.stringify(peer),JSON.stringify(game));
    }
    while(game.phase!=='finished') {
      assert.ok(++steps<250,'battle must make progress');
      if(game.prompt) {
        const s=game.prompt.s, prompt=viewFor(game,s).prompt;
        assert.equal(viewFor(game,1-s).prompt,null);
        assert.ok(prompt.options.length);
        send(s,{type:'choose',option:pick(prompt.options.map((_,i)=>i))});
      } else {
        const s=game.committed[0]?1:0;
        const legal=viewFor(game,s).hand.filter(c=>c.legalLanes.length);
        const unit=legal.length && pick(legal);
        send(s,unit?{type:'place',unit:unit.u,lane:pick(unit.legalLanes)}:{type:'commit'});
      }
      for(const row of game.board.flat()) assert.ok(row.length<=5);
      assert.ok(game.hand.every(hand=>hand.length<=7));
      const ids=[...game.board.flat(2),...game.hand.flat(),...game.discard.flat(),...game.pile.flat()];
      if(game.phase==='plan') ids.push(...game.orders.flat().map(o=>o.u));
      assert.equal(new Set(ids).size,ids.length);
    }
    assert.equal(game.round,7);
    assert.ok(resultOf(game));
  }
});
