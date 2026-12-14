import Star from './Star.jsx';
import { useEffect, useLayoutEffect, useState } from 'react';
import { builtMap } from '../assets.js';
import { CAMPAIGN_LENGTH, opNames, mapIndex, D } from '../data.js';
import { S, stages, imm, setTrainingStep, setOverlay } from '../engine.js';
import { reducedMotion } from '../fx.js';
import HqBar from './HqBar.jsx';
import notebook from '../assets/img/campaign/field-notebook-plain.png';
import bullet from '../assets/img/campaign/life-bullet.png';
import groundBanner from '../assets/img/campaign/enemy-ground.png';
import armoredBanner from '../assets/img/campaign/enemy-armored.png';
import airBanner from '../assets/img/campaign/enemy-air.png';

function bannerFor(stage) {
  const counts = { G: 0, A: 0, F: 0 };
  stage?.d.forEach((id) => { if (D[id]) counts[D[id].t]++; });
  const dominant = Object.keys(counts).reduce((best, type) => counts[type] > counts[best] ? type : best, 'G');
  return { G: groundBanner, A: armoredBanner, F: airBanner }[dominant];
}
const regions = ['Normandy', 'Normandy', 'Normandy', 'Normandy', 'Northern France', 'Northern France', 'Northern France', 'Belgium', 'Belgium', 'Belgium', 'Netherlands', 'Netherlands', 'Western Germany', 'Western Germany', 'Western Germany', 'Ruhr'];

// The company's route winds across the battlefield from its western base.
const base = [15, 62];
const positions = [
  [22, 59], [27, 64], [32, 57], [37, 56], [42, 50], [47, 60],
  [52, 54], [57, 64], [62, 57], [66, 68], [70, 62], [74, 72],
  [78, 66], [82, 76], [86, 70], [90, 82],
];
let seenBattle = null;
let seenCampaign = null;

function route(from, to, index) {
  const [x1, y1] = from, [x2, y2] = to;
  const bend = index % 2 === 0 ? 0.22 : -0.22;
  const cx = (x1 + x2) / 2 - (y2 - y1) * bend;
  const cy = (y1 + y2) / 2 + (x2 - x1) * bend;
  return `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
}

export default function MapScreen() {
  const current = S.battle;
  const newest = Math.min(current, CAMPAIGN_LENGTH - 1);
  // Keep the transition decision stable throughout this visit, including unrelated renders.
  const [transition] = useState(() => ({
    introduction: current === 0 && (seenBattle === null || seenCampaign !== stages),
    advanced: seenCampaign === stages && seenBattle !== null && seenBattle < current,
  }));
  const { introduction, advanced } = transition;
  const animateSegment = introduction ? 0 : advanced ? newest : -1;
  const points = [base, ...positions];
  const from = animateSegment >= 0 ? points[animateSegment] : base;
  const to = animateSegment >= 0 ? points[animateSegment + 1] : base;
  const distance = Math.hypot((to[0] - from[0]) * (4 / 3), to[1] - from[1]);
  const marchMs = Math.round(Math.max(2200, Math.min(3600, distance * 110)));
  useLayoutEffect(() => { seenBattle = current; seenCampaign = stages; }, [current]);
  const waitingForOrders = current === 0 && S.trainingStep === 'map-goal';
  useEffect(() => {
    if (S.trainingStep !== 'map-travel') return undefined;
    const timer = setTimeout(() => setTrainingStep('map-banner'), reducedMotion() ? 0 : marchMs + 550);
    return () => clearTimeout(timer);
  }, [S.trainingStep, marchMs]);

  return (
    <div className="hqscreen">

      <div className="hqmap">
        <div className="mapcanvas campaign-table" style={{ backgroundImage: `url('${builtMap}')` }}>
          <HqBar />
          <nav className="map-navigation" aria-label="Campaign navigation">
            {!waitingForOrders && <button type="button" className="btn" onClick={() => imm('menu')}>Main menu</button>}
            {S.battle > 0 && <button className="btn map-depot-return" onClick={() => imm('return-depot')}>Supply Depot ▸</button>}
          </nav>
          <button className="map-field-notebook" onClick={() => setOverlay('guide', true)} aria-label="Open field guide and unit encyclopedia" title="Open field guide">
            <img src={notebook} alt="" draggable="false" />
          </button>
          <div className="map-life-bullets" aria-label={`${Math.max(0, 3 - S.score[1])} of 3 lives remaining`}>
            {[0, 1, 2].filter((i) => i < 3 - S.score[1]).map((i) => <img key={i} src={bullet} alt="" draggable="false" />)}
          </div>
          <svg className="campaign-route" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {(waitingForOrders ? [] : positions.slice(0, newest + 1)).map((_, i) => {
              const path = route(points[i], points[i + 1], i);
              const fresh = i === animateSegment;
              const mask = `route-reveal-${i}`;
              return <g key={i}>
                {fresh && <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
                  <path d={path} pathLength="1" className="route-mask" style={{ animationDuration: `${marchMs}ms` }} />
                </mask>}
                <path d={path} fill="none" style={{ fill: 'none' }} className="route-line" mask={fresh ? `url(#${mask})` : undefined} />
                {fresh && <g className="marching-marker" style={{ animationDelay: `${marchMs}ms` }}>
                  <animateMotion dur={`${marchMs}ms`} calcMode="paced" path={path} fill="freeze" />
                  <circle cx="0" cy="0" r="1.3" className="marching-disc" />
                  <path d="M -.6 .65 L -.25 -.45 L .15 -.45 L .5 .7 M -.55 -.9 Q 0 -1.45 .55 -.9 Z" className="marching-soldier" />
                </g>}
              </g>;
            })}
          </svg>
          <div className="campaign-base" style={{left: `${base[0]}%`, top: `${base[1]}%`}} aria-label="Headquarters">
            <span className="base-insignia" aria-hidden="true"><Star /></span><span className="base-label">HEADQUARTERS</span>
          </div>
          {(waitingForOrders ? [] : positions.slice(0, newest + 1)).map(([x, y], i) => {
            const done = i < current;
            const active = i === current;
            const stars = S.history[i]?.stars ?? 0;
            const isNew = (advanced || introduction) && active;
            return <button key={i} className={`operation-banner ${done ? 'done' : 'active'} ${isNew ? 'arriving' : ''} ${active && S.trainingStep === 'map-banner' ? 'tutorial-highlight' : ''} tier-${Math.min(3, 1 + Math.floor(i / 5))}`}
              style={{ left: `${x}%`, top: `${y}%`, '--banner-delay': `${marchMs + 80}ms` }} onClick={() => { if (S.trainingStep === 'map-banner' || S.trainingStep === 'map-travel') setTrainingStep('intel-hint'); imm('pick', i); imm('intel'); }} disabled={!active}
              aria-label={`${active ? 'View enemy intelligence' : 'Completed battle'} · ${regions[i]} · ${opNames[mapIndex(i)]}`}
              title={`${regions[i]} · ${opNames[mapIndex(i)]}`}>
              <img className="banner-art" src={bannerFor(stages[i])} alt="" draggable="false" />
              {done && <span className="banner-label"><Star /> {stars}</span>}
            </button>;
          })}

        </div>
      </div>
    </div>
  );
}
