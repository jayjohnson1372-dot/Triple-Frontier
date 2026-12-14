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

test('all twelve room presets and the two extra builder templates are legal', () => {
  assert.deepEqual(DECKS.map(d => d.id), [
    'vanguard', 'airwing', 'armored', 'raiders', 'siege', 'signals',
    'aftershock', 'blackwatch', 'salvage', 'highflight', 'windfall', 'ironclad',
  ]);
  assert.equal(new Set(DECKS.map(d => [...d.cards].sort().join(' '))).size, DECKS.length);
  assert.equal(new Set(BUILD_TEMPLATES.map(d => d.id)).size, BUILD_TEMPLATES.length);
  assert.ok(BUILD_TEMPLATES.length >= DECKS.length + 2);
  for (const deck of DECKS) {
    assert.ok(BUILD_TEMPLATES.includes(deck), deck.id);
    assert.ok(deck.description.trim(), deck.id);
  }
  for (const template of BUILD_TEMPLATES) {
    assert.equal(customDeckProblem(template.cards), '', template.name);
  }
});

test('Firestore allows the same preset IDs as the match engine', () => {
  const rules = readFileSync(new URL('../firestore.threefronts.rules', import.meta.url), 'utf8');
  const allowed = rules.match(/function tf2Deck\(s\)\s*\{[^}]*?s in \[([^\]]+)\]/);
  assert.ok(allowed, 'Missing room preset list');
  const ids = [...allowed[1].matchAll(/'([^']+)'/g)].map(match => match[1]);
  assert.deepEqual(ids.sort(), DECKS.map(d => d.id).sort());
});

test('expansion decks have cheap openings and cover every new ability', () => {
  const expansion = DECKS.slice(6);
  for (const deck of expansion) {
    assert.ok(deck.cards.filter(id => CARDS[id].c <= 1).length >= 4, deck.id);
  }
  const pool = new Set(expansion.flatMap(d => d.cards));
  for (const id of [
    'fieldcommander', 'chief', 'armsdealer', 'airstriker', 'squadleader', 'valor',
    'agitator', 'searchparty', 'survivor', 'shadow', 'basterds', 'easycompany',
    'littleman', 'twinster', 'pathrazer', 'dogfighter', 'salvado', 'raptor', 'airchief', 'presser',
  ]) assert.ok(pool.has(id), id);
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
