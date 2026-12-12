import { builtMap } from '../assets.js';
import { S, imm } from '../engine.js';
import { MusicButton, SettingsButton } from './Buttons.jsx';

export default function Menu() {
  return (
    <div className="opening-map" style={{ backgroundImage: `url('${builtMap}')` }}>
      {/* Atmosphere: drifting cloud and smoke over the map, and two searchlights. */}
      <div className="menu-atmos" aria-hidden="true">
        <div className="menu-clouds" />
        <div className="menu-smoke" />
        <div className="searchlight left" />
        <div className="searchlight right" />
      </div>
      <div className="opening-title">
        <small>ALLIED EXPEDITIONARY FORCE · 1944–45</small>
        <h1>TRIPLE FRONTIER</h1>
        <div className="opening-rule">★ &nbsp; CAMPAIGN OPERATIONS &nbsp; ★</div>
        <p>Fifteen operations. Three divisions. One campaign.</p>
      </div>
      <div className="opening-actions">
        <button className="btn primary" onClick={() => imm('enter')}>
          {S.battle ? 'Resume campaign' : 'Begin campaign'} ▸
        </button>
        <button className="btn" onClick={() => imm('new')}>New campaign</button>
        <MusicButton />
        <SettingsButton />
      </div>
    </div>
  );
}
