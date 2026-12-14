import {readFileSync,writeFileSync} from 'node:fs';
import {CARDS} from '../src/multiplayer/engine/catalog.js';
import {rows} from '../src/data.js';
import assert from 'node:assert/strict';

const block = new URL('../firestore.threefronts.rules', import.meta.url);
const src = readFileSync(block, 'utf8');
assert.equal(new Set(rows.map(row => row[0])).size, rows.length, 'Duplicate card ID');
const prices = Object.entries(CARDS).map(([id,card]) => {
  assert.match(id, /^[a-zA-Z0-9_]+$/);
  assert.ok(['G','F','A'].includes(card.t) && Number.isInteger(card.c) && Number.isInteger(card.p),id);
  assert.ok(Number.isInteger(card.deckValue) && card.deckValue >= 0 && card.deckValue <= 6, id);
  return "'"+id+"':"+card.deckValue;
});
const lines = [];
for (let i = 0; i < prices.length; i += 7) lines.push(prices.slice(i,i+7).join(', '));
const table = /(function tf2DeckValues\(\) \{\s*return \{)[\s\S]*?(\n  \};)/;
assert.match(src,table);
const updated = src.replace(table, (_,header,end) => header+'\n    '+lines.join(',\n    ')+end);
if (updated !== src) {
  writeFileSync(block,updated);
  console.log('Updated '+prices.length+' prices. Publish the refreshed Triple Frontier v2 block on Magic Servers.');
} else console.log('All '+prices.length+' prices are current.');
