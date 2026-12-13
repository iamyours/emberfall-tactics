// Bot simulation for Emberfall Tactics: the same chooseAction brain plays
// both squads through every mission across many seeds, proving each map
// resolves (no soft-locks), heroes can win, and rounds stay snappy.
// Run: node tools-simulate.mjs
import { createBattle, activeUnit, advanceTurn, runAiActivation, starsFor } from './game/src/engine.js';
import { MISSIONS } from './game/src/data.js';

let failures = 0;
for (let m = 0; m < MISSIONS.length; m++) {
  let wins = 0, losses = 0, rounds = 0, stars = 0, maxRounds = 0;
  const N = 120;
  for (let seed = 1; seed <= N; seed++) {
    let s = seed * 7919 + m * 104729;
    const rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const state = createBattle(m, rng);
    let guard = 0;
    while (!state.over && guard++ < 4000) {
      const unit = activeUnit(state);
      if (!unit || !unit.alive) { advanceTurn(state); continue; }
      runAiActivation(state, unit);
      if (!state.over) advanceTurn(state);
    }
    if (!state.over) { failures++; console.log(`  !! mission ${m + 1} seed ${seed} never resolved`); continue; }
    if (state.over === 'victory') wins++; else losses++;
    rounds += state.round;
    maxRounds = Math.max(maxRounds, state.round);
    stars += starsFor(state);
  }
  console.log(
    `${MISSIONS[m].name}: hero-bot wins ${wins}/${N} (${Math.round(wins / N * 100)}%), ` +
    `avg rounds ${(rounds / N).toFixed(1)} (par ${MISSIONS[m].par}, max ${maxRounds}), avg stars ${(stars / N).toFixed(2)}`);
}
console.log(failures ? `FAIL: ${failures} unresolved battles` : 'OK: every simulated battle resolved.');
process.exit(failures ? 1 : 0);
