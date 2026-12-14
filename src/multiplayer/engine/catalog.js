import { D as campaignCards, rows } from '../../data.js';

// Only the two multiplayer additions need separate definitions. Use the same
// ID, name, stats and ability text as the campaign for every shared card.
const multiplayerCards = {
  bunker: {
    id: 'bunker', n: 'Field Bunker', t: 'A', c: 3, p: 2,
    a: 'When revealed, choose any number of friendly Ground Units here. Remove them and add their combined current Power to this Bunker.',
  },
  shockmortar: {
    id: 'shockmortar', n: 'Mortar Shock Troop', t: 'G', c: 3, p: 2,
    a: 'When revealed, the enemy cannot deploy units here next turn.',
  },
};

// A seventh field on a row can set its deck price. The original six fields
// retain their campaign meanings. Run npm run sync:cards for rules changes.
const pricing = {
  infantry: [0, "Straightforward power with no ability."],
  mortar: [3, "Guaranteed removal when the front has a ground target."],
  special: [1, "A one-time move gives modest flexibility."],
  medic: [2, "Can save several troops, but they must be played again."],
  scout: [0, "Reveals information without changing either side’s cards or power."],
  engineer: [1, "Improves hand selection while giving up a card."],
  officer: [0, "Straightforward power with no ability."],
  rifle: [0, "Straightforward power with no ability."],
  drill: [2, "Repeated boosts add up as more ground units arrive."],
  planner: [1, "Extra draws depend on ground units being destroyed here."],
  commander: [5, "A lasting bonus can strengthen an entire ground formation."],
  machine: [0, "Needs friendly Infantry at this front for a small bonus."],
  anti: [1, "One modest bonus that requires opposing armor."],
  artillery: [3, "Its power scales with every opposing ground unit here."],
  gas: [2, "Weakens a whole front but also hits friendly ground units."],
  mad: [1, "Needs friendly armor at this front to gain power."],
  coms: [2, "Repeated boosts reward building an air formation."],
  sniper: [1, "Can remove one enemy, limited to low-power ground units."],
  rescue: [3, "Returning a discarded troop puts an extra unit directly into play."],
  reinforce: [4, "Drawing three gives immediate choice and a net hand gain."],
  para: [1, "One short move with a limited destination."],
  saboteur: [3, "Clogs an enemy slot and lowers the opponent’s score."],
  dummy: [2, "Free hand refill, conditional on guessing the enemy’s front."],
  veteran: [2, "Replaces itself with a draw when played."],
  flamethrower: [3, "Immediately takes a card out of the opponent’s hand."],
  footman: [2, "Replaces itself with a draw when played."],
  mine: [0, "Removal requires predicting opposing armor at this exact front."],
  turret: [2, "Removal is limited to a low-power aircraft at this front."],
  commando: [0, "Removes one of your own cards from hand or discard."],
  recon: [2, "A cheap deployment that replaces itself with a draw."],
  skirmisher: [1, "Leaves the front and removes one of your cards for zero supply."],
  scanner: [1, "Reveals deployments but only for enemy armor at this front."],
  junker: [5, "Can deploy two extra troops without paying their supply costs."],
  bugger: [1, "Finds an aircraft but uses the deployment to put it in hand."],
  dive: [4, "Removes opposing armor without a power ceiling."],
  supplyplane: [4, "Replaces itself and accelerates next turn’s supply."],
  fighter: [2, "Removes one aircraft, limited by its supply cost."],
  gladiator: [3, "Doubling power is substantial but requires predicting an aircraft."],
  carpet: [4, "Can remove multiple enemy ground units in one reveal."],
  grumman: [4, "Can undo several enemy deployments in a single turn."],
  escort: [3, "Gains power from every friendly aircraft at its front."],
  support: [3, "Protection keeps its high power on the front against two unit types."],
  firefly: [1, "No ability, with a small premium for free battlefield deployment."],
  hawker: [0, "Straightforward power with no ability."],
  huntsman: [2, "A conditional bonus that can scale across several opposing vehicles."],
  pacifier: [1, "One small boost that requires a follow-up at the same front."],
  warblimp: [6, "A lasting bonus strengthens present and future aircraft together."],
  interceptor: [1, "One modest bonus that requires opposing aircraft."],
  deployer: [6, "Draws a card and can put another unit straight into play for free."],
  foxtrot: [3, "Can double a strong follow-up but needs the right next play."],
  bombadier: [3, "Can boost several troops at once, limited to those already here."],
  tank: [1, "No ability. Large printed power carries a small premium."],
  light: [0, "Straightforward power with no ability."],
  truck: [5, "Repeatable supply acceleration can fund stronger turns all battle."],
  armescort: [1, "Buffs just two named units at its own front."],
  dingo: [3, "Can shift power after seeing how the battle developed."],
  jeep: [1, "One modest bonus for having a friendly ground unit here."],
  flak: [3, "Can weaken several aircraft for as long as they contest this front."],
  rocket: [5, "Adds power to two other fronts without occupying slots there."],
  siege: [2, "Strong early pressure falls as the enemy fills its slots."],
  goliath: [6, "A lasting bonus strengthens present and future armor together."],
  repellant: [2, "Can force repeated discards, but only against aircraft played here."],
  scrapper: [1, "Draws repeatedly only if another effect makes the foe discard."],
  abrahm: [2, "Efficient power, offset by blocking friendly ground deployments."],
  outpost: [3, "Can repeat powerful reveals but needs follow-up armor at this front."],
  transport: [2, "Can reposition two troops together to swing another front."],
  fracker: [5, "Immediate enemy discard with zero supply spent."],
  incindiary: [2, "Can remove several tied units but also hits friendly troops."],
  rover: [5, "Two draws plus extra supply combine hand and tempo advantages."],
  bulldozer: [3, "Two immediate draws leave the player ahead on cards."],
  harley: [0, "A small bonus only when a friendly troop arrives the same turn."],
  hellcat: [2, "Can reduce several enemy units together at one front."],
  panzer: [3, "Removal can be strong but costs a discard and needs a power match."],
  sherman: [4, "Removes a stronger enemy ground unit without an upper power limit."],
  cruiser: [4, "Three immediate draws provide a large hand advantage."],
  sweeper: [4, "Two immediate discards can strip several opposing options."],
  bunker: [2, "Combines existing power and opens slots, but needs friendly troops."],
  shockmortar: [6, "Denies a whole front to every opposing deployment next turn."],
  fieldcommander: [6, "Can repeat several friendly reveal abilities with a single deployment."],
  chief: [1, "Trades friendly units for extra supply next turn. Pair with Search Party."],
  armsdealer: [4, "Strengthens your entire hand, rewarding an early deployment."],
  airstriker: [4, "Removes a ground unit of your choice with no power limit."],
  squadleader: [1, "Offers strong power for two supply if you can empty your hand."],
  valor: [1, "The bonus lasts only while this unit holds the front alone."],
  agitator: [5, "Repeated doubling rewards early deployment and other power boosts."],
  searchparty: [3, "Provides a draw and a burst of supply, but only when destroyed."],
  survivor: [3, "Can enter play for free if you find a way to discard it."],
  shadow: [3, "Forces two enemy discards, but requires a discard of your own."],
  basterds: [1, "High power for the cost, at the risk of losing cards every turn."],
  easycompany: [1, "Nine printed power for five supply with no special ability."],
  littleman: [4, "Forces an immediate enemy discard for only one supply."],
  twinster: [3, "Fills a second open slot with a copy at no extra supply cost."],
  pathrazer: [5, "Can bring another aircraft into play for free from your hand."],
  dogfighter: [1, "Trades itself for a low-cost enemy aircraft at this front."],
  salvado: [5, "Can take an opposing aircraft and add its power to your own side."],
  raptor: [3, "Turns unspent supply into power across the whole battle."],
  airchief: [3, "Can cost as little as zero supply with enough friendly aircraft here."],
  presser: [1, "A cheap power boost if you predict an uncontested deployment."],
};

const definitions = { ...campaignCards };
for (const [id, card] of Object.entries(multiplayerCards)) {
  if (!Object.hasOwn(definitions, id)) definitions[id] = card;
}

const overrides = new Map(rows.filter(row => row[6] != null).map(row => [row[0],row[6]]));
export const CARDS = Object.fromEntries(Object.entries(definitions).map(([id, card]) => {
  const [price, explanation] = Object.hasOwn(pricing,id) ? pricing[id] :
    [3, 'Standard deck value for a new recruit.'];
  const deckValue = overrides.get(id) ?? price;
  const valueReason = overrides.has(id) ? 'Deck value set by the card designer.' : explanation;
  return [id, { ...card, deckValue, valueReason }];
}));

// Existing room histories use these IDs and depend on stable roster order.
export const DECKS = [
  {
    id: 'vanguard', name: 'Vanguard Infantry',
    description: "Build a ground formation around Drill Sergeant and General. Garrison Field Bunker with the troops you choose.",
    cards: 'infantry infantry officer rifle medic machine drill commander rifle escort artillery anti footman reinforce bunker truck'.split(' '),
  },
  {
    id: 'airwing', name: 'Expeditionary Air Wing',
    description: "Contest the skies with cheap aircraft, then bring in heavy support. Deployer and Coms-Officer link the air wing to the ground.",
    cards: 'infantry firefly recon coms escort hawker pacifier fighter gladiator deployer warblimp bombadier support bugger interceptor officer'.split(' '),
  },
  {
    id: 'armored', name: 'Armored Spearhead',
    description: "Use scouts and low-cost vehicles to establish a foothold. Outpost repeats the reveal abilities of your heavy armor.",
    cards: 'infantry scout armescort jeep light tank mad goliath outpost panzer sherman harley fracker rover bulldozer firefly'.split(' '),
  },
  {
    id: 'raiders', name: 'Frontier Raiders',
    description: "Shift troops between fronts and disrupt enemy plans. Dingo can reposition just before the final score.",
    cards: 'infantry rifle special para saboteur dingo transport junker gas commando skirmisher flamethrower veteran grumman hawker firefly'.split(' '),
  },
  {
    id: 'siege', name: 'Siege Engineers',
    description: "Deny a front with the Mortar Shock Troop. Indirect fire, aircraft removal and fortifications shape the remaining lanes.",
    cards: 'infantry rifle engineer mortar shockmortar bunker rocket siege mine incindiary flak turret dive carpet dummy light'.split(' '),
  },
  {
    id: 'signals', name: 'Signals Command',
    description: "Turn reconnaissance and discard into extra cards. Plan the decisive deployment around Spy Plane and Fox-Trot.",
    cards: 'infantry planner scrapper scanner repellant sweeper supplyplane foxtrot abrahm rescue hellcat cruiser sweeper recon huntsman sniper'.split(' '),
  },
  {
    id: 'aftershock', name: 'Aftershock Battalion',
    description: "Leave a slot beside Air Striker and Mortar-Man. Send in the Commander to repeat their reveals.",
    cards: 'fieldcommander officer engineer scout infantry presser rifle sniper footman veteran mortar airstriker armsdealer flamethrower turret fieldcommander'.split(' '),
  },
  {
    id: 'blackwatch', name: 'Black Watch',
    description: "Discard Lone Survivor to deploy it free or Shadow Force to force two enemy discards. Play Squad Leader as your hand empties.",
    cards: 'shadow shadow survivor survivor basterds basterds squadleader engineer engineer officer scrapper littleman panzer sniper reinforce rescue'.split(' '),
  },
  {
    id: 'salvage', name: 'Salvage Corps',
    description: "Deploy Chief-Captain where Search Party is waiting. Spend the supply windfall on heavy reinforcements next turn.",
    cards: 'chief chief searchparty searchparty planner dummy recon officer presser harley incindiary rescue easycompany tank goliath sherman'.split(' '),
  },
  {
    id: 'highflight', name: 'Cloudbreak Squadron',
    description: "Launch Twin-sters to cut the cost of Air-Chieftan. Keep a slot open for Salvado to capture an enemy aircraft.",
    cards: 'airchief airchief twinster twinster pathrazer dogfighter hawker hawker interceptor salvado recon firefly firefly pacifier escort coms'.split(' '),
  },
  {
    id: 'windfall', name: 'Windfall Convoy',
    description: "Bring in Supply Trucks and Rover. Let unused supply power Raptor-27 or spend it on heavy armor at a second front.",
    cards: 'raptor truck truck rover supplyplane tank officer hawker presser scout firefly firefly jeep light abrahm rocket'.split(' '),
  },
  {
    id: 'ironclad', name: 'Ironclad Guard',
    description: "Use Arms-Dealer to boost Agitator before deployment. Let it double each turn while Man of Valor holds another front alone.",
    cards: 'agitator commander armsdealer armsdealer drill bunker medic recon pacifier presser scout valor officer transport dingo easycompany'.split(' '),
  },
];

// Templates are editable starting points. Only a published roster is sent to
// the room, so these new IDs never have to be treated as server-side presets.
export const BUILD_TEMPLATES = [
  ...DECKS,
  {
    id: 'reserves', name: 'Reserve Command',
    cards: 'infantry officer engineer rifle fieldcommander chief armsdealer airstriker squadleader valor agitator searchparty survivor shadow basterds easycompany'.split(' '),
  },
  {
    id: 'skypatrol', name: 'Sky Patrol',
    cards: 'infantry scout recon firefly hawker escort fighter support littleman twinster pathrazer dogfighter salvado raptor airchief presser'.split(' '),
  },
];

export const DECK_SIZE = 16;
export const DECK_BUDGET = 36;
export const MAX_COPIES = 2;

// Replay still needs to recognize historical snapshots made before limits
// changed. Apply construction limits only when publishing or choosing a deck.
export function validDeckCards(cards) {
  if (!Array.isArray(cards) || cards.length !== DECK_SIZE) return false;
  for (const id of cards) {
    if (typeof id !== 'string' || !Object.hasOwn(CARDS, id)) return false;
  }
  return true;
}

export function deckTotals(cards) {
  const counts = new Map();
  let value = 0;
  for (const id of cards) {
    counts.set(id, (counts.get(id) || 0) + 1);
    value += CARDS[id].deckValue;
  }
  return { counts, value };
}

export function customDeckProblem(cards) {
  if (!validDeckCards(cards)) return `Choose ${DECK_SIZE} cards from the collection.`;
  const { counts, value } = deckTotals(cards);
  for (const [id, n] of counts) {
    if (n > MAX_COPIES) {
      const excess = n - MAX_COPIES;
      return `Remove ${excess} extra ${excess === 1 ? 'copy' : 'copies'} of ${CARDS[id].n}.`;
    }
  }
  if (value > DECK_BUDGET) {
    return `Reduce deck value by ${value - DECK_BUDGET} to fit the ${DECK_BUDGET}-point budget.`;
  }
  return '';
}

export default {
  CARDS, DECKS, BUILD_TEMPLATES, DECK_SIZE, DECK_BUDGET, MAX_COPIES,
  validDeckCards, deckTotals, customDeckProblem,
};
