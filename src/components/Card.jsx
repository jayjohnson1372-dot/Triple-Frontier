import { A, cardBack } from '../assets.js';
import { D } from '../data.js';

export function CardImage({ id, className = '', currentPower }) {
  const changed = Number.isFinite(currentPower) && currentPower !== D[id].p;
  const image = <img className={`original-card ${className}`} src={A[id]} alt={D[id].n}
    decoding="async" draggable={false} />;
  if (!changed) return image;
  return <span className="card-power-art">{image}<span className={`card-power-value ${currentPower > D[id].p ? 'increased' : 'decreased'}`}
    aria-label={`Current power ${currentPower}`} title={`Current power: ${currentPower} (base ${D[id].p})`}>{currentPower}</span></span>;
}

export function Card({ id, className = '', currentPower, onClick, onContextMenu, disabled }) {
  return (
    <button
      className={`card ${className}`}
      title={`${D[id].n}: ${D[id].a || 'No ability'}`}
      onClick={onClick}
      onContextMenu={onContextMenu}
      disabled={disabled}
    >
      <CardImage id={id} currentPower={currentPower} />
    </button>
  );
}

/** The shared card back, for face-down cards. */
export function CardBack() {
  return <img className="card-back" src={cardBack} alt="Face-down card" draggable={false} />;
}
