import { audioState, toggleMusic } from '../audio.js';
import { render, setOverlay } from '../engine.js';

export function MusicButton() {
  return (
    <button className="btn" onClick={() => toggleMusic(render)}>
      Music {audioState.music ? 'ON' : 'OFF'}
    </button>
  );
}

export function SettingsButton({ className = 'btn', children = 'Settings ⚙', title }) {
  return (
    <button className={className} title={title} onClick={() => setOverlay('settings', true)}>
      {children}
    </button>
  );
}
