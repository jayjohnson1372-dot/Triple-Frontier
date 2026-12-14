/* Triple Frontier's two-seat Firestore transport. Each device replays the same
 * seeded rules engine. Uncommitted orders stay in that device's local draft. */
import engine from '../engine/index.js';

const codeChars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const noVote = -2;
const maxEvents = 256;
// Keep incompatible card sets, replays and ratings out of each other's lobbies.
const collectionPrefix = 'threeFrontsV2';
function battleNumber(g) { return g.campaign?.battle || 1; }
const tiers = [[0,'Recruit','◇'],[900,'Corporal','❯'],[1100,'Sergeant','❯❯'],
  [1300,'Lieutenant','✦'],[1500,'Captain','✦✦'],[1700,'Colonel','✪'],[1900,'Marshal','♜']];
function rank(elo) {
  const [, name, badge] = tiers.slice().reverse().find(([low]) => elo >= low);
  return {rank:name, badge};
}
function ratings(r, winner) {
  const expected = Math.round(32 / (1 + 10 ** ((r.guestElo - r.hostElo) / 400)));
  const actual = winner === 0 ? 32 : winner === 1 ? 0 : 16;
  const delta = Math.max(-Math.min(r.hostElo,10000-r.guestElo), Math.min(Math.min(r.guestElo,10000-r.hostElo),actual-expected));
  return [r.hostElo,r.guestElo].map((before, seat) => {
    const after = before + (seat === 0 ? delta : -delta);
    return {before,after,delta:after-before,...rank(after)};
  });
}
const blankProfile = () => ({elo:1000,wins:0,losses:0,draws:0,activeRoom:'',lastRoom:''});
const decorate = p => ({...p,...rank(p.elo)});
function fail(code, message) { throw Object.assign(new Error(message), {code}); }
function textLabel(value, max, label) {
  const s = typeof value === 'string' ? value.trim().normalize('NFC') : '';
  if (!s || s.length > max || /[<>\p{Cc}\p{Cf}]/u.test(s)) fail('invalid-argument','Enter a valid '+label+'.');
  return s;
}
function checkId(id) {
  if (!/^[A-HJ-NP-Z2-9]{7}$/.test(id || '')) fail('invalid-argument','Enter a seven-character room code.');
}
function randomSeed() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2,'0')).join('');
}
async function codeFor(uid, requestId) {
  // Stable after a lost acknowledgement, including retry in another tab.
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(uid+'|'+requestId)));
  return Array.from(bytes.slice(0,7), n=>codeChars[n % codeChars.length]).join('');
}
const asMillis = t => typeof t?.toMillis === 'function' ? t.toMillis() : new Date(t).getTime();
const response = r => ({roomId:r.roomId,status:r.status,revision:r.revision});
function seatOf(r, uid) {
  if (r.host === uid) return 0;
  if (r.guest === uid) return 1;
  fail('permission-denied','You do not have a seat at this table.');
}
function applyEvent(state, event) {
  if (event.type === 'commit') {
    if (state.phase !== 'plan' || state.committed[event.seat]) throw Error('Orders are already locked.');
    for (const order of event.orders) engine.applyAction(state,event.seat,{type:'place',unit:order.unit,lane:order.lane});
    engine.applyAction(state,event.seat,{type:'commit'});
  } else if (event.type === 'choose') {
    engine.applyAction(state,event.seat,{type:'choose',option:event.option});
  } else throw Error('Unknown event.');
}
function initialState(r) {
  return engine.createGame([r.hostDeck,r.guestDeck],{seed:r.seed,mode:r.mode});
}
function replayEvents(state, events) {
  for (const event of events) {
    // Partial placement from an invalid event must never affect the position.
    const next = structuredClone(state);
    try { applyEvent(next,event); state = next; } catch { /* Ignore illegal orders on both devices. */ }
  }
  return state;
}

function create({db,dbAPI,uid}) {
  const {doc,collection,runTransaction,query,where,orderBy,limit,onSnapshot,serverTimestamp,increment,arrayUnion,getDocFromServer} = dbAPI;
  const player = id => doc(db,collectionPrefix + 'Players',id);
  const roomRef = id => doc(db,collectionPrefix + 'Rooms',id);
  const lobby = id => doc(db,collectionPrefix + 'Lobbies',id);
  const publishedDecks = collection(db,collectionPrefix + 'Decks');
  const deckRef = id => doc(publishedDecks,id);
  const validDeckId = id => typeof id === 'string' && /^[A-Za-z0-9]{20}$/.test(id);

  async function publishDeck(draft, author) {
    if (!validDeckId(draft.id)) fail('invalid-argument','Invalid deck ID.');
    const problem = engine.customDeckProblem(draft.cards);
    if (problem) fail('invalid-argument',problem);
    const name = textLabel(draft.name,40,'deck name');
    const callsign = textLabel(author,28,'commander name');
    const cards = [...draft.cards], lower = name.toLowerCase();
    const prefixes = new Set();
    for (const word of [lower,...lower.split(/\s+/u)]) {
      let prefix = '';
      for (const ch of word) { prefix += ch; prefixes.add(prefix); }
    }
    const ref = deckRef(draft.id);
    return runTransaction(db,async tx => {
      const snap = await tx.get(ref), prior = snap.data();
      if (prior && prior.ownerUid !== uid) fail('permission-denied','Only the author can edit this deck.');
      // A retried save after a lost acknowledgement must return the same version.
      if (prior?.version === draft.version + 1 && prior.name === name && prior.author === callsign &&
          JSON.stringify(prior.cards) === JSON.stringify(cards)) return {...prior,id:ref.id};
      if ((prior?.version || 0) !== draft.version)
        fail('failed-precondition','This deck changed on another device. Reopen it in My decks or save a copy.');
      const data = {ownerUid:uid,name,author:callsign,cards,prefixes:[...prefixes],version:draft.version+1,updatedAt:serverTimestamp()};
      tx.set(ref,data);
      return {id:ref.id,name,author:callsign,cards,ownerUid:uid,version:data.version};
    });
  }
  async function listDecks({mine=false,search='',after=null,legacy=false}={}) {
    // Classic decks are import sources only. All writes and seat snapshots use V2.
    const library = legacy ? collection(db,'threeFrontsDecks') : publishedDecks;
    const term = search.trim().normalize('NFC').toLowerCase();
    const clauses = mine ? [where('ownerUid','==',uid)] : term ? [where('prefixes','array-contains',term)] : [orderBy('updatedAt','desc')];
    if (after) clauses.push(dbAPI.startAfter(after));
    const snap = await dbAPI.getDocsFromServer(query(library,...clauses,limit(21)));
    const page = snap.docs.slice(0,20);
    const decks = page.map(d=>({...d.data(),id:d.id,legacy})).filter(d=>engine.validDeckCards(d.cards));
    return {decks,after:snap.size>20 ? page.at(-1) : null};
  }

  const drafts = new Map();
  const active = new Map();
  const observers = new Map();
  const settling = new Set();
  const recheckAgreement = new Set();
  const pages = new Map();
  const tails = new Map();
  const pageKey = (roomId, key) => roomId+'/'+key;
  const archiveRef = (roomId,key) => doc(roomRef(roomId),'campaignPages',key);

  // Every archived page is immutable. Rejoining either seat reconstructs the
  // series from Firestore alone, then reuses the replayed prefix for live turns.
  async function loadPrefix(r) {
    let key = r.archive || '';
    const missing = [];
    while (key && !pages.has(pageKey(r.roomId,key))) {
      const snap = await getDocFromServer(archiveRef(r.roomId,key));
      if (snap.metadata.hasPendingWrites) fail('unavailable','Waiting for the campaign history to synchronize.');
      if (!snap.exists()) fail('data-loss','A campaign history page is missing.');
      const data = snap.data();
      missing.push({key,data});
      key = data.previous;
    }
    let base = key ? pages.get(pageKey(r.roomId,key)).state : null;
    for (const {key,data} of missing.reverse()) {
      base = replayEvents(base || initialState(r),data.events);
      const receipts = new Set(data.events.map(e=>e.seat+':'+e.requestId));
      pages.set(pageKey(r.roomId,key),{state:base,previous:data.previous,receipts});
    }
  }
  function replay(r) {
    const prefix = r.archive ? pages.get(pageKey(r.roomId,r.archive)) : null;
    if (r.archive && !prefix) fail('unavailable','Loading campaign history. Please retry.');
    const prior = tails.get(r.roomId);
    if (prior?.source===r) return structuredClone(prior.state);
    // Firestore can deliver cache, optimistic and confirmed snapshots. Verify
    // the full prefix before extending a cache so rollbacks also replay correctly.
    const fingerprints = r.events.map(e=>JSON.stringify(e));
    const compatible = prior && prior.source.seed===r.seed && prior.source.archive===r.archive
      && JSON.stringify(prior.source.hostDeck)===JSON.stringify(r.hostDeck) && JSON.stringify(prior.source.guestDeck)===JSON.stringify(r.guestDeck)
      && prior.fingerprints.length<=fingerprints.length
      && prior.fingerprints.every((f,i)=>f===fingerprints[i]);
    const start = compatible ? prior.state : prefix ? prefix.state : initialState(r);
    const offset = compatible ? prior.fingerprints.length : 0;
    const state = replayEvents(start,r.events.slice(offset));
    tails.set(r.roomId,{source:r,fingerprints,state});
    return structuredClone(state);
  }
  function alreadyApplied(r,seat,requestId) {
    if (r.events.some(e=>e.seat===seat && e.requestId===requestId)) return true;
    let key = r.archive;
    while (key) {
      const page = pages.get(pageKey(r.roomId,key));
      if (page.receipts.has(seat+':'+requestId)) return true;
      key = page.previous;
    }
    return false;
  }
  function draftKey(id) { return 'threefronts.orders.v2.'+uid+'.'+id; }
  function getDraft(id) {
    if (!drafts.has(id)) {
      try { drafts.set(id, JSON.parse(globalThis.localStorage?.getItem(draftKey(id)) || 'null')); }
      catch { drafts.set(id,null); }
    }
    return drafts.get(id);
  }
  function storeDraft(id, draft) {
    drafts.set(id,draft);
    try {
      if (draft) globalThis.localStorage?.setItem(draftKey(id),JSON.stringify(draft));
      else globalThis.localStorage?.removeItem(draftKey(id));
    } catch { /* In-memory drafts also work when device storage is unavailable. */ }
  }
  function withDraft(r, g, seat) {
    const draft = getDraft(r.roomId);
    if (r.status !== 'playing' || g.phase !== 'plan' || g.committed[seat] || draft?.round !== g.round || (draft.battle || 1) !== battleNumber(g)) return [];
    const orders = Array.isArray(draft.orders) ? draft.orders.slice(0,12) : [];
    const applied = [];
    for (const order of orders) {
      try {
        engine.applyAction(g,seat,{type:'place',unit:order.unit,lane:order.lane});
        applied.push(order);
      } catch { break; }
    }
    return applied;
  }
  function render(r) {
    const seat = seatOf(r,uid);
    const players = [{name:r.hostName,deckId:r.hostDeck.id || r.hostDeck,deckName:r.hostDeck.name,elo:r.hostElo,...rank(r.hostElo)}];
    if (r.guest) players.push({name:r.guestName,deckId:r.guestDeck.id || r.guestDeck,deckName:r.guestDeck.name,elo:r.guestElo,...rank(r.guestElo)});
    let view = null;
    if (r.guest) {
      const g = replay(r);
      if (r.status === 'finished' && r.reason === 'forfeit' && g.phase !== 'finished') {
        engine.applyAction(g,1-r.winner,{type:'resign'});
      }
      withDraft(r,g,seat);
      view = engine.viewFor(g,seat);
    }
    const result = r.status === 'finished' ? {
      winner:r.winner === -1 ? null : r.winner, reason:r.reason, ratings:ratings(r,r.winner),
    } : null;
    return {
      ...response(r),mode:r.mode,roomName:r.roomName,updatedAt:r.updatedAt,seat,players,result,
      viewJson:view ? JSON.stringify(view) : null,
      awaitingAgreement:r.status === 'playing' && view?.phase === 'finished',
    };
  }
  function emit(id) {
    const obs = observers.get(id), cached = active.get(id);
    if (obs && cached) obs.next(render(cached.data),{fromCache:cached.fromCache});
  }
  async function profile() {
    return runTransaction(db,async tx => {
      const ref = player(uid), snap = await tx.get(ref);
      if (snap.exists()) return decorate(snap.data());
      const fresh = blankProfile();
      tx.set(ref,fresh);
      return decorate(fresh);
    });
  }
  function finish(tx, r, winner, reason) {
    const updated = {...r,status:'finished',winner,reason,revision:r.revision+1};
    tx.update(roomRef(r.roomId), {status:'finished',winner,reason,revision:updated.revision,updatedAt:serverTimestamp()});
    ratings(r,winner).forEach((rating,seat) => {
      const counter = winner === -1 ? 'draws' : winner === seat ? 'wins' : 'losses';
      tx.update(player(seat ? r.guest : r.host),{activeRoom:'',lastRoom:r.roomId,elo:rating.after,[counter]:increment(1)});
    });
    return updated;
  }
  async function agree(id) {
    if (settling.has(id)) {
      recheckAgreement.add(id);
      return;
    }
    settling.add(id);
    try {
      // A peer can have recorded their agreement while this browser was away.
      // Each pass advances at most one legal transition: our vote, then settlement.
      for (let pass=0;pass<2;pass++) {
        const voted = await runTransaction(db,async tx => {
          const ref = roomRef(id), snap = await tx.get(ref);
          if (!snap.exists()) return false;
          const r=snap.data(), seat=seatOf(r,uid);
          if (r.status !== 'playing') return false;
          await loadPrefix(r);
          const outcome=engine.resultOf(replay(r));
          if (!outcome) return false;
          const winner=outcome.winner ?? -1;
          const field=seat===0?'hostVote':'guestVote';
          if (r[field] !== winner) {
            tx.update(ref,{[field]:winner,revision:increment(1),updatedAt:serverTimestamp()});
            return true;
          }
          if (r.hostVote === winner && r.guestVote === winner) finish(tx,r,winner,'battle');
          return false;
        });
        if (!voted) break;
      }
    } catch (err) {
      if (err.code !== 'permission-denied') throw err;
      // The other peer may finish the same atomic settlement before our
      // transaction's precondition is evaluated against the terminal room.
      const latest = await getDocFromServer(roomRef(id));
      if (!latest.exists() || latest.data().status !== 'finished') throw err;
    } finally {
      settling.delete(id);
      if (recheckAgreement.delete(id) && observers.has(id) && active.get(id)?.data.status === 'playing') {
        // A snapshot can arrive between our last transaction read and its completion.
        await agree(id);
      }
    }
  }
  function watchRoom(id,next,error) {
    checkId(id);
    const marker={next,error};
    observers.set(id,marker);
    let serial = 0;
    const stop=onSnapshot(roomRef(id),{includeMetadataChanges:true},async snap=>{
      const snapshotNumber = ++serial;
      try {
        if (!snap.exists()) {
          if (!snap.metadata.fromCache) fail('not-found','This room could not be found.');
          return;
        }
        const data=snap.data();
        // A rejected optimistic batch can temporarily expose a forged archive
        // in the SDK's local cache. Only trust a server-confirmed new page.
        if (snap.metadata.hasPendingWrites || (snap.metadata.fromCache && data.archive && !pages.has(pageKey(id,data.archive)))) return;
        await loadPrefix(data);
        if (snapshotNumber !== serial || observers.get(id)!==marker) return;
        active.set(id,{data,fromCache:snap.metadata.fromCache});
        const projection=render(data);
        next(projection,{fromCache:snap.metadata.fromCache});
        if (data.status==='finished' || data.status==='cancelled') storeDraft(id,null);
        if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites && projection.awaitingAgreement) {
          agree(id).catch(error);
        }
      } catch (err) { if (snapshotNumber === serial && observers.get(id)===marker) error(err); }
    },error);
    return () => {
      stop();
      if (observers.get(id)===marker) {
        observers.delete(id);
        active.delete(id);
        tails.delete(id);
        for (const key of pages.keys()) if (key.startsWith(id+'/')) pages.delete(key);
      }
    };
  }
  function watchProfile(next,error) {
    return onSnapshot(player(uid),snap=>{if (snap.exists()) next(decorate(snap.data()),snap.metadata);},error);
  }
  function watchLobbies(next,error) {
    return onSnapshot(query(collection(db,collectionPrefix + 'Lobbies'),where('expiresAt','>',new Date()),
      orderBy('expiresAt','desc'),limit(50)),snap=>{
      next(snap.docs.map(d=>{const r=d.data();return {...r,roomId:d.id,hostRank:rank(r.hostElo).rank};}),snap.metadata);
    },error);
  }
  async function enter(cmd) {
    const premade = engine.DECKS.some(d=>d.id===cmd.deckId);
    if (!premade && !validDeckId(cmd.deckId)) fail('invalid-argument','Select a multiplayer deck.');
    const name=textLabel(cmd.name,28,'commander name');
    const creating=cmd.op==='create';
    const id=creating ? await codeFor(uid,cmd.requestId) : cmd.roomId;
    checkId(id);
    if (creating && cmd.mode != null && !['duel','campaign'].includes(cmd.mode)) fail('invalid-argument','Select a game mode.');
    const seed=creating ? randomSeed() : '';
    return runTransaction(db,async tx=>{
      const me=player(uid), pSnap=await tx.get(me);
      if (!pSnap.exists()) fail('failed-precondition','Reconnect to initialize your commander profile.');
      const p=pSnap.data(), ref=roomRef(id);
      if (p.activeRoom===id || (!p.activeRoom && p.lastRoom===id)) {
        const resume=await tx.get(ref);
        if (resume.exists() && (resume.data().host===uid || resume.data().guest===uid)) return response(resume.data());
      }
      if (p.activeRoom) fail('failed-precondition','Resume or leave your current room first.');
      let startingDeck = cmd.deckId;
      if (!premade) {
        const published = (await tx.get(deckRef(cmd.deckId))).data();
        if (!published || published.version !== cmd.deckVersion)
          fail('failed-precondition','Your selected deck has changed. Select its latest version in the public library.');
        const problem = engine.customDeckProblem(published.cards);
        if (problem) fail('failed-precondition',problem + ' Update the deck in the deckbuilder before playing.');
        startingDeck = {id:cmd.deckId,name:published.name,cards:published.cards};
      }
      let r;
      if (creating) {
        const roomName=cmd.roomName ? textLabel(cmd.roomName,40,'room name') : name+'\'s table';
        r={roomId:id,roomName,mode:cmd.mode ?? 'duel',status:'open',host:uid,guest:'',hostName:name,guestName:'',
          hostDeck:startingDeck,guestDeck:'',hostElo:p.elo,guestElo:1000,seed,revision:0,
          events:[],hostVote:noVote,guestVote:noVote,winner:noVote,reason:'',
          createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
        tx.set(ref,r);
        tx.set(lobby(id),{roomId:id,roomName,mode:r.mode,hostName:name,hostElo:p.elo,status:'open',
          createdAt:serverTimestamp(),expiresAt:new Date(Date.now()+24*60*60*1000)});
      } else {
        const match=await tx.get(ref), listing=await tx.get(lobby(id));
        if (!match.exists() || !listing.exists() || asMillis(listing.data().expiresAt)<=Date.now()) {
          fail('failed-precondition','This room has closed or expired.');
        }
        r=match.data();
        if (r.status!=='open' || r.host===uid) fail('failed-precondition','This seat is unavailable.');
        if (typeof r.hostDeck !== 'string' && engine.customDeckProblem(r.hostDeck.cards))
          fail('failed-precondition','The host must open a new room with a deck that meets the current limits.');
        const changes={guest:uid,guestName:name,guestDeck:startingDeck,guestElo:p.elo,status:'playing',
          revision:r.revision+1,updatedAt:serverTimestamp()};
        tx.update(ref,changes); tx.delete(lobby(id));
        r={...r,...changes};
      }
      tx.update(me,{activeRoom:id,lastRoom:id});
      return response(r);
    });
  }
  async function localOrder(cmd,cached) {
    const r=cached?.data;
    if (!r || r.status!=='playing' || r.revision!==cmd.revision) fail('aborted','Check the latest battlefield and try again.');
    const seat=seatOf(r,uid), g=replay(r), orders=withDraft(r,g,seat);
    if (cmd.action.type==='place' && orders.length>=12) fail('failed-precondition','You can queue twelve units per turn.');
    engine.applyAction(g,seat,cmd.action);
    if (cmd.action.type==='undo') orders.pop();
    else orders.push({unit:cmd.action.unit,lane:cmd.action.lane});
    storeDraft(r.roomId,{battle:battleNumber(g),round:g.round,orders});
    emit(r.roomId);
    return response(r);
  }
  async function write(cmd) {
    const id=cmd.roomId;
    checkId(id);
    const cached=active.get(id);
    if (cmd.op==='act' && ['place','undo'].includes(cmd.action?.type)) return localOrder(cmd,cached);
    const ref=roomRef(id);
    const origin=cached?.data.guest && cached.data.revision===cmd.revision ? replay(cached.data) : null;
    const committedDraft=getDraft(id);
    let rolling=false;
    try {
      return await runTransaction(db,async tx=>{
        const snap=await tx.get(ref);
        if (!snap.exists()) fail('not-found','This room could not be found.');
        const r=snap.data(), seat=seatOf(r,uid);
        if (cmd.op==='cancel') {
          if (r.status==='cancelled' && seat===0) return response(r);
          if (r.status!=='open' || seat!==0) fail('failed-precondition','Only the waiting host can close this room.');
          tx.update(ref,{status:'cancelled',revision:r.revision+1,updatedAt:serverTimestamp()});
          tx.delete(lobby(id));
          tx.update(player(uid),{activeRoom:'',lastRoom:id});
          return response({...r,status:'cancelled',revision:r.revision+1});
        }
        if (cmd.op==='forfeit') {
          if (r.status==='finished' && r.reason==='forfeit' && r.winner===1-seat) return response(r);
          if (r.status!=='playing') fail('failed-precondition','This match is already over.');
          return response(finish(tx,r,1-seat,'forfeit'));
        }
        await loadPrefix(r);
        if (alreadyApplied(r,seat,cmd.requestId)) return response(r);
        if (r.status!=='playing') fail('failed-precondition','This match is already over.');
        rolling = r.events.length >= maxEvents;
        if (rolling && r.mode!=='campaign') fail('resource-exhausted','This room has reached its order limit.');
        const state=replay(r);
        const committing=cmd.action?.type==='commit';
        if (!committing && cmd.action?.type!=='choose') fail('invalid-argument','Unknown battle order.');
        // A simultaneous opposing commit does not invalidate our own prepared turn.
        const sameBattle = origin && battleNumber(origin)===battleNumber(state);
        const simultaneousOrder = sameBattle && committing && origin.round===state.round && state.phase==='plan' && !state.committed[seat];
        const simultaneousDraft = sameBattle && !committing && origin.phase==='reward' && state.phase==='reward' && state.campaign.picks[seat]===null;
        if (r.revision!==cmd.revision && !simultaneousOrder && !simultaneousDraft) {
          fail('aborted','The battlefield has changed. Check the current orders and try again.');
        }
        const event={seat,requestId:cmd.requestId,type:committing?'commit':'choose',
          orders:committing && committedDraft?.round===state.round && (committedDraft.battle || 1)===battleNumber(state) ? committedDraft.orders : [],
          option:committing?-1:cmd.action.option};
        applyEvent(state,event);
        if (rolling) {
          const archive = 'p'+r.revision;
          tx.set(archiveRef(id,archive),{previous:r.archive || '',events:r.events});
          tx.update(ref,{archive,events:[event],revision:increment(1),updatedAt:serverTimestamp()});
        } else {
          tx.update(ref,{events:arrayUnion(event),revision:increment(1),updatedAt:serverTimestamp()});
        }
        return response({...r,revision:r.revision+1});
      });
    } catch (error) {
      if (rolling && error.code==='permission-denied') fail('campaign-history-permission',
        'This long campaign needs the updated Firestore history rules. Your match is saved. Retry this order after the project owner publishes the rules.');
      throw error;
    }
  }
  async function call(cmd) {
    if (cmd?.op==='profile') return profile();
    if (!/^[A-Za-z0-9_-]{12,80}$/.test(cmd?.requestId || '')) fail('invalid-argument','Invalid request identifier.');
    if (cmd.op==='create' || cmd.op==='join') return enter(cmd);
    if (['act','cancel','forfeit'].includes(cmd.op)) return write(cmd);
    fail('invalid-argument','Unknown command.');
  }
  return {call,watchProfile,watchLobbies,watchRoom,uid,listDecks,publishDeck,newDeckId:()=>doc(publishedDecks).id};
}
export {create};
export default {create};
