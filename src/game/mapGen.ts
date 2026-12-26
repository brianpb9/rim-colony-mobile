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
    food: 82 + Math.random() * 14,
    rest: 84 + Math.random() * 14,
    mood: 74,
    targetMood: 74,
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
    },
    roles: {
      builder: true,
      miner: true,
      grower: true,
      cook: index !== 0,
      doctor: true,
      hauler: true,
    },
    weapon,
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

export function createInitialGameState(colonyName = 'New Horizon'): GameState {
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

      // River along the right-bottom edge
      const riverCenter = w - 9 + Math.sin(y * 0.22 + seed) * 3.2;
      const distRiver = Math.abs(x - riverCenter);

      let terrain: Tile['terrain'] = 'grass';
      let natural: Tile['natural'] = 'none';
      let naturalHp = 0;
      let cropGrowth = 0;

      if (distRiver < 1.9 && distCenter > 8) {
        terrain = 'water';
      } else if (distRiver < 3.1 && distCenter > 8) {
        terrain = 'sand';
      } else if (moist > 0.64) {
        terrain = 'rich_soil';
      } else if (moist < 0.32) {
        terrain = 'dirt';
      }

      // Mountains & Steel Ore outside landing zone
      if (distCenter > 8.5 && terrain !== 'water' && terrain !== 'sand') {
        const edgeBoost =
          x < 4 || x > w - 5 || y < 3 || y > h - 4 ? 0.14 : 0;
        if (elev + edgeBoost > 0.72) {
          if (oreNoise > 0.64) {
            natural = 'steel_ore';
            naturalHp = 100;
          } else {
            natural = 'rock';
            naturalHp = 100;
          }
          terrain = 'dirt';
        }
      }

      // Trees & Berry Bushes
      if (natural === 'none' && terrain !== 'water' && terrain !== 'sand') {
        const r = hash2D(x, y, seed + 211);
        if (distCenter > 5.5) {
          if (r < 0.145) {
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

  // Clear starter landing meadow
  for (let y = cy - 4; y <= cy + 4; y++) {
    for (let x = cx - 5; x <= cx + 5; x++) {
      if (tiles[y]?.[x]) {
        tiles[y][x].natural = 'none';
        if (tiles[y][x].terrain === 'water') tiles[y][x].terrain = 'grass';
      }
    }
  }

  // Starter Stockpile Zone (left of center)
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 5; x <= cx - 2; x++) {
      tiles[y][x].zone = 'stockpile';
    }
  }

  // Starter Grow Zone (right of center on rich soil)
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx + 2; x <= cx + 5; x++) {
      tiles[y][x].terrain = 'rich_soil';
      tiles[y][x].zone = 'grow';
    }
  }

  // Starter Campfire in the center so colonists feel cozy right away
  tiles[cy][cx].structure = {
    type: 'campfire',
    hp: 70,
    maxHp: 70,
  };

  // Scattered crash-landed supplies on the stockpile
  const groundItems: GroundItem[] = [
    { id: uid('item'), type: 'wood', amount: 45, x: cx - 4 + 0.5, y: cy - 1 + 0.5 },
    { id: uid('item'), type: 'steel', amount: 30, x: cx - 3 + 0.5, y: cy - 1 + 0.5 },
    { id: uid('item'), type: 'meal', amount: 8, x: cx - 4 + 0.5, y: cy + 0.5 },
    { id: uid('item'), type: 'medicine', amount: 6, x: cx - 3 + 0.5, y: cy + 0.5 },
  ];

  // Create 3 crash-landed colonists (classic RimWorld start!)
  const usedNames = new Set<string>();
  const pawns: Pawn[] = [
    createColonist(cx - 1 + 0.5, cy + 2 + 0.5, 0, 'rifle', usedNames),
    createColonist(cx + 0.5, cy + 2 + 0.5, 1, 'pistol', usedNames),
    createColonist(cx + 1 + 0.5, cy + 2 + 0.5, 2, 'knife', usedNames),
  ];

  // Give specialist boosts so each colonist feels unique
  pawns[0].skills.shooting = 10;
  pawns[0].skills.construction = 9;
  pawns[1].skills.growing = 10;
  pawns[1].skills.cooking = 9;
  pawns[2].skills.melee = 10;
  pawns[2].skills.mining = 9;
  pawns[2].skills.medical = 9;

  return {
    version: 1,
    colonyName,
    width: w,
    height: h,
    tiles,
    pawns,
    groundItems,
    projectiles: [],
    particles: [],
    floatingTexts: [],
    resources: {
      wood: 120,
      steel: 75,
      stone: 40,
      raw_food: 16,
      meal: 10,
      medicine: 8,
    },
    alerts: [
      {
        id: uid('alert'),
        title: 'Crashlanded!',
        detail: 'Build beds & walls before nightfall. Tap Orders to chop trees or mine steel.',
        severity: 'info',
        createdAt: 0,
        focusX: cx,
        focusY: cy,
      },
    ],
    gameTime: 0,
    day: 1,
    hour: 7.5, // Start at 07:30 morning
    speed: 1,
    weather: { type: 'clear', endsAt: 99999 },
    nextEventAt: 75, // First storyteller event around Day 1 afternoon
    raidsDefeated: 0,
    gameOver: false,
    stats: {
      structuresBuilt: 0,
      mealsCooked: 0,
      raidersDefeated: 0,
    },
  };
}
