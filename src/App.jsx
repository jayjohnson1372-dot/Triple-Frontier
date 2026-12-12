import { useEffect, useSyncExternalStore } from 'react';
import { MotionConfig } from 'motion/react';
import { audioState, setAmbience, setMusicScene } from './audio.js';
import {
  subscribe, getVersion, start, currentView, ambienceScene, ui, setOverlay,
} from './engine.js';
import Board from './components/Board.jsx';
import Briefing from './components/Briefing.jsx';
import Depot from './components/Depot.jsx';
import IntelOverlay from './components/IntelOverlay.jsx';
import MapScreen from './components/MapScreen.jsx';
import Menu from './components/Menu.jsx';
import Report from './components/Report.jsx';
import SettingsOverlay from './components/SettingsOverlay.jsx';

start();

const screens = {
  menu: Menu,
  map: MapScreen,
  brief: Briefing,
  board: Board,
  review: Board, // same component as 'board', so the battlefield isn't rebuilt
  report: Report,
  depot: Depot,
};

export default function App() {
  // Re-render whenever the engine calls render().
  const version = useSyncExternalStore(subscribe, getVersion);

  const view = currentView();
  const onBattlefield = view === 'board' || view === 'review';

  useEffect(() => {
    setAmbience(ambienceScene());
  }, [version]);

  // The soundtrack plays only while the battlefield is on screen.
  useEffect(() => {
    setMusicScene(onBattlefield);
  }, [onBattlefield]);

  useEffect(() => {
    // Browsers only allow audio after a user gesture.
    const unlock = () => {
      audioState.unlocked = true;
      setAmbience(ambienceScene());
      setMusicScene(['board', 'review'].includes(currentView()));
    };
    const onKey = (ev) => {
      if (ev.key !== 'Escape') return;
      if (ui.intel) setOverlay('intel', false);
      if (ui.settings) setOverlay('settings', false);
      if (ui.tutorial) setOverlay('tutorial', false);
    };
    document.addEventListener('click', unlock, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', unlock, true);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const Screen = screens[view];
  return (
    <MotionConfig reducedMotion="user">
      <Screen review={view === 'review'} />
      {/* Each change of screen cuts to black and fades in; entering battle takes longer. */}
      <div key={onBattlefield ? 'battle' : view} className={`curtain ${onBattlefield ? 'to-battle' : ''}`} />
      {ui.intel && <IntelOverlay />}
      {ui.settings && <SettingsOverlay />}
      {ui.tutorial && <div className="modal" onClick={(e) => e.target === e.currentTarget && setOverlay('tutorial', false)}>
        <article className="dialog dossier tutorial-paper" role="dialog" aria-modal="true" aria-label="How to play">
          <div className="dossier-banner">FIELD MANUAL</div><h2>How to play</h2>
          <ol><li>Win a battle by having more Power at two of the three locations after the final round.</li>
          <li>Select a card, then choose a location. Each card costs Supply; your Supply grows each round.</li>
          <li>Deploy your orders to reveal both sides' cards. Read card abilities and build combinations.</li>
          <li>Earn stars for locations you control. Between battles, visit the depot to recruit and review enemy intelligence.</li></ol>
          <button className="btn primary" onClick={() => setOverlay('tutorial', false)}>Understood ▸</button>
        </article></div>}
    </MotionConfig>
  );
}
