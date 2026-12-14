import { useEffect, useState, useSyncExternalStore } from 'react';
import Multiplayer from './multiplayer/Multiplayer.jsx';
import { installCampaignSave } from './campaignSave.js';
import { MotionConfig } from 'motion/react';
import { audioState, setAmbience, setMusicScene } from './audio.js';
import {
  subscribe, getVersion, start, currentView, ambienceScene, ui, setOverlay, S, stages,
} from './engine.js';
import Board from './components/Board.jsx';
import Briefing from './components/Briefing.jsx';
import Depot from './components/Depot.jsx';
import IntelOverlay from './components/IntelOverlay.jsx';
import MapScreen from './components/MapScreen.jsx';
import Menu from './components/Menu.jsx';
import Report from './components/Report.jsx';
import SettingsOverlay from './components/SettingsOverlay.jsx';
import TutorialOverlay from './components/TutorialOverlay.jsx';
import FieldGuide from './components/FieldGuide.jsx';
import TrainingOverlay from './components/TrainingOverlay.jsx';

start();
const stopCampaignSave = installCampaignSave();
if (import.meta.hot) import.meta.hot.dispose(stopCampaignSave);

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
  const [mode, setMode] = useState(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('deckbuilder') === '1') return 'builder';
    return params.get('online') === '1' ? 'online' : 'solo';
  });
  if (mode !== 'solo') return <Multiplayer mode={mode} setMode={setMode} />;
  return <Campaign setMode={setMode} />;
}

function Campaign({ setMode }) {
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
      if (ui.guide) setOverlay('guide', false);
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
      <Screen review={view === 'review'} setMode={setMode} />
      {/* Each change of screen cuts to black and fades in; entering battle takes longer. */}
      <div key={onBattlefield ? 'battle' : view} className={`curtain ${onBattlefield ? 'to-battle' : ''}`} />
      {ui.intel && <IntelOverlay />}
      {ui.settings && <SettingsOverlay />}
      {ui.tutorial && <TutorialOverlay />}
      {ui.guide && <FieldGuide />}
      <TrainingOverlay view={view} />
    </MotionConfig>
  );
}
