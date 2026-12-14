import { builtMap } from '../assets.js';
import { S, imm, setOverlay } from '../engine.js';
import { MusicButton, SettingsButton } from './Buttons.jsx';

export default function Menu({ setMode }) {
  return (
    <div className="opening-map" style={{ backgroundImage: `url('${builtMap}')` }}>
      <div className="opening-title">
        
        <h1>TRIPLE FRONTIER</h1>
        
      </div>
      <div className="opening-actions">
        <button className="btn primary" onClick={() => imm('enter')}>
          {S.battle ? 'Resume campaign' : 'Begin campaign'} ▸
        </button>
        <button className="btn" onClick={() => imm('new')}>New campaign</button>
        <button className="btn" onClick={() => setMode('online')}>Multiplayer</button>
        <button className="btn" onClick={() => setMode('builder')}>Deckbuilder</button>
        <button className="btn" onClick={() => setOverlay('tutorial', true)}>How to play</button>
        <button className="btn" onClick={() => setOverlay('guide', true)}>Field guide</button>
        <MusicButton />
        <SettingsButton />
      </div>
    </div>
  );
}
