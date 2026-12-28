// ============================================================================
// Wave 39 — RimWorld Strong Layered Defense & Security Engine
//
// Authentic RimWorld Wiki `Security` & `Defense_structures` engine:
// - Directional cover: 55% sandbag/barricade (non-LoS-blocking), 75% wall
//   corner-peek adjacent to an open firing tile, 0% open ground.
// - 6 authentic turrets + non-electric 0W Mortar Battery (HE/EMP/Incendiary/Smoke).
// - Authentic turret chain-explosion spacing & stone/steel blast wall shielding.
// - Material-scaled Spike Traps + 5 authentic IED mines (HE/EMP/Firefoam/Incendiary/Smoke).
// - Colony Defense Architecture readiness evaluator for UI & Autopilot.
//
// 100% deterministic (zero non-seeded RNG), zero enemy nerfs, real resource
// costs (zero freebies), save-compact (< 4 KB).
// ============================================================================

// ============================================================================
// Constants & Deterministic Seeded PRNG Helpers
// ============================================================================

export const COVER_OPEN_GROUND_PCT = 0;
export const COVER_LOW_BARRICADE_PCT = 55;
export const COVER_WALL_CORNER_PEEK_PCT = 75;

export const SMOKE_RANGED_ACCURACY_PENALTY_PCT = 45;
export const SMOKE_RANGED_ACCURACY_MULTIPLIER = 0.55;

export const TURRET_CHAIN_RISK_DISTANCE = 2;
export const IED_FIREFOAM_EXTINGUISH_RADIUS = 4;

export const LAYERED_DEFENSE_SAVE_VERSION = 1;
export const LAYERED_DEFENSE_MAX_SAVE_BYTES = 4096;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function clampInt(value: number, min: number, max: number): number {
  return Math.round(clamp(value, min, max));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Deterministic FNV-1a 32-bit hash for string salts. */
export function hashDefenseSalt(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Deterministic SplitMix32 / Mulberry32 integer mixer. */
export function mixDefenseSeed(seed: number, salt: number | string = 0): number {
  const base = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  const saltInt = typeof salt === 'string' ? hashDefenseSalt(salt) : (Math.trunc(salt) >>> 0);
  let state = (base ^ Math.imul(saltInt ^ 0x9e3779b9, 0x85ebca6b)) >>> 0;
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

/** Deterministic uniform float in [0, 1). */
export function deterministicDefenseFloat(seed: number, salt: number | string = 0): number {
  return mixDefenseSeed(seed, salt) / 0x100000000;
}

/** Deterministic signed float in [-1, 1]. */
export function deterministicDefenseSigned(seed: number, salt: number | string = 0): number {
  return deterministicDefenseFloat(seed, salt) * 2 - 1;
}

// ============================================================================
// Resource Ledger Helpers (Strict Real Costs, Zero Freebies)
// ============================================================================

export type DefenseResourceKey =
  | 'wood'
  | 'steel'
  | 'stone'
  | 'chemfuel'
  | 'component'
  | 'uranium'
  | 'plasteel'
  | 'silver';

export type DefenseResourceCost = Partial<Record<DefenseResourceKey, number>>;
export type DefenseResourcePool = Partial<Record<DefenseResourceKey, number>>;

export const DEFENSE_RESOURCE_KEYS: readonly DefenseResourceKey[] = [
  'wood',
  'steel',
  'stone',
  'chemfuel',
  'component',
  'uranium',
  'plasteel',
  'silver',
] as const;

export interface DefenseCostCheckResult {
  ok: boolean;
  missing: DefenseResourceCost;
}

export interface DefenseCostSpendResult {
  ok: boolean;
  spent: DefenseResourceCost;
  missing: DefenseResourceCost;
  remaining: DefenseResourcePool;
}

export function canAffordDefenseCost(
  pool: DefenseResourcePool,
  cost: DefenseResourceCost
): DefenseCostCheckResult {
  const missing: DefenseResourceCost = {};
  let ok = true;
  for (const key of DEFENSE_RESOURCE_KEYS) {
    const required = Math.max(0, Math.floor(cost[key] ?? 0));
    if (required <= 0) continue;
    const have = Math.max(0, Math.floor(pool[key] ?? 0));
    if (have < required) {
      missing[key] = required - have;
      ok = false;
    }
  }
  return { ok, missing };
}

/**
 * Pure resource spend helper: either debits the full cost cleanly or returns
 * `ok: false` leaving the pool unchanged (zero freebies, zero partial debits).
 */
export function spendDefenseCost(
  pool: DefenseResourcePool,
  cost: DefenseResourceCost
): DefenseCostSpendResult {
  const check = canAffordDefenseCost(pool, cost);
  const remaining: DefenseResourcePool = { ...pool };
  if (!check.ok) {
    return { ok: false, spent: {}, missing: check.missing, remaining };
  }
  const spent: DefenseResourceCost = {};
  for (const key of DEFENSE_RESOURCE_KEYS) {
    const required = Math.max(0, Math.floor(cost[key] ?? 0));
    if (required <= 0) continue;
    const have = Math.max(0, Math.floor(pool[key] ?? 0));
    remaining[key] = have - required;
    spent[key] = required;
  }
  return { ok: true, spent, missing: {}, remaining };
}

export function scaleDefenseCost(cost: DefenseResourceCost, count: number): DefenseResourceCost {
  const mult = Math.max(0, Math.floor(count));
  const scaled: DefenseResourceCost = {};
  for (const key of DEFENSE_RESOURCE_KEYS) {
    const unit = Math.max(0, Math.floor(cost[key] ?? 0));
    if (unit > 0 && mult > 0) {
      scaled[key] = unit * mult;
    }
  }
  return scaled;
}

// ============================================================================
// 1. Authentic RimWorld Directional Cover System (55% / 75% / 0%)
// ============================================================================

export type DefenseWallKind = 'wood_wall' | 'stone_wall' | 'steel_wall' | 'plasteel_wall';
export type DefenseLowCoverKind = 'sandbag' | 'barricade';
export type DefenseStructureCoverKind = DefenseWallKind | DefenseLowCoverKind | string;

export interface DefenseTileLike {
  structure?: { type: string; hp?: number; maxHp?: number } | null;
  natural?: string;
  fire?: number;
}

export interface DefenseGridLike {
  width: number;
  height: number;
  /** 2D row-major grid `tiles[y][x]` matching RimFront `GameState.tiles`. */
  tiles?: DefenseTileLike[][];
  /** Optional sparse getter for callers that do not pass a 2D array. */
  getTile?: (x: number, y: number) => DefenseTileLike | undefined;
}

export interface GridPoint {
  x: number;
  y: number;
}

export type DirectionalCoverCategory =
  | 'open_ground'
  | 'sandbag'
  | 'barricade'
  | 'wall_corner_peek'
  | 'solid_wall_blocked';

export interface DirectionalCoverResult {
  /** Authentic RimWorld directional cover percentage: 0, 55, or 75. */
  coverPct: number;
  /** Cover as fraction in [0, 0.75]. */
  coverFraction: number;
  category: DirectionalCoverCategory;
  /** Whether the cover tile itself blocks friendly line-of-sight along the firing lane. */
  blocksLineOfSight: boolean;
  /** Whether the defender can actively fire back (true for open, sandbag, barricade, wall corner-peek). */
  canPeekAndFire: boolean;
  /** The structure type providing cover, if any. */
  coverStructure: DefenseStructureCoverKind | null;
  /** Coordinate of the cover tile protecting the defender, if any. */
  coverTile: GridPoint | null;
  /** Adjacent open firing tile used when corner-peeking around a wall. */
  peekTile: GridPoint | null;
  /** Short human-readable explanation for UI tooltips / combat logs. */
  summary: string;
}

const WALL_SET = new Set<string>(['wood_wall', 'stone_wall', 'steel_wall', 'plasteel_wall']);
const BLAST_WALL_SET = new Set<string>(['stone_wall', 'steel_wall', 'plasteel_wall']);
const LOW_COVER_SET = new Set<string>(['sandbag', 'barricade']);

export function isDefenseWallType(structureType: string | null | undefined): structureType is DefenseWallKind {
  return typeof structureType === 'string' && WALL_SET.has(structureType);
}

export function isBlastWallType(
  structureType: string | null | undefined
): structureType is 'stone_wall' | 'steel_wall' | 'plasteel_wall' {
  return typeof structureType === 'string' && BLAST_WALL_SET.has(structureType);
}

export function isLowCoverType(
  structureType: string | null | undefined
): structureType is DefenseLowCoverKind {
  return typeof structureType === 'string' && LOW_COVER_SET.has(structureType);
}

function readGridTile(grid: DefenseGridLike, x: number, y: number): DefenseTileLike | undefined {
  if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return undefined;
  if (grid.getTile) return grid.getTile(x, y);
  return grid.tiles?.[y]?.[x];
}

function tileStructureType(tile: DefenseTileLike | undefined): string | null {
  if (!tile?.structure) return null;
  if (typeof tile.structure.hp === 'number' && tile.structure.hp <= 0) return null;
  return tile.structure.type;
}

function isTileOpaqueWall(tile: DefenseTileLike | undefined): boolean {
  if (!tile) return true; // Map boundary blocks peeking off-map.
  const sType = tileStructureType(tile);
  if (isDefenseWallType(sType)) return true;
  if (tile.natural === 'rock' || tile.natural === 'steel_ore') return true;
  return false;
}

function isTileOpenFiringLane(tile: DefenseTileLike | undefined): boolean {
  if (!tile) return false;
  // Open ground, sandbags, barricades, and traps do not block line-of-sight or peek lean.
  return !isTileOpaqueWall(tile);
}

/**
 * Checks whether friendly line-of-sight from (fromX, fromY) to (toX, toY) is
 * clear. Sandbags and barricades NEVER block friendly line-of-sight; solid walls
 * and rock formations do.
 */
export function hasFriendlyLineOfSight(
  grid: DefenseGridLike,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): boolean {
  const x0 = Math.floor(fromX);
  const y0 = Math.floor(fromY);
  const x1 = Math.floor(toX);
  const y1 = Math.floor(toY);

  if (x0 === x1 && y0 === y1) return true;

  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let cx = x0;
  let cy = y0;

  while (cx !== x1 || cy !== y1) {
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
    if (cx === x1 && cy === y1) break;
    const tile = readGridTile(grid, cx, cy);
    // Low cover (sandbag/barricade) explicitly does NOT block friendly LoS.
    if (isTileOpaqueWall(tile)) {
      return false;
    }
  }
  return true;
}

/**
 * Computes authentic RimWorld directional cover percentage for a defender at
 * `(defenderX, defenderY)` receiving fire from `(attackerX, attackerY)`:
 * - `sandbag` / `barricade` between defender & attacker -> **55%** cover,
 *   without blocking friendly line-of-sight.
 * - `wood_wall` / `stone_wall` / `steel_wall` / `plasteel_wall` between
 *   defender & attacker WITH an adjacent open firing tile to lean/peek out ->
 *   **75%** corner-peek directional cover.
 * - Open ground or flanked cover on the opposite side -> **0%** (zero free cover).
 * - Solid unbroken wall with no adjacent peek lane -> blocks line of sight
 *   (`canPeekAndFire: false`, `coverPct: 0` active firing cover).
 */
export function computeDirectionalCoverPct(
  grid: DefenseGridLike,
  defender: GridPoint,
  attacker: GridPoint
): DirectionalCoverResult {
  const px = Math.floor(defender.x);
  const py = Math.floor(defender.y);
  const ax = attacker.x;
  const ay = attacker.y;

  const vx = ax - defender.x;
  const vy = ay - defender.y;
  const dist = Math.hypot(vx, vy);
  if (dist < 0.001) {
    return {
      coverPct: COVER_OPEN_GROUND_PCT,
      coverFraction: 0,
      category: 'open_ground',
      blocksLineOfSight: false,
      canPeekAndFire: true,
      coverStructure: null,
      coverTile: null,
      peekTile: null,
      summary: 'Point-blank engagement (0% directional cover).',
    };
  }

  const ux = vx / dist;
  const uy = vy / dist;

  let bestWallPeek: DirectionalCoverResult | null = null;
  let bestWallPeekDot = -1;
  let bestLowCover: DirectionalCoverResult | null = null;
  let bestLowCoverDot = -1;
  let blockedWallCandidate: { tile: GridPoint; structure: DefenseWallKind; dot: number } | null = null;

  const cardinals: ReadonlyArray<readonly [number, number]> = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ];

  for (const [cx, cy] of cardinals) {
    const dot = cx * ux + cy * uy;
    // Directional sector: cover tile must sit on the attacker-facing side.
    if (dot <= 0.25) continue;

    const tx = px + cx;
    const ty = py + cy;
    const tile = readGridTile(grid, tx, ty);
    const sType = tileStructureType(tile);
    if (!sType) continue;

    if (isDefenseWallType(sType)) {
      // Check perpendicular adjacent tiles for a valid corner-peek firing lane.
      const perps: ReadonlyArray<readonly [number, number]> =
        cx === 0
          ? [
              [-1, 0],
              [1, 0],
            ]
          : [
              [0, -1],
              [0, 1],
            ];

      let chosenPeek: GridPoint | null = null;
      let chosenPeekScore = -Infinity;
      for (const [sx, sy] of perps) {
        const leanTile = readGridTile(grid, px + sx, py + sy);
        const cornerLaneTile = readGridTile(grid, tx + sx, ty + sy);
        if (isTileOpenFiringLane(leanTile) && isTileOpenFiringLane(cornerLaneTile)) {
          // Prefer the peek side closer to the attacker's lateral angle.
          const lateralAlign = sx * ux + sy * uy;
          if (lateralAlign > chosenPeekScore) {
            chosenPeekScore = lateralAlign;
            chosenPeek = { x: px + sx, y: py + sy };
          }
        }
      }

      if (chosenPeek) {
        if (dot > bestWallPeekDot) {
          bestWallPeekDot = dot;
          bestWallPeek = {
            coverPct: COVER_WALL_CORNER_PEEK_PCT,
            coverFraction: COVER_WALL_CORNER_PEEK_PCT / 100,
            category: 'wall_corner_peek',
            blocksLineOfSight: false,
            canPeekAndFire: true,
            coverStructure: sType,
            coverTile: { x: tx, y: ty },
            peekTile: chosenPeek,
            summary: `Wall corner-peek (${COVER_WALL_CORNER_PEEK_PCT}% directional cover via adjacent open firing tile).`,
          };
        }
      } else if (!blockedWallCandidate || dot > blockedWallCandidate.dot) {
        blockedWallCandidate = { tile: { x: tx, y: ty }, structure: sType, dot };
      }
    } else if (isLowCoverType(sType)) {
      if (dot > bestLowCoverDot) {
        bestLowCoverDot = dot;
        bestLowCover = {
          coverPct: COVER_LOW_BARRICADE_PCT,
          coverFraction: COVER_LOW_BARRICADE_PCT / 100,
          category: sType,
          blocksLineOfSight: false,
          canPeekAndFire: true,
          coverStructure: sType,
          coverTile: { x: tx, y: ty },
          peekTile: null,
          summary: `${sType === 'sandbag' ? 'Sandbag' : 'Barricade'} emplacement (${COVER_LOW_BARRICADE_PCT}% directional cover, clear line of sight).`,
        };
      }
    }
  }

  // Also check direct diagonal cover when attacker approaches strictly diagonally
  // and no cardinal solid wall already seals the front firing line.
  const diagonals: ReadonlyArray<readonly [number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  for (const [dx, dy] of diagonals) {
    const dot = (dx * ux + dy * uy) / Math.SQRT2;
    if (dot <= 0.72) continue;
    const tx = px + dx;
    const ty = py + dy;
    const tile = readGridTile(grid, tx, ty);
    const sType = tileStructureType(tile);
    if (!sType) continue;

    if (isDefenseWallType(sType) && !bestWallPeek && !blockedWallCandidate) {
      const sideAPos = { x: px + dx, y: py };
      const sideBPos = { x: px, y: py + dy };
      const sideAOpen =
        isTileOpenFiringLane(readGridTile(grid, sideAPos.x, sideAPos.y)) &&
        hasFriendlyLineOfSight(grid, sideAPos.x, sideAPos.y, ax, ay);
      const sideBOpen =
        isTileOpenFiringLane(readGridTile(grid, sideBPos.x, sideBPos.y)) &&
        hasFriendlyLineOfSight(grid, sideBPos.x, sideBPos.y, ax, ay);
      if (sideAOpen || sideBOpen) {
        const peekTile = sideAOpen ? sideAPos : sideBPos;
        bestWallPeek = {
          coverPct: COVER_WALL_CORNER_PEEK_PCT,
          coverFraction: COVER_WALL_CORNER_PEEK_PCT / 100,
          category: 'wall_corner_peek',
          blocksLineOfSight: false,
          canPeekAndFire: true,
          coverStructure: sType,
          coverTile: { x: tx, y: ty },
          peekTile,
          summary: `Diagonal wall corner-peek (${COVER_WALL_CORNER_PEEK_PCT}% directional cover).`,
        };
      }
    } else if (isLowCoverType(sType) && !bestLowCover) {
      bestLowCover = {
        coverPct: COVER_LOW_BARRICADE_PCT,
        coverFraction: COVER_LOW_BARRICADE_PCT / 100,
        category: sType,
        blocksLineOfSight: false,
        canPeekAndFire: true,
        coverStructure: sType,
        coverTile: { x: tx, y: ty },
        peekTile: null,
        summary: `Diagonal ${sType === 'sandbag' ? 'sandbag' : 'barricade'} cover (${COVER_LOW_BARRICADE_PCT}% directional cover, clear line of sight).`,
      };
    }
  }

  // RimWorld rule: take highest valid active cover (75% wall corner-peek beats 55% low cover).
  if (bestWallPeek) return bestWallPeek;
  if (bestLowCover) return bestLowCover;

  if (blockedWallCandidate) {
    return {
      coverPct: COVER_OPEN_GROUND_PCT,
      coverFraction: 0,
      category: 'solid_wall_blocked',
      blocksLineOfSight: true,
      canPeekAndFire: false,
      coverStructure: blockedWallCandidate.structure,
      coverTile: blockedWallCandidate.tile,
      peekTile: null,
      summary: 'Unbroken solid wall blocks line of sight (no adjacent open firing tile for corner-peek).',
    };
  }

  return {
    coverPct: COVER_OPEN_GROUND_PCT,
    coverFraction: 0,
    category: 'open_ground',
    blocksLineOfSight: false,
    canPeekAndFire: true,
    coverStructure: null,
    coverTile: null,
    peekTile: null,
    summary: 'Exposed in open ground (0% directional cover).',
  };
}

// ============================================================================
// 2. Authentic RimWorld Turret Catalog (6 Turrets + Mortar Artillery)
// ============================================================================

export type DefenseTurretKind =
  | 'mini_turret'
  | 'autocannon_turret'
  | 'uranium_slug_turret'
  | 'firefoam_turret'
  | 'rocketswarm_launcher'
  | 'mortar_battery';

export type MortarShellKind = 'he' | 'emp' | 'incendiary' | 'smoke';

export type TurretTacticalRole =
  | 'anti_infantry'
  | 'heavy_anti_armor'
  | 'sniper_anti_armor'
  | 'fire_suppression'
  | 'area_salvo'
  | 'indirect_artillery';

export interface DefenseTurretSpec {
  id: DefenseTurretKind;
  name: string;
  shortName: string;
  role: TurretTacticalRole;
  /** Power draw in Watts (0W for non-electric Mortar Battery). */
  powerDrawW: number;
  requiresPower: boolean;
  offlineDuringSolarFlare: boolean;
  /** Maximum engagement range in tiles (999 = map-wide for Mortar Battery). */
  range: number;
  minRange: number;
  mapWide: boolean;
  ignoresLineOfSight: boolean;
  burstCount: number;
  damagePerShot: number;
  /** Armor penetration [0..1]; subtracts directly from defender armor rating. */
  armorPenetration: number;
  stoppingPower: number;
  cooldownSeconds: number;
  /** False for Firefoam Turret (0 lethal damage). */
  lethal: boolean;
  /** Radius extinguished & coated with fire-retardant foam (Firefoam Turret). */
  extinguishRadius: number;
  /** Area splash radius per salvo (Rocketswarm Launcher). */
  salvoBlastRadius: number;
  /** True for Rocketswarm Launcher: fires once, then requires manual Chemfuel+Steel reload. */
  singleUsePerReload: boolean;
  /** Shots/uses per barrel or magazine before rearming. */
  barrelCapacity: number;
  maxHp: number;
  /** Explosion radius on destruction (0 for non-explosive Firefoam/Mortar). */
  explosionRadius: number;
  explosionDamage: number;
  buildCost: DefenseResourceCost;
  rearmCost: DefenseResourceCost;
  requiresOperator: boolean;
  supportedShells: readonly MortarShellKind[];
  requiresTech: string;
  color: string;
  description: string;
}

export const DEFENSE_TURRET_KINDS: readonly DefenseTurretKind[] = [
  'mini_turret',
  'autocannon_turret',
  'uranium_slug_turret',
  'firefoam_turret',
  'rocketswarm_launcher',
  'mortar_battery',
] as const;

export const DEFENSE_TURRET_CATALOG: Readonly<Record<DefenseTurretKind, DefenseTurretSpec>> = {
  mini_turret: {
    id: 'mini_turret',
    name: 'Mini-Turret',
    shortName: 'Mini',
    role: 'anti_infantry',
    powerDrawW: 80,
    requiresPower: true,
    offlineDuringSolarFlare: true,
    range: 12,
    minRange: 0,
    mapWide: false,
    ignoresLineOfSight: false,
    burstCount: 2,
    damagePerShot: 11,
    armorPenetration: 0.16,
    stoppingPower: 0.5,
    cooldownSeconds: 1.6,
    lethal: true,
    extinguishRadius: 0,
    salvoBlastRadius: 0,
    singleUsePerReload: false,
    barrelCapacity: 40,
    maxHp: 120,
    explosionRadius: 2.5,
    explosionDamage: 38,
    buildCost: { steel: 100, component: 3 },
    rearmCost: { steel: 12 },
    requiresOperator: false,
    supportedShells: [],
    requiresTech: 'precision_turrets',
    color: '#38bdf8',
    description:
      'Compact 80W light auto-turret firing 2-round bursts up to 12 tiles. Rearms with 12 Steel; explodes in a 2.5-tile radius if destroyed.',
  },
  autocannon_turret: {
    id: 'autocannon_turret',
    name: 'Autocannon Turret',
    shortName: 'Autocannon',
    role: 'heavy_anti_armor',
    powerDrawW: 150,
    requiresPower: true,
    offlineDuringSolarFlare: true,
    range: 18,
    minRange: 3,
    mapWide: false,
    ignoresLineOfSight: false,
    burstCount: 3,
    damagePerShot: 26,
    armorPenetration: 0.42,
    stoppingPower: 1.8,
    cooldownSeconds: 2.8,
    lethal: true,
    extinguishRadius: 0,
    salvoBlastRadius: 0,
    singleUsePerReload: false,
    barrelCapacity: 45,
    maxHp: 260,
    explosionRadius: 3.2,
    explosionDamage: 56,
    buildCost: { steel: 220, component: 5 },
    rearmCost: { steel: 25 },
    requiresOperator: false,
    supportedShells: [],
    requiresTech: 'precision_turrets',
    color: '#f59e0b',
    description:
      'Heavy 150W anti-armor turret firing 3-round high-penetration bursts out to 18 tiles. Rearms with 25 Steel; violent 3.2-tile explosion if destroyed.',
  },
  uranium_slug_turret: {
    id: 'uranium_slug_turret',
    name: 'Uranium Slug Turret',
    shortName: 'Slug Turret',
    role: 'sniper_anti_armor',
    powerDrawW: 200,
    requiresPower: true,
    offlineDuringSolarFlare: true,
    range: 24,
    minRange: 5,
    mapWide: false,
    ignoresLineOfSight: false,
    burstCount: 1,
    damagePerShot: 65,
    armorPenetration: 0.65,
    stoppingPower: 3.5,
    cooldownSeconds: 4.2,
    lethal: true,
    extinguishRadius: 0,
    salvoBlastRadius: 0,
    singleUsePerReload: false,
    barrelCapacity: 15,
    maxHp: 300,
    explosionRadius: 2.5,
    explosionDamage: 48,
    buildCost: { steel: 200, plasteel: 30, uranium: 40, component: 6 },
    rearmCost: { uranium: 15, steel: 10 },
    requiresOperator: false,
    supportedShells: [],
    requiresTech: 'precision_turrets',
    color: '#22c55e',
    description:
      'Long-range 200W sniper turret reaching 24 tiles with 65% armor penetration and massive stopping power against Mechanoids and heavy knights.',
  },
  firefoam_turret: {
    id: 'firefoam_turret',
    name: 'Firefoam Turret',
    shortName: 'Firefoam',
    role: 'fire_suppression',
    powerDrawW: 60,
    requiresPower: true,
    offlineDuringSolarFlare: true,
    range: 10,
    minRange: 0,
    mapWide: false,
    ignoresLineOfSight: false,
    burstCount: 1,
    damagePerShot: 0,
    armorPenetration: 0,
    stoppingPower: 0,
    cooldownSeconds: 2.0,
    lethal: false,
    extinguishRadius: 3.5,
    salvoBlastRadius: 0,
    singleUsePerReload: false,
    barrelCapacity: 8,
    maxHp: 140,
    explosionRadius: 0,
    explosionDamage: 0,
    buildCost: { steel: 75, chemfuel: 20, component: 2 },
    rearmCost: { chemfuel: 8, steel: 6 },
    requiresOperator: false,
    supportedShells: [],
    requiresTech: 'electricity',
    color: '#e2e8f0',
    description:
      'Non-lethal 60W fire-suppression turret (0 damage) that automatically extinguishes fires within 10 tiles and coats terrain in flame-blocking foam.',
  },
  rocketswarm_launcher: {
    id: 'rocketswarm_launcher',
    name: 'Rocketswarm Launcher',
    shortName: 'Rocketswarm',
    role: 'area_salvo',
    powerDrawW: 100,
    requiresPower: true,
    offlineDuringSolarFlare: true,
    range: 16,
    minRange: 4,
    mapWide: false,
    ignoresLineOfSight: false,
    burstCount: 9,
    damagePerShot: 28,
    armorPenetration: 0.35,
    stoppingPower: 2.2,
    cooldownSeconds: 1.0,
    lethal: true,
    extinguishRadius: 0,
    salvoBlastRadius: 3.5,
    singleUsePerReload: true,
    barrelCapacity: 1,
    maxHp: 220,
    explosionRadius: 3.5,
    explosionDamage: 62,
    buildCost: { steel: 180, chemfuel: 45, component: 4 },
    rearmCost: { chemfuel: 45, steel: 40 },
    requiresOperator: false,
    supportedShells: [],
    requiresTech: 'precision_turrets',
    color: '#ef4444',
    description:
      'Single-use 100W saturation rocket pod (range 16) that shreds dense Viking, Kingdom, or Mechanoid formations. Requires manual Chemfuel and Steel reload after firing.',
  },
  mortar_battery: {
    id: 'mortar_battery',
    name: 'Mortar Battery',
    shortName: 'Mortar',
    role: 'indirect_artillery',
    powerDrawW: 0,
    requiresPower: false,
    offlineDuringSolarFlare: false,
    range: 999,
    minRange: 6,
    mapWide: true,
    ignoresLineOfSight: true,
    burstCount: 1,
    damagePerShot: 55,
    armorPenetration: 0.42,
    stoppingPower: 2.6,
    cooldownSeconds: 7.5,
    lethal: true,
    extinguishRadius: 0,
    salvoBlastRadius: 3.0,
    singleUsePerReload: false,
    barrelCapacity: 20,
    maxHp: 180,
    explosionRadius: 0,
    explosionDamage: 0,
    buildCost: { steel: 150, wood: 30, component: 4 },
    rearmCost: { steel: 15 },
    requiresOperator: true,
    supportedShells: ['he', 'emp', 'incendiary', 'smoke'],
    requiresTech: 'precision_turrets',
    color: '#f97316',
    description:
      'Non-electric 0W indirect artillery capable of map-wide bombardment even during solar flares, firing craftable HE, EMP, Incendiary, and Smoke shells.',
  },
};

export interface MortarShellSpec {
  id: MortarShellKind;
  name: string;
  craftCost: DefenseResourceCost;
  blastRadius: number;
  damage: number;
  armorPenetration: number;
  stoppingPower: number;
  empStunSeconds: number;
  stripsShieldBelt: boolean;
  ignitesFire: boolean;
  fireIntensity: number;
  smokeDurationSeconds: number;
  smokeAccuracyPenaltyPct: number;
  color: string;
  description: string;
}

export const MORTAR_SHELL_KINDS: readonly MortarShellKind[] = [
  'he',
  'emp',
  'incendiary',
  'smoke',
] as const;

export const MORTAR_SHELL_CATALOG: Readonly<Record<MortarShellKind, MortarShellSpec>> = {
  he: {
    id: 'he',
    name: 'High-Explosive Shell',
    craftCost: { steel: 15, chemfuel: 15 },
    blastRadius: 3.0,
    damage: 55,
    armorPenetration: 0.42,
    stoppingPower: 2.6,
    empStunSeconds: 0,
    stripsShieldBelt: false,
    ignitesFire: false,
    fireIntensity: 0,
    smokeDurationSeconds: 0,
    smokeAccuracyPenaltyPct: 0,
    color: '#f97316',
    description: 'High-explosive shrapnel shell that shatters siege lines and armored raiders.',
  },
  emp: {
    id: 'emp',
    name: 'EMP Shell',
    craftCost: { steel: 15, component: 1 },
    blastRadius: 4.5,
    damage: 0,
    armorPenetration: 1.0,
    stoppingPower: 0,
    empStunSeconds: 18,
    stripsShieldBelt: true,
    ignitesFire: false,
    fireIntensity: 0,
    smokeDurationSeconds: 0,
    smokeAccuracyPenaltyPct: 0,
    color: '#38bdf8',
    description: 'Electromagnetic pulse shell that stuns Mechanoids and instantly disables Spacer shield belts.',
  },
  incendiary: {
    id: 'incendiary',
    name: 'Incendiary Shell',
    craftCost: { steel: 15, chemfuel: 20 },
    blastRadius: 3.2,
    damage: 18,
    armorPenetration: 0.15,
    stoppingPower: 0.8,
    empStunSeconds: 0,
    stripsShieldBelt: false,
    ignitesFire: true,
    fireIntensity: 0.85,
    smokeDurationSeconds: 0,
    smokeAccuracyPenaltyPct: 0,
    color: '#ef4444',
    description: 'Chemfuel firebomb shell that blankets staging corridors in intense flames.',
  },
  smoke: {
    id: 'smoke',
    name: 'Smoke Shell',
    craftCost: { steel: 10, chemfuel: 10 },
    blastRadius: 4.0,
    damage: 0,
    armorPenetration: 0,
    stoppingPower: 0,
    empStunSeconds: 0,
    stripsShieldBelt: false,
    ignitesFire: false,
    fireIntensity: 0,
    smokeDurationSeconds: 28,
    smokeAccuracyPenaltyPct: SMOKE_RANGED_ACCURACY_PENALTY_PCT,
    color: '#94a3b8',
    description: 'Concealment smoke shell that drops a tactical smoke cloud cutting hostile ranged accuracy by 45%.',
  },
};

// ============================================================================
// 3. Spike Traps & 5 Authentic IED Mines (`DEFENSE_TRAP_CATALOG`)
// ============================================================================

export type DefenseTrapKind =
  | 'spike_trap'
  | 'ied_he'
  | 'ied_emp'
  | 'ied_firefoam'
  | 'ied_incendiary'
  | 'ied_smoke';

export type SpikeTrapMaterial = 'wood' | 'stone' | 'steel' | 'plasteel';

export interface SpikeTrapMaterialProfile {
  material: SpikeTrapMaterial;
  label: string;
  sharpDamage: number;
  armorPenetration: number;
  buildCost: DefenseResourceCost;
  rearmCost: DefenseResourceCost;
  maxHp: number;
}

export const SPIKE_TRAP_MATERIALS: Readonly<Record<SpikeTrapMaterial, SpikeTrapMaterialProfile>> = {
  wood: {
    material: 'wood',
    label: 'Wooden Spike Trap',
    sharpDamage: 45,
    armorPenetration: 0.14,
    buildCost: { wood: 45 },
    rearmCost: { wood: 30 },
    maxHp: 60,
  },
  stone: {
    material: 'stone',
    label: 'Stone Spike Trap',
    sharpDamage: 65,
    armorPenetration: 0.22,
    buildCost: { stone: 45 },
    rearmCost: { stone: 30 },
    maxHp: 95,
  },
  steel: {
    material: 'steel',
    label: 'Steel Spike Trap',
    sharpDamage: 100,
    armorPenetration: 0.35,
    buildCost: { steel: 45 },
    rearmCost: { steel: 30 },
    maxHp: 120,
  },
  plasteel: {
    material: 'plasteel',
    label: 'Plasteel Spike Trap',
    sharpDamage: 130,
    armorPenetration: 0.5,
    buildCost: { plasteel: 45 },
    rearmCost: { plasteel: 30 },
    maxHp: 170,
  },
};

export interface DefenseTrapSpec {
  id: DefenseTrapKind;
  name: string;
  shortName: string;
  isIed: boolean;
  materialScaled: boolean;
  defaultMaterial: SpikeTrapMaterial;
  damage: number;
  armorPenetration: number;
  stoppingPower: number;
  blastRadius: number;
  lethal: boolean;
  empStunSeconds: number;
  stripsShieldBelt: boolean;
  extinguishRadius: number;
  autoTriggerOnFire: boolean;
  ignitesTargets: boolean;
  ignitedSeconds: number;
  fireIntensity: number;
  smokeDurationSeconds: number;
  smokeAccuracyPenaltyPct: number;
  buildCost: DefenseResourceCost;
  rearmCost: DefenseResourceCost;
  maxHp: number;
  color: string;
  description: string;
}

export const DEFENSE_TRAP_KINDS: readonly DefenseTrapKind[] = [
  'spike_trap',
  'ied_he',
  'ied_emp',
  'ied_firefoam',
  'ied_incendiary',
  'ied_smoke',
] as const;

export const DEFENSE_TRAP_CATALOG: Readonly<Record<DefenseTrapKind, DefenseTrapSpec>> = {
  spike_trap: {
    id: 'spike_trap',
    name: 'Spike Trap',
    shortName: 'Spikes',
    isIed: false,
    materialScaled: true,
    defaultMaterial: 'steel',
    damage: SPIKE_TRAP_MATERIALS.steel.sharpDamage,
    armorPenetration: SPIKE_TRAP_MATERIALS.steel.armorPenetration,
    stoppingPower: 1.5,
    blastRadius: 0,
    lethal: true,
    empStunSeconds: 0,
    stripsShieldBelt: false,
    extinguishRadius: 0,
    autoTriggerOnFire: false,
    ignitesTargets: false,
    ignitedSeconds: 0,
    fireIntensity: 0,
    smokeDurationSeconds: 0,
    smokeAccuracyPenaltyPct: 0,
    buildCost: SPIKE_TRAP_MATERIALS.steel.buildCost,
    rearmCost: SPIKE_TRAP_MATERIALS.steel.rearmCost,
    maxHp: SPIKE_TRAP_MATERIALS.steel.maxHp,
    color: '#cbd5e1',
    description:
      'Spring-loaded sharp spikes whose damage and armor penetration scale by Wood, Stone, Steel, or Plasteel construction. Rearms with real materials.',
  },
  ied_he: {
    id: 'ied_he',
    name: 'High-Explosive IED',
    shortName: 'HE IED',
    isIed: true,
    materialScaled: false,
    defaultMaterial: 'steel',
    damage: 58,
    armorPenetration: 0.4,
    stoppingPower: 2.5,
    blastRadius: 2.9,
    lethal: true,
    empStunSeconds: 0,
    stripsShieldBelt: false,
    extinguishRadius: 0,
    autoTriggerOnFire: false,
    ignitesTargets: false,
    ignitedSeconds: 0,
    fireIntensity: 0,
    smokeDurationSeconds: 0,
    smokeAccuracyPenaltyPct: 0,
    buildCost: { steel: 20, chemfuel: 20 },
    rearmCost: { steel: 15, chemfuel: 20 },
    maxHp: 50,
    color: '#f97316',
    description:
      'Steel and chemfuel pressure mine that detonates in a 2.9-tile blast against breacher squads and infantry.',
  },
  ied_emp: {
    id: 'ied_emp',
    name: 'EMP IED',
    shortName: 'EMP IED',
    isIed: true,
    materialScaled: false,
    defaultMaterial: 'steel',
    damage: 0,
    armorPenetration: 1.0,
    stoppingPower: 0,
    blastRadius: 4.9,
    lethal: false,
    empStunSeconds: 20,
    stripsShieldBelt: true,
    extinguishRadius: 0,
    autoTriggerOnFire: false,
    ignitesTargets: false,
    ignitedSeconds: 0,
    fireIntensity: 0,
    smokeDurationSeconds: 0,
    smokeAccuracyPenaltyPct: 0,
    buildCost: { steel: 20, component: 2 },
    rearmCost: { steel: 15, component: 2 },
    maxHp: 50,
    color: '#38bdf8',
    description:
      'Electromagnetic pulse mine that stuns Mechanoids for 20 seconds and instantly disables Spacer shield belts.',
  },
  ied_firefoam: {
    id: 'ied_firefoam',
    name: 'Firefoam IED',
    shortName: 'Foam IED',
    isIed: true,
    materialScaled: false,
    defaultMaterial: 'steel',
    damage: 0,
    armorPenetration: 0,
    stoppingPower: 0,
    blastRadius: IED_FIREFOAM_EXTINGUISH_RADIUS,
    lethal: false,
    empStunSeconds: 0,
    stripsShieldBelt: false,
    extinguishRadius: IED_FIREFOAM_EXTINGUISH_RADIUS,
    autoTriggerOnFire: true,
    ignitesTargets: false,
    ignitedSeconds: 0,
    fireIntensity: 0,
    smokeDurationSeconds: 0,
    smokeAccuracyPenaltyPct: 0,
    buildCost: { steel: 15, chemfuel: 15 },
    rearmCost: { steel: 10, chemfuel: 15 },
    maxHp: 50,
    color: '#f8fafc',
    description:
      'Auto-triggering fire-retardant mine that extinguishes all flames in a 4-tile radius and prevents wildfire spread.',
  },
  ied_incendiary: {
    id: 'ied_incendiary',
    name: 'Incendiary IED',
    shortName: 'Fire IED',
    isIed: true,
    materialScaled: false,
    defaultMaterial: 'steel',
    damage: 20,
    armorPenetration: 0.15,
    stoppingPower: 0.8,
    blastRadius: 2.8,
    lethal: true,
    empStunSeconds: 0,
    stripsShieldBelt: false,
    extinguishRadius: 0,
    autoTriggerOnFire: false,
    ignitesTargets: true,
    ignitedSeconds: 12,
    fireIntensity: 0.9,
    smokeDurationSeconds: 0,
    smokeAccuracyPenaltyPct: 0,
    buildCost: { steel: 15, chemfuel: 25 },
    rearmCost: { steel: 10, chemfuel: 25 },
    maxHp: 50,
    color: '#ef4444',
    description:
      'Chemfuel incendiary mine that ignites raiders and chokes killbox corridors with roaring fire.',
  },
  ied_smoke: {
    id: 'ied_smoke',
    name: 'Smoke IED',
    shortName: 'Smoke IED',
    isIed: true,
    materialScaled: false,
    defaultMaterial: 'steel',
    damage: 0,
    armorPenetration: 0,
    stoppingPower: 0,
    blastRadius: 4.0,
    lethal: false,
    empStunSeconds: 0,
    stripsShieldBelt: false,
    extinguishRadius: 0,
    autoTriggerOnFire: false,
    ignitesTargets: false,
    ignitedSeconds: 0,
    fireIntensity: 0,
    smokeDurationSeconds: 30,
    smokeAccuracyPenaltyPct: SMOKE_RANGED_ACCURACY_PENALTY_PCT,
    buildCost: { steel: 15, chemfuel: 12 },
    rearmCost: { steel: 10, chemfuel: 12 },
    maxHp: 50,
    color: '#94a3b8',
    description:
      'Tactical concealment mine that drops a 4-tile smoke cloud reducing enemy ranged accuracy by 45%.',
  },
};

// ============================================================================
// Runtime State Types & Constructors
// ============================================================================

export type RaiderFactionArchetype = 'kingdom' | 'viking' | 'spacer' | 'mechanoid';

export interface DefenseTurretInstance {
  id: string;
  kind: DefenseTurretKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  ammoRemaining: number;
  cooldownRemaining: number;
  needsManualReload: boolean;
  enabled: boolean;
  destroyed: boolean;
  kills: number;
}

export interface DefenseTrapInstance {
  id: string;
  kind: DefenseTrapKind;
  material: SpikeTrapMaterial;
  x: number;
  y: number;
  armed: boolean;
  triggeredCount: number;
}

export interface TacticalSmokeCloud {
  id: string;
  x: number;
  y: number;
  radius: number;
  remainingSeconds: number;
  accuracyPenaltyPct: number;
}

export interface FirefoamZone {
  id: string;
  x: number;
  y: number;
  radius: number;
  remainingSeconds: number;
}

export interface DefenseCombatantLike {
  id: string;
  name?: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  /** Armor rating in [0..1] (e.g. 0.55 = 55% sharp/blast armor). Zero enemy nerfs! */
  armorRating?: number;
  factionArchetype?: RaiderFactionArchetype;
  isMechanoid?: boolean;
  hasShieldBelt?: boolean;
  shieldBeltHp?: number;
  shieldBeltDisabledSeconds?: number;
  empStunSeconds?: number;
  ignitedSeconds?: number;
  staggerSeconds?: number;
}

export interface ActiveFireTile {
  x: number;
  y: number;
  intensity: number; // 0..1
}

export interface LayeredDefenseState {
  version: number;
  nextId: number;
  turrets: DefenseTurretInstance[];
  traps: DefenseTrapInstance[];
  shellStockpile: Record<MortarShellKind, number>;
  smokeClouds: TacticalSmokeCloud[];
  firefoamZones: FirefoamZone[];
}

export function createInitialLayeredDefenseState(): LayeredDefenseState {
  return {
    version: LAYERED_DEFENSE_SAVE_VERSION,
    nextId: 1,
    turrets: [],
    traps: [],
    shellStockpile: {
      he: 0,
      emp: 0,
      incendiary: 0,
      smoke: 0,
    },
    smokeClouds: [],
    firefoamZones: [],
  };
}

function allocId(state: LayeredDefenseState, prefix: string): string {
  const id = `${prefix}${state.nextId}`;
  state.nextId += 1;
  return id;
}

// ============================================================================
// Building, Rearming & Shell Crafting (Strict Real Costs)
// ============================================================================

export interface BuildTurretResult {
  ok: boolean;
  reason?: 'tile_occupied' | 'insufficient_resources';
  turret?: DefenseTurretInstance;
  spent: DefenseResourceCost;
  missing: DefenseResourceCost;
  remainingResources: DefenseResourcePool;
}

export function buildDefenseTurret(
  state: LayeredDefenseState,
  kind: DefenseTurretKind,
  x: number,
  y: number,
  resources: DefenseResourcePool
): BuildTurretResult {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  const occupied = state.turrets.some((t) => !t.destroyed && t.x === tx && t.y === ty);
  if (occupied) {
    return {
      ok: false,
      reason: 'tile_occupied',
      spent: {},
      missing: {},
      remainingResources: { ...resources },
    };
  }
  const spec = DEFENSE_TURRET_CATALOG[kind];
  const payment = spendDefenseCost(resources, spec.buildCost);
  if (!payment.ok) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      spent: {},
      missing: payment.missing,
      remainingResources: payment.remaining,
    };
  }

  const turret: DefenseTurretInstance = {
    id: allocId(state, 't'),
    kind,
    x: tx,
    y: ty,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    ammoRemaining: spec.barrelCapacity,
    cooldownRemaining: 0,
    needsManualReload: false,
    enabled: true,
    destroyed: false,
    kills: 0,
  };
  state.turrets.push(turret);
  return {
    ok: true,
    turret,
    spent: payment.spent,
    missing: {},
    remainingResources: payment.remaining,
  };
}

export interface RearmTurretResult {
  ok: boolean;
  reason?: 'not_found' | 'turret_destroyed' | 'already_full' | 'insufficient_resources';
  turret?: DefenseTurretInstance;
  spent: DefenseResourceCost;
  missing: DefenseResourceCost;
  remainingResources: DefenseResourcePool;
}

export function rearmDefenseTurret(
  state: LayeredDefenseState,
  turretId: string,
  resources: DefenseResourcePool
): RearmTurretResult {
  const turret = state.turrets.find((t) => t.id === turretId);
  if (!turret) {
    return {
      ok: false,
      reason: 'not_found',
      spent: {},
      missing: {},
      remainingResources: { ...resources },
    };
  }
  if (turret.destroyed || turret.hp <= 0) {
    return {
      ok: false,
      reason: 'turret_destroyed',
      turret,
      spent: {},
      missing: {},
      remainingResources: { ...resources },
    };
  }
  const spec = DEFENSE_TURRET_CATALOG[turret.kind];
  if (!turret.needsManualReload && turret.ammoRemaining >= spec.barrelCapacity) {
    return {
      ok: false,
      reason: 'already_full',
      turret,
      spent: {},
      missing: {},
      remainingResources: { ...resources },
    };
  }

  const payment = spendDefenseCost(resources, spec.rearmCost);
  if (!payment.ok) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      turret,
      spent: {},
      missing: payment.missing,
      remainingResources: payment.remaining,
    };
  }

  turret.ammoRemaining = spec.barrelCapacity;
  turret.needsManualReload = false;
  return {
    ok: true,
    turret,
    spent: payment.spent,
    missing: {},
    remainingResources: payment.remaining,
  };
}

export interface CraftMortarShellResult {
  ok: boolean;
  reason?: 'invalid_count' | 'insufficient_resources';
  crafted: number;
  shellKind: MortarShellKind;
  newStockpile: number;
  spent: DefenseResourceCost;
  missing: DefenseResourceCost;
  remainingResources: DefenseResourcePool;
}

export function craftMortarShell(
  state: LayeredDefenseState,
  shellKind: MortarShellKind,
  count: number,
  resources: DefenseResourcePool
): CraftMortarShellResult {
  const qty = Math.floor(count);
  if (qty <= 0) {
    return {
      ok: false,
      reason: 'invalid_count',
      crafted: 0,
      shellKind,
      newStockpile: state.shellStockpile[shellKind],
      spent: {},
      missing: {},
      remainingResources: { ...resources },
    };
  }

  const spec = MORTAR_SHELL_CATALOG[shellKind];
  const totalCost = scaleDefenseCost(spec.craftCost, qty);
  const payment = spendDefenseCost(resources, totalCost);
  if (!payment.ok) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      crafted: 0,
      shellKind,
      newStockpile: state.shellStockpile[shellKind],
      spent: {},
      missing: payment.missing,
      remainingResources: payment.remaining,
    };
  }

  state.shellStockpile[shellKind] += qty;
  return {
    ok: true,
    crafted: qty,
    shellKind,
    newStockpile: state.shellStockpile[shellKind],
    spent: payment.spent,
    missing: {},
    remainingResources: payment.remaining,
  };
}

export function getTrapBuildCost(
  kind: DefenseTrapKind,
  material: SpikeTrapMaterial = 'steel'
): DefenseResourceCost {
  if (kind === 'spike_trap') {
    return SPIKE_TRAP_MATERIALS[material].buildCost;
  }
  return DEFENSE_TRAP_CATALOG[kind].buildCost;
}

export function getTrapRearmCost(
  kind: DefenseTrapKind,
  material: SpikeTrapMaterial = 'steel'
): DefenseResourceCost {
  if (kind === 'spike_trap') {
    return SPIKE_TRAP_MATERIALS[material].rearmCost;
  }
  return DEFENSE_TRAP_CATALOG[kind].rearmCost;
}

export interface BuildTrapResult {
  ok: boolean;
  reason?: 'tile_occupied' | 'insufficient_resources';
  trap?: DefenseTrapInstance;
  spent: DefenseResourceCost;
  missing: DefenseResourceCost;
  remainingResources: DefenseResourcePool;
}

export function buildDefenseTrap(
  state: LayeredDefenseState,
  kind: DefenseTrapKind,
  x: number,
  y: number,
  resources: DefenseResourcePool,
  material?: SpikeTrapMaterial
): BuildTrapResult {
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  const occupied = state.traps.some((tr) => tr.x === tx && tr.y === ty);
  if (occupied) {
    return {
      ok: false,
      reason: 'tile_occupied',
      spent: {},
      missing: {},
      remainingResources: { ...resources },
    };
  }

  const spec = DEFENSE_TRAP_CATALOG[kind];
  const resolvedMaterial: SpikeTrapMaterial = spec.materialScaled
    ? (material ?? spec.defaultMaterial)
    : spec.defaultMaterial;
  const cost = getTrapBuildCost(kind, resolvedMaterial);
  const payment = spendDefenseCost(resources, cost);
  if (!payment.ok) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      spent: {},
      missing: payment.missing,
      remainingResources: payment.remaining,
    };
  }

  const trap: DefenseTrapInstance = {
    id: allocId(state, 'p'),
    kind,
    material: resolvedMaterial,
    x: tx,
    y: ty,
    armed: true,
    triggeredCount: 0,
  };
  state.traps.push(trap);
  return {
    ok: true,
    trap,
    spent: payment.spent,
    missing: {},
    remainingResources: payment.remaining,
  };
}

export interface RearmTrapResult {
  ok: boolean;
  reason?: 'not_found' | 'already_armed' | 'insufficient_resources';
  trap?: DefenseTrapInstance;
  spent: DefenseResourceCost;
  missing: DefenseResourceCost;
  remainingResources: DefenseResourcePool;
}

export function rearmDefenseTrap(
  state: LayeredDefenseState,
  trapId: string,
  resources: DefenseResourcePool
): RearmTrapResult {
  const trap = state.traps.find((tr) => tr.id === trapId);
  if (!trap) {
    return {
      ok: false,
      reason: 'not_found',
      spent: {},
      missing: {},
      remainingResources: { ...resources },
    };
  }
  if (trap.armed) {
    return {
      ok: false,
      reason: 'already_armed',
      trap,
      spent: {},
      missing: {},
      remainingResources: { ...resources },
    };
  }
  const cost = getTrapRearmCost(trap.kind, trap.material);
  const payment = spendDefenseCost(resources, cost);
  if (!payment.ok) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      trap,
      spent: {},
      missing: payment.missing,
      remainingResources: payment.remaining,
    };
  }
  trap.armed = true;
  return {
    ok: true,
    trap,
    spent: payment.spent,
    missing: {},
    remainingResources: payment.remaining,
  };
}

// ============================================================================
// 4. Armor Penetration, Smoke Accuracy & Firefoam Wildfire Rules
// ============================================================================

/**
 * Authentic RimWorld armor mitigation formula (zero enemy nerfs):
 * - Effective armor = max(0, targetArmor - armorPenetration)
 * - Damage scales linearly against effective armor down to a 15% deflection floor
 *   when heavily out-armored, so high-AP turrets (Autocannon 0.42, Uranium Slug 0.65)
 *   and Steel/Plasteel traps genuinely outperform low-AP weapons vs armored foes.
 */
export function computeArmorMitigatedDamage(
  rawDamage: number,
  armorPenetration: number,
  targetArmorRating = 0
): { finalDamage: number; effectiveArmor: number; mitigatedDamage: number } {
  if (rawDamage <= 0) {
    return { finalDamage: 0, effectiveArmor: 0, mitigatedDamage: 0 };
  }
  const armor = clamp(targetArmorRating, 0, 1);
  const ap = clamp(armorPenetration, 0, 1);
  const effectiveArmor = Math.max(0, armor - ap);
  const multiplier = clamp(1 - effectiveArmor * 0.85, 0.15, 1);
  const finalDamage = Math.max(1, Math.round(rawDamage * multiplier));
  return {
    finalDamage,
    effectiveArmor: round2(effectiveArmor),
    mitigatedDamage: Math.max(0, Math.round(rawDamage) - finalDamage),
  };
}

/** Distance from point (px, py) to line segment (x1, y1)-(x2, y2). */
function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-9) return Math.hypot(px - x1, py - y1);
  const t = clamp(((px - x1) * vx + (py - y1) * vy) / lenSq, 0, 1);
  const projX = x1 + t * vx;
  const projY = y1 + t * vy;
  return Math.hypot(px - projX, py - projY);
}

export function isTileInSmokeCloud(state: LayeredDefenseState, x: number, y: number): boolean {
  return state.smokeClouds.some(
    (cloud) => cloud.remainingSeconds > 0 && Math.hypot(x - cloud.x, y - cloud.y) <= cloud.radius
  );
}

export function lineIntersectsSmokeCloud(
  state: LayeredDefenseState,
  from: GridPoint,
  to: GridPoint
): TacticalSmokeCloud | null {
  for (const cloud of state.smokeClouds) {
    if (cloud.remainingSeconds <= 0) continue;
    const d = pointToSegmentDistance(cloud.x, cloud.y, from.x, from.y, to.x, to.y);
    if (d <= cloud.radius) return cloud;
  }
  return null;
}

export interface RangedAccuracyEvaluation {
  baseAccuracyPct: number;
  coverReductionPct: number;
  smokePenaltyPct: number;
  inSmoke: boolean;
  accuracyWithoutSmokePct: number;
  effectiveAccuracyPct: number;
}

/**
 * Computes enemy (or defender) ranged accuracy accounting for directional cover
 * (0% / 55% / 75%) and tactical Smoke clouds (-45% enemy ranged accuracy).
 */
export function computeEffectiveRangedAccuracy(
  baseAccuracyPct: number,
  coverPct: number,
  state: LayeredDefenseState,
  attackerPos: GridPoint,
  defenderPos: GridPoint
): RangedAccuracyEvaluation {
  const base = clamp(baseAccuracyPct, 0, 100);
  const cover = clamp(coverPct, 0, 90);
  const smokeCloud = lineIntersectsSmokeCloud(state, attackerPos, defenderPos);
  const smokePenaltyPct = smokeCloud ? smokeCloud.accuracyPenaltyPct : 0;

  const accuracyWithoutSmoke = base * (1 - cover / 100);
  const effective = accuracyWithoutSmoke * (1 - smokePenaltyPct / 100);

  return {
    baseAccuracyPct: round2(base),
    coverReductionPct: round2(cover),
    smokePenaltyPct,
    inSmoke: Boolean(smokeCloud),
    accuracyWithoutSmokePct: round2(accuracyWithoutSmoke),
    effectiveAccuracyPct: round2(effective),
  };
}

export function isTileProtectedByFirefoam(state: LayeredDefenseState, x: number, y: number): boolean {
  return state.firefoamZones.some(
    (zone) => zone.remainingSeconds > 0 && Math.hypot(x - zone.x, y - zone.y) <= zone.radius
  );
}

/**
 * Returns false whenever a destination tile is coated with firefoam, blocking
 * wildfire spread authentically.
 */
export function canWildfireSpreadToTile(state: LayeredDefenseState, x: number, y: number): boolean {
  return !isTileProtectedByFirefoam(state, x, y);
}

function addSmokeCloud(
  state: LayeredDefenseState,
  x: number,
  y: number,
  radius: number,
  durationSeconds: number,
  accuracyPenaltyPct: number
): TacticalSmokeCloud {
  const cloud: TacticalSmokeCloud = {
    id: allocId(state, 'smk'),
    x: round2(x),
    y: round2(y),
    radius: round2(radius),
    remainingSeconds: round2(durationSeconds),
    accuracyPenaltyPct,
  };
  state.smokeClouds.push(cloud);
  if (state.smokeClouds.length > 10) {
    state.smokeClouds.shift();
  }
  return cloud;
}

function addFirefoamZone(
  state: LayeredDefenseState,
  x: number,
  y: number,
  radius: number,
  durationSeconds = 90
): FirefoamZone {
  const zone: FirefoamZone = {
    id: allocId(state, 'fm'),
    x: round2(x),
    y: round2(y),
    radius: round2(radius),
    remainingSeconds: round2(durationSeconds),
  };
  state.firefoamZones.push(zone);
  if (state.firefoamZones.length > 12) {
    state.firefoamZones.shift();
  }
  return zone;
}

function applyEmpEffectsToTarget(
  target: DefenseCombatantLike,
  stunSeconds: number,
  stripsShieldBelt: boolean
): { stunnedSeconds: number; shieldBeltStripped: boolean } {
  let stunnedSeconds = 0;
  let shieldBeltStripped = false;

  const isMech = target.isMechanoid === true || target.factionArchetype === 'mechanoid';
  if (isMech && stunSeconds > 0) {
    target.empStunSeconds = Math.max(target.empStunSeconds ?? 0, stunSeconds);
    stunnedSeconds = stunSeconds;
  }

  const hasActiveShield =
    stripsShieldBelt &&
    (target.hasShieldBelt === true || (typeof target.shieldBeltHp === 'number' && target.shieldBeltHp > 0));
  if (hasActiveShield) {
    target.shieldBeltHp = 0;
    target.shieldBeltDisabledSeconds = Math.max(target.shieldBeltDisabledSeconds ?? 0, 25);
    shieldBeltStripped = true;
  }

  return { stunnedSeconds, shieldBeltStripped };
}

// ============================================================================
// 5. Firing Turrets, Mortar Artillery & Triggering Traps / IEDs
// ============================================================================

export interface FireTurretOptions {
  grid?: DefenseGridLike;
  targets?: DefenseCombatantLike[];
  activeFires?: ActiveFireTile[];
  targetPoint?: GridPoint;
  shellKind?: MortarShellKind;
  gridPowered?: boolean;
  solarFlareActive?: boolean;
  operatorAvailable?: boolean;
  operatorShootingSkill?: number;
  seed?: number;
}

export interface TurretTargetHit {
  targetId: string;
  damageDealt: number;
  effectiveArmor: number;
  staggerSeconds: number;
  empStunSeconds: number;
  shieldBeltStripped: boolean;
  ignitedSeconds: number;
  downedOrKilled: boolean;
}

export interface FireTurretResult {
  ok: boolean;
  reason?:
    | 'not_found'
    | 'turret_destroyed'
    | 'disabled'
    | 'no_power'
    | 'solar_flare'
    | 'on_cooldown'
    | 'needs_rearm'
    | 'needs_manual_reload'
    | 'no_operator'
    | 'no_shells'
    | 'no_valid_target'
    | 'out_of_range'
    | 'line_of_sight_blocked';
  turretId: string;
  kind?: DefenseTurretKind;
  shotsFired: number;
  totalDamageDealt: number;
  hits: TurretTargetHit[];
  extinguishedFires: GridPoint[];
  createdFirefoamZone?: FirefoamZone;
  createdSmokeCloud?: TacticalSmokeCloud;
  ignitedTiles: GridPoint[];
  impactPoint?: GridPoint;
  shellConsumed?: MortarShellKind;
  needsManualReloadAfter?: boolean;
  summary: string;
}

export function fireDefenseTurret(
  state: LayeredDefenseState,
  turretId: string,
  options: FireTurretOptions = {}
): FireTurretResult {
  const turret = state.turrets.find((t) => t.id === turretId);
  if (!turret) {
    return {
      ok: false,
      reason: 'not_found',
      turretId,
      shotsFired: 0,
      totalDamageDealt: 0,
      hits: [],
      extinguishedFires: [],
      ignitedTiles: [],
      summary: 'Turret not found.',
    };
  }
  const spec = DEFENSE_TURRET_CATALOG[turret.kind];

  if (turret.destroyed || turret.hp <= 0) {
    return {
      ok: false,
      reason: 'turret_destroyed',
      turretId,
      kind: turret.kind,
      shotsFired: 0,
      totalDamageDealt: 0,
      hits: [],
      extinguishedFires: [],
      ignitedTiles: [],
      summary: `${spec.name} is destroyed.`,
    };
  }
  if (!turret.enabled) {
    return {
      ok: false,
      reason: 'disabled',
      turretId,
      kind: turret.kind,
      shotsFired: 0,
      totalDamageDealt: 0,
      hits: [],
      extinguishedFires: [],
      ignitedTiles: [],
      summary: `${spec.name} is switched off.`,
    };
  }
  if (spec.requiresPower && options.solarFlareActive) {
    return {
      ok: false,
      reason: 'solar_flare',
      turretId,
      kind: turret.kind,
      shotsFired: 0,
      totalDamageDealt: 0,
      hits: [],
      extinguishedFires: [],
      ignitedTiles: [],
      summary: `${spec.name} is offline due to Solar Flare.`,
    };
  }
  if (spec.requiresPower && options.gridPowered === false) {
    return {
      ok: false,
      reason: 'no_power',
      turretId,
      kind: turret.kind,
      shotsFired: 0,
      totalDamageDealt: 0,
      hits: [],
      extinguishedFires: [],
      ignitedTiles: [],
      summary: `${spec.name} requires ${spec.powerDrawW}W power.`,
    };
  }
  if (turret.needsManualReload) {
    return {
      ok: false,
      reason: 'needs_manual_reload',
      turretId,
      kind: turret.kind,
      shotsFired: 0,
      totalDamageDealt: 0,
      hits: [],
      extinguishedFires: [],
      ignitedTiles: [],
      summary: `${spec.name} requires manual reload (${Object.entries(spec.rearmCost)
        .map(([k, v]) => `${v} ${k}`)
        .join(' + ')}).`,
    };
  }
  if (turret.ammoRemaining <= 0) {
    return {
      ok: false,
      reason: 'needs_rearm',
      turretId,
      kind: turret.kind,
      shotsFired: 0,
      totalDamageDealt: 0,
      hits: [],
      extinguishedFires: [],
      ignitedTiles: [],
      summary: `${spec.name} barrel depleted and must be rearmed.`,
    };
  }
  if (turret.cooldownRemaining > 0) {
    return {
      ok: false,
      reason: 'on_cooldown',
      turretId,
      kind: turret.kind,
      shotsFired: 0,
      totalDamageDealt: 0,
      hits: [],
      extinguishedFires: [],
      ignitedTiles: [],
      summary: `${spec.name} is cooling down.`,
    };
  }

  // --- Special Case A: Firefoam Turret (0 lethal damage, fire suppression only) ---
  if (turret.kind === 'firefoam_turret') {
    const fires = (options.activeFires ?? []).filter((f) => f.intensity > 0);
    let nearestFire: ActiveFireTile | null = null;
    let bestFireDist = Infinity;
    for (const fire of fires) {
      const d = Math.hypot(fire.x - turret.x, fire.y - turret.y);
      if (d <= spec.range && d < bestFireDist) {
        if (!options.grid || hasFriendlyLineOfSight(options.grid, turret.x, turret.y, fire.x, fire.y)) {
          bestFireDist = d;
          nearestFire = fire;
        }
      }
    }
    const impact = nearestFire
      ? { x: nearestFire.x, y: nearestFire.y }
      : options.targetPoint && Math.hypot(options.targetPoint.x - turret.x, options.targetPoint.y - turret.y) <= spec.range
        ? options.targetPoint
        : null;

    if (!impact) {
      return {
        ok: false,
        reason: 'no_valid_target',
        turretId,
        kind: turret.kind,
        shotsFired: 0,
        totalDamageDealt: 0,
        hits: [],
        extinguishedFires: [],
        ignitedTiles: [],
        summary: 'No fire within Firefoam Turret range.',
      };
    }

    const extinguished: GridPoint[] = [];
    for (const fire of fires) {
      if (Math.hypot(fire.x - impact.x, fire.y - impact.y) <= spec.extinguishRadius) {
        fire.intensity = 0;
        extinguished.push({ x: fire.x, y: fire.y });
      }
    }
    const foamZone = addFirefoamZone(state, impact.x, impact.y, spec.extinguishRadius, 120);
    turret.ammoRemaining = Math.max(0, turret.ammoRemaining - 1);
    turret.cooldownRemaining = spec.cooldownSeconds;
    return {
      ok: true,
      turretId,
      kind: turret.kind,
      shotsFired: 1,
      totalDamageDealt: 0, // Strictly 0 lethal damage!
      hits: [],
      extinguishedFires: extinguished,
      createdFirefoamZone: foamZone,
      ignitedTiles: [],
      impactPoint: impact,
      summary: `Firefoam Turret extinguished ${extinguished.length} fire tile(s) and coated a ${spec.extinguishRadius}-tile firebreak.`,
    };
  }

  // --- Special Case B: Mortar Battery (0W non-electric, map-wide indirect fire) ---
  if (turret.kind === 'mortar_battery') {
    if (options.operatorAvailable === false) {
      return {
        ok: false,
        reason: 'no_operator',
        turretId,
        kind: turret.kind,
        shotsFired: 0,
        totalDamageDealt: 0,
        hits: [],
        extinguishedFires: [],
        ignitedTiles: [],
        summary: 'Mortar Battery needs an assigned gunner.',
      };
    }
    const shellKind: MortarShellKind = options.shellKind ?? 'he';
    if (state.shellStockpile[shellKind] <= 0) {
      return {
        ok: false,
        reason: 'no_shells',
        turretId,
        kind: turret.kind,
        shotsFired: 0,
        totalDamageDealt: 0,
        hits: [],
        extinguishedFires: [],
        ignitedTiles: [],
        summary: `No ${MORTAR_SHELL_CATALOG[shellKind].name}s in colony magazine.`,
      };
    }

    const livingTargets = (options.targets ?? []).filter((t) => t.hp > 0);
    const chosenTarget =
      options.targetPoint ??
      livingTargets.find((t) => Math.hypot(t.x - turret.x, t.y - turret.y) >= spec.minRange);
    if (!chosenTarget) {
      return {
        ok: false,
        reason: 'no_valid_target',
        turretId,
        kind: turret.kind,
        shotsFired: 0,
        totalDamageDealt: 0,
        hits: [],
        extinguishedFires: [],
        ignitedTiles: [],
        summary: 'No valid artillery target outside mortar minimum safety radius.',
      };
    }
    const dist = Math.hypot(chosenTarget.x - turret.x, chosenTarget.y - turret.y);
    if (dist < spec.minRange) {
      return {
        ok: false,
        reason: 'out_of_range',
        turretId,
        kind: turret.kind,
        shotsFired: 0,
        totalDamageDealt: 0,
        hits: [],
        extinguishedFires: [],
        ignitedTiles: [],
        summary: 'Target is inside mortar minimum range.',
      };
    }

    // Consume 1 real crafted shell!
    state.shellStockpile[shellKind] -= 1;
    turret.ammoRemaining = Math.max(0, turret.ammoRemaining - 1);
    turret.cooldownRemaining = spec.cooldownSeconds;

    const shellSpec = MORTAR_SHELL_CATALOG[shellKind];
    const seed = options.seed ?? 39001;
    const skill = clamp(options.operatorShootingSkill ?? 8, 0, 20);
    const maxScatter = Math.max(0.25, 1.35 - skill * 0.05);
    const scatterX = deterministicDefenseSigned(seed, `${turret.id}-mx-${turret.ammoRemaining}`) * maxScatter;
    const scatterY = deterministicDefenseSigned(seed, `${turret.id}-my-${turret.ammoRemaining}`) * maxScatter;
    const impactPoint = {
      x: round2(chosenTarget.x + scatterX),
      y: round2(chosenTarget.y + scatterY),
    };

    const hits: TurretTargetHit[] = [];
    let totalDamageDealt = 0;
    const ignitedTiles: GridPoint[] = [];
    let createdSmokeCloud: TacticalSmokeCloud | undefined;

    if (shellSpec.smokeDurationSeconds > 0) {
      createdSmokeCloud = addSmokeCloud(
        state,
        impactPoint.x,
        impactPoint.y,
        shellSpec.blastRadius,
        shellSpec.smokeDurationSeconds,
        shellSpec.smokeAccuracyPenaltyPct
      );
    }

    if (shellSpec.ignitesFire) {
      const ix = Math.round(impactPoint.x);
      const iy = Math.round(impactPoint.y);
      const offsets: ReadonlyArray<readonly [number, number]> = [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [ox, oy] of offsets) {
        const fx = ix + ox;
        const fy = iy + oy;
        if (canWildfireSpreadToTile(state, fx, fy)) {
          ignitedTiles.push({ x: fx, y: fy });
          if (options.activeFires) {
            options.activeFires.push({ x: fx, y: fy, intensity: shellSpec.fireIntensity });
          }
        }
      }
    }

    for (const target of livingTargets) {
      const d = Math.hypot(target.x - impactPoint.x, target.y - impactPoint.y);
      if (d > shellSpec.blastRadius) continue;

      const falloff = clamp(1 - (d / (shellSpec.blastRadius + 0.5)) * 0.4, 0.55, 1);
      const mitigated = computeArmorMitigatedDamage(
        shellSpec.damage * falloff,
        shellSpec.armorPenetration,
        target.armorRating ?? 0
      );
      if (mitigated.finalDamage > 0) {
        target.hp = Math.max(0, target.hp - mitigated.finalDamage);
        totalDamageDealt += mitigated.finalDamage;
      }

      const emp = applyEmpEffectsToTarget(
        target,
        shellSpec.empStunSeconds,
        shellSpec.stripsShieldBelt
      );

      let ignitedSeconds = 0;
      if (shellSpec.ignitesFire && target.isMechanoid !== true && target.factionArchetype !== 'mechanoid') {
        ignitedSeconds = 10;
        target.ignitedSeconds = Math.max(target.ignitedSeconds ?? 0, ignitedSeconds);
      }

      const staggerSeconds = shellSpec.stoppingPower > 0 ? round2(shellSpec.stoppingPower * 0.6) : 0;
      if (staggerSeconds > 0) {
        target.staggerSeconds = Math.max(target.staggerSeconds ?? 0, staggerSeconds);
      }

      const downedOrKilled = target.hp <= 0;
      if (downedOrKilled && mitigated.finalDamage > 0) turret.kills += 1;

      hits.push({
        targetId: target.id,
        damageDealt: mitigated.finalDamage,
        effectiveArmor: mitigated.effectiveArmor,
        staggerSeconds,
        empStunSeconds: emp.stunnedSeconds,
        shieldBeltStripped: emp.shieldBeltStripped,
        ignitedSeconds,
        downedOrKilled,
      });
    }

    return {
      ok: true,
      turretId,
      kind: turret.kind,
      shotsFired: 1,
      totalDamageDealt,
      hits,
      extinguishedFires: [],
      createdSmokeCloud,
      ignitedTiles,
      impactPoint,
      shellConsumed: shellKind,
      summary: `Mortar Battery fired ${shellSpec.name}, impacting (${impactPoint.x}, ${impactPoint.y}) across ${hits.length} target(s).`,
    };
  }

  // --- Special Case C: Rocketswarm Launcher (Single-Use Area Salvo) ---
  if (turret.kind === 'rocketswarm_launcher') {
    const livingTargets = (options.targets ?? []).filter((t) => t.hp > 0);
    const center =
      options.targetPoint ??
      livingTargets.find((t) => {
        const d = Math.hypot(t.x - turret.x, t.y - turret.y);
        return d >= spec.minRange && d <= spec.range;
      });
    if (!center) {
      return {
        ok: false,
        reason: 'no_valid_target',
        turretId,
        kind: turret.kind,
        shotsFired: 0,
        totalDamageDealt: 0,
        hits: [],
        extinguishedFires: [],
        ignitedTiles: [],
        summary: 'No hostile formation inside Rocketswarm Launcher arc.',
      };
    }
    const dist = Math.hypot(center.x - turret.x, center.y - turret.y);
    if (dist < spec.minRange || dist > spec.range) {
      return {
        ok: false,
        reason: 'out_of_range',
        turretId,
        kind: turret.kind,
        shotsFired: 0,
        totalDamageDealt: 0,
        hits: [],
        extinguishedFires: [],
        ignitedTiles: [],
        summary: 'Formation outside Rocketswarm Launcher range.',
      };
    }
    if (options.grid && !hasFriendlyLineOfSight(options.grid, turret.x, turret.y, center.x, center.y)) {
      return {
        ok: false,
        reason: 'line_of_sight_blocked',
        turretId,
        kind: turret.kind,
        shotsFired: 0,
        totalDamageDealt: 0,
        hits: [],
        extinguishedFires: [],
        ignitedTiles: [],
        summary: 'Line of sight to formation is obstructed.',
      };
    }

    const inBlast = livingTargets.filter(
      (t) => Math.hypot(t.x - center.x, t.y - center.y) <= spec.salvoBlastRadius
    );
    const hits: TurretTargetHit[] = [];
    let totalDamageDealt = 0;

    // Distribute 9 saturation rockets deterministically across the formation.
    for (const target of inBlast) {
      const targetDist = Math.hypot(target.x - center.x, target.y - center.y);
      const rocketsOnTarget = targetDist <= 1.6 ? 3 : 2;
      const mitigated = computeArmorMitigatedDamage(
        spec.damagePerShot * rocketsOnTarget,
        spec.armorPenetration,
        target.armorRating ?? 0
      );
      target.hp = Math.max(0, target.hp - mitigated.finalDamage);
      totalDamageDealt += mitigated.finalDamage;
      const staggerSeconds = round2(spec.stoppingPower * 0.7);
      target.staggerSeconds = Math.max(target.staggerSeconds ?? 0, staggerSeconds);
      const downedOrKilled = target.hp <= 0;
      if (downedOrKilled) turret.kills += 1;
      hits.push({
        targetId: target.id,
        damageDealt: mitigated.finalDamage,
        effectiveArmor: mitigated.effectiveArmor,
        staggerSeconds,
        empStunSeconds: 0,
        shieldBeltStripped: false,
        ignitedSeconds: 0,
        downedOrKilled,
      });
    }

    // Single-use salvo expended -> requires manual Chemfuel + Steel reload!
    turret.ammoRemaining = 0;
    turret.needsManualReload = true;
    turret.cooldownRemaining = spec.cooldownSeconds;

    return {
      ok: true,
      turretId,
      kind: turret.kind,
      shotsFired: spec.burstCount,
      totalDamageDealt,
      hits,
      extinguishedFires: [],
      ignitedTiles: [],
      impactPoint: { x: center.x, y: center.y },
      needsManualReloadAfter: true,
      summary: `Rocketswarm Launcher unleashed ${spec.burstCount}-rocket salvo hitting ${hits.length} raider(s) for ${totalDamageDealt} total damage. Manual reload required.`,
    };
  }

  // --- Standard Ballistic / Anti-Armor Turrets (Mini, Autocannon, Uranium Slug) ---
  const livingTargets = (options.targets ?? []).filter((t) => t.hp > 0);
  let chosenTarget: DefenseCombatantLike | null = null;
  let bestDist = Infinity;
  let hadOutOfRange = false;
  let hadBlockedLos = false;

  for (const target of livingTargets) {
    const d = Math.hypot(target.x - turret.x, target.y - turret.y);
    if (d < spec.minRange || d > spec.range) {
      hadOutOfRange = true;
      continue;
    }
    if (options.grid && !hasFriendlyLineOfSight(options.grid, turret.x, turret.y, target.x, target.y)) {
      hadBlockedLos = true;
      continue;
    }
    if (d < bestDist) {
      bestDist = d;
      chosenTarget = target;
    }
  }

  if (!chosenTarget) {
    return {
      ok: false,
      reason: hadBlockedLos ? 'line_of_sight_blocked' : hadOutOfRange ? 'out_of_range' : 'no_valid_target',
      turretId,
      kind: turret.kind,
      shotsFired: 0,
      totalDamageDealt: 0,
      hits: [],
      extinguishedFires: [],
      ignitedTiles: [],
      summary: `${spec.name} has no valid target in range and line of sight.`,
    };
  }

  const shotsToFire = Math.min(spec.burstCount, turret.ammoRemaining);
  let targetDamage = 0;
  let lastEffectiveArmor = 0;

  for (let i = 0; i < shotsToFire; i++) {
    if (chosenTarget.hp <= 0) break;
    // Active shield belt absorbs ballistic shots until depleted.
    if (chosenTarget.hasShieldBelt && (chosenTarget.shieldBeltHp ?? 0) > 0) {
      const absorb = Math.min(chosenTarget.shieldBeltHp ?? 0, spec.damagePerShot);
      chosenTarget.shieldBeltHp = Math.max(0, (chosenTarget.shieldBeltHp ?? 0) - absorb);
      continue;
    }
    const mitigated = computeArmorMitigatedDamage(
      spec.damagePerShot,
      spec.armorPenetration,
      chosenTarget.armorRating ?? 0
    );
    chosenTarget.hp = Math.max(0, chosenTarget.hp - mitigated.finalDamage);
    targetDamage += mitigated.finalDamage;
    lastEffectiveArmor = mitigated.effectiveArmor;
  }

  const staggerSeconds = round2(spec.stoppingPower * 0.5);
  chosenTarget.staggerSeconds = Math.max(chosenTarget.staggerSeconds ?? 0, staggerSeconds);
  const downedOrKilled = chosenTarget.hp <= 0;
  if (downedOrKilled && targetDamage > 0) turret.kills += 1;

  turret.ammoRemaining = Math.max(0, turret.ammoRemaining - shotsToFire);
  turret.cooldownRemaining = spec.cooldownSeconds;

  return {
    ok: true,
    turretId,
    kind: turret.kind,
    shotsFired: shotsToFire,
    totalDamageDealt: targetDamage,
    hits: [
      {
        targetId: chosenTarget.id,
        damageDealt: targetDamage,
        effectiveArmor: lastEffectiveArmor,
        staggerSeconds,
        empStunSeconds: 0,
        shieldBeltStripped: false,
        ignitedSeconds: 0,
        downedOrKilled,
      },
    ],
    extinguishedFires: [],
    ignitedTiles: [],
    impactPoint: { x: chosenTarget.x, y: chosenTarget.y },
    summary: `${spec.name} fired ${shotsToFire}-shot burst at ${chosenTarget.name ?? chosenTarget.id} for ${targetDamage} damage.`,
  };
}

// ============================================================================
// 6. Authentic RimWorld Turret Chain-Explosion Spacing & Blast Walls
// ============================================================================

/**
 * Checks whether a stone, steel, or plasteel blast wall separates two tiles
 * along the line connecting them. Wood walls and sandbags do NOT stop turret
 * shrapnel blasts.
 */
export function isSeparatedByBlastWall(
  grid: DefenseGridLike | undefined,
  from: GridPoint,
  to: GridPoint
): boolean {
  if (!grid) return false;
  const x0 = Math.floor(from.x);
  const y0 = Math.floor(from.y);
  const x1 = Math.floor(to.x);
  const y1 = Math.floor(to.y);

  const dxAbs = Math.abs(x1 - x0);
  const dyAbs = Math.abs(y1 - y0);

  // Immediately orthogonally touching turrets (distance 1) have no intervening tile.
  if (dxAbs + dyAbs <= 1) return false;

  // Diagonally touching turrets (1,1): shielded only if BOTH corner flank tiles are blast walls.
  if (dxAbs === 1 && dyAbs === 1) {
    const flankA = tileStructureType(readGridTile(grid, x1, y0));
    const flankB = tileStructureType(readGridTile(grid, x0, y1));
    return isBlastWallType(flankA) && isBlastWallType(flankB);
  }

  // Step along Bresenham grid cells strictly between source and target.
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dxAbs - dyAbs;
  let cx = x0;
  let cy = y0;

  while (cx !== x1 || cy !== y1) {
    const e2 = 2 * err;
    if (e2 > -dyAbs) {
      err -= dyAbs;
      cx += sx;
    }
    if (e2 < dxAbs) {
      err += dxAbs;
      cy += sy;
    }
    if (cx === x1 && cy === y1) break;
    const sType = tileStructureType(readGridTile(grid, cx, cy));
    if (isBlastWallType(sType)) {
      return true;
    }
  }
  return false;
}

export interface TurretChainDamageEntry {
  sourceTurretId: string;
  targetTurretId: string;
  distance: number;
  damageDealt: number;
  remainingHp: number;
  destroyedByChain: boolean;
}

export interface TurretChainExplosionResult {
  sourceTurretId: string;
  exploded: boolean;
  chainTriggered: boolean;
  explosionRadius: number;
  totalChainDamage: number;
  damagedTurrets: TurretChainDamageEntry[];
  destroyedTurretIds: string[];
  shieldedTurretIds: string[];
  cascadeDepth: number;
  summary: string;
}

/**
 * Evaluates authentic RimWorld turret destruction chain-explosion physics:
 * - If an active explosive turret is destroyed and another turret is within
 *   `<= 2` tiles (or inside its blast radius) WITHOUT a separating stone, steel,
 *   or plasteel blast wall, it suffers real chain blast damage.
 * - If the blast destroys the neighboring turret, the chain cascades cleanly
 *   (cycle-safe) across further unshielded adjacent turrets!
 */
export function evaluateTurretChainExplosion(
  state: LayeredDefenseState,
  destroyedTurretId: string,
  grid?: DefenseGridLike
): TurretChainExplosionResult {
  const root = state.turrets.find((t) => t.id === destroyedTurretId);
  if (!root) {
    return {
      sourceTurretId: destroyedTurretId,
      exploded: false,
      chainTriggered: false,
      explosionRadius: 0,
      totalChainDamage: 0,
      damagedTurrets: [],
      destroyedTurretIds: [],
      shieldedTurretIds: [],
      cascadeDepth: 0,
      summary: 'Destroyed turret not found.',
    };
  }

  root.hp = 0;
  root.destroyed = true;

  const rootSpec = DEFENSE_TURRET_CATALOG[root.kind];
  if (rootSpec.explosionRadius <= 0 || rootSpec.explosionDamage <= 0) {
    // Firefoam turret splashes firefoam instead of exploding on destruction.
    if (root.kind === 'firefoam_turret') {
      addFirefoamZone(state, root.x, root.y, rootSpec.extinguishRadius, 90);
    }
    return {
      sourceTurretId: root.id,
      exploded: false,
      chainTriggered: false,
      explosionRadius: 0,
      totalChainDamage: 0,
      damagedTurrets: [],
      destroyedTurretIds: [root.id],
      shieldedTurretIds: [],
      cascadeDepth: 0,
      summary: `${rootSpec.name} collapsed without explosive detonation.`,
    };
  }

  const damagedTurrets: TurretChainDamageEntry[] = [];
  const destroyedTurretIds: string[] = [root.id];
  const shieldedSet = new Set<string>();
  const detonatedSet = new Set<string>([root.id]);

  let queue: Array<{ turret: DefenseTurretInstance; depth: number }> = [{ turret: root, depth: 0 }];
  let maxDepth = 0;
  let totalChainDamage = 0;

  while (queue.length > 0) {
    const nextQueue: Array<{ turret: DefenseTurretInstance; depth: number }> = [];
    for (const current of queue) {
      const src = current.turret;
      const srcSpec = DEFENSE_TURRET_CATALOG[src.kind];
      if (srcSpec.explosionRadius <= 0 || srcSpec.explosionDamage <= 0) continue;

      const effectiveRadius = Math.max(TURRET_CHAIN_RISK_DISTANCE, srcSpec.explosionRadius);

      for (const other of state.turrets) {
        if (other.id === src.id || other.destroyed || other.hp <= 0) continue;
        const dist = Math.hypot(other.x - src.x, other.y - src.y);
        if (dist > effectiveRadius + 1e-6) continue;

        if (isSeparatedByBlastWall(grid, src, other)) {
          shieldedSet.add(other.id);
          continue;
        }

        // Unshielded neighbor inside chain blast zone takes authentic blast damage.
        const falloff =
          dist <= 1.5
            ? 1.0
            : dist <= TURRET_CHAIN_RISK_DISTANCE + 0.01
              ? 0.85
              : 0.55;
        const blastDamage = Math.max(1, Math.round(srcSpec.explosionDamage * falloff));
        other.hp = Math.max(0, other.hp - blastDamage);
        totalChainDamage += blastDamage;

        const killedNow = other.hp <= 0;
        if (killedNow) {
          other.destroyed = true;
          destroyedTurretIds.push(other.id);
          if (!detonatedSet.has(other.id)) {
            detonatedSet.add(other.id);
            nextQueue.push({ turret: other, depth: current.depth + 1 });
            maxDepth = Math.max(maxDepth, current.depth + 1);
          }
        }

        damagedTurrets.push({
          sourceTurretId: src.id,
          targetTurretId: other.id,
          distance: round2(dist),
          damageDealt: blastDamage,
          remainingHp: other.hp,
          destroyedByChain: killedNow,
        });
      }
    }
    queue = nextQueue;
  }

  const chainTriggered = damagedTurrets.length > 0;
  const shieldedTurretIds = Array.from(shieldedSet);

  return {
    sourceTurretId: root.id,
    exploded: true,
    chainTriggered,
    explosionRadius: rootSpec.explosionRadius,
    totalChainDamage,
    damagedTurrets,
    destroyedTurretIds,
    shieldedTurretIds,
    cascadeDepth: maxDepth,
    summary: chainTriggered
      ? `${rootSpec.name} detonation triggered chain blast across ${damagedTurrets.length} unshielded turret(s) (${totalChainDamage} damage).`
      : shieldedTurretIds.length > 0
        ? `${rootSpec.name} exploded, but stone/steel blast walls shielded ${shieldedTurretIds.length} adjacent turret(s).`
        : `${rootSpec.name} exploded cleanly with no adjacent turrets in blast range.`,
  };
}

// ============================================================================
// 7. Triggering Spike Traps & 5 Authentic IED Mines
// ============================================================================

export interface TriggerTrapResult {
  ok: boolean;
  reason?: 'not_found' | 'already_triggered';
  trapId: string;
  kind?: DefenseTrapKind;
  material?: SpikeTrapMaterial;
  totalDamageDealt: number;
  hits: TurretTargetHit[];
  extinguishedFires: GridPoint[];
  createdFirefoamZone?: FirefoamZone;
  createdSmokeCloud?: TacticalSmokeCloud;
  ignitedTiles: GridPoint[];
  summary: string;
}

export function triggerDefenseTrap(
  state: LayeredDefenseState,
  trapId: string,
  targets: DefenseCombatantLike[] = [],
  activeFires: ActiveFireTile[] = []
): TriggerTrapResult {
  const trap = state.traps.find((tr) => tr.id === trapId);
  if (!trap) {
    return {
      ok: false,
      reason: 'not_found',
      trapId,
      totalDamageDealt: 0,
      hits: [],
      extinguishedFires: [],
      ignitedTiles: [],
      summary: 'Trap not found.',
    };
  }
  if (!trap.armed) {
    return {
      ok: false,
      reason: 'already_triggered',
      trapId,
      kind: trap.kind,
      material: trap.material,
      totalDamageDealt: 0,
      hits: [],
      extinguishedFires: [],
      ignitedTiles: [],
      summary: `${DEFENSE_TRAP_CATALOG[trap.kind].name} is already sprung and must be rearmed with real materials.`,
    };
  }

  const spec = DEFENSE_TRAP_CATALOG[trap.kind];
  trap.armed = false;
  trap.triggeredCount += 1;

  const hits: TurretTargetHit[] = [];
  let totalDamageDealt = 0;
  const extinguishedFires: GridPoint[] = [];
  const ignitedTiles: GridPoint[] = [];
  let createdFirefoamZone: FirefoamZone | undefined;
  let createdSmokeCloud: TacticalSmokeCloud | undefined;

  // --- Spike Trap (Single-target material-scaled sharp damage + AP) ---
  if (trap.kind === 'spike_trap') {
    const matProfile = SPIKE_TRAP_MATERIALS[trap.material];
    const victim = targets
      .filter((t) => t.hp > 0)
      .sort(
        (a, b) =>
          Math.hypot(a.x - trap.x, a.y - trap.y) - Math.hypot(b.x - trap.x, b.y - trap.y)
      )[0];

    if (victim && Math.hypot(victim.x - trap.x, victim.y - trap.y) <= 1.25) {
      const mitigated = computeArmorMitigatedDamage(
        matProfile.sharpDamage,
        matProfile.armorPenetration,
        victim.armorRating ?? 0
      );
      victim.hp = Math.max(0, victim.hp - mitigated.finalDamage);
      totalDamageDealt = mitigated.finalDamage;
      const staggerSeconds = round2(spec.stoppingPower * 0.5);
      victim.staggerSeconds = Math.max(victim.staggerSeconds ?? 0, staggerSeconds);
      hits.push({
        targetId: victim.id,
        damageDealt: mitigated.finalDamage,
        effectiveArmor: mitigated.effectiveArmor,
        staggerSeconds,
        empStunSeconds: 0,
        shieldBeltStripped: false,
        ignitedSeconds: 0,
        downedOrKilled: victim.hp <= 0,
      });
    }

    return {
      ok: true,
      trapId,
      kind: trap.kind,
      material: trap.material,
      totalDamageDealt,
      hits,
      extinguishedFires,
      ignitedTiles,
      summary: `${matProfile.label} snapped for ${totalDamageDealt} sharp damage (${Math.round(matProfile.armorPenetration * 100)}% AP).`,
    };
  }

  // --- Firefoam IED (Extinguishes all fire in 4-tile radius & creates firebreak) ---
  if (trap.kind === 'ied_firefoam') {
    for (const fire of activeFires) {
      if (fire.intensity > 0 && Math.hypot(fire.x - trap.x, fire.y - trap.y) <= spec.extinguishRadius) {
        fire.intensity = 0;
        extinguishedFires.push({ x: fire.x, y: fire.y });
      }
    }
    createdFirefoamZone = addFirefoamZone(state, trap.x, trap.y, spec.extinguishRadius, 140);
    return {
      ok: true,
      trapId,
      kind: trap.kind,
      material: trap.material,
      totalDamageDealt: 0,
      hits: [],
      extinguishedFires,
      createdFirefoamZone,
      ignitedTiles,
      summary: `Firefoam IED popped, extinguishing ${extinguishedFires.length} fire tile(s) within a ${spec.extinguishRadius}-tile radius.`,
    };
  }

  // --- Smoke IED (Drops tactical smoke cloud reducing enemy ranged accuracy by -45%) ---
  if (trap.kind === 'ied_smoke') {
    createdSmokeCloud = addSmokeCloud(
      state,
      trap.x,
      trap.y,
      spec.blastRadius,
      spec.smokeDurationSeconds,
      spec.smokeAccuracyPenaltyPct
    );
    return {
      ok: true,
      trapId,
      kind: trap.kind,
      material: trap.material,
      totalDamageDealt: 0,
      hits: [],
      extinguishedFires,
      createdSmokeCloud,
      ignitedTiles,
      summary: `Smoke IED deployed a ${spec.blastRadius}-tile tactical smoke cloud (-${spec.smokeAccuracyPenaltyPct}% enemy ranged accuracy).`,
    };
  }

  // --- Area IEDs: High-Explosive, EMP, and Incendiary ---
  if (spec.ignitesTargets) {
    const offsets: ReadonlyArray<readonly [number, number]> = [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [ox, oy] of offsets) {
      const fx = trap.x + ox;
      const fy = trap.y + oy;
      if (canWildfireSpreadToTile(state, fx, fy)) {
        ignitedTiles.push({ x: fx, y: fy });
        activeFires.push({ x: fx, y: fy, intensity: spec.fireIntensity });
      }
    }
  }

  for (const target of targets) {
    if (target.hp <= 0) continue;
    const dist = Math.hypot(target.x - trap.x, target.y - trap.y);
    if (dist > spec.blastRadius) continue;

    const falloff = clamp(1 - (dist / (spec.blastRadius + 0.5)) * 0.35, 0.6, 1);
    const mitigated =
      spec.damage > 0
        ? computeArmorMitigatedDamage(
            spec.damage * falloff,
            spec.armorPenetration,
            target.armorRating ?? 0
          )
        : { finalDamage: 0, effectiveArmor: 0, mitigatedDamage: 0 };

    if (mitigated.finalDamage > 0) {
      target.hp = Math.max(0, target.hp - mitigated.finalDamage);
      totalDamageDealt += mitigated.finalDamage;
    }

    const emp = applyEmpEffectsToTarget(target, spec.empStunSeconds, spec.stripsShieldBelt);

    let ignitedSeconds = 0;
    if (spec.ignitesTargets && target.isMechanoid !== true && target.factionArchetype !== 'mechanoid') {
      ignitedSeconds = spec.ignitedSeconds;
      target.ignitedSeconds = Math.max(target.ignitedSeconds ?? 0, ignitedSeconds);
    }

    const staggerSeconds = spec.stoppingPower > 0 ? round2(spec.stoppingPower * 0.6) : 0;
    if (staggerSeconds > 0) {
      target.staggerSeconds = Math.max(target.staggerSeconds ?? 0, staggerSeconds);
    }

    hits.push({
      targetId: target.id,
      damageDealt: mitigated.finalDamage,
      effectiveArmor: mitigated.effectiveArmor,
      staggerSeconds,
      empStunSeconds: emp.stunnedSeconds,
      shieldBeltStripped: emp.shieldBeltStripped,
      ignitedSeconds,
      downedOrKilled: target.hp <= 0,
    });
  }

  return {
    ok: true,
    trapId,
    kind: trap.kind,
    material: trap.material,
    totalDamageDealt,
    hits,
    extinguishedFires,
    ignitedTiles,
    summary: `${spec.name} detonated across ${hits.length} target(s) (${totalDamageDealt} total damage).`,
  };
}

/**
 * Advances timed defense effects (cooldowns, smoke cloud dissipation, firefoam
 * persistence) and auto-triggers armed Firefoam IEDs when fire reaches them.
 */
export function stepLayeredDefenseEffects(
  state: LayeredDefenseState,
  dtSeconds: number,
  activeFires: ActiveFireTile[] = []
): { autoTriggeredFirefoamIds: string[]; expiredSmokeCount: number; expiredFoamCount: number } {
  const dt = Math.max(0, dtSeconds);
  for (const turret of state.turrets) {
    if (turret.cooldownRemaining > 0) {
      turret.cooldownRemaining = round2(Math.max(0, turret.cooldownRemaining - dt));
    }
  }

  let expiredSmokeCount = 0;
  state.smokeClouds = state.smokeClouds.filter((cloud) => {
    cloud.remainingSeconds = round2(cloud.remainingSeconds - dt);
    if (cloud.remainingSeconds <= 0) {
      expiredSmokeCount += 1;
      return false;
    }
    return true;
  });

  let expiredFoamCount = 0;
  state.firefoamZones = state.firefoamZones.filter((zone) => {
    zone.remainingSeconds = round2(zone.remainingSeconds - dt);
    if (zone.remainingSeconds <= 0) {
      expiredFoamCount += 1;
      return false;
    }
    return true;
  });

  // Auto-trigger armed Firefoam IEDs if an active fire reaches within 1.5 tiles.
  const autoTriggeredFirefoamIds: string[] = [];
  const liveFires = activeFires.filter((f) => f.intensity > 0);
  if (liveFires.length > 0) {
    for (const trap of state.traps) {
      if (!trap.armed || trap.kind !== 'ied_firefoam') continue;
      const fireNearby = liveFires.some(
        (f) => f.intensity > 0 && Math.hypot(f.x - trap.x, f.y - trap.y) <= 1.5
      );
      if (fireNearby) {
        const res = triggerDefenseTrap(state, trap.id, [], activeFires);
        if (res.ok) autoTriggeredFirefoamIds.push(trap.id);
      }
    }
  }

  return { autoTriggeredFirefoamIds, expiredSmokeCount, expiredFoamCount };
}

// ============================================================================
// 8. Layered Defense Readiness Evaluator (`evaluateColonyDefenseArchitecture`)
// ============================================================================

export interface UnsafeTurretPair {
  turretAId: string;
  turretBId: string;
  turretAKind: DefenseTurretKind;
  turretBKind: DefenseTurretKind;
  distance: number;
  touching: boolean;
  separatedByBlastWall: boolean;
  riskLevel: 'critical' | 'warning';
  reason: string;
}

export interface FactionDefenseMatchup {
  faction: RaiderFactionArchetype;
  label: string;
  readinessScore: number;
  status: 'strong' | 'adequate' | 'vulnerable';
  strengths: string[];
  gaps: string[];
}

export interface DefenseRecommendation {
  id: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  category: 'spacing' | 'cover' | 'anti_armor' | 'emp_counter' | 'fire_safety' | 'artillery' | 'maintenance';
  title: string;
  detail: string;
  suggestedAction: string;
}

export interface DefenseArchitectureInput {
  defenseState: LayeredDefenseState;
  grid?: DefenseGridLike;
  /** Optional explicit cover counts when full tile grid is not passed. */
  coverSummaryOverride?: {
    sandbagOrBarricadeCount?: number;
    wallCornerPeekPositions?: number;
  };
  /** Available colony power surplus/capacity in Watts for defense grid audit. */
  availablePowerW?: number;
  gridPowered?: boolean;
  colonistCount?: number;
}

export interface ColonyDefenseArchitectureReport {
  overallScore: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'D' | 'F';
  subscores: {
    perimeterCoverScore: number;
    turretSpacingSafetyScore: number;
    antiArmorReadinessScore: number;
    empAndCounterTechScore: number;
    fireAndUtilityScore: number;
    chokepointTrapScore: number;
  };
  coverAudit: {
    lowCoverTileCount: number;
    wallCornerPeekPositions: number;
  };
  powerAudit: {
    totalTurretPowerDrawW: number;
    poweredTurretCount: number;
    nonElectricArtilleryCount: number;
    powerDeficitW: number;
    blackoutVulnerable: boolean;
  };
  unsafeTurretPairs: UnsafeTurretPair[];
  factionMatchups: Record<RaiderFactionArchetype, FactionDefenseMatchup>;
  recommendations: DefenseRecommendation[];
  summary: string;
}

function scanGridCoverStats(grid: DefenseGridLike): {
  lowCoverTileCount: number;
  wallCornerPeekPositions: number;
} {
  let lowCoverTileCount = 0;
  let wallCornerPeekPositions = 0;

  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const tile = readGridTile(grid, x, y);
      const sType = tileStructureType(tile);
      if (isLowCoverType(sType)) {
        lowCoverTileCount += 1;
      } else if (isDefenseWallType(sType)) {
        // Check whether this wall tile forms a valid corner-peek embrasure (adjacent open/sandbag lane).
        const horizCorner =
          isTileOpenFiringLane(readGridTile(grid, x - 1, y)) ||
          isTileOpenFiringLane(readGridTile(grid, x + 1, y));
        const vertStand =
          isTileOpenFiringLane(readGridTile(grid, x, y - 1)) &&
          isTileOpenFiringLane(readGridTile(grid, x, y + 1));
        const vertCorner =
          isTileOpenFiringLane(readGridTile(grid, x, y - 1)) ||
          isTileOpenFiringLane(readGridTile(grid, x, y + 1));
        const horizStand =
          isTileOpenFiringLane(readGridTile(grid, x - 1, y)) &&
          isTileOpenFiringLane(readGridTile(grid, x + 1, y));
        if ((horizCorner && vertStand) || (vertCorner && horizStand)) {
          wallCornerPeekPositions += 1;
        }
      }
    }
  }

  return { lowCoverTileCount, wallCornerPeekPositions };
}

function scoreToGrade(score: number): 'S' | 'A' | 'B' | 'C' | 'D' | 'F' {
  if (score >= 90) return 'S';
  if (score >= 80) return 'A';
  if (score >= 68) return 'B';
  if (score >= 52) return 'C';
  if (score >= 35) return 'D';
  return 'F';
}

function matchupStatus(score: number): 'strong' | 'adequate' | 'vulnerable' {
  if (score >= 75) return 'strong';
  if (score >= 48) return 'adequate';
  return 'vulnerable';
}

/**
 * Evaluates a colony's layered defense architecture across perimeter cover,
 * turret chain-explosion spacing, power/blackout resilience, anti-armor & EMP
 * readiness against Kingdom/Viking/Spacer/Mechanoid raids, and emits concrete
 * English tactical recommendations for both UI panels and Autopilot.
 */
export function evaluateColonyDefenseArchitecture(
  input: DefenseArchitectureInput
): ColonyDefenseArchitectureReport {
  const { defenseState, grid } = input;
  const activeTurrets = defenseState.turrets.filter((t) => !t.destroyed && t.hp > 0);
  const armedTraps = defenseState.traps.filter((tr) => tr.armed);
  const spentTraps = defenseState.traps.filter((tr) => !tr.armed);

  // 1. Cover Audit
  const scannedCover = grid
    ? scanGridCoverStats(grid)
    : { lowCoverTileCount: 0, wallCornerPeekPositions: 0 };
  const lowCoverTileCount =
    input.coverSummaryOverride?.sandbagOrBarricadeCount ?? scannedCover.lowCoverTileCount;
  const wallCornerPeekPositions =
    input.coverSummaryOverride?.wallCornerPeekPositions ?? scannedCover.wallCornerPeekPositions;

  const perimeterCoverScore = clampInt(
    Math.min(55, lowCoverTileCount * 9) + Math.min(45, wallCornerPeekPositions * 15),
    0,
    100
  );

  // 2. Turret Chain-Explosion Spacing Audit
  const unsafeTurretPairs: UnsafeTurretPair[] = [];
  const explosiveTurrets = activeTurrets.filter(
    (t) => DEFENSE_TURRET_CATALOG[t.kind].explosionRadius > 0
  );

  for (let i = 0; i < explosiveTurrets.length; i++) {
    for (let j = i + 1; j < explosiveTurrets.length; j++) {
      const a = explosiveTurrets[i];
      const b = explosiveTurrets[j];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const specA = DEFENSE_TURRET_CATALOG[a.kind];
      const specB = DEFENSE_TURRET_CATALOG[b.kind];
      const maxBlast = Math.max(TURRET_CHAIN_RISK_DISTANCE, specA.explosionRadius, specB.explosionRadius);

      if (dist <= maxBlast + 1e-6) {
        const shielded = isSeparatedByBlastWall(grid, a, b);
        if (!shielded) {
          const touching = dist <= 1.5;
          const withinCoreChain = dist <= TURRET_CHAIN_RISK_DISTANCE + 0.01;
          unsafeTurretPairs.push({
            turretAId: a.id,
            turretBId: b.id,
            turretAKind: a.kind,
            turretBKind: b.kind,
            distance: round2(dist),
            touching,
            separatedByBlastWall: false,
            riskLevel: touching || withinCoreChain ? 'critical' : 'warning',
            reason: touching
              ? `${specA.name} and ${specB.name} are touching (${round2(dist)} tiles apart) with no blast wall — destruction will trigger immediate chain detonation.`
              : `${specA.name} and ${specB.name} are ${round2(dist)} tiles apart without a stone or steel blast wall separating them.`,
          });
        }
      }
    }
  }

  let turretSpacingSafetyScore = 100;
  if (explosiveTurrets.length === 0 && activeTurrets.length === 0) {
    turretSpacingSafetyScore = 40; // Neutral baseline when no turrets exist yet.
  } else {
    for (const pair of unsafeTurretPairs) {
      turretSpacingSafetyScore -= pair.touching ? 38 : pair.riskLevel === 'critical' ? 28 : 14;
    }
    turretSpacingSafetyScore = clampInt(turretSpacingSafetyScore, 0, 100);
  }

  // 3. Capability Inventory
  const miniCount = activeTurrets.filter((t) => t.kind === 'mini_turret').length;
  const autocannonCount = activeTurrets.filter((t) => t.kind === 'autocannon_turret').length;
  const slugCount = activeTurrets.filter((t) => t.kind === 'uranium_slug_turret').length;
  const firefoamTurretCount = activeTurrets.filter((t) => t.kind === 'firefoam_turret').length;
  const rocketswarmReadyCount = activeTurrets.filter(
    (t) => t.kind === 'rocketswarm_launcher' && !t.needsManualReload && t.ammoRemaining > 0
  ).length;
  const rocketswarmEmptyCount = activeTurrets.filter(
    (t) => t.kind === 'rocketswarm_launcher' && (t.needsManualReload || t.ammoRemaining <= 0)
  ).length;
  const mortarCount = activeTurrets.filter((t) => t.kind === 'mortar_battery').length;

  const armedSpikes = armedTraps.filter((tr) => tr.kind === 'spike_trap');
  const heavySpikes = armedSpikes.filter(
    (tr) => tr.material === 'steel' || tr.material === 'plasteel'
  );
  const armedHeIeds = armedTraps.filter((tr) => tr.kind === 'ied_he').length;
  const armedEmpIeds = armedTraps.filter((tr) => tr.kind === 'ied_emp').length;
  const armedFoamIeds = armedTraps.filter((tr) => tr.kind === 'ied_firefoam').length;
  const armedFireIeds = armedTraps.filter((tr) => tr.kind === 'ied_incendiary').length;
  const armedSmokeIeds = armedTraps.filter((tr) => tr.kind === 'ied_smoke').length;

  const heShells = defenseState.shellStockpile.he;
  const empShells = defenseState.shellStockpile.emp;
  const incShells = defenseState.shellStockpile.incendiary;
  const smokeShells = defenseState.shellStockpile.smoke;

  // 4. Power & Blackout Resilience Audit
  const totalTurretPowerDrawW = activeTurrets.reduce(
    (acc, t) => acc + DEFENSE_TURRET_CATALOG[t.kind].powerDrawW,
    0
  );
  const poweredTurretCount = activeTurrets.filter(
    (t) => DEFENSE_TURRET_CATALOG[t.kind].requiresPower
  ).length;
  const nonElectricArtilleryCount = mortarCount;
  const availablePowerW = input.availablePowerW ?? totalTurretPowerDrawW;
  const powerDeficitW =
    input.gridPowered === false
      ? totalTurretPowerDrawW
      : Math.max(0, totalTurretPowerDrawW - availablePowerW);
  const blackoutVulnerable = poweredTurretCount > 0 && nonElectricArtilleryCount === 0 && armedTraps.length < 2;

  // 5. Subscores
  const antiArmorReadinessScore = clampInt(
    autocannonCount * 28 +
      slugCount * 36 +
      rocketswarmReadyCount * 22 +
      heavySpikes.length * 10 +
      armedHeIeds * 12 +
      (mortarCount > 0 && heShells > 0 ? 18 : 0) +
      miniCount * 8,
    0,
    100
  );

  const empAndCounterTechScore = clampInt(
    armedEmpIeds * 32 +
      (mortarCount > 0 && empShells > 0 ? 32 : 0) +
      armedSmokeIeds * 22 +
      (mortarCount > 0 && smokeShells > 0 ? 16 : 0),
    0,
    100
  );

  const fireAndUtilityScore = clampInt(
    firefoamTurretCount * 38 +
      armedFoamIeds * 28 +
      (mortarCount > 0 ? 22 : 0) +
      (powerDeficitW === 0 ? 15 : 0),
    0,
    100
  );

  const trapVariety = new Set(armedTraps.map((tr) => tr.kind)).size;
  const chokepointTrapScore = clampInt(
    armedSpikes.length * 12 +
      (armedHeIeds + armedEmpIeds + armedFoamIeds + armedFireIeds + armedSmokeIeds) * 14 +
      trapVariety * 10,
    0,
    100
  );

  // 6. Faction Matchups (Kingdom / Viking / Spacer / Mechanoid)
  const kingdomScore = clampInt(
    perimeterCoverScore * 0.25 +
      Math.min(100, autocannonCount * 30 + slugCount * 30 + rocketswarmReadyCount * 25 + armedHeIeds * 15 + heavySpikes.length * 12 + (mortarCount > 0 && heShells > 0 ? 20 : 0)) * 0.55 +
      turretSpacingSafetyScore * 0.2,
    0,
    100
  );
  const kingdomStrengths: string[] = [];
  const kingdomGaps: string[] = [];
  if (autocannonCount + slugCount > 0) kingdomStrengths.push('High armor-piercing turrets defeat plate-armored knights');
  else kingdomGaps.push('Lacks Autocannon or Uranium Slug turrets to pierce heavy Kingdom armor');
  if (wallCornerPeekPositions > 0) kingdomStrengths.push('75% wall corner-peek bunkers shield defenders from crossbow volleys');
  else kingdomGaps.push('Add wall-and-sandbag corner-peek bunkers for 75% directional cover');
  if (rocketswarmReadyCount > 0 || (mortarCount > 0 && heShells > 0)) {
    kingdomStrengths.push('Area explosives break dense feudal siege formations');
  } else {
    kingdomGaps.push('Add HE mortar shells or a Rocketswarm Launcher against siege blocks');
  }

  const vikingScore = clampInt(
    perimeterCoverScore * 0.2 +
      Math.min(100, armedSpikes.length * 14 + armedFireIeds * 20 + armedHeIeds * 18 + rocketswarmReadyCount * 35 + miniCount * 15 + autocannonCount * 20 + (mortarCount > 0 && (heShells + incShells) > 0 ? 18 : 0)) * 0.65 +
      Math.min(100, (firefoamTurretCount + armedFoamIeds) * 45) * 0.15,
    0,
    100
  );
  const vikingStrengths: string[] = [];
  const vikingGaps: string[] = [];
  if (armedSpikes.length >= 2 || armedFireIeds > 0) {
    vikingStrengths.push('Trapped chokepoints bleed and slow Viking axe charges');
  } else {
    vikingGaps.push('Line entry corridors with Spike Traps or Incendiary IEDs to blunt Viking rushers');
  }
  if (rocketswarmReadyCount > 0 || autocannonCount > 0) {
    vikingStrengths.push('Saturation firepower shatters clustered shield-walls');
  } else {
    vikingGaps.push('Deploy a Rocketswarm Launcher or Autocannon Turret to break shield-wall swarms');
  }

  const spacerScore = clampInt(
    perimeterCoverScore * 0.25 +
      empAndCounterTechScore * 0.45 +
      Math.min(100, slugCount * 35 + autocannonCount * 25 + miniCount * 12) * 0.3,
    0,
    100
  );
  const spacerStrengths: string[] = [];
  const spacerGaps: string[] = [];
  if (armedEmpIeds > 0 || (mortarCount > 0 && empShells > 0)) {
    spacerStrengths.push('EMP charges strip Spacer shield belts on contact');
  } else {
    spacerGaps.push('Add EMP IEDs or EMP mortar shells to disable Spacer shield belts');
  }
  if (armedSmokeIeds > 0 || (mortarCount > 0 && smokeShells > 0)) {
    spacerStrengths.push('Tactical smoke clouds cut Spacer sniper accuracy by 45%');
  } else {
    spacerGaps.push('Deploy Smoke IEDs or Smoke shells to cut hostile ranged accuracy by 45%');
  }

  const mechScore = clampInt(
    empAndCounterTechScore * 0.35 +
      Math.min(100, slugCount * 42 + autocannonCount * 30 + rocketswarmReadyCount * 20 + (mortarCount > 0 && (empShells + heShells) > 0 ? 20 : 0)) * 0.45 +
      turretSpacingSafetyScore * 0.2,
    0,
    100
  );
  const mechStrengths: string[] = [];
  const mechGaps: string[] = [];
  if (armedEmpIeds > 0 || (mortarCount > 0 && empShells > 0)) {
    mechStrengths.push('EMP bursts lock down Mechanoids in prolonged stun windows');
  } else {
    mechGaps.push('Deploy EMP IEDs or craft EMP mortar shells to stun Mechanoid assaults');
  }
  if (slugCount > 0 || autocannonCount > 0) {
    mechStrengths.push('High-AP Uranium Slug / Autocannon fire penetrates Mechanoid armor');
  } else {
    mechGaps.push('Build Uranium Slug (65% AP) or Autocannon (42% AP) turrets to crack Mechanoid hulls');
  }
  if (unsafeTurretPairs.length > 0) {
    mechGaps.push('Tightly packed turrets risk chain-explosion wipeouts from heavy Mechanoid blasts');
  }

  const factionMatchups: Record<RaiderFactionArchetype, FactionDefenseMatchup> = {
    kingdom: {
      faction: 'kingdom',
      label: 'Feudal Kingdom Raids',
      readinessScore: kingdomScore,
      status: matchupStatus(kingdomScore),
      strengths: kingdomStrengths,
      gaps: kingdomGaps,
    },
    viking: {
      faction: 'viking',
      label: 'Viking Shield-Wall Raids',
      readinessScore: vikingScore,
      status: matchupStatus(vikingScore),
      strengths: vikingStrengths,
      gaps: vikingGaps,
    },
    spacer: {
      faction: 'spacer',
      label: 'Spacer Commando Raids',
      readinessScore: spacerScore,
      status: matchupStatus(spacerScore),
      strengths: spacerStrengths,
      gaps: spacerGaps,
    },
    mechanoid: {
      faction: 'mechanoid',
      label: 'Mechanoid Hive Assaults',
      readinessScore: mechScore,
      status: matchupStatus(mechScore),
      strengths: mechStrengths,
      gaps: mechGaps,
    },
  };

  // 7. Overall Weighted Readiness Score
  let overallScore = clampInt(
    perimeterCoverScore * 0.2 +
      turretSpacingSafetyScore * 0.2 +
      antiArmorReadinessScore * 0.22 +
      empAndCounterTechScore * 0.16 +
      fireAndUtilityScore * 0.1 +
      chokepointTrapScore * 0.12,
    0,
    100
  );
  if (powerDeficitW > 0) {
    overallScore = clampInt(overallScore - Math.min(20, Math.ceil(powerDeficitW / 40) * 4), 0, 100);
  }

  // 8. Concrete English Tactical Recommendations (UI & Autopilot)
  const recommendations: DefenseRecommendation[] = [];

  if (unsafeTurretPairs.length > 0) {
    const touchingCount = unsafeTurretPairs.filter((p) => p.touching).length;
    recommendations.push({
      id: 'fix-turret-chain-spacing',
      priority: 'critical',
      category: 'spacing',
      title: touchingCount > 0 ? 'Separate touching turrets immediately' : 'Insert blast walls between close turrets',
      detail:
        touchingCount > 0
          ? `${touchingCount} pair(s) of explosive turrets are touching without blast protection. A single destroyed turret will trigger a lethal chain explosion.`
          : `${unsafeTurretPairs.length} turret pair(s) sit within blast radius without a separating stone or steel blast wall.`,
      suggestedAction:
        'Leave at least 3 tiles between explosive turrets or build a stone, steel, or plasteel blast wall between them.',
    });
  }

  if (powerDeficitW > 0) {
    recommendations.push({
      id: 'resolve-defense-power-deficit',
      priority: 'critical',
      category: 'maintenance',
      title: 'Defense grid power shortfall',
      detail: `Active turrets draw ${totalTurretPowerDrawW}W, leaving a ${powerDeficitW}W shortfall that will take electric defenses offline.`,
      suggestedAction:
        'Add generators or batteries to cover turret wattage, and pair electric guns with a non-electric Mortar Battery (0W).',
    });
  }

  if (wallCornerPeekPositions === 0 && lowCoverTileCount < 3) {
    recommendations.push({
      id: 'build-layered-cover-pillbox',
      priority: 'high',
      category: 'cover',
      title: 'Build layered perimeter cover',
      detail:
        'Defenders fighting in open ground receive 0% cover. Alternating walls and sandbags grant 75% corner-peek cover and 55% firing-lane cover without blocking friendly sightlines.',
      suggestedAction:
        'Construct a wall-sandbag-wall firing line along the primary raid approach.',
    });
  } else if (wallCornerPeekPositions === 0) {
    recommendations.push({
      id: 'upgrade-to-corner-peek-bunkers',
      priority: 'medium',
      category: 'cover',
      title: 'Add wall corner-peek embrasures',
      detail:
        'Sandbags and barricades give 55% directional cover, but pairing them with adjacent wall pillars upgrades defenders to 75% corner-peek cover.',
      suggestedAction:
        'Place stone or steel wall pillars beside sandbags so marksmen can lean out with 75% cover.',
    });
  }

  if (autocannonCount === 0 && slugCount === 0) {
    recommendations.push({
      id: 'deploy-anti-armor-turrets',
      priority: 'high',
      category: 'anti_armor',
      title: 'Add high armor-penetration turrets',
      detail:
        'Without Autocannon (42% AP) or Uranium Slug (65% AP) turrets, heavily armored Kingdom knights and Mechanoids will shrug off light gunfire.',
      suggestedAction:
        'Construct an Autocannon Turret for mid-range bursts or a Uranium Slug Turret for 24-tile sniper penetration.',
    });
  }

  if (armedEmpIeds === 0 && !(mortarCount > 0 && empShells > 0)) {
    recommendations.push({
      id: 'prepare-emp-countermeasures',
      priority: 'high',
      category: 'emp_counter',
      title: 'Prepare EMP defenses against Mechanoids and Spacers',
      detail:
        'The colony currently has no EMP mines or EMP mortar shells to stun Mechanoids or strip Spacer shield belts.',
      suggestedAction:
        'Place an EMP IED at the main chokepoint or craft EMP shells for a Mortar Battery.',
    });
  }

  if (armedSmokeIeds === 0 && !(mortarCount > 0 && smokeShells > 0)) {
    recommendations.push({
      id: 'add-tactical-smoke-screening',
      priority: 'medium',
      category: 'emp_counter',
      title: 'Add smoke cover against enemy sharpshooters',
      detail:
        'Tactical smoke clouds cut hostile ranged accuracy by 45%, blunting Spacer and Mechanoid volley fire.',
      suggestedAction:
        'Deploy a Smoke IED in front of the firing line or stock Smoke shells for artillery support.',
    });
  }

  if (firefoamTurretCount === 0 && armedFoamIeds === 0) {
    recommendations.push({
      id: 'install-firefoam-suppression',
      priority: 'medium',
      category: 'fire_safety',
      title: 'Install non-lethal fire suppression',
      detail:
        'Incendiary raids and wildfires can burn through wooden walls and choke defenders without automated firefoam protection.',
      suggestedAction:
        'Build a 60W Firefoam Turret or place a Firefoam IED (4-tile extinguish radius) inside your defensive perimeter.',
    });
  }

  if (mortarCount === 0) {
    recommendations.push({
      id: 'build-non-electric-mortar',
      priority: 'medium',
      category: 'artillery',
      title: 'Build a non-electric Mortar Battery (0W)',
      detail:
        'A Mortar Battery uses zero electricity, providing map-wide HE, EMP, Incendiary, and Smoke fire support even during solar flares and power blackouts.',
      suggestedAction:
        'Construct a Mortar Battery and stock craftable HE and EMP shells.',
    });
  } else if (heShells + empShells + incShells + smokeShells === 0) {
    recommendations.push({
      id: 'craft-mortar-shells',
      priority: 'high',
      category: 'artillery',
      title: 'Craft shells for Mortar Battery',
      detail:
        'Your Mortar Battery is built but the shell magazine is empty, preventing indirect fire support.',
      suggestedAction:
        'Craft High-Explosive and EMP shells using steel, chemfuel, and components.',
    });
  }

  const depletedTurrets = activeTurrets.filter(
    (t) => t.ammoRemaining <= 0 || t.needsManualReload
  ).length;
  if (depletedTurrets > 0 || spentTraps.length > 0 || rocketswarmEmptyCount > 0) {
    recommendations.push({
      id: 'rearm-defenses',
      priority: 'high',
      category: 'maintenance',
      title: 'Rearm spent turrets and traps',
      detail: `${depletedTurrets} turret(s) need barrel rearming or manual reload, and ${spentTraps.length} trap(s) are sprung.`,
      suggestedAction:
        'Spend steel, chemfuel, and trap materials now so every emplacement is armed before the next raid.',
    });
  }

  const grade = scoreToGrade(overallScore);
  const summary =
    unsafeTurretPairs.length > 0
      ? `Defense Grade ${grade} (${overallScore}/100): ${unsafeTurretPairs.length} unsafe turret chain-explosion spacing hazard(s) detected.`
      : `Defense Grade ${grade} (${overallScore}/100): ${activeTurrets.length} active emplacement(s), ${armedTraps.length} armed trap(s), ${wallCornerPeekPositions} corner-peek bunker(s).`;

  return {
    overallScore,
    grade,
    subscores: {
      perimeterCoverScore,
      turretSpacingSafetyScore,
      antiArmorReadinessScore,
      empAndCounterTechScore,
      fireAndUtilityScore,
      chokepointTrapScore,
    },
    coverAudit: {
      lowCoverTileCount,
      wallCornerPeekPositions,
    },
    powerAudit: {
      totalTurretPowerDrawW,
      poweredTurretCount,
      nonElectricArtilleryCount,
      powerDeficitW,
      blackoutVulnerable,
    },
    unsafeTurretPairs,
    factionMatchups,
    recommendations,
    summary,
  };
}

// ============================================================================
// 9. Compact Save Serialization (< 4 KB Guaranteed)
// ============================================================================

const TURRET_CODE_LIST: readonly DefenseTurretKind[] = DEFENSE_TURRET_KINDS;
const TRAP_CODE_LIST: readonly DefenseTrapKind[] = DEFENSE_TRAP_KINDS;
const MATERIAL_CODE_LIST: readonly SpikeTrapMaterial[] = ['wood', 'stone', 'steel', 'plasteel'];

interface CompactLayeredDefenseWire {
  v: number;
  n: number;
  /** [id, kindIdx, x, y, hp, ammo, cooldown, needsReload(0|1), enabled(0|1), destroyed(0|1), kills] */
  t: Array<[string, number, number, number, number, number, number, number, number, number, number]>;
  /** [id, kindIdx, matIdx, x, y, armed(0|1), triggeredCount] */
  p: Array<[string, number, number, number, number, number, number]>;
  /** [he, emp, incendiary, smoke] */
  s: [number, number, number, number];
  /** [id, x, y, radius, remainingSeconds, penaltyPct] */
  k: Array<[string, number, number, number, number, number]>;
  /** [id, x, y, radius, remainingSeconds] */
  f: Array<[string, number, number, number, number]>;
}

function toCompactWire(state: LayeredDefenseState): CompactLayeredDefenseWire {
  return {
    v: LAYERED_DEFENSE_SAVE_VERSION,
    n: Math.max(1, Math.floor(state.nextId || 1)),
    t: state.turrets.slice(-48).map((t) => [
      String(t.id).slice(0, 12),
      Math.max(0, TURRET_CODE_LIST.indexOf(t.kind)),
      Math.floor(t.x),
      Math.floor(t.y),
      clampInt(t.hp, 0, 999),
      clampInt(t.ammoRemaining, 0, 999),
      round2(Math.max(0, t.cooldownRemaining)),
      t.needsManualReload ? 1 : 0,
      t.enabled ? 1 : 0,
      t.destroyed ? 1 : 0,
      Math.max(0, Math.floor(t.kills)),
    ]),
    p: state.traps.slice(-64).map((tr) => [
      String(tr.id).slice(0, 12),
      Math.max(0, TRAP_CODE_LIST.indexOf(tr.kind)),
      Math.max(0, MATERIAL_CODE_LIST.indexOf(tr.material)),
      Math.floor(tr.x),
      Math.floor(tr.y),
      tr.armed ? 1 : 0,
      Math.max(0, Math.floor(tr.triggeredCount)),
    ]),
    s: [
      Math.max(0, Math.floor(state.shellStockpile.he || 0)),
      Math.max(0, Math.floor(state.shellStockpile.emp || 0)),
      Math.max(0, Math.floor(state.shellStockpile.incendiary || 0)),
      Math.max(0, Math.floor(state.shellStockpile.smoke || 0)),
    ],
    k: state.smokeClouds
      .filter((c) => c.remainingSeconds > 0)
      .slice(-10)
      .map((c) => [
        String(c.id).slice(0, 12),
        round2(c.x),
        round2(c.y),
        round2(c.radius),
        round2(c.remainingSeconds),
        clampInt(c.accuracyPenaltyPct, 0, 90),
      ]),
    f: state.firefoamZones
      .filter((z) => z.remainingSeconds > 0)
      .slice(-12)
      .map((z) => [
        String(z.id).slice(0, 12),
        round2(z.x),
        round2(z.y),
        round2(z.radius),
        round2(z.remainingSeconds),
      ]),
  };
}

/**
 * Serializes `LayeredDefenseState` into a compact JSON payload guaranteed to
 * stay strictly under 4 KB (`LAYERED_DEFENSE_MAX_SAVE_BYTES = 4096`).
 */
export function serializeLayeredDefenseState(state: LayeredDefenseState): string {
  const wire = toCompactWire(state);
  const encoder = new TextEncoder();
  let json = JSON.stringify(wire);

  // Adaptive byte-budget guard under extreme stress states: trim transient zones first,
  // then spent traps / destroyed turrets, then oldest entries until strictly < 4096 bytes.
  while (encoder.encode(json).length >= LAYERED_DEFENSE_MAX_SAVE_BYTES && wire.f.length > 0) {
    wire.f.shift();
    json = JSON.stringify(wire);
  }
  while (encoder.encode(json).length >= LAYERED_DEFENSE_MAX_SAVE_BYTES && wire.k.length > 0) {
    wire.k.shift();
    json = JSON.stringify(wire);
  }
  while (encoder.encode(json).length >= LAYERED_DEFENSE_MAX_SAVE_BYTES && wire.p.length > 0) {
    const spentIdx = wire.p.findIndex((entry) => entry[5] === 0);
    wire.p.splice(spentIdx >= 0 ? spentIdx : 0, 1);
    json = JSON.stringify(wire);
  }
  while (encoder.encode(json).length >= LAYERED_DEFENSE_MAX_SAVE_BYTES && wire.t.length > 0) {
    const deadIdx = wire.t.findIndex((entry) => entry[9] === 1);
    wire.t.splice(deadIdx >= 0 ? deadIdx : 0, 1);
    json = JSON.stringify(wire);
  }

  return json;
}

/**
 * Deserializes compact wire JSON or partial `LayeredDefenseState` safely with
 * full validation and defaults.
 */
export function deserializeLayeredDefenseState(
  raw: string | Partial<LayeredDefenseState> | null | undefined
): LayeredDefenseState {
  const base = createInitialLayeredDefenseState();
  if (!raw) return base;

  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return base;
    }
  }
  if (!parsed || typeof parsed !== 'object') return base;

  const obj = parsed as Record<string, unknown>;

  // Compact wire format detection
  if (typeof obj.v === 'number' && Array.isArray(obj.t) && Array.isArray(obj.p)) {
    const wire = obj as unknown as CompactLayeredDefenseWire;
    const turrets: DefenseTurretInstance[] = wire.t.map((row, idx) => {
      const kind = TURRET_CODE_LIST[row[1]] ?? 'mini_turret';
      const spec = DEFENSE_TURRET_CATALOG[kind];
      return {
        id: String(row[0] ?? `t${idx + 1}`),
        kind,
        x: Math.floor(Number(row[2]) || 0),
        y: Math.floor(Number(row[3]) || 0),
        hp: clampInt(Number(row[4]) || 0, 0, spec.maxHp),
        maxHp: spec.maxHp,
        ammoRemaining: clampInt(Number(row[5]) || 0, 0, spec.barrelCapacity),
        cooldownRemaining: Math.max(0, Number(row[6]) || 0),
        needsManualReload: Boolean(row[7]),
        enabled: row[8] !== 0,
        destroyed: Boolean(row[9]),
        kills: Math.max(0, Math.floor(Number(row[10]) || 0)),
      };
    });

    const traps: DefenseTrapInstance[] = wire.p.map((row, idx) => {
      const kind = TRAP_CODE_LIST[row[1]] ?? 'spike_trap';
      const material = MATERIAL_CODE_LIST[row[2]] ?? DEFENSE_TRAP_CATALOG[kind].defaultMaterial;
      return {
        id: String(row[0] ?? `p${idx + 1}`),
        kind,
        material,
        x: Math.floor(Number(row[3]) || 0),
        y: Math.floor(Number(row[4]) || 0),
        armed: row[5] !== 0,
        triggeredCount: Math.max(0, Math.floor(Number(row[6]) || 0)),
      };
    });

    const s = Array.isArray(wire.s) ? wire.s : [0, 0, 0, 0];
    const smokeClouds: TacticalSmokeCloud[] = Array.isArray(wire.k)
      ? wire.k.map((row, idx) => ({
          id: String(row[0] ?? `smk${idx + 1}`),
          x: Number(row[1]) || 0,
          y: Number(row[2]) || 0,
          radius: Math.max(0.5, Number(row[3]) || 4),
          remainingSeconds: Math.max(0, Number(row[4]) || 0),
          accuracyPenaltyPct: clampInt(Number(row[5]) || SMOKE_RANGED_ACCURACY_PENALTY_PCT, 0, 90),
        }))
      : [];

    const firefoamZones: FirefoamZone[] = Array.isArray(wire.f)
      ? wire.f.map((row, idx) => ({
          id: String(row[0] ?? `fm${idx + 1}`),
          x: Number(row[1]) || 0,
          y: Number(row[2]) || 0,
          radius: Math.max(0.5, Number(row[3]) || 3.5),
          remainingSeconds: Math.max(0, Number(row[4]) || 0),
        }))
      : [];

    return {
      version: LAYERED_DEFENSE_SAVE_VERSION,
      nextId: Math.max(1, Math.floor(Number(wire.n) || 1)),
      turrets,
      traps,
      shellStockpile: {
        he: Math.max(0, Math.floor(Number(s[0]) || 0)),
        emp: Math.max(0, Math.floor(Number(s[1]) || 0)),
        incendiary: Math.max(0, Math.floor(Number(s[2]) || 0)),
        smoke: Math.max(0, Math.floor(Number(s[3]) || 0)),
      },
      smokeClouds,
      firefoamZones,
    };
  }

  // Plain object fallback
  const partial = parsed as Partial<LayeredDefenseState>;
  return {
    version: LAYERED_DEFENSE_SAVE_VERSION,
    nextId: Math.max(1, Math.floor(partial.nextId ?? 1)),
    turrets: Array.isArray(partial.turrets) ? partial.turrets.map((t) => ({ ...t })) : [],
    traps: Array.isArray(partial.traps) ? partial.traps.map((tr) => ({ ...tr })) : [],
    shellStockpile: {
      he: Math.max(0, Math.floor(partial.shellStockpile?.he ?? 0)),
      emp: Math.max(0, Math.floor(partial.shellStockpile?.emp ?? 0)),
      incendiary: Math.max(0, Math.floor(partial.shellStockpile?.incendiary ?? 0)),
      smoke: Math.max(0, Math.floor(partial.shellStockpile?.smoke ?? 0)),
    },
    smokeClouds: Array.isArray(partial.smokeClouds) ? partial.smokeClouds.map((c) => ({ ...c })) : [],
    firefoamZones: Array.isArray(partial.firefoamZones) ? partial.firefoamZones.map((f) => ({ ...f })) : [],
  };
}
