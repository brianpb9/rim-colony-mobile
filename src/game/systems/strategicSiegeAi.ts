// ============================================================================
// Wave 40 Track 1 — RimWorld Strategic Enemy Sieges, Sappers & Breachers AI
//
// Standalone, 100% deterministic (zero non-seeded RNG), zero-enemy-nerf,
// save-compact (< 4 KB JSON) tactical raid & siege engine.
//
// Implements 4 progressively unlocked RimWorld raid archetypes:
//   1. direct_assault     (Day 1+,  Wealth 0+)      — Full-strength frontal push
//   2. wall_sapper        (Day 5+,  Wealth 3,500+)  — Avoids turret fire cones,
//                                                     mines weakest perimeter wall
//                                                     toward bedrooms & depots
//   3. mortar_siege       (Day 10+, Wealth 8,500+)  — Builds fortified sandbag
//                                                     staging camp + enemy mortar
//                                                     shelling every 18s until
//                                                     assaulted or counter-battered
//   4. drop_pod_breacher  (Day 14+, Wealth 14,000+) — Drop-pod insertion with
//                                                     Breaching Axes (5x wall dmg)
//                                                     & EMP Grenades targeting
//                                                     Shield Belts & power conduits
// ============================================================================

// ============================================================================
// 1. Constants & Deterministic Seeded PRNG Helpers
// ============================================================================

export const STRATEGIC_SIEGE_SAVE_VERSION = 1;
export const STRATEGIC_SIEGE_MAX_SAVE_BYTES = 4096;

export const ENEMY_MORTAR_SHELL_INTERVAL_SEC = 18;
export const ENEMY_MORTAR_STAGING_DURATION_SEC = 12;
export const ENEMY_MORTAR_HE_DAMAGE = 85;
export const ENEMY_MORTAR_INCENDIARY_DAMAGE = 45;
export const ENEMY_MORTAR_BLAST_RADIUS = 3.5;
export const ENEMY_MORTAR_MAX_RANGE = 64;
export const ENEMY_MORTAR_MIN_STANDOFF = 12;

export const SIEGE_SANDBAG_COVER_PCT = 55;
export const SIEGE_SANDBAG_MAX_HP = 180;
export const SIEGE_MORTAR_MAX_HP = 240;
export const SIEGE_AMMO_COOKOFF_DAMAGE = 140;

export const SAPPER_BASE_WALL_DPS = 36;
export const SAPPER_WALL_DAMAGE_MULTIPLIER = 3.0;

export const BREACHER_AXE_BASE_DAMAGE = 18;
export const BREACHER_AXE_STRUCTURE_MULTIPLIER = 5.0;
export const BREACHER_EMP_RADIUS = 4;
export const BREACHER_EMP_SHIELD_DRAIN_PCT = 100;
export const BREACHER_EMP_SHIELD_LOCKOUT_SEC = 25;
export const BREACHER_EMP_CONDUIT_DISABLE_SEC = 30;
export const BREACHER_EMP_TURRET_STUN_SEC = 18;

export const STRATEGIC_SIEGE_MAX_CHRONICLE = 12;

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

/** Deterministic FNV-1a 32-bit string hash. */
export function hashSiegeSalt(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Deterministic SplitMix32/Mulberry32 mixer. */
export function mixSiegeSeed(seed: number, salt: number | string = 0): number {
  const base = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  const saltInt = typeof salt === 'string' ? hashSiegeSalt(salt) : Math.trunc(salt) >>> 0;
  let state = (base ^ Math.imul(saltInt ^ 0x9e3779b9, 0x85ebca6b)) >>> 0;
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

/** Deterministic float in [0, 1). */
export function deterministicSiegeFloat(seed: number, salt: number | string = 0): number {
  return mixSiegeSeed(seed, salt) / 0x100000000;
}

/** Deterministic signed float in [-1, 1]. */
export function deterministicSiegeSigned(seed: number, salt: number | string = 0): number {
  return deterministicSiegeFloat(seed, salt) * 2 - 1;
}

/** Deterministic integer in [min, max] inclusive. */
export function deterministicSiegeInt(
  seed: number,
  min: number,
  max: number,
  salt: number | string = 0
): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  if (hi <= lo) return lo;
  return lo + (mixSiegeSeed(seed, salt) % (hi - lo + 1));
}

// ============================================================================
// 2. Raid Archetype Taxonomy & Progressive Unlock Catalog (Zero Enemy Nerfs)
// ============================================================================

export type StrategicRaidArchetypeId =
  | 'direct_assault'
  | 'wall_sapper'
  | 'mortar_siege'
  | 'drop_pod_breacher';

export const STRATEGIC_RAID_ARCHETYPE_IDS: readonly StrategicRaidArchetypeId[] = [
  'direct_assault',
  'wall_sapper',
  'mortar_siege',
  'drop_pod_breacher',
] as const;

export type SiegeFlank = 'N' | 'S' | 'E' | 'W';

export type WallMaterialKind = 'wood' | 'stone' | 'steel' | 'plasteel';

export type SiegeShellKind = 'he' | 'incendiary' | 'emp';

export type SiegeCampStatus =
  | 'staging'
  | 'shelling'
  | 'assaulting'
  | 'counter_battered'
  | 'defeated';

export type StrategicRaidPhase =
  | 'approaching'
  | 'staging'
  | 'shelling'
  | 'sapping_wall'
  | 'breaching_drop'
  | 'assaulting'
  | 'counter_battered'
  | 'repelled';

export interface StrategicRaidArchetypeSpec {
  readonly id: StrategicRaidArchetypeId;
  readonly label: string;
  readonly minDay: number;
  readonly minWealth: number;
  readonly entryMode: 'map_edge' | 'sapper_flank' | 'siege_camp' | 'drop_pod';
  /** Zero enemy nerfs: always >= 1.0 full authentic RimWorld combat stats. */
  readonly enemyHpMultiplier: number;
  readonly enemyDamageMultiplier: number;
  readonly wallDamageMultiplier: number;
  readonly avoidsTurretCones: boolean;
  readonly usesMortars: boolean;
  readonly usesEmpGrenades: boolean;
  readonly usesBreachingAxes: boolean;
  readonly summary: string;
}

export const STRATEGIC_RAID_ARCHETYPE_CATALOG: Readonly<
  Record<StrategicRaidArchetypeId, StrategicRaidArchetypeSpec>
> = {
  direct_assault: {
    id: 'direct_assault',
    label: 'Direct Assault',
    minDay: 1,
    minWealth: 0,
    entryMode: 'map_edge',
    enemyHpMultiplier: 1.0,
    enemyDamageMultiplier: 1.0,
    wallDamageMultiplier: 1.0,
    avoidsTurretCones: false,
    usesMortars: false,
    usesEmpGrenades: false,
    usesBreachingAxes: false,
    summary: 'Full-strength frontal assault pushing straight through colony approaches.',
  },
  wall_sapper: {
    id: 'wall_sapper',
    label: 'Wall Sapper Strike',
    minDay: 5,
    minWealth: 3500,
    entryMode: 'sapper_flank',
    enemyHpMultiplier: 1.0,
    enemyDamageMultiplier: 1.0,
    wallDamageMultiplier: SAPPER_WALL_DAMAGE_MULTIPLIER,
    avoidsTurretCones: true,
    usesMortars: false,
    usesEmpGrenades: false,
    usesBreachingAxes: false,
    summary:
      'Sappers skirt active turret fire cones and mine the weakest perimeter wall toward bedrooms and depots.',
  },
  mortar_siege: {
    id: 'mortar_siege',
    label: 'Fortified Mortar Siege',
    minDay: 10,
    minWealth: 8500,
    entryMode: 'siege_camp',
    enemyHpMultiplier: 1.05,
    enemyDamageMultiplier: 1.0,
    wallDamageMultiplier: 1.5,
    avoidsTurretCones: true,
    usesMortars: true,
    usesEmpGrenades: false,
    usesBreachingAxes: false,
    summary:
      'Builds a sandbag-fortified staging camp and shells the colony every 18s until assaulted or counter-battered.',
  },
  drop_pod_breacher: {
    id: 'drop_pod_breacher',
    label: 'Drop-Pod Breachers',
    minDay: 14,
    minWealth: 14000,
    entryMode: 'drop_pod',
    enemyHpMultiplier: 1.1,
    enemyDamageMultiplier: 1.05,
    wallDamageMultiplier: BREACHER_AXE_STRUCTURE_MULTIPLIER,
    avoidsTurretCones: true,
    usesMortars: false,
    usesEmpGrenades: true,
    usesBreachingAxes: true,
    summary:
      'Drop-pod raiders armed with Breaching Axes (5x wall damage) and EMP grenades targeting Shield Belts and power conduits.',
  },
};

export const WALL_MATERIAL_TOUGHNESS: Readonly<Record<WallMaterialKind, number>> = {
  wood: 1.0,
  stone: 2.2,
  steel: 2.6,
  plasteel: 4.0,
};

// ============================================================================
// 3. Colony Tactical Snapshot & Weakness Analysis Types
// ============================================================================

export interface TacticalCoord {
  x: number;
  y: number;
}

export interface ColonyPerimeterWall {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  material: WallMaterialKind;
  isPerimeter?: boolean;
}

export interface ColonyTurretSensor {
  id: string;
  x: number;
  y: number;
  range: number;
  /** Optional facing angle in degrees (0 = +X East, 90 = +Y South). Omit for 360° turret. */
  facingDeg?: number;
  /** Optional total firing arc in degrees (default 360). */
  arcDeg?: number;
  enabled: boolean;
  powered?: boolean;
}

export interface ColonyInteriorTarget {
  id: string;
  kind: 'bedroom' | 'depot' | 'workshop' | 'hospital' | 'generator' | 'battery' | 'power_conduit';
  x: number;
  y: number;
  value: number;
  hp?: number;
  maxHp?: number;
}

export interface ColonyShieldBeltWearer {
  id: string;
  name: string;
  x: number;
  y: number;
  shieldHp: number;
  shieldMaxHp: number;
}

export interface ColonyTacticalSnapshot {
  width: number;
  height: number;
  colonyCenter?: TacticalCoord;
  walls: readonly ColonyPerimeterWall[];
  turrets: readonly ColonyTurretSensor[];
  interiorTargets: readonly ColonyInteriorTarget[];
  powerConduits?: readonly ColonyInteriorTarget[];
  shieldBeltWearers?: readonly ColonyShieldBeltWearer[];
}

export interface SapperTargetCandidate {
  wallId: string;
  x: number;
  y: number;
  material: WallMaterialKind;
  hp: number;
  maxHp: number;
  turretCoverageCount: number;
  nearestInteriorTargetId: string | null;
  nearestInteriorTargetKind: ColonyInteriorTarget['kind'] | null;
  distanceToInterior: number;
  flank: SiegeFlank;
  vulnerabilityScore: number;
}

export interface BreacherTargetPlan {
  dropCenter: TacticalCoord;
  targetedShieldWearerIds: string[];
  targetedPowerConduitIds: string[];
  targetedWallIds: string[];
  empValueScore: number;
}

export interface SiegeCampSiteCandidate {
  x: number;
  y: number;
  flank: SiegeFlank;
  distanceToCore: number;
  turretExposure: number;
  siteScore: number;
}

export interface ColonyWeaknessAnalysis {
  colonyCenter: TacticalCoord;
  totalWallsEvaluated: number;
  turretCoveredWallCount: number;
  unprotectedWallCount: number;
  weakestFlank: SiegeFlank;
  overallVulnerabilityScore: number;
  bestSapperTarget: SapperTargetCandidate | null;
  rankedSapperTargets: SapperTargetCandidate[];
  sapperApproachPath: TacticalCoord[];
  breacherTargetPlan: BreacherTargetPlan;
  recommendedSiegeCampSite: SiegeCampSiteCandidate;
  recommendedArchetype: StrategicRaidArchetypeId;
  defenseRecommendations: string[];
}

// ============================================================================
// 4. Active Raid, Siege Camp, Sapper & Breacher State Types
// ============================================================================

export interface SiegeSandbagSegment {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  coverPct: number;
}

export interface EnemyMortarEmplacement {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  operational: boolean;
  stunnedSec: number;
  shellsFired: number;
}

export interface SiegeStagingCamp {
  id: string;
  x: number;
  y: number;
  flank: SiegeFlank;
  status: SiegeCampStatus;
  stagingRemainingSec: number;
  shellIntervalSec: number;
  shellTimerSec: number;
  heShells: number;
  incendiaryShells: number;
  sandbags: SiegeSandbagSegment[];
  mortars: EnemyMortarEmplacement[];
  totalShellsFired: number;
  counterBatteryHits: number;
  ammoCookoffTriggered: boolean;
}

export interface SapperOperationState {
  targetWallId: string;
  targetWallX: number;
  targetWallY: number;
  targetWallMaterial: WallMaterialKind;
  targetWallHp: number;
  targetWallMaxHp: number;
  targetInteriorId: string | null;
  targetInteriorKind: ColonyInteriorTarget['kind'] | null;
  avoidedTurretCount: number;
  breached: boolean;
  sapperDps: number;
  approachPath: TacticalCoord[];
}

export interface BreacherOperationState {
  dropCenter: TacticalCoord;
  podsLanded: boolean;
  empGrenadesRemaining: number;
  empDetonations: number;
  breachingAxeWallHits: number;
  disabledConduitIds: string[];
  disabledConduitTimerSec: number;
  stunnedTurretIds: string[];
  stunnedTurretTimerSec: number;
  overloadedShieldWearerIds: string[];
  shieldLockoutTimerSec: number;
}

export interface ActiveStrategicRaid {
  id: string;
  archetype: StrategicRaidArchetypeId;
  factionName: string;
  dayLaunched: number;
  wealthAtLaunch: number;
  flank: SiegeFlank;
  phase: StrategicRaidPhase;
  raiderCountInitial: number;
  raidersAlive: number;
  raiderHpEach: number;
  raiderDpsEach: number;
  elapsedSec: number;
  colonyDamageInflicted: number;
  siegeCamp: SiegeStagingCamp | null;
  sapperOp: SapperOperationState | null;
  breacherOp: BreacherOperationState | null;
}

export interface StrategicSiegeChronicleEntry {
  day: number;
  sec: number;
  archetype: StrategicRaidArchetypeId;
  text: string;
}

export interface StrategicSiegeState {
  version: number;
  seed: number;
  currentDay: number;
  nextRaidSeq: number;
  lastArchetype: StrategicRaidArchetypeId | null;
  activeRaid: ActiveStrategicRaid | null;
  totalRaidsLaunched: number;
  totalShellsFiredByEnemy: number;
  totalCounterBatteryWins: number;
  totalWallsBreached: number;
  totalShieldsOverloaded: number;
  chronicle: StrategicSiegeChronicleEntry[];
}

// ============================================================================
// 5. Resolution Result & Digest Types
// ============================================================================

export interface EnemyMortarVolleyEvent {
  mortarId: string;
  shellKind: 'he' | 'incendiary';
  aimX: number;
  aimY: number;
  impactX: number;
  impactY: number;
  damage: number;
  blastRadius: number;
  ignitedFire: boolean;
  targetDescription: string;
}

export interface StrategicSiegeStepResult {
  dtSec: number;
  phase: StrategicRaidPhase | null;
  mortarVolleys: EnemyMortarVolleyEvent[];
  sapperWallDamage: number;
  sapperWallBreached: boolean;
  breacherEmpTriggered: boolean;
  breacherAxeDamage: number;
  campTransitionedToAssault: boolean;
  events: string[];
}

export interface CounterBatteryParams {
  shellKind: SiegeShellKind;
  shellCount?: number;
  accuracyBonus?: number;
  seedSalt?: number | string;
}

export interface CounterBatteryResult {
  ok: boolean;
  reason?: string;
  shellsFired: number;
  directHits: number;
  sandbagDamage: number;
  mortarDamage: number;
  mortarsDestroyed: number;
  mortarsStunned: number;
  raidersEliminated: number;
  ammoCookoffTriggered: boolean;
  campNeutralized: boolean;
  newCampStatus: SiegeCampStatus | null;
  summary: string;
}

export interface AssaultSiegeCampResult {
  ok: boolean;
  reason?: string;
  raidersEliminated: number;
  mortarsDamaged: number;
  shellingHalted: boolean;
  newCampStatus: SiegeCampStatus | null;
  summary: string;
}

export interface BreacherEmpStrikeResult {
  ok: boolean;
  reason?: string;
  impactCenter: TacticalCoord;
  overloadedShields: Array<{
    wearerId: string;
    name: string;
    shieldDrained: number;
    lockoutSec: number;
  }>;
  disabledConduitIds: string[];
  stunnedTurretIds: string[];
  conduitDisableSec: number;
  turretStunSec: number;
  summary: string;
}

export interface BreacherAxeStrikeResult {
  ok: boolean;
  wallId: string;
  rawDamage: number;
  structureMultiplier: number;
  totalDamage: number;
  wallRemainingHp: number;
  wallDestroyed: boolean;
}

export interface StrategicSiegeAiMindDigest {
  headline: string;
  threatLevel: 'calm' | 'elevated' | 'high' | 'critical';
  currentDay: number;
  activeArchetype: StrategicRaidArchetypeId | null;
  activePhase: StrategicRaidPhase | null;
  unlockedArchetypes: StrategicRaidArchetypeId[];
  alerts: string[];
  recommendations: string[];
  chronicleTail: string[];
}

// ============================================================================
// 6. State Initialization & Chronicle Helpers
// ============================================================================

export function createInitialStrategicSiegeState(
  seed = 40401,
  currentDay = 1
): StrategicSiegeState {
  return {
    version: STRATEGIC_SIEGE_SAVE_VERSION,
    seed: Math.trunc(Number.isFinite(seed) ? seed : 40401) >>> 0,
    currentDay: Math.max(1, Math.floor(currentDay)),
    nextRaidSeq: 1,
    lastArchetype: null,
    activeRaid: null,
    totalRaidsLaunched: 0,
    totalShellsFiredByEnemy: 0,
    totalCounterBatteryWins: 0,
    totalWallsBreached: 0,
    totalShieldsOverloaded: 0,
    chronicle: [],
  };
}

function appendChronicle(
  state: StrategicSiegeState,
  archetype: StrategicRaidArchetypeId,
  text: string,
  sec = 0
): void {
  const trimmed = text.trim().slice(0, 140);
  if (!trimmed) return;
  state.chronicle.push({
    day: Math.max(1, Math.floor(state.currentDay)),
    sec: Math.max(0, Math.round(sec)),
    archetype,
    text: trimmed,
  });
  if (state.chronicle.length > STRATEGIC_SIEGE_MAX_CHRONICLE) {
    state.chronicle.splice(0, state.chronicle.length - STRATEGIC_SIEGE_MAX_CHRONICLE);
  }
}

// ============================================================================
// 7. Progressive Unlock & Deterministic Archetype Selection
// ============================================================================

export function isRaidArchetypeUnlocked(
  archetype: StrategicRaidArchetypeId,
  colonyDay: number,
  colonyWealth: number
): boolean {
  const spec = STRATEGIC_RAID_ARCHETYPE_CATALOG[archetype];
  const day = Math.max(1, Math.floor(colonyDay));
  const wealth = Math.max(0, colonyWealth);
  return day >= spec.minDay && wealth >= spec.minWealth;
}

export function getUnlockedRaidArchetypes(
  colonyDay: number,
  colonyWealth: number
): StrategicRaidArchetypeId[] {
  return STRATEGIC_RAID_ARCHETYPE_IDS.filter((id) =>
    isRaidArchetypeUnlocked(id, colonyDay, colonyWealth)
  );
}

export function selectStrategicRaidArchetype(
  state: StrategicSiegeState,
  colonyDay: number,
  colonyWealth: number,
  analysis?: ColonyWeaknessAnalysis | null
): StrategicRaidArchetypeId {
  const unlocked = getUnlockedRaidArchetypes(colonyDay, colonyWealth);
  if (unlocked.length <= 1) return 'direct_assault';

  // Weight unlocked archetypes by tactical opportunity (zero nerfs, smart RimWorld storyteller)
  const weights: Array<{ id: StrategicRaidArchetypeId; weight: number }> = unlocked.map((id) => {
    let w = 20;
    if (id === 'direct_assault') {
      w = unlocked.length >= 3 ? 14 : 24;
    } else if (id === 'wall_sapper') {
      w = 26;
      if (analysis && analysis.unprotectedWallCount > 0 && analysis.turretCoveredWallCount > 0) {
        w += 18;
      }
    } else if (id === 'mortar_siege') {
      w = 28;
      if (analysis && analysis.turretCoveredWallCount >= 4) {
        w += 16;
      }
    } else if (id === 'drop_pod_breacher') {
      w = 30;
      if (analysis && analysis.breacherTargetPlan.empValueScore >= 40) {
        w += 22;
      }
    }
    // Anti-repetition penalty so raids stay varied
    if (state.lastArchetype === id && unlocked.length > 1) {
      w = Math.max(5, Math.floor(w * 0.35));
    }
    return { id, weight: w };
  });

  const totalWeight = weights.reduce((acc, item) => acc + item.weight, 0);
  const roll =
    deterministicSiegeFloat(
      state.seed,
      `select:${colonyDay}:${Math.round(colonyWealth)}:${state.nextRaidSeq}`
    ) * totalWeight;

  let cursor = 0;
  for (const item of weights) {
    cursor += item.weight;
    if (roll < cursor) return item.id;
  }
  return weights[weights.length - 1].id;
}

// ============================================================================
// 8. Deterministic Geometry & Turret Fire-Cone Analysis
// ============================================================================

function euclideanDistance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function normalizeAngleDeg(deg: number): number {
  let a = deg % 360;
  if (a < 0) a += 360;
  return a;
}

function angularDiffDeg(a: number, b: number): number {
  const diff = Math.abs(normalizeAngleDeg(a) - normalizeAngleDeg(b));
  return diff > 180 ? 360 - diff : diff;
}

function inferFlank(x: number, y: number, center: TacticalCoord): SiegeFlank {
  const dx = x - center.x;
  const dy = y - center.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'E' : 'W';
  }
  return dy >= 0 ? 'S' : 'N';
}

/** Deterministic Bresenham LoS check against intact blocking wall tiles (excluding endpoints). */
function hasTurretLineOfSight(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  wallSet: ReadonlySet<string>
): boolean {
  let x0 = Math.round(ax);
  let y0 = Math.round(ay);
  const x1 = Math.round(bx);
  const y1 = Math.round(by);
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (x0 !== x1 || y0 !== y1) {
    const e2 = err * 2;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
    if (x0 === x1 && y0 === y1) break;
    if (wallSet.has(`${x0},${y0}`)) {
      return false;
    }
  }
  return true;
}

/** Check whether tile (tx, ty) falls inside an active turret's firing cone & line of sight. */
export function isTileInTurretFireCone(
  tx: number,
  ty: number,
  turret: ColonyTurretSensor,
  wallSet?: ReadonlySet<string>
): boolean {
  if (!turret.enabled || turret.powered === false) return false;
  const dist = euclideanDistance(turret.x, turret.y, tx, ty);
  if (dist > turret.range) return false;
  if (dist > 0.001 && turret.arcDeg !== undefined && turret.arcDeg < 360 && turret.facingDeg !== undefined) {
    const angleToTile = (Math.atan2(ty - turret.y, tx - turret.x) * 180) / Math.PI;
    if (angularDiffDeg(angleToTile, turret.facingDeg) > turret.arcDeg / 2) {
      return false;
    }
  }
  if (wallSet && !hasTurretLineOfSight(turret.x, turret.y, tx, ty, wallSet)) {
    return false;
  }
  return true;
}

/** Count how many active turrets cover tile (tx, ty). */
export function countTurretCoverageAtTile(
  tx: number,
  ty: number,
  turrets: readonly ColonyTurretSensor[],
  wallSet?: ReadonlySet<string>
): number {
  let count = 0;
  for (const turret of turrets) {
    if (isTileInTurretFireCone(tx, ty, turret, wallSet)) {
      count += 1;
    }
  }
  return count;
}

function buildSapperApproachPath(
  targetWall: TacticalCoord,
  flank: SiegeFlank,
  width: number,
  height: number,
  turrets: readonly ColonyTurretSensor[],
  wallSet: ReadonlySet<string>
): TacticalCoord[] {
  const start: TacticalCoord =
    flank === 'N'
      ? { x: clampInt(targetWall.x, 1, width - 2), y: 1 }
      : flank === 'S'
        ? { x: clampInt(targetWall.x, 1, width - 2), y: height - 2 }
        : flank === 'W'
          ? { x: 1, y: clampInt(targetWall.y, 1, height - 2) }
          : { x: width - 2, y: clampInt(targetWall.y, 1, height - 2) };

  const path: TacticalCoord[] = [start];
  let cx = start.x;
  let cy = start.y;
  const visited = new Set<string>([`${cx},${cy}`]);
  const maxSteps = Math.max(24, width + height);

  for (let step = 0; step < maxSteps; step++) {
    if (cx === targetWall.x && cy === targetWall.y) break;
    const neighbors: TacticalCoord[] = [
      { x: cx + 1, y: cy },
      { x: cx - 1, y: cy },
      { x: cx, y: cy + 1 },
      { x: cx, y: cy - 1 },
    ].filter(
      (n) =>
        n.x >= 0 &&
        n.x < width &&
        n.y >= 0 &&
        n.y < height &&
        !visited.has(`${n.x},${n.y}`) &&
        ((n.x === targetWall.x && n.y === targetWall.y) || !wallSet.has(`${n.x},${n.y}`))
    );

    if (neighbors.length === 0) {
      path.push({ x: targetWall.x, y: targetWall.y });
      break;
    }

    // Score each neighbor: strongly avoid turret cones, then minimize distance to breach wall
    neighbors.sort((a, b) => {
      const covA = countTurretCoverageAtTile(a.x, a.y, turrets, wallSet);
      const covB = countTurretCoverageAtTile(b.x, b.y, turrets, wallSet);
      const costA = covA * 100 + euclideanDistance(a.x, a.y, targetWall.x, targetWall.y);
      const costB = covB * 100 + euclideanDistance(b.x, b.y, targetWall.x, targetWall.y);
      if (costA !== costB) return costA - costB;
      if (a.x !== b.x) return a.x - b.x;
      return a.y - b.y;
    });

    const next = neighbors[0];
    cx = next.x;
    cy = next.y;
    visited.add(`${cx},${cy}`);
    path.push(next);
  }

  // Compact path to at most 10 waypoints for crisp UI & <4KB save
  if (path.length <= 10) return path;
  const sampled: TacticalCoord[] = [path[0]];
  const stride = (path.length - 1) / 8;
  for (let i = 1; i <= 8; i++) {
    sampled.push(path[Math.round(i * stride)]);
  }
  sampled.push(path[path.length - 1]);
  return sampled;
}

// ============================================================================
// 9. Deterministic Tactical Weakness Analyzer (`analyzeColonyWeaknesses`)
// ============================================================================

export function analyzeColonyWeaknesses(
  snapshot: ColonyTacticalSnapshot
): ColonyWeaknessAnalysis {
  const width = Math.max(16, Math.floor(snapshot.width));
  const height = Math.max(16, Math.floor(snapshot.height));
  const intactWalls = snapshot.walls.filter((w) => w.hp > 0);
  const activeTurrets = snapshot.turrets.filter((t) => t.enabled && t.powered !== false);

  // Determine colony center from explicit coord or centroid of interior targets / walls
  let colonyCenter: TacticalCoord;
  if (snapshot.colonyCenter) {
    colonyCenter = {
      x: clampInt(snapshot.colonyCenter.x, 1, width - 2),
      y: clampInt(snapshot.colonyCenter.y, 1, height - 2),
    };
  } else if (snapshot.interiorTargets.length > 0) {
    const sx = snapshot.interiorTargets.reduce((a, t) => a + t.x, 0);
    const sy = snapshot.interiorTargets.reduce((a, t) => a + t.y, 0);
    colonyCenter = {
      x: clampInt(sx / snapshot.interiorTargets.length, 1, width - 2),
      y: clampInt(sy / snapshot.interiorTargets.length, 1, height - 2),
    };
  } else if (intactWalls.length > 0) {
    const sx = intactWalls.reduce((a, w) => a + w.x, 0);
    const sy = intactWalls.reduce((a, w) => a + w.y, 0);
    colonyCenter = {
      x: clampInt(sx / intactWalls.length, 1, width - 2),
      y: clampInt(sy / intactWalls.length, 1, height - 2),
    };
  } else {
    colonyCenter = { x: Math.floor(width / 2), y: Math.floor(height / 2) };
  }

  const wallSet = new Set<string>(intactWalls.map((w) => `${Math.round(w.x)},${Math.round(w.y)}`));

  // Priority interior targets for sappers: bedrooms and depots first, then others
  const sapperInteriorPool = snapshot.interiorTargets.filter(
    (t) => t.kind === 'bedroom' || t.kind === 'depot'
  );
  const fallbackInteriorPool =
    sapperInteriorPool.length > 0 ? sapperInteriorPool : snapshot.interiorTargets;

  const flankExposure: Record<SiegeFlank, number> = { N: 0, S: 0, E: 0, W: 0 };
  let turretCoveredWallCount = 0;
  let unprotectedWallCount = 0;

  const rankedSapperTargets: SapperTargetCandidate[] = intactWalls.map((wall) => {
    const flank = inferFlank(wall.x, wall.y, colonyCenter);
    // Exterior approach tile 1 step outward from colony center
    const stepX = wall.x === colonyCenter.x ? 0 : wall.x > colonyCenter.x ? 1 : -1;
    const stepY = wall.y === colonyCenter.y ? 0 : wall.y > colonyCenter.y ? 1 : -1;
    const approachX = clampInt(wall.x + stepX, 0, width - 1);
    const approachY = clampInt(wall.y + stepY, 0, height - 1);

    const wallCov = countTurretCoverageAtTile(wall.x, wall.y, activeTurrets, wallSet);
    const approachCov = countTurretCoverageAtTile(approachX, approachY, activeTurrets, wallSet);
    const turretCoverageCount = Math.max(wallCov, approachCov);

    if (turretCoverageCount > 0) {
      turretCoveredWallCount += 1;
    } else {
      unprotectedWallCount += 1;
    }

    let nearestTarget: ColonyInteriorTarget | null = null;
    let minDist = Infinity;
    for (const target of fallbackInteriorPool) {
      const d = euclideanDistance(wall.x, wall.y, target.x, target.y);
      if (d < minDist) {
        minDist = d;
        nearestTarget = target;
      }
    }
    const distanceToInterior = Number.isFinite(minDist)
      ? round2(minDist)
      : round2(euclideanDistance(wall.x, wall.y, colonyCenter.x, colonyCenter.y));

    const toughness = WALL_MATERIAL_TOUGHNESS[wall.material] ?? 1.5;
    const hpRatio = wall.maxHp > 0 ? clamp(wall.hp / wall.maxHp, 0.05, 1) : 1;
    const effectiveWallStrength = wall.hp * toughness;

    // Higher score = weaker & better sapper target
    const turretPenalty = turretCoverageCount * 120;
    const materialWeaknessBonus = (4.5 - toughness) * 24 + (1 - hpRatio) * 35;
    const hpBonus = clamp(45 - effectiveWallStrength / 40, 0, 45);
    const interiorProximityBonus = clamp(32 - distanceToInterior * 2.2, 0, 32);
    const priorityTargetBonus =
      nearestTarget?.kind === 'bedroom' || nearestTarget?.kind === 'depot' ? 18 : 0;

    const vulnerabilityScore = round2(
      100 + materialWeaknessBonus + hpBonus + interiorProximityBonus + priorityTargetBonus - turretPenalty
    );

    flankExposure[flank] += Math.max(0, vulnerabilityScore);

    return {
      wallId: wall.id,
      x: wall.x,
      y: wall.y,
      material: wall.material,
      hp: wall.hp,
      maxHp: wall.maxHp,
      turretCoverageCount,
      nearestInteriorTargetId: nearestTarget?.id ?? null,
      nearestInteriorTargetKind: nearestTarget?.kind ?? null,
      distanceToInterior,
      flank,
      vulnerabilityScore,
    };
  });

  rankedSapperTargets.sort((a, b) => {
    if (b.vulnerabilityScore !== a.vulnerabilityScore) {
      return b.vulnerabilityScore - a.vulnerabilityScore;
    }
    if (a.turretCoverageCount !== b.turretCoverageCount) {
      return a.turretCoverageCount - b.turretCoverageCount;
    }
    if (a.hp !== b.hp) return a.hp - b.hp;
    return a.wallId.localeCompare(b.wallId);
  });

  const bestSapperTarget = rankedSapperTargets[0] ?? null;
  const sapperApproachPath = bestSapperTarget
    ? buildSapperApproachPath(
        { x: bestSapperTarget.x, y: bestSapperTarget.y },
        bestSapperTarget.flank,
        width,
        height,
        activeTurrets,
        wallSet
      )
    : [];

  // Weakest flank determination
  const flanks: SiegeFlank[] = ['N', 'E', 'S', 'W'];
  flanks.sort((a, b) => flankExposure[b] - flankExposure[a]);
  const weakestFlank: SiegeFlank =
    bestSapperTarget?.flank ?? (flankExposure[flanks[0]] > 0 ? flanks[0] : 'N');

  // Breacher EMP & Drop-Pod analysis (targets Shield Belts + Power Conduits/Generators/Batteries)
  const powerNodes: ColonyInteriorTarget[] = [
    ...(snapshot.powerConduits ?? []),
    ...snapshot.interiorTargets.filter(
      (t) => t.kind === 'power_conduit' || t.kind === 'generator' || t.kind === 'battery'
    ),
  ];
  const shieldWearers = (snapshot.shieldBeltWearers ?? []).filter((w) => w.shieldHp > 0);

  const dropCandidates: TacticalCoord[] = [
    ...shieldWearers.map((s) => ({ x: s.x, y: s.y })),
    ...powerNodes.map((p) => ({ x: p.x, y: p.y })),
    colonyCenter,
  ];

  let bestBreacherPlan: BreacherTargetPlan = {
    dropCenter: { ...colonyCenter },
    targetedShieldWearerIds: [],
    targetedPowerConduitIds: [],
    targetedWallIds: [],
    empValueScore: 0,
  };

  for (const cand of dropCandidates) {
    const hitShields = shieldWearers
      .filter((s) => euclideanDistance(cand.x, cand.y, s.x, s.y) <= BREACHER_EMP_RADIUS)
      .map((s) => s.id);
    const hitConduits = powerNodes
      .filter((p) => euclideanDistance(cand.x, cand.y, p.x, p.y) <= BREACHER_EMP_RADIUS)
      .map((p) => p.id);
    const hitWalls = intactWalls
      .filter((w) => euclideanDistance(cand.x, cand.y, w.x, w.y) <= BREACHER_EMP_RADIUS)
      .map((w) => w.id);

    const score = hitShields.length * 35 + hitConduits.length * 22 + Math.min(4, hitWalls.length) * 6;
    if (score > bestBreacherPlan.empValueScore) {
      bestBreacherPlan = {
        dropCenter: { x: Math.round(cand.x), y: Math.round(cand.y) },
        targetedShieldWearerIds: Array.from(new Set(hitShields)),
        targetedPowerConduitIds: Array.from(new Set(hitConduits)),
        targetedWallIds: Array.from(new Set(hitWalls)),
        empValueScore: score,
      };
    }
  }

  // Recommended Siege Camp site (near perimeter, safe from turrets, within mortar range)
  const recommendedSiegeCampSite = computeSiegeCampPosition(
    width,
    height,
    colonyCenter,
    activeTurrets,
    weakestFlank,
    wallSet
  );

  // Overall vulnerability score (0-100)
  const unprotectedRatio =
    intactWalls.length > 0 ? unprotectedWallCount / intactWalls.length : 1;
  const turretDeficitScore = activeTurrets.length === 0 ? 35 : clamp(20 - activeTurrets.length * 3, 0, 20);
  const empExposureScore = clamp(bestBreacherPlan.empValueScore * 0.35, 0, 25);
  const overallVulnerabilityScore = clampInt(
    unprotectedRatio * 50 + turretDeficitScore + empExposureScore,
    0,
    100
  );

  // Recommended archetype if all were unlocked
  let recommendedArchetype: StrategicRaidArchetypeId = 'direct_assault';
  if (bestBreacherPlan.empValueScore >= 55) {
    recommendedArchetype = 'drop_pod_breacher';
  } else if (turretCoveredWallCount >= 4 && unprotectedWallCount === 0) {
    recommendedArchetype = 'mortar_siege';
  } else if (bestSapperTarget && bestSapperTarget.turretCoverageCount === 0) {
    recommendedArchetype = 'wall_sapper';
  }

  const defenseRecommendations: string[] = [];
  if (bestSapperTarget && bestSapperTarget.turretCoverageCount === 0) {
    defenseRecommendations.push(
      `Reinforce ${bestSapperTarget.material} wall ${bestSapperTarget.wallId} at (${bestSapperTarget.x},${bestSapperTarget.y}) on ${bestSapperTarget.flank} flank — outside all turret fire cones.`
    );
  }
  if (activeTurrets.length >= 2 && unprotectedWallCount > 0) {
    defenseRecommendations.push(
      `${unprotectedWallCount} perimeter wall tile(s) lack turret coverage; add overlapping fire cones to deter sappers.`
    );
  }
  if (bestBreacherPlan.targetedPowerConduitIds.length > 0 || bestBreacherPlan.targetedShieldWearerIds.length > 0) {
    defenseRecommendations.push(
      `EMP breach risk at (${bestBreacherPlan.dropCenter.x},${bestBreacherPlan.dropCenter.y}): ${bestBreacherPlan.targetedShieldWearerIds.length} Shield Belt(s) and ${bestBreacherPlan.targetedPowerConduitIds.length} power node(s) clustered within radius ${BREACHER_EMP_RADIUS}.`
    );
  }
  defenseRecommendations.push(
    `Keep a counter-battery Mortar manned to neutralize ${recommendedSiegeCampSite.flank}-flank siege camps at (${recommendedSiegeCampSite.x},${recommendedSiegeCampSite.y}).`
  );

  return {
    colonyCenter,
    totalWallsEvaluated: intactWalls.length,
    turretCoveredWallCount,
    unprotectedWallCount,
    weakestFlank,
    overallVulnerabilityScore,
    bestSapperTarget,
    rankedSapperTargets,
    sapperApproachPath,
    breacherTargetPlan: bestBreacherPlan,
    recommendedSiegeCampSite,
    recommendedArchetype,
    defenseRecommendations,
  };
}

// ============================================================================
// 10. Siege Staging Camp Builder
// ============================================================================

export function computeSiegeCampPosition(
  width: number,
  height: number,
  colonyCenter: TacticalCoord,
  turrets: readonly ColonyTurretSensor[],
  preferredFlank: SiegeFlank,
  wallSet?: ReadonlySet<string>
): SiegeCampSiteCandidate {
  const margin = 4;
  const candidateCoords: Array<{ x: number; y: number; flank: SiegeFlank }> = [
    { x: clampInt(colonyCenter.x, margin, width - margin - 1), y: margin, flank: 'N' },
    { x: clampInt(colonyCenter.x, margin, width - margin - 1), y: height - margin - 1, flank: 'S' },
    { x: margin, y: clampInt(colonyCenter.y, margin, height - margin - 1), flank: 'W' },
    { x: width - margin - 1, y: clampInt(colonyCenter.y, margin, height - margin - 1), flank: 'E' },
  ];

  const scored: SiegeCampSiteCandidate[] = candidateCoords.map((c) => {
    const dist = round2(euclideanDistance(c.x, c.y, colonyCenter.x, colonyCenter.y));
    const exposure = countTurretCoverageAtTile(c.x, c.y, turrets, wallSet);
    const inMortarRange = dist <= ENEMY_MORTAR_MAX_RANGE ? 20 : -50;
    const standoffBonus = dist >= ENEMY_MORTAR_MIN_STANDOFF ? 25 : dist;
    const flankBonus = c.flank === preferredFlank ? 12 : 0;
    const siteScore = round2(100 + inMortarRange + standoffBonus + flankBonus - exposure * 90);
    return {
      x: c.x,
      y: c.y,
      flank: c.flank,
      distanceToCore: dist,
      turretExposure: exposure,
      siteScore,
    };
  });

  scored.sort((a, b) => b.siteScore - a.siteScore);
  return scored[0];
}

export function buildSiegeStagingCamp(params: {
  campId: string;
  x: number;
  y: number;
  flank: SiegeFlank;
  colonyWealth: number;
  stagingDurationSec?: number;
}): SiegeStagingCamp {
  const cx = Math.round(params.x);
  const cy = Math.round(params.y);
  const mortarCount = params.colonyWealth >= 15000 ? 2 : 1;
  const heShells = mortarCount === 2 ? 10 : 6;
  const incendiaryShells = mortarCount === 2 ? 6 : 4;

  // 8-segment fortified sandbag ring around the camp center
  const offsets: ReadonlyArray<readonly [number, number]> = [
    [-2, -1],
    [0, -2],
    [2, -1],
    [2, 1],
    [0, 2],
    [-2, 1],
    [-1, -2],
    [1, 2],
  ];

  const sandbags: SiegeSandbagSegment[] = offsets.map(([ox, oy], idx) => ({
    id: `${params.campId}_sb${idx + 1}`,
    x: cx + ox,
    y: cy + oy,
    hp: SIEGE_SANDBAG_MAX_HP,
    maxHp: SIEGE_SANDBAG_MAX_HP,
    coverPct: SIEGE_SANDBAG_COVER_PCT,
  }));

  const mortars: EnemyMortarEmplacement[] = [];
  for (let i = 0; i < mortarCount; i++) {
    mortars.push({
      id: `${params.campId}_m${i + 1}`,
      x: cx + (i === 0 ? -1 : 1),
      y: cy,
      hp: SIEGE_MORTAR_MAX_HP,
      maxHp: SIEGE_MORTAR_MAX_HP,
      operational: true,
      stunnedSec: 0,
      shellsFired: 0,
    });
  }

  const stagingRemainingSec = Math.max(
    0,
    params.stagingDurationSec ?? ENEMY_MORTAR_STAGING_DURATION_SEC
  );

  return {
    id: params.campId,
    x: cx,
    y: cy,
    flank: params.flank,
    status: stagingRemainingSec > 0 ? 'staging' : 'shelling',
    stagingRemainingSec,
    shellIntervalSec: ENEMY_MORTAR_SHELL_INTERVAL_SEC,
    shellTimerSec: 0,
    heShells,
    incendiaryShells,
    sandbags,
    mortars,
    totalShellsFired: 0,
    counterBatteryHits: 0,
    ammoCookoffTriggered: false,
  };
}

// ============================================================================
// 11. Launching Strategic Raids
// ============================================================================

export interface LaunchStrategicRaidOptions {
  colonyDay: number;
  colonyWealth: number;
  snapshot: ColonyTacticalSnapshot;
  factionName?: string;
  forceArchetype?: StrategicRaidArchetypeId;
  stagingDurationSec?: number;
}

export interface LaunchStrategicRaidResult {
  ok: boolean;
  reason?: string;
  raid: ActiveStrategicRaid | null;
  analysis: ColonyWeaknessAnalysis;
}

export function launchStrategicRaid(
  state: StrategicSiegeState,
  options: LaunchStrategicRaidOptions
): LaunchStrategicRaidResult {
  const analysis = analyzeColonyWeaknesses(options.snapshot);
  const day = Math.max(1, Math.floor(options.colonyDay));
  const wealth = Math.max(0, options.colonyWealth);
  state.currentDay = Math.max(state.currentDay, day);

  const archetype =
    options.forceArchetype ?? selectStrategicRaidArchetype(state, day, wealth, analysis);

  if (!options.forceArchetype && !isRaidArchetypeUnlocked(archetype, day, wealth)) {
    return {
      ok: false,
      reason: `Archetype ${archetype} is locked at Day ${day}, Wealth ${wealth}.`,
      raid: null,
      analysis,
    };
  }

  const spec = STRATEGIC_RAID_ARCHETYPE_CATALOG[archetype];
  const raidSeq = state.nextRaidSeq++;
  const raidId = `raid_${raidSeq}`;
  const factionName =
    options.factionName ??
    (archetype === 'drop_pod_breacher'
      ? 'Iron-Vane Spacer Syndicate'
      : archetype === 'mortar_siege'
        ? 'Red-Crest Artillery Company'
        : archetype === 'wall_sapper'
          ? 'Ash-Pick Sapper Guild'
          : 'Frontier Marauders');

  // Full RimWorld-scaled raider strength (ZERO enemy nerfs)
  const baseRaiders = clampInt(3 + Math.floor(wealth / 2800) + Math.floor(day / 4), 3, 24);
  const raiderHpEach = Math.round(100 * spec.enemyHpMultiplier);
  const raiderDpsEach = round2(14 * spec.enemyDamageMultiplier);

  let siegeCamp: SiegeStagingCamp | null = null;
  let sapperOp: SapperOperationState | null = null;
  let breacherOp: BreacherOperationState | null = null;
  let phase: StrategicRaidPhase = 'approaching';
  let flank: SiegeFlank = analysis.weakestFlank;

  if (archetype === 'mortar_siege') {
    const site = analysis.recommendedSiegeCampSite;
    flank = site.flank;
    siegeCamp = buildSiegeStagingCamp({
      campId: `camp_${raidSeq}`,
      x: site.x,
      y: site.y,
      flank: site.flank,
      colonyWealth: wealth,
      stagingDurationSec: options.stagingDurationSec,
    });
    phase = siegeCamp.status === 'staging' ? 'staging' : 'shelling';
    appendChronicle(
      state,
      archetype,
      `${factionName} erected a sandbag mortar siege camp on the ${flank} flank (${site.x},${site.y}) with ${siegeCamp.mortars.length} mortar(s).`,
      0
    );
  } else if (archetype === 'wall_sapper') {
    const target = analysis.bestSapperTarget;
    flank = target?.flank ?? analysis.weakestFlank;
    phase = 'sapping_wall';
    sapperOp = {
      targetWallId: target?.wallId ?? 'perimeter_wall_0',
      targetWallX: target?.x ?? analysis.colonyCenter.x,
      targetWallY: target?.y ?? analysis.colonyCenter.y,
      targetWallMaterial: target?.material ?? 'wood',
      targetWallHp: target?.hp ?? 180,
      targetWallMaxHp: target?.maxHp ?? 180,
      targetInteriorId: target?.nearestInteriorTargetId ?? null,
      targetInteriorKind: target?.nearestInteriorTargetKind ?? null,
      avoidedTurretCount: options.snapshot.turrets.filter((t) => t.enabled).length,
      breached: false,
      sapperDps: round2(SAPPER_BASE_WALL_DPS * Math.max(1, Math.min(3, Math.floor(baseRaiders / 3)))),
      approachPath: analysis.sapperApproachPath,
    };
    appendChronicle(
      state,
      archetype,
      `${factionName} sappers skirted turret fire cones on the ${flank} flank, targeting ${sapperOp.targetWallMaterial} wall ${sapperOp.targetWallId} toward ${sapperOp.targetInteriorKind ?? 'colony core'}.`,
      0
    );
  } else if (archetype === 'drop_pod_breacher') {
    phase = 'breaching_drop';
    breacherOp = {
      dropCenter: { ...analysis.breacherTargetPlan.dropCenter },
      podsLanded: false,
      empGrenadesRemaining: Math.max(2, Math.floor(baseRaiders / 2)),
      empDetonations: 0,
      breachingAxeWallHits: 0,
      disabledConduitIds: [],
      disabledConduitTimerSec: 0,
      stunnedTurretIds: [],
      stunnedTurretTimerSec: 0,
      overloadedShieldWearerIds: [],
      shieldLockoutTimerSec: 0,
    };
    appendChronicle(
      state,
      archetype,
      `${factionName} drop-pod breachers descending at (${breacherOp.dropCenter.x},${breacherOp.dropCenter.y}) with Breaching Axes & EMP grenades.`,
      0
    );
  } else {
    phase = 'assaulting';
    appendChronicle(
      state,
      archetype,
      `${factionName} launched a ${baseRaiders}-raider direct assault from the ${flank} flank.`,
      0
    );
  }

  const raid: ActiveStrategicRaid = {
    id: raidId,
    archetype,
    factionName,
    dayLaunched: day,
    wealthAtLaunch: Math.round(wealth),
    flank,
    phase,
    raiderCountInitial: baseRaiders,
    raidersAlive: baseRaiders,
    raiderHpEach,
    raiderDpsEach,
    elapsedSec: 0,
    colonyDamageInflicted: 0,
    siegeCamp,
    sapperOp,
    breacherOp,
  };

  state.activeRaid = raid;
  state.lastArchetype = archetype;
  state.totalRaidsLaunched += 1;

  return { ok: true, raid, analysis };
}

// ============================================================================
// 12. Breacher EMP Grenades & Breaching Axe Resolution
// ============================================================================

export function resolveBreacherEmpStrike(
  state: StrategicSiegeState,
  snapshot: ColonyTacticalSnapshot,
  impactCenter?: TacticalCoord
): BreacherEmpStrikeResult {
  const raid = state.activeRaid;
  const center = impactCenter ?? raid?.breacherOp?.dropCenter ?? snapshot.colonyCenter ?? { x: 12, y: 12 };

  if (raid?.breacherOp && raid.breacherOp.empGrenadesRemaining <= 0) {
    return {
      ok: false,
      reason: 'No EMP grenades remaining.',
      impactCenter: center,
      overloadedShields: [],
      disabledConduitIds: [],
      stunnedTurretIds: [],
      conduitDisableSec: 0,
      turretStunSec: 0,
      summary: 'Breachers have no EMP grenades remaining.',
    };
  }

  const overloadedShields: BreacherEmpStrikeResult['overloadedShields'] = [];
  for (const wearer of snapshot.shieldBeltWearers ?? []) {
    if (
      wearer.shieldHp > 0 &&
      euclideanDistance(center.x, center.y, wearer.x, wearer.y) <= BREACHER_EMP_RADIUS
    ) {
      const drained = Math.round((wearer.shieldHp * BREACHER_EMP_SHIELD_DRAIN_PCT) / 100);
      overloadedShields.push({
        wearerId: wearer.id,
        name: wearer.name,
        shieldDrained: drained,
        lockoutSec: BREACHER_EMP_SHIELD_LOCKOUT_SEC,
      });
    }
  }

  const powerNodes = [
    ...(snapshot.powerConduits ?? []),
    ...snapshot.interiorTargets.filter(
      (t) => t.kind === 'power_conduit' || t.kind === 'generator' || t.kind === 'battery'
    ),
  ];
  const disabledConduitIds = Array.from(
    new Set(
      powerNodes
        .filter((p) => euclideanDistance(center.x, center.y, p.x, p.y) <= BREACHER_EMP_RADIUS)
        .map((p) => p.id)
    )
  );

  const stunnedTurretIds = snapshot.turrets
    .filter(
      (t) =>
        t.enabled &&
        euclideanDistance(center.x, center.y, t.x, t.y) <= BREACHER_EMP_RADIUS
    )
    .map((t) => t.id);

  if (raid?.breacherOp) {
    raid.breacherOp.empGrenadesRemaining = Math.max(0, raid.breacherOp.empGrenadesRemaining - 1);
    raid.breacherOp.empDetonations += 1;
    raid.breacherOp.overloadedShieldWearerIds = Array.from(
      new Set([
        ...raid.breacherOp.overloadedShieldWearerIds,
        ...overloadedShields.map((s) => s.wearerId),
      ])
    );
    raid.breacherOp.disabledConduitIds = Array.from(
      new Set([...raid.breacherOp.disabledConduitIds, ...disabledConduitIds])
    );
    raid.breacherOp.stunnedTurretIds = Array.from(
      new Set([...raid.breacherOp.stunnedTurretIds, ...stunnedTurretIds])
    );
    if (overloadedShields.length > 0) {
      raid.breacherOp.shieldLockoutTimerSec = Math.max(
        raid.breacherOp.shieldLockoutTimerSec,
        BREACHER_EMP_SHIELD_LOCKOUT_SEC
      );
      state.totalShieldsOverloaded += overloadedShields.length;
    }
    if (disabledConduitIds.length > 0) {
      raid.breacherOp.disabledConduitTimerSec = Math.max(
        raid.breacherOp.disabledConduitTimerSec,
        BREACHER_EMP_CONDUIT_DISABLE_SEC
      );
    }
    if (stunnedTurretIds.length > 0) {
      raid.breacherOp.stunnedTurretTimerSec = Math.max(
        raid.breacherOp.stunnedTurretTimerSec,
        BREACHER_EMP_TURRET_STUN_SEC
      );
    }
    appendChronicle(
      state,
      'drop_pod_breacher',
      `EMP grenade detonated at (${center.x},${center.y}): ${overloadedShields.length} Shield Belt(s) overloaded, ${disabledConduitIds.length} power node(s) & ${stunnedTurretIds.length} turret(s) disrupted.`,
      raid.elapsedSec
    );
  }

  const summary = `EMP strike at (${center.x},${center.y}) drained ${overloadedShields.length} Shield Belt(s), disabled ${disabledConduitIds.length} power conduit(s) for ${BREACHER_EMP_CONDUIT_DISABLE_SEC}s, and stunned ${stunnedTurretIds.length} turret(s).`;

  return {
    ok: true,
    impactCenter: center,
    overloadedShields,
    disabledConduitIds,
    stunnedTurretIds,
    conduitDisableSec: disabledConduitIds.length > 0 ? BREACHER_EMP_CONDUIT_DISABLE_SEC : 0,
    turretStunSec: stunnedTurretIds.length > 0 ? BREACHER_EMP_TURRET_STUN_SEC : 0,
    summary,
  };
}

export function resolveBreacherAxeStrike(
  wall: { id: string; hp: number },
  swings = 1
): BreacherAxeStrikeResult {
  const count = Math.max(1, Math.floor(swings));
  const rawDamage = BREACHER_AXE_BASE_DAMAGE * count;
  const totalDamage = Math.round(rawDamage * BREACHER_AXE_STRUCTURE_MULTIPLIER);
  const wallRemainingHp = Math.max(0, wall.hp - totalDamage);
  return {
    ok: true,
    wallId: wall.id,
    rawDamage,
    structureMultiplier: BREACHER_AXE_STRUCTURE_MULTIPLIER,
    totalDamage,
    wallRemainingHp,
    wallDestroyed: wallRemainingHp <= 0,
  };
}

// ============================================================================
// 13. Enemy Mortar Shelling & Deterministic Simulation Step
// ============================================================================

export function stepStrategicSiegeAi(
  state: StrategicSiegeState,
  dtSec: number,
  snapshot?: ColonyTacticalSnapshot
): StrategicSiegeStepResult {
  const dt = Math.max(0, Number.isFinite(dtSec) ? dtSec : 0);
  const raid = state.activeRaid;
  const result: StrategicSiegeStepResult = {
    dtSec: dt,
    phase: raid?.phase ?? null,
    mortarVolleys: [],
    sapperWallDamage: 0,
    sapperWallBreached: false,
    breacherEmpTriggered: false,
    breacherAxeDamage: 0,
    campTransitionedToAssault: false,
    events: [],
  };

  if (!raid || dt <= 0 || raid.phase === 'repelled') {
    return result;
  }

  raid.elapsedSec = round2(raid.elapsedSec + dt);

  // 1. Mortar Siege tick (staging -> 18s shelling cadence -> assault on ammo depletion/collapse)
  if (raid.archetype === 'mortar_siege' && raid.siegeCamp) {
    const camp = raid.siegeCamp;

    for (const m of camp.mortars) {
      if (m.stunnedSec > 0) {
        m.stunnedSec = Math.max(0, round2(m.stunnedSec - dt));
      }
    }

    let shellingDt = dt;
    if (camp.status === 'staging') {
      const consumedForStaging = Math.min(dt, camp.stagingRemainingSec);
      camp.stagingRemainingSec = Math.max(0, round2(camp.stagingRemainingSec - consumedForStaging));
      shellingDt = Math.max(0, round2(dt - consumedForStaging));
      if (camp.stagingRemainingSec <= 0) {
        camp.status = 'shelling';
        raid.phase = 'shelling';
        const msg = `${raid.factionName} completed sandbag siege camp fortifications — enemy mortar shelling commenced (every ${camp.shellIntervalSec}s).`;
        result.events.push(msg);
        appendChronicle(state, 'mortar_siege', msg, raid.elapsedSec);
      }
    }

    if (camp.status === 'shelling' && shellingDt > 0) {
      const operationalMortars = camp.mortars.filter((m) => m.operational && m.hp > 0);
      const totalAmmo = camp.heShells + camp.incendiaryShells;

      if (operationalMortars.length === 0 || totalAmmo <= 0 || raid.raidersAlive <= 0) {
        if (raid.raidersAlive <= 0) {
          camp.status = 'defeated';
          raid.phase = 'repelled';
        } else {
          camp.status = 'assaulting';
          raid.phase = 'assaulting';
          result.campTransitionedToAssault = true;
          const msg = `${raid.factionName} siege mortars are spent/silenced — surviving raiders charge the colony!`;
          result.events.push(msg);
          appendChronicle(state, 'mortar_siege', msg, raid.elapsedSec);
        }
      } else {
        camp.shellTimerSec = round2(camp.shellTimerSec + shellingDt);
        while (camp.shellTimerSec >= camp.shellIntervalSec && camp.heShells + camp.incendiaryShells > 0) {
          camp.shellTimerSec = round2(camp.shellTimerSec - camp.shellIntervalSec);
          const readyMortars = camp.mortars.filter(
            (m) => m.operational && m.hp > 0 && m.stunnedSec <= 0
          );
          if (readyMortars.length === 0) break;

          for (const mortar of readyMortars) {
            if (camp.heShells + camp.incendiaryShells <= 0) break;
            const useIncendiary =
              camp.incendiaryShells > 0 &&
              (camp.heShells === 0 || camp.totalShellsFired % 3 === 2);
            const shellKind: 'he' | 'incendiary' = useIncendiary ? 'incendiary' : 'he';
            if (shellKind === 'he') {
              camp.heShells -= 1;
            } else {
              camp.incendiaryShells -= 1;
            }

            const volleyIndex = camp.totalShellsFired + 1;
            const targets = snapshot?.interiorTargets ?? [];
            const chosenTarget =
              targets.length > 0
                ? targets[mixSiegeSeed(state.seed, `mortar_tgt:${raid.id}:${volleyIndex}`) % targets.length]
                : null;
            const aimX = chosenTarget?.x ?? snapshot?.colonyCenter?.x ?? 20;
            const aimY = chosenTarget?.y ?? snapshot?.colonyCenter?.y ?? 20;

            const scatterX = Math.round(
              deterministicSiegeSigned(state.seed, `scatter_x:${raid.id}:${volleyIndex}`) * 3
            );
            const scatterY = Math.round(
              deterministicSiegeSigned(state.seed, `scatter_y:${raid.id}:${volleyIndex}`) * 3
            );
            const impactX = aimX + scatterX;
            const impactY = aimY + scatterY;
            const damage =
              shellKind === 'he' ? ENEMY_MORTAR_HE_DAMAGE : ENEMY_MORTAR_INCENDIARY_DAMAGE;

            mortar.shellsFired += 1;
            camp.totalShellsFired += 1;
            state.totalShellsFiredByEnemy += 1;
            raid.colonyDamageInflicted += damage;

            const targetDesc = chosenTarget
              ? `${chosenTarget.kind} (${chosenTarget.id})`
              : 'colony interior';

            const volley: EnemyMortarVolleyEvent = {
              mortarId: mortar.id,
              shellKind,
              aimX,
              aimY,
              impactX,
              impactY,
              damage,
              blastRadius: ENEMY_MORTAR_BLAST_RADIUS,
              ignitedFire: shellKind === 'incendiary',
              targetDescription: targetDesc,
            };
            result.mortarVolleys.push(volley);
            const msg = `Enemy ${shellKind.toUpperCase()} mortar shell impacted (${impactX},${impactY}) near ${targetDesc} for ${damage} dmg.`;
            result.events.push(msg);
            appendChronicle(state, 'mortar_siege', msg, raid.elapsedSec);
          }
        }

        // Check if ammo ran dry right after firing
        if (camp.heShells + camp.incendiaryShells <= 0 && camp.status === 'shelling') {
          camp.status = 'assaulting';
          raid.phase = 'assaulting';
          result.campTransitionedToAssault = true;
          const msg = `${raid.factionName} exhausted siege shells and began a direct assault!`;
          result.events.push(msg);
          appendChronicle(state, 'mortar_siege', msg, raid.elapsedSec);
        }
      }
    }
  }

  // 2. Wall Sapper tick
  if (raid.archetype === 'wall_sapper' && raid.sapperOp) {
    const sap = raid.sapperOp;
    if (!sap.breached && raid.raidersAlive > 0) {
      const dmg = round2(sap.sapperDps * dt);
      sap.targetWallHp = Math.max(0, round2(sap.targetWallHp - dmg));
      result.sapperWallDamage = dmg;
      raid.colonyDamageInflicted = round2(raid.colonyDamageInflicted + dmg);
      if (sap.targetWallHp <= 0) {
        sap.breached = true;
        raid.phase = 'assaulting';
        result.sapperWallBreached = true;
        state.totalWallsBreached += 1;
        const msg = `Sappers breached ${sap.targetWallMaterial} wall ${sap.targetWallId} at (${sap.targetWallX},${sap.targetWallY}), pouring toward ${sap.targetInteriorKind ?? 'colony core'}!`;
        result.events.push(msg);
        appendChronicle(state, 'wall_sapper', msg, raid.elapsedSec);
      }
    }
  }

  // 3. Drop-Pod Breacher tick
  if (raid.archetype === 'drop_pod_breacher' && raid.breacherOp) {
    const br = raid.breacherOp;
    if (br.disabledConduitTimerSec > 0) {
      br.disabledConduitTimerSec = Math.max(0, round2(br.disabledConduitTimerSec - dt));
      if (br.disabledConduitTimerSec === 0) br.disabledConduitIds = [];
    }
    if (br.stunnedTurretTimerSec > 0) {
      br.stunnedTurretTimerSec = Math.max(0, round2(br.stunnedTurretTimerSec - dt));
      if (br.stunnedTurretTimerSec === 0) br.stunnedTurretIds = [];
    }
    if (br.shieldLockoutTimerSec > 0) {
      br.shieldLockoutTimerSec = Math.max(0, round2(br.shieldLockoutTimerSec - dt));
      if (br.shieldLockoutTimerSec === 0) br.overloadedShieldWearerIds = [];
    }

    if (!br.podsLanded && raid.raidersAlive > 0) {
      br.podsLanded = true;
      raid.phase = 'assaulting';
      if (snapshot && br.empGrenadesRemaining > 0) {
        const empRes = resolveBreacherEmpStrike(state, snapshot, br.dropCenter);
        if (empRes.ok) {
          result.breacherEmpTriggered = true;
          result.events.push(empRes.summary);
        }
      }
      // Breaching axe strike against nearest wall within radius
      const axeSwings = Math.max(1, Math.floor(raid.raidersAlive / 2));
      const axeDmg = Math.round(
        BREACHER_AXE_BASE_DAMAGE * BREACHER_AXE_STRUCTURE_MULTIPLIER * axeSwings
      );
      br.breachingAxeWallHits += axeSwings;
      result.breacherAxeDamage = axeDmg;
      raid.colonyDamageInflicted = round2(raid.colonyDamageInflicted + axeDmg);
      result.events.push(
        `Drop-pod breachers landed at (${br.dropCenter.x},${br.dropCenter.y}) and dealt ${axeDmg} Breaching Axe structural damage.`
      );
    }
  }

  result.phase = raid.phase;
  return result;
}

// ============================================================================
// 14. Colony Counter-Battery & Siege Camp Assault Resolution
// ============================================================================

export function resolveColonyCounterBattery(
  state: StrategicSiegeState,
  params: CounterBatteryParams
): CounterBatteryResult {
  const raid = state.activeRaid;
  if (!raid || raid.archetype !== 'mortar_siege' || !raid.siegeCamp) {
    return {
      ok: false,
      reason: 'No active enemy mortar siege camp to counter-battery.',
      shellsFired: 0,
      directHits: 0,
      sandbagDamage: 0,
      mortarDamage: 0,
      mortarsDestroyed: 0,
      mortarsStunned: 0,
      raidersEliminated: 0,
      ammoCookoffTriggered: false,
      campNeutralized: false,
      newCampStatus: null,
      summary: 'No active siege camp.',
    };
  }

  const camp = raid.siegeCamp;
  if (camp.status === 'defeated' || camp.status === 'counter_battered') {
    return {
      ok: false,
      reason: `Siege camp is already ${camp.status}.`,
      shellsFired: 0,
      directHits: 0,
      sandbagDamage: 0,
      mortarDamage: 0,
      mortarsDestroyed: 0,
      mortarsStunned: 0,
      raidersEliminated: 0,
      ammoCookoffTriggered: camp.ammoCookoffTriggered,
      campNeutralized: true,
      newCampStatus: camp.status,
      summary: `Siege camp already ${camp.status}.`,
    };
  }

  const shellCount = Math.max(1, Math.floor(params.shellCount ?? 1));
  const accuracyBonus = clamp(params.accuracyBonus ?? 0, -0.2, 0.4);
  let directHits = 0;
  let sandbagDamage = 0;
  let mortarDamage = 0;
  let mortarsDestroyed = 0;
  let mortarsStunned = 0;
  let raidersEliminated = 0;
  let ammoCookoffTriggered = false;

  for (let i = 0; i < shellCount; i++) {
    const salt = `cb:${raid.id}:${camp.counterBatteryHits + i + 1}:${params.shellKind}:${params.seedSalt ?? 0}`;
    const roll = deterministicSiegeFloat(state.seed, salt);
    const hitChance = clamp(0.62 + accuracyBonus, 0.25, 0.95);
    const isDirectHit = roll < hitChance;
    const isNearSplash = !isDirectHit && roll < Math.min(0.98, hitChance + 0.28);

    if (!isDirectHit && !isNearSplash) continue;

    camp.counterBatteryHits += 1;
    if (isDirectHit) directHits += 1;

    if (params.shellKind === 'emp') {
      // EMP counter-battery stuns enemy mortar crews & delays shelling
      for (const m of camp.mortars) {
        if (m.operational) {
          m.stunnedSec = Math.max(m.stunnedSec, ENEMY_MORTAR_SHELL_INTERVAL_SEC);
          mortarsStunned += 1;
        }
      }
      camp.shellTimerSec = 0;
      continue;
    }

    const baseDmg = params.shellKind === 'he' ? 115 : 70;
    const dmgScale = isDirectHit ? 1.0 : 0.55;
    const appliedDmg = Math.round(baseDmg * dmgScale);

    // Damage sandbags
    const intactBags = camp.sandbags.filter((s) => s.hp > 0);
    if (intactBags.length > 0) {
      const bag = intactBags[mixSiegeSeed(state.seed, `${salt}:bag`) % intactBags.length];
      const bagDmg = Math.min(bag.hp, Math.round(appliedDmg * 0.8));
      bag.hp -= bagDmg;
      sandbagDamage += bagDmg;
    }

    // Damage operational enemy mortar
    const liveMortars = camp.mortars.filter((m) => m.operational && m.hp > 0);
    if (liveMortars.length > 0) {
      const targetMortar = liveMortars[0];
      const mDmg = Math.min(targetMortar.hp, appliedDmg);
      targetMortar.hp -= mDmg;
      mortarDamage += mDmg;
      if (targetMortar.hp <= 0) {
        targetMortar.operational = false;
        mortarsDestroyed += 1;
      }
    }

    // Casualties among camp garrison (sandbags absorb some splash)
    const intactSandbagRatio =
      camp.sandbags.length > 0
        ? camp.sandbags.filter((s) => s.hp > 0).length / camp.sandbags.length
        : 0;
    const raiderKills =
      isDirectHit && raid.raidersAlive > 0
        ? Math.min(raid.raidersAlive, intactSandbagRatio > 0.5 ? 1 : 2)
        : 0;
    raid.raidersAlive -= raiderKills;
    raidersEliminated += raiderKills;

    // Ammo crate cook-off on direct hit when enemy still holds shells
    const remainingShells = camp.heShells + camp.incendiaryShells;
    if (isDirectHit && !camp.ammoCookoffTriggered && remainingShells > 0) {
      const cookoffRoll = deterministicSiegeFloat(state.seed, `${salt}:cookoff`);
      if (cookoffRoll < (params.shellKind === 'incendiary' ? 0.55 : 0.42)) {
        camp.ammoCookoffTriggered = true;
        ammoCookoffTriggered = true;
        camp.heShells = 0;
        camp.incendiaryShells = 0;

        for (const m of camp.mortars) {
          if (m.operational && m.hp > 0) {
            const cDmg = Math.min(m.hp, SIEGE_AMMO_COOKOFF_DAMAGE);
            m.hp -= cDmg;
            mortarDamage += cDmg;
            if (m.hp <= 0) {
              m.operational = false;
              mortarsDestroyed += 1;
            }
          }
        }
        const cookoffKills = Math.min(raid.raidersAlive, 2);
        raid.raidersAlive -= cookoffKills;
        raidersEliminated += cookoffKills;
      }
    }
  }

  // Evaluate whether siege camp has been neutralized
  const remainingOperationalMortars = camp.mortars.filter((m) => m.operational && m.hp > 0).length;
  const campNeutralized =
    remainingOperationalMortars === 0 ||
    camp.ammoCookoffTriggered ||
    raid.raidersAlive <= 0;

  if (campNeutralized) {
    state.totalCounterBatteryWins += 1;
    if (raid.raidersAlive <= 0) {
      camp.status = 'defeated';
      raid.phase = 'repelled';
    } else {
      camp.status = 'counter_battered';
      raid.phase = 'assaulting';
    }
  }

  const summary = campNeutralized
    ? `Counter-battery ${params.shellKind.toUpperCase()} (${shellCount} shell(s)) neutralized the siege camp (${mortarsDestroyed} mortar(s) destroyed, ${raidersEliminated} raider(s) down${ammoCookoffTriggered ? ', AMMO COOK-OFF!' : ''}).`
    : `Counter-battery ${params.shellKind.toUpperCase()} (${shellCount} shell(s)) hit camp: ${mortarDamage} mortar dmg, ${mortarsStunned} stunned, ${raidersEliminated} raider(s) down.`;

  appendChronicle(state, 'mortar_siege', summary, raid.elapsedSec);

  return {
    ok: true,
    shellsFired: shellCount,
    directHits,
    sandbagDamage,
    mortarDamage,
    mortarsDestroyed,
    mortarsStunned,
    raidersEliminated,
    ammoCookoffTriggered,
    campNeutralized,
    newCampStatus: camp.status,
    summary,
  };
}

export function assaultSiegeCamp(
  state: StrategicSiegeState,
  assaultDamage: number
): AssaultSiegeCampResult {
  const raid = state.activeRaid;
  if (!raid || raid.archetype !== 'mortar_siege' || !raid.siegeCamp) {
    return {
      ok: false,
      reason: 'No active enemy siege camp to assault.',
      raidersEliminated: 0,
      mortarsDamaged: 0,
      shellingHalted: false,
      newCampStatus: null,
      summary: 'No active siege camp.',
    };
  }

  const camp = raid.siegeCamp;
  const dmg = Math.max(0, Number.isFinite(assaultDamage) ? assaultDamage : 0);
  const kills = Math.min(raid.raidersAlive, Math.floor(dmg / Math.max(1, raid.raiderHpEach)));
  raid.raidersAlive -= kills;

  let mortarsDamaged = 0;
  if (dmg >= 80) {
    for (const m of camp.mortars) {
      if (m.operational) {
        m.hp = Math.max(0, m.hp - Math.round(dmg * 0.4));
        mortarsDamaged += 1;
        if (m.hp <= 0) m.operational = false;
      }
    }
  }

  const shellingHalted = camp.status === 'staging' || camp.status === 'shelling';
  if (raid.raidersAlive <= 0) {
    camp.status = 'defeated';
    raid.phase = 'repelled';
  } else if (shellingHalted) {
    camp.status = 'assaulting';
    raid.phase = 'assaulting';
  }

  const summary =
    raid.raidersAlive <= 0
      ? `Colony assault overran the ${camp.flank}-flank siege camp (${kills} raiders eliminated, shelling halted).`
      : `Colony sally broke the ${camp.flank}-flank siege camp (${kills} raiders down) — siegers abandoned mortars to assault!`;

  appendChronicle(state, 'mortar_siege', summary, raid.elapsedSec);

  return {
    ok: true,
    raidersEliminated: kills,
    mortarsDamaged,
    shellingHalted,
    newCampStatus: camp.status,
    summary,
  };
}

// ============================================================================
// 15. Compact Lossless Serialization (< 4 KB JSON)
// ============================================================================

const ARCHETYPE_CODE_LIST: readonly StrategicRaidArchetypeId[] = STRATEGIC_RAID_ARCHETYPE_IDS;
const FLANK_CODE_LIST: readonly SiegeFlank[] = ['N', 'S', 'E', 'W'];
const WALL_MAT_CODE_LIST: readonly WallMaterialKind[] = ['wood', 'stone', 'steel', 'plasteel'];
const CAMP_STATUS_CODE_LIST: readonly SiegeCampStatus[] = [
  'staging',
  'shelling',
  'assaulting',
  'counter_battered',
  'defeated',
];
const RAID_PHASE_CODE_LIST: readonly StrategicRaidPhase[] = [
  'approaching',
  'staging',
  'shelling',
  'sapping_wall',
  'breaching_drop',
  'assaulting',
  'counter_battered',
  'repelled',
];
const INTERIOR_KIND_CODE_LIST: readonly ColonyInteriorTarget['kind'][] = [
  'bedroom',
  'depot',
  'workshop',
  'hospital',
  'generator',
  'battery',
  'power_conduit',
];

interface CompactSiegeWire {
  v: number;
  sd: number;
  d: number;
  nq: number;
  la: number; // -1 if null
  st: [number, number, number, number, number]; // totals
  ar: null | {
    i: string;
    a: number;
    fn: string;
    dl: number;
    wl: number;
    fl: number;
    ph: number;
    ri: number;
    ra: number;
    rh: number;
    rd: number;
    el: number;
    cd: number;
    sc?: {
      i: string;
      x: number;
      y: number;
      fl: number;
      st: number;
      sr: number;
      si: number;
      tm: number;
      he: number;
      ic: number;
      tf: number;
      cb: number;
      ck: number;
      sb: Array<[string, number, number, number]>;
      mt: Array<[string, number, number, number, number, number, number]>;
    };
    sp?: {
      wi: string;
      wx: number;
      wy: number;
      wm: number;
      wh: number;
      wxm: number;
      ti: string | null;
      tk: number;
      at: number;
      br: number;
      dp: number;
      ap: Array<[number, number]>;
    };
    bp?: {
      dx: number;
      dy: number;
      pl: number;
      eg: number;
      ed: number;
      bh: number;
      dc: string[];
      dt: number;
      st: string[];
      stt: number;
      os: string[];
      slt: number;
    };
  };
  ch: Array<[number, number, number, string]>;
}

export function serializeStrategicSiegeState(state: StrategicSiegeState): string {
  const encodeCamp = (camp: SiegeStagingCamp) => ({
    i: camp.id,
    x: camp.x,
    y: camp.y,
    fl: Math.max(0, FLANK_CODE_LIST.indexOf(camp.flank)),
    st: Math.max(0, CAMP_STATUS_CODE_LIST.indexOf(camp.status)),
    sr: round2(camp.stagingRemainingSec),
    si: camp.shellIntervalSec,
    tm: round2(camp.shellTimerSec),
    he: camp.heShells,
    ic: camp.incendiaryShells,
    tf: camp.totalShellsFired,
    cb: camp.counterBatteryHits,
    ck: camp.ammoCookoffTriggered ? 1 : 0,
    sb: camp.sandbags.map((s): [string, number, number, number] => [s.id, s.x, s.y, s.hp]),
    mt: camp.mortars.map((m): [string, number, number, number, number, number, number] => [
      m.id,
      m.x,
      m.y,
      m.hp,
      m.operational ? 1 : 0,
      round2(m.stunnedSec),
      m.shellsFired,
    ]),
  });

  const encodeSapper = (sap: SapperOperationState) => ({
    wi: sap.targetWallId,
    wx: sap.targetWallX,
    wy: sap.targetWallY,
    wm: Math.max(0, WALL_MAT_CODE_LIST.indexOf(sap.targetWallMaterial)),
    wh: round2(sap.targetWallHp),
    wxm: sap.targetWallMaxHp,
    ti: sap.targetInteriorId,
    tk: sap.targetInteriorKind ? INTERIOR_KIND_CODE_LIST.indexOf(sap.targetInteriorKind) : -1,
    at: sap.avoidedTurretCount,
    br: sap.breached ? 1 : 0,
    dp: round2(sap.sapperDps),
    ap: sap.approachPath.slice(0, 10).map((p): [number, number] => [p.x, p.y]),
  });

  const encodeBreacher = (br: BreacherOperationState) => ({
    dx: br.dropCenter.x,
    dy: br.dropCenter.y,
    pl: br.podsLanded ? 1 : 0,
    eg: br.empGrenadesRemaining,
    ed: br.empDetonations,
    bh: br.breachingAxeWallHits,
    dc: br.disabledConduitIds.slice(0, 16),
    dt: round2(br.disabledConduitTimerSec),
    st: br.stunnedTurretIds.slice(0, 16),
    stt: round2(br.stunnedTurretTimerSec),
    os: br.overloadedShieldWearerIds.slice(0, 16),
    slt: round2(br.shieldLockoutTimerSec),
  });

  const r = state.activeRaid;
  const wire: CompactSiegeWire = {
    v: STRATEGIC_SIEGE_SAVE_VERSION,
    sd: state.seed >>> 0,
    d: Math.max(1, Math.floor(state.currentDay)),
    nq: Math.max(1, Math.floor(state.nextRaidSeq)),
    la: state.lastArchetype ? ARCHETYPE_CODE_LIST.indexOf(state.lastArchetype) : -1,
    st: [
      state.totalRaidsLaunched,
      state.totalShellsFiredByEnemy,
      state.totalCounterBatteryWins,
      state.totalWallsBreached,
      state.totalShieldsOverloaded,
    ],
    ar: r
      ? {
          i: r.id,
          a: Math.max(0, ARCHETYPE_CODE_LIST.indexOf(r.archetype)),
          fn: r.factionName.slice(0, 48),
          dl: r.dayLaunched,
          wl: r.wealthAtLaunch,
          fl: Math.max(0, FLANK_CODE_LIST.indexOf(r.flank)),
          ph: Math.max(0, RAID_PHASE_CODE_LIST.indexOf(r.phase)),
          ri: r.raiderCountInitial,
          ra: r.raidersAlive,
          rh: r.raiderHpEach,
          rd: round2(r.raiderDpsEach),
          el: round2(r.elapsedSec),
          cd: round2(r.colonyDamageInflicted),
          ...(r.siegeCamp ? { sc: encodeCamp(r.siegeCamp) } : {}),
          ...(r.sapperOp ? { sp: encodeSapper(r.sapperOp) } : {}),
          ...(r.breacherOp ? { bp: encodeBreacher(r.breacherOp) } : {}),
        }
      : null,
    ch: state.chronicle
      .slice(-STRATEGIC_SIEGE_MAX_CHRONICLE)
      .map((c): [number, number, number, string] => [
        c.day,
        c.sec,
        Math.max(0, ARCHETYPE_CODE_LIST.indexOf(c.archetype)),
        c.text.slice(0, 120),
      ]),
  };

  let json = JSON.stringify(wire);
  // Safety trim on chronicle if payload ever approaches 4 KB ceiling
  while (new TextEncoder().encode(json).length >= STRATEGIC_SIEGE_MAX_SAVE_BYTES && wire.ch.length > 0) {
    wire.ch.shift();
    json = JSON.stringify(wire);
  }
  return json;
}

export function getStrategicSiegeSaveBytes(state: StrategicSiegeState): number {
  return new TextEncoder().encode(serializeStrategicSiegeState(state)).length;
}

export function deserializeStrategicSiegeState(raw: unknown): StrategicSiegeState {
  if (!raw) return createInitialStrategicSiegeState();
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return createInitialStrategicSiegeState();
    }
  }
  if (!parsed || typeof parsed !== 'object') {
    return createInitialStrategicSiegeState();
  }

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.v === 'number' && Array.isArray(obj.st)) {
    const wire = obj as unknown as CompactSiegeWire;
    const ar = wire.ar;
    const activeRaid: ActiveStrategicRaid | null = ar
      ? {
          id: String(ar.i),
          archetype: ARCHETYPE_CODE_LIST[ar.a] ?? 'direct_assault',
          factionName: String(ar.fn ?? 'Raiders'),
          dayLaunched: Math.max(1, Math.floor(Number(ar.dl) || 1)),
          wealthAtLaunch: Math.max(0, Math.floor(Number(ar.wl) || 0)),
          flank: FLANK_CODE_LIST[ar.fl] ?? 'N',
          phase: RAID_PHASE_CODE_LIST[ar.ph] ?? 'approaching',
          raiderCountInitial: Math.max(1, Math.floor(Number(ar.ri) || 1)),
          raidersAlive: Math.max(0, Math.floor(Number(ar.ra) || 0)),
          raiderHpEach: Math.max(1, Math.floor(Number(ar.rh) || 100)),
          raiderDpsEach: Math.max(1, Number(ar.rd) || 14),
          elapsedSec: Math.max(0, Number(ar.el) || 0),
          colonyDamageInflicted: Math.max(0, Number(ar.cd) || 0),
          siegeCamp: ar.sc
            ? {
                id: String(ar.sc.i),
                x: Math.round(Number(ar.sc.x) || 0),
                y: Math.round(Number(ar.sc.y) || 0),
                flank: FLANK_CODE_LIST[ar.sc.fl] ?? 'N',
                status: CAMP_STATUS_CODE_LIST[ar.sc.st] ?? 'staging',
                stagingRemainingSec: Math.max(0, Number(ar.sc.sr) || 0),
                shellIntervalSec: Math.max(1, Number(ar.sc.si) || ENEMY_MORTAR_SHELL_INTERVAL_SEC),
                shellTimerSec: Math.max(0, Number(ar.sc.tm) || 0),
                heShells: Math.max(0, Math.floor(Number(ar.sc.he) || 0)),
                incendiaryShells: Math.max(0, Math.floor(Number(ar.sc.ic) || 0)),
                totalShellsFired: Math.max(0, Math.floor(Number(ar.sc.tf) || 0)),
                counterBatteryHits: Math.max(0, Math.floor(Number(ar.sc.cb) || 0)),
                ammoCookoffTriggered: Boolean(ar.sc.ck),
                sandbags: (ar.sc.sb ?? []).map((row) => ({
                  id: String(row[0]),
                  x: Math.round(Number(row[1]) || 0),
                  y: Math.round(Number(row[2]) || 0),
                  hp: clampInt(Number(row[3]) || 0, 0, SIEGE_SANDBAG_MAX_HP),
                  maxHp: SIEGE_SANDBAG_MAX_HP,
                  coverPct: SIEGE_SANDBAG_COVER_PCT,
                })),
                mortars: (ar.sc.mt ?? []).map((row) => ({
                  id: String(row[0]),
                  x: Math.round(Number(row[1]) || 0),
                  y: Math.round(Number(row[2]) || 0),
                  hp: clampInt(Number(row[3]) || 0, 0, SIEGE_MORTAR_MAX_HP),
                  maxHp: SIEGE_MORTAR_MAX_HP,
                  operational: Boolean(row[4]),
                  stunnedSec: Math.max(0, Number(row[5]) || 0),
                  shellsFired: Math.max(0, Math.floor(Number(row[6]) || 0)),
                })),
              }
            : null,
          sapperOp: ar.sp
            ? {
                targetWallId: String(ar.sp.wi),
                targetWallX: Math.round(Number(ar.sp.wx) || 0),
                targetWallY: Math.round(Number(ar.sp.wy) || 0),
                targetWallMaterial: WALL_MAT_CODE_LIST[ar.sp.wm] ?? 'wood',
                targetWallHp: Math.max(0, Number(ar.sp.wh) || 0),
                targetWallMaxHp: Math.max(1, Number(ar.sp.wxm) || 180),
                targetInteriorId: ar.sp.ti ?? null,
                targetInteriorKind:
                  ar.sp.tk >= 0 ? (INTERIOR_KIND_CODE_LIST[ar.sp.tk] ?? null) : null,
                avoidedTurretCount: Math.max(0, Math.floor(Number(ar.sp.at) || 0)),
                breached: Boolean(ar.sp.br),
                sapperDps: Math.max(1, Number(ar.sp.dp) || SAPPER_BASE_WALL_DPS),
                approachPath: (ar.sp.ap ?? []).map((p) => ({ x: p[0], y: p[1] })),
              }
            : null,
          breacherOp: ar.bp
            ? {
                dropCenter: { x: ar.bp.dx, y: ar.bp.dy },
                podsLanded: Boolean(ar.bp.pl),
                empGrenadesRemaining: Math.max(0, Math.floor(Number(ar.bp.eg) || 0)),
                empDetonations: Math.max(0, Math.floor(Number(ar.bp.ed) || 0)),
                breachingAxeWallHits: Math.max(0, Math.floor(Number(ar.bp.bh) || 0)),
                disabledConduitIds: Array.isArray(ar.bp.dc) ? ar.bp.dc.map(String) : [],
                disabledConduitTimerSec: Math.max(0, Number(ar.bp.dt) || 0),
                stunnedTurretIds: Array.isArray(ar.bp.st) ? ar.bp.st.map(String) : [],
                stunnedTurretTimerSec: Math.max(0, Number(ar.bp.stt) || 0),
                overloadedShieldWearerIds: Array.isArray(ar.bp.os) ? ar.bp.os.map(String) : [],
                shieldLockoutTimerSec: Math.max(0, Number(ar.bp.slt) || 0),
              }
            : null,
        }
      : null;

    return {
      version: STRATEGIC_SIEGE_SAVE_VERSION,
      seed: (Number(wire.sd) || 40401) >>> 0,
      currentDay: Math.max(1, Math.floor(Number(wire.d) || 1)),
      nextRaidSeq: Math.max(1, Math.floor(Number(wire.nq) || 1)),
      lastArchetype: wire.la >= 0 ? (ARCHETYPE_CODE_LIST[wire.la] ?? null) : null,
      activeRaid,
      totalRaidsLaunched: Math.max(0, Math.floor(Number(wire.st[0]) || 0)),
      totalShellsFiredByEnemy: Math.max(0, Math.floor(Number(wire.st[1]) || 0)),
      totalCounterBatteryWins: Math.max(0, Math.floor(Number(wire.st[2]) || 0)),
      totalWallsBreached: Math.max(0, Math.floor(Number(wire.st[3]) || 0)),
      totalShieldsOverloaded: Math.max(0, Math.floor(Number(wire.st[4]) || 0)),
      chronicle: Array.isArray(wire.ch)
        ? wire.ch.map((row) => ({
            day: Math.max(1, Math.floor(Number(row[0]) || 1)),
            sec: Math.max(0, Math.floor(Number(row[1]) || 0)),
            archetype: ARCHETYPE_CODE_LIST[row[2]] ?? 'direct_assault',
            text: String(row[3] ?? ''),
          }))
        : [],
    };
  }

  // Plain object fallback
  const partial = parsed as Partial<StrategicSiegeState>;
  return {
    ...createInitialStrategicSiegeState(partial.seed, partial.currentDay),
    ...partial,
    version: STRATEGIC_SIEGE_SAVE_VERSION,
    chronicle: Array.isArray(partial.chronicle) ? partial.chronicle.map((c) => ({ ...c })) : [],
  };
}

// ============================================================================
// 16. Plain-English Chronicle & AI Mind Tactical Digests
// ============================================================================

export function formatStrategicSiegeChronicleDigest(
  state: StrategicSiegeState,
  maxEntries = 6
): string[] {
  const limit = Math.max(1, Math.floor(maxEntries));
  return state.chronicle.slice(-limit).map((entry) => {
    const label = STRATEGIC_RAID_ARCHETYPE_CATALOG[entry.archetype].label;
    return `Day ${entry.day} [${label}]: ${entry.text}`;
  });
}

export function buildStrategicSiegeAiMindDigest(
  state: StrategicSiegeState,
  options?: { colonyWealth?: number; analysis?: ColonyWeaknessAnalysis | null }
): StrategicSiegeAiMindDigest {
  const wealth = Math.max(0, options?.colonyWealth ?? state.activeRaid?.wealthAtLaunch ?? 0);
  const unlockedArchetypes = getUnlockedRaidArchetypes(state.currentDay, wealth);
  const raid = state.activeRaid;
  const analysis = options?.analysis ?? null;

  const alerts: string[] = [];
  const recommendations: string[] = [];
  let threatLevel: StrategicSiegeAiMindDigest['threatLevel'] = 'calm';

  if (raid && raid.phase !== 'repelled') {
    const spec = STRATEGIC_RAID_ARCHETYPE_CATALOG[raid.archetype];
    threatLevel =
      raid.archetype === 'mortar_siege' || raid.archetype === 'drop_pod_breacher'
        ? 'critical'
        : 'high';

    if (raid.archetype === 'mortar_siege' && raid.siegeCamp) {
      const camp = raid.siegeCamp;
      const liveMortars = camp.mortars.filter((m) => m.operational && m.hp > 0).length;
      alerts.push(
        `${raid.factionName} mortar siege camp active on ${camp.flank} flank (${camp.x},${camp.y}): ${liveMortars} mortar(s), ${camp.heShells + camp.incendiaryShells} shells left, status=${camp.status}.`
      );
      if (camp.status === 'staging' || camp.status === 'shelling') {
        recommendations.push(
          `Fire counter-battery mortar shells at (${camp.x},${camp.y}) or sally out to assault the sandbag camp before the next ${camp.shellIntervalSec}s volley.`
        );
      }
    } else if (raid.archetype === 'wall_sapper' && raid.sapperOp) {
      const sap = raid.sapperOp;
      alerts.push(
        `${raid.factionName} sappers bypassing turrets to breach ${sap.targetWallMaterial} wall ${sap.targetWallId} at (${sap.targetWallX},${sap.targetWallY}) (${Math.round(sap.targetWallHp)}/${sap.targetWallMaxHp} HP).`
      );
      recommendations.push(
        `Intercept sappers on the ${raid.flank} flank before they break into ${sap.targetInteriorKind ?? 'the interior'}.`
      );
    } else if (raid.archetype === 'drop_pod_breacher' && raid.breacherOp) {
      const br = raid.breacherOp;
      alerts.push(
        `${raid.factionName} drop-pod breachers at (${br.dropCenter.x},${br.dropCenter.y}): ${br.overloadedShieldWearerIds.length} Shield Belt(s) overloaded, ${br.disabledConduitIds.length} power conduit(s) offline.`
      );
      recommendations.push(
        `Engage breachers in close quarters away from power conduits; watch for 5x Breaching Axe wall strikes and EMP grenades.`
      );
    } else {
      alerts.push(
        `${spec.label} by ${raid.factionName} (${raid.raidersAlive}/${raid.raiderCountInitial} raiders) advancing from the ${raid.flank} flank.`
      );
      recommendations.push(
        `Hold defensive sandbags and turret killbox lines on the ${raid.flank} flank.`
      );
    }
  } else if (analysis && analysis.overallVulnerabilityScore >= 55) {
    threatLevel = 'elevated';
    alerts.push(
      `Perimeter vulnerability is ${analysis.overallVulnerabilityScore}/100 (${analysis.unprotectedWallCount} unprotected wall(s) on ${analysis.weakestFlank} flank).`
    );
  }

  if (analysis) {
    for (const rec of analysis.defenseRecommendations.slice(0, 3)) {
      if (!recommendations.includes(rec)) {
        recommendations.push(rec);
      }
    }
  }

  const headline = raid && raid.phase !== 'repelled'
    ? `Strategic Siege AI (Day ${state.currentDay}): ACTIVE ${STRATEGIC_RAID_ARCHETYPE_CATALOG[raid.archetype].label} — ${raid.raidersAlive}/${raid.raiderCountInitial} raiders (${raid.phase}).`
    : `Strategic Siege AI (Day ${state.currentDay}): Perimeter quiet — ${unlockedArchetypes.length}/4 raid archetypes unlocked (${state.totalRaidsLaunched} raids, ${state.totalCounterBatteryWins} counter-battery wins).`;

  return {
    headline,
    threatLevel,
    currentDay: state.currentDay,
    activeArchetype: raid && raid.phase !== 'repelled' ? raid.archetype : null,
    activePhase: raid && raid.phase !== 'repelled' ? raid.phase : null,
    unlockedArchetypes,
    alerts,
    recommendations,
    chronicleTail: formatStrategicSiegeChronicleDigest(state, 5),
  };
}
