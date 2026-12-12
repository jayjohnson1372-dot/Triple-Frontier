import { CAMPAIGN_LENGTH } from '../data.js';
import { S } from '../engine.js';
import { MusicButton, SettingsButton } from './Buttons.jsx';
import Ticker from './Ticker.jsx';

export default function HqBar({ title }) {
  return (
    <div className="hqbar">
      <div>
        <small>Allied expeditionary force · restricted</small>
        <br />
        <b>{title}</b>
      </div>
      <div>
        <b>★ <Ticker value={S.stars} /></b> &nbsp; · &nbsp; Lives <Ticker value={Math.max(0, 3 - S.score[1])} />/3
        &nbsp; · &nbsp; Operations <Ticker value={S.battle} />/{CAMPAIGN_LENGTH}
      </div>
      <div>
        <MusicButton /> <SettingsButton />
      </div>
    </div>
  );
}
