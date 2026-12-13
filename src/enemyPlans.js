const plans = {
  'Infantry Division': 'Builds infantry formations supported by the General and Drill Sergeant. Mortar-Man can remove exposed Ground units.',
  'Black Watch Division': 'Attacks your hand with discard effects, while Scrapper and Shadow Force reward further disruption.',
  'Quartermaster Division': 'Draws cards and generates Supply, then uses enhanced units and vehicles to build control.',
  'Supply Corps': 'Develops its hand and Supply before committing heavier units; Fox-Trot can amplify a later deployment.',
  'Iron Spear Division': 'Pairs infantry with mobile armor and uses heavy vehicles to contest locations.',
  'Vanguard Division': 'Builds Ground formations around Drill Sergeant, Armored Escort and the General, then brings in reinforcements.',
  'Night Raid Division': 'Forces discards with Flamethrower and Sweeper while Shadow Force and Lone Survivor can benefit from its own discards.',
  'Aerial Division': 'Uses varied Aircraft, card draw and targeted air support to establish flexible formations.',
  'Armored Division': 'Combines infantry and vehicles, with Hell-Cat and Air-Controler to suppress opposing units.',
  'Falcon Squadron': 'Deploys Aircraft quickly and uses Path-Razer to bring more air support into play.',
  'Phoenix Division': 'Uses Search Party and Chief-Captain to trade units for future Supply, then rebuilds with reinforcements.',
  'Air Armada': 'Builds Aircraft formations and uses Path-Razer, Twin-sters and Air-Chieftan for efficient deployment.',
  'Fortress Division': 'Builds armored strongholds, using Outpost with vehicle reveal effects and Air-Controler against Aircraft.',
  'Ghost Army': 'Disrupts both hands and uses Shadow Force, Lone Survivor and Scrapper to turn discards into advantages.',
  'War Machine Division': 'Enhances cards in hand with Arms-Dealers, then deploys reinforced units and uses Fox-Trot for a big follow-up.',
  'Supreme High Command': 'Strengthens Ground formations with the General and Drill Sergeant, then uses elite reinforcements and repeated reveal abilities.',
  'Black Sky Command': 'Establishes Aircraft formations, uses free deployments and discounts, and can finish with War-Blimp or Air-Chieftan.',
  'Iron Citadel': 'Combines heavy armor, Supply Trucks and Air-Controler; Outpost can repeat vehicle reveal abilities.',
};

export const enemyPlan = (enemy) => plans[enemy.n] || enemy.strategy;
