import { CardImage } from '../components/Card.jsx';
import { D } from '../data.js';
import { CARDS } from './engine/catalog.js';
import bunker from './assets/bunker.webp';
import shockmortar from './assets/shockmortar.webp';

const additions = { bunker, shockmortar };

// The campaign renders its own cards, including all future artwork changes.
export function BattleCard({ id, currentPower }) {
  if (D[id]) return <CardImage id={id} currentPower={currentPower} />;
  const d = CARDS[id];
  const image = <img className="original-card" src={additions[id]} alt={d.n} decoding="async" draggable={false} />;
  if (!Number.isFinite(currentPower) || currentPower === d.p) return image;
  return <span className="card-power-art">{image}
    <span className={'card-power-value ' + (currentPower > d.p ? 'increased' : 'decreased')}
      aria-label={'Current power ' + currentPower}>{currentPower}</span>
  </span>;
}
