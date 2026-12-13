// Emberfall Tactics — pure battle logic. No DOM: the UI animates the
// event list each action returns, and tools-simulate.mjs plays whole
// battles through these same functions to prove every mission resolves.
import { COLS, ROWS, TERRAIN, HEROES, ENEMIES, MISSIONS } from './data.js';

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const key = (x, y) => x + ',' + y;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

let nextId = 1;
function makeUnit(def, side, x, y, level) {
  const bonusHp = level * 2;
  const bonusDmg = side === 'hero' ? level : 0;
  return {
    id: nextId++, defId: def.id || def.kind, name: def.name, title: def.title || '',
    kind: def.kind, side, x, y,
    maxHp: def.hp + bonusHp, hp: def.hp + bonusHp,
    dmg: def.dmg + bonusDmg, move: def.move, range: def.range, speed: def.speed,
    color: def.color, accent: def.accent, big: !!def.big, boss: !!def.boss,
    poison: !!def.poison, skill: def.skill || null, blurb: def.blurb || '',
    cd: 0, stunned: false, poisonTurns: 0, alive: true, acted: false, moved: false,
  };
}

export function createBattle(missionIdx, rng, level = missionIdx) {
  const m = MISSIONS[missionIdx];
  const units = [];
  for (const [id, x, y] of m.heroes) units.push(makeUnit(HEROES.find(h => h.id === id), 'hero', x, y, level));
  for (const [kind, x, y] of m.enemies) units.push(makeUnit({ ...ENEMIES[kind], id: kind }, 'enemy', x, y, missionIdx));
  const state = {
    missionIdx, mission: m, map: m.map, units, rng,
    round: 1, order: [], turnIdx: 0, over: null, log: [],
    kills: 0, heroesDown: 0, damageDealt: 0,
  };
  startRound(state);
  return state;
}

export function terrainAt(state, x, y) {
  return TERRAIN[state.map[y][x]] || TERRAIN['.'];
}
export function unitAt(state, x, y) {
  return state.units.find(u => u.alive && u.x === x && u.y === y) || null;
}
export function activeUnit(state) {
  return state.units.find(u => u.id === state.order[state.turnIdx]) || null;
}

function startRound(state) {
  state.order = state.units
    .filter(u => u.alive)
    .sort((a, b) => b.speed - a.speed || (a.side === b.side ? a.id - b.id : a.side === 'hero' ? -1 : 1))
    .map(u => u.id);
  state.turnIdx = 0;
  for (const u of state.units) { u.acted = false; u.moved = false; }
}

// Dijkstra over terrain costs; occupied tiles block (allies may be passed
// through but not stopped on, enemies block entirely).
export function moveRange(state, unit) {
  const best = new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, prev: null }]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBounds(x, y)) continue;
      const t = terrainAt(state, x, y);
      if (t.blocked) continue;
      const occ = unitAt(state, x, y);
      if (occ && occ.side !== unit.side) continue;
      const cost = cur.cost + t.cost;
      if (cost > unit.move) continue;
      const k = key(x, y);
      if (!best.has(k) || cost < best.get(k).cost) {
        best.set(k, { x, y, cost, prev: key(cur.x, cur.y) });
        queue.push({ x, y, cost });
      }
    }
  }
  const stops = new Map();
  for (const [k, v] of best) {
    const occ = unitAt(state, v.x, v.y);
    if (!occ || occ.id === unit.id) stops.set(k, v);
  }
  return stops;
}

export function pathTo(range, x, y) {
  const path = [];
  let k = key(x, y);
  while (k) {
    const node = range.get(k);
    if (!node) return path.reverse();
    path.push({ x: node.x, y: node.y });
    k = node.prev;
  }
  return path.reverse();
}

export function effectiveRange(state, unit) {
  const hill = terrainAt(state, unit.x, unit.y).hill;
  return unit.range + (hill && unit.range > 1 ? 1 : 0);
}

export function targetsInRange(state, unit, range, fromX = unit.x, fromY = unit.y, side = null) {
  const want = side || (unit.side === 'hero' ? 'enemy' : 'hero');
  return state.units.filter(u => u.alive && u.side === want &&
    Math.abs(u.x - fromX) + Math.abs(u.y - fromY) <= range &&
    Math.abs(u.x - fromX) + Math.abs(u.y - fromY) >= 1);
}

// Combat forecast: hit chance, damage band, and the counter if any.
export function forecast(state, attacker, defender, opts = {}) {
  const aTile = terrainAt(state, attacker.x, attacker.y);
  const dTile = terrainAt(state, defender.x, defender.y);
  let hit = 88;
  if (!opts.ignoreCover) hit -= dTile.cover;
  if (aTile.hill) hit += 10;
  // Flanking: an ally of the attacker beside the defender.
  const flanked = state.units.some(u => u.alive && u.side === attacker.side &&
    u.id !== attacker.id && dist(u, defender) === 1);
  if (flanked) hit += 10;
  hit = Math.max(45, Math.min(100, hit));
  let dmg = attacker.dmg + (opts.bonusDmg || 0) + (aTile.hill ? 1 : 0);
  if (attacker.boss && attacker.hp <= attacker.maxHp / 2) dmg += 3; // enrage
  const counterRange = effectiveRange(state, defender);
  const canCounter = !opts.noCounter && defender.alive && !defender.stunned &&
    dist(attacker, defender) <= counterRange && dist(attacker, defender) >= 1;
  return {
    hit, dmgMin: Math.max(1, dmg - 1), dmgMax: dmg + 1, flanked,
    cover: opts.ignoreCover ? 0 : dTile.cover,
    counter: canCounter ? {
      hit: Math.max(45, Math.min(100, 88 - aTile.cover)),
      dmgMin: Math.max(1, Math.ceil(defender.dmg / 2) - 1),
      dmgMax: Math.ceil(defender.dmg / 2) + 1,
    } : null,
  };
}

function applyDamage(state, target, amount, events, source) {
  target.hp -= amount;
  if (source && source.side === 'hero' && target.side === 'enemy') state.damageDealt += amount;
  if (target.hp <= 0 && target.alive) {
    target.hp = 0;
    target.alive = false;
    events.push({ type: 'death', id: target.id, x: target.x, y: target.y, name: target.name });
    if (target.side === 'enemy') state.kills++;
    else state.heroesDown++;
    state.log.push(`${target.name} falls!`);
  }
}

function strike(state, attacker, defender, events, opts = {}) {
  const f = forecast(state, attacker, defender, opts);
  const roll = state.rng() * 100;
  const hit = roll < f.hit;
  const crit = hit && state.rng() < 0.12;
  let dmg = 0;
  if (hit) {
    dmg = f.dmgMin + Math.floor(state.rng() * (f.dmgMax - f.dmgMin + 1));
    if (crit) dmg = Math.round(dmg * 1.6);
    if (opts.stun) defender.stunned = true;
    if (attacker.poison && !opts.noPoison) defender.poisonTurns = Math.max(defender.poisonTurns, 2);
  }
  events.push({
    type: 'attack', attackerId: attacker.id, defenderId: defender.id,
    hit, crit, dmg, x: defender.x, y: defender.y,
    skill: opts.skillName || null, stun: !!(hit && opts.stun),
    poison: !!(hit && attacker.poison && !opts.noPoison),
  });
  state.log.push(hit
    ? `${attacker.name} hits ${defender.name} for ${dmg}${crit ? ' — CRIT!' : ''}`
    : `${attacker.name} misses ${defender.name}.`);
  if (hit) applyDamage(state, defender, dmg, events, attacker);
  return { hit, dmg };
}

export function doMove(state, unit, x, y) {
  const range = moveRange(state, unit);
  const path = pathTo(range, x, y);
  unit.x = x; unit.y = y; unit.moved = true;
  return [{ type: 'move', id: unit.id, path }];
}

export function doAttack(state, unit, target) {
  const events = [];
  const wasAlive = target.alive;
  strike(state, unit, target, events);
  // Counterattack at half strength if the defender stands and can reach.
  if (wasAlive && target.alive && !target.stunned) {
    const f = forecast(state, unit, target);
    if (f.counter) {
      const roll = state.rng() * 100;
      const hit = roll < f.counter.hit;
      const dmg = hit ? f.counter.dmgMin + Math.floor(state.rng() * (f.counter.dmgMax - f.counter.dmgMin + 1)) : 0;
      events.push({ type: 'counter', attackerId: target.id, defenderId: unit.id, hit, dmg, x: unit.x, y: unit.y });
      if (hit) {
        state.log.push(`${target.name} counters for ${dmg}.`);
        applyDamage(state, unit, dmg, events, target);
      }
    }
  }
  // Warlord cleave: everyone else beside him takes a glancing blow.
  if (unit.boss) {
    for (const u of state.units.filter(u => u.alive && u.side !== unit.side && dist(u, unit) === 1 && u.id !== target.id)) {
      events.push({ type: 'cleave', attackerId: unit.id, defenderId: u.id, hit: true, dmg: 5, x: u.x, y: u.y });
      applyDamage(state, u, 5, events, unit);
    }
  }
  unit.acted = true;
  checkOver(state, events);
  return events;
}

export function skillTargets(state, unit) {
  if (!unit.skill || unit.cd > 0) return [];
  if (unit.defId === 'mira') {
    return state.units.filter(u => u.alive && u.side === 'hero' && u.hp < u.maxHp && dist(u, unit) <= unit.skill.range);
  }
  if (unit.defId === 'sol') return null; // tile-targeted
  return targetsInRange(state, unit, unit.skill.range);
}

export function doSkill(state, unit, target) {
  const events = [];
  unit.cd = unit.skill.cd;
  unit.acted = true;
  if (unit.defId === 'bram') {
    strike(state, unit, target, events, { bonusDmg: 2, stun: true, skillName: 'Shield Slam' });
  } else if (unit.defId === 'wren') {
    strike(state, unit, target, events, { bonusDmg: 2, ignoreCover: true, skillName: 'Piercing Shot' });
  } else if (unit.defId === 'mira') {
    const healed = Math.min(10, target.maxHp - target.hp);
    target.hp += healed;
    events.push({ type: 'heal', id: target.id, amount: healed, x: target.x, y: target.y, fromId: unit.id });
    state.log.push(`Mira mends ${target.name} for ${healed}.`);
  } else if (unit.defId === 'sol') {
    // target is a tile {x, y}; blast it and its neighbours, allies warded.
    const tiles = [{ x: target.x, y: target.y },
      { x: target.x + 1, y: target.y }, { x: target.x - 1, y: target.y },
      { x: target.x, y: target.y + 1 }, { x: target.x, y: target.y - 1 }]
      .filter(t => inBounds(t.x, t.y));
    events.push({ type: 'fireball', fromId: unit.id, x: target.x, y: target.y, tiles });
    for (const t of tiles) {
      const u = unitAt(state, t.x, t.y);
      if (u && u.side === 'enemy') {
        const dmg = 6 + Math.floor(state.rng() * 3);
        events.push({ type: 'blast', defenderId: u.id, hit: true, dmg, x: u.x, y: u.y });
        applyDamage(state, u, dmg, events, unit);
      }
    }
    state.log.push('Sol hurls a fireball!');
  }
  checkOver(state, events);
  return events;
}

function checkOver(state, events) {
  if (state.over) return;
  const heroes = state.units.some(u => u.alive && u.side === 'hero');
  const enemies = state.units.some(u => u.alive && u.side === 'enemy');
  if (!enemies) state.over = 'victory';
  else if (!heroes) state.over = 'defeat';
  if (state.over) events.push({ type: 'over', result: state.over });
}

// Advance to the next living unit; returns events (poison, ember, stun
// skips, new round). The caller loops while the active unit is an enemy
// or was skipped.
export function advanceTurn(state) {
  const events = [];
  if (state.over) return events;
  for (let guard = 0; guard < 64; guard++) {
    state.turnIdx++;
    if (state.turnIdx >= state.order.length) {
      state.round++;
      startRound(state);
      events.push({ type: 'round', round: state.round });
      state.log.push(`— Round ${state.round} —`);
    }
    const unit = activeUnit(state);
    if (!unit || !unit.alive) continue;
    if (unit.cd > 0) unit.cd--;
    // Start-of-turn damage: poison, then ember cracks.
    if (unit.poisonTurns > 0) {
      unit.poisonTurns--;
      events.push({ type: 'poison', id: unit.id, dmg: 2, x: unit.x, y: unit.y });
      applyDamage(state, unit, 2, events, null);
      if (!unit.alive) { checkOver(state, events); if (state.over) return events; continue; }
    }
    if (terrainAt(state, unit.x, unit.y).ember) {
      events.push({ type: 'ember', id: unit.id, dmg: 2, x: unit.x, y: unit.y });
      applyDamage(state, unit, 2, events, null);
      if (!unit.alive) { checkOver(state, events); if (state.over) return events; continue; }
    }
    if (unit.stunned) {
      unit.stunned = false;
      events.push({ type: 'stunskip', id: unit.id, x: unit.x, y: unit.y });
      state.log.push(`${unit.name} is stunned and loses the turn.`);
      continue;
    }
    return events;
  }
  return events;
}

// Who each enemy is most likely to go for — shown as intent lines so the
// player can plan around it. Same scoring the AI uses for target choice.
export function enemyIntent(state) {
  const intent = new Map();
  for (const e of state.units.filter(u => u.alive && u.side === 'enemy')) {
    let best = null, bestScore = -Infinity;
    for (const h of state.units.filter(u => u.alive && u.side === 'hero')) {
      const score = -dist(e, h) * 2 - h.hp * 0.4 + (h.hp <= e.dmg ? 12 : 0);
      if (score > bestScore) { bestScore = score; best = h; }
    }
    if (best) intent.set(e.id, best.id);
  }
  return intent;
}

// Generic activation brain, used for enemies and for the hero bot in
// simulation: pick the (tile, action) with the best expected value.
export function chooseAction(state, unit) {
  const range = moveRange(state, unit);
  const foes = state.units.filter(u => u.alive && u.side !== unit.side);
  const allies = state.units.filter(u => u.alive && u.side === unit.side);
  let best = null;

  const consider = (score, plan) => {
    if (!best || score > best.score) best = { score, ...plan };
  };

  for (const tile of range.values()) {
    const t = terrainAt(state, tile.x, tile.y);
    let base = (t.cover ? 2.2 : 0) + (t.hill && unit.range > 1 ? 2 : 0) - (t.ember ? 4 : 0);
    // Exposure: foes who could reach this tile next turn.
    for (const f of foes) {
      if (Math.abs(f.x - tile.x) + Math.abs(f.y - tile.y) <= f.move + f.range) base -= 0.55;
    }
    const reach = unit.range + (t.hill && unit.range > 1 ? 1 : 0);
    for (const foe of foes) {
      const d = Math.abs(foe.x - tile.x) + Math.abs(foe.y - tile.y);
      if (d >= 1 && d <= reach) {
        const saved = { x: unit.x, y: unit.y };
        unit.x = tile.x; unit.y = tile.y;
        const f = forecast(state, unit, foe);
        unit.x = saved.x; unit.y = saved.y;
        const expected = (f.hit / 100) * (f.dmgMin + f.dmgMax) / 2;
        let score = base + expected * 2.4 + (foe.hp <= f.dmgMax ? 14 : 0) - foe.hp * 0.12;
        if (f.counter) score -= (f.counter.hit / 100) * (f.counter.dmgMin + f.counter.dmgMax) / 2 * 0.9;
        if (unit.boss) {
          score += allies.length ? 0 : 0;
          score += foes.filter(o => Math.abs(o.x - tile.x) + Math.abs(o.y - tile.y) === 1).length * 5;
        }
        consider(score, { moveTo: tile, attackId: foe.id });
      }
    }
    // Skills from this tile.
    if (unit.skill && unit.cd === 0) {
      if (unit.defId === 'mira') {
        for (const a of allies) {
          const d = Math.abs(a.x - tile.x) + Math.abs(a.y - tile.y);
          if (d <= unit.skill.range && a.hp < a.maxHp - 3) {
            consider(base + Math.min(10, a.maxHp - a.hp) * 2.6, { moveTo: tile, skillTargetId: a.id });
          }
        }
      } else if (unit.defId === 'sol') {
        for (const foe of foes) {
          const d = Math.abs(foe.x - tile.x) + Math.abs(foe.y - tile.y);
          if (d >= 1 && d <= unit.skill.range) {
            const caught = foes.filter(o => Math.abs(o.x - foe.x) + Math.abs(o.y - foe.y) <= 1);
            consider(base + caught.length * 15 + (foe.hp <= 8 ? 10 : 0),
              { moveTo: tile, skillTile: { x: foe.x, y: foe.y } });
          }
        }
      } else {
        for (const foe of foes) {
          const d = Math.abs(foe.x - tile.x) + Math.abs(foe.y - tile.y);
          if (d >= 1 && d <= unit.skill.range) {
            const stunValue = unit.defId === 'bram' ? 7 : 0;
            consider(base + (unit.dmg + 2) * 2.4 + stunValue + (foe.hp <= unit.dmg + 3 ? 14 : 0) - foe.hp * 0.12,
              { moveTo: tile, skillTargetId: foe.id });
          }
        }
      }
    }
    // No attack from here: close the distance to the nearest foe.
    const nearest = Math.min(...foes.map(f => Math.abs(f.x - tile.x) + Math.abs(f.y - tile.y)));
    consider(base - nearest * 1.6, { moveTo: tile });
  }
  return best;
}

export function runAiActivation(state, unit) {
  const events = [];
  const plan = chooseAction(state, unit);
  if (!plan) { unit.acted = true; return events; }
  if (plan.moveTo && (plan.moveTo.x !== unit.x || plan.moveTo.y !== unit.y)) {
    events.push(...doMove(state, unit, plan.moveTo.x, plan.moveTo.y));
  }
  if (state.over) return events;
  if (plan.attackId) {
    const target = state.units.find(u => u.id === plan.attackId);
    if (target && target.alive) events.push(...doAttack(state, unit, target));
  } else if (plan.skillTargetId) {
    const target = state.units.find(u => u.id === plan.skillTargetId);
    if (target && target.alive) events.push(...doSkill(state, unit, target));
  } else if (plan.skillTile) {
    events.push(...doSkill(state, unit, plan.skillTile));
  } else {
    unit.acted = true;
    events.push({ type: 'wait', id: unit.id });
  }
  return events;
}

export function starsFor(state) {
  if (state.over !== 'victory') return 0;
  let stars = 1;
  if (state.heroesDown === 0) stars++;
  if (state.round <= state.mission.par) stars++;
  return stars;
}
