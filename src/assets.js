// Card art, terrain, and backgrounds extracted from the original single-file build.
const images = import.meta.glob('./assets/img/*.webp', { eager: true, import: 'default' });
const byName = Object.fromEntries(
  Object.entries(images).map(([path, url]) => [path.split('/').pop().replace('.webp', ''), url]),
);

/** Card id -> image URL (also includes village/bridge/airfield terrain). */
export const A = byName;
export const extraTerrain = [byName['terrain-1'], byName['terrain-2'], byName['terrain-3']];
export { default as builtMap } from './assets/img/campaign/lamplit-table.png';
export const depotArt = byName.depot;

export { default as cardBack } from './assets/img/card-back.png';

export { default as musicUrl } from './assets/audio/music.mp3';
export { default as battleAmbienceUrl } from './assets/audio/ambience-battle.mp3';
export { default as depotAmbienceUrl } from './assets/audio/ambience-depot.mp3';
export { default as pingUrl } from './assets/audio/ping.mp3';
