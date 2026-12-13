// Emberfall Tactics — unit, terrain and mission data (all original).
export const COLS = 11;
export const ROWS = 8;

export const TERRAIN = {
  '.': { name: 'Ashen grass', cost: 1, cover: 0, note: 'Open ground.' },
  F: { name: 'Reedwood', cost: 2, cover: 20, note: 'Cover: attackers suffer -20% hit. Move cost 2.' },
  H: { name: 'High ground', cost: 2, cover: 0, hill: true, note: 'High ground: +10% hit, +1 damage, +1 range for ranged. Move cost 2.' },
  R: { name: 'Basalt rock', cost: Infinity, cover: 0, blocked: true, note: 'Impassable. Blocks movement.' },
  '~': { name: 'Deep water', cost: Infinity, cover: 0, blocked: true, note: 'Impassable.' },
  w: { name: 'Shallow ford', cost: 2, cover: 0, note: 'Shallow water. Move cost 2.' },
  E: { name: 'Ember crack', cost: 1, cover: 0, ember: true, note: 'Ember crack: standing here burns for 2 at the start of your turn.' },
};

// kind drives the drawn silhouette in art.js
export const HEROES = [
  { id: 'bram', name: 'Bram', title: 'Oath Knight', kind: 'knight', hp: 30, dmg: 8, move: 4, range: 1, speed: 5, color: '#3f7fbf', accent: '#ffd166',
    skill: { name: 'Shield Slam', cd: 3, range: 1, desc: 'Melee hit for +2 damage and Stun (target skips its next turn).' },
    blurb: 'Front line. Holds the ford so others can shoot.' },
  { id: 'wren', name: 'Wren', title: 'Reed Ranger', kind: 'ranger', hp: 21, dmg: 7, move: 5, range: 3, speed: 8, color: '#4d9e6b', accent: '#e8f5c8',
    skill: { name: 'Piercing Shot', cd: 2, range: 4, desc: 'Range 4 shot that ignores cover.' },
    blurb: 'Long bow, longer patience. Loves high ground.' },
  { id: 'sol', name: 'Sol', title: 'Ember Mage', kind: 'mage', hp: 19, dmg: 6, move: 4, range: 3, speed: 6, color: '#b6543f', accent: '#ffb347',
    skill: { name: 'Fireball', cd: 3, range: 3, desc: 'Blast a tile and its neighbours for 7 damage. Allies are warded.' },
    blurb: 'Turns clustered husks into campfire stories.' },
  { id: 'mira', name: 'Mira', title: 'Dawn Cleric', kind: 'cleric', hp: 23, dmg: 5, move: 4, range: 2, speed: 7, color: '#c9a13b', accent: '#fff3d6',
    skill: { name: 'Mend', cd: 2, range: 3, desc: 'Restore 10 HP to an ally within range 3.' },
    blurb: 'Keeps the squad standing. Smite included.' },
];

export const ENEMIES = {
  husk: { name: 'Ash Husk', kind: 'husk', hp: 16, dmg: 6, move: 4, range: 1, speed: 4, color: '#6b6f7a', accent: '#ff7a59',
    blurb: 'Slow, stubborn, hits harder than it looks.' },
  spitter: { name: 'Cinder Spitter', kind: 'spitter', hp: 14, dmg: 5, move: 4, range: 3, speed: 6, color: '#7a5c8f', accent: '#b6ff5e', poison: true,
    blurb: 'Spits cinder venom: poisoned units take 2 per turn.' },
  wraith: { name: 'Pale Wraith', kind: 'wraith', hp: 13, dmg: 8, move: 6, range: 1, speed: 9, color: '#9fc6d8', accent: '#eafcff',
    blurb: 'Fast and fragile. Strikes first, melts fast.' },
  brute: { name: 'Basalt Brute', kind: 'brute', hp: 34, dmg: 10, move: 3, range: 1, speed: 3, color: '#5d4a3a', accent: '#ff9d5c', big: true,
    blurb: 'A walking landslide. Keep it at arm\u2019s length.' },
  warlord: { name: 'Ashen Warlord', kind: 'warlord', hp: 52, dmg: 11, move: 4, range: 1, speed: 6, color: '#8f2f35', accent: '#ffd166', big: true, boss: true,
    blurb: 'Cleaves everyone beside him. Enrages below half health.' },
};

// Map rows use TERRAIN keys. heroes/enemies: [kindOrId, col, row]
export const MISSIONS = [
  {
    name: '1 · The Ashen Ford', par: 6,
    objective: 'Defeat every enemy. Click a blue tile to move, then click a red-ringed enemy to attack.',
    map: [
      '..F....F...',
      '.F..ww...F.',
      '....ww..H..',
      '..H.ww.....',
      '....ww..F..',
      '.F..ww.....',
      '....ww..H..',
      '..F....F...',
    ],
    heroes: [['bram', 1, 3], ['wren', 0, 2], ['sol', 0, 5], ['mira', 1, 4]],
    enemies: [['husk', 8, 3], ['husk', 9, 4], ['husk', 8, 5], ['spitter', 10, 3], ['husk', 7, 2]],
  },
  {
    name: '2 · Reedwood Ambush', par: 7,
    objective: 'Wraiths in the trees. Forest gives cover (-20% to be hit) — use it, and mind the fast ones.',
    map: [
      '.FF...FF...',
      'FF..R..F.F.',
      '.F.....F...',
      '...FF..R.F.',
      '.F..FF.....',
      'F....F..FF.',
      '.FF....F...',
      '...F.R...F.',
    ],
    heroes: [['bram', 1, 4], ['wren', 0, 3], ['sol', 0, 5], ['mira', 1, 3]],
    enemies: [['wraith', 6, 2], ['wraith', 7, 5], ['husk', 8, 3], ['husk', 8, 4], ['spitter', 10, 4], ['wraith', 8, 1]],
  },
  {
    name: '3 · Sunken Causeway', par: 8,
    objective: 'Hold the causeway. Brutes shrug off hits — focus fire, stun, and burn them down together.',
    map: [
      '~~~....~~~.',
      '~~..FF..~~.',
      '~...HH...~.',
      '....ww....F',
      'F...ww.....',
      '~...HH...~.',
      '~~..FF..~~.',
      '~~~....~~~.',
    ],
    heroes: [['bram', 2, 3], ['wren', 1, 2], ['sol', 1, 5], ['mira', 2, 4]],
    enemies: [['brute', 8, 3], ['husk', 7, 4], ['spitter', 10, 2], ['spitter', 10, 5], ['husk', 9, 4], ['brute', 7, 6]],
  },
  {
    name: '4 · The Warlord\u2019s Pyre', par: 9,
    objective: 'Slay the Ashen Warlord. His cleave hits everyone beside him — spread out, and watch the ember cracks.',
    map: [
      '..F..E..F..',
      '.R...E...R.',
      '....EEE....',
      '.F..EHE..F.',
      '....EEE....',
      '.R...E...R.',
      '..F..E..F..',
      '.....H.....',
    ],
    heroes: [['bram', 1, 3], ['wren', 0, 2], ['sol', 0, 5], ['mira', 1, 4]],
    enemies: [['warlord', 8, 3], ['husk', 7, 2], ['husk', 7, 5], ['spitter', 10, 4], ['wraith', 8, 1], ['wraith', 9, 6]],
  },
];
