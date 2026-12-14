/* Both commanders follow the same regional route, even after reconnecting. */
const regions = [
  {
    name: 'Woodland Outpost', slug: 'woodland-outpost',
    victory: ['Pennant rises above the pines', 'The watch changed hands at the log gate this morning. A signalman climbed above the tree line to send word that the forest road was open.'],
    defeat: ['Last patrol quits the timber line', 'The sentries came down the pine road carrying the field telephone between them. Behind them the checkpoint barrier stood upright for the last time.'],
    draw: ['Two watches keep the forest road', 'Signal lamps answered from opposite ends of the timber road at dusk. Neither patrol could claim the outpost.']
  },
  {
    name: 'Muddy Crossroads', slug: 'muddy-crossroads',
    victory: ['First convoy clears the fork', 'A driver leaned from his cab to turn the battered fingerpost back toward the front. By noon the first supply column had taken the open road.'],
    defeat: ['Convoy turns back at the fork', 'The last lorry sank to its axles beside the fingerpost. Its crew walked back through the ruts while the crossroads passed out of friendly hands.'],
    draw: ['Traffic stops at the crossroads', 'Motor pools on both approaches kept their engines warm all afternoon. No convoy made the turn.']
  },
  {
    name: 'Supply Depot', slug: 'supply-depot',
    victory: ['Depot doors swing open', 'Porters rolled the first crates onto the loading ramp before the quartermaster could finish his count. Deliveries from the captured stores are under way.'],
    defeat: ['Depot shutters come down', 'A few broken packing cases lay outside the freight shed after the rear guard left. The stores beyond the siding are in enemy hands.'],
    draw: ['Stores wait on the siding', 'A freight wagon stood between the lines with its seals intact. Neither quartermaster has signed for the load.']
  },
  {
    name: 'River Bridge', slug: 'river-bridge',
    victory: ['Dispatch rider first across', 'A motorcycle rattled over the steel span just after first light. Engineers at the far abutment waved the waiting column forward.'],
    defeat: ['Rear guard leaves the span', 'Rain blurred the riverbank as the last boots came off the bridge. The far approach has fallen and traffic has been called back.'],
    draw: ['A river still divides the lines', 'Lookouts on the two banks can see one another through the bridge girders. The span remains closed to traffic.']
  },
  {
    name: 'Ruined Village', slug: 'ruined-village',
    victory: ['Bells heard in the market square', 'Residents emerged beneath the chipped belfry to greet the incoming patrol. For the first time in days the square was busy with people on foot.'],
    defeat: ['Village takes the western road', 'A handcart rattled across the square as the last families followed the retreating column. The broken clock above the market still read noon.'],
    draw: ['Square stands between two lines', 'The market stalls stayed empty beneath the belfry. Patrols hold opposite streets and neither has possession of the square.']
  },
  {
    name: 'Rail Junction', slug: 'rail-junction',
    victory: ['Junction signals clear at last', 'A pointsman swung his lantern and a locomotive answered with a long whistle. The junction is carrying friendly freight again.'],
    defeat: ['Last train leaves the junction', 'The yard fell quiet after the final wagons rolled west. A signal arm still points down over the empty departure track.'],
    draw: ['Signals hold at danger', 'Switch crews have left the levers where they stood. The important junction remains between the two commands.']
  },
  {
    name: 'Alpine Pass', slug: 'alpine-pass',
    victory: ['Patrols meet on the summit', 'Two climbing parties shook hands at the crest with the valley still under cloud. The pass is open to the column waiting below.'],
    defeat: ['Column descends from the pass', 'The mountain party came down in single file as mist closed over the saddle. Its commander reported the high road lost.'],
    draw: ['Summit hidden, pass disputed', 'Each side holds a shoulder of the mountain. Dispatch runners returned before dark with no claim on the saddle.']
  },
  {
    name: 'Bunker Line', slug: 'bunker-line',
    victory: ['Concrete line changes hands', 'The first patrol at the bunker entrance waved the following company through. By evening the concrete shelters were sheltering a new garrison.'],
    defeat: ['Bunker doors stand empty', 'Sand blew through the open embrasure after the garrison pulled back. The next roll call was taken behind the dunes.'],
    draw: ['Opposing posts hold the dunes', 'Lookouts stayed at their slits along the concrete line. Neither side could report a break in the belt of posts.']
  },
  {
    name: 'Enemy Airfield', slug: 'enemy-airfield',
    victory: ['Ground crew welcomes first landing', 'A mechanic ran out to guide the first friendly propeller plane onto the apron. The captured strip is receiving aircraft.'],
    defeat: ['Flight line falls silent', 'A damaged aircraft stood outside the hangar after the ground crews withdrew. The station has struck the strip from its landing list.'],
    draw: ['No clearance at the airfield', 'The hangar lights stayed out and the runway remained empty. Neither tower could promise a safe landing.']
  },
  {
    name: 'High Command', slug: 'high-command',
    victory: ['Dispatch reaches headquarters steps', 'A rider carried the victory dispatch up the broad stone steps. Inside, the operations clerk marked the command post as secured.'],
    defeat: ['Headquarters shutters drawn', 'The last messenger came down the steps with the dispatch pouch under his coat. Loose papers drifted across the entrance after the staff withdrew.'],
    draw: ['Decision waits at headquarters', 'Messengers crossed the square twice before nightfall. Neither returned with a decision from the fighting around the command post.']
  }
];
const labels = {victory:'Victory', defeat:'Defeat', draw:'Stalemate'};
const escape = value => String(value).replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]);

function rankedRegion(roomCode, battle) {
  // A room keeps one route across reloads, including series extended by draws.
  let start = 0;
  for (const letter of roomCode) start = (start * 31 + letter.charCodeAt(0)) % regions.length;
  return regions[(start + battle - 1) % regions.length];
}
function edition({region, outcome, battleOutcome = outcome, issue, final = false, surrender = false,
                  summary, figures, fronts = [], battlePanel = ''}) {
  const story = region[battleOutcome];
  const heading = surrender ? (outcome === 'victory' ? 'Opposing command surrenders' : 'Command orders surrender')
    : final ? (outcome === 'draw' ? 'Campaign ends in stalemate' : 'Campaign ends in ' + labels[outcome].toLowerCase())
    : story[0];
  const text = surrender ? 'The field wire carried word of a concession. Headquarters closed the campaign ledger on receipt of the order.' : story[1];
  const plate = outcome === 'draw' ? new URL('../../assets/img/bridge.webp', import.meta.url).href
    : new URL(`../assets/gazette/${region.slug}-${outcome}.webp`, import.meta.url).href;
  const caption = outcome === 'draw' ? 'From the map room · A river crossing on the three-front battlefield.'
    : (surrender || battleOutcome !== outcome ? 'From the picture archive' : 'Our artist in the field') + ' · ' + region.name + '.';
  return `<article class="gazette" data-outcome="${outcome}" aria-label="The Frontline Gazette">
    <div class="gz-mast">The Frontline Gazette</div>
    <div class="gz-folio"><span>Western edition</span><strong>${final ? 'Campaign final' : 'Field dispatch'}</strong><span>${escape(issue)}</span></div>
    <div class="gz-lead"><span class="gz-verdict">${labels[outcome]}</span><h2>${escape(heading)}</h2></div>
    <div class="gz-columns"><div class="gz-story"><figure><img src="${escape(plate)}" alt="${escape(outcome === 'draw' ? 'Painted view of a river bridge' : region[outcome][0] + ' at ' + region.name)}"><figcaption>${escape(caption)}</figcaption></figure>
    ${final && !surrender ? '<h3>' + escape(story[0]) + '</h3>' : ''}
    <p><strong class="gz-dateline">${escape(region.name)} — </strong>${escape(text)}</p>${battlePanel}</div>
    <aside class="gz-ledger"><h3>From the field wire</h3><p>${escape(summary)}</p>
    <dl>${figures.map(([name,value]) => '<div><dt>' + escape(name) + '</dt><dd>' + escape(value) + '</dd></div>').join('')}</dl>
    ${fronts.length ? `<h3>Front returns</h3><table><thead><tr><th scope="col">Front</th><th scope="col">You</th><th scope="col">Foe</th></tr></thead>
      <tbody>${fronts.map(([name,own,foe]) => `<tr><th scope="row">${escape(name)}</th><td>${escape(own)}</td><td>${escape(foe)}</td></tr>`).join('')}</tbody></table>` : ''}</aside></div>
  </article>`;
}
export default {regions, rankedRegion, edition};
