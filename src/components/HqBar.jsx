import { CAMPAIGN_LENGTH } from '../data.js';
import { S, setOverlay } from '../engine.js';
import { MusicButton, SettingsButton } from './Buttons.jsx';
import Ticker from './Ticker.jsx';

export default function HqBar({ title, stars = S.stars }) {
  return (
    <div className="hqbar">
      <div>
        <small>Allied expeditionary force · restricted</small>
        <br />
        <b>{title}</b>
      </div>
      <div>
        <b className="hq-stars">★ <Ticker value={stars} /></b> &nbsp; · &nbsp; Lives <Ticker value={Math.max(0, 3 - S.score[1])} />/3
        &nbsp; · &nbsp; Operations <Ticker value={S.battle} />/{CAMPAIGN_LENGTH}
      </div>
      <div>
        <button className="btn" onClick={() => setOverlay('guide', true)}>Field guide</button> <MusicButton /> <SettingsButton />
      </div>
    </div>
  );
}
