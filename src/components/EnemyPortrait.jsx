import { enemyTiers } from '../data.js';
import sheet1 from '../assets/img/campaign/enemy-dossiers-1.png';
import sheet2 from '../assets/img/campaign/enemy-dossiers-2.png';
import sheet3 from '../assets/img/campaign/enemy-dossiers-3.png';

const names = enemyTiers.flatMap((tier) => tier.map((enemy) => enemy.n));
const sheets = [sheet1, sheet2, sheet3];

/** Each division has its own illustration within the six-panel dossier sheets. */
export default function EnemyPortrait({ name, className = '' }) {
  const index = Math.max(0, names.indexOf(name)) % (sheets.length * 6);
  const panel = index % 6;
  return <div role="img" aria-label={`${name} illustration`} className={`enemy-portrait ${className}`}
    style={{ backgroundImage: `url(${sheets[Math.floor(index / 6)]})`, backgroundPosition: `${(panel % 3) * 50}% ${Math.floor(panel / 3) * 100}%` }} />;
}
