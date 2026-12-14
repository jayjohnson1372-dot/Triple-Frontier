import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as idle } from 'node:timers/promises';
import Deckbuilder from '../src/multiplayer/client/deckbuilder.js';
import { BUILD_TEMPLATES, CARDS, DECKS } from '../src/multiplayer/engine/catalog.js';

// Exercise the real dialog's delegated actions and async store without a browser or Firebase.
function setup(t) {
  const events = {}, nodes = {}, saved = new Map(), equipped = [], published = [], queries = [];
  const dialog = {
    setAttribute() {}, contains: () => false, querySelectorAll: () => [],
    querySelector: key => nodes[key] ??= {},
    addEventListener: (name, handler) => events[name] = handler,
    showModal() { this.open = true; },
    close() { this.open = false; events.close(); }, remove() {},
  };
  const globals = {
    document: { querySelector: () => null, createElement: () => dialog, body: {append() {}} },
    localStorage: { getItem: key => saved.get(key), setItem: (key,value) => saved.set(key,value) },
  };
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(() => previous ? Object.defineProperty(globalThis,key,previous) : delete globalThis[key]);
  }
  const existing = {
    id:'O'.repeat(20), ownerUid:'guest', author:'Original', name:'First', version:5, cards:DECKS[0].cards,
  };
  const sdk = {
    uid:'guest', newDeckId: () => 'N'.repeat(20),
    async listDecks(query) {
      queries.push(query);
      return {decks:[{...existing, legacy:query.legacy}],after:null};
    },
    async publishDeck(deck) {
      published.push({...deck});
      return {...deck,version:deck.version+1};
    },
  };
  const open = () => Deckbuilder.open({
    store:async () => sdk, author:()=>'Guest', html:String, art:id=>id+'.png', equip:d=>equipped.push(d),
  });
  open();
  return {
    open, existing, queries, dialog, equipped, published,
    draft: () => JSON.parse(saved.get('triple-frontier.deck-draft.2')),
    click: (dk,key) => events.click({target:{closest:()=>({dataset:{dk,key}})}}),
    base: value => events.change({target:{value,hasAttribute:k=>k==='data-dk-base'}}),
  };
}

test('the editor shows the shared collection, enforces copies and resumes editable templates', t => {
  const ui = setup(t);
  assert.equal(ui.dialog.innerHTML.match(/data-dk="add"/g).length,Object.keys(CARDS).length);
  for (const template of BUILD_TEMPLATES) assert.ok(ui.dialog.innerHTML.includes(template.name));
  const patrol = BUILD_TEMPLATES.find(d => d.id === 'skypatrol');
  ui.base(patrol.id);
  ui.click('remove','infantry');
  ui.click('add','littleman');
  assert.equal(ui.draft().cards.length,15); // No points remain.
  ui.click('remove','salvado');
  ui.click('remove','pathrazer');
  ui.click('add','littleman');
  ui.click('add','littleman');
  assert.equal(ui.draft().cards.filter(id=>id==='littleman').length,2);
  assert.equal(ui.draft().cards.length,14);
  ui.click('close');
  ui.open();
  assert.match(ui.dialog.innerHTML,/14 \/ 16/);
  assert.equal(patrol.cards.length,16);
});

test('classic decks can only be copied into a fresh publication, even by their original owner', async t => {
  const ui = setup(t);
  ui.click('tab','legacy');
  await idle();
  assert.equal(ui.queries[0].legacy,true);
  ui.click('preview',ui.existing.id);
  assert.match(ui.dialog.innerHTML,/data-dk="copy"/);
  assert.doesNotMatch(ui.dialog.innerHTML,/data-dk="(edit|equip)"/);
  ui.click('equip');
  ui.click('edit');
  assert.equal(ui.equipped.length,0);
  ui.click('copy');
  assert.deepEqual(ui.draft().cards,ui.existing.cards);
  assert.equal(ui.draft().id,'');
  ui.click('publish');
  await idle();
  assert.equal(ui.published[0].version,0);
  assert.notEqual(ui.published[0].id,ui.existing.id);
  assert.equal(ui.equipped[0].id,ui.published[0].id);
});

test('My decks edits advance the existing published version and equip it', async t => {
  const ui = setup(t);
  ui.click('tab','mine');
  await idle();
  assert.equal(ui.queries[0].mine,true);
  assert.equal(ui.queries[0].legacy,false);
  ui.click('preview',ui.existing.id);
  ui.click('edit');
  ui.click('publish');
  await idle();
  assert.equal(ui.equipped[0].id,ui.existing.id);
  assert.equal(ui.equipped[0].version,ui.existing.version+1);
});
