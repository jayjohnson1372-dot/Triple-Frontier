/* Reprint a front from the resolved battle, using the board's published card artwork. */
const marks = {
  barrage: ['Barrage', 'A barrage struck this front'],
  strike: ['Direct hit', 'A strike landed at this front'],
  guard: ['Hold the line', 'Defenses went up at this front'],
  capture: ['Line changed hands', 'Control of this front changed hands']
};
const escape = value => String(value).replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);

function chooseFront(fronts, outcome, focus) {
  const valid = fronts.slice(0, 3).flatMap((front, lane) =>
    front && Number.isFinite(front.own) && Number.isFinite(front.foe) ? [{...front, lane}] : []);
  const preferred = outcome === 'victory' ? 1 : outcome === 'defeat' ? -1 : 0;
  const matches = valid.filter(front => Math.sign(front.own - front.foe) === preferred);
  return valid.find(front => front.lane === focus) || (matches.length ? matches : valid)
    .sort((a, b) => Math.abs(a.own - a.foe) - Math.abs(b.own - b.foe) || (b.own + b.foe) - (a.own + a.foe))[0];
}

function cardPrints(art) {
  return art.filter(src => typeof src === 'string' && src).slice(0, 2)
    .map(src => `<span class="gz-field-card"><img src="${escape(src)}" alt="" decoding="async"></span>`).join('');
}

function panel({outcome, round, fronts = [], focus, moment, momentRound}) {
  const front = chooseFront(fronts, outcome, focus);
  if (!front) return '';
  const {name, own, foe, ownUnits = [], foeUnits = [], scars = 0, terrain} = front;
  const mark = Object.hasOwn(marks, moment) ? marks[moment] : null;
  const retreat = outcome === 'defeat';
  const anyScars = scars > 0 || (mark && (moment === 'barrage' || moment === 'strike'));
  const time = Number.isInteger(round) && round > 0 ? 'Turn ' + round : 'Final positions';
  const caption = mark ? mark[1] + (Number.isInteger(momentRound) ? ' on turn ' + momentRound : '') + '.' : 'Positions at the close of battle.';
  return `<figure class="gz-field-figure">
    <div class="gz-field-panel${retreat ? ' gz-field-loss' : ''}">
      <img class="gz-field-terrain" src="${escape(terrain)}" alt="" decoding="async">
      <div class="gz-field-title"><small>${time} · Field sketch</small><strong>${escape(name)}</strong></div>
      <div class="gz-field-positions" aria-hidden="true">
        <div class="gz-field-side gz-field-friendly">${cardPrints(ownUnits)}</div>
        ${anyScars ? '<i class="gz-field-scorch"></i>' : ''}
        ${retreat ? '<i class="gz-field-retreat"><i></i></i>' : ''}
        <div class="gz-field-side gz-field-hostile">${cardPrints(foeUnits)}</div>
      </div>
      ${retreat || mark ? `<b class="gz-field-burst">${retreat ? 'Fall back!' : mark[0]}</b>` : ''}
    </div>
    <figcaption><span>${escape(caption)}</span><span>You <b>${own}</b> · Enemy <b>${foe}</b></span></figcaption>
  </figure>`;
}

export default {panel};
