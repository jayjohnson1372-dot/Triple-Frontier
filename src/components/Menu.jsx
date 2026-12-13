import { builtMap } from '../assets.js';
import { S, imm, setOverlay } from '../engine.js';
import { MusicButton, SettingsButton } from './Buttons.jsx';

export default function Menu() {
  return (
    <div className="opening-map" style={{ backgroundImage: `url('${builtMap}')` }}>
      <div className="opening-title">
        <small>ALLIED EXPEDITIONARY FORCE · 1944–45</small>
        <h1>TRIPLE FRONTIER</h1>
        <p>16 operations · 3 fronts · 1 campaign</p>
      </div>
      <div className="opening-actions">
        <button className="btn primary" onClick={() => imm('enter')}>
          {S.battle ? 'Resume campaign' : 'Begin campaign'} ▸
        </button>
        <button className="btn" onClick={() => imm('new')}>New campaign</button>
        <button className="btn" onClick={() => setOverlay('tutorial', true)}>How to play</button>
        <button className="btn" onClick={() => setOverlay('guide', true)}>Field guide</button>
        <MusicButton />
        <SettingsButton />
      </div>
    </div>
  );
}
