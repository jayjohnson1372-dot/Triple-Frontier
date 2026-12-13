import { paperCue } from '../audio.js';
import { useEffect, useRef, useState } from 'react';
import { volumes, volumeLabels, setVolume, resetVolumes } from '../audio.js';
import { setOverlay, setTrainingStep } from '../engine.js';
import { prefs, setPref } from '../prefs.js';
import { MusicButton } from './Buttons.jsx';

export default function SettingsOverlay() {
  useEffect(() => paperCue(), []);
  const [, refresh] = useState(0);
  const firstInput = useRef(null);
  useEffect(() => firstInput.current?.focus(), []);
  const close = () => setOverlay('settings', false);

  return (
    <div className="modal" onClick={(ev) => ev.target === ev.currentTarget && close()}>
      <article className="dialog dossier settings-paper" role="dialog" aria-modal="true">
        <div className="dossier-banner">FIELD SETTINGS</div>
        <p className="dossier-kicker">SIGNALS &amp; AUDIO CONTROL</p><div className="settings-music-toggle"><MusicButton /></div>
        {Object.entries(volumeLabels).map(([k, label], i) => {
          const pct = Math.round(volumes[k] * 100);
          return (
            <label className="volume-row" key={k}>
              <b>{label}</b>
              <input
                ref={i === 0 ? firstInput : undefined}
                type="range"
                min="0"
                max="100"
                value={pct}
                onChange={(ev) => {
                  setVolume(k, Number(ev.target.value) / 100);
                  refresh((n) => n + 1);
                }}
              />
              <output>{pct}%</output>
            </label>
          );
        })}
        <p className="dossier-kicker settings-gap">BATTLE PACING</p>
        <div className="volume-row speed-row" role="radiogroup" aria-label="Resolution speed">
          <b>Resolution speed</b>
          <div className="speed-options">
            {[['fast', 'Fast'], ['normal', 'Normal'], ['slow', 'Slow']].map(([k, label]) => (
              <button
                key={k}
                role="radio"
                aria-checked={prefs.speed === k}
                className={`btn ${prefs.speed === k ? 'primary' : ''}`}
                onClick={() => {
                  setPref('speed', k);
                  refresh((n) => n + 1);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <output />
        </div>
        <p className="dossier-kicker settings-gap">TRAINING</p>
        <label className="tutorial-setting"><span><b>First-battle tutorial</b><small>Show the field manual when a new campaign begins.</small></span>
          <input type="checkbox" checked={prefs.tutorialEnabled !== false} onChange={(ev) => { setPref('tutorialEnabled', ev.target.checked); if (!ev.target.checked) setTrainingStep(null); refresh((n) => n + 1); }} />
        </label>
        <div className="dossier-actions">
          <button
            className="btn"
            onClick={() => {
              resetVolumes();
              refresh((n) => n + 1);
            }}
          >
            Restore defaults
          </button>
          <button className="btn primary" onClick={close}>Done ▸</button>
        </div>
      </article>
    </div>
  );
}
