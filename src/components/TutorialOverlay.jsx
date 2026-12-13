import Star from './Star.jsx';
import { useEffect, useState } from 'react';
import { setOverlay } from '../engine.js';
import { CardImage } from './Card.jsx';
import trainingArt from '../assets/img/campaign/training-gritty.png';

const pages = [
  { label: 'CAMPAIGN', title: 'Advance to High Command', text: 'Win battles, recruit units between operations, and build your force for the final encounter.', art: 'scene' },
  { label: 'UNIT CARDS', title: 'Read the card', text: 'Supply cost is at the top left, Power at the top right, and the unit type is printed below the artwork. Read each ability before deployment.', art: 'card' },
  { label: 'FIELD ORDERS', title: 'Hold two fronts', text: 'At the end of round 7, control at least two of the three locations to win. Your hand limit is seven cards after a round resolves.', art: 'fronts' },
];
export default function TutorialOverlay() {
  const [page, setPage] = useState(0);
  const close = () => setOverlay('tutorial', false);
  useEffect(() => { document.querySelector('.tutorial-dialog button')?.focus(); }, []);
  const item = pages[page];
  return <div className="modal tutorial-modal" onClick={(e) => e.target === e.currentTarget && close()}>
    <article className="dialog dossier tutorial-dialog" role="dialog" aria-modal="true" aria-label="Field manual">
      <div className="tutorial-header"><span>FIELD MANUAL</span><button className="tutorial-close" onClick={close} aria-label="Close tutorial">✕</button></div>
      <div className="tutorial-content" key={page}><div className="tutorial-visual">{item.art === 'scene' ? <img className="tutorial-scene" src={trainingArt} alt="Allied command planning an operation" /> : item.art === 'card' ? <div className="tutorial-card-example"><CardImage id="infantry" /></div> : <div className="tutorial-fronts"><span><Star /><small>SECURED</small></span><span><Star /><small>SECURED</small></span><span>—<small>CONTESTED</small></span></div>}</div><div className="tutorial-copy"><small>{item.label}</small><h2>{item.title}</h2><p>{item.text}</p></div></div>
      <div className="tutorial-footer"><button className="btn" onClick={close}>Close</button><span>PAGE {page + 1} / {pages.length}</span><div>{page > 0 && <button className="btn" onClick={() => setPage(page - 1)}>◂ Back</button>} <button className="btn primary" onClick={() => page === pages.length - 1 ? close() : setPage(page + 1)}>{page === pages.length - 1 ? 'Done ▸' : 'Next ▸'}</button></div></div>
    </article>
  </div>;
}
