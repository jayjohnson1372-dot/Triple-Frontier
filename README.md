# Triple Frontier

React + Vite port of the single-file `Triple_Frontier_Field_Intelligence.html`.

See [Multiplayer and publishing](MULTIPLAYER.md) for the ranked lobby, deckbuilder,
shared card editing, campaign checkpoints, Firebase and GitHub Pages.

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static build in dist/
```

## Layout

| Path | What it is |
| --- | --- |
| `src/data.js` | Card table, enemy decks, bosses, map pin coordinates |
| `src/engine.js` | Rules, enemy AI, campaign flow. Holds the mutable game state `S` |
| `src/audio.js` | Soundtrack, ambience loops, synthesized cues, volume settings |
| `src/assets.js` + `src/assets/` | Card art, terrain, map, depot art and audio, extracted from the original |
| `src/App.jsx` | Subscribes to the engine and picks the screen |
| `src/components/` | One component per screen (Menu, MapScreen, Briefing, Board, Report, Depot) plus dialogs |
| `src/styles.css` | The original stylesheet, unchanged |

## How state flows

The engine is the original game logic, nearly line for line. It mutates `S` and calls
`render()`, which bumps a version number. `App` reads that version with
`useSyncExternalStore` and re-renders. Components only read state and call `act(...)` or
`imm(...)` (the original's `data-act` / `data-imm` handlers).

## Animations

Uses [Motion](https://motion.dev) for the hand and the Web Animations API for card flights.

| Effect | Where |
| --- | --- |
| Drawn cards are dealt in from the right, one after another; the hand reflows smoothly | `components/Hand.jsx` |
| Drag a card onto a front to deploy it (lit fronts are valid; drop elsewhere to cancel) | `startPointerDrag` in `Hand.jsx` |
| Played cards fly from the hand (or the drop point) into their slot and land with a bump | `QueuedSlot` in `components/Slots.jsx` |
| Enemy orders are dealt from the enemy hand face down (card back: `assets/img/card-back.svg`) | `EnemyBackSlot`, `BoardSlot` in `Slots.jsx` |
| The reveal resolves one card at a time: face-down cards flip on their turn, the acting card is lit, and a caption on its front says what it did. SKIP finishes the round instantly | `resolve()` in `engine.js`; `ResolveCaption` in `Board.jsx` |
| Power numbers pop green/red when they change; destroyed cards flash and crumple; cards that move fronts fly across | `BoardSlot` in `Slots.jsx`, `leaveBoard` in `fx.js` |
| Screens cut to black and fade in (longer into battle); papers slide onto the desk, the newspaper spins in, then the stamp lands | `.curtain` in `App.jsx`; styles in `fx.css` |
| Battle intro: the operation is announced and each front is lit and named in turn (click to skip) | `BattleIntro` in `Board.jsx` |
| "ROUND n / 7" banner with a burst of radio static at the start of each turn | `RoundBanner` in `Board.jsx`, `radioCue` in `audio.js` |
| Supply, stars, lives, operations and front powers count to new values and flash green/red | `components/Ticker.jsx` (`data-value` holds the real value) |
| End of battle: each front is counted in turn (powers count up, SECURED / LOST / CONTESTED stamped), then the result | `tally` in `Board.jsx` |
| A front shakes and glows when it changes hands; kills get a muzzle flash on the attacker, sparks and smoke | `shake`, `muzzleFlash`, `sparks`, `smoke` in `fx.js` |
| Newspaper: front scores fill in one after another, then the stamp | `fx.css` |
| Campaign map: a tank drives to the next objective, the cleared pin is stamped, the new one pops open; clouds drift | `MapScreen.jsx` |
| Main menu: drifting cloud and smoke, two sweeping searchlights | `Menu.jsx`, `fx.css` |
| Depot: offers are dealt face down and flipped; recruits fly into the roster; reroll sweeps the old offers away | `Depot.jsx`, `flyToTarget` / `sweepAway` in `fx.js` |
| Depot: click (or 1–3) selects a card and shows a detail strip; Enter recruits, R rerolls, right-click inspects | `Depot.jsx` |
| Depot: a recruited crate stays in place, stamped REQUISITIONED; stamp and crate-knock sounds | `Depot.jsx`, `stampCue` / `crateCue` in `audio.js` |
| Depot: army slip (Ground / Aircraft / Armored counts, next enemy type); "Good vs …" ribbon on counter cards | `Depot.jsx` |
| Discharge: the chosen card is stamped DISCHARGED and torn away before removal | `GameModal.jsx` |
| Cards: drop-shadow depth (card-stock edge, contact and ambient shadow), deeper on hover | `fx.css` |
| Army roster: summary (total, type chips, avg. supply, supply-cost curve), sections by type, copy badges and stacked card edges for duplicates, NEW tag on this visit's recruit; Esc / backdrop closes | `GameModal.jsx` (`ArmySummary`, `DeckGrid`) |
| Card view: card beside a stat panel (type, supply, power, ability, copies owned); from the roster, ‹ › and arrow keys step through the army | `GameModal.jsx` (`CardView`) |
| Sound: synthesized wind and radio static on the menu, map, briefing and report; typewriter briefing; paper rustle on documents | `audio.js` (`hq` volume), `Typewriter.jsx` |
| Resolution speed (Fast / Normal / Slow) in Settings | `src/prefs.js` |
| Shared helpers: flights, flips, bumps | `src/fx.js`, styles in `src/fx.css` |

Board slots sit inside fronts that clip their contents, so flights are done with a copy of
the card on a fixed layer above the page (FLIP): the real slot hides until the copy lands.
Every unit has a stable `u` id, used as its React key, so each slot animates once when its
unit arrives. The engine records which enemy cards were face down at reveal in `S.flips`.

Resolution pacing lives in the engine (`STEP_MS`): each entry of the reveal queue (`S.res`)
runs exactly as before, followed by a pause, with `S.active` describing the current step for
the UI. Choices (`S.pending`) still stop the sequence. Card rules and random draws are
unchanged: a seeded bot plays identical games in the original and the port. Sound effects use
their own random source so they never shift the game's.

All effects respect the system "reduce motion" setting.
