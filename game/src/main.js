// Emberfall Tactics — canvas UI, input, animation and mission flow.
// Battle rules live in engine.js; this file only presents them.
import {
  createBattle, activeUnit, advanceTurn, moveRange, pathTo, doMove, doAttack,
  doSkill, runAiActivation, forecast, effectiveRange, targetsInRange,
  skillTargets, enemyIntent, terrainAt, unitAt, starsFor, makeRng, key,
} from './engine.js';
import { COLS, ROWS, MISSIONS, TERRAIN } from './data.js';
import { drawTile, drawUnit, roundRect, hash } from './art.js';
import { sfx, unlockAudio, setMuted, isMuted } from './audio.js';

const W = 1280, H = 900;
const TILE = 76;
const BX = 36, BY = 118;              // board origin
const PX = 896, PW = 348;             // right panel
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const seedParam = Number(params.get('seed')) || 7;

// --- persistent progress -------------------------------------------------
const store = {
  get(k, fallback) { try { const v = localStorage.getItem('emberfall-' + k); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
  set(k, v) { try { localStorage.setItem('emberfall-' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
let starsEarned = store.get('stars', [0, 0, 0, 0]);
if (!Array.isArray(starsEarned)) starsEarned = [0, 0, 0, 0];
setMuted(store.get('muted', false));

// --- game state ------------------------------------------------------------
let state = null;
let mode = 'move';           // move | act | skill | anim | over | menu
let range = new Map();       // current move range
let hover = null;            // {x, y} tile under pointer / keyboard cursor
let inspectId = null;        // unit shown in the panel
let preMove = null;          // {x, y} for undo
let animQueue = [];
let anim = null;             // current animation step
let floaters = [];
let particles = [];
let projectiles = [];
let shake = 0;
let toast = null;            // {text, until}
let banner = null;           // {text, sub, until}
let overlay = null;          // 'missions' | 'victory' | 'defeat' | null
let overlayAt = 0;
let buttons = [];
let renderPos = new Map();   // unitId -> {x, y} in tile coords (animated)
let hurtFlash = new Map();
let intent = new Map();
let time = 0;
let lastTs = 0;
let enemyTimer = 0;

function announce(text) { if (statusEl) statusEl.textContent = text; }
function showToast(text, seconds = 2.2) { toast = { text, until: time + seconds }; }
function showBanner(text, sub = '', seconds = 1.6) { banner = { text, sub, until: time + seconds }; }

function startMission(idx, seed = (Date.now() % 100000) + idx * 131) {
  state = createBattle(idx, makeRng(seed));
  renderPos = new Map(state.units.map(u => [u.id, { x: u.x, y: u.y }]));
  floaters = []; particles = []; projectiles = [];
  animQueue = []; anim = null; overlay = null; preMove = null;
  intent = enemyIntent(state);
  showBanner(state.mission.name, state.mission.objective, 2.6);
  announce(`${state.mission.name}. ${state.mission.objective}`);
  beginActivation([]);
}

function active() { return activeUnit(state); }

function beginActivation(events) {
  const unit = active();
  if (!state.over && (!unit || !unit.alive)) { beginActivation(advanceTurn(state)); return; }
  if (unit) inspectId = unit.id;
  intent = enemyIntent(state);
  const settle = () => {
    if (state.over) { finishBattle(); return; }
    if (unit.side === 'enemy') {
      mode = 'anim';
      enemyTimer = 0.55;
    } else {
      mode = 'move';
      preMove = null;
      range = moveRange(state, unit);
      announce(`${unit.name}'s turn. Click a blue tile to move, or a red-ringed enemy to attack.`);
    }
  };
  if (events.length) { mode = 'anim'; playEvents(events, settle); }
  else settle();
}

function afterAction(events) {
  playEvents(events, () => {
    if (state.over) { finishBattle(); return; }
    beginActivation(advanceTurn(state));
  });
}

function finishBattle() {
  mode = 'over';
  const stars = starsFor(state);
  if (state.over === 'victory') {
    if (stars > (starsEarned[state.missionIdx] || 0)) {
      starsEarned[state.missionIdx] = stars;
      store.set('stars', starsEarned);
    }
    sfx.victory();
    announce(`Victory! ${stars} stars.`);
  } else {
    sfx.defeat();
    announce('Defeat. The squad has fallen.');
  }
  overlay = state.over;
  overlayAt = time;
}

// --- animation of engine events -------------------------------------------
function playEvents(events, done) {
  animQueue.push(...events.map(e => ({ ...e })));
  if (done) animQueue.push({ type: 'callback', fn: done });
  if (!anim) nextAnim();
}

function nextAnim() {
  anim = animQueue.shift() || null;
  if (!anim) return;
  anim.t = 0;
  const unitOf = id => state.units.find(u => u.id === id);
  switch (anim.type) {
    case 'callback': { const fn = anim.fn; anim = null; fn(); return; }
    case 'move': {
      anim.dur = Math.max(0.18, (anim.path.length - 1) * 0.16);
      anim.from = { ...renderPos.get(anim.id) };
      break;
    }
    case 'attack': case 'counter': case 'cleave': {
      anim.dur = 0.5;
      const atk = unitOf(anim.attackerId), def = unitOf(anim.defenderId);
      const ranged = atk && def && Math.abs(atk.x - def.x) + Math.abs(atk.y - def.y) > 1;
      if (ranged) {
        sfx.bow();
        projectiles.push({
          x0: atk.x, y0: atk.y, x1: def.x, y1: def.y, t: 0, dur: 0.34,
          kind: atk.kind === 'spitter' ? 'venom' : atk.kind === 'mage' || atk.kind === 'cleric' ? 'bolt' : 'arrow',
          color: atk.accent,
        });
      } else sfx.swing();
      anim.struck = false;
      break;
    }
    case 'blast': anim.dur = 0.45; anim.struck = false; break;
    case 'fireball': {
      anim.dur = 0.65; anim.struck = false;
      const from = unitOf(anim.fromId);
      if (from) projectiles.push({ x0: from.x, y0: from.y, x1: anim.x, y1: anim.y, t: 0, dur: 0.4, kind: 'fire', color: '#ffb347' });
      sfx.fireball();
      break;
    }
    case 'heal': anim.dur = 0.6; sfx.heal(); spawnSparkles(anim.x, anim.y, '#8dff9a', 16); addFloater(anim.x, anim.y, `+${anim.amount}`, '#8dff9a', 24); break;
    case 'death': {
      anim.dur = 0.55; sfx.death();
      spawnSparkles(anim.x, anim.y, '#ffb59a', 22);
      addFloater(anim.x, anim.y, `${anim.name} falls!`, '#ffd166', 20);
      break;
    }
    case 'poison': anim.dur = 0.45; sfx.poison(); addFloater(anim.x, anim.y, `-${anim.dmg} poison`, '#b6ff5e', 19); hurtFlash.set(anim.id, 1); break;
    case 'ember': anim.dur = 0.45; addFloater(anim.x, anim.y, `-${anim.dmg} ember`, '#ff9d5c', 19); hurtFlash.set(anim.id, 1); spawnSparkles(anim.x, anim.y, '#ff9d5c', 10); break;
    case 'stunskip': anim.dur = 0.6; sfx.stun(); addFloater(anim.x, anim.y, 'STUNNED', '#ffd166', 20); break;
    case 'round': anim.dur = 0.7; sfx.horn(); showBanner(`Round ${anim.round}`, '', 1.1); break;
    case 'wait': anim.dur = 0.15; break;
    case 'over': anim.dur = 0.4; break;
    default: anim.dur = 0.2;
  }
}

function strikeMoment(e) {
  if (e.type === 'fireball') {
    shake = Math.max(shake, 7);
    for (const t of e.tiles) spawnSparkles(t.x, t.y, '#ffb347', 12, 130);
    return;
  }
  if (e.hit) {
    if (e.crit) { sfx.crit(); shake = Math.max(shake, 6); } else sfx.hit();
    hurtFlash.set(e.defenderId, 1);
    addFloater(e.x, e.y, e.crit ? `-${e.dmg} CRIT!` : `-${e.dmg}`, e.crit ? '#ffd166' : '#ffffff', e.crit ? 30 : 24);
    if (e.stun) addFloater(e.x, e.y - 0.55, 'STUNNED', '#ffd166', 18);
    if (e.poison) addFloater(e.x, e.y - 0.55, 'POISONED', '#b6ff5e', 18);
    spawnSparkles(e.x, e.y, e.crit ? '#ffd166' : '#ff9a7a', e.crit ? 18 : 10);
  } else {
    sfx.miss();
    addFloater(e.x, e.y, 'MISS', '#cfe8ff', 20);
  }
}

function updateAnim(dt) {
  if (!anim) return;
  anim.t += dt;
  const k = Math.min(1, anim.t / anim.dur);
  if (anim.type === 'move' && anim.path.length > 1) {
    const total = anim.path.length - 1;
    const pos = k * total;
    const i = Math.min(total - 1, Math.floor(pos));
    const frac = pos - i;
    const a = anim.path[i], b = anim.path[i + 1];
    renderPos.set(anim.id, { x: a.x + (b.x - a.x) * frac, y: a.y + (b.y - a.y) * frac });
    if (Math.floor(pos) !== anim.lastStep) { anim.lastStep = Math.floor(pos); sfx.step(); }
  }
  if ((anim.type === 'attack' || anim.type === 'counter' || anim.type === 'cleave' || anim.type === 'blast') && !anim.struck && k >= 0.55) {
    anim.struck = true;
    strikeMoment(anim);
  }
  if (anim.type === 'fireball' && !anim.struck && k >= 0.6) { anim.struck = true; strikeMoment(anim); }
  if (k >= 1) {
    if (anim.type === 'move') {
      const u = state.units.find(u => u.id === anim.id);
      if (u) renderPos.set(u.id, { x: u.x, y: u.y });
    }
    anim = null;
    nextAnim();
  }
}

function addFloater(gx, gy, text, color, size = 22) {
  floaters.push({ x: gx, y: gy, text, color, size, t: 0, dur: 1.25 });
}
function spawnSparkles(gx, gy, color, count, speed = 90) {
  for (let i = 0; i < count; i++) {
    const ang = Math.random() * Math.PI * 2;
    const v = (0.3 + Math.random() * 0.7) * speed;
    particles.push({
      x: BX + (gx + 0.5) * TILE, y: BY + (gy + 0.45) * TILE,
      vx: Math.cos(ang) * v, vy: Math.sin(ang) * v - 50,
      t: 0, dur: 0.5 + Math.random() * 0.5, color, r: 2 + Math.random() * 3,
    });
  }
}

// --- player actions ---------------------------------------------------------
function playerMove(x, y) {
  const unit = active();
  preMove = { x: unit.x, y: unit.y };
  const events = doMove(state, unit, x, y);
  mode = 'anim';
  playEvents(events, () => {
    mode = 'act';
    announce(`${unit.name} moved. Click a red-ringed enemy to attack, use a skill, or Wait.`);
  });
}

function playerAttack(target) {
  const unit = active();
  mode = 'anim';
  afterAction(doAttack(state, unit, target));
}

function playerSkill(target) {
  const unit = active();
  mode = 'anim';
  afterAction(doSkill(state, unit, target));
}

function playerWait() {
  const unit = active();
  unit.acted = true;
  sfx.click();
  afterAction([{ type: 'wait', id: unit.id }]);
}

function undoMove() {
  const unit = active();
  if (!preMove || mode !== 'act') return;
  unit.x = preMove.x; unit.y = preMove.y; unit.moved = false;
  renderPos.set(unit.id, { x: unit.x, y: unit.y });
  preMove = null;
  mode = 'move';
  range = moveRange(state, unit);
  sfx.click();
}

function attackableNow() {
  const unit = active();
  if (!unit || unit.side !== 'hero') return [];
  return targetsInRange(state, unit, effectiveRange(state, unit));
}

function handleTileClick(x, y) {
  if (overlay || mode === 'anim' || mode === 'over') return;
  const unit = active();
  if (!unit || unit.side !== 'hero') return;
  const clicked = unitAt(state, x, y);
  if (clicked) inspectId = clicked.id;

  if (mode === 'skill') {
    if (unit.defId === 'sol') {
      if (Math.abs(x - unit.x) + Math.abs(y - unit.y) <= unit.skill.range && Math.abs(x - unit.x) + Math.abs(y - unit.y) >= 1) {
        playerSkill({ x, y });
      } else { mode = preMove ? 'act' : 'move'; showToast('Fireball cancelled.'); }
      return;
    }
    const targets = skillTargets(state, unit) || [];
    if (clicked && targets.some(t => t.id === clicked.id)) { playerSkill(clicked); return; }
    mode = preMove ? 'act' : 'move';
    showToast('Skill cancelled.');
    return;
  }

  // Attacking takes priority over moving when an enemy is in range.
  if (clicked && clicked.side === 'enemy' && attackableNow().some(t => t.id === clicked.id)) {
    playerAttack(clicked);
    return;
  }
  if (mode === 'move' && range.has(key(x, y)) && !(x === unit.x && y === unit.y)) {
    playerMove(x, y);
    return;
  }
  if (clicked && clicked.side === 'hero' && clicked.id !== unit.id) {
    showToast(`${clicked.name} acts later — turn order follows Speed. ${unit.name} is up now.`);
  }
}

// --- layout / buttons -------------------------------------------------------
function tileCenter(gx, gy) {
  return { x: BX + (gx + 0.5) * TILE, y: BY + (gy + 0.52) * TILE };
}

function addButton(id, x, y, w, h, label, opts = {}) {
  buttons.push({ id, x, y, w, h, label, ...opts });
}

function drawButton(b) {
  const hovered = pointer.x >= b.x && pointer.x <= b.x + b.w && pointer.y >= b.y && pointer.y <= b.y + b.h;
  ctx.save();
  ctx.globalAlpha = b.disabled ? 0.45 : 1;
  const grad = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
  if (b.primary) { grad.addColorStop(0, '#c96a35'); grad.addColorStop(1, '#9e4a22'); }
  else { grad.addColorStop(0, hovered ? '#46536b' : '#39445a'); grad.addColorStop(1, '#2b3347'); }
  ctx.fillStyle = grad;
  roundRect(ctx, b.x, b.y, b.w, b.h, 10); ctx.fill();
  ctx.strokeStyle = b.primary ? '#ffd166' : 'rgba(255,209,102,0.45)';
  ctx.lineWidth = hovered && !b.disabled ? 2.4 : 1.4;
  roundRect(ctx, b.x, b.y, b.w, b.h, 10); ctx.stroke();
  ctx.fillStyle = '#fff6e3';
  ctx.font = `bold ${b.fontSize || 17}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.restore();
}

function panelBox(x, y, w, h, title) {
  ctx.fillStyle = 'rgba(24,29,42,0.92)';
  roundRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.4)';
  ctx.lineWidth = 1.4;
  roundRect(ctx, x, y, w, h, 14); ctx.stroke();
  if (title) {
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(title.toUpperCase(), x + 16, y + 18);
  }
}

function wrapText(text, x, y, maxWidth, lineHeight, maxLines = 4) {
  const words = text.split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines++; line = word;
      if (lines >= maxLines) return lines;
    } else line = test;
  }
  if (line && lines < maxLines) { ctx.fillText(line, x, y + lines * lineHeight); lines++; }
  return lines;
}

// --- rendering ---------------------------------------------------------------
const pointer = { x: -99, y: -99 };

function drawBackground() {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#1c2340');
  grad.addColorStop(0.45, '#33304f');
  grad.addColorStop(0.78, '#5b3a44');
  grad.addColorStop(1, '#2a2030');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // Setting sun + mountain silhouettes.
  const sun = ctx.createRadialGradient(1080, 150, 10, 1080, 150, 190);
  sun.addColorStop(0, 'rgba(255,190,110,0.85)');
  sun.addColorStop(0.35, 'rgba(255,140,80,0.35)');
  sun.addColorStop(1, 'rgba(255,120,70,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(830, 0, 450, 380);
  ctx.fillStyle = '#ffb066';
  ctx.beginPath(); ctx.arc(1080, 150, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(28,30,52,0.85)';
  ctx.beginPath();
  ctx.moveTo(0, 118);
  for (let x = 0; x <= W; x += 80) ctx.lineTo(x, 118 - 26 - hash(x, 3, 1) * 44);
  ctx.lineTo(W, 118); ctx.closePath(); ctx.fill();
  // Drifting embers.
  for (let i = 0; i < 36; i++) {
    const ex = (hash(i, 7, 1) * W + time * (6 + hash(i, 7, 2) * 10)) % W;
    const ey = H - ((hash(i, 7, 3) * H + time * (14 + hash(i, 7, 4) * 20)) % H);
    ctx.fillStyle = `rgba(255,${150 + Math.floor(hash(i, 7, 5) * 70)},80,${0.25 + 0.4 * hash(i, 7, 6)})`;
    ctx.beginPath(); ctx.arc(ex, ey, 1.4 + hash(i, 7, 7) * 1.8, 0, Math.PI * 2); ctx.fill();
  }
}

function drawTopBar() {
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166';
  ctx.font = '900 34px Georgia, serif';
  ctx.fillText('EMBERFALL TACTICS', 36, 40);
  ctx.fillStyle = 'rgba(255,246,227,0.85)';
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText(state.mission.name + '  ·  Round ' + state.round + '  ·  Par ' + state.mission.par + ' rounds', 38, 74);
  // Objective, right-aligned over the panel.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff6e3';
  ctx.font = 'bold 15px system-ui, sans-serif';
  const enemiesLeft = state.units.filter(u => u.alive && u.side === 'enemy').length;
  const heroesLeft = state.units.filter(u => u.alive && u.side === 'hero').length;
  ctx.fillText(`Enemies left: ${enemiesLeft}    Heroes standing: ${heroesLeft}/4`, W - 36, 40);
  ctx.font = '13.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,246,227,0.8)';
  wrapTextRight(state.mission.objective, W - 36, 66, 560, 18, 2);
}

function wrapTextRight(text, rightX, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = word; }
    else line = test;
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) => ctx.fillText(l, rightX, y + i * lineHeight));
}

function drawBoard() {
  // Frame.
  ctx.fillStyle = '#241c26';
  roundRect(ctx, BX - 10, BY - 10, COLS * TILE + 20, ROWS * TILE + 20, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.55)';
  ctx.lineWidth = 2;
  roundRect(ctx, BX - 10, BY - 10, COLS * TILE + 20, ROWS * TILE + 20, 16); ctx.stroke();

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      drawTile(ctx, state.map[y][x], x, y, BX + x * TILE, BY + y * TILE, TILE, time);
    }
  }

  const unit = active();
  const playerTurn = unit && unit.side === 'hero' && !state.over && !overlay;

  // Enemy intent lines (who each enemy is hunting).
  if (!state.over) {
    ctx.save();
    for (const [enemyId, heroId] of intent) {
      const e = state.units.find(u => u.id === enemyId);
      const h = state.units.find(u => u.id === heroId);
      if (!e || !h || !e.alive || !h.alive) continue;
      const a = tileCenter(e.x, e.y), b = tileCenter(h.x, h.y);
      const highlighted = hover && hover.x === e.x && hover.y === e.y;
      ctx.strokeStyle = highlighted ? 'rgba(255,92,72,0.85)' : 'rgba(255,92,72,0.20)';
      ctx.lineWidth = highlighted ? 2.4 : 1.6;
      ctx.setLineDash([5, 7]);
      ctx.lineDashOffset = -time * 26;
      ctx.beginPath(); ctx.moveTo(a.x, a.y - 18); ctx.lineTo(b.x, b.y - 18); ctx.stroke();
    }
    ctx.restore();
  }

  // Move range.
  if (playerTurn && mode === 'move') {
    for (const tile of range.values()) {
      if (tile.x === unit.x && tile.y === unit.y) continue;
      const px = BX + tile.x * TILE, py = BY + tile.y * TILE;
      ctx.fillStyle = 'rgba(60,190,255,0.30)';
      roundRect(ctx, px + 3, py + 3, TILE - 6, TILE - 6, 9); ctx.fill();
      ctx.fillStyle = 'rgba(220,245,255,0.85)';
      ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2 + 14, 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(150,225,255,0.9)';
      ctx.lineWidth = 1.6;
      roundRect(ctx, px + 3, py + 3, TILE - 6, TILE - 6, 9); ctx.stroke();
    }
    // Path preview to hovered tile.
    if (hover && range.has(key(hover.x, hover.y))) {
      const path = pathTo(range, hover.x, hover.y);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      for (const step of path.slice(1)) {
        const c = tileCenter(step.x, step.y);
        ctx.beginPath(); ctx.arc(c.x, c.y + 16, 4.5, 0, Math.PI * 2); ctx.fill();
      }
      const px = BX + hover.x * TILE, py = BY + hover.y * TILE;
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6;
      roundRect(ctx, px + 3, py + 3, TILE - 6, TILE - 6, 9); ctx.stroke();
    }
  }

  // Skill targeting highlights.
  if (playerTurn && mode === 'skill') {
    if (unit.defId === 'sol') {
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
        if (d >= 1 && d <= unit.skill.range) {
          ctx.fillStyle = 'rgba(255,140,60,0.20)';
          ctx.fillRect(BX + x * TILE + 2, BY + y * TILE + 2, TILE - 4, TILE - 4);
        }
      }
      if (hover) {
        for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = hover.x + dx, y = hover.y + dy;
          if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
          ctx.fillStyle = 'rgba(255,110,40,0.5)';
          roundRect(ctx, BX + x * TILE + 3, BY + y * TILE + 3, TILE - 6, TILE - 6, 9); ctx.fill();
          ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2;
          roundRect(ctx, BX + x * TILE + 3, BY + y * TILE + 3, TILE - 6, TILE - 6, 9); ctx.stroke();
        }
      }
    } else {
      for (const t of skillTargets(state, unit) || []) {
        const c = tileCenter(t.x, t.y);
        ctx.strokeStyle = unit.defId === 'mira' ? '#8dff9a' : '#ffb347';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(c.x, c.y + 18, 30, 11, 0, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }

  // Attackable enemies get a pulsing red ring + crosshair.
  if (playerTurn && (mode === 'move' || mode === 'act')) {
    for (const t of attackableNow()) {
      const c = tileCenter(t.x, t.y);
      const pulse = 1 + 0.07 * Math.sin(time * 6);
      ctx.strokeStyle = 'rgba(255,70,50,0.95)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(c.x, c.y + 18, 31 * pulse, 12 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,120,90,0.9)';
      ctx.lineWidth = 2.2;
      const r = 13;
      ctx.beginPath();
      ctx.moveTo(c.x - r, c.y - 14); ctx.lineTo(c.x - 5, c.y - 14);
      ctx.moveTo(c.x + 5, c.y - 14); ctx.lineTo(c.x + r, c.y - 14);
      ctx.moveTo(c.x, c.y - 14 - r); ctx.lineTo(c.x, c.y - 19);
      ctx.moveTo(c.x, c.y - 9); ctx.lineTo(c.x, c.y - 14 + r);
      ctx.stroke();
    }
  }

  // Hover tile outline.
  if (hover && !overlay) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    roundRect(ctx, BX + hover.x * TILE + 2, BY + hover.y * TILE + 2, TILE - 4, TILE - 4, 9); ctx.stroke();
  }

  // Units, back row first.
  const sorted = [...state.units].filter(u => u.alive)
    .sort((a, b) => (renderPos.get(a.id)?.y ?? a.y) - (renderPos.get(b.id)?.y ?? b.y));
  for (const u of sorted) {
    const pos = renderPos.get(u.id) || u;
    let cx = BX + (pos.x + 0.5) * TILE;
    let cy = BY + (pos.y + 0.52) * TILE;
    // Attack lunge.
    if (anim && (anim.type === 'attack' || anim.type === 'counter' || anim.type === 'cleave') && anim.attackerId === u.id) {
      const def = state.units.find(v => v.id === anim.defenderId);
      if (def && Math.abs(u.x - def.x) + Math.abs(u.y - def.y) === 1) {
        const k = Math.sin(Math.min(1, anim.t / anim.dur) * Math.PI) * 0.34;
        cx += (def.x - u.x) * TILE * k;
        cy += (def.y - u.y) * TILE * k;
      }
    }
    drawUnit(ctx, u, cx, cy, TILE, time, {
      active: unit && u.id === unit.id && !state.over,
      selected: u.id === inspectId,
      hurtFlash: hurtFlash.get(u.id) || 0,
    });
    // Name label for heroes and the boss.
    if (u.side === 'hero' || u.boss) {
      ctx.font = 'bold 12.5px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const label = u.boss ? 'ASHEN WARLORD' : u.name.toUpperCase();
      const w = ctx.measureText(label).width + 12;
      ctx.fillStyle = 'rgba(14,16,24,0.72)';
      roundRect(ctx, cx - w / 2, cy + 32, w, 17, 8); ctx.fill();
      ctx.fillStyle = u.boss ? '#ff9a7a' : '#bff3ec';
      ctx.fillText(label, cx, cy + 41);
    }
  }

  // Projectiles.
  for (const p of projectiles) {
    const k = Math.min(1, p.t / p.dur);
    const a = tileCenter(p.x0, p.y0), b = tileCenter(p.x1, p.y1);
    const x = a.x + (b.x - a.x) * k;
    const y = a.y - 22 + (b.y - 22 - (a.y - 22)) * k - Math.sin(k * Math.PI) * 46;
    if (p.kind === 'arrow') {
      const ang = Math.atan2((b.y - a.y), (b.x - a.x));
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(13, 0); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(6, -4); ctx.lineTo(6, 4); ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = p.kind === 'venom' ? '#b6ff5e' : p.kind === 'fire' ? '#ffb347' : p.color;
      ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(x, y, p.kind === 'fire' ? 9 : 6, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  // Particles + floaters.
  for (const p of particles) {
    ctx.globalAlpha = 1 - p.t / p.dur;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of floaters) {
    const c = tileCenter(f.x, f.y);
    const rise = (f.t / f.dur) * 52;
    ctx.globalAlpha = f.t < 0.12 ? f.t / 0.12 : 1 - Math.max(0, (f.t - 0.75) / 0.5);
    ctx.font = `900 ${f.size}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(10,10,16,0.85)';
    ctx.strokeText(f.text, c.x, c.y - 52 - rise);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, c.x, c.y - 52 - rise);
  }
  ctx.globalAlpha = 1;
}

function drawPanel() {
  const unit = active();
  // Turn order.
  panelBox(PX, BY, PW, 96, 'Turn order — by Speed');
  const orderUnits = state.order.map(id => state.units.find(u => u.id === id)).filter(u => u && u.alive);
  orderUnits.slice(0, 10).forEach((u, i) => {
    const x = PX + 14 + i * 33, y = BY + 38;
    const isActive = unit && u.id === unit.id;
    const done = state.order.indexOf(u.id) < state.turnIdx;
    ctx.save();
    ctx.globalAlpha = done ? 0.38 : 1;
    ctx.fillStyle = u.color;
    roundRect(ctx, x, y, 29, 38, 8); ctx.fill();
    ctx.strokeStyle = isActive ? '#ffd166' : u.side === 'hero' ? 'rgba(64,224,208,0.8)' : 'rgba(255,92,72,0.8)';
    ctx.lineWidth = isActive ? 3 : 1.6;
    roundRect(ctx, x, y, 29, 38, 8); ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '900 15px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(u.name[0], x + 14.5, y + 14);
    ctx.font = 'bold 10.5px system-ui, sans-serif';
    ctx.fillText(String(u.hp), x + 14.5, y + 29);
    if (isActive) {
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.moveTo(x + 8, y - 8); ctx.lineTo(x + 21, y - 8); ctx.lineTo(x + 14.5, y - 1);
      ctx.fill();
    }
    ctx.restore();
  });

  // Inspected / active unit card.
  const shown = state.units.find(u => u.id === inspectId && u.alive) || unit;
  panelBox(PX, BY + 108, PW, 196, shown && unit && shown.id === unit.id ? 'Now acting' : 'Inspecting');
  if (shown) {
    const cx = PX + 52, cy = BY + 108 + 78;
    ctx.fillStyle = 'rgba(255,246,227,0.07)';
    roundRect(ctx, PX + 14, BY + 108 + 32, 76, 92, 10); ctx.fill();
    drawUnit(ctx, shown, cx, cy, 66, time, { active: false, selected: false });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff6e3';
    ctx.font = '900 21px system-ui, sans-serif';
    ctx.fillText(shown.name, PX + 102, BY + 108 + 48);
    ctx.fillStyle = shown.side === 'hero' ? '#8fe8dc' : '#ff9a7a';
    ctx.font = 'bold 13.5px system-ui, sans-serif';
    ctx.fillText(shown.side === 'hero' ? shown.title : (shown.boss ? 'BOSS' : 'Enemy'), PX + 102, BY + 108 + 70);
    ctx.fillStyle = 'rgba(255,246,227,0.92)';
    ctx.font = '14.5px system-ui, sans-serif';
    const stats = [
      `HP ${shown.hp}/${shown.maxHp}    DMG ${shown.dmg}`,
      `Move ${shown.move}    Range ${shown.range}    Speed ${shown.speed}`,
    ];
    stats.forEach((s, i) => ctx.fillText(s, PX + 102, BY + 108 + 94 + i * 21));
    // Terrain under the unit.
    const terr = terrainAt(state, shown.x, shown.y);
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('Tile: ' + terr.name, PX + 16, BY + 108 + 142);
    ctx.fillStyle = 'rgba(255,246,227,0.82)';
    ctx.font = '13px system-ui, sans-serif';
    wrapText(shown.blurb, PX + 16, BY + 108 + 162, PW - 32, 17, 2);
    if (shown.poisonTurns > 0) {
      ctx.fillStyle = '#b6ff5e'; ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText(`Poisoned (${shown.poisonTurns} turns)`, PX + 200, BY + 108 + 142);
    }
    if (shown.stunned) {
      ctx.fillStyle = '#ffd166'; ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText('Stunned', PX + (shown.poisonTurns > 0 ? 120 : 200), BY + 108 + 142);
    }
  }

  // Forecast / skill / hint box.
  panelBox(PX, BY + 316, PW, 150, 'Battle forecast');
  drawForecast();

  // Combat log.
  panelBox(PX, BY + 478, PW, 130, 'Combat log');
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = '13.5px system-ui, sans-serif';
  const lines = state.log.slice(-5);
  lines.forEach((line, i) => {
    ctx.fillStyle = i === lines.length - 1 ? '#fff6e3' : 'rgba(255,246,227,0.62)';
    ctx.fillText(line.length > 44 ? line.slice(0, 43) + '…' : line, PX + 16, BY + 478 + 40 + i * 19);
  });
}

function drawForecast() {
  const unit = active();
  const x = PX + 16, y = BY + 316 + 42;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  if (!unit || state.over) {
    ctx.fillStyle = 'rgba(255,246,227,0.85)';
    ctx.font = '14.5px system-ui, sans-serif';
    wrapText(state.over === 'victory' ? 'The field is yours.' : 'Hover an enemy to see hit chance, damage and counterattack before you commit.', x, y, PW - 32, 20, 4);
    return;
  }
  if (unit.side === 'enemy') {
    const targetId = intent.get(unit.id);
    const target = state.units.find(u => u.id === targetId);
    ctx.fillStyle = '#ff9a7a';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(`${unit.name} is moving…`, x, y);
    ctx.fillStyle = 'rgba(255,246,227,0.85)';
    ctx.font = '14px system-ui, sans-serif';
    if (target) wrapText(`Intent: hunting ${target.name}. Dashed lines show every enemy's target.`, x, y + 28, PW - 32, 19, 3);
    return;
  }
  if (mode === 'skill' && unit.skill) {
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(unit.skill.name, x, y);
    ctx.fillStyle = 'rgba(255,246,227,0.9)';
    ctx.font = '14px system-ui, sans-serif';
    wrapText(unit.skill.desc + ' Click a highlighted target (Esc cancels).', x, y + 28, PW - 32, 19, 4);
    return;
  }
  const hovered = hover ? unitAt(state, hover.x, hover.y) : null;
  if (hovered && hovered.side === 'enemy' && attackableNow().some(t => t.id === hovered.id)) {
    const f = forecast(state, unit, hovered);
    ctx.fillStyle = '#fff6e3';
    ctx.font = '900 17px system-ui, sans-serif';
    ctx.fillText(`${unit.name}  →  ${hovered.name}`, x, y);
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = '#8dff9a';
    ctx.fillText(`Hit ${f.hit}%    Damage ${f.dmgMin}–${f.dmgMax}${hovered.hp <= f.dmgMax ? '    LETHAL?' : ''}`, x, y + 30);
    ctx.fillStyle = 'rgba(255,246,227,0.85)';
    ctx.font = '13.5px system-ui, sans-serif';
    const notes = [];
    if (f.cover) notes.push(`cover -${f.cover}%`);
    if (f.flanked) notes.push('flanking +10%');
    if (terrainAt(state, unit.x, unit.y).hill) notes.push('high ground +10% / +1 dmg');
    ctx.fillText(notes.length ? notes.join('  ·  ') : 'No modifiers. Clean shot.', x, y + 56);
    if (f.counter) {
      ctx.fillStyle = '#ff9a7a';
      ctx.font = 'bold 14.5px system-ui, sans-serif';
      ctx.fillText(`Counter: ${f.counter.hit}% for ${f.counter.dmgMin}–${f.counter.dmgMax}`, x, y + 84);
    } else {
      ctx.fillStyle = '#8fe8dc';
      ctx.font = 'bold 14.5px system-ui, sans-serif';
      ctx.fillText('No counterattack. Safe strike.', x, y + 84);
    }
    return;
  }
  if (hovered && hovered.side === 'enemy') {
    const f = forecast(state, unit, hovered);
    ctx.fillStyle = '#fff6e3';
    ctx.font = '900 16px system-ui, sans-serif';
    ctx.fillText(hovered.name, x, y);
    ctx.fillStyle = 'rgba(255,246,227,0.88)';
    ctx.font = '14px system-ui, sans-serif';
    wrapText(`Out of ${unit.name}'s range (${effectiveRange(state, unit)}). Move closer — blue tiles show where ${unit.name} can go. It would hit at ${f.hit}% from here.`, x, y + 28, PW - 32, 19, 4);
    return;
  }
  ctx.fillStyle = '#fff6e3';
  ctx.font = 'bold 15.5px system-ui, sans-serif';
  ctx.fillText(mode === 'move' ? `${unit.name}: move, attack, or skill` : `${unit.name}: choose an action`, x, y);
  ctx.fillStyle = 'rgba(255,246,227,0.85)';
  ctx.font = '14px system-ui, sans-serif';
  wrapText(mode === 'move'
    ? 'Blue tiles = movement. Red rings = enemies you can hit right now. Hover one for the forecast, then click to strike.'
    : 'Red rings = enemies in range. Hover for the forecast. Undo returns to your start tile.', x, y + 28, PW - 32, 19, 4);
}

function drawBottomBar() {
  buttons = buttons.filter(b => b.overlay);
  const unit = active();
  const playerTurn = unit && unit.side === 'hero' && !state.over && !overlay && mode !== 'anim';
  const y = BY + ROWS * TILE + 26;
  // Context hint.
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,246,227,0.92)';
  ctx.font = 'bold 16px system-ui, sans-serif';
  let hint = '';
  if (overlay) hint = '';
  else if (state.over) hint = state.over === 'victory' ? 'Victory!' : 'Defeat.';
  else if (unit && unit.side === 'enemy') hint = `Enemy turn — ${unit.name} acts. Watch intent lines.`;
  else if (mode === 'skill') hint = `${unit.skill.name}: click a highlighted target. Esc cancels.`;
  else if (mode === 'move') hint = `${unit.name}'s turn: move (blue) or attack (red ring).`;
  else if (mode === 'act') hint = `${unit.name} moved: attack, skill, Undo, or Wait.`;
  else hint = '…';
  ctx.fillText(hint, 36, y + 8);
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,246,227,0.6)';
  ctx.fillText('Arrows+Enter cursor · Q skill · Space wait · U undo · M mute', 36, y + 34);

  const bw = 158, bh = 52, gap = 12;
  let bx = W - 36 - (bw * 4 + gap * 3) - 118;
  if (unit && unit.skill) {
    const ready = unit.cd === 0;
    addButton('skill', bx, y - 14, bw + 30, bh,
      ready ? `✦ ${unit.skill.name} (Q)` : `${unit.skill.name} · ${unit.cd} turns`,
      { primary: ready && playerTurn, disabled: !playerTurn || !ready, fontSize: 16 });
  }
  bx += bw + 42;
  addButton('undo', bx, y - 14, 104, bh, 'Undo (U)', { disabled: !(playerTurn && mode === 'act' && preMove) });
  bx += 116;
  addButton('wait', bx, y - 14, 118, bh, 'Wait', { disabled: !playerTurn || mode === 'skill' });
  bx += 130;
  addButton('missions', bx, y - 14, 128, bh, 'Missions', {});
  bx += 140;
  addButton('mute', bx, y - 14, 62, bh, isMuted() ? '🔇' : '🔊', { fontSize: 20 });
  for (const b of buttons.filter(b => !b.overlay)) drawButton(b);
}

function drawOverlays() {
  if (banner && time < banner.until && !overlay) {
    const k = Math.min(1, (banner.until - time) / 0.4);
    ctx.save();
    ctx.globalAlpha = Math.min(1, k + 0.2);
    ctx.fillStyle = 'rgba(16,18,30,0.78)';
    roundRect(ctx, BX + 90, BY + 190, COLS * TILE - 180, banner.sub ? 118 : 78, 18); ctx.fill();
    ctx.strokeStyle = 'rgba(255,209,102,0.7)'; ctx.lineWidth = 2;
    roundRect(ctx, BX + 90, BY + 190, COLS * TILE - 180, banner.sub ? 118 : 78, 18); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd166';
    ctx.font = '900 36px Georgia, serif';
    ctx.fillText(banner.text, BX + COLS * TILE / 2, BY + 190 + 38);
    if (banner.sub) {
      ctx.fillStyle = 'rgba(255,246,227,0.92)';
      ctx.font = '15px system-ui, sans-serif';
      const words = banner.sub.split(' ');
      const lines = []; let line = '';
      for (const w of words) {
        if (ctx.measureText(line + ' ' + w).width > COLS * TILE - 260 && line) { lines.push(line); line = w; }
        else line = line ? line + ' ' + w : w;
      }
      if (line) lines.push(line);
      lines.slice(0, 2).forEach((l, i) => ctx.fillText(l, BX + COLS * TILE / 2, BY + 190 + 74 + i * 21));
    }
    ctx.restore();
  }
  if (toast && time < toast.until) {
    ctx.save();
    ctx.font = 'bold 15px system-ui, sans-serif';
    const w = ctx.measureText(toast.text).width + 36;
    ctx.fillStyle = 'rgba(16,18,30,0.88)';
    roundRect(ctx, (W - w) / 2, H - 64, w, 40, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,209,102,0.6)'; ctx.lineWidth = 1.4;
    roundRect(ctx, (W - w) / 2, H - 64, w, 40, 12); ctx.stroke();
    ctx.fillStyle = '#fff6e3';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(toast.text, W / 2, H - 43);
    ctx.restore();
  }
  if (!overlay) return;
  buttons = buttons.filter(b => !b.overlay);
  ctx.fillStyle = 'rgba(10,12,22,0.66)';
  ctx.fillRect(0, 0, W, H);

  if (overlay === 'missions') {
    const w = 760, h = 560, x = (W - w) / 2, y = (H - h) / 2;
    panelBox(x, y, w, h, null);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd166';
    ctx.font = '900 34px Georgia, serif';
    ctx.fillText('CHOOSE YOUR BATTLE', W / 2, y + 52);
    ctx.fillStyle = 'rgba(255,246,227,0.85)';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText('Four missions, one squad. Heroes grow stronger each mission (+2 HP, +1 damage).', W / 2, y + 88);
    MISSIONS.forEach((m, i) => {
      const by = y + 118 + i * 92;
      addButton('mission-' + i, x + 40, by, w - 80, 78, '', { overlay: true });
      const b = buttons[buttons.length - 1];
      const hovered = pointer.x >= b.x && pointer.x <= b.x + b.w && pointer.y >= b.y && pointer.y <= b.y + b.h;
      ctx.fillStyle = hovered ? 'rgba(255,209,102,0.16)' : 'rgba(255,246,227,0.06)';
      roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.fill();
      ctx.strokeStyle = i === state.missionIdx ? '#ffd166' : 'rgba(255,209,102,0.35)';
      ctx.lineWidth = i === state.missionIdx ? 2.4 : 1.3;
      roundRect(ctx, b.x, b.y, b.w, b.h, 12); ctx.stroke();
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff6e3';
      ctx.font = '900 20px system-ui, sans-serif';
      ctx.fillText(m.name, b.x + 22, by + 26);
      ctx.font = '13.5px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,246,227,0.75)';
      ctx.fillText(m.objective.length > 92 ? m.objective.slice(0, 91) + '…' : m.objective, b.x + 22, by + 54);
      ctx.textAlign = 'right';
      ctx.font = '22px system-ui, sans-serif';
      for (let sIdx = 0; sIdx < 3; sIdx++) {
        ctx.fillStyle = sIdx < (starsEarned[i] || 0) ? '#ffd166' : 'rgba(255,246,227,0.25)';
        ctx.fillText('★', b.x + b.w - 22 - (2 - sIdx) * 28, by + 28);
      }
      ctx.font = 'bold 12.5px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(255,246,227,0.6)';
      ctx.fillText(`par ${m.par} rounds`, b.x + b.w - 22, by + 56);
    });
    addButton('close-missions', W / 2 - 90, y + h - 64, 180, 46, 'Back to battle', { overlay: true });
    drawButton(buttons[buttons.length - 1]);
    return;
  }

  // Victory / defeat.
  const victory = overlay === 'victory';
  const w = 620, h = 470, x = (W - w) / 2, y = (H - h) / 2;
  panelBox(x, y, w, h, null);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = victory ? '#ffd166' : '#ff8a70';
  ctx.font = '900 48px Georgia, serif';
  ctx.fillText(victory ? 'VICTORY!' : 'THE SQUAD FALLS', W / 2, y + 66);
  ctx.fillStyle = 'rgba(255,246,227,0.9)';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText(victory ? `${state.mission.name} is clear.` : 'The embers claim another squad. Regroup and try again.', W / 2, y + 108);
  if (victory) {
    const stars = starsFor(state);
    for (let i = 0; i < 3; i++) {
      const sx = W / 2 + (i - 1) * 92, sy = y + 178;
      const appear = Math.min(1, Math.max(0, (time - overlayAt - 0.35 - i * 0.4) / 0.3));
      const scale = appear <= 0 ? 0 : 0.6 + 0.4 * appear + Math.sin(Math.min(1, appear) * Math.PI) * 0.25;
      ctx.save();
      ctx.translate(sx, sy); ctx.scale(scale, scale);
      ctx.font = '64px system-ui, sans-serif';
      ctx.fillStyle = i < stars ? '#ffd166' : 'rgba(255,246,227,0.18)';
      if (i < stars) { ctx.shadowColor = 'rgba(255,209,102,0.9)'; ctx.shadowBlur = 18; }
      ctx.fillText('★', 0, 0);
      ctx.restore();
    }
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,246,227,0.8)';
    ctx.fillText('★ win   ·   ★ no hero down   ·   ★ within par rounds', W / 2, y + 232);
  }
  ctx.font = 'bold 16.5px system-ui, sans-serif';
  ctx.fillStyle = '#fff6e3';
  const statsY = victory ? y + 278 : y + 190;
  ctx.fillText(`Rounds: ${state.round} (par ${state.mission.par})    Enemies felled: ${state.kills}    Damage dealt: ${state.damageDealt}`, W / 2, statsY);
  ctx.font = '14.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,246,227,0.8)';
  ctx.fillText(state.heroesDown === 0 ? 'Every hero still standing.' : `Heroes down: ${state.heroesDown}`, W / 2, statsY + 30);

  const by = y + h - 86;
  if (victory && state.missionIdx < MISSIONS.length - 1) {
    addButton('next', W / 2 - 300, by, 190, 54, 'Next mission ▶', { overlay: true, primary: true });
    addButton('replay', W / 2 - 95, by, 190, 54, 'Replay', { overlay: true });
    addButton('missions', W / 2 + 110, by, 190, 54, 'Missions', { overlay: true });
  } else {
    addButton('replay', W / 2 - 200, by, 190, 54, victory ? 'Play again' : 'Retry mission', { overlay: true, primary: true });
    addButton('missions', W / 2 + 10, by, 190, 54, 'Missions', { overlay: true });
  }
  for (const b of buttons.filter(b => b.overlay)) drawButton(b);
}

function render() {
  ctx.save();
  if (shake > 0.2) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  drawBackground();
  drawTopBar();
  drawBoard();
  drawPanel();
  drawBottomBar();
  drawOverlays();
  ctx.restore();
}

// --- main loop ---------------------------------------------------------------
function frame(ts) {
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  time += dt;
  shake *= Math.pow(0.0018, dt);
  if (shake < 0.2) shake = 0;
  for (const [id, v] of hurtFlash) {
    const nv = v - dt * 2.4;
    if (nv <= 0) hurtFlash.delete(id); else hurtFlash.set(id, nv);
  }
  floaters = floaters.filter(f => (f.t += dt) < f.dur);
  particles = particles.filter(p => {
    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt;
    return p.t < p.dur;
  });
  projectiles = projectiles.filter(p => (p.t += dt) < p.dur + 0.05);
  updateAnim(dt);
  // Enemy activations run one at a time with a readable pause.
  if (!shotMode && mode === 'anim' && !anim && animQueue.length === 0 && !state.over && !overlay) {
    const unit = active();
    if (unit && unit.side === 'enemy') {
      enemyTimer -= dt;
      if (enemyTimer <= 0) {
        const events = runAiActivation(state, unit);
        playEvents(events, () => {
          if (state.over) { finishBattle(); return; }
          beginActivation(advanceTurn(state));
        });
      }
    }
  }
  render();
  requestAnimationFrame(frame);
}

// --- input -------------------------------------------------------------------
function toLogical(event) {
  const rect = canvas.getBoundingClientRect();
  const scale = Math.min(rect.width / W, rect.height / H);
  const ox = (rect.width - W * scale) / 2, oy = (rect.height - H * scale) / 2;
  return {
    x: (event.clientX - rect.left - ox) / scale,
    y: (event.clientY - rect.top - oy) / scale,
  };
}

function tileAtPointer(p) {
  const x = Math.floor((p.x - BX) / TILE);
  const y = Math.floor((p.y - BY) / TILE);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}

canvas.addEventListener('pointermove', (event) => {
  pointer.x = toLogical(event).x; pointer.y = toLogical(event).y;
  const tile = tileAtPointer(pointer);
  if (tile) {
    hover = tile;
    const u = unitAt(state, tile.x, tile.y);
    if (u && mode !== 'anim') inspectId = u.id;
  }
});

canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  unlockAudio();
  const p = toLogical(event);
  pointer.x = p.x; pointer.y = p.y;
  const hit = [...buttons].reverse().find(b =>
    p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h && !b.disabled);
  if (hit) { handleButton(hit.id); return; }
  const tile = tileAtPointer(p);
  if (tile) { hover = tile; handleTileClick(tile.x, tile.y); }
});

function handleButton(id) {
  unlockAudio();
  if (id === 'mute') {
    setMuted(!isMuted());
    store.set('muted', isMuted());
    showToast(isMuted() ? 'Sound off.' : 'Sound on.');
    return;
  }
  if (id === 'missions') { overlay = 'missions'; sfx.click(); return; }
  if (id === 'close-missions') { overlay = state.over ? state.over : null; sfx.click(); return; }
  if (id.startsWith('mission-')) { sfx.horn(); startMission(Number(id.slice(8))); return; }
  if (id === 'next') { sfx.horn(); startMission(state.missionIdx + 1); return; }
  if (id === 'replay') { sfx.horn(); startMission(state.missionIdx); return; }
  if (overlay || mode === 'anim') return;
  const unit = active();
  if (!unit || unit.side !== 'hero') return;
  if (id === 'skill' && unit.skill && unit.cd === 0) {
    mode = mode === 'skill' ? (preMove ? 'act' : 'move') : 'skill';
    sfx.select();
    announce(`${unit.skill.name}: ${unit.skill.desc}`);
  } else if (id === 'undo') undoMove();
  else if (id === 'wait') playerWait();
}

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  unlockAudio();
  const k = event.key.toLowerCase();
  if (k === 'm') { handleButton('mute'); return; }
  if (overlay) {
    if (k === 'escape' && overlay === 'missions') overlay = state.over ? state.over : null;
    return;
  }
  if (!hover) hover = { x: active()?.x ?? 0, y: active()?.y ?? 0 };
  const dirs = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (dirs[k]) {
    hover = {
      x: Math.max(0, Math.min(COLS - 1, hover.x + dirs[k][0])),
      y: Math.max(0, Math.min(ROWS - 1, hover.y + dirs[k][1])),
    };
    const u = unitAt(state, hover.x, hover.y);
    if (u) inspectId = u.id;
    event.preventDefault();
  } else if (k === 'enter') {
    handleTileClick(hover.x, hover.y);
  } else if (k === 'q') handleButton('skill');
  else if (k === 'u') undoMove();
  else if (k === ' ') { if (mode === 'move' || mode === 'act') playerWait(); event.preventDefault(); }
  else if (k === 'escape' && mode === 'skill') mode = preMove ? 'act' : 'move';
});

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  const scale = Math.min(canvas.width / W, canvas.height / H);
  ctx.setTransform(scale, 0, 0, scale, (canvas.width - W * scale) / 2, (canvas.height - H * scale) / 2);
}
window.addEventListener('resize', resize);
resize();

// --- screenshot staging (?shot=cover|battle|skill|victory) -------------------
// Real game states, arranged mid-battle so each screenshot shows the grid,
// ranges, turn order and forecast the way a player sees them.
function stageShot(name) {
  const place = (defId, x, y, hp) => {
    const u = state.units.find(v => v.defId === defId && v.alive && !v._staged);
    if (u) { u.x = x; u.y = y; if (hp) u.hp = hp; u._staged = true; renderPos.set(u.id, { x, y }); }
    return u;
  };
  const setActive = (unit) => {
    state.order = [unit.id, ...state.order.filter(id => id !== unit.id)];
    state.turnIdx = 0;
    inspectId = unit.id;
    mode = 'move';
    range = moveRange(state, unit);
    intent = enemyIntent(state);
  };
  banner = null;

  if (name === 'cover') {
    startMission(0, seedParam);
    banner = null;
    const bram = place('bram', 5, 3, 27);
    place('wren', 3, 1, 21); place('sol', 2, 5, 19); place('mira', 3, 4, 23);
    place('husk', 6, 3, 13); place('husk', 7, 4, 16); place('husk', 6, 5, 9);
    place('spitter', 9, 2, 14); place('husk', 8, 6, 16);
    state.round = 2;
    state.log = ['— Round 2 —', 'Wren hits Ash Husk for 7', 'Ash Husk hits Bram for 5'];
    setActive(bram);
    hover = { x: 6, y: 3 };
  } else if (name === 'battle') {
    startMission(2, seedParam);
    banner = null;
    place('bram', 5, 3, 24);
    const wren = place('wren', 4, 2, 18);
    place('sol', 3, 5, 15); place('mira', 4, 4, 21);
    const brute = place('brute', 7, 3, 21);
    place('husk', 6, 4, 8); place('spitter', 9, 2, 14);
    place('spitter', 9, 5, 11); place('husk', 8, 4, 16); place('brute', 7, 6, 30);
    state.round = 3;
    state.log = ['— Round 3 —', 'Sol hurls a fireball!', 'Bram hits Basalt Brute for 9 — CRIT!'];
    setActive(wren);
    hover = { x: brute.x, y: brute.y };
    addFloater(7, 3, '-9 CRIT!', '#ffd166', 30);
    floaters[0].t = 0.35;
  } else if (name === 'skill') {
    startMission(3, seedParam);
    banner = null;
    place('bram', 4, 3, 26); place('wren', 3, 1, 19);
    const sol = place('sol', 5, 4, 17);
    place('mira', 4, 5, 22);
    const warlord = place('warlord', 7, 3, 38);
    place('husk', 7, 2, 12); place('husk', 6, 5, 14);
    place('spitter', 10, 4, 14); place('wraith', 8, 1, 13); place('wraith', 8, 6, 10);
    state.round = 4;
    state.log = ['— Round 4 —', 'Pale Wraith hits Wren for 6', 'Mira mends Bram for 10'];
    setActive(sol);
    mode = 'skill';
    hover = { x: warlord.x, y: warlord.y };
  } else if (name === 'victory') {
    startMission(1, seedParam);
    banner = null;
    const bramV = place('bram', 7, 3, 25); place('wren', 6, 2, 21);
    place('sol', 6, 5, 17); place('mira', 7, 4, 23);
    for (const u of state.units.filter(u => u.side === 'enemy')) u.alive = false;
    state.over = 'victory';
    state.round = 5; state.kills = 6; state.damageDealt = 118; state.heroesDown = 0;
    mode = 'over';
    inspectId = bramV.id;
    state.order = state.units.filter(u => u.side === 'hero').map(u => u.id);
    state.turnIdx = 0;
    overlay = 'victory';
    overlayAt = -10; // stars fully appeared
    intent = new Map();
  }
}

if (shotMode) {
  stageShot(shotMode);
} else {
  startMission(0);
}
requestAnimationFrame(frame);
