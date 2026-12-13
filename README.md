# emberfall-tactics

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/iamyours/emberfall-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/iamyours/emberfall-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Emberfall Tactics** — a complete turn-based tactics game in the browser. Command four heroes (Oath Knight, Reed Ranger, Ember Mage, Dawn Cleric) on an 11×8 grid against ash husks, cinder spitters, pale wraiths, basalt brutes and the Ashen Warlord across four hand-built missions: the Ashen Ford, the Reedwood Ambush, the Sunken Causeway, and the Warlord's Pyre.

- **Speed-based turn order** shown at all times; every unit moves, then attacks, uses a skill, or waits. Undo your move before you commit.
- **Readable tactics**: blue move tiles with path preview, red-ringed targets, a battle forecast (hit %, damage band, cover/flanking/high-ground modifiers, counterattack) before every strike, and dashed **enemy intent lines** showing who each enemy is hunting.
- **Terrain that matters**: reedwood cover (-20% to be hit), high ground (+10% hit, +1 damage, +1 ranged range), shallow fords and deep water, basalt rocks, and ember cracks that burn whoever stands on them.
- **Skills with cooldowns**: Shield Slam (stun), Piercing Shot (ignores cover), Fireball (area blast), Mend (heal). Poison, stun, crits, flanking, counterattacks, and a boss who cleaves everyone beside him and enrages below half health.
- **Campaign**: heroes grow stronger each mission (+2 HP, +1 damage), star ratings (win / no hero down / within par rounds) saved between visits, mission select, combat log, synthesized WebAudio sound with mute, full keyboard play (arrows + Enter, Q skill, Space wait, U undo, M mute).
- Zero dependencies, zero network requests, all art and sound generated in code. Source is split by job (`data` / `engine` / `art` / `audio` / `main`), and `node tools-simulate.mjs` plays both squads with the game's own AI across 120 seeds per mission to prove every map resolves and stays winnable.

## Run it

```sh
node serve.ts
# then open http://localhost:8080/
```

Or serve `game/` with any static HTTP server and open `game/index.html` in desktop Chrome. To rebuild the hand-in dossier: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=957a5crk&utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
