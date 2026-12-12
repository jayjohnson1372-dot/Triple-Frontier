import { useLayoutEffect, useRef } from 'react';
import { builtMap } from '../assets.js';
import { CAMPAIGN_LENGTH, coords, opNames, mapIndex } from '../data.js';
import { S, stages, imm } from '../engine.js';
import { reducedMotion } from '../fx.js';
import HqBar from './HqBar.jsx';

/** The operation the map last showed, to tell when the campaign has advanced. */
let seenBattle = null;

/** A small olive tank, the player's column on the map. */
function TankIcon() {
  return (
    <svg viewBox="0 0 64 40" aria-hidden="true">
      <rect x="22" y="6" width="22" height="12" rx="3" fill="#56613d" stroke="#1d2410" strokeWidth="2" />
      <rect x="42" y="10" width="20" height="4" rx="1" fill="#3d462a" stroke="#1d2410" strokeWidth="1.5" />
      <rect x="6" y="16" width="50" height="12" rx="3" fill="#6b7a3e" stroke="#1d2410" strokeWidth="2" />
      <rect x="4" y="26" width="54" height="10" rx="5" fill="#2b3317" stroke="#1d2410" strokeWidth="2" />
      {[12, 22, 32, 42, 52].map((x) => <circle key={x} cx={x} cy="31" r="3" fill="#8b8f73" />)}
      <path d="M31 9 l1.5 3 3.3.4-2.4 2.3.6 3.3-3-1.6-3 1.6.6-3.3-2.4-2.3 3.3-.4z" fill="#e8d6ad" />
    </svg>
  );
}

export default function MapScreen() {
  const current = S.battle;
  const selected = stages[current];
  const tank = useRef(null);
  const here = coords[mapIndex(Math.min(current, CAMPAIGN_LENGTH - 1))];
  const from = current > 0 ? coords[mapIndex(current - 1)] : null;
  // The campaign moved on since the map was last shown (a battle was just fought).
  const advanced = seenBattle !== null && seenBattle < current;
  const lastLoc = current > 0 ? mapIndex(current - 1) : -1;

  useLayoutEffect(() => {
    seenBattle = current;
    if (reducedMotion()) return;
    if (advanced && from && tank.current) {
      tank.current.animate(
        [
          { left: `${from[0]}%`, top: `${from[1]}%` },
          { left: `${from[0]}%`, top: `${from[1]}%`, offset: 0.25 },
          { left: `${here[0]}%`, top: `${here[1]}%` },
        ],
        { duration: 2200, easing: 'cubic-bezier(.45,0,.3,1)', fill: 'backwards' },
      );
    }
  }, []);

  return (
    <div className="hqscreen">
      <HqBar title="Campaign operations map" />
      <div className="hqmap">
        <div
          className="mapcanvas"
          style={{ backgroundImage: `url('${builtMap}')` }}
        >
          <div className="map-clouds" aria-hidden="true" />
          {coords.map(([x, y], id) => {
            // Locations 0–4 host two operations each; 5–9 host one.
            const first = id < 5 ? id * 2 : id + 5;
            const last = id < 5 ? first + 1 : first;
            const done = S.battle > last;
            const ok = S.battle >= first && S.battle <= last;
            const earned = S.history.slice(first, last + 1).reduce((n, v) => n + v.stars, 0);
            const cls = done ? 'done' : ok ? 'available selected' : 'locked';
            const fresh = advanced && (id === lastLoc ? 'just-cleared' : ok && id !== lastLoc ? 'just-opened' : '');
            return (
              <button
                key={id}
                className={`map-pin ${cls} ${id === 9 ? 'boss' : ''} ${fresh || ''}`}
                style={{ left: `${x}%`, top: `${y}%` }}
                onClick={() => imm('pick', ok ? S.battle : first)}
                disabled={!ok}
                title={`${opNames[id]} · Operations ${first + 1}–${last + 1}`}
              >
                <span className="mission-label">
                  {done
                    ? `✓ ★${earned}`
                    : ok
                      ? `OPERATION ${S.battle + 1}`
                      : `🔒 ${first + 1}${first === last ? '' : '–' + (last + 1)}`}
                </span>
              </button>
            );
          })}
          {current < CAMPAIGN_LENGTH && (
            <div ref={tank} className="map-tank" style={{ left: `${here[0]}%`, top: `${here[1]}%` }}>
              <TankIcon />
            </div>
          )}
          <button className="btn map-back" onClick={() => imm('menu')}>HQ</button>
          <div className="map-note">
            {selected
              ? `${selected.n} · ${selected.d.length} units · ${opNames[mapIndex(current)]}`
              : 'Campaign concluded.'}
          </div>
          <button className="map-go" onClick={() => imm('brief')} disabled={!selected}>
            CONTINUE ▸
          </button>
        </div>
      </div>
    </div>
  );
}
