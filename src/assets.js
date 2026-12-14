// Card art, terrain, and backgrounds extracted from the original single-file build.
const images = import.meta.glob('./assets/img/*.webp', { eager: true, import: 'default' });
import cardMapping from './assets/img/wwii-import/card-map.json';
const importedCards = import.meta.glob('./assets/img/wwii-import/*.png', { eager: true, import: 'default' });
const byName = Object.fromEntries(
  Object.entries(images).map(([path, url]) => [path.split('/').pop().replace('.webp', ''), url]),
);

// Match numbered source images to the existing cards; retain existing terrain images.
for (const [id, number] of Object.entries(cardMapping)) byName[id] = importedCards[`./assets/img/wwii-import/${number}.png`];

/** Card id -> image URL (also includes village/bridge/airfield terrain). */
export const A = byName;
export const extraTerrain = [byName['terrain-1'], byName['terrain-2'], byName['terrain-3']];
export { default as builtMap } from './assets/img/campaign/lamplit-field-table.png';
export const depotArt = byName.depot;

export { default as cardBack } from './assets/img/card-back.png';

export { default as musicUrl } from './assets/audio/music.mp3';
export { default as battleAmbienceUrl } from './assets/audio/ambience-battle.mp3';
export { default as depotAmbienceUrl } from './assets/audio/ambience-depot.mp3';
export { default as pingUrl } from './assets/audio/ping.mp3';
export { default as mapRadioUrl } from './assets/audio/map-radio.mp3';
export { default as mapRainUrl } from './assets/audio/map-rain.mp3';
import locationSheet1 from './assets/img/locations/locations-1.png';
import locationSheet2 from './assets/img/locations/locations-2.png';
import locationSheet3 from './assets/img/locations/locations-3.png';
export const locationSheets = [locationSheet1, locationSheet2, locationSheet3];
