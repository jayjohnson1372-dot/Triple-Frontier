import { paperCue } from '../audio.js';
import { useEffect } from 'react';
import { S, names, total, imm } from '../engine.js';
import HqBar from './HqBar.jsx';

export default function Report() {
  useEffect(() => paperCue(), []);
  const end = S.phase === 'end';
  const won = S.winner === 0;
  const headline = end
    ? S.score[1] >= 3 ? 'CAMPAIGN LOST' : 'CAMPAIGN COMPLETE'
    : won ? 'ALLIED FORCES ADVANCE'
      : S.winner === 1 ? 'FORCES ORDERED TO WITHDRAW' : 'FRONTS REMAIN CONTESTED';
  return (
    <div className="hqscreen">
      <HqBar title="After-action dispatch" />
      <div className="scene">
        <article className="paper newspaper">
          <small>Special field edition · Operation {S.battle}</small>
          <div className="mast">THE FRONTLINE GAZETTE</div>
          <div className="headline">{headline}</div>
          <span className="stamp">{won ? 'VICTORY' : S.winner === 1 ? 'DEFEAT' : 'STALEMATE'}</span>
          <div className="newscols">
            {names.map((n, l) => {
              const a = total(0, l), b = total(1, l);
              return (
                <div key={l}>
                  {n}
                  <b>{a} — {b}</b>
                  {a > b ? 'SECURED' : a < b ? 'LOST' : 'CONTESTED'}
                </div>
              );
            })}
          </div>
          <p>
            Headquarters awards {S.earnedStars} star{S.earnedStars === 1 ? '' : 's'} for secured positions.{' '}
            {S.stars} stars in reserve.
          </p>
          <button className="btn primary" onClick={() => imm(end ? 'new' : 'depot')}>
            {end ? 'Start new campaign' : 'Proceed to Supply Depot'} ▸
          </button>
        </article>
      </div>
    </div>
  );
}
