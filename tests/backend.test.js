import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setImmediate as nextTick} from 'node:timers/promises';
import {create} from '../src/multiplayer/client/firestore-game.js';
import {BUILD_TEMPLATES, DECKS} from '../src/multiplayer/engine/catalog.js';

// In-memory Firestore adapter. Drive the real transport with independent
// clients, explicitly delivering snapshots to simulate delayed connections.
// This tests the client protocol, not Firebase permissions.
function fixture() {
  const db = {path:''}, records = new Map(), subscriptions = new Set();
  const ref = (parent, id = randomUUID().replaceAll('-','').slice(0,20)) =>
    ({id,path:parent.path ? parent.path+'/'+id : id});
  const snapshot = r => {
    const value = structuredClone(records.get(r.path));
    return {id:r.id, metadata:{fromCache:false,hasPendingWrites:false},
      data:()=>value, exists:()=>value!==undefined};
  };
  const api = {
    doc:(parent,group,id)=>id ? ref(ref(parent,group),id) : ref(parent,group),
    collection:ref, serverTimestamp:()=>new Date(), getDocFromServer:snapshot,
    increment:n=>({apply:x=>x+n}), arrayUnion:e=>({apply:x=>[...x,e]}),
    where:(field,op,value)=>({field,op,value}), orderBy:()=>({}), limit:n=>({limit:n}),
    query:(group,...clauses)=>({group,clauses}),
    getDocsFromServer:({group,clauses})=>{
      let docs = [...records.keys()].filter(k=>k.startsWith(group.path+'/'))
        .map(path=>snapshot({path,id:path.split('/').at(-1)}));
      for (const {field,op,value,limit} of clauses) {
        if (op==='array-contains') docs=docs.filter(d=>d.data()[field].includes(value));
        if (op==='==') docs=docs.filter(d=>d.data()[field]===value);
        if (limit) docs=docs.slice(0,limit);
      }
      return {docs,size:docs.length};
    },
    onSnapshot:(r,_,next)=>{
      const listener=()=>next(snapshot(r));
      subscriptions.add(listener);
      return ()=>subscriptions.delete(listener);
    },
    async runTransaction(_,fn) {
      const writes=[];
      const result=await fn({
        get:snapshot,
        set:(r,value)=>writes.push(()=>records.set(r.path,structuredClone(value))),
        delete:r=>writes.push(()=>records.delete(r.path)),
        update:(r,delta)=>writes.push(()=>{
          const value=records.get(r.path);
          for (const [k,v] of Object.entries(delta)) {
            value[k]=v?.apply ? v.apply(value[k]) : structuredClone(v);
          }
        }),
      });
      for (const write of writes) write();
      return result;
    },
  };
  async function sync() {
    for (const listener of subscriptions) {
      await listener();
      await nextTick();
    }
  }
  function client(uid) {
    const store=create({db,dbAPI:api,uid});
    const call=(op,body={})=>store.call({op,requestId:randomUUID(),...body});
    let room;
    return {store, call,
      watch:id=>store.watchRoom(id,r=>{room=r;},e=>{throw e;}),
      act:(type,params={},requestId=randomUUID())=>call('act',
        {action:{type,...params},requestId,roomId:room.roomId,revision:room.revision}),
      get room(){return room;}, get view(){return JSON.parse(room.viewJson);},
    };
  }
  return {records,client,sync};
}

test('classic decks import read-only, new cards publish, edits cannot change an active seat',async()=>{
  const {records,client,sync}=fixture();
  const a=client('host'), b=client('guest');
  const classic={ownerUid:'host',name:'Classic',author:'Host',cards:DECKS[0].cards,version:1,prefixes:['cl']};
  const oldId=a.store.newDeckId();
  records.set('threeFrontsDecks/'+oldId,structuredClone(classic));
  const prior=await a.store.listDecks({legacy:true,search:'Cl'});
  assert.equal(prior.decks[0].legacy,true);
  assert.deepEqual((await a.store.listDecks()).decks,[]);
  await a.call('profile');
  await b.call('profile');
  await assert.rejects(a.call('create',{name:'A',deckId:oldId,deckVersion:1}),/selected deck has changed/);
  const draft={id:a.store.newDeckId(),name:'Reserve Test',cards:BUILD_TEMPLATES.find(d=>d.id==='reserves').cards,version:0};
  const saved=await a.store.publishDeck(draft,'Host');
  assert.equal((await a.store.publishDeck(draft,'Host')).version,1);
  assert.equal((await b.store.listDecks({search:'Tes'})).decks[0].id,saved.id);
  await assert.rejects(b.store.publishDeck(saved,'Guest'),/Only the author/);
  const {roomId}=await a.call('create',{mode:'campaign',roomName:'A full name',name:'A',deckId:saved.id,deckVersion:1});
  assert.equal(records.get('threeFrontsV2Lobbies/'+roomId).mode,'campaign');
  await a.store.publishDeck({...saved,cards:DECKS[0].cards},'Host');
  await assert.rejects(b.call('join',{roomId,name:'B',deckId:saved.id,deckVersion:1}),/selected deck has changed/);
  await b.call('join',{roomId,name:'B',deckId:'raiders'});
  assert.equal(records.has('threeFrontsV2Lobbies/'+roomId),false);
  const room=records.get('threeFrontsV2Rooms/'+roomId);
  assert.deepEqual(room.hostDeck.cards,draft.cards);
  assert.deepEqual(records.get('threeFrontsDecks/'+oldId),classic);
  a.watch(roomId);
  const stop=b.watch(roomId);
  await sync();
  assert.equal(b.room.roomName,'A full name');
  assert.equal(b.room.mode,'campaign');
  assert.equal(a.view.campaign.target,5);
  // Same revision at both seats, including a retry after a lost acknowledgement.
  const request=randomUUID();
  await a.act('commit',{},request);
  await b.act('commit');
  await a.act('commit',{},request);
  assert.equal(room.events.length,2);
  await sync();
  assert.equal(a.view.round,2);
  assert.equal(b.view.round,2);
  stop();
  const reconnect=client('guest');
  reconnect.watch(roomId);
  await sync();
  assert.deepEqual(reconnect.view,b.view);
  await reconnect.call('forfeit',{roomId});
  await sync();
  assert.equal(a.room.result.winner,0);
  assert.equal((await a.call('profile')).elo,1016);
  assert.equal((await reconnect.call('profile')).elo,984);
});

test('rooms never join legacy games and both seats settle a seven-round duel only once',async()=>{
  const {records,client,sync}=fixture();
  const a=client('A'), b=client('B');
  await a.call('profile');
  await b.call('profile');
  const code='ABCDEFG';
  records.set('threeFrontsRooms/'+code,{status:'open'});
  records.set('threeFrontsLobbies/'+code,{expiresAt:new Date(Date.now()+60000)});
  await assert.rejects(b.call('join',{roomId:code,name:'B',deckId:'signals'}),/closed or expired/);
  const {roomId}=await a.call('create',{name:'A',roomName:'Campaign · decoy',deckId:'siege'});
  await b.call('join',{roomId,name:'B',deckId:'signals'});
  a.watch(roomId); b.watch(roomId);
  await sync();
  assert.equal(b.room.mode,'duel');
  for (let turn=1;turn<=7;turn++) {
    assert.equal(a.view.round,turn);
    await a.act('commit');
    await b.act('commit');
    await sync();
  }
  await sync();
  await sync();
  assert.equal(a.room.status,'finished');
  assert.deepEqual(a.room.result,b.room.result);
  for (const player of [a,b]) {
    const profile=await player.call('profile');
    assert.equal(profile.draws,1);
    assert.equal(profile.elo,1000);
    assert.equal(profile.activeRoom,'');
  }
});

test('orders stay private through undo and synchronize only after commit', async()=>{
  const {records,client,sync}=fixture();
  const a=client('A'), b=client('B');
  await a.call('profile');
  await b.call('profile');
  const picks=['infantry','scout','officer','firefly','littleman','presser','pacifier','harley'];
  const deck=await a.store.publishDeck({
    id:a.store.newDeckId(), name:'Quick start', cards:[...picks,...picks], version:0,
  },'A');
  const {roomId}=await a.call('create',{name:'A',deckId:deck.id,deckVersion:deck.version});
  await b.call('join',{roomId,name:'B',deckId:'raiders'});
  a.watch(roomId); b.watch(roomId);
  await sync();
  const room=records.get('threeFrontsV2Rooms/'+roomId);
  const card=a.view.hand[0], order={unit:card.u,lane:1};
  await a.act('place',order);
  await sync();
  assert.equal(a.view.queued[0].id,card.id);
  assert.deepEqual(room.events,[]);
  assert.deepEqual(b.view.enemyOrders,[]);
  await a.act('undo');
  assert.equal(a.view.queued.length,0);
  await a.act('place',order);
  await a.act('commit');
  assert.deepEqual(room.events[0].orders,[order]);
  await b.act('commit');
  await sync();
  assert.equal(b.view.board[0][1][0].id,card.id);
  assert.deepEqual(a.view.board,b.view.board);
  assert.deepEqual(a.view.totals,b.view.totals);
});
