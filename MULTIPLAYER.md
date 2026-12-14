# Triple Frontier online

Jay Johnson's campaign and the online game ship from this repository. The [Cat’N Mice lobby](https://catnmice.com/lobby/lobby.html) opens the corresponding game mode directly on Jay’s GitHub Pages site. The game does not load art, rules or code from Truth.

Online battles use the campaign’s card faces, backs, location sheets, battlefield layout, supply crate and animations. Both players see the same three locations. The Intel menu contains the battle record, sound, full screen and surrender controls.

## Releases

Play [the game](https://jayjohnson1372-dot.github.io/Triple-Frontier/), [ranked multiplayer](https://jayjohnson1372-dot.github.io/Triple-Frontier/?online=1) or open [the deckbuilder](https://jayjohnson1372-dot.github.io/Triple-Frontier/?deckbuilder=1). Both players must open the same release.

Jay's **Deploy game to GitHub Pages** workflow builds and deploys `dist/` from `main` with `VITE_BASE_PATH=/Triple-Frontier/`. The **Triple Frontier checks** workflow runs tests separately. Run it manually for the two-browser Firebase emulator check. Test changes before pushing to `main`. No copying between repositories is needed.

## Card editing

Keep editing the six columns of each row in [src/data.js](src/data.js). A card ID identifies that card in saved decks, so keep it stable. The online library, stat displays, deployment costs, starting power and campaign drafts read those definitions. Both modes use [src/assets.js](src/assets.js) and the same card art mapping. Edit the numbered PNG or its entry in `src/assets/img/wwii-import/card-map.json` for mapped art. Unmapped cards use `src/assets/img/<id>.webp`.

| Change | Work needed |
| --- | --- |
| Name, unit type, supply cost, power or printed wording | Edit the existing row, run `npm test` and push. |
| A different effect or timing | Implement the behavior in [the campaign](src/engine.js) and [the ranked engine](src/multiplayer/engine/index.js). Wording alone has no effect on the rules. Add a test for the interaction. |
| New ID | Add a unique row with its art and effects. Set the optional seventh field for deck value if needed. Run `npm run sync:cards` and publish the updated v2 block before releasing new decks. |
| Deck value | Set the optional seventh field to an integer from 0 to 6. Refresh and publish the rules as for a new ID. Supply cost and deck value are independent. |

[The online catalog](src/multiplayer/engine/catalog.js) adds only Field Bunker and Mortar Shock Troop to the campaign table. Campaign definitions take priority if those IDs are added to the campaign in the future. The catalog also holds starting decks, point values, and explanations. New IDs default to three deck points. Run `npm test` to check actual battle outcomes against the solo engine, all deck prices, starter decks, and online rewards. Add coverage for any new effect that needs a special setup.

A new match uses the current rules. Finish active series before changing game mechanics, card IDs or starter lists. A refresh replays committed orders with the installed version, so balance changes mid-match can affect the replay.

## Prebuilt decks

The lobby reads `DECKS` in [catalog.js](src/multiplayer/engine/catalog.js). Each entry supplies a name, a strategy and an ordered list of 16 card IDs. The `features` table in [online.js](src/multiplayer/client/online.js) chooses the featured card and strategy label. The editor also offers two extra templates under `BUILD_TEMPLATES`.

Changing a description or the featured card only requires a site build. To add a new preset, give it a unique ID, add that ID to `tf2Deck` in the V2 rules and publish the updated list before deploying the game. Update the preset count in the browser and catalog tests. Keep IDs and card order stable for active matches. Public decks use their saved roster and do not need per-deck rule changes.

## Play and saves

- The solo campaign follows Jay's 16 operations, enemy tiers, map and depot. The game saves checkpoints between operations on the current browser. An interrupted battle restarts from its preceding checkpoint.
- Multiplayer has 12 preset decks, seven-turn Duels and first-to-five Campaigns. Between battles both commanders draft one of three cards. Elo changes once at the end of the match or on surrender. Online removals last for that battle.
- A starting deck has 16 cards, at most two copies of a card and a maximum deck value of 36. The editor has the 12 presets plus Reserve Command and Sky Patrol. In the lobby, choose **Prebuilt** for starter strategies or **Public Decks** to search by deck name and equip a published roster. Select **View deck** to see the cards in the equipped deck. Edit your own under **My decks** in the deckbuilder. Seats keep a copy of the selected roster.
- **Classic decks** reads the previous public collection. Choose **Build a copy** and **Publish & equip** to use one in the new game. The original stays intact. Different web origins have separate guest accounts, private drafts and browser saves. Old ratings and active games stay with the original release. The two rulesets cannot play each other.

## Firebase and tests

The app uses anonymous Authentication and Cloud Firestore on Magic Servers. [firestore.threefronts.rules](firestore.threefronts.rules) is a **fragment** inside the shared database's `match /databases/{database}/documents` block. It was published alongside the original rules. For future changes replace only the marked Triple Frontier V2 section of the current rules in the [Firebase console](https://console.firebase.google.com/project/magic-servers-1ca0c/firestore/databases/-default-/rules). Preserve other games and the classic block. The shared rules mirror is in Magic at `game/server-manager/firebase/firestore.rules`.

The two clients replay seeded orders and confirm the result before settlement. Draft orders stay on each device until committed. A player inspecting a seed and the committed orders can reconstruct hidden draws. This is a casual ladder.

Use Node 24, `npm ci`, `npm test` and `npm run build`. For manual local play with Java 21+ and the Firebase CLI, run these commands from this project.

```sh
node scripts/emulator-config.mjs
firebase emulators:start --project demo-triple-frontier --config .emulators/firebase.json --only auth,firestore
```

Run `npm run dev` separately. In two different browser profiles open `http://localhost:5173/?online=1&emulators=1`. These local tests have a separate guest identity and no classic collection. The standalone command `node tests/firestore-emulator.mjs path/to/cloud-firestore-emulator.jar` checks the v2 rules. Pass a second path containing the original rules to test adding v2 to a shared database.
