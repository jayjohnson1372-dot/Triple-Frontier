import test from 'node:test';
import assert from 'node:assert/strict';
import {CARDS, createGame, applyAction, viewFor, resultOf} from '../src/multiplayer/engine/index.js';

function campaign(seed = 'recruitment-test') {
  return createGame(['vanguard','siege'], {seed,mode:'campaign'});
}

function commitBoth(g) {
  for (const seat of [0,1]) applyAction(g,seat,{type:'commit'});
}

function choose(g,seat,option) {
  return applyAction(g,seat,{type:'choose',option});
}

function playToDraw(g) {
  for (let turn=1;turn<=7;turn++) {
    commitBoth(g);
    while (g.prompt) choose(g,g.prompt.s,0);
  }
}

function addBoardUnit(g,seat,lane,id,u) {
  g.units[u] = {id,u,bonus:0,ready:true};
  g.board[seat][lane].push(u);
}

test('both seats draft privately after a draw; their choices grow fresh decks in either input order', () => {
  const g = campaign();
  playToDraw(g);
  assert.equal(g.phase,'reward');
  assert.equal(resultOf(g),null);
  const views = [viewFor(g,0),viewFor(g,1)];
  for (const v of views) {
    assert.equal(v.campaign.target,5);
    assert.equal(v.campaign.lastWinner,-1);
    assert.deepEqual(v.campaign.wins,[0,0]);
    assert.equal(new Set(v.campaign.offers).size,3);
    assert.ok(v.campaign.offers.every(id => Object.hasOwn(CARDS,id)));
    assert.deepEqual(v.campaign.ready,[false,false]);
    assert.deepEqual(v.campaign.deckSizes,[16,16]);
  }
  assert.throws(()=>choose(g,0,3));
  assert.throws(()=>choose(g,0,-1));
  assert.throws(()=>applyAction(g,0,{type:'commit'}));
  const chosen = [views[0].campaign.offers[1],views[1].campaign.offers[2]];
  const reversed = structuredClone(g);
  choose(reversed,1,2); choose(reversed,0,1);
  choose(g,0,1);
  assert.equal(viewFor(g,0).campaign.pick,chosen[0]);
  assert.deepEqual(viewFor(g,1).campaign.ready,[true,false]);
  assert.equal(viewFor(g,1).campaign.pick,null);
  assert.throws(()=>choose(g,0,0));
  const reconnected = JSON.parse(JSON.stringify(g));
  choose(g,1,2); choose(reconnected,1,2);
  assert.deepEqual(g,reconnected);
  assert.deepEqual(g,reversed);
  assert.equal(g.phase,'plan');
  assert.equal(g.round,1);
  assert.equal(g.campaign.battle,2);
  for (const seat of [0,1]) {
    assert.deepEqual(viewFor(g,seat).campaign.additions,[chosen[seat]]);
    assert.deepEqual(viewFor(g,seat).campaign.offers,[]);
    assert.equal(g.hand[seat].length,5);
    assert.equal(g.pile[seat].length,12);
    assert.equal(g.board[seat].flat().length,0);
    assert.equal(g.discard[seat].length,0);
    const ids = [...g.hand[seat],...g.pile[seat]].map(u=>g.units[u].id);
    assert.ok(ids.includes(chosen[seat]));
  }
});

test('an entire first-to-five series replays identical battles and one final result', () => {
  let g = campaign('vanguard-sweep');
  let mirror = campaign('vanguard-sweep');
  let previousWins = 0, awarded = 0, events = 0;
  function send(seat,action) {
    applyAction(g,seat,action);
    mirror = JSON.parse(JSON.stringify(mirror));
    applyAction(mirror,seat,action);
    assert.deepEqual(viewFor(g,0),viewFor(mirror,0));
    assert.ok(++events < 1200, 'series should make progress');
  }
  while (g.phase !== 'finished') {
    assert.equal(resultOf(g),null);
    if (g.phase === 'reward') {
      assert.equal(g.campaign.lastWinner,0);
      assert.equal(g.campaign.wins[0],++previousWins);
      assert.ok(previousWins<5);
      send(1,{type:'choose',option:awarded % 3});
      send(0,{type:'choose',option:0});
      awarded++;
      assert.deepEqual(viewFor(g,0).campaign.deckSizes,[16+awarded,16+awarded]);
    } else if (g.prompt) {
      const seat = g.prompt.s;
      send(seat,{type:'choose',option:g.prompt.skip ? -1 : 0});
    } else {
      const seat = g.committed[0] ? 1 : 0;
      const v = viewFor(g,seat);
      const play = seat === 0 && v.hand.find(c => c.legalLanes.length);
      if (play) {
        const lane = [...play.legalLanes].sort((a,b) => v.totals[seat][a]-v.totals[seat][b])[0];
        send(seat,{type:'place',unit:play.u,lane});
      } else send(seat,{type:'commit'});
    }
  }
  assert.deepEqual(resultOf(g),{winner:0});
  assert.deepEqual(g.campaign.wins,[5,0]);
  assert.equal(g.campaign.battle,5);
  assert.equal(awarded,4);
  assert.deepEqual(viewFor(g,0).campaign.offers,[]);
  assert.throws(()=>choose(g,1,0));
});

test('a tied series continues past nine battles until one seat has five wins', () => {
  const g=campaign('ten-battle-series');
  const outcomes=[0,1,0,1,-1,0,1,0,1,1];
  for (const [i, winner] of outcomes.entries()) {
    g.round=7;
    if (winner !== -1) {
      addBoardUnit(g,winner,0,'infantry',1001);
      addBoardUnit(g,winner,2,'infantry',1002);
    }
    commitBoth(g);
    if (i < outcomes.length-1) {
      assert.equal(g.phase,'reward');
      assert.equal(resultOf(g),null);
      choose(g,0,0); choose(g,1,1);
    }
  }
  assert.equal(g.phase,'finished');
  assert.equal(g.campaign.battle,10);
  assert.deepEqual(g.campaign.wins,[4,5]);
  assert.deepEqual(resultOf(g),{winner:1});
});

test('a surrender during a draft settles the whole campaign', () => {
  const g=campaign();
  playToDraw(g);
  choose(g,1,1);
  applyAction(g,0,{type:'resign'});
  assert.deepEqual(resultOf(g),{winner:1});
  assert.equal(g.reason,'resign');
  assert.throws(()=>choose(g,0,2));
});

test('Field Bunker transfers any subset simultaneously and preserves old single-unit orders', () => {
  const g = createGame(['vanguard','siege'], {seed:'garrison'});
  const bunker = Object.values(g.units).find(c=>c.id==='bunker').u;
  g.hand[0]=[bunker];g.supply[0]=12;
  addBoardUnit(g,0,0,'commander',101);
  addBoardUnit(g,0,0,'rifle',102);
  addBoardUnit(g,0,0,'rifle',103);
  addBoardUnit(g,0,1,'infantry',104);
  addBoardUnit(g,1,0,'medic',105);
  applyAction(g,0,{type:'place',unit:bunker,lane:0});
  commitBoth(g);
  const p=viewFor(g,0).prompt;
  assert.equal(p.kind,'garrison');
  assert.deepEqual(p.options.map(o=>o.u),[101,102,103]);
  assert.equal(viewFor(g,1).prompt,null);
  assert.throws(()=>choose(g,0,32+8));
  assert.throws(()=>choose(g,1,32+7));
  for (const mask of [0,1,3,5,7]) {
    const run=structuredClone(g);
    const selected=p.options.filter((_,i)=>mask & (1<<i));
    choose(run,0,32+mask);
    assert.equal(run.units[bunker].bonus,selected.reduce((sum,entry)=>sum+entry.power,0));
    assert.ok(selected.every(entry=>!run.board[0][0].includes(entry.u)));
    assert.ok(p.options.filter(o=>!selected.includes(o)).every(o=>run.board[0][0].includes(o.u)));
    assert.ok(run.board[0][1].includes(104));
    assert.ok(run.board[1][0].includes(105));
    assert.equal(run.discard[0].length,0);
    assert.equal(run.round,2);
  }
  const legacy=structuredClone(g),single=structuredClone(g);
  choose(legacy,0,1); choose(single,0,32+2);
  assert.deepEqual(legacy,single);
});
