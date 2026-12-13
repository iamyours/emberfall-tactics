// Emberfall Tactics — all drawing is code: dusk battlefield tiles and
// chibi unit tokens with distinct silhouettes per class and monster.
export function hash(x, y, i) {
  let h = (x * 374761393 + y * 668265263 + i * 2246822519) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const TILE_BASE = {
  '.': ['#5d6f47', '#647751', '#55663f'],
  F: ['#42563a', '#475e3e', '#3c5036'],
  H: ['#8a7a52', '#937f57', '#7f6f4b'],
  R: ['#5a5e63', '#60646a', '#52565c'],
  '~': ['#2c5a76', '#2f617f', '#28536c'],
  w: ['#6f9aa3', '#77a3ab', '#679099'],
  E: ['#3d2d28', '#43312b', '#382823'],
};

export function drawTile(ctx, ch, gx, gy, px, py, size, time) {
  const colors = TILE_BASE[ch] || TILE_BASE['.'];
  ctx.fillStyle = colors[Math.floor(hash(gx, gy, 0) * 3)];
  ctx.fillRect(px, py, size, size);
  // Soft bevel: light top edge, dark bottom edge.
  ctx.fillStyle = 'rgba(255,244,214,0.10)';
  ctx.fillRect(px, py, size, 3);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(px, py + size - 3, size, 3);
  ctx.strokeStyle = 'rgba(20,26,18,0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, size - 1, size - 1);

  // Ground speckle / grass tufts.
  for (let i = 0; i < 7; i++) {
    const sx = px + 6 + hash(gx, gy, i + 1) * (size - 12);
    const sy = py + 6 + hash(gx, gy, i + 11) * (size - 12);
    if (ch === '.' || ch === 'F' || ch === 'H') {
      ctx.strokeStyle = ch === 'H' ? 'rgba(70,58,32,0.5)' : 'rgba(34,52,28,0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - 2, sy - 5 - hash(gx, gy, i + 21) * 4);
      ctx.moveTo(sx + 3, sy);
      ctx.lineTo(sx + 5, sy - 4 - hash(gx, gy, i + 31) * 4);
      ctx.stroke();
    } else if (ch === 'R' || ch === 'E') {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, 3 + hash(gx, gy, i + 3) * 4, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (ch === 'F') drawPines(ctx, gx, gy, px, py, size);
  else if (ch === 'H') drawHill(ctx, px, py, size);
  else if (ch === 'R') drawRock(ctx, gx, gy, px, py, size);
  else if (ch === '~' || ch === 'w') drawWater(ctx, gx, gy, px, py, size, time, ch === 'w');
  else if (ch === 'E') drawEmber(ctx, gx, gy, px, py, size, time);
}

function drawPines(ctx, gx, gy, px, py, size) {
  const trees = [[0.30, 0.62, 1], [0.66, 0.5, 0.82], [0.5, 0.78, 0.68]];
  for (let i = 0; i < trees.length; i++) {
    const [fx, fy, s] = trees[i];
    const cx = px + fx * size + (hash(gx, gy, i + 41) - 0.5) * 6;
    const base = py + fy * size + 12 * s;
    const h = 40 * s;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(cx, base, 13 * s, 4 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a3626';
    ctx.fillRect(cx - 2.5 * s, base - 8 * s, 5 * s, 8 * s);
    for (let layer = 0; layer < 3; layer++) {
      const w = (30 - layer * 7) * s;
      const top = base - 8 * s - (layer + 1) * (h / 3);
      ctx.fillStyle = ['#2e4d33', '#35603c', '#3e7047'][layer];
      ctx.beginPath();
      ctx.moveTo(cx - w / 2, top + h / 3 + 4);
      ctx.lineTo(cx, top);
      ctx.lineTo(cx + w / 2, top + h / 3 + 4);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,214,150,0.35)';
    ctx.beginPath(); ctx.arc(cx, base - 8 * s - h + 2, 2 * s, 0, Math.PI * 2); ctx.fill();
  }
}

function drawHill(ctx, px, py, size) {
  ctx.fillStyle = 'rgba(255,240,200,0.16)';
  roundRect(ctx, px + 7, py + 9, size - 14, size - 16, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(84,66,36,0.55)';
  ctx.lineWidth = 2;
  roundRect(ctx, px + 7, py + 9, size - 14, size - 16, 10); ctx.stroke();
  ctx.strokeStyle = 'rgba(84,66,36,0.35)';
  roundRect(ctx, px + 16, py + 17, size - 32, size - 30, 8); ctx.stroke();
  // Little summit flag so "high ground" reads at a glance.
  const fx = px + size - 18, fy = py + 12;
  ctx.strokeStyle = '#5b4632'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(fx, fy + 16); ctx.lineTo(fx, fy); ctx.stroke();
  ctx.fillStyle = '#e8b64c';
  ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + 11, fy + 4); ctx.lineTo(fx, fy + 8); ctx.closePath(); ctx.fill();
}

function drawRock(ctx, gx, gy, px, py, size) {
  const cx = px + size / 2, base = py + size - 12;
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(cx, base + 3, size * 0.36, 7, 0, 0, Math.PI * 2); ctx.fill();
  const peaks = [[-0.3, 0.42], [-0.08, 0.72], [0.16, 0.55], [0.34, 0.3]];
  ctx.beginPath();
  ctx.moveTo(px + 6, base);
  for (const [fx, fh] of peaks) ctx.lineTo(cx + fx * size, base - fh * size * (0.9 + hash(gx, gy, 5) * 0.2));
  ctx.lineTo(px + size - 6, base);
  ctx.closePath();
  const grad = ctx.createLinearGradient(px, py, px, base);
  grad.addColorStop(0, '#8b9096'); grad.addColorStop(1, '#565b61');
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = 'rgba(30,32,36,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.moveTo(cx - 0.08 * size, base - 0.72 * size);
  ctx.lineTo(cx + 0.02 * size, base - 0.5 * size);
  ctx.lineTo(cx - 0.16 * size, base - 0.48 * size);
  ctx.closePath(); ctx.fill();
}

function drawWater(ctx, gx, gy, px, py, size, time, shallow) {
  ctx.strokeStyle = shallow ? 'rgba(255,255,255,0.4)' : 'rgba(170,225,255,0.4)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const y = py + 14 + i * (size / 3) + Math.sin(time * 1.6 + gx + i * 2) * 2;
    const x0 = px + 8 + hash(gx, gy, i + 51) * 14;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.quadraticCurveTo(x0 + 12, y - 4, x0 + 24, y);
    ctx.quadraticCurveTo(x0 + 36, y + 4, x0 + 46, y);
    ctx.stroke();
  }
  if (shallow) {
    ctx.fillStyle = 'rgba(240,220,170,0.35)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.ellipse(px + 12 + hash(gx, gy, i + 61) * (size - 24),
        py + 12 + hash(gx, gy, i + 71) * (size - 24), 5, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawEmber(ctx, gx, gy, px, py, size, time) {
  const pulse = 0.65 + 0.35 * Math.sin(time * 3 + gx * 1.7 + gy);
  ctx.strokeStyle = `rgba(255,${Math.floor(110 + 60 * pulse)},40,${0.75 * pulse})`;
  ctx.lineWidth = 2.4;
  ctx.shadowColor = 'rgba(255,120,40,0.9)';
  ctx.shadowBlur = 8 * pulse;
  for (let i = 0; i < 3; i++) {
    let x = px + 10 + hash(gx, gy, i + 81) * (size - 30);
    let y = py + 12 + i * (size / 3.4);
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let seg = 0; seg < 3; seg++) {
      x += 9 + hash(gx, gy, i * 7 + seg + 91) * 8;
      y += (hash(gx, gy, i * 7 + seg + 101) - 0.5) * 12;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
}

// --- Units ---------------------------------------------------------------
// Drawn centred on (cx, cy) standing on the tile; size ~ tile size.
export function drawUnit(ctx, unit, cx, cy, size, time, opts = {}) {
  const s = size / 76 * (unit.big ? 1.22 : 1);
  const bob = opts.active ? Math.sin(time * 5) * 2.2 : Math.sin(time * 2 + unit.id) * 0.8;
  const alpha = opts.alpha ?? 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (unit.kind === 'wraith') ctx.globalAlpha = alpha * (0.82 + 0.14 * Math.sin(time * 3 + unit.id));

  // Ground shadow + team ring.
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 24 * s, 20 * s, 6.5 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = unit.side === 'hero' ? 'rgba(64,224,208,0.95)' : 'rgba(255,92,72,0.95)';
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.ellipse(cx, cy + 24 * s, 21 * s, 7 * s, 0, 0, Math.PI * 2); ctx.stroke();
  if (opts.selected) {
    ctx.strokeStyle = 'rgba(255,209,102,0.95)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 5]);
    ctx.lineDashOffset = -time * 22;
    ctx.beginPath(); ctx.ellipse(cx, cy + 24 * s, 26 * s, 9 * s, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }

  const bodyY = cy + bob;
  drawBody(ctx, unit, cx, bodyY, s, time);

  if (opts.hurtFlash > 0) {
    ctx.globalAlpha = alpha * opts.hurtFlash * 0.55;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(cx, bodyY, 20 * s, 27 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = alpha;
  }

  // HP bar.
  const hpFrac = Math.max(0, unit.hp / unit.maxHp);
  const bw = 40 * s, bx = cx - bw / 2, by = cy - 40 * s + bob * 0.4;
  ctx.fillStyle = 'rgba(12,14,18,0.78)';
  roundRect(ctx, bx - 1.5, by - 1.5, bw + 3, 8, 3); ctx.fill();
  ctx.fillStyle = hpFrac > 0.5 ? '#57d977' : hpFrac > 0.25 ? '#ffc94d' : '#ff5c48';
  if (hpFrac > 0) { roundRect(ctx, bx, by, bw * hpFrac, 5, 2.5); ctx.fill(); }
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${Math.round(10 * s)}px system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(unit.hp), cx, by + 2.6);

  // Status pips: stun stars / poison drop / skill-ready spark.
  if (unit.stunned) {
    ctx.fillStyle = '#ffd166';
    ctx.font = `${Math.round(13 * s)}px system-ui, sans-serif`;
    for (let i = 0; i < 3; i++) {
      const a = time * 4 + i * (Math.PI * 2 / 3);
      ctx.fillText('\u2605', cx + Math.cos(a) * 15 * s, by - 9 * s + Math.sin(a) * 3.5 * s);
    }
  }
  if (unit.poisonTurns > 0) {
    ctx.fillStyle = '#b6ff5e';
    ctx.beginPath();
    ctx.moveTo(cx + 24 * s, by - 8 * s);
    ctx.quadraticCurveTo(cx + 29 * s, by, cx + 24 * s, by + 3 * s);
    ctx.quadraticCurveTo(cx + 19 * s, by, cx + 24 * s, by - 8 * s);
    ctx.fill();
  }
  if (unit.side === 'hero' && unit.skill && unit.cd === 0 && opts.active) {
    ctx.fillStyle = '#ffe9a8';
    ctx.font = `${Math.round(14 * s)}px system-ui, sans-serif`;
    ctx.fillText('\u2726', cx - 25 * s, by - 4 * s + Math.sin(time * 6) * 2);
  }
  if (opts.active) {
    // Bouncing turn arrow.
    const ay = by - 20 * s + Math.sin(time * 5) * 3;
    ctx.fillStyle = unit.side === 'hero' ? '#40e0d0' : '#ff5c48';
    ctx.beginPath();
    ctx.moveTo(cx - 8 * s, ay); ctx.lineTo(cx + 8 * s, ay); ctx.lineTo(cx, ay + 11 * s);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function cloak(ctx, cx, cy, s, color, dark) {
  const grad = ctx.createLinearGradient(cx, cy - 26 * s, cx, cy + 26 * s);
  grad.addColorStop(0, color); grad.addColorStop(1, dark);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(cx - 15 * s, cy + 24 * s);
  ctx.quadraticCurveTo(cx - 17 * s, cy - 6 * s, cx - 9 * s, cy - 16 * s);
  ctx.lineTo(cx + 9 * s, cy - 16 * s);
  ctx.quadraticCurveTo(cx + 17 * s, cy - 6 * s, cx + 15 * s, cy + 24 * s);
  ctx.quadraticCurveTo(cx, cy + 28 * s, cx - 15 * s, cy + 24 * s);
  ctx.fill();
}

function head(ctx, cx, cy, s, skin = '#f2c79b') {
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(cx, cy - 22 * s, 10.5 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2b2118';
  ctx.beginPath(); ctx.arc(cx - 3.6 * s, cy - 22 * s, 1.5 * s, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 3.6 * s, cy - 22 * s, 1.5 * s, 0, Math.PI * 2); ctx.fill();
}

function drawBody(ctx, unit, cx, cy, s, time) {
  const c = unit.color, a = unit.accent;
  switch (unit.kind) {
    case 'knight': {
      cloak(ctx, cx, cy, s, '#4a6f9e', '#2e4a6e');
      // Breastplate + shield.
      ctx.fillStyle = '#c8d2dc';
      roundRect(ctx, cx - 9 * s, cy - 13 * s, 18 * s, 17 * s, 5 * s); ctx.fill();
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.moveTo(cx - 20 * s, cy - 8 * s); ctx.lineTo(cx - 9 * s, cy - 8 * s);
      ctx.lineTo(cx - 9 * s, cy + 8 * s); ctx.quadraticCurveTo(cx - 14.5 * s, cy + 15 * s, cx - 20 * s, cy + 8 * s);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = a; ctx.lineWidth = 2 * s; ctx.stroke();
      // Sword.
      ctx.strokeStyle = '#e8eef4'; ctx.lineWidth = 3.4 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx + 13 * s, cy + 6 * s); ctx.lineTo(cx + 24 * s, cy - 16 * s); ctx.stroke();
      ctx.strokeStyle = '#8a6a3b'; ctx.lineWidth = 3 * s;
      ctx.beginPath(); ctx.moveTo(cx + 10 * s, cy + 10 * s); ctx.lineTo(cx + 14 * s, cy + 3 * s); ctx.stroke();
      head(ctx, cx, cy, s);
      // Helm + plume.
      ctx.fillStyle = '#aeb9c6';
      ctx.beginPath(); ctx.arc(cx, cy - 24 * s, 11 * s, Math.PI, 0); ctx.fill();
      ctx.fillRect(cx - 11 * s, cy - 25 * s, 22 * s, 3.4 * s);
      ctx.fillStyle = '#d94f4f';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 35 * s);
      ctx.quadraticCurveTo(cx + 12 * s, cy - 36 * s, cx + 13 * s, cy - 26 * s);
      ctx.quadraticCurveTo(cx + 5 * s, cy - 29 * s, cx, cy - 28 * s);
      ctx.fill();
      break;
    }
    case 'ranger': {
      cloak(ctx, cx, cy, s, '#3f7d55', '#2a5439');
      ctx.fillStyle = '#6b4a2f';
      ctx.fillRect(cx - 9 * s, cy - 2 * s, 18 * s, 4.5 * s); // belt
      // Bow.
      ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 3 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(cx + 16 * s, cy - 6 * s, 17 * s, -1.25, 1.25); ctx.stroke();
      ctx.strokeStyle = 'rgba(240,240,220,0.85)'; ctx.lineWidth = 1.3 * s;
      ctx.beginPath();
      ctx.moveTo(cx + 16 * s + Math.cos(-1.25) * 17 * s, cy - 6 * s + Math.sin(-1.25) * 17 * s);
      ctx.lineTo(cx + 16 * s + Math.cos(1.25) * 17 * s, cy - 6 * s + Math.sin(1.25) * 17 * s);
      ctx.stroke();
      // Quiver.
      ctx.fillStyle = '#8a6238';
      roundRect(ctx, cx - 19 * s, cy - 14 * s, 7 * s, 17 * s, 3 * s); ctx.fill();
      head(ctx, cx, cy, s);
      // Hood.
      ctx.fillStyle = '#2f6544';
      ctx.beginPath();
      ctx.moveTo(cx - 12 * s, cy - 16 * s);
      ctx.quadraticCurveTo(cx - 13 * s, cy - 34 * s, cx, cy - 35 * s);
      ctx.quadraticCurveTo(cx + 13 * s, cy - 34 * s, cx + 12 * s, cy - 16 * s);
      ctx.quadraticCurveTo(cx, cy - 24 * s, cx - 12 * s, cy - 16 * s);
      ctx.fill();
      ctx.fillStyle = '#f2c79b';
      ctx.beginPath(); ctx.ellipse(cx, cy - 21 * s, 7.6 * s, 8.4 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2b2118';
      ctx.beginPath(); ctx.arc(cx - 2.8 * s, cy - 21.5 * s, 1.4 * s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 2.8 * s, cy - 21.5 * s, 1.4 * s, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'mage': {
      cloak(ctx, cx, cy, s, '#9e4636', '#6e2f24');
      ctx.fillStyle = a;
      ctx.beginPath(); ctx.arc(cx, cy + 2 * s, 4.2 * s, 0, Math.PI * 2); ctx.fill(); // ember brooch
      // Staff with flame orb.
      ctx.strokeStyle = '#6b4a2f'; ctx.lineWidth = 3.2 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx + 15 * s, cy + 22 * s); ctx.lineTo(cx + 19 * s, cy - 20 * s); ctx.stroke();
      const flicker = 1 + 0.16 * Math.sin(time * 9 + unit.id);
      ctx.fillStyle = '#ffb347';
      ctx.shadowColor = 'rgba(255,150,50,0.95)'; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.arc(cx + 19 * s, cy - 25 * s, 6 * s * flicker, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff0c0';
      ctx.beginPath(); ctx.arc(cx + 19 * s, cy - 25 * s, 2.8 * s * flicker, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      head(ctx, cx, cy, s);
      // Pointed hat.
      ctx.fillStyle = '#7e382a';
      ctx.beginPath();
      ctx.moveTo(cx - 14 * s, cy - 27 * s);
      ctx.quadraticCurveTo(cx - 2 * s, cy - 30 * s, cx + 4 * s, cy - 50 * s);
      ctx.quadraticCurveTo(cx + 8 * s, cy - 36 * s, cx + 14 * s, cy - 27 * s);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5f2a20';
      ctx.beginPath(); ctx.ellipse(cx, cy - 27 * s, 15 * s, 3.6 * s, 0, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'cleric': {
      cloak(ctx, cx, cy, s, '#e6d9b8', '#bfae84');
      ctx.fillStyle = c;
      ctx.fillRect(cx - 3 * s, cy - 13 * s, 6 * s, 34 * s); // stole
      // Sun staff.
      ctx.strokeStyle = '#8a6a3b'; ctx.lineWidth = 3.2 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx + 15 * s, cy + 22 * s); ctx.lineTo(cx + 17 * s, cy - 16 * s); ctx.stroke();
      ctx.strokeStyle = '#e8b64c'; ctx.lineWidth = 2.6 * s;
      for (let i = 0; i < 8; i++) {
        const ang = i * Math.PI / 4 + time * 0.6;
        ctx.beginPath();
        ctx.moveTo(cx + 17 * s + Math.cos(ang) * 6 * s, cy - 22 * s + Math.sin(ang) * 6 * s);
        ctx.lineTo(cx + 17 * s + Math.cos(ang) * 9.5 * s, cy - 22 * s + Math.sin(ang) * 9.5 * s);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffd166';
      ctx.shadowColor = 'rgba(255,209,102,0.9)'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(cx + 17 * s, cy - 22 * s, 5.4 * s, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      head(ctx, cx, cy, s);
      // Hair + circlet.
      ctx.fillStyle = '#7a5230';
      ctx.beginPath(); ctx.arc(cx, cy - 25 * s, 11 * s, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
      ctx.fillRect(cx - 11 * s, cy - 26 * s, 4 * s, 14 * s);
      ctx.fillRect(cx + 7 * s, cy - 26 * s, 4 * s, 14 * s);
      ctx.fillStyle = '#f2c79b';
      ctx.beginPath(); ctx.ellipse(cx, cy - 20.5 * s, 7.8 * s, 8.6 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2b2118';
      ctx.beginPath(); ctx.arc(cx - 2.9 * s, cy - 21 * s, 1.4 * s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 2.9 * s, cy - 21 * s, 1.4 * s, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#e8b64c'; ctx.lineWidth = 2.4 * s;
      ctx.beginPath(); ctx.arc(cx, cy - 24 * s, 10.6 * s, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      break;
    }
    case 'husk': {
      cloak(ctx, cx, cy, s, '#5c6068', '#3c3f45');
      // Tattered cloak tears.
      ctx.fillStyle = '#2e3036';
      for (const dx of [-10, 0, 10]) {
        ctx.beginPath();
        ctx.moveTo(cx + (dx - 4) * s, cy + 24 * s);
        ctx.lineTo(cx + dx * s, cy + 13 * s);
        ctx.lineTo(cx + (dx + 4) * s, cy + 24 * s);
        ctx.fill();
      }
      // Rusty blade.
      ctx.strokeStyle = '#9a8a76'; ctx.lineWidth = 3.2 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx + 12 * s, cy + 8 * s); ctx.lineTo(cx + 22 * s, cy - 12 * s); ctx.stroke();
      head(ctx, cx, cy, s, '#b8b0a0');
      ctx.fillStyle = '#3c3f45'; // hood shadow
      ctx.beginPath(); ctx.arc(cx, cy - 25 * s, 11.5 * s, Math.PI, 0); ctx.fill();
      ctx.fillStyle = a; // ember eyes
      ctx.shadowColor = 'rgba(255,122,89,0.95)'; ctx.shadowBlur = 7;
      ctx.beginPath(); ctx.arc(cx - 3.8 * s, cy - 21 * s, 1.9 * s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 3.8 * s, cy - 21 * s, 1.9 * s, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      break;
    }
    case 'spitter': {
      // Bulbous body.
      const grad = ctx.createRadialGradient(cx - 5 * s, cy - 8 * s, 4 * s, cx, cy + 4 * s, 24 * s);
      grad.addColorStop(0, '#9778ad'); grad.addColorStop(1, '#5d4470');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.ellipse(cx, cy + 4 * s, 17 * s, 20 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(182,255,94,0.5)'; // venom sacs
      for (const [dx, dy, r] of [[-9, 8, 4.5], [8, 12, 3.6], [0, 16, 3]]) {
        ctx.beginPath(); ctx.arc(cx + dx * s, cy + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
      }
      head(ctx, cx, cy - 4 * s, s, '#cbb8d8');
      // Open maw.
      ctx.fillStyle = '#3d2b4a';
      ctx.beginPath(); ctx.ellipse(cx, cy - 20 * s, 5.5 * s, 4 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#b6ff5e';
      ctx.beginPath(); ctx.ellipse(cx, cy - 19 * s, 3.6 * s, 2.2 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      for (const dx of [-4, 0, 4]) {
        ctx.beginPath();
        ctx.moveTo(cx + (dx - 1.6) * s, cy - 24 * s);
        ctx.lineTo(cx + dx * s, cy - 20 * s);
        ctx.lineTo(cx + (dx + 1.6) * s, cy - 24 * s);
        ctx.fill();
      }
      break;
    }
    case 'wraith': {
      // Tattered ghost robe, no feet.
      const grad = ctx.createLinearGradient(cx, cy - 30 * s, cx, cy + 26 * s);
      grad.addColorStop(0, 'rgba(190,225,240,0.95)');
      grad.addColorStop(1, 'rgba(120,170,200,0.25)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx - 13 * s, cy + 22 * s);
      for (let i = 0; i <= 4; i++) {
        const x = cx + (-13 + i * 6.5) * s;
        ctx.lineTo(x, cy + (22 - (i % 2) * 7 + Math.sin(time * 4 + i) * 1.6) * s);
      }
      ctx.quadraticCurveTo(cx + 15 * s, cy - 8 * s, cx + 8 * s, cy - 17 * s);
      ctx.lineTo(cx - 8 * s, cy - 17 * s);
      ctx.quadraticCurveTo(cx - 15 * s, cy - 8 * s, cx - 13 * s, cy + 22 * s);
      ctx.fill();
      // Claws.
      ctx.strokeStyle = 'rgba(220,245,255,0.9)'; ctx.lineWidth = 2.2 * s; ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(cx + side * 13 * s, cy + (2 + i * 3) * s);
          ctx.lineTo(cx + side * 20 * s, cy + (6 + i * 3) * s);
          ctx.stroke();
        }
      }
      head(ctx, cx, cy, s, '#dceef5');
      ctx.fillStyle = '#23404f'; // hollow eyes + mouth
      ctx.beginPath(); ctx.ellipse(cx - 3.8 * s, cy - 22 * s, 2.2 * s, 3.2 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + 3.8 * s, cy - 22 * s, 2.2 * s, 3.2 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx, cy - 15.5 * s, 2 * s, 2.8 * s, 0, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'brute': {
      cloak(ctx, cx, cy, s, '#6e5741', '#4a3a2c');
      // Stone shoulder pads + chest cracks.
      ctx.fillStyle = '#7d8288';
      ctx.beginPath(); ctx.ellipse(cx - 15 * s, cy - 12 * s, 9 * s, 7 * s, -0.4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + 15 * s, cy - 12 * s, 9 * s, 7 * s, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,140,60,0.85)'; ctx.lineWidth = 1.8 * s;
      ctx.beginPath();
      ctx.moveTo(cx - 6 * s, cy - 6 * s); ctx.lineTo(cx - 1 * s, cy + 2 * s); ctx.lineTo(cx - 5 * s, cy + 10 * s);
      ctx.moveTo(cx + 7 * s, cy - 4 * s); ctx.lineTo(cx + 3 * s, cy + 5 * s);
      ctx.stroke();
      // Club.
      ctx.strokeStyle = '#5b4632'; ctx.lineWidth = 5 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx + 14 * s, cy + 10 * s); ctx.lineTo(cx + 24 * s, cy - 14 * s); ctx.stroke();
      ctx.fillStyle = '#6e5741';
      ctx.beginPath(); ctx.ellipse(cx + 25 * s, cy - 17 * s, 6 * s, 8 * s, 0.5, 0, Math.PI * 2); ctx.fill();
      head(ctx, cx, cy, s, '#c9a37e');
      ctx.fillStyle = '#3a2e22'; // brow + jaw
      ctx.fillRect(cx - 8 * s, cy - 27 * s, 16 * s, 4 * s);
      ctx.fillStyle = '#fff'; // underbite tusks
      for (const dx of [-5, 5]) {
        ctx.beginPath();
        ctx.moveTo(cx + (dx - 1.8) * s, cy - 14 * s);
        ctx.lineTo(cx + dx * s, cy - 19 * s);
        ctx.lineTo(cx + (dx + 1.8) * s, cy - 14 * s);
        ctx.fill();
      }
      break;
    }
    case 'warlord': {
      cloak(ctx, cx, cy, s, '#7e2b31', '#521c21');
      // Black plate + gold trim.
      ctx.fillStyle = '#33373d';
      roundRect(ctx, cx - 11 * s, cy - 14 * s, 22 * s, 20 * s, 6 * s); ctx.fill();
      ctx.strokeStyle = a; ctx.lineWidth = 2 * s; ctx.stroke();
      ctx.fillStyle = '#ff7a3c'; // burning core
      ctx.shadowColor = 'rgba(255,122,60,0.95)'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(cx, cy - 4 * s, 4.6 * s, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      // Greatsword.
      ctx.strokeStyle = '#d8dee6'; ctx.lineWidth = 4.6 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx + 15 * s, cy + 8 * s); ctx.lineTo(cx + 27 * s, cy - 22 * s); ctx.stroke();
      ctx.strokeStyle = a; ctx.lineWidth = 3 * s;
      ctx.beginPath(); ctx.moveTo(cx + 11 * s, cy + 2 * s); ctx.lineTo(cx + 18 * s, cy + 9 * s); ctx.stroke();
      head(ctx, cx, cy, s, '#d8b28c');
      // Horned helm.
      ctx.fillStyle = '#26292e';
      ctx.beginPath(); ctx.arc(cx, cy - 24 * s, 11.5 * s, Math.PI, 0); ctx.fill();
      ctx.fillRect(cx - 11.5 * s, cy - 25 * s, 23 * s, 4 * s);
      ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 3.6 * s; ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + side * 10 * s, cy - 28 * s);
        ctx.quadraticCurveTo(cx + side * 19 * s, cy - 32 * s, cx + side * 20 * s, cy - 42 * s);
        ctx.stroke();
      }
      ctx.fillStyle = '#ff5c48'; // eyes
      ctx.shadowColor = 'rgba(255,92,72,0.95)'; ctx.shadowBlur = 7;
      ctx.beginPath(); ctx.arc(cx - 3.8 * s, cy - 20 * s, 1.8 * s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 3.8 * s, cy - 20 * s, 1.8 * s, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      break;
    }
    default:
      cloak(ctx, cx, cy, s, c, c);
      head(ctx, cx, cy, s);
  }
}
