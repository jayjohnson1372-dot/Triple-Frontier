import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { D, rows } from '../src/data.js';
import {
  CARDS, DECKS, BUILD_TEMPLATES, DECK_BUDGET, DECK_SIZE, MAX_COPIES,
  validDeckCards, customDeckProblem, deckTotals,
} from '../src/multiplayer/engine/catalog.js';

test('online play preserves every campaign card and leaves the solo collection intact', () => {
  assert.equal(Object.keys(D).length, rows.length);
  for (const [id, n, t, c, p, a] of rows) {
    const { deckValue, valueReason, ...definition } = CARDS[id];
    assert.deepEqual(definition, { id, n, t, c, p, a }, id);
    assert.deepEqual(D[id], definition, id);
    assert.notEqual(CARDS[id], D[id]);
  }
  const additions = Object.keys(CARDS).filter(id => !Object.hasOwn(D, id));
  assert.deepEqual(additions.sort(), ['bunker', 'shockmortar'].filter(id => !Object.hasOwn(D,id)));
});

test('each deck price matches Firestore and has an explanation in the builder', () => {
  const rules = readFileSync(new URL('../firestore.threefronts.rules', import.meta.url), 'utf8');
  const prices = rules.match(/function tf(?:2)?DeckValues\(\) \{\s*return \{([\s\S]*?)\};/);
  assert.ok(prices, 'Deck value map is missing from the Firestore rules');
  const entries = [...prices[1].matchAll(/'(\w+)'\s*:\s*(\d+)/g)];
  const expected = Object.fromEntries(entries.map(([, id, value]) => [id, Number(value)]));
  assert.deepEqual(Object.keys(CARDS).sort(), Object.keys(expected).sort(), 'Run npm run sync:cards to refresh the rule block');
  for (const { id, deckValue, valueReason } of Object.values(CARDS)) {
    assert.equal(deckValue, expected[id], id);
    assert.ok(Number.isInteger(deckValue) && deckValue >= 0 && deckValue <= 6, id);
    assert.ok(valueReason.trim(), id);
  }
});

test('the six room presets and builder templates are legal', () => {
  assert.deepEqual(DECKS.map(d => d.id), ['vanguard', 'airwing', 'armored', 'raiders', 'siege', 'signals']);
  assert.equal(new Set(BUILD_TEMPLATES.map(d => d.id)).size, BUILD_TEMPLATES.length);
  assert.ok(BUILD_TEMPLATES.length >= 8);
  for (const template of BUILD_TEMPLATES) {
    assert.equal(customDeckProblem(template.cards), '', template.name);
  }
});

test('new rosters enforce the point, size and copy limits while legacy snapshots still replay', () => {
  assert.deepEqual([DECK_SIZE, DECK_BUDGET, MAX_COPIES], [16, 36, 2]);
  const exact = DECKS.find(d => d.id === 'siege').cards;
  assert.equal(deckTotals(exact).value, 36);
  assert.match(customDeckProblem(exact.map(id => id === 'infantry' ? 'presser' : id)), /Reduce deck value by 1 /);
  const old = Array(16).fill('infantry');
  assert.ok(validDeckCards(old));
  assert.match(customDeckProblem(old), /14 extra copies/);
  assert.equal(validDeckCards(Array(16)), false);
  assert.equal(validDeckCards([...exact.slice(1), 'constructor']), false);
  assert.equal(validDeckCards(exact.slice(1)), false);
});
