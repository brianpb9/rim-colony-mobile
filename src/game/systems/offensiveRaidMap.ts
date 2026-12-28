// ============================================================================
// Wave 40 — RimWorld-Style Offensive Faction & Kingdom Raids with Switchable
// Tactical Assault Maps (24x18), Strategy Orders, Directional Cover (55%/75%),
// Real Combat Risk, Physical Looting & Extraction
//
// Standalone, 100% deterministic (seeded PRNG only), zero freebies,
// save-compact (< 6 KB) core engine module.
// ============================================================================

export const TACTICAL_MAP_WIDTH = 24;
export const TACTICAL_MAP_HEIGHT = 18;
export const MAX_STRIKE_FORCE_SIZE = 8;
export const MAX_ASSAULT_LOG_ENTRIES = 10;
export const MAX_COMPLETED_RAID_HISTORY = 12;

// ============================================================================
// Core Types & Contracts
// ============================================================================

export type MapViewContext = 'home_colony' | 'grand_world' | 'tactical_assault';

export type RaidTravelMode =
  | 'foot_caravan'
  | 'horse_cavalry'
  | 'river_longship'
  | 'steam_rover'
  | 'transport_pod';

export type RaidTargetArchetype =
  | 'feudal_kingdom'
  | 'viking_clan'
  | 'outlaw_syndicate'
  | 'spacer_enclave'
  | 'sacred_citadel';

export type AssaultStrategy =
  | 'frontal_assault'
  | 'flank_breach'
  | 'suppressive_cover'
  | 'loot_and_extract'
  | 'emergency_retreat';

export type AssaultLootCacheKind =
  | 'treasury_silver'
  | 'armory_weapons'
  | 'library_books'
  | 'bionic_vault'
  | 'supply_crates'
  | 'prisoner_cage';

export type RaidWeaponId =
  | 'fists'
  | 'club'
  | 'knife'
  | 'spear'
  | 'sword'
  | 'battle_axe'
  | 'mace'
  | 'bow'
  | 'crossbow'
  | 'pistol'
  | 'smg'
  | 'rifle'
  | 'charge_rifle';

export type AssaultTerrainKind =
  | 'grass'
  | 'dirt'
  | 'sand'
  | 'water'
  | 'pier'
  | 'stone_floor'
  | 'wood_floor'
  | 'steel_floor'
  | 'rock';

export type AssaultStructureKind =
  | 'none'
  | 'stone_wall'
  | 'wood_wall'
  | 'steel_wall'
  | 'gate'
  | 'door'
  | 'sandbag'
  | 'chemfuel_barrel'
  | 'pillar'
  | 'turret_pad'
  | 'breach_rubble';

export type AssaultBodyPart =
  | 'head'
  | 'torso'
  | 'left_arm'
  | 'right_arm'
  | 'left_leg'
  | 'right_leg';

export type AssaultInjurySeverity = 'bruised' | 'wounded' | 'critical';

export type AssaultTurretKind = 'gate_ballista' | 'mini_turret' | 'autocannon_turret';

export interface RaidTravelModeSpec {
  id: RaidTravelMode;
  label: string;
  speedTilesPerDay: number;
  chemfuelPerTile: number;
  bonusCarryPerMemberKg: number;
  requiresWaterAccess: boolean;
  requiresHorses: boolean;
  moraleBonus: number;
  ambushRisk: number;
}

export interface RaidWeaponSpec {
  id: RaidWeaponId;
  label: string;
  ranged: boolean;
  range: number;
  damage: number;
  armorPen: number;
  cooldownSec: number;
  baseAccuracy: number;
  burstCount: number;
  breachBonus: number;
  suppressionPower: number;
}

export interface RaidProvisions {
  meal: number;
  medicine: number;
  chemfuel: number;
}

export interface ColonyStockpileLike {
  meal: number;
  medicine: number;
  chemfuel?: number;
  silver?: number;
  wood?: number;
  steel?: number;
  stone?: number;
  component?: number;
}

export interface TargetSettlementSpec {
  id: string;
  name: string;
  factionId: string;
  factionName: string;
  archetype: RaidTargetArchetype;
  x: number;
  y: number;
  distanceTiles: number;
  defenseRating: number; // 1..100
  wealthTier: 1 | 2 | 3 | 4;
  hasWaterAccess?: boolean;
  isPlayerHome?: boolean;
  alreadyRazed?: boolean;
  alreadyConquered?: boolean;
  goodwill?: number;
}

export interface StrikeForceMemberInput {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  downed?: boolean;
  dead?: boolean;
  shootingSkill?: number;
  meleeSkill?: number;
  medicalSkill?: number;
  weapon?: RaidWeaponId;
  armorPct?: number;
  shieldBeltHp?: number;
  carryCapacityKg?: number;
  alreadyAway?: boolean;
}

export interface TravelCapabilities {
  hasTamedHorses?: boolean;
  horseCount?: number;
  hasRiverAccess?: boolean;
  hasLongshipOrBoat?: boolean;
  hasSteamRover?: boolean;
  hasTransportPod?: boolean;
}

export interface PrepareOffensiveRaidInput {
  partyIds: string[];
  roster: StrikeForceMemberInput[];
  targetSettlement: TargetSettlementSpec;
  travelMode: RaidTravelMode;
  provisions: RaidProvisions;
  colonyStockpile: ColonyStockpileLike;
  availableTravelCapabilities?: TravelCapabilities;
  currentDay?: number;
  seed?: number;
  mutateStockpile?: boolean;
}

export interface RaidPreparationRequirements {
  minMeals: number;
  minMedicine: number;
  minChemfuel: number;
  oneWayDays: number;
  roundTripDays: number;
  grossCarryKg: number;
  provisionsWeightKg: number;
  netLootCarryKg: number;
}

export interface OffensiveRaidPartyMember {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  shootingSkill: number;
  meleeSkill: number;
  medicalSkill: number;
  weapon: RaidWeaponId;
  armorPct: number;
  shieldHp: number;
  maxShieldHp: number;
  carryCapacityKg: number;
}

export interface OffensiveRaidParty {
  id: string;
  seed: number;
  targetSettlement: TargetSettlementSpec;
  travelMode: RaidTravelMode;
  members: OffensiveRaidPartyMember[];
  provisionsCarried: RaidProvisions;
  provisionsDebited: RaidProvisions;
  departedDay: number;
  arrivalDay: number;
  oneWayDays: number;
  maxCarryKg: number;
}

export interface PrepareOffensiveRaidResult {
  ok: boolean;
  reason?: string;
  errors: string[];
  requirements: RaidPreparationRequirements;
  party?: OffensiveRaidParty;
  remainingStockpile?: RaidProvisions;
}

export interface AssaultCaptive {
  id: string;
  name: string;
  skillFocus: string;
}

export interface AssaultLootBundle {
  silver: number;
  steel: number;
  wood: number;
  stone: number;
  meal: number;
  medicine: number;
  component: number;
  chemfuel: number;
  weapons: RaidWeaponId[];
  books: string[];
  bionics: string[];
  captives: AssaultCaptive[];
}

export interface AssaultLootCache {
  id: string;
  kind: AssaultLootCacheKind;
  label: string;
  x: number;
  y: number;
  looted: boolean;
  lootedByPawnId?: string;
  weightKg: number;
  contents: AssaultLootBundle;
  partialLeftBehindKg?: number;
}

export interface AssaultInjury {
  part: AssaultBodyPart;
  severity: AssaultInjurySeverity;
  bleedRate: number;
  treated: boolean;
}

export interface AssaultUnit {
  id: string;
  name: string;
  side: 'attacker' | 'defender';
  roleLabel: string;
  isCommander?: boolean;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  shieldHp: number;
  maxShieldHp: number;
  armorPct: number;
  weapon: RaidWeaponId;
  shootingSkill: number;
  meleeSkill: number;
  medicalSkill: number;
  cooldown: number;
  suppression: number; // 0..100
  downed: boolean;
  dead: boolean;
  fleeing?: boolean;
  extracted?: boolean;
  injuries: AssaultInjury[];
}

export interface AssaultTurret {
  id: string;
  kind: AssaultTurretKind;
  label: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  range: number;
  damage: number;
  armorPen: number;
  burstCount: number;
  cooldown: number;
  fireIntervalSec: number;
  suppression: number;
  blastRadius: number;
  destroyed: boolean;
}

export interface TacticalAssaultGrid {
  width: number;
  height: number;
  seed: number;
  archetype: RaidTargetArchetype;
  architectureTitle: string;
  settlementId: string;
  settlementName: string;
  factionId: string;
  factionName: string;
  defenseRating: number;
  wealthTier: 1 | 2 | 3 | 4;
  terrainRows: string[];
  structureRows: string[];
  structureHp: Record<string, number>;
  breachedCount: number;
  mainGate: { x: number; y: number };
  flankEntry: { x: number; y: number; side: 'N' | 'S' };
  extractionZone: { minX: number; maxX: number; minY: number; maxY: number };
}

export interface GeneratedTacticalAssaultMap extends TacticalAssaultGrid {
  lootCaches: AssaultLootCache[];
  defenders: AssaultUnit[];
  turrets: AssaultTurret[];
}

export interface AssaultManualOrder {
  kind: 'move_to' | 'focus_target' | 'loot_cache' | 'breach_tile' | 'extract_move';
  x: number;
  y: number;
  targetId?: string;
  pawnIds?: string[];
  issuedAtSec: number;
}

export type AssaultStatus = 'active' | 'victory_secured' | 'extracted' | 'wiped_out';

export interface TacticalAssaultState {
  id: string;
  seed: number;
  status: AssaultStatus;
  elapsedSec: number;
  tickCount: number;
  strategy: AssaultStrategy;
  manualOrder: AssaultManualOrder | null;
  readyToExtract: boolean;
  extracted: boolean;
  travelMode: RaidTravelMode;
  targetGoodwillBefore: number;
  departedDay: number;
  arrivalDay: number;
  provisionsCarried: RaidProvisions;
  maxCarryKg: number;
  carriedWeightKg: number;
  carriedLoot: AssaultLootBundle;
  map: TacticalAssaultGrid;
  lootCaches: AssaultLootCache[];
  attackers: AssaultUnit[];
  defenders: AssaultUnit[];
  turrets: AssaultTurret[];
  log: string[];
}

export interface AssaultStepSummary {
  elapsedSec: number;
  status: AssaultStatus;
  shotsFired: number;
  hitsLanded: number;
  breachesCompleted: number;
  cachesLooted: number;
  turretsDestroyed: number;
  barrelsDetonated: number;
  attackersDownedOrDead: number;
  defendersDownedOrDead: number;
  readyToExtract: boolean;
}

export interface AssaultDiplomaticImpact {
  targetFactionId: string;
  targetFactionName: string;
  goodwillDelta: number;
  warDeclared: boolean;
  treatyBroken: boolean;
  retaliationThreatDelta: number;
  neighborGoodwillDelta: number;
  reputationTag: 'raider' | 'conqueror' | 'ravager' | 'foiled_attacker';
  chronicleLine: string;
}

export interface AssaultExtractionOptions {
  razeSettlement?: boolean;
  postVictoryAction?: 'conquer' | 'raze' | 'plunder_only';
  forceImmediate?: boolean;
}

export interface AssaultExtractionResult {
  ok: boolean;
  reason?: string;
  outcome:
    | 'settlement_conquered'
    | 'settlement_razed'
    | 'plunder_raid'
    | 'partial_extraction'
    | 'retreated'
    | 'wiped_out';
  settlementId: string;
  settlementName: string;
  factionId: string;
  factionName: string;
  settlementConquered: boolean;
  settlementRazed: boolean;
  recoveredLoot: AssaultLootBundle;
  recoveredWeightKg: number;
  unusedProvisionsReturned: RaidProvisions;
  survivors: Array<{
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    downed: boolean;
    injuries: AssaultInjury[];
  }>;
  casualties: Array<{
    id: string;
    name: string;
    status: 'dead' | 'mia_captured';
    cause: string;
  }>;
  captivesRecovered: Array<{
    id: string;
    name: string;
    source: 'rescued_prisoner' | 'captured_defender';
    skillFocus: string;
  }>;
  defendersDefeated: number;
  turretsDestroyed: number;
  diplomaticImpact: AssaultDiplomaticImpact;
}

export interface CompactRaidHistoryEntry {
  id: string;
  day: number;
  settlementId: string;
  settlementName: string;
  factionName: string;
  outcome: AssaultExtractionResult['outcome'];
  silverRecovered: number;
  booksRecovered: number;
  bionicsRecovered: number;
  captivesRecovered: number;
  casualties: number;
}

export interface MapSwitchState {
  activeView: MapViewContext;
  previousView: MapViewContext | null;
  activeAssaultId: string | null;
  activeAssault: TacticalAssaultState | null;
  homeColonyPausedForAssault: boolean;
  lastTransitionDay: number;
  lastTransitionReason: string;
  completedRaidHistory: CompactRaidHistoryEntry[];
}

export type CompactAssaultInjury = [partIdx: number, sevIdx: number, bleedRate: number, treated: 0 | 1];

export type CompactAttackerTuple = [
  id: string,
  name: string,
  x: number,
  y: number,
  hp: number,
  maxHp: number,
  shieldHp: number,
  maxShieldHp: number,
  armorPct: number,
  weapon: RaidWeaponId,
  shoot: number,
  melee: number,
  med: number,
  cd: number,
  sup: number,
  flags: number,
  injuries: CompactAssaultInjury[],
];

export type CompactDefenderDelta = [
  id: string,
  x: number,
  y: number,
  hp: number,
  shieldHp: number,
  cd: number,
  sup: number,
  flags: number,
  injuries: CompactAssaultInjury[],
];

export type CompactTurretDelta = [id: string, hp: number, cd: number, sup: number, destroyed: 0 | 1];

export type CompactCacheDelta = [id: string, looted: 0 | 1, by?: string, left?: number];

export interface SerializedTacticalAssault {
  v: 2;
  id: string;
  seed: number;
  st: AssaultStatus;
  el: number;
  tk: number;
  str: AssaultStrategy;
  ord: AssaultManualOrder | null;
  rdy: 0 | 1;
  ext: 0 | 1;
  tm: RaidTravelMode;
  dd: number;
  ad: number;
  prv: [meal: number, medicine: number, chemfuel: number];
  cap: number;
  wt: number;
  loot: Partial<AssaultLootBundle>;
  tgt: [
    id: string,
    name: string,
    factionId: string,
    factionName: string,
    archetype: RaidTargetArchetype,
    defenseRating: number,
    wealthTier: 1 | 2 | 3 | 4,
    goodwill: number,
  ];
  sDiff: Record<string, string>;
  sHp: Record<string, number>;
  br: number;
  cch: CompactCacheDelta[];
  atk: CompactAttackerTuple[];
  def: CompactDefenderDelta[];
  tur: CompactTurretDelta[];
  log: string[];
}

// ============================================================================
// Static Catalogs & Legends
// ============================================================================

export const ASSAULT_STRATEGIES: readonly AssaultStrategy[] = [
  'frontal_assault',
  'flank_breach',
  'suppressive_cover',
  'loot_and_extract',
  'emergency_retreat',
];

export const RAID_TRAVEL_MODES: Record<RaidTravelMode, RaidTravelModeSpec> = {
  foot_caravan: {
    id: 'foot_caravan',
    label: 'Foot Strike Column',
    speedTilesPerDay: 2.0,
    chemfuelPerTile: 0,
    bonusCarryPerMemberKg: 15,
    requiresWaterAccess: false,
    requiresHorses: false,
    moraleBonus: 0,
    ambushRisk: 0.18,
  },
  horse_cavalry: {
    id: 'horse_cavalry',
    label: 'Mounted Horse Cavalry',
    speedTilesPerDay: 3.2,
    chemfuelPerTile: 0,
    bonusCarryPerMemberKg: 35,
    requiresWaterAccess: false,
    requiresHorses: true,
    moraleBonus: 5,
    ambushRisk: 0.12,
  },
  river_longship: {
    id: 'river_longship',
    label: 'River & Coastal Longship',
    speedTilesPerDay: 4.4,
    chemfuelPerTile: 0,
    bonusCarryPerMemberKg: 75,
    requiresWaterAccess: true,
    requiresHorses: false,
    moraleBonus: 6,
    ambushRisk: 0.1,
  },
  steam_rover: {
    id: 'steam_rover',
    label: 'Armored Steam Rover',
    speedTilesPerDay: 4.8,
    chemfuelPerTile: 3,
    bonusCarryPerMemberKg: 95,
    requiresWaterAccess: false,
    requiresHorses: false,
    moraleBonus: 4,
    ambushRisk: 0.08,
  },
  transport_pod: {
    id: 'transport_pod',
    label: 'Orbital Transport Pod',
    speedTilesPerDay: 14.0,
    chemfuelPerTile: 7,
    bonusCarryPerMemberKg: 45,
    requiresWaterAccess: false,
    requiresHorses: false,
    moraleBonus: 10,
    ambushRisk: 0.02,
  },
};

export const RAID_WEAPON_STATS: Record<RaidWeaponId, RaidWeaponSpec> = {
  fists: {
    id: 'fists',
    label: 'Unarmed',
    ranged: false,
    range: 1.5,
    damage: 7,
    armorPen: 0.05,
    cooldownSec: 1.2,
    baseAccuracy: 0.72,
    burstCount: 1,
    breachBonus: 0.4,
    suppressionPower: 4,
  },
  club: {
    id: 'club',
    label: 'Heavy Club',
    ranged: false,
    range: 1.5,
    damage: 11,
    armorPen: 0.1,
    cooldownSec: 1.35,
    baseAccuracy: 0.76,
    burstCount: 1,
    breachBonus: 1.0,
    suppressionPower: 8,
  },
  knife: {
    id: 'knife',
    label: 'Combat Knife',
    ranged: false,
    range: 1.5,
    damage: 10,
    armorPen: 0.16,
    cooldownSec: 1.0,
    baseAccuracy: 0.8,
    burstCount: 1,
    breachBonus: 0.6,
    suppressionPower: 5,
  },
  spear: {
    id: 'spear',
    label: 'War Spear',
    ranged: false,
    range: 1.8,
    damage: 15,
    armorPen: 0.24,
    cooldownSec: 1.3,
    baseAccuracy: 0.78,
    burstCount: 1,
    breachBonus: 0.85,
    suppressionPower: 8,
  },
  sword: {
    id: 'sword',
    label: 'Longsword',
    ranged: false,
    range: 1.6,
    damage: 17,
    armorPen: 0.28,
    cooldownSec: 1.2,
    baseAccuracy: 0.82,
    burstCount: 1,
    breachBonus: 1.0,
    suppressionPower: 10,
  },
  battle_axe: {
    id: 'battle_axe',
    label: 'Battle Axe',
    ranged: false,
    range: 1.6,
    damage: 20,
    armorPen: 0.36,
    cooldownSec: 1.45,
    baseAccuracy: 0.76,
    burstCount: 1,
    breachBonus: 1.65,
    suppressionPower: 12,
  },
  mace: {
    id: 'mace',
    label: 'War Mace',
    ranged: false,
    range: 1.6,
    damage: 16,
    armorPen: 0.32,
    cooldownSec: 1.35,
    baseAccuracy: 0.79,
    burstCount: 1,
    breachBonus: 1.4,
    suppressionPower: 14,
  },
  bow: {
    id: 'bow',
    label: 'Recurve Bow',
    ranged: true,
    range: 8.5,
    damage: 12,
    armorPen: 0.14,
    cooldownSec: 1.7,
    baseAccuracy: 0.64,
    burstCount: 1,
    breachBonus: 0.6,
    suppressionPower: 10,
  },
  crossbow: {
    id: 'crossbow',
    label: 'Heavy Crossbow',
    ranged: true,
    range: 10.0,
    damage: 17,
    armorPen: 0.3,
    cooldownSec: 2.1,
    baseAccuracy: 0.68,
    burstCount: 1,
    breachBonus: 0.75,
    suppressionPower: 14,
  },
  pistol: {
    id: 'pistol',
    label: 'Autopistol',
    ranged: true,
    range: 8.0,
    damage: 11,
    armorPen: 0.16,
    cooldownSec: 1.25,
    baseAccuracy: 0.66,
    burstCount: 1,
    breachBonus: 0.8,
    suppressionPower: 12,
  },
  smg: {
    id: 'smg',
    label: 'Heavy SMG',
    ranged: true,
    range: 9.0,
    damage: 10,
    armorPen: 0.2,
    cooldownSec: 1.65,
    baseAccuracy: 0.6,
    burstCount: 2,
    breachBonus: 1.0,
    suppressionPower: 18,
  },
  rifle: {
    id: 'rifle',
    label: 'Assault Rifle',
    ranged: true,
    range: 11.5,
    damage: 14,
    armorPen: 0.28,
    cooldownSec: 1.75,
    baseAccuracy: 0.7,
    burstCount: 2,
    breachBonus: 1.15,
    suppressionPower: 20,
  },
  charge_rifle: {
    id: 'charge_rifle',
    label: 'Charge Rifle',
    ranged: true,
    range: 12.0,
    damage: 18,
    armorPen: 0.45,
    cooldownSec: 1.8,
    baseAccuracy: 0.74,
    burstCount: 2,
    breachBonus: 1.45,
    suppressionPower: 24,
  },
};

export const ASSAULT_TERRAIN_CHAR: Record<AssaultTerrainKind, string> = {
  grass: '.',
  dirt: 'd',
  sand: 's',
  water: 'w',
  pier: 'k',
  stone_floor: 'f',
  wood_floor: 'u',
  steel_floor: 'm',
  rock: 'r',
};

const CHAR_TO_TERRAIN: Record<string, AssaultTerrainKind> = {
  '.': 'grass',
  d: 'dirt',
  s: 'sand',
  w: 'water',
  k: 'pier',
  f: 'stone_floor',
  u: 'wood_floor',
  m: 'steel_floor',
  r: 'rock',
};

export const ASSAULT_STRUCTURE_CHAR: Record<AssaultStructureKind, string> = {
  none: '.',
  stone_wall: 'S',
  wood_wall: 'W',
  steel_wall: 'T',
  gate: 'G',
  door: 'D',
  sandbag: 'B',
  chemfuel_barrel: 'C',
  pillar: 'P',
  turret_pad: 'A',
  breach_rubble: 'X',
};

const CHAR_TO_STRUCTURE: Record<string, AssaultStructureKind> = {
  '.': 'none',
  ' ': 'none',
  S: 'stone_wall',
  W: 'wood_wall',
  T: 'steel_wall',
  G: 'gate',
  D: 'door',
  B: 'sandbag',
  C: 'chemfuel_barrel',
  P: 'pillar',
  A: 'turret_pad',
  X: 'breach_rubble',
};

const STRUCTURE_MAX_HP: Record<AssaultStructureKind, number> = {
  none: 0,
  stone_wall: 220,
  wood_wall: 110,
  steel_wall: 290,
  gate: 150,
  door: 80,
  sandbag: 95,
  chemfuel_barrel: 40,
  pillar: 260,
  turret_pad: 140,
  breach_rubble: 0,
};

const LOOT_WEIGHT_KG = {
  silver: 0.02,
  steel: 0.4,
  wood: 0.3,
  stone: 0.6,
  meal: 0.35,
  medicine: 0.3,
  component: 0.8,
  chemfuel: 0.4,
  weapon: 4.5,
  book: 1.5,
  bionic: 2.0,
} as const;

// ============================================================================
// Deterministic Seeded PRNG & Math Helpers
// ============================================================================

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function hashRaidSalt(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function mixRaidSeed(seed: number, salt: number | string = 0): number {
  const base = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  const saltInt = typeof salt === 'string' ? hashRaidSalt(salt) : Math.trunc(salt) >>> 0;
  let state = (base ^ Math.imul(saltInt ^ 0x9e3779b9, 0x85ebca6b)) >>> 0;
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

export function raidUnitFloat(seed: number, salt: number | string = 0): number {
  return mixRaidSeed(seed, salt) / 0x100000000;
}

export function raidIntRange(
  seed: number,
  min: number,
  max: number,
  salt: number | string = 0
): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  if (hi <= lo) return lo;
  return lo + (mixRaidSeed(seed, salt) % (hi - lo + 1));
}

function dist(x0: number, y0: number, x1: number, y1: number): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  return Math.sqrt(dx * dx + dy * dy);
}

function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function createEmptyLootBundle(): AssaultLootBundle {
  return {
    silver: 0,
    steel: 0,
    wood: 0,
    stone: 0,
    meal: 0,
    medicine: 0,
    component: 0,
    chemfuel: 0,
    weapons: [],
    books: [],
    bionics: [],
    captives: [],
  };
}

export function cloneLootBundle(b: AssaultLootBundle): AssaultLootBundle {
  return {
    silver: b.silver,
    steel: b.steel,
    wood: b.wood,
    stone: b.stone,
    meal: b.meal,
    medicine: b.medicine,
    component: b.component,
    chemfuel: b.chemfuel,
    weapons: [...b.weapons],
    books: [...b.books],
    bionics: [...b.bionics],
    captives: b.captives.map((c) => ({ ...c })),
  };
}

export function computeLootBundleWeightKg(bundle: AssaultLootBundle): number {
  const weight =
    bundle.silver * LOOT_WEIGHT_KG.silver +
    bundle.steel * LOOT_WEIGHT_KG.steel +
    bundle.wood * LOOT_WEIGHT_KG.wood +
    bundle.stone * LOOT_WEIGHT_KG.stone +
    bundle.meal * LOOT_WEIGHT_KG.meal +
    bundle.medicine * LOOT_WEIGHT_KG.medicine +
    bundle.component * LOOT_WEIGHT_KG.component +
    bundle.chemfuel * LOOT_WEIGHT_KG.chemfuel +
    bundle.weapons.length * LOOT_WEIGHT_KG.weapon +
    bundle.books.length * LOOT_WEIGHT_KG.book +
    bundle.bionics.length * LOOT_WEIGHT_KG.bionic;
  return round2(Math.max(0, weight));
}

function computeProvisionsWeightKg(provisions: RaidProvisions): number {
  return round2(
    Math.max(0, provisions.meal) * LOOT_WEIGHT_KG.meal +
      Math.max(0, provisions.medicine) * LOOT_WEIGHT_KG.medicine +
      Math.max(0, provisions.chemfuel) * LOOT_WEIGHT_KG.chemfuel
  );
}

// ============================================================================
// Grid Accessors, Line of Sight & Directional Cover (55% / 75% / 0%)
// ============================================================================

export interface AssaultTileInfo {
  x: number;
  y: number;
  terrain: AssaultTerrainKind;
  structure: AssaultStructureKind;
  walkable: boolean;
  breachable: boolean;
  blocksLos: boolean;
  coverPct: number;
  hp: number;
  maxHp: number;
}

export function getAssaultTerrainAt(
  grid: TacticalAssaultGrid,
  x: number,
  y: number
): AssaultTerrainKind {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= grid.width || iy >= grid.height) return 'rock';
  const ch = grid.terrainRows[iy]?.[ix] ?? '.';
  return CHAR_TO_TERRAIN[ch] ?? 'grass';
}

export function getAssaultStructureAt(
  grid: TacticalAssaultGrid,
  x: number,
  y: number
): AssaultStructureKind {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= grid.width || iy >= grid.height) return 'none';
  const ch = grid.structureRows[iy]?.[ix] ?? '.';
  return CHAR_TO_STRUCTURE[ch] ?? 'none';
}

function setAssaultTerrainAt(
  rows: string[],
  x: number,
  y: number,
  terrain: AssaultTerrainKind
): void {
  if (y < 0 || y >= rows.length || x < 0 || x >= rows[y].length) return;
  const ch = ASSAULT_TERRAIN_CHAR[terrain];
  rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1);
}

function setAssaultStructureAt(
  rows: string[],
  x: number,
  y: number,
  structure: AssaultStructureKind
): void {
  if (y < 0 || y >= rows.length || x < 0 || x >= rows[y].length) return;
  const ch = ASSAULT_STRUCTURE_CHAR[structure];
  rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1);
}

export function isAssaultTileBreachable(grid: TacticalAssaultGrid, x: number, y: number): boolean {
  const s = getAssaultStructureAt(grid, x, y);
  return (
    s === 'wood_wall' ||
    s === 'stone_wall' ||
    s === 'steel_wall' ||
    s === 'gate' ||
    s === 'chemfuel_barrel'
  );
}

export function isAssaultTileWalkable(grid: TacticalAssaultGrid, x: number, y: number): boolean {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  if (ix < 0 || iy < 0 || ix >= grid.width || iy >= grid.height) return false;
  const terrain = getAssaultTerrainAt(grid, ix, iy);
  if (terrain === 'water' || terrain === 'rock') return false;
  const structure = getAssaultStructureAt(grid, ix, iy);
  return (
    structure === 'none' ||
    structure === 'door' ||
    structure === 'sandbag' ||
    structure === 'turret_pad' ||
    structure === 'breach_rubble'
  );
}

export function getStructureMaxHp(structure: AssaultStructureKind): number {
  return STRUCTURE_MAX_HP[structure] ?? 0;
}

export function getStructureRemainingHp(grid: TacticalAssaultGrid, x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const structure = getAssaultStructureAt(grid, ix, iy);
  const maxHp = getStructureMaxHp(structure);
  if (maxHp <= 0) return 0;
  const key = tileKey(ix, iy);
  return grid.structureHp[key] !== undefined ? grid.structureHp[key] : maxHp;
}

export function getAssaultTile(
  grid: TacticalAssaultGrid,
  x: number,
  y: number
): AssaultTileInfo {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const terrain = getAssaultTerrainAt(grid, ix, iy);
  const structure = getAssaultStructureAt(grid, ix, iy);
  const maxHp = getStructureMaxHp(structure);
  const hp = getStructureRemainingHp(grid, ix, iy);
  const blocksLos =
    terrain === 'rock' ||
    structure === 'stone_wall' ||
    structure === 'wood_wall' ||
    structure === 'steel_wall' ||
    structure === 'pillar';
  const coverPct = tileIntrinsicCoverPct(terrain, structure);
  return {
    x: ix,
    y: iy,
    terrain,
    structure,
    walkable: isAssaultTileWalkable(grid, ix, iy),
    breachable: isAssaultTileBreachable(grid, ix, iy),
    blocksLos,
    coverPct,
    hp,
    maxHp,
  };
}

function tileIntrinsicCoverPct(
  terrain: AssaultTerrainKind,
  structure: AssaultStructureKind
): number {
  if (
    terrain === 'rock' ||
    structure === 'stone_wall' ||
    structure === 'wood_wall' ||
    structure === 'steel_wall' ||
    structure === 'pillar'
  ) {
    return 75;
  }
  if (structure === 'sandbag' || structure === 'gate' || structure === 'turret_pad') {
    return 55;
  }
  if (structure === 'door') return 30;
  if (structure === 'breach_rubble') return 25;
  return 0;
}

/**
 * Authentic RimWorld directional cover:
 * - Standing behind/on sandbag or barricade toward attacker -> 55% cover.
 * - Peeking adjacent to stone/wood/steel wall, pillar, or canyon rock toward attacker -> 75% cover.
 * - Open ground with no cover in attacker's direction -> 0% cover.
 */
export function computeAssaultDirectionalCoverPct(
  grid: TacticalAssaultGrid,
  defenderX: number,
  defenderY: number,
  attackerX: number,
  attackerY: number
): number {
  const dx = attackerX - defenderX;
  const dy = attackerY - defenderY;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 0.01) return 0;

  const defTileX = Math.round(defenderX);
  const defTileY = Math.round(defenderY);
  let bestCover = 0;

  // Standing inside a sandbag trench / rubble gives partial directional cover against ranged fire
  const ownStructure = getAssaultStructureAt(grid, defTileX, defTileY);
  if (ownStructure === 'sandbag') bestCover = Math.max(bestCover, 55);
  else if (ownStructure === 'breach_rubble') bestCover = Math.max(bestCover, 25);

  const ux = dx / len;
  const uy = dy / len;

  // Check cardinal adjacent tiles that face the incoming line of fire (dot > 0.35)
  const cardinals: Array<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [ox, oy] of cardinals) {
    const dot = ox * ux + oy * uy;
    if (dot < 0.35) continue;
    const cx = defTileX + ox;
    const cy = defTileY + oy;
    if (cx < 0 || cy < 0 || cx >= grid.width || cy >= grid.height) continue;
    const terrain = getAssaultTerrainAt(grid, cx, cy);
    const structure = getAssaultStructureAt(grid, cx, cy);
    const cov = tileIntrinsicCoverPct(terrain, structure);
    if (cov > bestCover) {
      bestCover = cov;
    }
  }

  return bestCover;
}

/**
 * Bresenham/DDA grid line-of-sight check. Solid walls & rock block shots across
 * intermediate tiles, while sandbags, doors, piers, water & rubble remain shootable across.
 */
export function hasAssaultLineOfSight(
  grid: TacticalAssaultGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): boolean {
  const sx = Math.floor(x0);
  const sy = Math.floor(y0);
  const tx = Math.floor(x1);
  const ty = Math.floor(y1);
  const steps = Math.max(Math.abs(tx - sx), Math.abs(ty - sy));
  if (steps <= 1) return true;

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const cx = Math.floor(sx + (tx - sx) * t + 0.5);
    const cy = Math.floor(sy + (ty - sy) * t + 0.5);
    if ((cx === sx && cy === sy) || (cx === tx && cy === ty)) continue;
    const tile = getAssaultTile(grid, cx, cy);
    if (tile.blocksLos) return false;
  }
  return true;
}

// ============================================================================
// 1. Strike Force Dispatch & Validation (`prepareOffensiveRaidParty`)
// ============================================================================

export function prepareOffensiveRaidParty(
  input: PrepareOffensiveRaidInput
): PrepareOffensiveRaidResult {
  const errors: string[] = [];
  const target = input.targetSettlement;
  const mode = RAID_TRAVEL_MODES[input.travelMode];

  const uniquePartyIds: string[] = [];
  const seenIds = new Set<string>();
  for (const rawId of input.partyIds ?? []) {
    if (!rawId || typeof rawId !== 'string') continue;
    if (seenIds.has(rawId)) {
      errors.push(`Duplicate colonist selected in strike force: ${rawId}`);
      continue;
    }
    seenIds.add(rawId);
    uniquePartyIds.push(rawId);
  }

  if (uniquePartyIds.length === 0) {
    errors.push('Strike force requires at least 1 healthy colonist.');
  }
  if (uniquePartyIds.length > MAX_STRIKE_FORCE_SIZE) {
    errors.push(`Strike force exceeds maximum squad size of ${MAX_STRIKE_FORCE_SIZE} colonists.`);
  }

  const rosterById = new Map<string, StrikeForceMemberInput>();
  for (const member of input.roster ?? []) {
    rosterById.set(member.id, member);
  }

  const resolvedMembers: OffensiveRaidPartyMember[] = [];
  for (const id of uniquePartyIds) {
    const pawn = rosterById.get(id);
    if (!pawn) {
      errors.push(`Colonist ${id} not found in colony roster.`);
      continue;
    }
    if (pawn.dead) {
      errors.push(`${pawn.name} cannot join the strike force because they are deceased.`);
      continue;
    }
    if (pawn.downed) {
      errors.push(`${pawn.name} is incapacitated and cannot march on an offensive raid.`);
      continue;
    }
    if (pawn.alreadyAway) {
      errors.push(`${pawn.name} is already away on another expedition.`);
      continue;
    }
    const maxHp = Math.max(20, pawn.maxHp || 100);
    if (pawn.hp < maxHp * 0.45) {
      errors.push(`${pawn.name} is too severely wounded to deploy (${Math.round(pawn.hp)}/${maxHp} HP).`);
      continue;
    }
    resolvedMembers.push({
      id: pawn.id,
      name: pawn.name,
      hp: Math.round(clamp(pawn.hp, 1, maxHp)),
      maxHp: Math.round(maxHp),
      shootingSkill: Math.round(clamp(pawn.shootingSkill ?? 5, 0, 20)),
      meleeSkill: Math.round(clamp(pawn.meleeSkill ?? 5, 0, 20)),
      medicalSkill: Math.round(clamp(pawn.medicalSkill ?? 4, 0, 20)),
      weapon: pawn.weapon && RAID_WEAPON_STATS[pawn.weapon] ? pawn.weapon : 'rifle',
      armorPct: Math.round(clamp(pawn.armorPct ?? 15, 0, 75)),
      shieldHp: Math.round(clamp(pawn.shieldBeltHp ?? 0, 0, 80)),
      maxShieldHp: Math.round(clamp(pawn.shieldBeltHp ?? 0, 0, 80)),
      carryCapacityKg: Math.round(clamp(pawn.carryCapacityKg ?? 35, 10, 120)),
    });
  }

  // Target settlement validation
  if (!target || !target.id || !target.name) {
    errors.push('A valid target settlement on the Grand World Map is required.');
  } else {
    if (target.isPlayerHome) {
      errors.push(`Cannot launch an offensive raid against your own Home Colony (${target.name}).`);
    }
    if (target.alreadyRazed) {
      errors.push(`${target.name} has already been razed to ruins.`);
    }
    if (target.alreadyConquered) {
      errors.push(`${target.name} is already conquered under your banner.`);
    }
    if (!Number.isFinite(target.distanceTiles) || target.distanceTiles < 1) {
      errors.push('Target settlement distance must be at least 1 world tile.');
    }
  }

  // Travel mode & capability checks
  const caps = input.availableTravelCapabilities;
  if (!mode) {
    errors.push(`Unsupported travel mode: ${String(input.travelMode)}`);
  } else {
    if (mode.requiresWaterAccess) {
      if (target && target.hasWaterAccess === false) {
        errors.push(`${target.name} has no coastal or river access for a Longship assault.`);
      }
      if (caps && (caps.hasRiverAccess === false || caps.hasLongshipOrBoat === false)) {
        errors.push('Colony lacks river access or a seaworthy Longship/boat.');
      }
    }
    if (mode.requiresHorses && caps) {
      if (caps.hasTamedHorses === false) {
        errors.push('Mounted Horse Cavalry requires tamed horses.');
      } else if (
        caps.horseCount !== undefined &&
        caps.horseCount < Math.max(1, uniquePartyIds.length)
      ) {
        errors.push(
          `Not enough tamed horses (${caps.horseCount}) for ${uniquePartyIds.length} raiders.`
        );
      }
    }
    if (input.travelMode === 'steam_rover' && caps && caps.hasSteamRover === false) {
      errors.push('Colony does not have an operational Steam Rover.');
    }
    if (input.travelMode === 'transport_pod' && caps && caps.hasTransportPod === false) {
      errors.push('Colony has not built an Orbital Transport Pod launcher.');
    }
  }

  // Requirements & real provision math
  const distanceTiles = Math.max(1, Number.isFinite(target?.distanceTiles) ? target.distanceTiles : 1);
  const speed = mode ? mode.speedTilesPerDay : 2.0;
  const oneWayDays = round1(Math.max(0.5, distanceTiles / speed));
  const roundTripDays = round1(oneWayDays * 2 + 0.5);
  const memberCount = Math.max(1, resolvedMembers.length || uniquePartyIds.length);

  const minMeals = Math.max(memberCount * 2, Math.ceil(memberCount * (oneWayDays * 2 + 1)));
  const minMedicine = Math.max(1, Math.ceil(memberCount / 2));
  const fuelMultiplier = input.travelMode === 'transport_pod' ? 1.5 : 2.0;
  const minChemfuel =
    mode && mode.chemfuelPerTile > 0
      ? Math.ceil(distanceTiles * mode.chemfuelPerTile * fuelMultiplier)
      : 0;

  const provMeal = Math.floor(input.provisions?.meal ?? 0);
  const provMed = Math.floor(input.provisions?.medicine ?? 0);
  const provFuel = Math.floor(input.provisions?.chemfuel ?? 0);

  if (provMeal < 0 || provMed < 0 || provFuel < 0) {
    errors.push('Provisions cannot be negative.');
  }
  if (provMeal < minMeals) {
    errors.push(`Insufficient rations: pack at least ${minMeals} Meals (packed ${provMeal}).`);
  }
  if (provMed < minMedicine) {
    errors.push(`Insufficient field supplies: pack at least ${minMedicine} Medicine (packed ${provMed}).`);
  }
  if (provFuel < minChemfuel) {
    errors.push(
      `Insufficient fuel for ${mode?.label ?? input.travelMode}: requires ${minChemfuel} Chemfuel (packed ${provFuel}).`
    );
  }

  // Stockpile availability checks (zero freebies!)
  const stockMeal = Math.floor(input.colonyStockpile?.meal ?? 0);
  const stockMed = Math.floor(input.colonyStockpile?.medicine ?? 0);
  const stockFuel = Math.floor(input.colonyStockpile?.chemfuel ?? 0);

  if (stockMeal < provMeal) {
    errors.push(`Colony stockpile lacks ${provMeal} Meals (available ${stockMeal}).`);
  }
  if (stockMed < provMed) {
    errors.push(`Colony stockpile lacks ${provMed} Medicine (available ${stockMed}).`);
  }
  if (stockFuel < provFuel) {
    errors.push(`Colony stockpile lacks ${provFuel} Chemfuel (available ${stockFuel}).`);
  }

  // Carry capacity calculation
  const grossCarryKg = round2(
    resolvedMembers.reduce(
      (sum, m) => sum + m.carryCapacityKg + (mode ? mode.bonusCarryPerMemberKg : 15),
      0
    )
  );
  const provisionsWeightKg = computeProvisionsWeightKg({
    meal: provMeal,
    medicine: provMed,
    chemfuel: provFuel,
  });
  const netLootCarryKg = round2(Math.max(0, grossCarryKg - provisionsWeightKg));

  if (resolvedMembers.length > 0 && provisionsWeightKg > grossCarryKg) {
    errors.push(
      `Packed provisions (${provisionsWeightKg} kg) exceed strike force carry capacity (${grossCarryKg} kg).`
    );
  }

  const requirements: RaidPreparationRequirements = {
    minMeals,
    minMedicine,
    minChemfuel,
    oneWayDays,
    roundTripDays,
    grossCarryKg,
    provisionsWeightKg,
    netLootCarryKg,
  };

  if (errors.length > 0) {
    return {
      ok: false,
      reason: errors[0],
      errors,
      requirements,
    };
  }

  // Atomic real resource debit (zero freebies!)
  const remainingMeal = stockMeal - provMeal;
  const remainingMed = stockMed - provMed;
  const remainingFuel = stockFuel - provFuel;
  if (input.mutateStockpile !== false) {
    input.colonyStockpile.meal = remainingMeal;
    input.colonyStockpile.medicine = remainingMed;
    input.colonyStockpile.chemfuel = remainingFuel;
  }

  const currentDay = Math.max(1, Math.floor(input.currentDay ?? 1));
  const seed = mixRaidSeed(
    input.seed ?? hashRaidSalt(`${target.id}:${currentDay}:${uniquePartyIds.join(',')}`),
    `party:${target.id}`
  );
  const partyId = `raid-${target.id}-${seed % 10000}`;

  const party: OffensiveRaidParty = {
    id: partyId,
    seed,
    targetSettlement: { ...target },
    travelMode: input.travelMode,
    members: resolvedMembers,
    provisionsCarried: {
      meal: provMeal,
      medicine: provMed,
      chemfuel: provFuel,
    },
    provisionsDebited: {
      meal: provMeal,
      medicine: provMed,
      chemfuel: provFuel,
    },
    departedDay: currentDay,
    arrivalDay: round1(currentDay + oneWayDays),
    oneWayDays,
    maxCarryKg: netLootCarryKg,
  };

  return {
    ok: true,
    errors: [],
    requirements,
    party,
    remainingStockpile: {
      meal: remainingMeal,
      medicine: remainingMed,
      chemfuel: remainingFuel,
    },
  };
}

// ============================================================================
// 2. Procedural 24x18 Tactical Assault Map Generator
// ============================================================================

const KINGDOM_NAMES = [
  'Sir Aldric',
  'Dame Seraphina',
  'Ser Roland',
  'Captain Garrick',
  'Arbalest Bram',
  'Arbalest Mira',
  'Warden Cedric',
  'Knight Isolde',
];

const VIKING_NAMES = [
  'Jarl Halvard',
  'Shieldmaiden Astrid',
  'Bjorn Ironside',
  'Torsten Axe',
  'Freya Fjordbow',
  'Ulf Sea-Wolf',
  'Ragnar Storm',
  'Sigrid Red-Oar',
];

const OUTLAW_NAMES = [
  'Viper Garza',
  'Dusty Rook',
  'Cinder Nell',
  'Rico Deadeye',
  'Mags Trench',
  'Scorpion Jax',
  'Kestrel Vance',
  'Shale Morgan',
];

const SPACER_NAMES = [
  'Commander Kael',
  'Vanguard Lyra',
  'Mercenary Vex',
  'Aegis Orion',
  'Trooper Nysa',
  'Sentinel Dax',
  'Operative Talia',
  'Striker Sol',
];

const SACRED_NAMES = [
  'Abbot Aurelius',
  'Warden Elena',
  'Templar Cassian',
  'Sentinel Vera',
  'Archivist Lucian',
  'Keeper Miriam',
  'Brother Toren',
  'Sister Lyss',
];

const CAPTIVE_POOL: Array<{ name: string; skillFocus: string }> = [
  { name: 'Rowan Miller', skillFocus: 'Construction' },
  { name: 'Tessa Weaver', skillFocus: 'Medicine' },
  { name: 'Hollis Tanner', skillFocus: 'Crafting' },
  { name: 'Nadia Finch', skillFocus: 'Intellect' },
  { name: 'Orin Brook', skillFocus: 'Plants' },
  { name: 'Clara Marsh', skillFocus: 'Cooking' },
  { name: 'Devon Reed', skillFocus: 'Shooting' },
  { name: 'Mina Frost', skillFocus: 'Animals' },
];

const KINGDOM_BOOKS = [
  'Codex of Stone Masonry',
  'Royal Plate Metallurgy Treatise',
  'Charter of Estate Agronomy',
  'Chronicles of Siege Fortification',
];

const VIKING_BOOKS = [
  'Fjord Longship Navigation Saga',
  'Runic Ironwork Ledger',
  'Winter Sea-Trade Compendium',
];

const SPACER_BOOKS = [
  'Cybernetic Neural Interface Manual',
  'Orbital Fabrication Schematics',
  'Pulse-Weapon Ballistics Datacore',
];

const SACRED_BOOKS = [
  'Tome of Dawn Medicine',
  'Illuminated Treatise of Civic Harmony',
  'Sanctuary Archive of Metallurgy',
  'Covenant of Frontier Law',
];

const BIONIC_LOOT_POOL = [
  'Bionic Arm',
  'Bionic Leg',
  'Bionic Eye',
  'Bionic Spine',
  'Synthetic Heart',
];

function makeBlankGrid(width: number, height: number, fillTerrain: AssaultTerrainKind): {
  terrainRows: string[];
  structureRows: string[];
} {
  const tChar = ASSAULT_TERRAIN_CHAR[fillTerrain];
  const sChar = ASSAULT_STRUCTURE_CHAR.none;
  const terrainRows: string[] = [];
  const structureRows: string[] = [];
  for (let y = 0; y < height; y++) {
    terrainRows.push(tChar.repeat(width));
    structureRows.push(sChar.repeat(width));
  }
  return { terrainRows, structureRows };
}

function fillTerrainRect(
  rows: string[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  terrain: AssaultTerrainKind
): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      setAssaultTerrainAt(rows, x, y, terrain);
    }
  }
}

function drawWallRect(
  rows: string[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  wall: AssaultStructureKind
): void {
  for (let x = x0; x <= x1; x++) {
    setAssaultStructureAt(rows, x, y0, wall);
    setAssaultStructureAt(rows, x, y1, wall);
  }
  for (let y = y0; y <= y1; y++) {
    setAssaultStructureAt(rows, x0, y, wall);
    setAssaultStructureAt(rows, x1, y, wall);
  }
}

function buildCache(
  id: string,
  kind: AssaultLootCacheKind,
  label: string,
  x: number,
  y: number,
  contents: Partial<AssaultLootBundle>
): AssaultLootCache {
  const bundle: AssaultLootBundle = {
    ...createEmptyLootBundle(),
    ...contents,
    weapons: contents.weapons ? [...contents.weapons] : [],
    books: contents.books ? [...contents.books] : [],
    bionics: contents.bionics ? [...contents.bionics] : [],
    captives: contents.captives ? contents.captives.map((c) => ({ ...c })) : [],
  };
  return {
    id,
    kind,
    label,
    x,
    y,
    looted: false,
    weightKg: computeLootBundleWeightKg(bundle),
    contents: bundle,
  };
}

function makeCaptive(seed: number, salt: string, idPrefix: string): AssaultCaptive {
  const picked = CAPTIVE_POOL[mixRaidSeed(seed, salt) % CAPTIVE_POOL.length];
  return {
    id: `${idPrefix}-${mixRaidSeed(seed, salt + ':id') % 9000 + 1000}`,
    name: picked.name,
    skillFocus: picked.skillFocus,
  };
}

function makeDefender(
  id: string,
  name: string,
  roleLabel: string,
  x: number,
  y: number,
  spec: {
    hp: number;
    armorPct: number;
    shieldHp?: number;
    weapon: RaidWeaponId;
    shootingSkill: number;
    meleeSkill: number;
    isCommander?: boolean;
  }
): AssaultUnit {
  return {
    id,
    name,
    side: 'defender',
    roleLabel,
    isCommander: spec.isCommander,
    x,
    y,
    hp: spec.hp,
    maxHp: spec.hp,
    shieldHp: spec.shieldHp ?? 0,
    maxShieldHp: spec.shieldHp ?? 0,
    armorPct: spec.armorPct,
    weapon: spec.weapon,
    shootingSkill: spec.shootingSkill,
    meleeSkill: spec.meleeSkill,
    medicalSkill: 3,
    cooldown: 0.4,
    suppression: 0,
    downed: false,
    dead: false,
    injuries: [],
  };
}

function makeTurret(id: string, kind: AssaultTurretKind, x: number, y: number): AssaultTurret {
  if (kind === 'autocannon_turret') {
    return {
      id,
      kind,
      label: 'Autocannon Turret',
      x,
      y,
      hp: 190,
      maxHp: 190,
      range: 12.5,
      damage: 17,
      armorPen: 0.35,
      burstCount: 3,
      cooldown: 0.8,
      fireIntervalSec: 2.3,
      suppression: 0,
      blastRadius: 2.5,
      destroyed: false,
    };
  }
  if (kind === 'gate_ballista') {
    return {
      id,
      kind,
      label: 'Gatehouse Ballista',
      x,
      y,
      hp: 140,
      maxHp: 140,
      range: 10.5,
      damage: 20,
      armorPen: 0.25,
      burstCount: 1,
      cooldown: 1.0,
      fireIntervalSec: 2.6,
      suppression: 0,
      blastRadius: 0,
      destroyed: false,
    };
  }
  return {
    id,
    kind: 'mini_turret',
    label: 'Mini-Turret',
    x,
    y,
    hp: 125,
    maxHp: 125,
    range: 10.0,
    damage: 11,
    armorPen: 0.16,
    burstCount: 2,
    cooldown: 0.7,
    fireIntervalSec: 1.9,
    suppression: 0,
    blastRadius: 2.2,
    destroyed: false,
  };
}

export function generateTacticalAssaultMap(
  targetSettlement: TargetSettlementSpec,
  seed: number
): GeneratedTacticalAssaultMap {
  const normalizedSeed = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  const s = mixRaidSeed(normalizedSeed, `map:${targetSettlement.id}:${targetSettlement.archetype}`);
  const width = TACTICAL_MAP_WIDTH;
  const height = TACTICAL_MAP_HEIGHT;
  const defenseRating = clamp(Math.round(targetSettlement.defenseRating || 45), 10, 100);
  const wealthTier = clamp(Math.round(targetSettlement.wealthTier || 2), 1, 4) as 1 | 2 | 3 | 4;
  const flankSide: 'N' | 'S' = (s & 1) === 0 ? 'N' : 'S';

  const lootCaches: AssaultLootCache[] = [];
  const defenders: AssaultUnit[] = [];
  const turrets: AssaultTurret[] = [];
  const extractionZone = { minX: 0, maxX: 1, minY: 1, maxY: 16 };

  let terrainRows: string[];
  let structureRows: string[];
  let architectureTitle: string;
  let mainGate = { x: 9, y: 8 };
  let flankEntry: { x: number; y: number; side: 'N' | 'S' } = {
    x: 12,
    y: flankSide === 'N' ? 2 : 15,
    side: flankSide,
  };

  if (targetSettlement.archetype === 'feudal_kingdom') {
    architectureTitle = 'Feudal Kingdom Castle';
    const blank = makeBlankGrid(width, height, 'grass');
    terrainRows = blank.terrainRows;
    structureRows = blank.structureRows;

    // Approach road & courtyard stone paving
    fillTerrainRect(terrainRows, 0, 8, 9, 9, 'dirt');
    fillTerrainRect(terrainRows, 9, 2, 22, 15, 'stone_floor');

    // Stone curtain walls & fortified gatehouse
    drawWallRect(structureRows, 9, 2, 22, 15, 'stone_wall');
    setAssaultStructureAt(structureRows, 9, 8, 'gate');
    setAssaultStructureAt(structureRows, 9, 9, 'gate');
    setAssaultStructureAt(structureRows, 8, 7, 'pillar');
    setAssaultStructureAt(structureRows, 8, 10, 'pillar');
    setAssaultStructureAt(structureRows, 11, 7, 'sandbag');
    setAssaultStructureAt(structureRows, 11, 10, 'sandbag');

    // Approach cover for tactical firefights
    setAssaultStructureAt(structureRows, 5, 6, 'pillar');
    setAssaultStructureAt(structureRows, 5, 11, 'pillar');
    setAssaultStructureAt(structureRows, 6, 8, 'sandbag');
    setAssaultStructureAt(structureRows, 6, 4, 'sandbag');
    setAssaultStructureAt(structureRows, 6, 13, 'sandbag');

    // Flank weak point (weathered timber postern along N or S curtain wall)
    const fy = flankSide === 'N' ? 2 : 15;
    flankEntry = { x: 12, y: fy, side: flankSide };
    setAssaultStructureAt(structureRows, 12, fy, 'wood_wall');
    setAssaultStructureAt(structureRows, 13, fy, 'wood_wall');

    // Inner Royal Keep, Treasury Vault (NE) & Royal Library (SE)
    drawWallRect(structureRows, 15, 4, 21, 13, 'stone_wall');
    setAssaultStructureAt(structureRows, 15, 8, 'door');
    setAssaultStructureAt(structureRows, 15, 9, 'door');
    // Divider inside keep
    for (let x = 16; x <= 20; x++) {
      setAssaultStructureAt(structureRows, x, 7, 'stone_wall');
      setAssaultStructureAt(structureRows, x, 10, 'stone_wall');
    }
    setAssaultStructureAt(structureRows, 17, 7, 'door');
    setAssaultStructureAt(structureRows, 17, 10, 'door');

    // Concrete physical loot caches
    const book1 = KINGDOM_BOOKS[mixRaidSeed(s, 'kbook1') % KINGDOM_BOOKS.length];
    const book2 = KINGDOM_BOOKS[(mixRaidSeed(s, 'kbook1') + 1) % KINGDOM_BOOKS.length];
    lootCaches.push(
      buildCache('cache-kingdom-treasury', 'treasury_silver', 'Royal Treasury Vault', 19, 5, {
        silver: 140 + wealthTier * 85 + raidIntRange(s, 0, 40, 'ksilv'),
        steel: 14 + wealthTier * 6,
      }),
      buildCache('cache-kingdom-library', 'library_books', 'Royal Keep Library', 19, 12, {
        books: wealthTier >= 3 ? [book1, book2] : [book1],
        silver: 25 + wealthTier * 10,
      }),
      buildCache('cache-kingdom-armory', 'armory_weapons', 'Knightly Armory Rack', 12, 4, {
        weapons: wealthTier >= 3 ? ['sword', 'crossbow'] : ['sword'],
        steel: 18 + wealthTier * 5,
      }),
      buildCache('cache-kingdom-prison', 'prisoner_cage', 'Castle Dungeon Cage', 12, 13, {
        captives: [makeCaptive(s, 'kcap1', 'cap-k')],
      }),
      buildCache('cache-kingdom-supplies', 'supply_crates', 'Courtyard Provision Crates', 13, 8, {
        meal: 6 + wealthTier * 3,
        medicine: 2 + wealthTier,
        stone: 16,
      })
    );

    // Defenders: Knights + Crossbowmen + Royal Captain
    const extraCount = defenseRating >= 65 ? 2 : defenseRating >= 45 ? 1 : 0;
    const slots: Array<{
      x: number;
      y: number;
      role: string;
      weapon: RaidWeaponId;
      hp: number;
      armor: number;
      shoot: number;
      melee: number;
      commander?: boolean;
    }> = [
      { x: 10, y: 8, role: 'Royal Knight', weapon: 'sword', hp: 112, armor: 46, shoot: 4, melee: 11 },
      { x: 10, y: 9, role: 'Royal Knight', weapon: 'battle_axe', hp: 110, armor: 44, shoot: 4, melee: 10 },
      { x: 11, y: 7, role: 'Castle Crossbowman', weapon: 'crossbow', hp: 92, armor: 26, shoot: 10, melee: 5 },
      { x: 11, y: 10, role: 'Castle Crossbowman', weapon: 'crossbow', hp: 92, armor: 26, shoot: 10, melee: 5 },
      {
        x: 17,
        y: 8,
        role: 'Castle Captain',
        weapon: 'sword',
        hp: 125,
        armor: 50,
        shoot: 7,
        melee: 13,
        commander: true,
      },
      { x: 16, y: 5, role: 'Vault Crossbowman', weapon: 'crossbow', hp: 94, armor: 28, shoot: 11, melee: 5 },
      { x: 16, y: 12, role: 'Keep Knight', weapon: 'mace', hp: 110, armor: 45, shoot: 4, melee: 11 },
    ];
    const defenderTotal = Math.min(slots.length, 5 + extraCount);
    for (let i = 0; i < defenderTotal; i++) {
      const sl = slots[i];
      defenders.push(
        makeDefender(`def-k-${i + 1}`, KINGDOM_NAMES[i % KINGDOM_NAMES.length], sl.role, sl.x, sl.y, {
          hp: sl.hp,
          armorPct: sl.armor,
          weapon: sl.weapon,
          shootingSkill: sl.shoot,
          meleeSkill: sl.melee,
          isCommander: sl.commander,
        })
      );
    }

    if (defenseRating >= 45) {
      setAssaultStructureAt(structureRows, 11, 6, 'turret_pad');
      turrets.push(makeTurret('tur-k-1', 'gate_ballista', 11, 6));
    }
    if (defenseRating >= 75) {
      setAssaultStructureAt(structureRows, 11, 11, 'turret_pad');
      turrets.push(makeTurret('tur-k-2', 'gate_ballista', 11, 11));
    }
  } else if (targetSettlement.archetype === 'viking_clan') {
    architectureTitle = 'Viking Longship Fjord';
    const blank = makeBlankGrid(width, height, 'grass');
    terrainRows = blank.terrainRows;
    structureRows = blank.structureRows;

    // Fjord water channel along the south coast + timber pier dock!
    fillTerrainRect(terrainRows, 0, 14, 23, 17, 'water');
    fillTerrainRect(terrainRows, 0, 13, 4, 13, 'water');
    // Sturdy Pier Dock extending across the fjord water into the settlement
    fillTerrainRect(terrainRows, 3, 14, 13, 14, 'pier');
    fillTerrainRect(terrainRows, 11, 12, 12, 15, 'pier');
    fillTerrainRect(terrainRows, 0, 7, 9, 8, 'dirt');

    // Timber Palisade around the fjord hold
    drawWallRect(structureRows, 9, 2, 22, 12, 'wood_wall');
    mainGate = { x: 9, y: 7 };
    setAssaultStructureAt(structureRows, 9, 7, 'gate');
    setAssaultStructureAt(structureRows, 9, 8, 'gate');

    // Flank weak point: north palisade or south pier gate
    if (flankSide === 'N') {
      flankEntry = { x: 13, y: 2, side: 'N' };
      setAssaultStructureAt(structureRows, 13, 2, 'door');
    } else {
      flankEntry = { x: 11, y: 12, side: 'S' };
      setAssaultStructureAt(structureRows, 11, 12, 'gate');
    }

    // Approach boulders & shield barricades
    setAssaultStructureAt(structureRows, 5, 5, 'sandbag');
    setAssaultStructureAt(structureRows, 5, 10, 'sandbag');
    setAssaultStructureAt(structureRows, 6, 7, 'sandbag');
    setAssaultStructureAt(structureRows, 10, 6, 'sandbag');
    setAssaultStructureAt(structureRows, 10, 9, 'sandbag');

    // Grand Longhouse Mead Hall (x=15..21, y=4..10)
    fillTerrainRect(terrainRows, 15, 4, 21, 10, 'wood_floor');
    drawWallRect(structureRows, 15, 4, 21, 10, 'wood_wall');
    setAssaultStructureAt(structureRows, 15, 7, 'door');
    setAssaultStructureAt(structureRows, 15, 8, 'door');

    const saga = VIKING_BOOKS[mixRaidSeed(s, 'vbook') % VIKING_BOOKS.length];
    lootCaches.push(
      buildCache('cache-viking-hoard', 'treasury_silver', "Jarl's Silver Hoard", 19, 7, {
        silver: 155 + wealthTier * 80 + raidIntRange(s, 0, 35, 'vsilv'),
        meal: 4 + wealthTier * 2,
      }),
      buildCache('cache-viking-armory', 'armory_weapons', 'Longship Armory Rack', 12, 11, {
        weapons: wealthTier >= 3 ? ['battle_axe', 'spear'] : ['battle_axe'],
        steel: 16 + wealthTier * 5,
      }),
      buildCache('cache-viking-supplies', 'supply_crates', 'Fjord Pier Cargo Crates', 13, 8, {
        wood: 22 + wealthTier * 6,
        meal: 8 + wealthTier * 2,
        medicine: 2 + Math.floor(wealthTier / 2),
      }),
      buildCache('cache-viking-prison', 'prisoner_cage', 'Fjord Thrall Pen', 12, 4, {
        captives: [makeCaptive(s, 'vcap1', 'cap-v')],
      }),
      buildCache('cache-viking-saga', 'library_books', 'Mead Hall Runic Chest', 19, 5, {
        books: [saga],
        silver: 20,
      })
    );

    const extraCount = defenseRating >= 65 ? 2 : defenseRating >= 45 ? 1 : 0;
    const slots: Array<{
      x: number;
      y: number;
      role: string;
      weapon: RaidWeaponId;
      hp: number;
      armor: number;
      shoot: number;
      melee: number;
      commander?: boolean;
    }> = [
      { x: 10, y: 7, role: 'Shield-Wall Axe Raider', weapon: 'battle_axe', hp: 112, armor: 36, shoot: 3, melee: 11 },
      { x: 10, y: 8, role: 'Shield-Wall Axe Raider', weapon: 'battle_axe', hp: 112, armor: 36, shoot: 3, melee: 11 },
      { x: 11, y: 6, role: 'Fjord Bowman', weapon: 'bow', hp: 90, armor: 20, shoot: 9, melee: 6 },
      { x: 11, y: 9, role: 'Fjord Bowman', weapon: 'bow', hp: 90, armor: 20, shoot: 9, melee: 6 },
      {
        x: 17,
        y: 7,
        role: 'Huskarl Jarl',
        weapon: 'battle_axe',
        hp: 130,
        armor: 44,
        shoot: 5,
        melee: 13,
        commander: true,
      },
      { x: 13, y: 5, role: 'Longship Spearman', weapon: 'spear', hp: 102, armor: 30, shoot: 3, melee: 10 },
      { x: 13, y: 10, role: 'Berserker Raider', weapon: 'battle_axe', hp: 108, armor: 28, shoot: 3, melee: 12 },
    ];
    const defenderTotal = Math.min(slots.length, 5 + extraCount);
    for (let i = 0; i < defenderTotal; i++) {
      const sl = slots[i];
      defenders.push(
        makeDefender(`def-v-${i + 1}`, VIKING_NAMES[i % VIKING_NAMES.length], sl.role, sl.x, sl.y, {
          hp: sl.hp,
          armorPct: sl.armor,
          weapon: sl.weapon,
          shootingSkill: sl.shoot,
          meleeSkill: sl.melee,
          isCommander: sl.commander,
        })
      );
    }
  } else if (targetSettlement.archetype === 'outlaw_syndicate') {
    architectureTitle = 'Outlaw Canyon Fort';
    const blank = makeBlankGrid(width, height, 'sand');
    terrainRows = blank.terrainRows;
    structureRows = blank.structureRows;

    // Canyon rock walls north and south + dusty trail
    fillTerrainRect(terrainRows, 4, 0, 23, 1, 'rock');
    fillTerrainRect(terrainRows, 4, 16, 23, 17, 'rock');
    fillTerrainRect(terrainRows, 0, 8, 19, 9, 'dirt');
    setAssaultTerrainAt(terrainRows, 7, 2, 'rock');
    setAssaultTerrainAt(terrainRows, 7, 15, 'rock');

    // Approach cover boulders
    setAssaultStructureAt(structureRows, 5, 5, 'pillar');
    setAssaultStructureAt(structureRows, 5, 12, 'pillar');
    setAssaultStructureAt(structureRows, 5, 8, 'sandbag');

    // Layered Sandbag Trenches (55% cover!)
    for (let y = 5; y <= 12; y++) {
      if (y === 8 || y === 9) continue;
      setAssaultStructureAt(structureRows, 8, y, 'sandbag');
    }
    for (let y = 4; y <= 13; y++) {
      if (y === 7 || y === 10) continue;
      setAssaultStructureAt(structureRows, 12, y, 'sandbag');
    }
    mainGate = { x: 8, y: 8 };
    flankEntry = { x: 10, y: flankSide === 'N' ? 3 : 14, side: flankSide };

    // Explosive Chemfuel Barrels!
    setAssaultStructureAt(structureRows, 9, 8, 'chemfuel_barrel');
    setAssaultStructureAt(structureRows, 13, 6, 'chemfuel_barrel');
    setAssaultStructureAt(structureRows, 16, 10, 'chemfuel_barrel');

    // Barrack Tents (north & south)
    fillTerrainRect(terrainRows, 14, 3, 17, 5, 'wood_floor');
    drawWallRect(structureRows, 14, 3, 17, 5, 'wood_wall');
    setAssaultStructureAt(structureRows, 14, 4, 'door');

    fillTerrainRect(terrainRows, 14, 12, 17, 14, 'wood_floor');
    drawWallRect(structureRows, 14, 12, 17, 14, 'wood_wall');
    setAssaultStructureAt(structureRows, 14, 13, 'door');

    // Reinforced Weapon Stash Bunker (east)
    fillTerrainRect(terrainRows, 19, 6, 22, 11, 'stone_floor');
    drawWallRect(structureRows, 19, 6, 22, 11, 'stone_wall');
    setAssaultStructureAt(structureRows, 19, 8, 'gate');
    setAssaultStructureAt(structureRows, 19, 9, 'gate');

    lootCaches.push(
      buildCache('cache-outlaw-armory', 'armory_weapons', 'Cartel Weapon Stash', 20, 8, {
        weapons: wealthTier >= 3 ? ['rifle', 'smg'] : ['smg', 'pistol'],
        steel: 20 + wealthTier * 6,
      }),
      buildCache('cache-outlaw-treasury', 'treasury_silver', 'Bandit Plunder Chest', 20, 10, {
        silver: 115 + wealthTier * 70 + raidIntRange(s, 0, 35, 'osilv'),
      }),
      buildCache('cache-outlaw-supplies', 'supply_crates', 'Smuggler Chemfuel Depot', 15, 8, {
        chemfuel: 22 + wealthTier * 10,
        meal: 6 + wealthTier * 2,
        medicine: 2 + wealthTier,
        component: 1 + Math.floor(wealthTier / 2),
      }),
      buildCache('cache-outlaw-prison', 'prisoner_cage', 'Canyon Ransom Cage', 16, 13, {
        captives: [makeCaptive(s, 'ocap1', 'cap-o')],
      })
    );

    const extraCount = defenseRating >= 65 ? 2 : defenseRating >= 45 ? 1 : 0;
    const slots: Array<{
      x: number;
      y: number;
      role: string;
      weapon: RaidWeaponId;
      hp: number;
      armor: number;
      shoot: number;
      melee: number;
      commander?: boolean;
    }> = [
      { x: 9, y: 7, role: 'Bandit Skirmisher', weapon: 'smg', hp: 92, armor: 20, shoot: 8, melee: 6 },
      { x: 9, y: 10, role: 'Bandit Skirmisher', weapon: 'pistol', hp: 90, armor: 18, shoot: 8, melee: 6 },
      { x: 13, y: 8, role: 'Trench Gunner', weapon: 'smg', hp: 95, armor: 24, shoot: 9, melee: 6 },
      { x: 13, y: 11, role: 'Canyon Sharpshooter', weapon: 'rifle', hp: 94, armor: 22, shoot: 10, melee: 5 },
      {
        x: 18,
        y: 8,
        role: 'Cartel Boss',
        weapon: 'rifle',
        hp: 118,
        armor: 34,
        shoot: 12,
        melee: 8,
        commander: true,
      },
      { x: 15, y: 4, role: 'Barrack Bruiser', weapon: 'smg', hp: 98, armor: 24, shoot: 9, melee: 8 },
      { x: 18, y: 11, role: 'Outlaw Enforcer', weapon: 'rifle', hp: 102, armor: 28, shoot: 10, melee: 7 },
    ];
    const defenderTotal = Math.min(slots.length, 5 + extraCount);
    for (let i = 0; i < defenderTotal; i++) {
      const sl = slots[i];
      defenders.push(
        makeDefender(`def-o-${i + 1}`, OUTLAW_NAMES[i % OUTLAW_NAMES.length], sl.role, sl.x, sl.y, {
          hp: sl.hp,
          armorPct: sl.armor,
          weapon: sl.weapon,
          shootingSkill: sl.shoot,
          meleeSkill: sl.melee,
          isCommander: sl.commander,
        })
      );
    }

    if (defenseRating >= 35) {
      setAssaultStructureAt(structureRows, 17, 8, 'turret_pad');
      turrets.push(makeTurret('tur-o-1', 'mini_turret', 17, 8));
    }
    if (defenseRating >= 70) {
      setAssaultStructureAt(structureRows, 17, 11, 'turret_pad');
      turrets.push(makeTurret('tur-o-2', 'mini_turret', 17, 11));
    }
  } else if (targetSettlement.archetype === 'spacer_enclave') {
    architectureTitle = 'High-Tech Spacer Citadel';
    const blank = makeBlankGrid(width, height, 'dirt');
    terrainRows = blank.terrainRows;
    structureRows = blank.structureRows;

    // Gleaming steel floor inside the citadel
    fillTerrainRect(terrainRows, 9, 2, 22, 15, 'steel_floor');

    // Outer steel walls + blast gate
    drawWallRect(structureRows, 9, 2, 22, 15, 'steel_wall');
    mainGate = { x: 9, y: 8 };
    setAssaultStructureAt(structureRows, 9, 8, 'gate');
    setAssaultStructureAt(structureRows, 9, 9, 'gate');

    // Maintenance airlock flank (weaker conduit entry bypassing main autocannon killbox!)
    const fy = flankSide === 'N' ? 2 : 15;
    flankEntry = { x: 13, y: fy, side: flankSide };
    setAssaultStructureAt(structureRows, 13, fy, 'gate');

    // Approach blast barriers & interior security barricades
    setAssaultStructureAt(structureRows, 5, 7, 'sandbag');
    setAssaultStructureAt(structureRows, 5, 10, 'sandbag');
    setAssaultStructureAt(structureRows, 6, 4, 'pillar');
    setAssaultStructureAt(structureRows, 6, 13, 'pillar');
    setAssaultStructureAt(structureRows, 12, 7, 'sandbag');
    setAssaultStructureAt(structureRows, 12, 10, 'sandbag');

    // Interior vaults: Bionic Lab Vault (NE) & Charge Armory (SE)
    drawWallRect(structureRows, 17, 4, 21, 7, 'steel_wall');
    setAssaultStructureAt(structureRows, 17, 6, 'door');
    drawWallRect(structureRows, 17, 10, 21, 13, 'steel_wall');
    setAssaultStructureAt(structureRows, 17, 11, 'door');

    // Autocannon Turrets!
    setAssaultStructureAt(structureRows, 11, 6, 'turret_pad');
    setAssaultStructureAt(structureRows, 11, 11, 'turret_pad');
    turrets.push(
      makeTurret('tur-s-1', 'autocannon_turret', 11, 6),
      makeTurret('tur-s-2', 'autocannon_turret', 11, 11)
    );
    if (defenseRating >= 60) {
      setAssaultStructureAt(structureRows, 16, 8, 'turret_pad');
      turrets.push(makeTurret('tur-s-3', 'mini_turret', 16, 8));
    }

    // Concrete Spacer Loot Caches (Bionic Limbs, Components, Charge Rifles, Datacores, Captives!)
    const bionic1 = BIONIC_LOOT_POOL[mixRaidSeed(s, 'sbio1') % BIONIC_LOOT_POOL.length];
    const bionic2 = BIONIC_LOOT_POOL[(mixRaidSeed(s, 'sbio1') + 1) % BIONIC_LOOT_POOL.length];
    const techBook = SPACER_BOOKS[mixRaidSeed(s, 'sbook') % SPACER_BOOKS.length];
    lootCaches.push(
      buildCache('cache-spacer-bionic', 'bionic_vault', 'Bionic Lab Vault', 20, 5, {
        bionics: wealthTier >= 3 ? [bionic1, bionic2] : [bionic1],
        component: 4 + wealthTier * 2,
        medicine: 3 + wealthTier,
      }),
      buildCache('cache-spacer-armory', 'armory_weapons', 'Charge-Rifle Armory', 20, 12, {
        weapons: wealthTier >= 3 ? ['charge_rifle', 'rifle'] : ['charge_rifle'],
        steel: 24 + wealthTier * 6,
      }),
      buildCache('cache-spacer-treasury', 'treasury_silver', 'Corporate Credit Vault', 19, 8, {
        silver: 180 + wealthTier * 95 + raidIntRange(s, 0, 50, 'ssilv'),
        component: 2 + wealthTier,
      }),
      buildCache('cache-spacer-library', 'library_books', 'Orbital Datacore Archive', 15, 4, {
        books: [techBook],
        component: 2,
      }),
      buildCache('cache-spacer-prison', 'prisoner_cage', 'Cryo Detention Cell', 15, 13, {
        captives: [makeCaptive(s, 'scap1', 'cap-s')],
      })
    );

    // Shield-Belt Mercenaries & Citadel Commander
    const extraCount = defenseRating >= 65 ? 2 : defenseRating >= 45 ? 1 : 0;
    const slots: Array<{
      x: number;
      y: number;
      role: string;
      weapon: RaidWeaponId;
      hp: number;
      armor: number;
      shield: number;
      shoot: number;
      melee: number;
      commander?: boolean;
    }> = [
      { x: 13, y: 7, role: 'Shield-Belt Merc', weapon: 'charge_rifle', hp: 108, armor: 42, shield: 45, shoot: 11, melee: 8 },
      { x: 13, y: 10, role: 'Shield-Belt Merc', weapon: 'rifle', hp: 105, armor: 40, shield: 40, shoot: 10, melee: 8 },
      { x: 16, y: 6, role: 'Lab Security Merc', weapon: 'charge_rifle', hp: 108, armor: 42, shield: 45, shoot: 11, melee: 7 },
      { x: 16, y: 11, role: 'Armory Guard Merc', weapon: 'rifle', hp: 106, armor: 40, shield: 40, shoot: 10, melee: 8 },
      {
        x: 18,
        y: 8,
        role: 'Citadel Commander',
        weapon: 'charge_rifle',
        hp: 126,
        armor: 48,
        shield: 60,
        shoot: 13,
        melee: 10,
        commander: true,
      },
      { x: 14, y: 4, role: 'Shield-Belt Vanguard', weapon: 'charge_rifle', hp: 110, armor: 44, shield: 50, shoot: 12, melee: 9 },
      { x: 14, y: 13, role: 'Shield-Belt Vanguard', weapon: 'rifle', hp: 108, armor: 42, shield: 45, shoot: 11, melee: 9 },
    ];
    const defenderTotal = Math.min(slots.length, 5 + extraCount);
    for (let i = 0; i < defenderTotal; i++) {
      const sl = slots[i];
      defenders.push(
        makeDefender(`def-s-${i + 1}`, SPACER_NAMES[i % SPACER_NAMES.length], sl.role, sl.x, sl.y, {
          hp: sl.hp,
          armorPct: sl.armor,
          shieldHp: sl.shield,
          weapon: sl.weapon,
          shootingSkill: sl.shoot,
          meleeSkill: sl.melee,
          isCommander: sl.commander,
        })
      );
    }
  } else {
    // Sacred Citadel fallback architecture (cleanly compatible with Grand World Map!)
    architectureTitle = 'Sacred Sanctuary Citadel';
    const blank = makeBlankGrid(width, height, 'grass');
    terrainRows = blank.terrainRows;
    structureRows = blank.structureRows;
    fillTerrainRect(terrainRows, 0, 8, 9, 9, 'dirt');
    fillTerrainRect(terrainRows, 9, 2, 22, 15, 'stone_floor');
    drawWallRect(structureRows, 9, 2, 22, 15, 'stone_wall');
    setAssaultStructureAt(structureRows, 9, 8, 'gate');
    setAssaultStructureAt(structureRows, 9, 9, 'gate');
    const fy = flankSide === 'N' ? 2 : 15;
    flankEntry = { x: 12, y: fy, side: flankSide };
    setAssaultStructureAt(structureRows, 12, fy, 'wood_wall');
    setAssaultStructureAt(structureRows, 6, 7, 'pillar');
    setAssaultStructureAt(structureRows, 6, 10, 'pillar');
    setAssaultStructureAt(structureRows, 11, 7, 'sandbag');
    setAssaultStructureAt(structureRows, 11, 10, 'sandbag');

    const b1 = SACRED_BOOKS[mixRaidSeed(s, 'sacb1') % SACRED_BOOKS.length];
    const b2 = SACRED_BOOKS[(mixRaidSeed(s, 'sacb1') + 1) % SACRED_BOOKS.length];
    lootCaches.push(
      buildCache('cache-sacred-library', 'library_books', 'Great Sanctuary Library', 19, 6, {
        books: [b1, b2],
        silver: 40,
      }),
      buildCache('cache-sacred-treasury', 'treasury_silver', 'Relic Tithe Vault', 19, 11, {
        silver: 130 + wealthTier * 75,
      }),
      buildCache('cache-sacred-supplies', 'supply_crates', 'Monastery Apothecary', 14, 8, {
        medicine: 6 + wealthTier * 2,
        meal: 8 + wealthTier * 2,
      })
    );

    const slots: Array<{ x: number; y: number; role: string; weapon: RaidWeaponId; hp: number; armor: number; commander?: boolean }> = [
      { x: 10, y: 8, role: 'Sanctuary Templar', weapon: 'spear', hp: 106, armor: 38 },
      { x: 11, y: 7, role: 'Sanctuary Crossbowman', weapon: 'crossbow', hp: 92, armor: 26 },
      { x: 11, y: 10, role: 'Sanctuary Crossbowman', weapon: 'crossbow', hp: 92, armor: 26 },
      { x: 15, y: 8, role: 'Sanctuary Warden', weapon: 'sword', hp: 114, armor: 42 },
      { x: 18, y: 8, role: 'Citadel Prelate', weapon: 'mace', hp: 120, armor: 40, commander: true },
    ];
    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i];
      defenders.push(
        makeDefender(`def-c-${i + 1}`, SACRED_NAMES[i % SACRED_NAMES.length], sl.role, sl.x, sl.y, {
          hp: sl.hp,
          armorPct: sl.armor,
          weapon: sl.weapon,
          shootingSkill: 9,
          meleeSkill: 10,
          isCommander: sl.commander,
        })
      );
    }
  }

  return {
    width,
    height,
    seed: normalizedSeed,
    archetype: targetSettlement.archetype,
    architectureTitle,
    settlementId: targetSettlement.id,
    settlementName: targetSettlement.name,
    factionId: targetSettlement.factionId,
    factionName: targetSettlement.factionName,
    defenseRating,
    wealthTier,
    terrainRows,
    structureRows,
    structureHp: {},
    breachedCount: 0,
    mainGate,
    flankEntry,
    extractionZone,
    lootCaches,
    defenders,
    turrets,
  };
}

// ============================================================================
// 3. Tactical Assault State Construction, Strategy Orders & Manual Commands
// ============================================================================

function appendLog(assault: TacticalAssaultState, message: string): void {
  assault.log.push(message);
  if (assault.log.length > MAX_ASSAULT_LOG_ENTRIES) {
    assault.log.splice(0, assault.log.length - MAX_ASSAULT_LOG_ENTRIES);
  }
}

export function createTacticalAssaultState(
  party: OffensiveRaidParty,
  initialStrategy: AssaultStrategy = 'frontal_assault'
): TacticalAssaultState {
  const generated = generateTacticalAssaultMap(party.targetSettlement, party.seed);
  const { lootCaches, defenders, turrets, ...grid } = generated;

  // Deploy attackers cleanly on walkable western staging tiles (x = 1..2)
  const spawnCandidates: Array<[number, number]> = [
    [1, 8],
    [1, 9],
    [2, 7],
    [2, 10],
    [1, 6],
    [1, 11],
    [2, 5],
    [2, 12],
  ];
  const attackers: AssaultUnit[] = party.members.map((m, idx) => {
    const [sx, sy] = spawnCandidates[idx % spawnCandidates.length];
    return {
      id: m.id,
      name: m.name,
      side: 'attacker',
      roleLabel: 'Strike Raider',
      isCommander: idx === 0,
      x: sx,
      y: sy,
      hp: m.hp,
      maxHp: m.maxHp,
      shieldHp: m.shieldHp,
      maxShieldHp: m.maxShieldHp,
      armorPct: m.armorPct,
      weapon: m.weapon,
      shootingSkill: m.shootingSkill,
      meleeSkill: m.meleeSkill,
      medicalSkill: m.medicalSkill,
      cooldown: 0.25,
      suppression: 0,
      downed: false,
      dead: false,
      injuries: [],
    };
  });

  const assault: TacticalAssaultState = {
    id: party.id,
    seed: generated.seed,
    status: 'active',
    elapsedSec: 0,
    tickCount: 0,
    strategy: initialStrategy,
    manualOrder: null,
    readyToExtract: false,
    extracted: false,
    travelMode: party.travelMode,
    targetGoodwillBefore: party.targetSettlement.goodwill ?? 0,
    departedDay: party.departedDay,
    arrivalDay: party.arrivalDay,
    provisionsCarried: { ...party.provisionsCarried },
    maxCarryKg: party.maxCarryKg,
    carriedWeightKg: 0,
    carriedLoot: createEmptyLootBundle(),
    map: grid,
    lootCaches,
    attackers,
    defenders,
    turrets,
    log: [],
  };

  appendLog(
    assault,
    `Strike force (${attackers.length}) arrived at ${grid.settlementName} (${grid.architectureTitle}).`
  );
  return assault;
}

export function setAssaultStrategy(
  assault: TacticalAssaultState,
  strategy: AssaultStrategy
): { ok: boolean; previousStrategy: AssaultStrategy; strategy: AssaultStrategy; message: string } {
  const previousStrategy = assault.strategy;
  if (!(ASSAULT_STRATEGIES as readonly string[]).includes(strategy)) {
    return {
      ok: false,
      previousStrategy,
      strategy: previousStrategy,
      message: `Unknown assault strategy: ${String(strategy)}`,
    };
  }
  assault.strategy = strategy;
  // Clear stale manual order when switching to emergency retreat so squad immediately pulls out
  if (strategy === 'emergency_retreat') {
    assault.manualOrder = null;
  }
  const labels: Record<AssaultStrategy, string> = {
    frontal_assault: 'Frontal Assault',
    flank_breach: 'Flank Breach',
    suppressive_cover: 'Suppressive Cover',
    loot_and_extract: 'Loot and Extract',
    emergency_retreat: 'Emergency Retreat',
  };
  const msg = `Strategy order changed to ${labels[strategy]}.`;
  appendLog(assault, msg);
  return { ok: true, previousStrategy, strategy, message: msg };
}

export function commandSquadMoveOrTarget(
  assault: TacticalAssaultState,
  tx: number,
  ty: number,
  pawnIds?: string[]
): { ok: boolean; order: AssaultManualOrder | null; message: string } {
  const gx = Math.round(tx);
  const gy = Math.round(ty);
  if (gx < 0 || gy < 0 || gx >= assault.map.width || gy >= assault.map.height) {
    return { ok: false, order: null, message: 'Target tile is outside the tactical map bounds.' };
  }

  const makeFocusDefender = (d: AssaultUnit) => {
    const order: AssaultManualOrder = {
      kind: 'focus_target',
      x: Math.round(d.x),
      y: Math.round(d.y),
      targetId: d.id,
      pawnIds: pawnIds ? [...pawnIds] : undefined,
      issuedAtSec: assault.elapsedSec,
    };
    assault.manualOrder = order;
    const message = `Squad ordered to focus fire on ${d.name}.`;
    appendLog(assault, message);
    return { ok: true, order, message };
  };

  const makeFocusTurret = (t: AssaultTurret) => {
    const order: AssaultManualOrder = {
      kind: 'focus_target',
      x: t.x,
      y: t.y,
      targetId: t.id,
      pawnIds: pawnIds ? [...pawnIds] : undefined,
      issuedAtSec: assault.elapsedSec,
    };
    assault.manualOrder = order;
    const message = `Squad ordered to destroy ${t.label}.`;
    appendLog(assault, message);
    return { ok: true, order, message };
  };

  const makeLootCache = (c: AssaultLootCache) => {
    const order: AssaultManualOrder = {
      kind: 'loot_cache',
      x: c.x,
      y: c.y,
      targetId: c.id,
      pawnIds: pawnIds ? [...pawnIds] : undefined,
      issuedAtSec: assault.elapsedSec,
    };
    assault.manualOrder = order;
    const message = `Squad ordered to raid ${c.label}.`;
    appendLog(assault, message);
    return { ok: true, order, message };
  };

  // 1. Exact tile matches first (prevents adjacent defender from hijacking a direct barrel/wall/cache tap!)
  const exactDefender = assault.defenders.find(
    (d) => !d.dead && !d.downed && dist(d.x, d.y, gx, gy) <= 0.65
  );
  if (exactDefender) return makeFocusDefender(exactDefender);

  const exactTurret = assault.turrets.find((t) => !t.destroyed && t.x === gx && t.y === gy);
  if (exactTurret) return makeFocusTurret(exactTurret);

  const exactCache = assault.lootCaches.find((c) => !c.looted && c.x === gx && c.y === gy);
  if (exactCache) return makeLootCache(exactCache);

  // 2. Exact breachable wall / gate / chemfuel barrel on tapped tile
  if (isAssaultTileBreachable(assault.map, gx, gy)) {
    const order: AssaultManualOrder = {
      kind: 'breach_tile',
      x: gx,
      y: gy,
      pawnIds: pawnIds ? [...pawnIds] : undefined,
      issuedAtSec: assault.elapsedSec,
    };
    assault.manualOrder = order;
    const message = `Squad ordered to breach structure at (${gx}, ${gy}).`;
    appendLog(assault, message);
    return { ok: true, order, message };
  }

  // 3. Fuzzy mobile-friendly proximity tap for nearby defender / turret / cache
  const nearDefender = assault.defenders.find(
    (d) => !d.dead && !d.downed && dist(d.x, d.y, gx, gy) <= 1.2
  );
  if (nearDefender) return makeFocusDefender(nearDefender);

  const nearTurret = assault.turrets.find(
    (t) => !t.destroyed && dist(t.x, t.y, gx, gy) <= 1.2
  );
  if (nearTurret) return makeFocusTurret(nearTurret);

  const nearCache = assault.lootCaches.find(
    (c) => !c.looted && dist(c.x, c.y, gx, gy) <= 1.2
  );
  if (nearCache) return makeLootCache(nearCache);

  // 5. Extraction edge move or regular tactical move
  let destX = gx;
  let destY = gy;
  if (!isAssaultTileWalkable(assault.map, destX, destY)) {
    const snapped = findNearestWalkableTile(assault.map, gx, gy, 2);
    if (!snapped) {
      return { ok: false, order: null, message: 'Target tile is impassable terrain.' };
    }
    destX = snapped.x;
    destY = snapped.y;
  }

  const isExtractEdge = destX <= assault.map.extractionZone.maxX;
  const order: AssaultManualOrder = {
    kind: isExtractEdge ? 'extract_move' : 'move_to',
    x: destX,
    y: destY,
    pawnIds: pawnIds ? [...pawnIds] : undefined,
    issuedAtSec: assault.elapsedSec,
  };
  assault.manualOrder = order;
  const message = isExtractEdge
    ? `Squad ordered to fall back to extraction zone (${destX}, ${destY}).`
    : `Squad ordered to reposition to (${destX}, ${destY}).`;
  appendLog(assault, message);
  return { ok: true, order, message };
}

export function recommendAssaultStrategy(
  assault: TacticalAssaultState
): { strategy: AssaultStrategy; reason: string } {
  const conscious = assault.attackers.filter((a) => !a.dead && !a.downed);
  const total = Math.max(1, assault.attackers.length);
  const avgHpRatio =
    conscious.reduce((s, a) => s + a.hp / Math.max(1, a.maxHp), 0) / Math.max(1, conscious.length);
  const activeTurrets = assault.turrets.filter((t) => !t.destroyed).length;
  const activeDefenders = assault.defenders.filter((d) => !d.dead && !d.downed).length;
  const unlootedCaches = assault.lootCaches.filter((c) => !c.looted).length;
  const packRatio = assault.maxCarryKg > 0 ? assault.carriedWeightKg / assault.maxCarryKg : 1;

  if (conscious.length === 0 || (conscious.length <= total * 0.5 && avgHpRatio < 0.52)) {
    return {
      strategy: 'emergency_retreat',
      reason: 'Heavy squad casualties — extract survivors and secured loot immediately.',
    };
  }
  if (packRatio >= 0.88 || (unlootedCaches === 0 && activeDefenders === 0 && activeTurrets === 0)) {
    return {
      strategy: 'loot_and_extract',
      reason: 'Packs near capacity or vaults secured — sweep remaining valuables and extract.',
    };
  }
  if (activeTurrets >= 2 && assault.map.breachedCount === 0) {
    return {
      strategy: 'flank_breach',
      reason: 'Heavy turret killbox guards the front gate — breach through the flank.',
    };
  }
  if (assault.map.archetype === 'outlaw_syndicate' && activeDefenders >= 3) {
    return {
      strategy: 'suppressive_cover',
      reason: 'Entrenched ranged skirmishers ahead — hold cover and suppress enemy trenches.',
    };
  }
  if (activeDefenders <= 2 && activeTurrets === 0 && unlootedCaches > 0) {
    return {
      strategy: 'loot_and_extract',
      reason: 'Enemy resistance broken — seize target vaults and prepare extraction.',
    };
  }
  return {
    strategy: 'frontal_assault',
    reason: 'Strike force holds strong cohesion — press the breach directly.',
  };
}

// ============================================================================
// 4. Breach-Aware Pathfinding & Tactical Simulation (`stepTacticalAssaultMap`)
// ============================================================================

function findNearestWalkableTile(
  grid: TacticalAssaultGrid,
  cx: number,
  cy: number,
  maxRadius: number
): { x: number; y: number } | null {
  for (let r = 0; r <= maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (isAssaultTileWalkable(grid, nx, ny)) return { x: nx, y: ny };
      }
    }
  }
  return null;
}

/**
 * Compact Dijkstra next-step solver on the 24x18 grid that can route around walls
 * or intentionally path through breachable gates/walls when an objective lies inside.
 */
function findNextStepToward(
  grid: TacticalAssaultGrid,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  allowBreaching: boolean,
  preferFlank: boolean
): { x: number; y: number; requiresBreach: boolean } | null {
  const sx = clamp(Math.round(startX), 0, grid.width - 1);
  const sy = clamp(Math.round(startY), 0, grid.height - 1);
  const gx = clamp(Math.round(goalX), 0, grid.width - 1);
  const gy = clamp(Math.round(goalY), 0, grid.height - 1);
  if (sx === gx && sy === gy) return null;

  const total = grid.width * grid.height;
  const cost = new Float32Array(total);
  const parent = new Int16Array(total);
  const visited = new Uint8Array(total);
  cost.fill(1e9);
  parent.fill(-1);

  const startIdx = sy * grid.width + sx;
  const goalIdx = gy * grid.width + gx;
  cost[startIdx] = 0;

  const open: number[] = [startIdx];
  const dirs: Array<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (open.length > 0) {
    let bestPos = 0;
    let bestCost = cost[open[0]];
    for (let i = 1; i < open.length; i++) {
      if (cost[open[i]] < bestCost) {
        bestCost = cost[open[i]];
        bestPos = i;
      }
    }
    const cur = open[bestPos];
    open.splice(bestPos, 1);
    if (visited[cur]) continue;
    visited[cur] = 1;
    if (cur === goalIdx) break;

    const cx = cur % grid.width;
    const cy = Math.floor(cur / grid.width);

    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= grid.width || ny >= grid.height) continue;
      const nIdx = ny * grid.width + nx;
      if (visited[nIdx]) continue;

      const terrain = getAssaultTerrainAt(grid, nx, ny);
      if (terrain === 'water' || terrain === 'rock') continue;

      const struct = getAssaultStructureAt(grid, nx, ny);
      let stepCost = 1.0;

      if (struct === 'none' || struct === 'turret_pad') {
        stepCost = 1.0;
      } else if (struct === 'door' || struct === 'sandbag' || struct === 'breach_rubble') {
        stepCost = 1.25;
      } else if (struct === 'pillar') {
        continue;
      } else if (allowBreaching && isAssaultTileBreachable(grid, nx, ny)) {
        const nearFlank = dist(nx, ny, grid.flankEntry.x, grid.flankEntry.y) <= 1.5;
        if (struct === 'gate') {
          stepCost = preferFlank ? (nearFlank ? 4.5 : 16.0) : 7.0;
        } else if (struct === 'wood_wall') {
          stepCost = preferFlank && nearFlank ? 4.0 : 12.0;
        } else if (struct === 'stone_wall') {
          stepCost = preferFlank && nearFlank ? 6.0 : 18.0;
        } else if (struct === 'steel_wall') {
          stepCost = preferFlank && nearFlank ? 7.0 : 24.0;
        } else if (struct === 'chemfuel_barrel') {
          stepCost = 9.0;
        }
      } else {
        continue;
      }

      // Encourage flank_breach units to steer toward flank corridor before swinging inward
      if (preferFlank && nx < grid.flankEntry.x) {
        const dyFlank = Math.abs(ny - grid.flankEntry.y);
        stepCost += dyFlank * 0.08;
      }

      const nextCost = bestCost + stepCost;
      if (nextCost < cost[nIdx]) {
        cost[nIdx] = nextCost;
        parent[nIdx] = cur;
        open.push(nIdx);
      }
    }
  }

  if (parent[goalIdx] === -1) return null;

  // Walk back from goal to the first step after start
  let curr = goalIdx;
  let prev = parent[curr];
  while (prev !== -1 && prev !== startIdx) {
    curr = prev;
    prev = parent[curr];
  }
  const fx = curr % grid.width;
  const fy = Math.floor(curr / grid.width);
  return {
    x: fx,
    y: fy,
    requiresBreach: !isAssaultTileWalkable(grid, fx, fy) && isAssaultTileBreachable(grid, fx, fy),
  };
}

function findBestCoverTile(
  grid: TacticalAssaultGrid,
  unitX: number,
  unitY: number,
  threatX: number,
  threatY: number,
  weaponRange: number,
  searchRadius: number
): { x: number; y: number; coverPct: number } | null {
  const ux = Math.round(unitX);
  const uy = Math.round(unitY);
  let best: { x: number; y: number; coverPct: number; score: number } | null = null;

  for (let dy = -searchRadius; dy <= searchRadius; dy++) {
    for (let dx = -searchRadius; dx <= searchRadius; dx++) {
      const cx = ux + dx;
      const cy = uy + dy;
      if (!isAssaultTileWalkable(grid, cx, cy)) continue;
      const dThreat = dist(cx, cy, threatX, threatY);
      if (dThreat > weaponRange + 2.5 || dThreat < 1.2) continue;
      const cov = computeAssaultDirectionalCoverPct(grid, cx, cy, threatX, threatY);
      if (cov < 55) continue;
      const los = hasAssaultLineOfSight(grid, cx, cy, threatX, threatY);
      const dMove = dist(unitX, unitY, cx, cy);
      const stayBonus = cx === ux && cy === uy && los ? 18 : 0;
      const score =
        cov + (los ? 35 : -25) + stayBonus - dMove * 6 - Math.max(0, dThreat - weaponRange) * 8;
      if (!best || score > best.score) {
        best = { x: cx, y: cy, coverPct: cov, score };
      }
    }
  }

  return best ? { x: best.x, y: best.y, coverPct: best.coverPct } : null;
}

const BODY_PARTS: readonly AssaultBodyPart[] = [
  'torso',
  'torso',
  'left_arm',
  'right_arm',
  'left_leg',
  'right_leg',
  'head',
];

function applyDamageToAssaultUnit(
  assault: TacticalAssaultState,
  target: AssaultUnit,
  rawDamage: number,
  armorPen: number,
  isRanged: boolean,
  sourceLabel: string,
  salt: string
): { damageApplied: number; absorbedByShield: number; newlyDowned: boolean; newlyDead: boolean } {
  if (target.dead) {
    return { damageApplied: 0, absorbedByShield: 0, newlyDowned: false, newlyDead: false };
  }

  let remaining = Math.max(1, rawDamage);
  let absorbedByShield = 0;

  // Spacer shield belt absorbs ranged fire first; melee bypasses shield belts
  if (isRanged && target.shieldHp > 0) {
    absorbedByShield = Math.min(target.shieldHp, remaining);
    target.shieldHp = round1(Math.max(0, target.shieldHp - absorbedByShield));
    remaining = Math.max(0, remaining - absorbedByShield);
    if (remaining <= 0) {
      return { damageApplied: 0, absorbedByShield, newlyDowned: false, newlyDead: false };
    }
  }

  const effectiveArmor = clamp(target.armorPct * (1 - clamp(armorPen, 0, 0.85)), 0, 75);
  const damageApplied = Math.max(2, Math.round(remaining * (1 - effectiveArmor / 100)));

  const wasDowned = target.downed;
  target.hp = round1(Math.max(0, target.hp - damageApplied));

  // Record authentic body-part injury (capped at 4 compact entries per unit)
  const part = BODY_PARTS[mixRaidSeed(assault.seed, `${salt}:part`) % BODY_PARTS.length];
  const severity: AssaultInjurySeverity =
    damageApplied >= 18 || part === 'head'
      ? 'critical'
      : damageApplied >= 10
        ? 'wounded'
        : 'bruised';
  const bleedRate = severity === 'critical' ? 0.45 : severity === 'wounded' ? 0.2 : 0.05;

  const existing = target.injuries.find((inj) => inj.part === part);
  if (existing) {
    if (severity === 'critical' || (severity === 'wounded' && existing.severity === 'bruised')) {
      existing.severity = severity;
    }
    existing.bleedRate = round2(Math.min(0.9, existing.bleedRate + bleedRate * 0.6));
    existing.treated = false;
  } else if (target.injuries.length < 4) {
    target.injuries.push({ part, severity, bleedRate, treated: false });
  }

  let newlyDowned = false;
  let newlyDead = false;
  if (target.hp <= 0) {
    target.dead = true;
    target.downed = true;
    newlyDead = true;
    appendLog(assault, `${target.name} was killed by ${sourceLabel}.`);
  } else if (target.hp <= 15 && !wasDowned) {
    target.downed = true;
    newlyDowned = true;
    appendLog(assault, `${target.name} was downed by ${sourceLabel}.`);
  }

  return { damageApplied, absorbedByShield, newlyDowned, newlyDead };
}

function detonateAtTile(
  assault: TacticalAssaultState,
  cx: number,
  cy: number,
  radius: number,
  blastDamage: number,
  sourceLabel: string,
  salt: string
): void {
  const allUnits = [...assault.attackers, ...assault.defenders];
  for (const unit of allUnits) {
    if (unit.dead) continue;
    const d = dist(unit.x, unit.y, cx, cy);
    if (d <= radius) {
      const falloff = Math.max(0.45, 1 - d / (radius + 1));
      applyDamageToAssaultUnit(
        assault,
        unit,
        Math.round(blastDamage * falloff),
        0.35,
        false,
        sourceLabel,
        `${salt}:${unit.id}`
      );
      unit.suppression = clamp(unit.suppression + 30, 0, 100);
    }
  }
}

function damageStructureTile(
  assault: TacticalAssaultState,
  tx: number,
  ty: number,
  damage: number,
  attackerName: string,
  salt: string
): { breached: boolean; barrelDetonated: boolean } {
  const struct = getAssaultStructureAt(assault.map, tx, ty);
  const maxHp = getStructureMaxHp(struct);
  if (maxHp <= 0) return { breached: false, barrelDetonated: false };

  const key = tileKey(tx, ty);
  const curHp = assault.map.structureHp[key] !== undefined ? assault.map.structureHp[key] : maxHp;
  const nextHp = Math.max(0, Math.round(curHp - damage));

  if (nextHp <= 0) {
    delete assault.map.structureHp[key];
    setAssaultStructureAt(assault.map.structureRows, tx, ty, 'breach_rubble');
    assault.map.breachedCount += 1;

    if (struct === 'chemfuel_barrel') {
      appendLog(assault, `${attackerName} detonated a Chemfuel Barrel at (${tx}, ${ty})!`);
      detonateAtTile(assault, tx, ty, 2.3, 34, 'Chemfuel Barrel Explosion', salt);
      return { breached: true, barrelDetonated: true };
    }

    const label =
      struct === 'gate'
        ? 'gate'
        : struct === 'steel_wall'
          ? 'steel wall'
          : struct === 'stone_wall'
            ? 'stone wall'
            : 'timber wall';
    appendLog(assault, `${attackerName} breached the ${label} at (${tx}, ${ty})!`);
    return { breached: true, barrelDetonated: false };
  }

  assault.map.structureHp[key] = nextHp;
  return { breached: false, barrelDetonated: false };
}

/**
 * Transfers physical loot from a cache into `assault.carriedLoot` strictly respecting
 * `assault.maxCarryKg` and guaranteeing ZERO double-loot.
 */
function lootCacheIntoCarried(
  assault: TacticalAssaultState,
  cache: AssaultLootCache,
  looter: AssaultUnit
): boolean {
  if (cache.looted) return false;

  const remainingCap = round2(Math.max(0, assault.maxCarryKg - assault.carriedWeightKg));
  const hasCaptives = cache.contents.captives.length > 0;

  if (remainingCap <= 0 && !hasCaptives) {
    return false;
  }

  let budgetKg = remainingCap;
  let tookAnything = false;

  // 1. Free captives first (0 kg — liberated captives march alongside the strike force!)
  if (cache.contents.captives.length > 0) {
    for (const cap of cache.contents.captives) {
      assault.carriedLoot.captives.push({ ...cap });
    }
    cache.contents.captives = [];
    tookAnything = true;
  }

  // 2. High-value discrete items: Bionics -> Books -> Weapons
  const remainingBionics: string[] = [];
  for (const item of cache.contents.bionics) {
    if (budgetKg + 1e-6 >= LOOT_WEIGHT_KG.bionic) {
      assault.carriedLoot.bionics.push(item);
      budgetKg = round2(budgetKg - LOOT_WEIGHT_KG.bionic);
      tookAnything = true;
    } else {
      remainingBionics.push(item);
    }
  }
  cache.contents.bionics = remainingBionics;

  const remainingBooks: string[] = [];
  for (const book of cache.contents.books) {
    if (budgetKg + 1e-6 >= LOOT_WEIGHT_KG.book) {
      assault.carriedLoot.books.push(book);
      budgetKg = round2(budgetKg - LOOT_WEIGHT_KG.book);
      tookAnything = true;
    } else {
      remainingBooks.push(book);
    }
  }
  cache.contents.books = remainingBooks;

  const remainingWeapons: RaidWeaponId[] = [];
  for (const w of cache.contents.weapons) {
    if (budgetKg + 1e-6 >= LOOT_WEIGHT_KG.weapon) {
      assault.carriedLoot.weapons.push(w);
      budgetKg = round2(budgetKg - LOOT_WEIGHT_KG.weapon);
      tookAnything = true;
    } else {
      remainingWeapons.push(w);
    }
  }
  cache.contents.weapons = remainingWeapons;

  // 3. Stackable resources prioritized by value density
  const stackOrder: Array<
    keyof Pick<
      AssaultLootBundle,
      'silver' | 'component' | 'medicine' | 'chemfuel' | 'meal' | 'steel' | 'wood' | 'stone'
    >
  > = ['silver', 'component', 'medicine', 'chemfuel', 'meal', 'steel', 'wood', 'stone'];

  for (const key of stackOrder) {
    const avail = cache.contents[key];
    if (avail <= 0) continue;
    const unitWeight = LOOT_WEIGHT_KG[key];
    const maxUnits = Math.floor((budgetKg + 1e-6) / unitWeight);
    const taken = Math.min(avail, Math.max(0, maxUnits));
    if (taken > 0) {
      assault.carriedLoot[key] += taken;
      cache.contents[key] -= taken;
      budgetKg = round2(Math.max(0, budgetKg - taken * unitWeight));
      tookAnything = true;
    }
  }

  if (!tookAnything) {
    return false;
  }

  const leftBehindKg = computeLootBundleWeightKg(cache.contents);
  cache.weightKg = leftBehindKg;
  if (leftBehindKg > 0) {
    cache.partialLeftBehindKg = leftBehindKg;
  }
  cache.looted = true;
  cache.lootedByPawnId = looter.id;
  assault.carriedWeightKg = computeLootBundleWeightKg(assault.carriedLoot);

  appendLog(
    assault,
    leftBehindKg > 0
      ? `${looter.name} looted ${cache.label} (packs full; ${leftBehindKg} kg left behind).`
      : `${looter.name} secured all valuables from ${cache.label}.`
  );
  return true;
}

function getUnitMoveSpeed(unit: AssaultUnit, strategy: AssaultStrategy): number {
  let base = unit.side === 'attacker' ? 2.65 : 2.15;
  if (unit.side === 'attacker') {
    if (strategy === 'frontal_assault') base *= 1.12;
    else if (strategy === 'emergency_retreat') base *= 1.25;
    else if (strategy === 'suppressive_cover') base *= 0.92;
  }
  const hasLegInjury = unit.injuries.some(
    (inj) => (inj.part === 'left_leg' || inj.part === 'right_leg') && !inj.treated
  );
  if (hasLegInjury) base *= 0.72;
  if (unit.suppression >= 35) base *= 0.78;
  return base;
}

function getUnitAccuracyModifier(unit: AssaultUnit, strategy: AssaultStrategy): number {
  let mod = 0;
  if (unit.side === 'attacker' && strategy === 'suppressive_cover') mod += 0.08;
  const hasArmInjury = unit.injuries.some(
    (inj) => (inj.part === 'left_arm' || inj.part === 'right_arm') && !inj.treated
  );
  if (hasArmInjury) mod -= 0.1;
  mod -= (unit.suppression / 100) * 0.22;
  return mod;
}

function moveUnitAlongStep(
  unit: AssaultUnit,
  targetX: number,
  targetY: number,
  speed: number,
  dt: number
): void {
  const dx = targetX - unit.x;
  const dy = targetY - unit.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.02) return;
  const step = Math.min(d, speed * dt);
  unit.x = round2(unit.x + (dx / d) * step);
  unit.y = round2(unit.y + (dy / d) * step);
}

export function stepTacticalAssaultMap(
  assault: TacticalAssaultState,
  dtSeconds: number
): AssaultStepSummary {
  const summary: AssaultStepSummary = {
    elapsedSec: assault.elapsedSec,
    status: assault.status,
    shotsFired: 0,
    hitsLanded: 0,
    breachesCompleted: 0,
    cachesLooted: 0,
    turretsDestroyed: 0,
    barrelsDetonated: 0,
    attackersDownedOrDead: 0,
    defendersDownedOrDead: 0,
    readyToExtract: assault.readyToExtract,
  };

  if (assault.extracted || assault.status === 'extracted' || assault.status === 'wiped_out') {
    return summary;
  }

  const totalDt = clamp(dtSeconds, 0, 120);
  if (totalDt <= 0) return summary;

  // Sub-step in 0.5s increments for crisp deterministic movement, cover & combat
  const subStepSize = 0.5;
  const steps = Math.max(1, Math.ceil(totalDt / subStepSize));
  const dt = totalDt / steps;

  for (let sIdx = 0; sIdx < steps; sIdx++) {
    assault.tickCount += 1;
    assault.elapsedSec = round1(assault.elapsedSec + dt);

    const activeAttackers = assault.attackers.filter((a) => !a.dead && !a.downed);
    const activeDefenders = assault.defenders.filter((d) => !d.dead && !d.downed);
    const activeTurrets = assault.turrets.filter((t) => !t.destroyed);

    if (activeAttackers.length === 0) {
      assault.status = 'wiped_out';
      assault.readyToExtract = false;
      appendLog(assault, 'Strike force overwhelmed — no conscious raiders remain.');
      break;
    }

    // Decay suppression & tick bleeding for all living units
    for (const unit of [...assault.attackers, ...assault.defenders]) {
      if (unit.dead) continue;
      unit.cooldown = Math.max(0, round2(unit.cooldown - dt));
      unit.suppression = Math.max(0, round1(unit.suppression - 10 * dt));

      // Real bleeding damage from untreated wounds
      let totalBleed = 0;
      for (const inj of unit.injuries) {
        if (!inj.treated) totalBleed += inj.bleedRate;
      }
      if (totalBleed > 0) {
        unit.hp = round1(Math.max(0, unit.hp - totalBleed * dt));
        if (unit.hp <= 0 && !unit.dead) {
          unit.dead = true;
          unit.downed = true;
          appendLog(assault, `${unit.name} bled out from combat wounds.`);
        } else if (unit.hp <= 15 && !unit.downed) {
          unit.downed = true;
        }
      }
    }

    for (const turret of activeTurrets) {
      turret.cooldown = Math.max(0, round2(turret.cooldown - dt));
      turret.suppression = Math.max(0, round1(turret.suppression - 12 * dt));
    }

    // Field triage: conscious medic/attacker spends real carried Medicine to stabilize bleeding comrade
    if (assault.provisionsCarried.medicine > 0) {
      const bleedingAlly = assault.attackers.find(
        (a) => !a.dead && (a.hp < a.maxHp * 0.6 || a.injuries.some((i) => !i.treated && i.bleedRate >= 0.2))
      );
      const medic = activeAttackers.find(
        (m) => m.cooldown <= 0.1 && bleedingAlly && dist(m.x, m.y, bleedingAlly.x, bleedingAlly.y) <= 2.5
      );
      if (bleedingAlly && medic && (activeDefenders.length === 0 || assault.strategy === 'suppressive_cover' || bleedingAlly.hp < 35)) {
        assault.provisionsCarried.medicine -= 1;
        for (const inj of bleedingAlly.injuries) {
          inj.treated = true;
          inj.bleedRate = 0;
        }
        bleedingAlly.hp = round1(Math.min(bleedingAlly.maxHp, bleedingAlly.hp + 22));
        if (bleedingAlly.hp > 20) bleedingAlly.downed = false;
        medic.cooldown = 1.5;
        appendLog(assault, `${medic.name} bandaged ${bleedingAlly.name} using field medicine.`);
      }
    }

    // Check if manual order is complete/expired
    if (assault.manualOrder) {
      const ord = assault.manualOrder;
      if (ord.kind === 'focus_target') {
        const dAlive = assault.defenders.some((d) => d.id === ord.targetId && !d.dead && !d.downed);
        const tAlive = assault.turrets.some((t) => t.id === ord.targetId && !t.destroyed);
        if (!dAlive && !tAlive) assault.manualOrder = null;
      } else if (ord.kind === 'loot_cache') {
        const cOpen = assault.lootCaches.some((c) => c.id === ord.targetId && !c.looted);
        if (!cOpen) assault.manualOrder = null;
      } else if (ord.kind === 'breach_tile') {
        if (!isAssaultTileBreachable(assault.map, ord.x, ord.y)) assault.manualOrder = null;
      } else if (ord.kind === 'move_to' || ord.kind === 'extract_move') {
        const allArrived = activeAttackers.every((a) => dist(a.x, a.y, ord.x, ord.y) <= 1.2);
        if (allArrived) assault.manualOrder = null;
      }
    }

    // Determine whether loot_and_extract is in extract phase
    const unlootedCaches = assault.lootCaches.filter((c) => !c.looted);
    const lootedCount = assault.lootCaches.length - unlootedCaches.length;
    const packRatio = assault.maxCarryKg > 0 ? assault.carriedWeightKg / assault.maxCarryKg : 1;
    const avgHpRatio =
      activeAttackers.reduce((sum, a) => sum + a.hp / Math.max(1, a.maxHp), 0) /
      Math.max(1, activeAttackers.length);
    const lootAndExtractReadyHome =
      assault.strategy === 'loot_and_extract' &&
      (unlootedCaches.length === 0 ||
        packRatio >= 0.85 ||
        (lootedCount >= 1 && avgHpRatio < 0.55));

    // ---- ATTACKERS TURN ----
    for (const attacker of activeAttackers) {
      if (attacker.dead || attacker.downed) continue;

      const weapon = RAID_WEAPON_STATS[attacker.weapon];
      const speed = getUnitMoveSpeed(attacker, assault.strategy);

      // 1. Physical Looting check whenever attacker reaches an unlooted cache tile!
      if (assault.strategy !== 'emergency_retreat') {
        for (const cache of assault.lootCaches) {
          if (!cache.looted && dist(attacker.x, attacker.y, cache.x, cache.y) <= 1.35) {
            if (lootCacheIntoCarried(assault, cache, attacker)) {
              summary.cachesLooted += 1;
            }
          }
        }
      }

      // 2. Determine tactical goal for this attacker
      const orderApplies =
        assault.manualOrder &&
        (!assault.manualOrder.pawnIds || assault.manualOrder.pawnIds.includes(attacker.id));

      let goalX = assault.map.mainGate.x;
      let goalY = assault.map.mainGate.y;
      let wantEngage = true;
      let preferFlank = assault.strategy === 'flank_breach';
      let directBreachTile: { x: number; y: number } | null = null;
      let focusTargetId: string | undefined;

      let nearestThreatForCover: { id: string; x: number; y: number; kind: 'defender' | 'turret' } | null = null;
      if (assault.strategy === 'emergency_retreat' || lootAndExtractReadyHome) {
        goalX = assault.map.extractionZone.maxX;
        goalY = clamp(Math.round(attacker.y), assault.map.extractionZone.minY, assault.map.extractionZone.maxY);
        wantEngage = assault.strategy !== 'emergency_retreat';
        preferFlank = false;
      } else if (orderApplies && assault.manualOrder) {
        const ord = assault.manualOrder;
        goalX = ord.x;
        goalY = ord.y;
        if (ord.kind === 'focus_target') focusTargetId = ord.targetId;
        if (ord.kind === 'breach_tile') directBreachTile = { x: ord.x, y: ord.y };
        if (ord.kind === 'extract_move') wantEngage = false;
      } else if (assault.strategy === 'loot_and_extract' && unlootedCaches.length > 0) {
        const nearestCache = [...unlootedCaches].sort(
          (a, b) => dist(attacker.x, attacker.y, a.x, a.y) - dist(attacker.x, attacker.y, b.x, b.y)
        )[0];
        goalX = nearestCache.x;
        goalY = nearestCache.y;
      } else if (assault.strategy === 'flank_breach') {
        // First push through the flank entry corridor (works for both walled castles and canyon gullies)
        const flankNeedsApproach =
          attacker.x < assault.map.flankEntry.x - 0.5 &&
          (Math.abs(attacker.y - assault.map.flankEntry.y) > 2.0 ||
            isAssaultTileBreachable(assault.map, assault.map.flankEntry.x, assault.map.flankEntry.y));
        if (flankNeedsApproach) {
          goalX = assault.map.flankEntry.x;
          goalY = assault.map.flankEntry.y;
        } else {
          const targetObj = pickPrimaryObjective(assault, attacker);
          goalX = targetObj.x;
          goalY = targetObj.y;
        }
      } else if (assault.strategy === 'suppressive_cover') {
        nearestThreatForCover = findNearestHostile(assault, attacker);
        if (nearestThreatForCover) {
          const coverSpot = findBestCoverTile(
            assault.map,
            attacker.x,
            attacker.y,
            nearestThreatForCover.x,
            nearestThreatForCover.y,
            weapon.ranged ? weapon.range : 8,
            6
          );
          if (coverSpot) {
            goalX = coverSpot.x;
            goalY = coverSpot.y;
          } else {
            goalX = nearestThreatForCover.x;
            goalY = nearestThreatForCover.y;
          }
        } else {
          const targetObj = pickPrimaryObjective(assault, attacker);
          goalX = targetObj.x;
          goalY = targetObj.y;
        }
      } else {
        // frontal_assault
        const gateStillClosed = isAssaultTileBreachable(
          assault.map,
          assault.map.mainGate.x,
          assault.map.mainGate.y
        );
        if (gateStillClosed && attacker.x < assault.map.mainGate.x) {
          goalX = assault.map.mainGate.x;
          goalY = assault.map.mainGate.y;
        } else {
          const targetObj = pickPrimaryObjective(assault, attacker);
          goalX = targetObj.x;
          goalY = targetObj.y;
        }
      }

      // 3. Fire weapon / attack enemy defender, turret, or explosive barrel if in range & LOS!
      let firedThisStep = false;
      const defensiveOnly = assault.strategy === 'emergency_retreat';
      if (attacker.cooldown <= 0 && (wantEngage || defensiveOnly)) {
        const engaged = tryAttackerFire(
          assault,
          attacker,
          weapon,
          focusTargetId,
          defensiveOnly,
          summary
        );
        if (engaged) {
          firedThisStep = true;
        }
      }

      // 4. Direct breach order if adjacent to target wall/barrel
      if (!firedThisStep && directBreachTile && attacker.cooldown <= 0) {
        const dBreach = dist(attacker.x, attacker.y, directBreachTile.x, directBreachTile.y);
        if (dBreach <= (weapon.ranged ? Math.min(weapon.range, 5.5) : 1.7)) {
          const breachDmg = Math.max(
            24,
            Math.round(
              weapon.damage *
                weapon.burstCount *
                weapon.breachBonus *
                (assault.strategy === 'flank_breach' ? 1.45 : 1.15)
            )
          );
          const res = damageStructureTile(
            assault,
            directBreachTile.x,
            directBreachTile.y,
            breachDmg,
            attacker.name,
            `ordbreach:${assault.tickCount}:${attacker.id}`
          );
          if (res.breached) summary.breachesCompleted += 1;
          if (res.barrelDetonated) summary.barrelsDetonated += 1;
          attacker.cooldown = weapon.cooldownSec;
          firedThisStep = true;
        }
      }

      // 5. Movement / breaching toward goal
      const holdInCover =
        assault.strategy === 'suppressive_cover' &&
        nearestThreatForCover !== null &&
        computeAssaultDirectionalCoverPct(
          assault.map,
          attacker.x,
          attacker.y,
          nearestThreatForCover.x,
          nearestThreatForCover.y
        ) >= 55 &&
        dist(attacker.x, attacker.y, nearestThreatForCover.x, nearestThreatForCover.y) <=
          Math.max(weapon.range, 6.5) &&
        (!weapon.ranged ||
          hasAssaultLineOfSight(
            assault.map,
            attacker.x,
            attacker.y,
            nearestThreatForCover.x,
            nearestThreatForCover.y
          ));

      if (!holdInCover && dist(attacker.x, attacker.y, goalX, goalY) > 0.45) {
        const step = findNextStepToward(
          assault.map,
          attacker.x,
          attacker.y,
          goalX,
          goalY,
          true,
          preferFlank
        );
        if (step) {
          if (step.requiresBreach) {
            if (attacker.cooldown <= 0) {
              const breachMult =
                assault.strategy === 'flank_breach'
                  ? 1.5
                  : assault.strategy === 'frontal_assault'
                    ? 1.25
                    : 1.05;
              const breachDmg = Math.max(
                22,
                Math.round(weapon.damage * weapon.burstCount * weapon.breachBonus * breachMult)
              );
              const res = damageStructureTile(
                assault,
                step.x,
                step.y,
                breachDmg,
                attacker.name,
                `breach:${assault.tickCount}:${attacker.id}`
              );
              if (res.breached) summary.breachesCompleted += 1;
              if (res.barrelDetonated) summary.barrelsDetonated += 1;
              attacker.cooldown = weapon.cooldownSec * 0.9;
            }
          } else {
            moveUnitAlongStep(attacker, step.x, step.y, speed, dt);
          }
        }
      }

      // Re-check physical looting after movement so reaching a cache triggers immediately!
      if (assault.strategy !== 'emergency_retreat') {
        for (const cache of assault.lootCaches) {
          if (!cache.looted && dist(attacker.x, attacker.y, cache.x, cache.y) <= 1.35) {
            if (lootCacheIntoCarried(assault, cache, attacker)) {
              summary.cachesLooted += 1;
            }
          }
        }
      }
    }

    // ---- DEFENDERS TURN (Real combat AI, ZERO enemy nerfs!) ----
    const liveAttackersAfter = assault.attackers.filter((a) => !a.dead && !a.downed);
    const liveDefendersNow = assault.defenders.filter((d) => !d.dead && !d.downed);

    for (const defender of liveDefendersNow) {
      if (defender.dead || defender.downed || liveAttackersAfter.length === 0) continue;
      const weapon = RAID_WEAPON_STATS[defender.weapon];
      const nearestAttacker = [...liveAttackersAfter].sort(
        (a, b) => dist(defender.x, defender.y, a.x, a.y) - dist(defender.x, defender.y, b.x, b.y)
      )[0];
      if (!nearestAttacker) continue;

      const d = dist(defender.x, defender.y, nearestAttacker.x, nearestAttacker.y);
      const hasLos = !weapon.ranged || hasAssaultLineOfSight(assault.map, defender.x, defender.y, nearestAttacker.x, nearestAttacker.y);

      if (defender.cooldown <= 0 && d <= weapon.range && hasLos) {
        const shots = weapon.burstCount;
        for (let b = 0; b < shots; b++) {
          if (nearestAttacker.dead) break;
          summary.shotsFired += 1;
          const coverPct = weapon.ranged
            ? computeAssaultDirectionalCoverPct(
                assault.map,
                nearestAttacker.x,
                nearestAttacker.y,
                defender.x,
                defender.y
              )
            : 0;
          const skill = weapon.ranged ? defender.shootingSkill : defender.meleeSkill;
          const rawAcc =
            weapon.baseAccuracy +
            skill * 0.018 +
            getUnitAccuracyModifier(defender, assault.strategy) -
            (weapon.ranged ? d * 0.015 : 0);
          const hitChance = clamp(rawAcc * (1 - coverPct / 100), 0.06, 0.94);
          const roll = raidUnitFloat(
            assault.seed,
            `dshot:${assault.tickCount}:${defender.id}:${b}`
          );
          if (roll <= hitChance) {
            summary.hitsLanded += 1;
            const res = applyDamageToAssaultUnit(
              assault,
              nearestAttacker,
              weapon.damage,
              weapon.armorPen,
              weapon.ranged,
              defender.name,
              `dhit:${assault.tickCount}:${defender.id}:${b}`
            );
            if (res.newlyDowned || res.newlyDead) summary.attackersDownedOrDead += 1;
            nearestAttacker.suppression = clamp(
              nearestAttacker.suppression + weapon.suppressionPower,
              0,
              100
            );
          } else if (weapon.ranged) {
            nearestAttacker.suppression = clamp(
              nearestAttacker.suppression + Math.round(weapon.suppressionPower * 0.35),
              0,
              100
            );
          }
        }
        defender.cooldown = weapon.cooldownSec;
      } else if (d <= 12.5) {
        // Melee defenders charge toward attackers; ranged defenders step to cover/LOS
        const moveTarget =
          weapon.ranged && d > weapon.range * 0.7
            ? findBestCoverTile(
                assault.map,
                defender.x,
                defender.y,
                nearestAttacker.x,
                nearestAttacker.y,
                weapon.range,
                3
              ) ?? { x: nearestAttacker.x, y: nearestAttacker.y }
            : { x: nearestAttacker.x, y: nearestAttacker.y };

        const step = findNextStepToward(
          assault.map,
          defender.x,
          defender.y,
          moveTarget.x,
          moveTarget.y,
          false,
          false
        );
        if (step && !step.requiresBreach) {
          moveUnitAlongStep(
            defender,
            step.x,
            step.y,
            getUnitMoveSpeed(defender, assault.strategy),
            dt
          );
        }
      }
    }

    // ---- TURRETS TURN (Autocannons, Mini-Turrets, Gatehouse Ballistas — Real threat!) ----
    const liveAttackersForTurrets = assault.attackers.filter((a) => !a.dead && !a.downed);
    for (const turret of assault.turrets) {
      if (turret.destroyed || turret.cooldown > 0 || liveAttackersForTurrets.length === 0) continue;

      const candidates = liveAttackersForTurrets
        .filter(
          (a) =>
            dist(turret.x, turret.y, a.x, a.y) <= turret.range &&
            hasAssaultLineOfSight(assault.map, turret.x, turret.y, a.x, a.y)
        )
        .sort((a, b) => dist(turret.x, turret.y, a.x, a.y) - dist(turret.x, turret.y, b.x, b.y));

      const target = candidates[0];
      if (!target) continue;

      const d = dist(turret.x, turret.y, target.x, target.y);
      const coverPct = computeAssaultDirectionalCoverPct(
        assault.map,
        target.x,
        target.y,
        turret.x,
        turret.y
      );
      const supPenalty = (turret.suppression / 100) * 0.25;
      const baseAcc = 0.72 - d * 0.014 - supPenalty;
      const hitChance = clamp(baseAcc * (1 - coverPct / 100), 0.06, 0.9);

      for (let b = 0; b < turret.burstCount; b++) {
        if (target.dead) break;
        summary.shotsFired += 1;
        const roll = raidUnitFloat(assault.seed, `tshot:${assault.tickCount}:${turret.id}:${b}`);
        if (roll <= hitChance) {
          summary.hitsLanded += 1;
          const res = applyDamageToAssaultUnit(
            assault,
            target,
            turret.damage,
            turret.armorPen,
            true,
            turret.label,
            `thit:${assault.tickCount}:${turret.id}:${b}`
          );
          if (res.newlyDowned || res.newlyDead) summary.attackersDownedOrDead += 1;
          target.suppression = clamp(target.suppression + 18, 0, 100);
        } else {
          // Suppressive fire even on near-miss
          target.suppression = clamp(target.suppression + 8, 0, 100);
        }
      }
      turret.cooldown = turret.fireIntervalSec;
    }

    // ---- STATUS & EXTRACTION READINESS CHECK ----
    const remainingAttackers = assault.attackers.filter((a) => !a.dead && !a.downed);
    const remainingDefenders = assault.defenders.filter((d) => !d.dead && !d.downed);
    const remainingTurrets = assault.turrets.filter((t) => !t.destroyed);

    if (remainingAttackers.length === 0) {
      assault.status = 'wiped_out';
      assault.readyToExtract = false;
      appendLog(assault, 'All strike raiders are down — offensive assault failed.');
      break;
    }

    if (remainingDefenders.length === 0 && remainingTurrets.length === 0) {
      if (assault.status !== 'victory_secured') {
        assault.status = 'victory_secured';
        appendLog(assault, `${assault.map.settlementName} defenses neutralized — area secured!`);
      }
      assault.readyToExtract = true;
    } else {
      const anyAtEdge = remainingAttackers.some(
        (a) => a.x <= assault.map.extractionZone.maxX + 0.5
      );
      assault.readyToExtract = anyAtEdge;
    }
  }

  summary.elapsedSec = assault.elapsedSec;
  summary.status = assault.status;
  summary.readyToExtract = assault.readyToExtract;
  return summary;
}

function findNearestHostile(
  assault: TacticalAssaultState,
  attacker: AssaultUnit
): { id: string; x: number; y: number; kind: 'defender' | 'turret' } | null {
  let best: { id: string; x: number; y: number; kind: 'defender' | 'turret'; d: number } | null = null;
  for (const d of assault.defenders) {
    if (d.dead || d.downed) continue;
    const distance = dist(attacker.x, attacker.y, d.x, d.y);
    if (!best || distance < best.d) {
      best = { id: d.id, x: d.x, y: d.y, kind: 'defender', d: distance };
    }
  }
  for (const t of assault.turrets) {
    if (t.destroyed) continue;
    const distance = dist(attacker.x, attacker.y, t.x, t.y);
    if (!best || distance < best.d) {
      best = { id: t.id, x: t.x, y: t.y, kind: 'turret', d: distance };
    }
  }
  return best ? { id: best.id, x: best.x, y: best.y, kind: best.kind } : null;
}

function pickPrimaryObjective(
  assault: TacticalAssaultState,
  attacker: AssaultUnit
): { x: number; y: number } {
  const nearestHostile = findNearestHostile(assault, attacker);
  if (nearestHostile) return { x: nearestHostile.x, y: nearestHostile.y };

  const unlooted = assault.lootCaches
    .filter((c) => !c.looted)
    .sort((a, b) => dist(attacker.x, attacker.y, a.x, a.y) - dist(attacker.x, attacker.y, b.x, b.y));
  if (unlooted.length > 0 && assault.carriedWeightKg < assault.maxCarryKg) {
    return { x: unlooted[0].x, y: unlooted[0].y };
  }

  return {
    x: assault.map.extractionZone.maxX,
    y: clamp(Math.round(attacker.y), assault.map.extractionZone.minY, assault.map.extractionZone.maxY),
  };
}

function tryAttackerFire(
  assault: TacticalAssaultState,
  attacker: AssaultUnit,
  weapon: RaidWeaponSpec,
  focusTargetId: string | undefined,
  defensiveOnly: boolean,
  summary: AssaultStepSummary
): boolean {
  const maxEngageRange = defensiveOnly ? Math.min(weapon.range, 5.5) : weapon.range;

  // Opportunistic Chemfuel Barrel shot if a defender is standing right next to one!
  if (weapon.ranged && !defensiveOnly) {
    for (let y = 0; y < assault.map.height; y++) {
      for (let x = 0; x < assault.map.width; x++) {
        if (getAssaultStructureAt(assault.map, x, y) !== 'chemfuel_barrel') continue;
        const dBarrel = dist(attacker.x, attacker.y, x, y);
        if (dBarrel > maxEngageRange || dBarrel < 2.6) continue;
        if (!hasAssaultLineOfSight(assault.map, attacker.x, attacker.y, x, y)) continue;
        const enemyNearBarrel = assault.defenders.some(
          (d) => !d.dead && !d.downed && dist(d.x, d.y, x, y) <= 2.2
        );
        if (enemyNearBarrel) {
          summary.shotsFired += 1;
          const res = damageStructureTile(
            assault,
            x,
            y,
            Math.max(45, weapon.damage * weapon.burstCount * 2),
            attacker.name,
            `barrel:${assault.tickCount}:${attacker.id}`
          );
          if (res.breached) summary.breachesCompleted += 1;
          if (res.barrelDetonated) summary.barrelsDetonated += 1;
          attacker.cooldown = weapon.cooldownSec;
          return true;
        }
      }
    }
  }

  // Pick visible enemy defender or turret in range
  type TargetChoice =
    | { kind: 'defender'; unit: AssaultUnit; d: number }
    | { kind: 'turret'; turret: AssaultTurret; d: number };

  const choices: TargetChoice[] = [];
  for (const def of assault.defenders) {
    if (def.dead || def.downed) continue;
    const d = dist(attacker.x, attacker.y, def.x, def.y);
    if (d > maxEngageRange) continue;
    if (weapon.ranged && !hasAssaultLineOfSight(assault.map, attacker.x, attacker.y, def.x, def.y)) {
      continue;
    }
    choices.push({ kind: 'defender', unit: def, d });
  }
  for (const tur of assault.turrets) {
    if (tur.destroyed) continue;
    const d = dist(attacker.x, attacker.y, tur.x, tur.y);
    if (d > maxEngageRange) continue;
    if (weapon.ranged && !hasAssaultLineOfSight(assault.map, attacker.x, attacker.y, tur.x, tur.y)) {
      continue;
    }
    choices.push({ kind: 'turret', turret: tur, d });
  }

  if (choices.length === 0) return false;

  // Respect manual focus target first, else nearest visible threat
  let picked = choices.find((c) =>
    c.kind === 'defender' ? c.unit.id === focusTargetId : c.turret.id === focusTargetId
  );
  if (!picked) {
    choices.sort((a, b) => a.d - b.d);
    picked = choices[0];
  }

  const fireRateMult = assault.strategy === 'frontal_assault' ? 0.88 : 1.0;
  const supBonus = assault.strategy === 'suppressive_cover' ? 14 : 0;

  if (picked.kind === 'defender') {
    const def = picked.unit;
    for (let b = 0; b < weapon.burstCount; b++) {
      if (def.dead) break;
      summary.shotsFired += 1;
      const coverPct = weapon.ranged
        ? computeAssaultDirectionalCoverPct(assault.map, def.x, def.y, attacker.x, attacker.y)
        : 0;
      const skill = weapon.ranged ? attacker.shootingSkill : attacker.meleeSkill;
      const rawAcc =
        weapon.baseAccuracy +
        skill * 0.018 +
        getUnitAccuracyModifier(attacker, assault.strategy) -
        (weapon.ranged ? picked.d * 0.015 : 0);
      const hitChance = clamp(rawAcc * (1 - coverPct / 100), 0.06, 0.94);
      const roll = raidUnitFloat(assault.seed, `ashot:${assault.tickCount}:${attacker.id}:${b}`);
      if (roll <= hitChance) {
        summary.hitsLanded += 1;
        const res = applyDamageToAssaultUnit(
          assault,
          def,
          weapon.damage,
          weapon.armorPen,
          weapon.ranged,
          attacker.name,
          `ahit:${assault.tickCount}:${attacker.id}:${b}`
        );
        if (res.newlyDowned || res.newlyDead) summary.defendersDownedOrDead += 1;
        def.suppression = clamp(def.suppression + weapon.suppressionPower + supBonus, 0, 100);
      } else if (weapon.ranged) {
        def.suppression = clamp(
          def.suppression + Math.round((weapon.suppressionPower + supBonus) * 0.45),
          0,
          100
        );
      }
    }
    attacker.cooldown = round2(weapon.cooldownSec * fireRateMult);
    return true;
  }

  // Firing on enemy turret
  const tur = picked.turret;
  for (let b = 0; b < weapon.burstCount; b++) {
    if (tur.destroyed) break;
    summary.shotsFired += 1;
    const skill = weapon.ranged ? attacker.shootingSkill : attacker.meleeSkill;
    const rawAcc =
      weapon.baseAccuracy +
      skill * 0.018 +
      getUnitAccuracyModifier(attacker, assault.strategy) -
      (weapon.ranged ? picked.d * 0.012 : 0);
    const hitChance = clamp(rawAcc * 0.78, 0.1, 0.92);
    const roll = raidUnitFloat(assault.seed, `atshot:${assault.tickCount}:${attacker.id}:${b}`);
    if (roll <= hitChance) {
      summary.hitsLanded += 1;
      const dmg = Math.max(4, Math.round(weapon.damage * (0.85 + weapon.armorPen * 0.6)));
      tur.hp = Math.max(0, Math.round(tur.hp - dmg));
      tur.suppression = clamp(tur.suppression + weapon.suppressionPower + supBonus, 0, 100);
      if (tur.hp <= 0) {
        tur.destroyed = true;
        summary.turretsDestroyed += 1;
        appendLog(assault, `${attacker.name} destroyed ${tur.label}!`);
        if (tur.blastRadius > 0) {
          detonateAtTile(
            assault,
            tur.x,
            tur.y,
            tur.blastRadius,
            26,
            `${tur.label} Explosion`,
            `turblast:${assault.tickCount}:${tur.id}`
          );
        }
      }
    } else if (weapon.ranged) {
      tur.suppression = clamp(tur.suppression + 10 + supBonus, 0, 100);
    }
  }
  attacker.cooldown = round2(weapon.cooldownSec * fireRateMult);
  return true;
}

// ============================================================================
// 5. Extraction & Post-Assault Resolution (`extractAssaultParty`)
// ============================================================================

export function extractAssaultParty(
  assault: TacticalAssaultState,
  options: AssaultExtractionOptions = {}
): AssaultExtractionResult {
  const emptyDiplomatic: AssaultDiplomaticImpact = {
    targetFactionId: assault.map.factionId,
    targetFactionName: assault.map.factionName,
    goodwillDelta: 0,
    warDeclared: false,
    treatyBroken: false,
    retaliationThreatDelta: 0,
    neighborGoodwillDelta: 0,
    reputationTag: 'foiled_attacker',
    chronicleLine: `No extraction occurred at ${assault.map.settlementName}.`,
  };

  if (assault.extracted || assault.status === 'extracted') {
    return {
      ok: false,
      reason: 'already_extracted',
      outcome: 'retreated',
      settlementId: assault.map.settlementId,
      settlementName: assault.map.settlementName,
      factionId: assault.map.factionId,
      factionName: assault.map.factionName,
      settlementConquered: false,
      settlementRazed: false,
      recoveredLoot: createEmptyLootBundle(),
      recoveredWeightKg: 0,
      unusedProvisionsReturned: { meal: 0, medicine: 0, chemfuel: 0 },
      survivors: [],
      casualties: [],
      captivesRecovered: [],
      defendersDefeated: 0,
      turretsDestroyed: 0,
      diplomaticImpact: emptyDiplomatic,
    };
  }

  const allDefendersNeutralized =
    assault.defenders.every((d) => d.dead || d.downed) &&
    assault.turrets.every((t) => t.destroyed);

  const consciousAttackers = assault.attackers.filter((a) => !a.dead && !a.downed);
  const edgeThreshold = assault.map.extractionZone.maxX + 1.0;
  const attackersAtEdge = consciousAttackers.filter((a) => a.x <= edgeThreshold);

  // If wiped out, settle cleanly with zero loot recovered
  if (consciousAttackers.length === 0) {
    assault.extracted = true;
    assault.status = 'wiped_out';
    const casualties = assault.attackers.map((a) => ({
      id: a.id,
      name: a.name,
      status: (a.dead ? 'dead' : 'mia_captured') as 'dead' | 'mia_captured',
      cause: a.dead ? 'Killed in tactical assault' : 'Incapacitated and captured behind enemy lines',
    }));
    const diplo: AssaultDiplomaticImpact = {
      targetFactionId: assault.map.factionId,
      targetFactionName: assault.map.factionName,
      goodwillDelta: -40,
      warDeclared: true,
      treatyBroken: assault.targetGoodwillBefore >= 25,
      retaliationThreatDelta: 22,
      neighborGoodwillDelta: -4,
      reputationTag: 'foiled_attacker',
      chronicleLine: `Offensive assault on ${assault.map.settlementName} was repelled with total loss of the strike force.`,
    };
    return {
      ok: true,
      outcome: 'wiped_out',
      settlementId: assault.map.settlementId,
      settlementName: assault.map.settlementName,
      factionId: assault.map.factionId,
      factionName: assault.map.factionName,
      settlementConquered: false,
      settlementRazed: false,
      recoveredLoot: createEmptyLootBundle(),
      recoveredWeightKg: 0,
      unusedProvisionsReturned: { meal: 0, medicine: 0, chemfuel: 0 },
      survivors: [],
      casualties,
      captivesRecovered: [],
      defendersDefeated: assault.defenders.filter((d) => d.dead || d.downed).length,
      turretsDestroyed: assault.turrets.filter((t) => t.destroyed).length,
      diplomaticImpact: diplo,
    };
  }

  // Must have secured the map OR reached extraction zone (unless forceImmediate is explicitly set)
  if (!allDefendersNeutralized && attackersAtEdge.length === 0 && !options.forceImmediate) {
    return {
      ok: false,
      reason: 'Reach the extraction zone on the west map edge or neutralize all defenders first.',
      outcome: 'partial_extraction',
      settlementId: assault.map.settlementId,
      settlementName: assault.map.settlementName,
      factionId: assault.map.factionId,
      factionName: assault.map.factionName,
      settlementConquered: false,
      settlementRazed: false,
      recoveredLoot: createEmptyLootBundle(),
      recoveredWeightKg: 0,
      unusedProvisionsReturned: { meal: 0, medicine: 0, chemfuel: 0 },
      survivors: [],
      casualties: [],
      captivesRecovered: [],
      defendersDefeated: assault.defenders.filter((d) => d.dead || d.downed).length,
      turretsDestroyed: assault.turrets.filter((t) => t.destroyed).length,
      diplomaticImpact: emptyDiplomatic,
    };
  }

  // Determine extracting survivors vs casualties
  const extractingConscious =
    allDefendersNeutralized || options.forceImmediate ? consciousAttackers : attackersAtEdge;
  const extractingIds = new Set(extractingConscious.map((a) => a.id));

  // Each conscious extracting colonist can evacuate up to 1 downed comrade
  const downedAttackers = assault.attackers.filter((a) => !a.dead && a.downed);
  let carrySlots = extractingConscious.length;
  for (const d of downedAttackers) {
    const canRescue =
      allDefendersNeutralized ||
      options.forceImmediate ||
      (carrySlots > 0 && d.x <= edgeThreshold + 2.5);
    if (canRescue && carrySlots > 0) {
      extractingIds.add(d.id);
      carrySlots -= 1;
    }
  }

  const survivors: AssaultExtractionResult['survivors'] = [];
  const casualties: AssaultExtractionResult['casualties'] = [];
  for (const a of assault.attackers) {
    if (extractingIds.has(a.id) && !a.dead) {
      a.extracted = true;
      survivors.push({
        id: a.id,
        name: a.name,
        hp: a.hp,
        maxHp: a.maxHp,
        downed: a.downed,
        injuries: a.injuries.map((inj) => ({ ...inj })),
      });
    } else {
      casualties.push({
        id: a.id,
        name: a.name,
        status: a.dead ? 'dead' : 'mia_captured',
        cause: a.dead
          ? 'Killed in tactical assault'
          : 'Left behind enemy lines during extraction',
      });
    }
  }

  // Scale loot if strike force suffered heavy carrier losses during an incomplete withdrawal
  const survivalRatio = extractingConscious.length / Math.max(1, assault.attackers.length);
  const effectiveCarryRatio = allDefendersNeutralized ? 1 : clamp(survivalRatio * 1.15, 0.25, 1);
  const recoveredLoot = scaleLootBundleByRatio(assault.carriedLoot, effectiveCarryRatio);

  // Freed prisoners + downed enemy defenders captured if map was secured!
  const captivesRecovered: AssaultExtractionResult['captivesRecovered'] =
    recoveredLoot.captives.map((c) => ({
      id: c.id,
      name: c.name,
      source: 'rescued_prisoner',
      skillFocus: c.skillFocus,
    }));

  if (allDefendersNeutralized) {
    const capturedDefenders = assault.defenders
      .filter((d) => !d.dead && d.downed)
      .slice(0, Math.max(1, extractingConscious.length));
    for (const def of capturedDefenders) {
      captivesRecovered.push({
        id: def.id,
        name: def.name,
        source: 'captured_defender',
        skillFocus: RAID_WEAPON_STATS[def.weapon].ranged ? 'Shooting' : 'Melee',
      });
    }
  }

  // Settlement Conquest / Razing determination
  let settlementConquered = false;
  let settlementRazed = false;
  let outcome: AssaultExtractionResult['outcome'];

  if (allDefendersNeutralized) {
    if (options.razeSettlement || options.postVictoryAction === 'raze') {
      settlementRazed = true;
      outcome = 'settlement_razed';
    } else if (options.postVictoryAction === 'plunder_only') {
      outcome = 'plunder_raid';
    } else {
      settlementConquered = true;
      outcome = 'settlement_conquered';
    }
  } else {
    const tookLoot = computeLootBundleWeightKg(recoveredLoot) > 0 || captivesRecovered.length > 0;
    outcome =
      assault.strategy === 'emergency_retreat'
        ? 'retreated'
        : tookLoot
          ? 'plunder_raid'
          : 'partial_extraction';
  }

  // Remaining provisions returned home (realistic consumption for battle & return journey)
  const unusedProvisionsReturned: RaidProvisions = {
    meal: Math.max(0, Math.floor(assault.provisionsCarried.meal * 0.35)),
    medicine: Math.max(0, assault.provisionsCarried.medicine),
    chemfuel: Math.max(0, Math.floor(assault.provisionsCarried.chemfuel * 0.15)),
  };

  // Diplomatic war impact
  const defendersDefeated = assault.defenders.filter((d) => d.dead || d.downed).length;
  const turretsDestroyed = assault.turrets.filter((t) => t.destroyed).length;
  const treatyBroken = assault.targetGoodwillBefore >= 25;
  const goodwillDelta = settlementRazed
    ? -95
    : settlementConquered
      ? -75
      : defendersDefeated > 0 || computeLootBundleWeightKg(recoveredLoot) > 0
        ? -50
        : -30;
  const retaliationThreatDelta = settlementRazed ? 40 : settlementConquered ? 30 : 20;
  const neighborGoodwillDelta = settlementRazed ? -15 : settlementConquered ? -6 : -3;
  const reputationTag: AssaultDiplomaticImpact['reputationTag'] = settlementRazed
    ? 'ravager'
    : settlementConquered
      ? 'conqueror'
      : 'raider';

  const chronicleLine = settlementRazed
    ? `Strike force razed ${assault.map.settlementName} (${assault.map.factionName}), extracting ${recoveredLoot.silver} Silver and ${captivesRecovered.length} captive(s).`
    : settlementConquered
      ? `Strike force conquered ${assault.map.settlementName} from ${assault.map.factionName}, securing ${recoveredLoot.silver} Silver and ${recoveredLoot.books.length} Knowledge Book(s).`
      : `Strike force extracted from ${assault.map.settlementName} with ${recoveredLoot.silver} Silver (${survivors.length} survivors, ${casualties.length} casualties).`;

  assault.extracted = true;
  assault.status = 'extracted';
  assault.readyToExtract = false;
  appendLog(assault, chronicleLine);

  return {
    ok: true,
    outcome,
    settlementId: assault.map.settlementId,
    settlementName: assault.map.settlementName,
    factionId: assault.map.factionId,
    factionName: assault.map.factionName,
    settlementConquered,
    settlementRazed,
    recoveredLoot,
    recoveredWeightKg: computeLootBundleWeightKg(recoveredLoot),
    unusedProvisionsReturned,
    survivors,
    casualties,
    captivesRecovered,
    defendersDefeated,
    turretsDestroyed,
    diplomaticImpact: {
      targetFactionId: assault.map.factionId,
      targetFactionName: assault.map.factionName,
      goodwillDelta,
      warDeclared: true,
      treatyBroken,
      retaliationThreatDelta,
      neighborGoodwillDelta,
      reputationTag,
      chronicleLine,
    },
  };
}

function scaleLootBundleByRatio(bundle: AssaultLootBundle, ratio: number): AssaultLootBundle {
  if (ratio >= 0.999) return cloneLootBundle(bundle);
  const keepCount = (len: number) => Math.max(0, Math.round(len * ratio));
  return {
    silver: Math.floor(bundle.silver * ratio),
    steel: Math.floor(bundle.steel * ratio),
    wood: Math.floor(bundle.wood * ratio),
    stone: Math.floor(bundle.stone * ratio),
    meal: Math.floor(bundle.meal * ratio),
    medicine: Math.floor(bundle.medicine * ratio),
    component: Math.floor(bundle.component * ratio),
    chemfuel: Math.floor(bundle.chemfuel * ratio),
    weapons: bundle.weapons.slice(0, keepCount(bundle.weapons.length)),
    books: bundle.books.slice(0, keepCount(bundle.books.length)),
    bionics: bundle.bionics.slice(0, keepCount(bundle.bionics.length)),
    captives: bundle.captives.map((c) => ({ ...c })),
  };
}

// ============================================================================
// 6. Map Switch State Contract (Home Colony <-> Grand World <-> Tactical Assault)
// ============================================================================

export function createMapSwitchState(): MapSwitchState {
  return {
    activeView: 'home_colony',
    previousView: null,
    activeAssaultId: null,
    activeAssault: null,
    homeColonyPausedForAssault: false,
    lastTransitionDay: 1,
    lastTransitionReason: 'Initialized at Home Colony.',
    completedRaidHistory: [],
  };
}

export function openGrandWorldMap(
  switchState: MapSwitchState,
  currentDay = switchState.lastTransitionDay
): MapSwitchState {
  return {
    ...switchState,
    previousView: switchState.activeView,
    activeView: 'grand_world',
    lastTransitionDay: currentDay,
    lastTransitionReason: 'Switched to Grand World Map.',
  };
}

export function returnToHomeColonyFromWorld(
  switchState: MapSwitchState,
  currentDay = switchState.lastTransitionDay
): MapSwitchState {
  return {
    ...switchState,
    previousView: switchState.activeView,
    activeView: 'home_colony',
    lastTransitionDay: currentDay,
    lastTransitionReason: 'Returned to Home Colony from Grand World Map.',
  };
}

function isTacticalAssaultState(
  input: OffensiveRaidParty | TacticalAssaultState
): input is TacticalAssaultState {
  return 'map' in input && 'attackers' in input && 'defenders' in input;
}

export function enterTacticalAssaultMap(
  switchState: MapSwitchState,
  assaultOrParty: OffensiveRaidParty | TacticalAssaultState,
  options: {
    initialStrategy?: AssaultStrategy;
    currentDay?: number;
    pauseHomeColony?: boolean;
  } = {}
): { ok: boolean; state: MapSwitchState; assault?: TacticalAssaultState; reason?: string } {
  const assault = isTacticalAssaultState(assaultOrParty)
    ? assaultOrParty
    : createTacticalAssaultState(assaultOrParty, options.initialStrategy ?? 'frontal_assault');

  if (assault.extracted || assault.status === 'extracted') {
    return {
      ok: false,
      state: switchState,
      reason: 'Cannot enter a tactical assault that has already been extracted.',
    };
  }
  if (assault.attackers.length === 0) {
    return {
      ok: false,
      state: switchState,
      reason: 'Strike force has no attackers to deploy.',
    };
  }

  const nextState: MapSwitchState = {
    ...switchState,
    previousView: switchState.activeView,
    activeView: 'tactical_assault',
    activeAssaultId: assault.id,
    activeAssault: assault,
    homeColonyPausedForAssault: options.pauseHomeColony !== false,
    lastTransitionDay: options.currentDay ?? assault.arrivalDay,
    lastTransitionReason: `Entered Tactical Assault Map at ${assault.map.settlementName}.`,
  };
  return { ok: true, state: nextState, assault };
}

export function returnToHomeColonyFromAssault(
  switchState: MapSwitchState,
  options: {
    extractIfReady?: boolean;
    razeSettlement?: boolean;
    postVictoryAction?: 'conquer' | 'raze' | 'plunder_only';
    forceImmediateExtract?: boolean;
    keepAssaultActiveInBackground?: boolean;
    targetView?: 'home_colony' | 'grand_world';
    currentDay?: number;
  } = {}
): {
  ok: boolean;
  state: MapSwitchState;
  extractionResult?: AssaultExtractionResult;
  keptActiveInBackground: boolean;
  reason?: string;
} {
  const assault = switchState.activeAssault;
  const targetView: MapViewContext = options.targetView ?? 'home_colony';
  const day = options.currentDay ?? switchState.lastTransitionDay;

  if (!assault) {
    return {
      ok: true,
      state: {
        ...switchState,
        previousView: switchState.activeView,
        activeView: targetView,
        activeAssaultId: null,
        homeColonyPausedForAssault: false,
        lastTransitionDay: day,
        lastTransitionReason: 'Returned to Home Colony.',
      },
      keptActiveInBackground: false,
    };
  }

  // Option 1: Switch camera back to Home Colony while keeping the live tactical assault active
  if (options.keepAssaultActiveInBackground && !assault.extracted) {
    return {
      ok: true,
      state: {
        ...switchState,
        previousView: switchState.activeView,
        activeView: targetView,
        homeColonyPausedForAssault: false,
        lastTransitionDay: day,
        lastTransitionReason: `Temporarily returned to ${targetView === 'home_colony' ? 'Home Colony' : 'Grand World Map'} while assault remains active.`,
      },
      keptActiveInBackground: true,
    };
  }

  // Option 2: Extract (if not yet extracted) and archive compact history entry
  let extractionResult: AssaultExtractionResult | undefined;
  if (!assault.extracted) {
    if (options.extractIfReady !== false) {
      extractionResult = extractAssaultParty(assault, {
        razeSettlement: options.razeSettlement,
        postVictoryAction: options.postVictoryAction,
        forceImmediate: options.forceImmediateExtract,
      });
      if (!extractionResult.ok) {
        return {
          ok: false,
          state: switchState,
          extractionResult,
          keptActiveInBackground: false,
          reason: extractionResult.reason,
        };
      }
    } else {
      return {
        ok: false,
        state: switchState,
        keptActiveInBackground: false,
        reason: 'Assault is still active; pass keepAssaultActiveInBackground or extract first.',
      };
    }
  }

  const nextHistory = [...switchState.completedRaidHistory];
  if (extractionResult && extractionResult.ok) {
    nextHistory.push({
      id: assault.id,
      day,
      settlementId: extractionResult.settlementId,
      settlementName: extractionResult.settlementName,
      factionName: extractionResult.factionName,
      outcome: extractionResult.outcome,
      silverRecovered: extractionResult.recoveredLoot.silver,
      booksRecovered: extractionResult.recoveredLoot.books.length,
      bionicsRecovered: extractionResult.recoveredLoot.bionics.length,
      captivesRecovered: extractionResult.captivesRecovered.length,
      casualties: extractionResult.casualties.length,
    });
    if (nextHistory.length > MAX_COMPLETED_RAID_HISTORY) {
      nextHistory.splice(0, nextHistory.length - MAX_COMPLETED_RAID_HISTORY);
    }
  }

  const nextState: MapSwitchState = {
    ...switchState,
    previousView: switchState.activeView,
    activeView: targetView,
    activeAssaultId: null,
    activeAssault: null,
    homeColonyPausedForAssault: false,
    lastTransitionDay: day,
    lastTransitionReason: `Returned to ${targetView === 'home_colony' ? 'Home Colony' : 'Grand World Map'} after assault on ${assault.map.settlementName}.`,
    completedRaidHistory: nextHistory,
  };

  return {
    ok: true,
    state: nextState,
    extractionResult,
    keptActiveInBackground: false,
  };
}

// ============================================================================
// 7. Compact Save Serialization (< 6 KB Guarantee)
// ============================================================================

const SERIALIZE_BODY_PARTS: readonly AssaultBodyPart[] = [
  'head',
  'torso',
  'left_arm',
  'right_arm',
  'left_leg',
  'right_leg',
];
const SERIALIZE_SEVERITIES: readonly AssaultInjurySeverity[] = ['bruised', 'wounded', 'critical'];

function packInjuries(injuries: AssaultInjury[]): CompactAssaultInjury[] {
  return injuries.map((i) => [
    Math.max(0, SERIALIZE_BODY_PARTS.indexOf(i.part)),
    Math.max(0, SERIALIZE_SEVERITIES.indexOf(i.severity)),
    i.bleedRate,
    i.treated ? 1 : 0,
  ]);
}

function unpackInjuries(packed: CompactAssaultInjury[]): AssaultInjury[] {
  return packed.map(([partIdx, sevIdx, bleedRate, treated]) => ({
    part: SERIALIZE_BODY_PARTS[partIdx] ?? 'torso',
    severity: SERIALIZE_SEVERITIES[sevIdx] ?? 'wounded',
    bleedRate,
    treated: treated === 1,
  }));
}

function packSparseLoot(b: AssaultLootBundle): Partial<AssaultLootBundle> {
  const out: Partial<AssaultLootBundle> = {};
  if (b.silver > 0) out.silver = b.silver;
  if (b.steel > 0) out.steel = b.steel;
  if (b.wood > 0) out.wood = b.wood;
  if (b.stone > 0) out.stone = b.stone;
  if (b.meal > 0) out.meal = b.meal;
  if (b.medicine > 0) out.medicine = b.medicine;
  if (b.component > 0) out.component = b.component;
  if (b.chemfuel > 0) out.chemfuel = b.chemfuel;
  if (b.weapons.length > 0) out.weapons = [...b.weapons];
  if (b.books.length > 0) out.books = [...b.books];
  if (b.bionics.length > 0) out.bionics = [...b.bionics];
  if (b.captives.length > 0) out.captives = b.captives.map((c) => ({ ...c }));
  return out;
}

function unpackSparseLoot(p: Partial<AssaultLootBundle>): AssaultLootBundle {
  return {
    ...createEmptyLootBundle(),
    ...p,
    weapons: p.weapons ? [...p.weapons] : [],
    books: p.books ? [...p.books] : [],
    bionics: p.bionics ? [...p.bionics] : [],
    captives: p.captives ? p.captives.map((c) => ({ ...c })) : [],
  };
}

export function serializeTacticalAssault(
  assault: TacticalAssaultState
): SerializedTacticalAssault {
  const tgtSpec: TargetSettlementSpec = {
    id: assault.map.settlementId,
    name: assault.map.settlementName,
    factionId: assault.map.factionId,
    factionName: assault.map.factionName,
    archetype: assault.map.archetype,
    x: 0,
    y: 0,
    distanceTiles: 1,
    defenseRating: assault.map.defenseRating,
    wealthTier: assault.map.wealthTier,
    goodwill: assault.targetGoodwillBefore,
  };

  // Compute only structure char diffs relative to fresh procedural map
  const base = generateTacticalAssaultMap(tgtSpec, assault.seed);
  const sDiff: Record<string, string> = {};
  for (let y = 0; y < assault.map.height; y++) {
    const baseRow = base.structureRows[y] ?? '';
    const curRow = assault.map.structureRows[y] ?? '';
    for (let x = 0; x < assault.map.width; x++) {
      if (curRow[x] !== baseRow[x]) {
        sDiff[tileKey(x, y)] = curRow[x];
      }
    }
  }

  const cch: CompactCacheDelta[] = [];
  for (const c of assault.lootCaches) {
    if (c.looted || c.partialLeftBehindKg) {
      const tuple: CompactCacheDelta = [c.id, c.looted ? 1 : 0];
      if (c.lootedByPawnId) tuple.push(c.lootedByPawnId);
      if (c.partialLeftBehindKg) {
        if (tuple.length === 2) tuple.push(undefined);
        tuple.push(c.partialLeftBehindKg);
      }
      cch.push(tuple);
    }
  }

  const atk: CompactAttackerTuple[] = assault.attackers.map((u) => {
    const flags =
      (u.isCommander ? 1 : 0) |
      (u.downed ? 2 : 0) |
      (u.dead ? 4 : 0) |
      (u.extracted ? 8 : 0);
    return [
      u.id,
      u.name,
      u.x,
      u.y,
      u.hp,
      u.maxHp,
      u.shieldHp,
      u.maxShieldHp,
      u.armorPct,
      u.weapon,
      u.shootingSkill,
      u.meleeSkill,
      u.medicalSkill,
      u.cooldown,
      u.suppression,
      flags,
      packInjuries(u.injuries),
    ];
  });

  const def: CompactDefenderDelta[] = assault.defenders.map((u) => {
    const flags = (u.downed ? 1 : 0) | (u.dead ? 2 : 0) | (u.fleeing ? 4 : 0);
    return [
      u.id,
      u.x,
      u.y,
      u.hp,
      u.shieldHp,
      u.cooldown,
      u.suppression,
      flags,
      packInjuries(u.injuries),
    ];
  });

  const tur: CompactTurretDelta[] = assault.turrets.map((t) => [
    t.id,
    t.hp,
    t.cooldown,
    t.suppression,
    t.destroyed ? 1 : 0,
  ]);

  return {
    v: 2,
    id: assault.id,
    seed: assault.seed,
    st: assault.status,
    el: assault.elapsedSec,
    tk: assault.tickCount,
    str: assault.strategy,
    ord: assault.manualOrder,
    rdy: assault.readyToExtract ? 1 : 0,
    ext: assault.extracted ? 1 : 0,
    tm: assault.travelMode,
    dd: assault.departedDay,
    ad: assault.arrivalDay,
    prv: [
      assault.provisionsCarried.meal,
      assault.provisionsCarried.medicine,
      assault.provisionsCarried.chemfuel,
    ],
    cap: assault.maxCarryKg,
    wt: assault.carriedWeightKg,
    loot: packSparseLoot(assault.carriedLoot),
    tgt: [
      tgtSpec.id,
      tgtSpec.name,
      tgtSpec.factionId,
      tgtSpec.factionName,
      tgtSpec.archetype,
      tgtSpec.defenseRating,
      tgtSpec.wealthTier,
      assault.targetGoodwillBefore,
    ],
    sDiff,
    sHp: { ...assault.map.structureHp },
    br: assault.map.breachedCount,
    cch,
    atk,
    def,
    tur,
    log: assault.log.slice(-MAX_ASSAULT_LOG_ENTRIES),
  };
}

export function deserializeTacticalAssault(
  saved: SerializedTacticalAssault
): TacticalAssaultState {
  const [tid, tname, fid, fname, arch, defRating, wealthTier, goodwill] = saved.tgt;
  const tgtSpec: TargetSettlementSpec = {
    id: tid,
    name: tname,
    factionId: fid,
    factionName: fname,
    archetype: arch,
    x: 0,
    y: 0,
    distanceTiles: 1,
    defenseRating: defRating,
    wealthTier,
    goodwill,
  };
  const base = generateTacticalAssaultMap(tgtSpec, saved.seed);
  const { lootCaches: baseCaches, defenders: baseDefenders, turrets: baseTurrets, ...grid } = base;

  // Replay structure diffs deterministically
  for (const [key, ch] of Object.entries(saved.sDiff)) {
    const [xs, ys] = key.split(',');
    const x = Number(xs);
    const y = Number(ys);
    if (
      Number.isInteger(x) &&
      Number.isInteger(y) &&
      y >= 0 &&
      y < grid.height &&
      x >= 0 &&
      x < grid.width
    ) {
      grid.structureRows[y] =
        grid.structureRows[y].slice(0, x) + ch + grid.structureRows[y].slice(x + 1);
    }
  }
  grid.structureHp = { ...saved.sHp };
  grid.breachedCount = saved.br;

  const cachePatchById = new Map(saved.cch.map((c) => [c[0], c]));
  const lootCaches: AssaultLootCache[] = baseCaches.map((bc) => {
    const patch = cachePatchById.get(bc.id);
    if (!patch) return bc;
    const looted = patch[1] === 1;
    const contents = looted ? createEmptyLootBundle() : bc.contents;
    return {
      ...bc,
      looted,
      lootedByPawnId: patch[2],
      partialLeftBehindKg: patch[3],
      contents,
      weightKg: computeLootBundleWeightKg(contents),
    };
  });

  const attackers: AssaultUnit[] = saved.atk.map(
    ([
      id,
      name,
      x,
      y,
      hp,
      maxHp,
      shieldHp,
      maxShieldHp,
      armorPct,
      weapon,
      shootingSkill,
      meleeSkill,
      medicalSkill,
      cooldown,
      suppression,
      flags,
      injuries,
    ]) => ({
      id,
      name,
      side: 'attacker',
      roleLabel: 'Strike Raider',
      isCommander: (flags & 1) !== 0,
      x,
      y,
      hp,
      maxHp,
      shieldHp,
      maxShieldHp,
      armorPct,
      weapon,
      shootingSkill,
      meleeSkill,
      medicalSkill,
      cooldown,
      suppression,
      downed: (flags & 2) !== 0,
      dead: (flags & 4) !== 0,
      ...(flags & 8 ? { extracted: true } : {}),
      injuries: unpackInjuries(injuries),
    })
  );

  const defPatchById = new Map(saved.def.map((d) => [d[0], d]));
  const defenders: AssaultUnit[] = baseDefenders.map((bd) => {
    const patch = defPatchById.get(bd.id);
    if (!patch) return bd;
    const [, x, y, hp, shieldHp, cooldown, suppression, flags, injuries] = patch;
    return {
      ...bd,
      x,
      y,
      hp,
      shieldHp,
      cooldown,
      suppression,
      downed: (flags & 1) !== 0,
      dead: (flags & 2) !== 0,
      ...(flags & 4 ? { fleeing: true } : {}),
      injuries: unpackInjuries(injuries),
    };
  });

  const turretPatchById = new Map(saved.tur.map((t) => [t[0], t]));
  const turrets: AssaultTurret[] = baseTurrets.map((bt) => {
    const patch = turretPatchById.get(bt.id);
    if (!patch) return bt;
    return {
      ...bt,
      hp: patch[1],
      cooldown: patch[2],
      suppression: patch[3],
      destroyed: patch[4] === 1,
    };
  });

  return {
    id: saved.id,
    seed: saved.seed,
    status: saved.st,
    elapsedSec: saved.el,
    tickCount: saved.tk,
    strategy: saved.str,
    manualOrder: saved.ord ? { ...saved.ord } : null,
    readyToExtract: saved.rdy === 1,
    extracted: saved.ext === 1,
    travelMode: saved.tm,
    targetGoodwillBefore: goodwill,
    departedDay: saved.dd,
    arrivalDay: saved.ad,
    provisionsCarried: {
      meal: saved.prv[0],
      medicine: saved.prv[1],
      chemfuel: saved.prv[2],
    },
    maxCarryKg: saved.cap,
    carriedWeightKg: saved.wt,
    carriedLoot: unpackSparseLoot(saved.loot),
    map: grid,
    lootCaches,
    attackers,
    defenders,
    turrets,
    log: [...saved.log],
  };
}

export function measureAssaultSaveBytes(assault: TacticalAssaultState): number {
  const json = JSON.stringify(serializeTacticalAssault(assault));
  return new TextEncoder().encode(json).length;
}

export interface SerializedMapSwitchState {
  v: 1;
  av: MapViewContext;
  pv: MapViewContext | null;
  aid: string | null;
  aslt: SerializedTacticalAssault | null;
  pau: 0 | 1;
  day: number;
  rsn: string;
  hist: CompactRaidHistoryEntry[];
}

export function serializeMapSwitchState(state: MapSwitchState): SerializedMapSwitchState {
  return {
    v: 1,
    av: state.activeView,
    pv: state.previousView,
    aid: state.activeAssaultId,
    aslt: state.activeAssault ? serializeTacticalAssault(state.activeAssault) : null,
    pau: state.homeColonyPausedForAssault ? 1 : 0,
    day: state.lastTransitionDay,
    rsn: state.lastTransitionReason,
    hist: state.completedRaidHistory.slice(-MAX_COMPLETED_RAID_HISTORY),
  };
}

export function deserializeMapSwitchState(saved: SerializedMapSwitchState): MapSwitchState {
  return {
    activeView: saved.av,
    previousView: saved.pv,
    activeAssaultId: saved.aid,
    activeAssault: saved.aslt ? deserializeTacticalAssault(saved.aslt) : null,
    homeColonyPausedForAssault: saved.pau === 1,
    lastTransitionDay: saved.day,
    lastTransitionReason: saved.rsn,
    completedRaidHistory: saved.hist.map((h) => ({ ...h })),
  };
}

export function measureMapSwitchSaveBytes(state: MapSwitchState): number {
  const json = JSON.stringify(serializeMapSwitchState(state));
  return new TextEncoder().encode(json).length;
}
