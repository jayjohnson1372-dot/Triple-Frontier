import test from 'node:test';
import assert from 'node:assert/strict';
import Effects from '../src/multiplayer/client/battle-effects.js';
import Gazette from '../src/multiplayer/client/gazette.js';

const frame = {
  mine: 0, round: 4,
  board: [[[ { id: 'chief' } ], [], []], [[ { id: 'salvado' } ], [], []]],
  totals: [[2, 0, 0], [4, 0, 0]]
};

test('the new card effects respect unit identity and ignore already seen events', () => {
  const state = Effects.create();
  const events = [
    {seq: 1, seat: 0, lane: 0, kind: 'reveal', card: 'twinster', unit: 12},
    {seq: 2, seat: 0, lane: 0, kind: 'deploy', card: 'twinster', unit: 45},
    {seq: 3, seat: 0, lane: 0, kind: 'destroy', card: 'twinster', source: 'chief', unit: 45},
    {seq: 4, seat: 1, lane: 0, kind: 'move', card: 'salvado', unit: 15}
  ];
  const beats = Effects.absorb(state,events,frame);
  assert.deepEqual(beats.map(b => [b.type,b.unit,b.own]), [
    ['reinforce',12,true], ['enter',45,true], ['barrage',45,true], ['enter',15,false]
  ]);
  assert.deepEqual(Effects.absorb(state,events,frame), []);
  assert.equal(state.scars[0].length,1);
  const restored = Effects.create();
  assert.deepEqual(Effects.absorb(restored,events,frame,{historical:true}), []);
  assert.equal(restored.scars[0][0].at,0);
  assert.equal(restored.seq,4);
});

test('field sketch uses the captured front with current Vite artwork paths', () => {
  const state = Effects.create();
  Effects.absorb(state, [], frame);
  Effects.absorb(state, [], {...frame,totals:[[4,0,0],[4,0,0]]});
  const capture = {...frame,totals:[[6,0,0],[4,0,0]]};
  assert.equal(Effects.absorb(state, [], capture)[0].type,'capture');
  const panel = Effects.gazette(state, capture, ['First & second','West','East'],
    id => '/Triple-Frontier/assets/' + id + '-H5_1a.png', 'victory');
  assert.match(panel,/First &amp; second/);
  for (const id of ['chief','salvado','village']) assert.ok(panel.includes('/Triple-Frontier/assets/'+id+'-H5_1a.png'));
  assert.match(panel, /Control of this front changed hands on turn 4/);
});

test('campaign route cycles deterministically, uses regional pictures and escapes opponent text', () => {
  const route = Array.from({length:10}, (_, i) => Gazette.rankedRegion('AGL729Y', i+1));
  assert.equal(new Set(route).size, 10);
  assert.equal(Gazette.rankedRegion('AGL729Y',11),route[0]);
  for (const region of route) {
    for (const outcome of ['victory','defeat','draw']) {
      const paper = Gazette.edition({region,outcome,summary:'<Rival> & Co',figures:[['Wins',1]],issue:'Battle 1'});
      assert.match(paper,/&lt;Rival&gt; &amp; Co/);
      assert.ok(paper.includes(outcome === 'draw' ? '/img/bridge.webp' : '/gazette/'+region.slug+'-'+outcome+'.webp'));
    }
  }
});
