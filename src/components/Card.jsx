import { A, cardBack } from '../assets.js';
import { D } from '../data.js';

export function CardImage({ id, className = '' }) {
  return (
    <img
      className={`original-card ${className}`}
      src={A[id]}
      alt={D[id].n}
      decoding="async"
      draggable={false}
    />
  );
}

export function Card({ id, className = '', onClick, onContextMenu, disabled }) {
  return (
    <button
      className={`card ${className}`}
      title={`${D[id].n}: ${D[id].a || 'No ability'}`}
      onClick={onClick}
      onContextMenu={onContextMenu}
      disabled={disabled}
    >
      <CardImage id={id} />
    </button>
  );
}

/** The shared card back, for face-down cards. */
export function CardBack() {
  return <img className="card-back" src={cardBack} alt="Face-down card" draggable={false} />;
}
