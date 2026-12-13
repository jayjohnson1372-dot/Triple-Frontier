// Player preferences that aren't audio (those live in audio.js). Saved in localStorage.

const KEY = 'tf-prefs';

export const prefs = { speed: 'normal', tutorialEnabled: true };
try {
  Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) || '{}'));
} catch {
  /* ignore */
}

/** Resolution speed: multiplier on the pauses between reveal steps and scoring steps. */
export const SPEEDS = { fast: 0.5, normal: 1, slow: 1.6 };
export const speedFactor = () => SPEEDS[prefs.speed] ?? 1;

export function setPref(key, value) {
  prefs[key] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}
