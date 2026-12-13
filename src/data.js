// Static game data, ported verbatim from the original build.
// Row format: [id, name, type (G=Ground, F=Aircraft, A=Armored), cost, power, ability text]
export const rows=[["infantry", "Infantry", "G", 1, 2, ""], ["mortar", "Mortar-Man", "G", 3, 2, "When revealed, Destroy the lowest Power enemy Ground Unit here."], ["special", "Marine", "G", 3, 3, "When revealed, You may move this Unit to another location."], ["medic", "Field Medic", "G", 2, 0, "If a friendly Ground Unit here would be destroyed, return it to your hand."], ["scout", "Scout", "G", 1, 1, "Each round, reveal a random card from the enemy's hand."], ["engineer", "Field Engineer", "G", 1, 1, "When revealed, Discard a card and draw 2."], ["officer", "Officer", "G", 1, 3, ""], ["rifle", "Rifle-Man", "G", 2, 4, ""], ["drill", "Drill Sergeant", "G", 3, 2, "When you play a friendly Ground Unit here, it gains +1 Power."], ["planner", "Battle Planner", "G", 2, 1, "Whenever a Ground Unit is destroyed here, draw a card."], ["commander", "General", "G", 4, 0, "Friendly Ground Units here get +2 Power."], ["machine", "Machine Gunner", "G", 2, 2, "+1 Power for each friendly Infantry here."], ["anti", "Anti-Tank Team", "G", 3, 3, "+3 Power if an enemy Armored Unit is here."], ["artillery", "Artillery Crew", "G", 5, 2, "+2 Power for each enemy Ground Unit here."], ["gas", "Gas-Man", "G", 3, 2, "All other Ground Units here get -1 Power."], ["mad", "Mad-Gunner", "G", 3, 2, "+2 Power for each friendly Armored Unit here."], ["coms", "Coms-Officer", "G", 3, 2, "When you play a friendly Aircraft Unit here, it gains +2 Power."], ["sniper", "Sniper", "G", 2, 1, "When revealed, Destroy an enemy Ground Unit here with 2 or less Power."], ["rescue", "Rescue Team", "G", 5, 3, "When revealed, Return a friendly Ground Unit from your discard to this location."], ["reinforce", "Reinforcements", "G", 3, 2, "When revealed, Draw 3 cards and discard 1."], ["para", "Para-Trooper", "G", 2, 3, "When revealed, Move this Unit to an adjacent location."], ["saboteur", "Saboteur", "G", 2, -3, "When revealed, Move this Unit to the enemy's side of this location."], ["dummy", "Dummy Company", "G", 0, 0, "When revealed, If the enemy played a Unit here this turn, destroy this Unit and draw 2 cards."], ["veteran", "Veteran", "G", 3, 4, "When revealed, Draw a card."], ["flamethrower", "Flamethrower", "G", 2, 2, "When revealed, The enemy discards a card."], ["footman", "Footmen", "G", 2, 3, "When revealed, Draw a card."], ["mine", "Demo Crew", "G", 2, 2, "When revealed, If an enemy Armored Unit was played here this turn, destroy it."], ["turret", "Turret Gunner", "G", 4, 3, "When revealed, Destroy an enemy Aircraft Unit with power 4 or less here."], ["commando", "Commando", "G", 3, 3, "When revealed, Remove a Unit from your hand or discard from your deck."], ["recon", "Recon Plane", "F", 1, 1, "When revealed, Draw 1 card."], ["skirmisher", "Skirmisher", "F", 0, 0, "When revealed, Remove this Unit and another unit in your hand or discard from your deck."], ["scanner", "Spy Plane", "F", 2, 2, "Enemy Armored Units are played face up here."], ["junker", "Junker", "F", 5, 4, "When revealed, Put up to 2 Ground Units of cost 3 or less from your hand here."], ["bugger", "Bugger", "F", 3, 1, "When revealed, Put an Aircraft Unit from your deck into your hand."], ["dive", "Dive Bomber", "F", 5, 3, "When revealed, Destroy an enemy Armored Unit with the lowest power here."], ["supplyplane", "Supply Carrier", "F", 3, 3, "When revealed, Draw a card and gain +1 Supply next turn."], ["fighter", "Fighter Pilot", "F", 3, 3, "When revealed, Destroy an enemy Aircraft Unit of cost 3 or less here."], ["gladiator", "Gladiator", "F", 4, 5, "When revealed, If an enemy Aircraft Unit was played here this turn, double Gladiators Power."], ["carpet", "Carpet Bomber", "F", 5, 3, "When revealed, Destroy each enemy Ground Unit with 2 or less power here."], ["grumman", "Grumman", "F", 6, 4, "When revealed, Return each enemy Ground Unit played here this turn to the enemy's hand."], ["escort", "Escort", "F", 2, 2, "+2 Power for each friendly Aircraft Unit here."], ["support", "Bulldog", "F", 4, 6, "Can't be destroyed by Ground or Armored Units."], ["firefly", "FireFly", "F", 0, 2, ""], ["hawker", "Hawker", "F", 2, 4, ""], ["huntsman", "Huntsman", "F", 3, 4, "+1 Power for each enemy Armored Unit here."], ["pacifier", "Pacifier", "F", 1, 2, "The first friendly Unit you play here next turn gets +1 Power."], ["warblimp", "War-Blimp", "F", 7, 9, "Friendly Aircraft Units here get +2 Power."], ["interceptor", "Interceptor", "F", 3, 3, "+3 Power if an enemy Aircraft Unit is here."], ["deployer", "Deployer", "F", 2, 0, "When revealed, Draw a card, then put a Ground Unit of cost 4 or less from your hand here."], ["foxtrot", "Fox-Trot", "F", 5, 2, "When revealed, Next turn, double the Power of the first Ground or Aircraft Unit you play here."], ["bombadier", "Bombadier", "F", 7, 4, "When revealed, Friendly Ground Units here get +2 Power."], ["tank", "Heavy Tank", "A", 5, 8, ""], ["light", "Light Tank", "A", 4, 6, ""], ["truck", "Supply Truck", "A", 3, 0, "Gain +1 Supply each round."], ["armescort", "Armored Escort", "A", 3, 3, "Friendly Infantry and Rifle-Men here get +1 Power."], ["dingo", "Dingo", "A", 2, 3, "At the end of the battle, you may move this Unit to another location."], ["jeep", "Jeep", "A", 3, 3, "+2 Power if a friendly Ground Unit is here."], ["flak", "Air-Controler", "A", 3, 2, "Enemy Aircraft Units here get -2 Power. (This cannot reduce it below 0)"], ["rocket", "Whiz-Bang", "A", 4, 2, "Add +3 Power to each of the other locations."], ["siege", "Siege-Tank", "A", 4, 3, "+1 Power for each empty enemy slot here."], ["goliath", "Goliath", "A", 6, 9, "Friendly Armored Units here get +2 Power."], ["repellant", "Repellant", "A", 2, 2, "When an enemy Aircraft Unit is played here, the enemy discards a card."], ["scrapper", "Scrapper", "A", 1, 1, "Whenever the enemy discards a card, draw a card."], ["abrahm", "Abrahm", "A", 3, 7, "Can't be played at a location with friendly Ground Units. Friendly Ground Units can't be played here."], ["outpost", "Outpost", "A", 5, 0, "Retrigger reveal abilities of newly played friendly Armored Units here."], ["transport", "Transport", "A", 2, 1, "When revealed, Move up to 2 Ground Units from this location to another one."], ["fracker", "Fracker", "A", 0, 0, "When revealed, The enemy discards a card."], ["incindiary", "Incindiary Truck", "A", 2, 2, "When revealed, Destroy each Ground Unit here with the lowest Power."], ["rover", "Rover", "A", 3, 1, "When revealed, Draw 2 cards and gain +1 Supply next turn."], ["bulldozer", "Bull-Dozer", "A", 4, 4, "When revealed, Draw 2 cards."], ["harley", "Harley", "A", 1, 1, "When revealed, +2 Power if a friendly Ground Unit was played here this turn."], ["hellcat", "Hell-Cat", "A", 4, 2, "When revealed, Enemy Units here get -1 Power."], ["panzer", "Panzer", "A", 4, 5, "When revealed, Discard a card, then destroy an enemy unit here with power equal to that card's cost."], ["sherman", "Sherman", "A", 6, 4, "When revealed, Destroy an enemy Ground Unit here with 3 or more Power."], ["cruiser", "Cruiser", "A", 4, 2, "When revealed, Draw 3 cards."], ["sweeper", "Sweeper", "A", 4, 2, "When revealed, The enemy discards 2 cards."],
  ["fieldcommander", "Commander", "G", 6, 8, "When revealed, Retrigger all the reveal abilities of friendly Ground Units here."],
  ["chief", "Chief-Captain", "G", 4, 2, "When revealed, Destroy each friendly Unit here and gain +1 Supply next turn for each unit destroyed."],
  ["armsdealer", "Arms-Dealer", "G", 2, 3, "When revealed, Each Unit in your hand gets +1 Power."],
  ["airstriker", "Air Striker", "G", 4, 2, "When revealed, Destroy an enemy Ground Unit here."],
  ["squadleader", "Squad Leader", "G", 2, 6, "-1 Power for each card in your hand."],
  ["valor", "Man of Valor", "G", 4, 5, "+3 Power if this unit is alone on your side of this location."],
  ["agitator", "Agitator", "G", 4, 1, "At the end of each turn, double this units Power."],
  ["searchparty", "Search Party", "G", 2, 1, "When this unit is destroyed, draw a card and get +3 Supplies next turn."],
  ["survivor", "Lone Survivor", "G", 4, 5, "When this unit is discarded, put it into play."],
  ["shadow", "Shadow Force", "G", 2, 2, "When this unit is discarded, the enemy discards 2 cards."],
  ["basterds", "Basterds", "G", 3, 6, "At the end of each turn, discard a card."],
  ["easycompany", "Easy Company", "G", 5, 9, ""],
  ["littleman", "Little-Man", "F", 1, 2, "When revealed, The enemy discards a card."],
  ["twinster", "Twin-sters", "F", 4, 4, "When revealed, Put a copy of this Unit here."],
  ["pathrazer", "Path-Razer", "F", 4, 4, "When revealed, Put an Aircraft Unit of cost 4 or less from your hand into play here."],
  ["dogfighter", "Dog Fighter", "F", 1, 2, "When revealed, Destroy an enemy Aircraft Unit of cost 2 or less here. If you do, this unit is destroyed."],
  ["salvado", "Salvado", "F", 5, 4, "When revealed, Steal an enemy Aircraft Unit here with Power less than this units."],
  ["raptor", "Raptor-27", "F", 2, 2, "+1 Power for each unused Supply this battle."],
  ["airchief", "Air-Chieftan", "F", 8, 6, "This Unit costs 2 less for each friendly Aircraft Unit here."],
  ["presser", "Presser", "A", 1, 2, "When revealed, +2 Power if the enemy did not play a unit here this turn."],
];

/** Card definitions keyed by id: { id, n, t, c, p, a } */
export const D = {};
rows.forEach(([id, n, t, c, p, a]) => (D[id] = { id, n, t, c, p, a }));

export const TYPE_NAMES = { G: 'Ground', F: 'Aircraft', A: 'Armored' };

export const STARTER_DECK = [...Array(5).fill('infantry'), 'recon', 'recon', 'tank', 'commander', 'jeep', 'rifle', 'rifle', 'escort', 'machine', 'mortar', 'veteran'];
export const BASE_RECRUITS = new Set(['infantry', 'recon', 'tank', 'commander', 'jeep', 'rifle', 'escort', 'machine', 'mortar', 'veteran']);

export const CAMPAIGN_LENGTH = 16;

export const modifiers=[{t:"G",p:1,n:"Ground units +1 Power"},{t:"A",p:-2,n:"Armored units −2 Power"},{t:"F",p:1,n:"Aircraft units +1 Power"},{t:"G",p:-1,n:"Ground units −1 Power"},{t:"A",p:1,n:"Armored units +1 Power"},{t:"F",p:-1,n:"Aircraft units −1 Power"}];

// Independently constructed and simulation-balanced campaign decks.
const deck = (n, cards, strategy) => ({ n, d: cards.split(' '), strategy });
export const enemyTiers = [
 [
  deck("Infantry Division", "infantry infantry infantry infantry scout recon medic rifle machine commander drill veteran mortar tank", "Ground formations and field support."),
  deck("Black Watch Division", "infantry infantry officer engineer recon littleman scrapper fracker flamethrower shadow basterds panzer sweeper tank", "Discard pressure and battlefield disruption."),
  deck("Quartermaster Division", "infantry infantry officer recon recon presser engineer armsdealer footman supplyplane truck rover bulldozer tank", "Card draw, reliable supply and logistics."),
  deck("Supply Corps", "infantry infantry recon recon officer armsdealer footman supplyplane truck rover light cruiser tank foxtrot", "Hand improvements and supply generation."),
  deck("Iron Spear Division", "infantry infantry harley harley recon jeep mad supplyplane light light hellcat tank sherman goliath", "Mobile vehicles and mechanized support."),
 ],
 [
  deck("Vanguard Division", "infantry infantry infantry officer recon rifle rifle machine flamethrower drill armescort veteran commander easycompany junker fieldcommander", "Coordinated infantry and battlefield support."),
  deck("Night Raid Division", "fracker infantry infantry littleman littleman scrapper engineer flamethrower flamethrower shadow basterds survivor sweeper sweeper easycompany fieldcommander", "Discard pressure and self-discard combinations."),
  deck("Aerial Division", "scout infantry engineer recon recon pacifier pacifier fighter escort dive hawker supplyplane tank jeep bugger salvado", "Flexible aircraft and tactical reinforcement."),
  deck("Armored Division", "infantry infantry infantry engineer recon harley medic scout jeep hellcat light dingo tank artillery flak supplyplane", "Mechanized formations and anti-air support."),
  deck("Falcon Squadron", "pacifier infantry infantry recon recon pacifier fighter escort dive hawker bugger supplyplane pathrazer tank carpet salvado", "Aircraft formations and rapid reinforcement."),
 ],
 [
  deck("Phoenix Division", "infantry infantry officer recon recon engineer rifle searchparty searchparty armsdealer rifle easycompany chief rescue easycompany tank junker fieldcommander", "Sacrifice, recovery and resilient ground forces."),
  deck("Air Armada", "flak infantry infantry recon recon pacifier fighter dive escort hawker coms dogfighter twinster pathrazer salvado tank warblimp airchief", "Aircraft formations and discounted air power."),
  deck("Fortress Division", "infantry infantry presser presser recon jeep jeep truck mad flak light hellcat hellcat rocket outpost tank sherman goliath", "Armored strongholds and anti-air defenses."),
  deck("Ghost Army", "fracker infantry infantry littleman littleman scrapper scrapper engineer flamethrower flamethrower shadow shadow basterds survivor survivor sweeper sweeper fieldcommander", "Disrupt hands and exploit discarded units."),
  deck("War Machine Division", "infantry infantry recon recon officer armsdealer armsdealer armsdealer deployer truck supplyplane raptor cruiser easycompany easycompany foxtrot grumman fieldcommander", "Industrial supply and enhanced units."),
 ],
 [
  deck("Supreme High Command", "infantry infantry infantry officer recon recon armsdealer armsdealer rifle flamethrower drill armescort commander agitator easycompany easycompany junker fieldcommander fieldcommander bombadier", "Combined arms and elite ground formations."),
  deck("Black Sky Command", "flak firefly infantry infantry recon recon pacifier fighter dive escort hawker hawker coms dogfighter twinster pathrazer tank carpet warblimp airchief", "Aircraft formations and tactical air power."),
  deck("Iron Citadel", "infantry infantry presser presser recon jeep jeep truck truck mad light light hellcat hellcat flak outpost tank sherman rocket goliath", "Armored strongholds and combined anti-air defenses."),
 ],
];

export const opNames=['Woodland Outpost','Muddy Crossroads','Supply Depot','River Bridge','Ruined Village','Rail Junction','Alpine Pass','Bunker Line','Enemy Airfield','High Command'];

/** Map pin positions (percent of map canvas) for each of the 10 map locations. */
export const coords=[[12,68],[20.8,63],[29.7,58],[37.7,49],[47,50],[56.5,45],[64,34],[72,29],[80.5,24],[91.5,18]];

/** Campaign operation index -> map location index. */
export const mapIndex = (i) => (i < 12 ? Math.floor(i / 2) : i - 6);
