import {
  COLONIST_FIRST_NAMES,
  HAIR_COLORS,
  MAP_HEIGHT,
  MAP_WIDTH,
  SHIRT_COLORS,
  SKIN_TONES,
  TRAIT_POOL,
} from './constants';
import { GameState, GroundItem, Pawn, Tile, WeaponType } from './types';

function hash2D(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, y: number, scale: number, seed: number): number {
  const sx = x / scale;
  const sy = y / scale;
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const fx = sx - x0;
  const fy = sy - y0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(x0, y0, seed);
  const b = hash2D(x0 + 1, y0, seed);
  const c = hash2D(x0, y0 + 1, seed);
  const d = hash2D(x0 + 1, y0 + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

let idCounter = 1;
export function uid(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

export function createColonist(
  x: number,
  y: number,
  index: number,
  weapon: WeaponType,
  usedNames: Set<string>
): Pawn {
  const available = COLONIST_FIRST_NAMES.filter((n) => !usedNames.has(n));
  const name =
    available.length > 0
      ? available[Math.floor(Math.random() * available.length)]
      : `Settler ${index + 1}`;
  usedNames.add(name);

  const traitObj = TRAIT_POOL[Math.floor(Math.random() * TRAIT_POOL.length)];
  const maxHp = traitObj.name === 'Tough' ? 130 : 100;

  return {
    id: uid('col'),
    name,
    faction: 'colony',
    x,
    y,
    hp: maxHp,
    maxHp,
    bleeding: 0,
    downed: false,
    dead: false,
    skinColor: SKIN_TONES[index % SKIN_TONES.length],
    shirtColor: SHIRT_COLORS[index % SHIRT_COLORS.length],
    hairColor: HAIR_COLORS[(index * 2) % HAIR_COLORS.length],
    food: 84 + Math.random() * 12,
    rest: 86 + Math.random() * 12,
    mood: 76,
    targetMood: 76,
    thoughts: [
      {
        id: 'new_colony',
        label: 'Initial optimism',
        moodDelta: 12,
        expiresAt: 240,
      },
    ],
    mentalBreakUntil: 0,
    trait: traitObj.name,
    traitDesc: traitObj.desc,
    skills: {
      shooting: 4 + Math.floor(Math.random() * 7),
      melee: 3 + Math.floor(Math.random() * 7),
      construction: 4 + Math.floor(Math.random() * 7),
      mining: 4 + Math.floor(Math.random() * 7),
      growing: 4 + Math.floor(Math.random() * 7),
      cooking: 3 + Math.floor(Math.random() * 7),
      medical: 3 + Math.floor(Math.random() * 7),
      intellectual: 4 + Math.floor(Math.random() * 7),
    },
    roles: {
      builder: true,
      miner: true,
      grower: true,
      cook: index !== 0,
      doctor: true,
      hauler: true,
      researcher: index === 1,
    },
    weapon,
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Idle' },
    carrying: null,
    facing: 0,
    bobPhase: Math.random() * Math.PI * 2,
  };
}

export function createDeer(x: number, y: number): Pawn {
  return {
    id: uid('deer'),
    name: 'Wild Deer',
    faction: 'wildlife',
    x,
    y,
    hp: 45,
    maxHp: 45,
    bleeding: 0,
    downed: false,
    dead: false,
    markedForHunt: false,
    skinColor: '#b47b48',
    shirtColor: '#a16207',
    hairColor: '#713f12',
    food: 100,
    rest: 100,
    mood: 60,
    targetMood: 60,
    thoughts: [],
    mentalBreakUntil: 0,
    trait: 'Wildlife',
    traitDesc: 'Hunt for fresh meat',
    skills: { shooting: 0, melee: 2, construction: 0, mining: 0, growing: 0, cooking: 0, medical: 0, intellectual: 0 },
    roles: { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false },
    weapon: 'fists',
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Grazing' },
    carrying: null,
    facing: 0,
    bobPhase: Math.random() * Math.PI * 2,
  };
}

export function createInitialGameState(
  colonyName = 'New Horizon',
  biome: GameState['biome'] = 'temperate',
  difficulty: GameState['difficulty'] = 'classic'
): GameState {
  const seed = Math.floor(Math.random() * 999999);
  const w = MAP_WIDTH;
  const h = MAP_HEIGHT;
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);

  const tiles: Tile[][] = [];

  for (let y = 0; y < h; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < w; x++) {
      const distCenter = Math.hypot(x - cx, y - cy);
      const elev =
        smoothNoise(x, y, 7.5, seed) * 0.65 + smoothNoise(x, y, 3.2, seed + 17) * 0.35;
      const moist = smoothNoise(x, y, 8.5, seed + 41);
      const oreNoise = smoothNoise(x, y, 2.8, seed + 93);

      const riverCenter = w - 9 + Math.sin(y * 0.22 + seed) * 3.2;
      const distRiver = Math.abs(x - riverCenter);

      let terrain: Tile['terrain'] =
        biome === 'desert' ? 'sand' : biome === 'tundra' ? 'snow' : 'grass';
      let natural: Tile['natural'] = 'none';
      let naturalHp = 0;
      let cropGrowth = 0;

      if (distRiver < 1.9 && distCenter > 8) {
        terrain = 'water';
      } else if (distRiver < 3.1 && distCenter > 8) {
        terrain = biome === 'tundra' ? 'dirt' : 'sand';
      } else if (moist > 0.64) {
        terrain = biome === 'desert' ? 'dirt' : biome === 'tundra' ? 'grass' : 'rich_soil';
      } else if (moist < 0.32) {
        terrain = 'dirt';
      }

      if (distCenter > 8.5 && terrain !== 'water' && (biome === 'desert' || terrain !== 'sand')) {
        const edgeBoost = x < 4 || x > w - 5 || y < 3 || y > h - 4 ? 0.14 : 0;
        if (elev + edgeBoost > (biome === 'desert' ? 0.69 : 0.72)) {
          if (oreNoise > (biome === 'desert' ? 0.56 : 0.64)) {
            natural = 'steel_ore';
            naturalHp = 100;
          } else {
            natural = 'rock';
            naturalHp = 100;
          }
          terrain = 'dirt';
        }
      }

      if (natural === 'none' && terrain !== 'water') {
        const r = hash2D(x, y, seed + 211);
        const treeChance = biome === 'desert' ? 0.055 : biome === 'tundra' ? 0.11 : 0.145;
        if (distCenter > 5.5 && (biome === 'desert' || terrain !== 'sand')) {
          if (r < treeChance) {
            natural = 'tree';
            naturalHp = 100;
          } else if (r > 0.965) {
            natural = 'berry_bush';
            naturalHp = 60;
            cropGrowth = 0.85 + Math.random() * 0.15;
          }
        }
      }

      row.push({
        x,
        y,
        terrain,
        natural,
        naturalHp,
        cropGrowth,
        zone: 'none',
        designation: 'none',
        structure: null,
        blueprint: null,
      });
    }
    tiles.push(row);
  }

  for (let y = cy - 4; y <= cy + 4; y++) {
    for (let x = cx - 5; x <= cx + 5; x++) {
      if (tiles[y]?.[x]) {
        tiles[y][x].natural = 'none';
        if (tiles[y][x].terrain === 'water') {
          tiles[y][x].terrain = biome === 'desert' ? 'dirt' : biome === 'tundra' ? 'snow' : 'grass';
        }
      }
    }
  }

  // Starter Stockpile Zone
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 5; x <= cx - 2; x++) {
      tiles[y][x].zone = 'stockpile';
    }
  }

  // Starter Grow Zone on rich soil
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx + 2; x <= cx + 5; x++) {
      tiles[y][x].terrain = 'rich_soil';
      tiles[y][x].zone = 'grow';
    }
  }

  // Starter Campfire
  tiles[cy][cx].structure = {
    type: 'campfire',
    hp: 70,
    maxHp: 70,
  };

  const groundItems: GroundItem[] = [
    { id: uid('item'), type: 'wood', amount: 45, x: cx - 4 + 0.5, y: cy - 1 + 0.5 },
    { id: uid('item'), type: 'steel', amount: 30, x: cx - 3 + 0.5, y: cy - 1 + 0.5 },
    { id: uid('item'), type: 'meal', amount: 8, x: cx - 4 + 0.5, y: cy + 0.5 },
    { id: uid('item'), type: 'medicine', amount: 6, x: cx - 3 + 0.5, y: cy + 0.5 },
  ];

  // Iconic RimWorld Ancient Stone Ruins with salvageable walls & loot caches!
  const ruinCenters = [
    { rx: cx - 10, ry: cy - 7, lootType: 'silver' as const, lootAmt: 55 },
    { rx: cx + 9, ry: cy + 7, lootType: 'steel' as const, lootAmt: 35 },
  ];
  for (const r of ruinCenters) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const tx = r.rx + dx;
        const ty = r.ry + dy;
        const tile = tiles[ty]?.[tx];
        if (!tile || tile.terrain === 'water') continue;
        tile.natural = 'none';
        tile.terrain = 'stone_floor';
        const isEdge = Math.abs(dx) === 2 || Math.abs(dy) === 2;
        const isDoorGap = (dx === 0 && dy === 2) || (dx === 2 && dy === 0);
        if (isEdge && !isDoorGap && hash2D(tx, ty, seed + 505) > 0.22) {
          tile.structure = {
            type: 'stone_wall',
            hp: 240,
            maxHp: 240,
          };
        }
      }
    }
    groundItems.push({
      id: uid('ruin_loot'),
      type: r.lootType,
      amount: r.lootAmt,
      x: r.rx + 0.5,
      y: r.ry + 0.5,
    });
    groundItems.push({
      id: uid('ruin_med'),
      type: 'medicine',
      amount: 2,
      x: r.rx - 0.5,
      y: r.ry + 0.5,
    });
  }

  const usedNames = new Set<string>();
  const pawns: Pawn[] = [
    createColonist(cx - 1 + 0.5, cy + 2 + 0.5, 0, 'rifle', usedNames),
    createColonist(cx + 0.5, cy + 2 + 0.5, 1, 'pistol', usedNames),
    createColonist(cx + 1 + 0.5, cy + 2 + 0.5, 2, 'knife', usedNames),
  ];

  pawns[0].skills.shooting = 10;
  pawns[0].skills.construction = 9;
  pawns[1].skills.growing = 10;
  pawns[1].skills.cooking = 9;
  pawns[1].skills.intellectual = 10;
  pawns[2].skills.melee = 10;
  pawns[2].skills.mining = 9;
  pawns[2].skills.medical = 9;

  // Loyal crashlanded Colony Dog (iconic RimWorld starter pet!)
  pawns.push({
    id: uid('pet'),
    name: 'Rex',
    faction: 'pet',
    x: cx - 0.5,
    y: cy + 1.5,
    hp: 75,
    maxHp: 75,
    bleeding: 0,
    downed: false,
    dead: false,
    skinColor: '#d97706',
    shirtColor: '#b45309',
    hairColor: '#78350f',
    food: 100,
    rest: 100,
    mood: 90,
    targetMood: 90,
    thoughts: [],
    mentalBreakUntil: 0,
    trait: 'Loyal Pet',
    traitDesc: 'Nuzzles colonists (+5 Mood)',
    skills: { shooting: 0, melee: 6, construction: 0, mining: 0, growing: 0, cooking: 0, medical: 0, intellectual: 0 },
    roles: { builder: false, miner: false, grower: false, cook: false, doctor: false, hauler: false, researcher: false },
    weapon: 'club',
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Following colonists' },
    carrying: null,
    facing: 0,
    bobPhase: 0,
  });

  // Spawn 5 roaming Wild Deer around the map for hunting
  const deerOffsets = [
    { dx: -11, dy: -7 },
    { dx: 10, dy: -8 },
    { dx: -12, dy: 8 },
    { dx: 9, dy: 9 },
    { dx: 0, dy: -11 },
  ];
  for (const off of deerOffsets) {
    const dx = Math.max(3, Math.min(w - 4, cx + off.dx));
    const dy = Math.max(3, Math.min(h - 4, cy + off.dy));
    if (tiles[dy][dx].natural === 'none' && tiles[dy][dx].terrain !== 'water') {
      pawns.push(createDeer(dx + 0.5, dy + 0.5));
    }
  }

  return {
    version: 2,
    colonyName,
    biome,
    difficulty,
    width: w,
    height: h,
    tiles,
    pawns,
    groundItems,
    projectiles: [],
    particles: [],
    decals: [],
    floatingTexts: [],
    screenShake: 0,
    resources: {
      wood: biome === 'tundra' ? 150 : biome === 'desert' ? 140 : 130,
      steel: biome === 'desert' ? 100 : biome === 'tundra' ? 95 : 80,
      stone: 45,
      raw_food: 16,
      meal: difficulty === 'chill' ? 14 : 10,
      medicine: difficulty === 'chill' ? 10 : 8,
      silver: biome === 'desert' ? 180 : 120,
    },
    alerts: [
      {
        id: uid('alert'),
        title: 'Crashlanded!',
        detail: 'Build beds & defenses, research tech, and eventually launch the Escape Ship!',
        severity: 'info',
        createdAt: 0,
        focusX: cx,
        focusY: cy,
      },
    ],
    eventLog: [
      'D1 07:30 — Crashlanded! Three colonists and Rex the dog survived the orbital drop.',
    ],
    gameTime: 0,
    day: 1,
    hour: 7.5,
    speed: 1,
    weather: { type: 'clear', endsAt: 99999 },
    research: {
      activeTech: 'stonecutting',
      progress: {
        stonecutting: 0,
        armory: 0,
        medicine_craft: 0,
        precision_turrets: 0,
        starship: 0,
      },
      unlocked: {
        stonecutting: false,
        armory: false,
        medicine_craft: false,
        precision_turrets: false,
        starship: false,
      },
    },
    trader: {
      available: false,
      leavesAt: 0,
      name: 'Orbital Bulk Goods',
    },
    shipLaunch: {
      active: false,
      progress: 0,
      nextWaveAt: 0,
      wavesSpawned: 0,
    },
    nextEventAt: 70,
    raidsDefeated: 0,
    gameOver: false,
    victory: false,
    stats: {
      structuresBuilt: 0,
      mealsCooked: 0,
      raidersDefeated: 0,
      animalsHunted: 0,
    },
  };
}
