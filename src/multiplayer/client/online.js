import catalogData from '../engine/catalog.js';
import ThreeFrontsStore from './firestore-game.js';
import TripleFrontierDeckbuilder from './deckbuilder.js';
import FrontierBattleEffects from './battle-effects.js';
import FrontierGazette from './gazette.js';
import { A, cardBack } from '../../assets.js';
import { audioState, setAmbience, setMusicScene, soundCue, toggleMusic } from '../../audio.js';
import bunker from '../assets/bunker.webp';
import shockmortar from '../assets/shockmortar.webp';
import village from '../assets/fronts/village.webp';
import bridge from '../assets/fronts/bridge.webp';
import airfield from '../assets/fronts/airfield.webp';
import './online.css';
import './battle-effects.css';
import './gazette.css';
import './battle-gazette.css';
import './deckbuilder.css';

const paintedFronts = { village, bridge, airfield };
const art = { bunker, shockmortar, ...A };

// Each mount owns its listeners, subscriptions, pending callbacks and timers.
// React owns the host element and the campaign, which is left untouched here.
export function mountOnline(host, exit, { builder = false } = {}) {
  const lifecycle = new AbortController();
  function listen(type, fn) {
    host.addEventListener(type, fn, { signal: lifecycle.signal });
  }
  let audioScene;
  function syncAudio() {
    const fighting = page === 'room' && room?.status === 'playing' && battle && battle.phase !== 'reward';
    const scene = !audioState.unlocked ? '' : fighting ? 'battle' : 'hq';
    if (scene === audioScene) return;
    audioScene = scene;
    setAmbience(audioState.fx ? scene : '');
    setMusicScene(scene === 'battle');
  }
  listen('click', () => { audioState.unlocked = true; syncAudio(); });
  async function fullscreen() {
    const doc = document, el = doc.documentElement;
    try {
      if (doc.fullscreenElement || doc.webkitFullscreenElement)
        await (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
      else await (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
    } catch {
      notice = 'Full screen is unavailable in this browser.';
      draw();
    }
  }
  const config = {
    apiKey: 'AIzaSyC_Pf_pwVsBKhX0hxJimSqOj_HYCM-fi0w',
    authDomain: 'magic-servers-1ca0c.firebaseapp.com',
    projectId: 'magic-servers-1ca0c',
    storageBucket: 'magic-servers-1ca0c.firebasestorage.app',
    messagingSenderId: '1049266140212',
    appId: '1:1049266140212:web:dde51f78995df28e8a4661',
    measurementId: 'G-16JE9TH3DZ'
  };
  const sdkUrl = 'https://www.gstatic.com/firebasejs/11.10.0/';
  const fronts = ['Ruined Village', 'River Crossing', 'Eastern Front'];
  const types = { G: 'Ground', F: 'Aircraft', A: 'Armored' };
  const terrain = ['village', 'bridge', 'airfield'];
  const html = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const catalog = () => catalogData;
  const cards = () => catalog().CARDS;
  const cardName = id => cards()[id]?.n || 'Unknown unit';
  const battleArt = id => art[id] || cardBack;
  const roomCode = v => String(v || '').trim().toUpperCase();
  const millis = v => v?.toMillis?.() ?? new Date(v || 0).getTime();
  function stored(key, fallback = '') {
    try { return localStorage.getItem('tf-ranked-v2-' + key) || fallback; }
    catch { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem('tf-ranked-v2-' + key, value); } catch {}
  }
  let SDK, initPromise, session = 0, root = null, page = 'lobby';
  let profile = null, rooms = [], room = null, battle = null, roomId = '';
  let name = stored('name', 'Commander'), serverName = '', codeInput = '';
  let deckId = stored('deck'), selected = null, panel = null, notice = '';
  let hostMode = 'duel', draftIndex = null, garrisonMask = 0;
  let readEdition = stored('read-edition');
  const editionKey = () => roomId + '/' + battle.campaign.battle;
  const campaignRegion = () => FrontierGazette.rankedRegion(roomId, battle.campaign.battle);
  const modeLabel = mode => mode === 'campaign' ? 'Campaign' : 'Duel';
  const modeHelp = mode => mode === 'campaign'
    ? 'Win five battles to take the campaign. Between battles, both commanders choose one of three cards to add to their deck.'
    : 'Play one seven-turn battle. Control two of the three fronts to win.';
  let connecting = false, live = false, busy = false, retryPayload = null, waitRevision = 0;
  let profileOff, listOff, roomOff, refreshTimer, profileLoaded = false;
  let presentationKey = '', battlePresentation = null, battleBeats = [], lastTurnTimer, lastTurnUntil = 0;
  let connectionFailure = false, listFailure = false, roomFailure = false;
  let viewFromCache = false, activeRoomAtOpen = true, clockNow = Date.now(), focusAfterDialog;
  const stripCode = error => String(error?.code || '').split('/').pop();
  function errorText(error) {
    const code = stripCode(error);
    if (code === 'operation-not-allowed' || code === 'admin-restricted-operation')
      return 'Guest sign-in is disabled on the Firebase project. The project owner can enable Anonymous Authentication.';
    if (code === 'unauthorized-domain') return 'The project owner must authorize this site in Firebase Authentication.';
    if (code === 'permission-denied') return 'Firebase denied access to this game. Check the updated Triple Frontier rules and your guest session.';
    if (code === 'api-key-not-valid' || code === 'invalid-api-key') return 'Firebase rejected this project’s web configuration.';
    if (code === 'unauthenticated') return 'Your Firebase sign-in expired. Reconnect to continue.';
    if (code === 'network-request-failed' || code === 'unavailable' || code === 'deadline-exceeded' || code === 'internal' || error instanceof TypeError)
      return 'Firebase could not confirm the request. Check your connection and retry.';
    return String(error?.message || 'The request could not be completed.').slice(0, 280);
  }
  async function firebaseSession() {
    if (SDK) return SDK;
    if (!initPromise) {
      initPromise = (async () => {
        const [base, authAPI, dbAPI] = await Promise.all(
          ['app', 'auth', 'firestore'].map(id => import(/* @vite-ignore */ sdkUrl + 'firebase-' + id + '.js'))
        );
        const localEmulators = ['localhost','127.0.0.1','[::1]'].includes(location.hostname) &&
          new URLSearchParams(location.search).get('emulators') === '1';
        const appName = localEmulators ? 'triple-frontier-local' : 'triple-frontier-ranked';
        const options = localEmulators ? {...config, projectId:'demo-triple-frontier'} : config;
        const instance = base.getApps().find(a => a.name === appName) || base.initializeApp(options, appName);
        const auth = authAPI.getAuth(instance);
        const db = dbAPI.getFirestore(instance);
        if (localEmulators && !instance.__threeFrontsEmulated) {
          authAPI.connectAuthEmulator(auth, 'http://127.0.0.1:9099', {disableWarnings:true});
          dbAPI.connectFirestoreEmulator(db, '127.0.0.1', 8080);
          instance.__threeFrontsEmulated = true;
        }
        await auth.authStateReady();
        if (!auth.currentUser) await authAPI.signInAnonymously(auth);
        return SDK = ThreeFrontsStore.create({db, dbAPI, uid:auth.currentUser.uid});
      })().catch(e => { initPromise = null; throw e; });
    }
    return initPromise;
  }
  let libraryDeck = null;
  try {
    const cached = JSON.parse(stored('library-deck','null'));
    if (cached && typeof cached.name === 'string' && /^[A-Za-z0-9]{20}$/.test(cached.id)) {
      if (!catalog().customDeckProblem(cached.cards)) libraryDeck = cached;
      else if (deckId === cached.id) notice = 'Your previous deck needs an edit. Open My decks to update it for multiplayer.';
    }
  } catch { /* Premade decks remain available with an empty browser cache. */ }
  function decks() { return libraryDeck ? [...catalog().DECKS,libraryDeck] : catalog().DECKS; }
  function openDeckbuilder() {
    TripleFrontierDeckbuilder.open({
      store:firebaseSession, author:() => name.trim() || 'Commander', art:battleArt, html,
      equip(deck) {
        libraryDeck = {id:deck.id,name:deck.name,cards:deck.cards,version:deck.version,description:'Public deck by ' + deck.author};
        deckId = deck.id;
        save('deck',deckId); save('library-deck',JSON.stringify(libraryDeck)); draw();
      }
    });
  }
  const deck = id => decks().find(d => d.id === id);
  const deckTitle = id => deck(id)?.name || id;
  const muted = (label, small = false) => '<p class="tf-muted' + (small ? ' tf-small' : '') + '">' + html(label) + '</p>';
  const icon = (mark, label) => '<span class="tf-glyph" aria-hidden="true">' + mark + '</span>' + html(label);
  function button(act, label, { key = '', cls = '', disabled = false, title = '', fieldUnit } = {}) {
    return '<button type="button" class="tf-btn ' + cls + '" data-tfon="' + act + '" data-key="' + html(key) + '"' +
      (fieldUnit ? ' data-battle-card="' + html(key) + '" data-battle-unit="' + html(fieldUnit.id) +
        '" data-battle-seat="' + fieldUnit.seat + '"' : '') +
      (disabled ? ' disabled' : '') + (title ? ' title="' + html(title) + '"' : '') + '>' + label + '</button>';
  }
  const img = (id, extra = '') => '<img data-tf-art="' + html(id) + '" class="tf-art ' + extra + '" alt="" draggable="false">';
  function rankBadge(p) {
    const rank = p?.rank || 'Unranked';
    const rating = Number(p?.elo || 0);
    const tier = [900, 1100, 1300, 1500, 1700, 1900].filter(n => rating >= n).length;
    const insignia = html(p?.badge || '◇');
    return '<span class="tf-rank tf-tier-' + tier + '"><span aria-hidden="true">' + insignia + '</span><b>' + html(rank) + '</b></span>';
  }
  function resetSubs() {
    profileOff?.(); listOff?.(); roomOff?.();
    profileOff = listOff = roomOff = null;
    clearInterval(refreshTimer);
    clearTimeout(lastTurnTimer);
  }
  function dispose() {
    session++;
    resetSubs();
    lifecycle.abort();
    root = null;
    setMusicScene(false);
    setAmbience('');
  }
  function open() {
    root = host;
    for (const id of terrain) {
      root.style.setProperty('--tf-' + id, 'url("' + paintedFronts[id] + '")');
    }
    if (!deck(deckId)) deckId = decks()[0].id;
    page = 'lobby'; panel = null; selected = null; profile = null; rooms = [];
    roomId = ''; room = battle = null; waitRevision = 0; retryPayload = null;
    notice = ''; live = false; busy = false; activeRoomAtOpen = true; profileLoaded = false;
    connectionFailure = listFailure = roomFailure = false;
    connect();
  }
  async function connect() {
    resetSubs();
    const token = ++session;
    connecting = true; connectionFailure = listFailure = roomFailure = false; notice = ''; live = false;
    draw();
    try {
      const s = await firebaseSession();
      if (token !== session) return;
      await s.call({ op: 'profile' });
      if (token !== session) return;
      const failure = kind => error => {
        if (token !== session) return;
        if (kind === 'list') listFailure = true; else connectionFailure = true;
        notice = errorText(error); draw();
      };
      profileOff = s.watchProfile(value => {
        if (token !== session || !value) return;
        profile = value; profileLoaded = true;
        if (activeRoomAtOpen) {
          activeRoomAtOpen = false;
          if (profile.activeRoom) watchRoom(profile.activeRoom);
        }
        draw();
      }, failure('profile'));
      listOff = s.watchLobbies(value => {
        if (token !== session) return;
        rooms = value; draw();
      }, failure('list'));
      live = true; connecting = false;
      if (roomId && !roomOff) watchRoom(roomId);
      refreshTimer = setInterval(() => {
        const before = clockNow; clockNow = Date.now();
        if (page === 'lobby' && rooms.some(r => millis(r.expiresAt) > before && millis(r.expiresAt) <= clockNow)) draw();
      }, 15000);
      draw();
    } catch (e) {
      if (token !== session) return;
      connecting = false; live = false; connectionFailure = true; notice = errorText(e); draw();
    }
  }
  function watchRoom(id) {
    if (!SDK) return;
    roomOff?.();
    page = 'room'; roomId = id; room = battle = selected = panel = null;
    presentationKey = ''; battlePresentation = null; battleBeats = []; lastTurnUntil = 0;
    clearTimeout(lastTurnTimer);
    draftIndex = null; garrisonMask = 0; notice = ''; retryPayload = null; waitRevision = 0; roomFailure = false;
    const token = session;
    roomOff = SDK.watchRoom(id, (data, metadata) => {
      if (token !== session || id !== roomId || page !== 'room') return;
      viewFromCache = Boolean(metadata?.fromCache);
      if (!data) {
        if (!viewFromCache) { roomFailure = true; notice = 'This match is unavailable for the current commander.'; }
        draw(); return;
      }
      const previous = room, previousView = battle;
      room = data; roomFailure = false;
      try { battle = room.viewJson ? JSON.parse(room.viewJson) : null; }
      catch { battle = null; roomFailure = true; notice = 'Unable to read this battle. Reconnect to load the latest turn.'; }
      if (room.revision >= waitRevision) waitRevision = 0;
      if (!battle?.hand?.some(c => c.u === selected)) selected = null;
      if (previousView?.campaign?.battle !== battle?.campaign?.battle) {
        selected = null; panel = null;
      }
      if (previousView?.phase !== battle?.phase || battle?.campaign?.pick) draftIndex = null;
      const promptKey = v => v?.prompt?.kind === 'garrison' ?
        JSON.stringify([v.campaign?.battle, v.round, v.prompt.message, v.prompt.options.map(o => o.u)]) : null;
      if (promptKey(previousView) !== promptKey(battle)) garrisonMask = 0;
      if (previous && previous.status !== room.status && panel?.kind === 'confirm') panel = null;
      if (battle) syncBattlePresentation(previousView);
      draw();
    }, e => {
      if (token !== session || id !== roomId || page !== 'room') return;
      roomFailure = true; notice = errorText(e); draw();
    });
    draw();
  }
  function lobby() {
    roomOff?.(); roomOff = null;
    page = 'lobby'; roomId = ''; room = battle = panel = selected = null;
    retryPayload = null; waitRevision = 0; notice = ''; roomFailure = false;
    draw();
  }
  function requestId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
  }
  function unavailable() { return !live || busy || Boolean(waitRevision || retryPayload || connectionFailure || roomFailure); }
  async function send(payload, retry = false) {
    if (!live || busy || (!retry && unavailable())) return;
    const packet = retry ? payload : { ...payload, requestId: requestId() };
    const token = session;
    busy = true; retryPayload = null; notice = ''; draw();
    try {
      const data = await SDK.call(packet);
      if (token !== session) return;
      if (packet.op === 'create' || packet.op === 'join') watchRoom(data.roomId);
      else if (room?.revision < data.revision) waitRevision = data.revision;
      if (packet.action?.type === 'place') selected = null;
      panel = null;
    } catch (e) {
      if (token !== session) return;
      notice = errorText(e);
      if (['network-request-failed', 'deadline-exceeded', 'unavailable', 'internal', 'campaign-history-permission'].includes(stripCode(e)) || e instanceof TypeError)
        retryPayload = packet;
    } finally {
      if (token === session) { busy = false; draw(); }
    }
  }
  function submitOp(op, id) {
    if (profile?.activeRoom) { watchRoom(profile.activeRoom); return; }
    const label = name.trim();
    if (!label) { notice = 'Enter a commander name first.'; draw(); root.querySelector('[data-tf-input="name"]')?.focus(); return; }
    save('name', label); save('deck', deckId);
    const payload = { op, name: label, deckId };
    if (libraryDeck?.id === deckId) payload.deckVersion = libraryDeck.version;
    if (op === 'join') {
      payload.roomId = roomCode(id);
      if (!/^[A-HJ-NP-Z2-9]{7}$/.test(payload.roomId)) { notice = 'Enter the seven-character room code.'; draw(); return; }
    } else {
      payload.mode = hostMode;
      if (serverName.trim()) payload.roomName = serverName.trim().slice(0, 40);
    }
    send(payload);
  }
  function act(action) {
    if (room?.status !== 'playing') return;
    send({ op: 'act', roomId, revision: room.revision, action });
  }
  function noticeMarkup() {
    const status = busy ? 'Sending to Firebase…' : waitRevision ? 'Updating the battlefield…' : '';
    if (status && !notice) return '<div class="tf-progress" role="status">' + status + '</div>';
    const action = retryPayload ? button('retry-action','Retry request') :
      connectionFailure || roomFailure || listFailure ? button('reconnect','Reconnect') : '';
    if (!notice && !viewFromCache) return '';
    if (!notice && (page !== 'room' || !viewFromCache)) return '';
    return '<div class="tf-notice" role="status"><span>' +
      html(notice || 'Reconnecting to the battlefield…') + '</span>' + action + '</div>';
  }
  function top() {
    const title = page === 'lobby' ? 'Multiplayer command' : room?.roomName || 'Match room';
    return '<div class="tf-top"><div class="tf-title"><span class="tf-emblem" aria-hidden="true">✦</span><div><small>TRIPLE FRONTIER</small><h1>' +
      html(title) + '</h1></div></div><nav aria-label="Game controls">' +
      button('music',audioState.music ? '♫' : '♩̸',{cls:'tf-square',title:audioState.music ? 'Mute music' : 'Play music'}) +
      '<button type="button" class="tf-btn tf-square" data-tfon="fullscreen" title="Toggle fullscreen" aria-label="Toggle fullscreen">⛶</button>' +
      button(page === 'lobby' ? 'exit' : 'lobby', page === 'lobby' ? 'Main menu' : 'Lobby', {disabled:busy}) + '</nav></div>';
  }
  function commander() {
    return '<div class="tf-commander"><label>Commander name<input data-tf-input="name" maxlength="28" autocomplete="nickname" value="' +
      html(name) + '" placeholder="Commander"></label>' + (profile ? '<div class="tf-rating" title="Your guest rank and match history belong to this browser profile.">' + rankBadge(profile) +
      '<strong>' + html(profile.elo) + ' <small>Elo</small></strong><small>' + html(profile.wins) + 'W · ' +
      html(profile.losses) + 'L · ' + html(profile.draws) + 'D</small><small class="tf-guest-id">Guest rank on this browser</small></div>' : muted(connecting ? 'Signing in…' : 'Commander profile', true)) + '</div>';
  }
  function deckPicker() {
    return '<section class="tf-panel"><div class="tf-section-title"><h2>Select a deck</h2>' +
      '<div class="tf-buttons">' + button('deck-info','View deck',{key:deckId}) +
      button('deckbuilder','Deckbuilder &amp; library',{cls:'tf-primary'}) + '</div></div><div class="tf-decks" data-tf-scroll="decks">' +
      decks().map(d => '<button class="tf-deck' + (d.id === deckId ? ' chosen' : '') + '" data-tfon="deck" data-key="' +
        html(d.id) + '" aria-pressed="' + (d.id === deckId) + '">' + img(deckArt(d)) +
        '<span><b>' + html(d.name) + '</b><small>' + html(d.cards.length) + ' cards</small></span></button>').join('') +
      '</div><p class="tf-deck-desc">' + html(deck(deckId).description) + '</p></section>';
  }
  function lobbyScreen() {
    const paused = unavailable() || !profileLoaded;
    const active = profile?.activeRoom;
    const available = rooms.filter(r => millis(r.expiresAt) > Date.now());
    return '<div class="tf-lobby" data-tf-scroll="lobby">' + commander() + (active ?
      '<div class="tf-resume"><div><b>Match in progress</b><small>Room ' + html(active) + '</small></div>' +
        button('resume','Resume match',{cls:'tf-primary',key:active,disabled:busy}) + '</div>' : '') +
      deckPicker() + '<div class="tf-lobby-grid"><section class="tf-panel"><div class="tf-section-title"><h2>Open rooms</h2>' +
      '<span class="tf-count">' + available.length + '</span></div><div class="tf-room-list">' +
      (available.map(r => '<div class="tf-room-row"><div><b>' + html(r.roomName) + '</b><small>' +
        modeLabel(r.mode) + ' · ' + html(r.hostName) + ' · ' + html(r.hostRank) + ' · 1/2</small></div>' +
        button('join', 'Join', {key:r.roomId, disabled:paused || !!active}) + '</div>').join('') ||
        muted(live && !listFailure ? 'No open rooms. Create one to host the next match.' :
          (connecting ? 'Checking for open rooms…' : 'Room list unavailable.'))) +
      '</div><form class="tf-form" data-tf-form="join"><label>Room code<input data-tf-input="code" value="' + html(codeInput) +
      '" maxlength="7" placeholder="7-character code" autocapitalize="characters" spellcheck="false"></label>' +
      '<button type="submit" class="tf-btn"' + (paused || active ? ' disabled' : '') + '>Join by code</button></form></section>' +
      '<section class="tf-panel"><h2>Host a match</h2>' + '<div class="tf-modes" role="group" aria-label="Match format">' +
      ['duel','campaign'].map(mode => '<button type="button" class="tf-btn" data-tfon="mode" data-key="' + mode +
        '" aria-pressed="' + (mode === hostMode) + '">' + modeLabel(mode) + '</button>').join('') + '</div>' + muted(modeHelp(hostMode)) +
      '<form class="tf-form" data-tf-form="create"><label>Room name<input maxlength="40" data-tf-input="server" value="' +
      html(serverName) + '" placeholder="Your command room"></label><button type="submit" class="tf-btn tf-primary"' +
      (paused || active ? ' disabled' : '') + '>Create room</button></form></section></div>' +
      (profile?.lastRoom && !active ? button('resume','View last match',{key:profile.lastRoom}) : '') +
      '<p class="tf-credit">Original game by Jay Johnson</p></div>';
  }
  function waitingRoom() {
    const p = room.players[0];
    return '<section class="tf-wait tf-panel"><small class="tf-kicker">RANKED ' + modeLabel(room.mode).toUpperCase() + '</small><h2>Waiting for a challenger</h2>' +
      '<p>' + html(p.name) + ' · ' + html(p.deckName || deckTitle(p.deckId)) + '</p><div class="tf-code" aria-label="Room code">' + html(roomId) +
      '</div><div class="tf-buttons">' + button('copy','Copy room code') + button('lobby','Browse lobby') + '</div>' +
      muted(modeHelp(room.mode)) + muted('A second commander can join from the room list or enter this code. The battle starts when they join.') +
      button('confirm','Cancel room',{key:'cancel',cls:'tf-subtle',disabled: unavailable()}) + '</section>';
  }
  function linePlayer(p, me) {
    return '<div class="tf-player ' + (me ? 'friendly' : 'hostile') + '">' +
      '<small>' + (me ? 'Your forces' : 'Opponent') + '</small><strong>' + html(p?.name) + '</strong></div>';
  }
  function seriesBar() {
    const c = battle.campaign;
    if (!c) return '';
    const scores = [room.seat, 1 - room.seat].map((s,i) =>
      '<span class="tf-series-side ' + (i ? 'hostile' : 'friendly') + '"><b data-tf-wins="' + s + '">' +
        html(c.wins[s]) + '</b> ' + (i ? 'opponent' : 'you') + ' <small>· <span data-tf-deck-size="' + s + '">' +
        html(c.deckSizes[s]) + '</span> cards</small></span>');
    return '<div class="tf-series" data-tf-series data-tf-battle="' + html(c.battle) +
      '" aria-label="Campaign score"><strong>Campaign <span>· Battle ' + html(c.battle) +
      ' · ' + html(campaignRegion().name) + '</span></strong><div>' + scores.join('<span class="tf-versus">/</span>') +
      '</div><small>First to ' + html(c.target) + '</small></div>';
  }
  function artWindow(id) { return '<span class="tf-art-window">' + img(id) + '</span>'; }
  function unitSlot(unit, ordered = false, seat) {
    if (!unit.id) return '<span class="tf-hidden" role="img" aria-label="Hidden enemy order" title="Hidden enemy order">✦</span>';
    const name = cardName(unit.id);
    return button('inspect', artWindow(unit.id) + '<b>' + (ordered ? '◷' : html(unit.power)) +
      '</b><span class="tf-sr">' + html(name) + '</span>', {key:unit.id,cls:'tf-unit' + (ordered ? ' tf-order' : ''),
      title:name + (ordered ? ' · order queued' : ' · ' + unit.power + ' power'),
      fieldUnit:ordered ? undefined : {id:unit.u,seat}});
  }
  function forces(side, index, mine) {
    const own = side === mine;
    const units = battle.board[side][index];
    const orders = (own ? battle.queued : battle.enemyOrders).filter(u => u.lane === index);
    return '<div class="tf-forces ' + (own ? 'friendly' : 'hostile') + '" aria-label="' +
      (own ? 'Your forces' : 'Enemy forces') + ' at ' + fronts[index] + '" data-tf-scroll="forces-' + side + '-' + index + '">' +
      units.map(u => unitSlot(u,false,side)).join('') + orders.map(u => unitSlot(u,true)).join('') + '</div>';
  }
  function lane(index, mine, theirs, selectedUnit, canPlan) {
    const v = battle;
    const blocked = v.blocked[mine][index] === v.round;
    const legal = canPlan && selectedUnit?.legalLanes.includes(index);
    const own = v.totals[mine][index], foe = v.totals[theirs][index];
    const advantage = own > foe ? 'friendly' : own < foe ? 'hostile' : 'neutral';
    const state = own > foe ? 'You lead' : own < foe ? 'Enemy leads' : own ? 'Contested' : 'Unclaimed';
    const mod = v.mods?.[index]?.n;
    const destination = !selectedUnit || !canPlan ? '' : button('place', legal ? 'Deploy · ' + html(selectedUnit.costs[index]) : blocked ? 'Suppressed' : selectedUnit.costs[index] > v.supply - v.spent ? 'Costs ' + html(selectedUnit.costs[index]) : 'Unavailable',
      {key:index,cls:'tf-place',disabled:!legal || unavailable(),title:'Deploy ' + cardName(selectedUnit.id) + ' to ' + fronts[index]});
    return '<section class="tf-front ' + advantage + (legal ? ' target' : '') + '" data-tf-lane="' + index +
      '" data-battle-control="' + (advantage === 'neutral' ? 'contested' : advantage) +
      '" style="--tf-terrain:var(--tf-' + terrain[index] + ')" aria-label="' + fronts[index] + '">' +
      '<button type="button" data-tfon="front" data-key="' + index + '" class="tf-lane-header" title="Inspect ' + fronts[index] + '">' +
      '<span class="tf-lane-name">' + fronts[index] + '</span><span class="tf-control ' + advantage +
      '">' + state + '</span></button>' + forces(theirs,index,mine) +
      '<div class="tf-front-score" aria-label="Your power ' + html(own) + ', enemy power ' + html(foe) + '">' +
      '<strong class="friendly" title="Your power">' + html(own) + '</strong><i aria-hidden="true">/</i>' +
      '<strong class="hostile" title="Enemy power">' + html(foe) + '</strong></div>' +
      forces(mine,index,mine) + ((mod || blocked || destination) ? '<div class="tf-lane-foot">' +
      (blocked && !destination ? '<small>Suppressed</small>' : '') + (mod ? '<small>' + html(mod) + '</small>' : '') +
      destination + '</div>' : '') + '</section>';
  }
  function cardStats(d) {
    return '<span class="tf-card-stats"><span title="Supply cost"><i aria-hidden="true">◆</i> ' +
      html(d.c) + '<span class="tf-sr"> supply</span></span><span title="Power"><i aria-hidden="true">✦</i> ' +
      html(d.p) + '<span class="tf-sr"> power</span></span></span>';
  }
  function hand(canPlan) {
    const v = battle, current = v.hand.find(c => c.u === selected);
    const shortfall = current ? Math.min(...current.costs) - (v.supply - v.spent) : 0;
    const hint = current ? shortfall > 0 ? 'Needs ' + shortfall + ' more supply' :
      !current.legalLanes.length ? 'No eligible fronts' : 'Choose a highlighted front' :
      canPlan ? 'Select a card to deploy' : 'Tap a card for details';
    return '<section class="tf-handarea"><div class="tf-section-title"><h2>Your hand <small>' + v.hand.length +
      '</small></h2><div class="tf-hand-hint">' + html(hint) + (current ? button('inspect','Details',{key:current.id,cls:'tf-text'}) : '') +
      '</div></div><div class="tf-hand" data-tf-scroll="hand">' + (v.hand.map(c => {
        const low = Math.min(...c.costs), high = Math.max(...c.costs);
        const d = {...cards()[c.id], c: low === high ? low : low + '–' + high, p: c.power};
        return '<button type="button" data-tfon="select" data-key="' + c.u + '" class="tf-hand-card' +
          (c.u === selected ? ' chosen' : '') + (canPlan && !c.legalLanes.length ? ' unfunded' : '') +
          '" aria-pressed="' + (c.u === selected) + '" aria-label="' + html(d.n + ', ' + d.c + ' supply, ' + d.p + ' power') + '">' +
          artWindow(c.id) + '<span class="tf-card-title">' + html(d.n) + '</span>' + cardStats(d) + '</button>';
      }).join('') || muted('Your hand is empty.')) + '</div></section>';
  }
  function garrisonPrompt(p) {
    const chosen = p.options.filter((o,i) => garrisonMask & (1 << i));
    const sum = chosen.reduce((power,o) => power + o.power, 0);
    return '<section class="tf-prompt tf-garrison" aria-label="Garrison the Bunker">' +
      '<div class="tf-section-title"><div><h2>Garrison the Bunker</h2><p>Choose any number of ground troops at this front.</p></div></div>' +
      '<div class="tf-garrison-options">' + p.options.map((o,i) =>
        '<button type="button" class="tf-btn tf-troop-choice" data-tfon="bunker-troop" data-key="' + i +
        '" aria-pressed="' + Boolean(garrisonMask & (1 << i)) + '"' + (unavailable() ? ' disabled' : '') + '>' +
        artWindow(o.id) + '<span><b>' + html(cardName(o.id)) + '</b><small>Unit ' + html(o.u) + ' · ' + html(o.power) +
        ' power</small></span><i aria-hidden="true">' + (garrisonMask & (1 << i) ? '✓' : '+') + '</i></button>').join('') + '</div>' +
      '<div class="tf-garrison-actions"><div class="tf-buttons">' + button('bunker-all','Select all',{cls:'tf-text',disabled:unavailable()}) +
      button('bunker-clear','Clear',{cls:'tf-text',disabled:!garrisonMask || unavailable()}) + '</div>' +
      '<strong aria-live="polite">' + chosen.length + ' selected · ' + (sum >= 0 ? '+' : '') + html(sum) + ' power</strong>' +
      button('bunker-confirm',chosen.length ? 'Garrison ' + chosen.length + (chosen.length === 1 ? ' troop' : ' troops') : 'Keep all troops',
        {cls:'tf-primary',disabled:unavailable()}) + '</div></section>';
  }
  function promptPanel() {
    const p = battle.prompt;
    if (!p) return '';
    if (p.kind === 'garrison') return garrisonPrompt(p);
    return '<section class="tf-prompt" aria-label="Choose a card effect"><strong>' + icon('✦',p.message) + '</strong><div class="tf-effect-options">' +
      p.options.map((o,i) => button('choose',(o.id ? artWindow(o.id) : '') + html(o.label),{key:i,disabled:unavailable()})).join('') +
      (p.skip ? button('choose','Skip',{key:-1,disabled:unavailable()}) : '') + '</div></section>';
  }
  function board() {
    const v = battle, mine = room.seat, theirs = 1 - mine;
    const canPlan = v.phase === 'plan' && !v.committed[mine] && room.status === 'playing';
    const sel = v.hand.find(c => c.u === selected);
    const message = room.awaitingAgreement ? 'Waiting for score confirmation' : v.phase === 'finished' || room.status === 'finished' ?
      'Battle complete' : v.prompt ? 'Choose your effect' : v.waitingChoiceSeat === theirs ? 'Opponent choosing an effect' :
      v.committed[mine] ? 'Orders locked · waiting for opponent' : v.committed[theirs] ? 'Opponent ready · plan your orders' : 'Plan your orders';
    return '<div class="tf-battle">' + seriesBar() + '<div class="tf-matchbar">' + linePlayer(room.players[mine],true) +
      '<div class="tf-round"><small>Turn</small> <b>' + html(v.round) + ' / 7</b></div>' + linePlayer(room.players[theirs],false) + '</div>' +
      '<div class="tf-orders"><div><strong>' + icon('◆', Math.max(0,v.supply - v.spent) + ' supply') +
      '</strong><small>' + html(message) + '</small></div><div class="tf-buttons">' +
      button('undo','Undo',{disabled:!canPlan || !v.queued.length || unavailable()}) +
      button('commit',v.committed[mine] ? 'Locked' : 'Lock orders',{cls:'tf-primary',disabled:!canPlan || unavailable()}) +
      button('field-info','Intel',{title:'Battle log, discard piles, and match options'}) + '</div></div>' +
      promptPanel() + '<div class="tf-fronts">' + fronts.map((_,l) => lane(l,mine,theirs,sel,canPlan)).join('') +
      '</div>' + hand(canPlan) + '</div>';
  }
  function draftScreen() {
    const c = battle.campaign, me = room.seat;
    const conclusion = c.lastWinner === -1 ? 'Battle drawn' : c.lastWinner === me ? 'Battle won' : 'Battle lost';
    const picked = c.pick, chosen = c.offers?.[draftIndex];
    const options = (c.offers || []).map((id,i) => {
      const d = cards()[id];
      return '<button type="button" class="tf-reward-card" data-tfon="reward" data-key="' + i +
        '" data-card-id="' + html(id) + '" aria-pressed="' + (draftIndex === i) + '"' + (unavailable() ? ' disabled' : '') + '>' +
        artWindow(id) + '<span class="tf-reward-print"><small>' + html(types[d.t]) + '</small><strong>' + html(d.n) + '</strong>' +
        cardStats(d) + '<span class="tf-ability">' + html(d.a || 'Adds its power to the front where it is deployed.') + '</span></span></button>';
    }).join('');
    return '<div class="tf-draft" data-tf-draft>' + seriesBar() + '<section class="tf-reward-panel"><div class="tf-draft-heading">' +
      '<small class="tf-kicker">' + html(conclusion) + ' · Battle ' + html(c.battle) + '</small><h2>' +
      (picked ? 'Reinforcement secured' : 'Choose a reinforcement') + '</h2>' +
      (picked ? '' : '<p>Add one card to your deck for the rest of the campaign.</p>') + '</div>' +
      (picked ? '<div class="tf-draft-picked" data-tf-picked="' + html(picked) + '">' + artWindow(picked) +
        '<div><strong>' + html(cardName(picked)) + '</strong><p>Added to your campaign deck.</p></div></div>' :
        '<div class="tf-rewards">' + options + '</div>') +
      '<div class="tf-draft-footer"><p role="status">' + (picked ? c.ready[1-me] ? 'Preparing the next battle…' :
        'Waiting for your opponent to choose.' : c.ready[1-me] ? 'Your opponent has chosen.' : 'Both commanders are drafting.') +
      '</p><div class="tf-buttons">' + button('field-info','Intel') + (picked ? '' :
        button('confirm-reward',chosen ? 'Add ' + html(cardName(chosen)) : 'Add to deck',{cls:'tf-primary',disabled:!chosen || unavailable()})) +
      '</div></div></section></div>';
  }
  function campaignPaper(final) {
    const c = battle.campaign, me = room.seat, opponent = 1 - me;
    const winner = final ? room.result.winner : c.lastWinner;
    const surrender = final && room.result.reason === 'forfeit';
    const outcome = winner == null || winner === -1 ? 'draw' : winner === me ? 'victory' : 'defeat';
    const row = final && room.result.ratings?.[me];
    const figures = [['Your battle wins', c.wins[me]], ['Opponent wins', c.wins[opponent]]];
    if (row) figures.push(['Your Elo', row.after + ' (' + (row.delta > 0 ? '+' : '') + row.delta + ')']);
    const summary = surrender ? room.players[1 - winner].name + ' conceded the series in battle ' + c.battle + '.'
      : final ? (outcome === 'draw' ? 'The series has ended level.' : room.players[winner].name + ' reached ' + c.target + ' battle wins and took the campaign.')
      : outcome === 'draw' ? 'The series score holds. Both commanders may draw reinforcements.'
      : room.players[winner].name + ' takes this battle. Both commanders return to the draft.';
    const paper = FrontierGazette.edition({
      region: campaignRegion(), outcome, final, surrender, summary, figures, issue: 'Battle ' + c.battle,
      fronts: surrender ? [] : fronts.map((name,lane) => [name, battle.totals[me][lane], battle.totals[opponent][lane]]),
      battlePanel: surrender ? '' : FrontierBattleEffects.gazette(battlePresentation, battleFrame(), fronts, battleArt, outcome)
    });
    const actions = final ? button('field-info','Battle record') + button('lobby','Return to lobby',{cls:'tf-primary'})
      : button('read-edition','Choose a reinforcement',{cls:'tf-primary'});
    return '<main class="gz-reader" data-tf-scroll="gazette-' + c.battle + (final ? '-final' : '') + '">' +
      paper + '<div class="gz-actions">' + actions + '</div></main>';
  }
  function result() {
    const r = room.result, me = room.seat, row = r?.ratings?.[me];
    const tied = r?.winner == null || r.winner === -1;
    const title = tied ? 'Stalemate' : r.winner === me ? 'Victory' : 'Defeat';
    return '<section class="tf-panel tf-results"><div><small class="tf-kicker">AFTER-ACTION REPORT</small><h2>' + title + '</h2>' +
      (r?.reason === 'forfeit' ? '<p>Match ended by surrender.</p>' : '<p>Seven turns complete.</p>') + '</div>' +
      (row ? '<div class="tf-result-rating">' + rankBadge({...row, elo:row.after}) + '<strong>' + html(row.after) + ' Elo</strong> <span>' +
      (row.delta > 0 ? '+' : '') + html(row.delta) + '</span></div>' : '') + '<div class="tf-buttons">' +
      button('lobby','Return to lobby',{cls:'tf-primary'}) + (battle ? button('field-info','Battle record') : '') + '</div></section>';
  }
  function roomScreen() {
    if (!room) return '<div class="tf-wait tf-panel"><h2>' + (roomFailure ? 'Match unavailable' : 'Loading match…') + '</h2>' + button('lobby','Return to lobby') + '</div>';
    if (room.status === 'open') return waitingRoom();
    if (room.status === 'cancelled') return '<section class="tf-panel tf-wait"><h2>Room closed</h2>' + button('lobby','Return to lobby') + '</section>';
    if (battle && Date.now()<lastTurnUntil && battle.reason!=='resign') {
      return '<div class="tf-arena" data-tf-scroll="battle">' + board() + '</div>';
    }
    if (battle?.campaign) {
      if (room.status === 'finished' && room.result) return campaignPaper(true);
      if (room.status === 'playing' && battle.phase === 'reward' && !battle.campaign.pick && readEdition !== editionKey())
        return campaignPaper(false);
    }
    const field = battle ? battle.phase === 'reward' && room.status === 'playing' ? draftScreen() : board() :
      room.status === 'playing' ? muted('Retrieving the battlefield…') : '';
    return '<div class="tf-arena" data-tf-scroll="battle">' + (room.status === 'finished' ? result() : '') + field + '</div>';
  }
  function deckArt(d) {
    return ({vanguard:'commander',airwing:'warblimp',armored:'goliath',raiders:'dingo',siege:'shockmortar',signals:'scanner'})[d.id] || d.cards[0];
  }
  function unitList(ids) {
    const counts = new Map();
    for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
    return [...counts].map(([id, n]) => button('inspect', img(id) +
      '<span><b>' + html(cardName(id)) + '</b><small>' + html(cards()[id].c) + ' supply · ' + html(cards()[id].p) +
      ' power</small></span><em>×' + n + '</em>', {key:id,cls:'tf-list-unit'})).join('') || muted('Empty pile.');
  }
  function dialog() {
    if (!panel) return '';
    const {kind, key} = panel;
    let title, content;
    if (kind === 'card') {
      const d = cards()[key];
      title = d.n;
      content = '<div class="tf-inspect">' + img(key) + '<div><span class="tf-chip">' + html(types[d.t]) +
        '</span><h3>' + html(d.c) + ' supply · ' + html(d.p) + ' power</h3>' +
        '<p>' + html(d.a || 'Deploy this unit to add its power to the front.') + '</p></div></div>';
    } else if (kind === 'deck') {
      const d = deck(key);
      title = d.name; content = '<p>' + html(d.description) + '</p><div class="tf-roster">' + unitList(d.cards) + '</div>';
    } else if (kind === 'front') {
      const lane = Number(key), own = room.seat, selectedUnit = battle.hand.find(c => c.u === selected);
      title = fronts[lane];
      const forces = [own,1-own].map((side,i) => {
        const units = battle.board[side][lane];
        const orders = (i ? battle.enemyOrders : battle.queued).filter(o => o.lane === lane && o.id);
        return '<section class="tf-front-detail"><h3>' + (i ? 'Enemy' : 'Your forces') + ' · ' +
          html(battle.totals[side][lane]) + ' power</h3><div class="tf-roster">' +
          (units.length || orders.length ? units.map(u => button('inspect', img(u.id) +
            '<span><b>' + html(cardName(u.id)) + '</b><small>' + html(u.power) + ' current power</small></span>',
            {key:u.id,cls:'tf-list-unit'})).join('') + orders.map(u => button('inspect',img(u.id) +
              html(cardName(u.id)) + ' · ordered',{key:u.id,cls:'tf-list-unit'})).join('') : muted('No units here.')) + '</div></section>';
      }).join('');
      content = (selectedUnit?.legalLanes.includes(lane) ? button('place','Place ' + html(cardName(selectedUnit.id)) +
        ' here · ' + html(selectedUnit.costs[lane]) + ' supply',{key:lane,cls:'tf-primary',disabled:unavailable()}) : '') + forces;
    } else if (kind === 'intel') {
      title = 'Field intelligence';
      content = '<div class="tf-intel-grid">' + [room.seat,1-room.seat].map((s,i) =>
        '<div><b>' + (i ? 'Opponent' : 'Your forces') + '</b><p>' + battle.handCounts[s] + ' in hand · ' +
        battle.pileCounts[s] + ' in deck</p>' + button('discard','Discard pile · ' + battle.discard[s].length,{key:s}) +
        '</div>').join('') + '</div><p>Unused supply this battle · ' + html(battle.unused) + '</p><h3>Battle log</h3><ol class="tf-log">' +
        battle.logs.map(l => '<li>' + html(l) + '</li>').join('') + '</ol>' +
        (battle.campaign?.additions.length ? '<details class="tf-reinforcements"><summary>Your reinforcements · ' +
          battle.campaign.additions.length + '</summary><div class="tf-roster">' + unitList(battle.campaign.additions) + '</div></details>' : '') +
        (room.status === 'playing' ? button('confirm',battle.campaign ? 'Surrender campaign' : 'Surrender match',{key:'forfeit',cls:'tf-danger',disabled:unavailable()}) : '');
    } else if (kind === 'discard') {
      title = (Number(key) === room.seat ? 'Your' : 'Opponent’s') + ' discard pile';
      content = '<div class="tf-roster">' + unitList(battle.discard[Number(key)].map(u => u.id)) + '</div>';
    } else if (kind === 'confirm') {
      const surrender = key === 'forfeit';
      title = surrender ? (battle?.campaign ? 'Surrender this campaign?' : 'Surrender this match?') : 'Close this waiting room?';
      content = '<p>' + (surrender ? (battle?.campaign ? 'Your opponent wins the entire campaign and both Elo ratings update.' : 'Your opponent wins and both Elo ratings update.') :
        'The room code will close and your commander can host another match.') +
        '</p><div class="tf-buttons">' + button('dismiss','Keep playing') +
        button('confirm-op',surrender ? 'Surrender' : 'Close room',{key,cls:'tf-danger',disabled: unavailable()}) + '</div>';
    } else return '';
    return '<div class="tf-overlay"><section class="tf-dialog" aria-modal="true" role="dialog" aria-labelledby="tf-dialog-title" data-tf-scroll="dialog">' +
      '<div class="tf-section-title"><h2 id="tf-dialog-title">' + html(title) + '</h2>' +
      button('dismiss',panel.prev ? 'Back' : 'Close') + '</div>' + content + '</section></div>';
  }
  function draw() {
    if (!root) return;
    syncAudio();
    const scroll = new Map([...root.querySelectorAll('[data-tf-scroll]')].map(el =>
      [el.dataset.tfScroll, [el.scrollLeft, el.scrollTop]]));
    const el = document.activeElement;
    const focus = root.contains(el) ? el.dataset.tfInput ? {input:el.dataset.tfInput,start:el.selectionStart,end:el.selectionEnd} :
      el.dataset.tfon ? {act:el.dataset.tfon,key:el.dataset.key} : null : null;
    root.innerHTML = top() + noticeMarkup() + (page === 'room' ? roomScreen() : lobbyScreen()) + dialog() +
      '<div class="tf-sr" aria-live="polite">' + html(busy ? 'Sending order' : waitRevision ? 'Synchronizing match' : '') + '</div>';
    for (const image of root.querySelectorAll('[data-tf-art]')) {
      const id = image.dataset.tfArt;
      const art = battleArt(id);
      if (art) image.src = art;
    }
    for (const item of root.querySelectorAll('[data-tf-scroll]')) {
      const pos = scroll.get(item.dataset.tfScroll);
      if (pos) { item.scrollLeft = pos[0]; item.scrollTop = pos[1]; }
    }
    const target = focus?.input ? root.querySelector('[data-tf-input="' + focus.input + '"]') :
      focus?.act ? [...root.querySelectorAll('[data-tfon]')].find(b => b.dataset.tfon === focus.act && b.dataset.key === focus.key) : null;
    if (target && !target.disabled && (!panel || target.closest('.tf-dialog'))) {
      target.focus({preventScroll:true});
      if (focus.input && target.type === 'text' && focus.start !== null) target.setSelectionRange(focus.start,focus.end);
    } else if (panel) root.querySelector('.tf-dialog button')?.focus({preventScroll:true});
    if (battlePresentation) FrontierBattleEffects.paint(root,battlePresentation,battleBeats,
      {selector:'[data-tf-lane]',enabled:audioState.fx && !matchMedia('(prefers-reduced-motion: reduce)').matches,art:battleArt});
  }
  function battleFrame(round = battle.round) {
    return {mine:room.seat,round,board:battle.board,totals:battle.totals};
  }
  function syncBattlePresentation(previous) {
    const key = roomId + '/' + room.seat + '/' + (battle.campaign?.battle ?? 0);
    const historical = key !== presentationKey || viewFromCache;
    if (key !== presentationKey) {
      presentationKey = key;
      battlePresentation = FrontierBattleEffects.load(key);
      battleBeats = [];
    }
    const latest = (battle.events || []).filter(event=>event.seq>battlePresentation.seq);
    // A destructive reveal can emit an announcement and then its actual targets.
    const resolved = latest.flatMap((event,index)=>{
      if (event.kind==='blast' && latest[index+1]?.kind==='destroy' && latest[index+1].lane===event.lane) return [];
      if (event.kind!=='destroy') return [event];
      const before = previous?.board[event.seat]?.[event.lane] || [];
      const remaining = battle.board[event.seat]?.[event.lane] || [];
      const slot = before.findIndex(unit=>unit.id===event.card && (event.unit == null || unit.u === event.unit) && !remaining.some(current=>current.u===unit.u));
      const source = latest.slice(0,index).reverse().find(entry=>entry.lane===event.lane && ['blast','reveal'].includes(entry.kind));
      return [{...event,slot,source:source?.card}];
    });
    const round = previous && !historical ? previous.round : battle.round;
    const fresh = FrontierBattleEffects.absorb(battlePresentation,resolved,battleFrame(round),
      {historical,checkControl:battle.phase!=='resolve'});
    const now = Date.now();
    battleBeats = [...battleBeats.filter(beat=>beat.expires>now),...fresh];
    if (fresh.length && previous?.phase!==battle.phase && ['reward','finished'].includes(battle.phase) &&
        audioState.fx && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      lastTurnUntil = Math.max(...fresh.map(beat=>beat.expires));
      clearTimeout(lastTurnTimer);
      lastTurnTimer = setTimeout(draw,lastTurnUntil-now);
    }
    if (latest.length || fresh.length || battle.phase!==previous?.phase) FrontierBattleEffects.save(key,battlePresentation);
    if (fresh.some(beat=>['enter','strike','barrage'].includes(beat.type))) soundCue('reveal');
  }
  function openPanel(kind,key) {
    if (!panel) focusAfterDialog = {act:document.activeElement?.dataset.tfon,key:document.activeElement?.dataset.key};
    panel = {kind,key,prev:panel}; draw();
  }
  function dismiss() {
    panel = panel?.prev || null; draw();
    if (!panel && focusAfterDialog?.act) {
      [...root.querySelectorAll('[data-tfon]')].find(el => el.dataset.tfon === focusAfterDialog.act &&
        el.dataset.key === focusAfterDialog.key)?.focus({preventScroll:true});
      focusAfterDialog = null;
    }
  }
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(roomId); notice = 'Room code copied.';
    } catch { notice = 'Room code: ' + roomId; }
    draw();
  }
  listen('click', event => {
    if (!root || !root.contains(event.target)) return;
    const b = event.target.closest('[data-tfon]');
    if (!b) { if (event.target.classList.contains('tf-overlay')) dismiss(); return; }
    if (b.disabled) return;
    const k = b.dataset.key, n = Number(k);
    switch (b.dataset.tfon) {
      case 'exit': exit(); break;
      case 'fullscreen': fullscreen(); break;
      case 'music': toggleMusic(draw); break;
      case 'lobby': lobby(); break;
      case 'reconnect': connect(); break;
      case 'retry-action': if (retryPayload) send(retryPayload,true); break;
      case 'mode':
        if (k === 'duel' || k === 'campaign') {
          hostMode = k; draw();
        }
        break;
      case 'read-edition':
        if (battle?.campaign && battle.phase === 'reward') {
          readEdition = editionKey(); save('read-edition',readEdition); draw();
          root.querySelector('[data-tfon=reward]')?.focus({preventScroll:true});
        }
        break;
      case 'reward':
        if (battle?.phase === 'reward' && !battle.campaign.pick && battle.campaign.offers[n]) { draftIndex = n; draw(); }
        break;
      case 'confirm-reward':
        if (battle?.phase === 'reward' && !battle.campaign.pick && battle.campaign.offers[draftIndex]) act({type:'choose',option:draftIndex});
        break;
      case 'bunker-troop':
        if (battle?.prompt?.kind === 'garrison' && battle.prompt.options[n]) { garrisonMask ^= 1 << n; draw(); }
        break;
      case 'bunker-all':
        if (battle?.prompt?.kind === 'garrison') { garrisonMask = (1 << battle.prompt.options.length) - 1; draw(); }
        break;
      case 'bunker-clear': garrisonMask = 0; draw(); break;
      case 'bunker-confirm':
        if (battle?.prompt?.kind === 'garrison') act({type:'choose',option:32 + garrisonMask});
        break;
      case 'deckbuilder': openDeckbuilder(); break;
      case 'deck': if (deck(k)) { deckId = k; save('deck',k); draw(); } break;
      case 'deck-info': openPanel('deck',k); break;
      case 'join': submitOp('join',k); break;
      case 'resume': watchRoom(k); break;
      case 'copy': copyCode(); break;
      case 'confirm': openPanel('confirm',k); break;
      case 'confirm-op': send({op:k, roomId, revision:room.revision}); break;
      case 'select': {
        const unit = battle?.hand.find(c => c.u === n);
        if (!unit) break;
        if (selected === n || battle.phase !== 'plan' || battle.committed[room.seat]) openPanel('card',unit.id);
        else { selected = n; draw(); }
        break;
      }
      case 'place': if (selected != null) act({type:'place',unit:selected,lane:n}); break;
      case 'undo': act({type:'undo'}); break;
      case 'commit': act({type:'commit'}); break;
      case 'choose': act({type:'choose',option:n}); break;
      case 'front': openPanel('front',n); break;
      case 'field-info': openPanel('intel'); break;
      case 'discard': openPanel('discard',n); break;
      case 'inspect': if (cards()[k]) openPanel('card',k); break;
      case 'dismiss': dismiss(); break;
    }
  });
  listen('input', e => {
    if (!root?.contains(e.target)) return;
    const key = e.target.dataset.tfInput;
    if (key === 'name') { name = e.target.value; save('name',name); }
    if (key === 'server') serverName = e.target.value;
    if (key === 'code') { codeInput = e.target.value.toUpperCase(); e.target.value = codeInput; }
  });
  listen('submit', e => {
    if (!root?.contains(e.target) || !e.target.dataset.tfForm) return;
    e.preventDefault(); submitOp(e.target.dataset.tfForm,codeInput);
  });
  listen('keydown', e => {
    if (!root || !panel) return;
    if (e.key === 'Escape') { dismiss(); return; }
    if (e.key !== 'Tab') return;
    const links = [...root.querySelectorAll('.tf-dialog button:not(:disabled)')];
    const target = e.shiftKey ? links[links.length-1] : links[0];
    if (links.length && document.activeElement === (e.shiftKey ? links[0] : links[links.length-1])) {
      e.preventDefault(); target.focus();
    }
  });
  open();
  if (builder) openDeckbuilder();
  return dispose;
}
