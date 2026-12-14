// Run separately with Node 22+ and a local Firebase CLI Firestore emulator JAR:
// node tests/firestore-emulator.mjs /path/to/cloud-firestore-emulator.jar [existing.rules]
// No Firebase credentials or deployed projects are used.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { BUILD_TEMPLATES, DECKS } from '../src/multiplayer/engine/catalog.js';

const [, , jar, existingRules] = process.argv;
assert.ok(jar, 'Supply the local path to the Firestore emulator JAR');
const project = 'demo-triple-frontier';
const docs = `projects/${project}/databases/(default)/documents`;
const block = await readFile(new URL('../firestore.threefronts.rules', import.meta.url), 'utf8');
const base = existingRules ? await readFile(existingRules, 'utf8')
  : "rules_version = '2'; service cloud.firestore { match /databases/{database}/documents { } }";
const root = 'match /databases/{database}/documents {';
assert.ok(base.includes(root), 'Missing Firestore database match in base rules');
const dir = await mkdtemp(join(tmpdir(), 'tf-emulator-'));
const rulesFile = join(dir, 'test.rules');
// An already merged rules file should be tested exactly as it will be deployed.
await writeFile(rulesFile, base.includes('function tf2Deck(s) {') ? base : base.replace(root, () => root + '\n' + block));
const server = createServer().listen(0, '127.0.0.1');
await once(server, 'listening');
const { port } = server.address();
server.close();
await once(server, 'close');
const url = `http://127.0.0.1:${port}/v1/${docs}`;
const emulator = spawn('java', ['-jar', jar, '--host', '127.0.0.1', '--port', String(port),
  '--project_id', project, '--rules', rulesFile], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
let logs = '';
for (const stream of [emulator.stdout, emulator.stderr]) stream.on('data', data => {
  logs = (logs + data.toString()).slice(-5000);
});

// Unsigned emulator-only anonymous identities. No requests bypass the rules.
function bearer(uid) {
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const iat = Math.floor(Date.now() / 1000);
  const body = { sub: uid, user_id: uid, iat, exp: iat + 3600, auth_time: iat, aud: project,
    iss: 'https://securetoken.google.com/' + project, firebase: { sign_in_provider: 'anonymous' } };
  return 'Bearer ' + encode({ alg: 'none', typ: 'JWT' }) + '.' + encode(body) + '.';
}
async function request(uid, path, data, status = 200) {
  const response = await fetch(url + path, {
    method: data ? 'POST' : 'GET', redirect: 'error',
    headers: { 'content-type': 'application/json', ...(uid ? { authorization: bearer(uid) } : {}) },
    body: data ? JSON.stringify(data) : undefined
  });
  const result = await response.json();
  assert.equal(response.status, status, `${uid || 'unauthenticated'} ${path}: ${JSON.stringify(result)}`);
  return result.fields;
}
const commit = (uid, writes, status) => request(uid, ':commit', { writes }, status);
const read = (uid, path, status) => request(uid, '/' + path, null, status);
const fields = object => Object.fromEntries(Object.entries(object).map(([k, v]) => [k, encode(v)]));
function encode(v) {
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'object') return { mapValue: { fields: fields(v) } };
  if (typeof v === 'number') return { integerValue: String(v) };
  return { stringValue: v };
}
function write(path, data, timestamps = [], partial = false) {
  return {
    update: { name: docs + '/' + path, fields: fields(data) },
    ...(partial ? { updateMask: { fieldPaths: Object.keys(data) } } : {}),
    updateTransforms: timestamps.map(fieldPath => ({ fieldPath, setToServerValue: 'REQUEST_TIME' }))
  };
}
const patch = (path, data) => write(path, data, [], true);
const player = uid => 'threeFrontsV2Players/' + uid;
const profile = { elo: 1000, wins: 0, losses: 0, draws: 0, activeRoom: '', lastRoom: '' };
const templates = ['reserves', 'skypatrol'].map(id => BUILD_TEMPLATES.find(d => d.id === id));
const seats = ['host', 'guest'];
const decks = templates.map(({ name, cards }, i) => ({ name, cards, id: String(i + 1).repeat(20) }));
const deckPath = i => 'threeFrontsV2Decks/' + decks[i].id;
function publish(i, cards, version = 1) {
  const { name } = decks[i];
  return write(deckPath(i), { name, cards, ownerUid: seats[i], author: seats[i],
    prefixes: [name.toLowerCase()], version }, ['updatedAt']);
}

async function verifyDecks() {
  for (const uid of seats) await commit(uid, [write(player(uid), profile)]);
  await read('guest', player('host'), 403);
  await commit('host', [patch(player('host'), { elo: 1900 })], 403);
  const cards = decks[1].cards;
  for (const invalid of [cards.slice(1), Array(16).fill('infantry'),
    ['unknown', ...cards.slice(1)], ['fieldcommander', ...cards.slice(1)]]) {
    await commit('guest', [publish(1, invalid)], 403);
  }
  for (const [i, uid] of seats.entries()) await commit(uid, [publish(i, decks[i].cards)]);
  await read('', deckPath(0), 403);
  await read('guest', deckPath(0));
  await commit('guest', [publish(0, decks[0].cards, 2)], 403);
  await commit('host', [publish(0, decks[0].cards, 2)]);
  console.log('Passed profile, deck ownership, deck size, price, ID and copy limits');

}

async function verifyMatch(roomId, mode, preset) {
  const room = 'threeFrontsV2Rooms/' + roomId;
  const lobby = 'threeFrontsV2Lobbies/' + roomId;
  const change = data => write(room, data, ['updatedAt'], true);
  const lock = uid => patch(player(uid), { activeRoom: roomId, lastRoom: roomId });
  const common = { roomId, roomName: 'Joint exercise', mode,
    status: 'open', hostName: 'Host', hostElo: 1000 };
  const create = hostDeck => [
    write(room, { ...common, hostDeck, host: 'host', guest: '', guestName: '', guestDeck: '',
      guestElo: 1000, seed: '1234'.repeat(8), revision: 0, events: [],
      hostVote: -2, guestVote: -2, winner: -2, reason: '' }, ['createdAt', 'updatedAt']),
    write(lobby, { ...common, expiresAt: new Date(Date.now() + 3600000) }, ['createdAt']),
    lock('host')
  ];
  if (mode === 'duel') {
    if (preset === 'vanguard') await commit('host', create('reserves'), 403);
    await commit('host', create(preset));
    const cancel = [change({ status: 'cancelled', revision: 1 }),
      { delete: docs + '/' + lobby }, patch(player('host'), { activeRoom: '' })];
    if (preset === 'vanguard') await commit('guest', cancel, 403);
    await commit('host', cancel);
    await read('guest', lobby, 404);
    return;
  }
  await commit('host', create({ ...decks[0], cards: decks[1].cards }), 403);
  await commit('host', create(decks[0]));
  await read('guest', room);
  await read('guest', lobby);
  await commit('guest', [
    change({ status: 'playing', guest: 'guest', guestName: 'Guest',
      guestDeck: decks[1], guestElo: 1000, revision: 1 }),
    { delete: docs + '/' + lobby }, lock('guest')
  ]);
  await read('guest', lobby, 404);
  await read('outsider', room, 403);
  const event = { type: 'commit', seat: 0, requestId: 'renderTestFirstOrder',
    orders: [{ unit: 1, lane: 0 }], option: -1 };
  const turn = change({ revision: 2 });
  turn.updateTransforms.push({ fieldPath: 'events', appendMissingElements: { values: [encode(event)] } });
  await commit('guest', [turn], 403);
  await commit('host', [turn]);
  await commit('guest', [change({ revision: 3, events: [event, { type: 'choose', seat: 1,
    requestId: 'renderTestSecondOrder', orders: [], option: 2 }] })]);
  console.log('Passed published seat validation, room create/join, room privacy and order checks');

  await commit('host', [change({ revision: 4, hostVote: 0 })]);
  await commit('guest', [change({ revision: 5, guestVote: 0 })]);
  const finish = change({ revision: 6, status: 'finished', reason: 'battle', winner: 0 });
  const release = (uid, data) => patch(player(uid), { ...data, activeRoom: '' });
  await commit('guest', [finish], 403);
  await commit('guest', [finish, release('host', { elo: 1100, wins: 1 }),
    release('guest', { elo: 900, losses: 1 })], 403);
  await commit('guest', [finish, release('host', { elo: 1016, wins: 1 }),
    release('guest', { elo: 984, losses: 1 })]);
  for (const [i, uid] of seats.entries()) {
    const me = await read(uid, player(uid));
    assert.equal(me.activeRoom.stringValue, '');
    assert.equal(Number(me.elo.integerValue), i === 0 ? 1016 : 984);
  }
  console.log('Passed result agreement and atomic Elo settlement');
}

try {
  await once(emulator, 'spawn');
  for (let i = 0; i < 150; i++) {
    if (emulator.exitCode !== null) throw Error('Emulator exited during startup');
    if (await fetch(`http://127.0.0.1:${port}/`, { redirect: 'error' }).catch(() => null)) break;
    await wait(100);
  }
  await verifyDecks();
  assert.equal(new Set(DECKS.map(d => d.id)).size, 12);
  for (const [i, deck] of DECKS.entries()) {
    await verifyMatch('TF2345' + 'ABCDEFGHJKLMNPQRSTUVWXYZ'[i], 'duel', deck.id);
  }
  console.log('Passed all 12 premade duels, builder-only ID rejection and host-only cancellation');
  await verifyMatch('TF23456', 'campaign');
} catch (error) {
  console.error(logs);
  throw error;
} finally {
  if (emulator.pid && emulator.exitCode === null) {
    const stopped = once(emulator, 'exit');
    emulator.kill();
    await stopped;
  }
  await unlink(rulesFile);
  await rmdir(dir);
}
