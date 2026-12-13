// Music, ambience loops and synthesized sound effects.
import { musicUrl, battleAmbienceUrl, depotAmbienceUrl, pingUrl, mapRadioUrl, mapRainUrl } from './assets.js';

const STORAGE_KEY = 'tf-audio-v2';

export const defaults = { music: 0.42, battle: 0.25, depot: 0.3, hq: 0.35, rain: 0.12, radio: 0.08, ping: 0.25, effects: 1 };
export const volumeLabels = {
  music: 'Original soundtrack',
  battle: 'Battlefield ambience',
  depot: 'Supply depot ambience',
  hq: 'HQ wind & radio (menus)',
  rain: 'Map and tent rain',
  radio: 'Map and tent radio',
  ping: 'Campaign start ping',
  effects: 'Other sound effects',
};

/** Current volumes (0–1), persisted to localStorage. */
export const volumes = { ...defaults };
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  for (const k of Object.keys(defaults)) {
    if (typeof saved[k] === 'number' && saved[k] >= 0 && saved[k] <= 1) volumes[k] = saved[k];
  }
} catch {
  /* ignore bad storage */
}

/**
 * fx: effects + ambience on.
 * music: the player wants the soundtrack (the Music ON/OFF button). It only plays during battles.
 * unlocked: the user has interacted, so the browser allows audio.
 */
export const audioState = { fx: true, music: true, unlocked: false };

let bgm = null;
let fxctx = null;
const ambience = { battle: new Audio(battleAmbienceUrl), depot: new Audio(depotAmbienceUrl), rain: new Audio(mapRainUrl), radio: new Audio(mapRadioUrl) };
const ping = new Audio(pingUrl);
ping.volume = volumes.ping;
for (const a of Object.values(ambience)) {
  a.loop = true;
  a.volume = 0;
}

function ensureBgm() {
  if (!bgm) {
    bgm = new Audio(musicUrl);
    bgm.loop = true; // the soundtrack repeats for as long as the battle lasts
    bgm.volume = 0;
  }
}

/** Whether the battlefield is on screen. Set by setMusicScene. */
let inBattle = false;

function playBattleMusic({ fromButton = false } = {}) {
  ensureBgm();
  if (bgm.paused) {
    bgm.volume = 0;
    bgm.play().catch(() => {
      if (fromButton) alert('Music could not start in this browser. Try Music again after interacting with the page.');
    });
  }
  fadeAudio(bgm, volumes.music);
}

function stopBattleMusic() {
  if (!bgm || bgm.paused) return;
  fadeAudio(bgm, 0, () => {
    bgm.currentTime = 0; // each battle starts the soundtrack from the top
  });
}

/**
 * Called whenever the screen changes. The soundtrack fades in when a battle starts,
 * loops while it lasts and fades out when the player leaves the battlefield.
 */
export function setMusicScene(battle) {
  inBattle = battle;
  if (battle && audioState.music && audioState.unlocked) playBattleMusic();
  else if (!battle) stopBattleMusic();
}

/** The Music ON/OFF button: switches the soundtrack preference. */
export function toggleMusic(onChange) {
  audioState.music = !audioState.music;
  if (!audioState.music) stopBattleMusic();
  else if (inBattle) playBattleMusic({ fromButton: true });
  onChange();
}

/** Private random source for audio noise, so sound effects never consume the game's
 *  Math.random (which drives the enemy AI and shuffles). */
let noiseSeed = 0x9e3779b9;
const noise = () => {
  noiseSeed ^= noiseSeed << 13;
  noiseSeed ^= noiseSeed >>> 17;
  noiseSeed ^= noiseSeed << 5;
  return (noiseSeed >>> 0) / 4294967296;
};

/** Short filtered-noise cue for clicks, deployments and reveals. */
export function soundCue(kind) {
  if (!audioState.fx) return;
  try {
    fxctx ||= new (window.AudioContext || window.webkitAudioContext)();
    fxctx.resume();
    const t = fxctx.currentTime;
    const duration = kind === 'reveal' ? 0.16 : 0.075;
    const buffer = fxctx.createBuffer(1, Math.floor(fxctx.sampleRate * duration), fxctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (noise() * 2 - 1) * Math.exp((-i / data.length) * 7);
    const source = fxctx.createBufferSource();
    const filter = fxctx.createBiquadFilter();
    const gain = fxctx.createGain();
    source.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.value = kind === 'reveal' ? 450 : 1200;
    gain.gain.value = (kind === 'reveal' ? 0.18 : 0.09) * volumes.effects;
    source.connect(filter).connect(gain).connect(fxctx.destination);
    source.start(t);
  } catch {
    /* audio unavailable */
  }
}

/** Soft burst of field-radio static for round changes (no beeps). */
export function radioCue() {
  if (!audioState.fx) return;
  try {
    fxctx ||= new (window.AudioContext || window.webkitAudioContext)();
    fxctx.resume();
    const t = fxctx.currentTime;
    const out = fxctx.createGain();
    out.gain.value = 0.06 * volumes.effects;
    out.connect(fxctx.destination);
    // Static
    const len = Math.floor(fxctx.sampleRate * 0.32);
    const buffer = fxctx.createBuffer(1, len, fxctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (noise() * 2 - 1) * (0.5 + 0.5 * Math.sin(i / 90)) * Math.exp((-i / len) * 3);
    const hiss = fxctx.createBufferSource();
    const band = fxctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1800;
    band.Q.value = 1.2;
    hiss.buffer = buffer;
    hiss.connect(band).connect(out);
    hiss.start(t);
  } catch {
    /* audio unavailable */
  }
}

export function playPing() {
  if (!audioState.fx) return;
  ping.currentTime = 0;
  ping.play().catch(() => {});
}

const fadeTimers = new Map();
let desiredAmbience = '';

function fadeAudio(a, targetVolume, onDone) {
  clearInterval(fadeTimers.get(a));
  if (targetVolume > 0 && a.paused) a.play().catch(() => {});
  const from = a.volume;
  let step = 0;
  const timer = setInterval(() => {
    step++;
    a.volume = Math.max(0, Math.min(1, from + ((targetVolume - from) * step) / 12));
    if (step >= 12) {
      clearInterval(timer);
      fadeTimers.delete(a);
      if (!targetVolume) a.pause();
      onDone?.();
    }
  }, 45);
  fadeTimers.set(a, timer);
}

/** Crossfade between screen atmospheres; map uses two independently adjustable loops. */
export function setAmbience(scene) {
  if (scene === desiredAmbience) return;
  desiredAmbience = scene;
  setHqAmbience(scene === 'hq');
  for (const [key, a] of Object.entries(ambience)) {
    const active = key === scene || (scene === 'map' && (key === 'rain' || key === 'radio'));
    if (active) fadeAudio(a, volumes[key]);
    else if (!a.paused) fadeAudio(a, 0);
  }
}

export function setVolume(key, value) {
  volumes[key] = value;
  applyVolumes();
}

export function resetVolumes() {
  Object.assign(volumes, defaults);
  applyVolumes();
}

function applyVolumes() {
  if (bgm && !bgm.paused && inBattle) fadeAudio(bgm, volumes.music);
  ping.volume = volumes.ping;
  if (ambience[desiredAmbience]) fadeAudio(ambience[desiredAmbience], volumes[desiredAmbience]);
  if (desiredAmbience === 'map') {
    fadeAudio(ambience.rain, volumes.rain);
    fadeAudio(ambience.radio, volumes.radio);
  }
  if (hq) hq.out.gain.setTargetAtTime(desiredAmbience === 'hq' ? volumes.hq * 0.5 : 0, hq.ctx.currentTime, 0.3);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(volumes));
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------- synthesized HQ ambience

/** Wind and distant radio static for the menu, map, briefing and report (no audio file). */
let hq = null;

function buildHq() {
  fxctx ||= new (window.AudioContext || window.webkitAudioContext)();
  const ctx = fxctx;
  const out = ctx.createGain();
  out.gain.value = 0;
  out.connect(ctx.destination);
  // Wind: two seconds of brown noise, looped, through a slowly swaying low-pass filter.
  const len = ctx.sampleRate * 4;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.02 * (noise() * 2 - 1)) / 1.02;
    d[i] = last * 3.5;
  }
  const wind = ctx.createBufferSource();
  wind.buffer = buf;
  wind.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 420;
  lp.Q.value = 0.8;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.value = 260;
  lfo.connect(lfoDepth).connect(lp.frequency);
  const gust = ctx.createOscillator();
  gust.frequency.value = 0.031;
  const gustDepth = ctx.createGain();
  gustDepth.gain.value = 0.35;
  const windGain = ctx.createGain();
  windGain.gain.value = 0.65;
  gust.connect(gustDepth).connect(windGain.gain);
  wind.connect(lp).connect(windGain).connect(out);
  wind.start();
  lfo.start();
  gust.start();
  // Radio: now and then, a short crackle of band-passed static.
  const crackle = () => {
    if (!hq || desiredAmbience !== 'hq') return;
    const n = Math.floor(ctx.sampleRate * (0.25 + noise() * 0.6));
    const b = ctx.createBuffer(1, n, ctx.sampleRate);
    const c = b.getChannelData(0);
    for (let i = 0; i < n; i++) c[i] = (noise() < 0.08 ? noise() * 2 - 1 : (noise() * 2 - 1) * 0.15) * Math.sin((Math.PI * i) / n);
    const src = ctx.createBufferSource();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1600 + noise() * 900;
    bp.Q.value = 2;
    const g = ctx.createGain();
    g.gain.value = 0.22;
    src.buffer = b;
    src.connect(bp).connect(g).connect(out);
    src.start();
  };
  const timer = setInterval(() => noise() < 0.35 && crackle(), 2200);
  return { ctx, out, timer };
}

function setHqAmbience(on) {
  if (!on && !hq) return;
  try {
    hq ||= buildHq();
    hq.ctx.resume();
    hq.out.gain.setTargetAtTime(on ? volumes.hq * 0.5 : 0, hq.ctx.currentTime, on ? 0.8 : 0.25);
  } catch {
    /* audio unavailable */
  }
}

/** A filtered-noise one-shot on the effects channel. */
function noiseShot({ seconds, type, freq, q = 1, gain, shape }) {
  if (!audioState.fx || !audioState.unlocked) return;
  try {
    fxctx ||= new (window.AudioContext || window.webkitAudioContext)();
    fxctx.resume();
    const n = Math.max(1, Math.floor(fxctx.sampleRate * seconds));
    const b = fxctx.createBuffer(1, n, fxctx.sampleRate);
    const c = b.getChannelData(0);
    for (let i = 0; i < n; i++) c[i] = (noise() * 2 - 1) * shape(i / n);
    const src = fxctx.createBufferSource();
    const f = fxctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = fxctx.createGain();
    g.gain.value = gain * volumes.effects;
    src.buffer = b;
    src.connect(f).connect(g).connect(fxctx.destination);
    src.start();
  } catch {
    /* audio unavailable */
  }
}

/** Paper being slid out or unfolded. */
export function paperCue() {
  noiseShot({
    seconds: 0.42, type: 'bandpass', freq: 2400, q: 0.7, gain: 0.16,
    shape: (k) => Math.sin(Math.PI * k) ** 2 * (0.6 + 0.4 * Math.sin(k * 60)),
  });
}

/** One typewriter key. */
export function typeCue() {
  noiseShot({
    seconds: 0.022, type: 'highpass', freq: 1800 + noise() * 1400, q: 0.9, gain: 0.22,
    shape: (k) => Math.exp(-k * 9),
  });
}

/** A rubber stamp hitting paper: a low thud and a short slap. */
export function stampCue() {
  noiseShot({ seconds: 0.12, type: 'lowpass', freq: 220, q: 0.8, gain: 0.9, shape: (k) => Math.exp(-k * 10) });
  noiseShot({ seconds: 0.05, type: 'bandpass', freq: 1700, q: 0.8, gain: 0.25, shape: (k) => Math.exp(-k * 14) });
}

/** A wooden crate set down on the depot floor. */
export function crateCue() {
  noiseShot({
    seconds: 0.09, type: 'bandpass', freq: 520 + noise() * 160, q: 3.5, gain: 0.55,
    shape: (k) => Math.exp(-k * 12),
  });
}
