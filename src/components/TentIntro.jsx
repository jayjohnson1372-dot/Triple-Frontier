import { useEffect } from 'react';
import tent from '../assets/img/campaign/tent-approach.png';
import { reducedMotion } from '../fx.js';

export default function TentIntro({ onDone }) {
  useEffect(() => {
    const timer = setTimeout(onDone, reducedMotion() ? 500 : 6000);
    return () => clearTimeout(timer);
  }, [onDone]);
  return <div className="tent-intro" aria-label="Approaching the command table in a rainy field tent">
    <div className="tent-scene" style={{ backgroundImage: `url(${tent})` }} />
    <div className="tent-fade" />
    <button className="btn tent-skip" onClick={onDone}>Skip intro ▸</button>
  </div>;
}
