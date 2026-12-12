import { intelSummary } from '../engine.js';

export default function IntelSummary({ stage }) {
  const { boss, type, strategy, rating, count } = intelSummary(stage);
  return (
    <div className="intel-summary">
      <b>{stage.n}</b> · {boss ? 'Boss / ' : ''}
      {type} · {'★'.repeat(rating)} · {count} cards
      <br />
      {strategy}
    </div>
  );
}
