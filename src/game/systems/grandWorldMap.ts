// ============================================================================
// Wave 37 — RimWorld-Style Living Grand Overworld Map Engine
// Procedural 16x12 seeded world with 7 unique named geographic regions,
// 5 distinct World Power archetypes (Feudal Kingdoms, Viking Longship Clans,
// Outlaw Syndicates, High-Tech Spacer Enclaves, Sacred Citadels),
// dynastic politics & treaties, sea/river lanes, multi-mode realistic
// multi-day expeditions, autonomous living overworld simulation,
// real neighbor Threat Director sourcing, and < 6 KB compact serialization.
// 100% deterministic (zero non-seeded randomness).
// ============================================================================

export const GRAND_WORLD_WIDTH = 16;
export const GRAND_WORLD_HEIGHT = 12;
export const GRAND_WORLD_STEP_INTERVAL_DAYS = 3;
export const GRAND_WORLD_MAX_CHRONICLE_EVENTS = 20;
export const GRAND_WORLD_SAVE_MAX_BYTES = 6144;

export type WorldTerrainType =
  | 'ocean'
  | 'river'
  | 'plains'
  | 'forest'
  | 'desert'
  | 'tundra'
  | 'mountain'
  | 'ruins';

export type WorldPowerArchetype =
  | 'feudal_kingdom'
  | 'viking_clan'
  | 'outlaw_syndicate'
  | 'spacer_enclave'
  | 'sacred_citadel';

export type SettlementIconKind =
  | 'home_colony'
  | 'castle'
  | 'longship_fjord'
  | 'canyon_fort'
  | 'spacer_citadel'
  | 'sacred_spire';

export type TravelMode =
  | 'foot_caravan'
  | 'horse_cavalry'
  | 'river_longship'
  | 'steam_rover'
  | 'transport_pod';

export type DiplomaticTreatyStatus =
  | 'allied'
  | 'trade_pact'
  | 'vassal'
  | 'neutral'
  | 'embargo'
  | 'at_war';

export type WorldClimateType =
  | 'subarctic'
  | 'temperate_highland'
  | 'temperate_maritime'
  | 'arid'
  | 'mediterranean'
  | 'alpine_dry'
  | 'maritime_mist';

export type WorldCommodityId =
  | 'grain'
  | 'steel'
  | 'furs'
  | 'chemfuel'
  | 'components'
  | 'books';

export type WorldPoiKind =
  | 'archotech_vault'
  | 'sunken_longship'
  | 'bionic_lab'
  | 'lost_library'
  | 'ancient_barrow';

export type WorldChronicleKind =
  | 'viking_raid'
  | 'kingdom_clash'
  | 'territory_shift'
  | 'spacer_supply_drop'
  | 'outlaw_smuggling'
  | 'sacred_edict'
  | 'diplomacy_treaty'
  | 'dynastic_marriage'
  | 'vassal_tribute'
  | 'dynastic_succession'
  | 'poi_discovery'
  | 'market_shift';

export type CardinalDirection = 'N' | 'S' | 'E' | 'W';

export interface WorldCoord {
  x: number;
  y: number;
}

export interface WorldRegionTile {
  x: number;
  y: number;
  terrain: WorldTerrainType;
  regionId: string;
  hasSeaLane: boolean;
  hasTradeRoad: boolean;
  ownerFactionId: string | null;
  settlementId: string | null;
  poiId: string | null;
  elevation: number;
  movementCost: number;
}

export interface RegionTradeBonus {
  commodity: WorldCommodityId;
  exportDiscountPct: number;
  importPremiumPct: number;
  summary: string;
}

export interface RegionalMarketPrices {
  grain: number;
  steel: number;
  furs: number;
  chemfuel: number;
  components: number;
  books: number;
}

export interface WorldGeographicRegion {
  id: string;
  name: string;
  climate: WorldClimateType;
  climateLabel: string;
  description: string;
  anchor: WorldCoord;
  dominantTerrain: WorldTerrainType;
  specialtyResources: string[];
  landmarks: string[];
  localHazard: string;
  hazardRiskBonusPct: number;
  tradeBonus: RegionTradeBonus;
  accentColorHex: string;
  marketPrices: RegionalMarketPrices;
  tileCount: number;
}

export interface DynasticLeader {
  name: string;
  title: string;
  age: number;
  trait: string;
}

export interface WorldPower {
  id: string;
  name: string;
  clanName: string;
  archetype: WorldPowerArchetype;
  archetypeLabel: string;
  iconKind: SettlementIconKind;
  colorHex: string;
  bannerMotto: string;
  ruler: DynasticLeader;
  heir: DynasticLeader;
  militaryPower: number;
  treasurySilver: number;
  aggression: number;
  techLevel: 'medieval' | 'industrial' | 'spacer' | 'archotech';
  playerStanding: number;
  playerTreaty: DiplomaticTreatyStatus;
  vassalOfFactionId: string | null;
  tributeSilverPerCycle: number;
  tradeSpecialties: string[];
  raidStyle: 'coastal_longship' | 'feudal_levy' | 'canyon_raiders' | 'drop_pod_strike' | 'zealot_crusade';
  capitalSettlementId: string;
}

export interface WorldSettlement {
  id: string;
  name: string;
  factionId: string;
  isPlayerHome: boolean;
  isCapital: boolean;
  archetype: WorldPowerArchetype | 'player_colony';
  iconKind: SettlementIconKind;
  x: number;
  y: number;
  regionId: string;
  prosperity: number;
  garrisonStrength: number;
  hasPortAccess: boolean;
  hasRoadAccess: boolean;
  goodsSold: string[];
  goodsDemanded: string[];
  razed: boolean;
}

export interface WorldPointOfInterest {
  id: string;
  name: string;
  kind: WorldPoiKind;
  kindLabel: string;
  x: number;
  y: number;
  regionId: string;
  discovered: boolean;
  explored: boolean;
  dangerRating: number;
  requiresSeaAccess: boolean;
  rewardPreview: string[];
  loreBlurb: string;
}

export interface FactionTreaty {
  id: string;
  factionAId: string;
  factionBId: string;
  status: DiplomaticTreatyStatus;
  borderTension: number;
  dynasticMarriage: boolean;
  marriageDay?: number;
  marriageNote?: string;
  tributePayerId: string | null;
  tributeSilverPerTurn: number;
  sinceDay: number;
  warScore: number;
}

export interface WorldChronicleEvent {
  id: number;
  day: number;
  kind: WorldChronicleKind;
  headline: string;
  actorFactionIds: string[];
  regionId: string | null;
}

export interface TravelModeSpec {
  mode: TravelMode;
  label: string;
  shortLabel: string;
  speedMultiplier: number;
  baseCargoCapacityKg: number;
  baseChemfuelCost: number;
  chemfuelPerTile: number;
  traversesWater: boolean;
  traversesLand: boolean;
  ignoresTerrain: boolean;
  description: string;
}

export interface JourneyMilestone {
  day: number;
  x: number;
  y: number;
  regionId: string;
  regionName: string;
  terrain: WorldTerrainType;
  headline: string;
  encounterKind:
    | 'clear_passage'
    | 'weather_delay'
    | 'merchant_sighting'
    | 'patrol_check'
    | 'ambush_threat'
    | 'landmark_discovery';
  riskPct: number;
}

export interface PlanExpeditionOptions {
  partySize?: number;
  availableChemfuel?: number;
  seed?: number;
}

export interface WorldExpeditionRoute {
  reachable: boolean;
  blockedReason?: string;
  mode: TravelMode;
  modeLabel: string;
  speedMultiplier: number;
  from: WorldCoord;
  to: WorldCoord;
  fromSettlementId: string | null;
  toSettlementId: string | null;
  path: WorldCoord[];
  tileDistance: number;
  travelDays: number;
  chemfuelCost: number;
  canAffordFuel: boolean;
  cargoCapacityKg: number;
  ambushRiskPct: number;
  usesSeaLanes: boolean;
  usesTradeRoads: boolean;
  crossesHostileTerritory: boolean;
  hostileFactionIds: string[];
  traversedRegionIds: string[];
  milestones: JourneyMilestone[];
  summary: string;
}

export interface ActiveWorldExpedition {
  id: string;
  label: string;
  purpose: 'trade' | 'diplomacy' | 'explore' | 'raid' | 'tribute';
  partyIds: string[];
  mode: TravelMode;
  route: WorldExpeditionRoute;
  departedDay: number;
  elapsedDays: number;
  etaDaysRemaining: number;
  progressPct: number;
  currentPos: WorldCoord;
  status: 'en_route' | 'arrived' | 'returning' | 'completed';
  carriedFuelSpent: number;
  cargoLoadKg: number;
}

export interface CreateExpeditionParams {
  id: string;
  label: string;
  purpose: ActiveWorldExpedition['purpose'];
  partyIds: string[];
  from: WorldCoord | string;
  to: WorldCoord | string;
  mode: TravelMode;
  departedDay: number;
  availableChemfuel?: number;
  cargoLoadKg?: number;
  seed?: number;
}

export interface TerritorialShiftRecord {
  day: number;
  x: number;
  y: number;
  fromFactionId: string | null;
  toFactionId: string;
  settlementId: string | null;
  settlementName: string | null;
  regionId: string;
}

export interface WorldTurnStepResult {
  stepped: boolean;
  turnsSimulated: number;
  currentDay: number;
  newEvents: WorldChronicleEvent[];
  territorialShifts: TerritorialShiftRecord[];
  world: GrandWorldMapState;
}

export interface WorldThreatSource {
  factionId: string;
  factionName: string;
  clanName: string;
  archetype: WorldPowerArchetype;
  originSettlementId: string;
  originSettlementName: string;
  originCoord: WorldCoord;
  regionId: string;
  regionName: string;
  approachDirection: CardinalDirection;
  approachMode: TravelMode;
  raidStyle: WorldPower['raidStyle'];
  distanceTiles: number;
  estimatedMarchDays: number;
  threatScore: number;
  suggestedRaidStrengthMultiplier: number;
  raiderRosterHint: string[];
  reason: string;
}

export interface GeopoliticsDiplomaticLink {
  id: string;
  factionAId: string;
  factionAName: string;
  factionAClan: string;
  factionACoord: WorldCoord;
  factionBId: string;
  factionBName: string;
  factionBClan: string;
  factionBCoord: WorldCoord;
  status: DiplomaticTreatyStatus;
  statusLabel: string;
  borderTension: number;
  dynasticMarriage: boolean;
  marriageNote?: string;
  tributePayerId: string | null;
  tributeSilverPerTurn: number;
  warScore: number;
  sinceDay: number;
}

export interface FactionPowerStanding {
  factionId: string;
  name: string;
  clanName: string;
  archetype: WorldPowerArchetype;
  archetypeLabel: string;
  colorHex: string;
  rulerLabel: string;
  heirLabel: string;
  militaryPower: number;
  settlementCount: number;
  controlledTileCount: number;
  treasurySilver: number;
  playerStanding: number;
  playerTreaty: DiplomaticTreatyStatus;
  playerTreatyLabel: string;
  vassalOfName: string | null;
  activeWarCount: number;
  allianceCount: number;
  marriageCount: number;
}

export interface GrandWorldGeopoliticsSummary {
  day: number;
  turnCount: number;
  totalWars: number;
  totalAlliances: number;
  totalTradePacts: number;
  totalVassals: number;
  totalEmbargoes: number;
  totalDynasticMarriages: number;
  dominantFactionId: string;
  dominantFactionName: string;
  highestTensionPair: {
    factionAName: string;
    factionBName: string;
    borderTension: number;
    status: DiplomaticTreatyStatus;
  } | null;
  links: GeopoliticsDiplomaticLink[];
  standings: FactionPowerStanding[];
  recentEvents: WorldChronicleEvent[];
}

export interface GrandWorldMapState {
  version: 1;
  seed: number;
  width: number;
  height: number;
  currentDay: number;
  lastSteppedDay: number;
  turnCount: number;
  nextChronicleId: number;
  homeColonySettlementId: string;
  homeColonyCoord: WorldCoord;
  tiles: WorldRegionTile[][];
  regions: WorldGeographicRegion[];
  factions: WorldPower[];
  settlements: WorldSettlement[];
  pois: WorldPointOfInterest[];
  treaties: FactionTreaty[];
  chronicle: WorldChronicleEvent[];
  /** Mutable tile-owner overrides relative to initial seeded generation, kept for < 6 KB saves */
  tileOwnerDeltas: Record<string, string | null>;
}

/** Compact seed + delta overlay representation (< 6 KB JSON) */
export interface CompactGrandWorldSave {
  v: 1;
  s: number;
  d: number;
  ld: number;
  tc: number;
  cid: number;
  /** Per-faction delta tuple ordered by factions[] index:
   * [power, treasury, playerStanding, playerTreatyCode, vassalIdx, tributeSilver, rulerName, rulerAge, rulerTraitIdx, heirName, heirAge, heirTraitIdx] */
  fd: Array<[number, number, number, string, number, number, string, number, number, string, number, number]>;
  /** Per-settlement delta tuple ordered by settlements[] index:
   * [ownerFactionIdx (-1 player), prosperity, garrison, razed(0|1)] */
  sd: Array<[number, number, number, number]>;
  /** Tile owner deltas only for tiles shifted from base generation: "x,y" -> factionIdx (-2 null, -1 player, 0..N faction) */
  td: Record<string, number>;
  /** POI bitmask ordered by pois[] index: 1=discovered, 2=explored */
  pd: number[];
  /** Treaties: [idxA, idxB, statusCode, tension, marriageDay (-1 if none), tributePayerIdx(-1), tributeSilver, sinceDay, warScore] */
  tr: Array<[number, number, string, number, number, number, number, number, number]>;
  /** Regional market indices in integer percentage (100 = 1.00) ordered by regions[] index */
  rm: Array<[number, number, number, number, number, number]>;
  /** Bounded chronicle (<= 20): [id, day, kindCode, headline, actorIndices, regionIdx(-1)] */
  ch: Array<[number, number, string, string, number[], number]>;
}

// ============================================================================
// Display Labels & Mode Specs (100% English, Zero Raw snake_case)
// ============================================================================

export const WORLD_TERRAIN_LABELS: Record<WorldTerrainType, string> = {
  ocean: 'Open Sea',
  river: 'Navigable River',
  plains: 'Frontier Plains',
  forest: 'Timber Forest',
  desert: 'Arid Badlands',
  tundra: 'Frozen Tundra',
  mountain: 'High Mountains',
  ruins: 'Ancient Ruins',
};

export const WORLD_ARCHETYPE_LABELS: Record<WorldPowerArchetype, string> = {
  feudal_kingdom: 'Feudal Kingdom',
  viking_clan: 'Viking Longship Clan',
  outlaw_syndicate: 'Outlaw Syndicate',
  spacer_enclave: 'High-Tech Spacer Enclave',
  sacred_citadel: 'Sacred Citadel',
};

export const TREATY_STATUS_LABELS: Record<DiplomaticTreatyStatus, string> = {
  allied: 'Allied',
  trade_pact: 'Trade Pact',
  vassal: 'Vassalage',
  neutral: 'Neutral',
  embargo: 'Embargo',
  at_war: 'At War',
};

export const WORLD_COMMODITY_LABELS: Record<WorldCommodityId, string> = {
  grain: 'Grain & Rations',
  steel: 'Steel & Iron',
  furs: 'Winter Furs',
  chemfuel: 'Chemfuel',
  components: 'Hi-Tech Components',
  books: 'Knowledge Books',
};

export const WORLD_CLIMATE_LABELS: Record<WorldClimateType, string> = {
  subarctic: 'Subarctic Fjord',
  temperate_highland: 'Temperate Highlands',
  temperate_maritime: 'Temperate River Delta',
  arid: 'Scorched Arid Canyon',
  mediterranean: 'Warm Sunlit Plains',
  alpine_dry: 'Dry Alpine Plateau',
  maritime_mist: 'Misty Sea Archipelago',
};

export const WORLD_POI_KIND_LABELS: Record<WorldPoiKind, string> = {
  archotech_vault: 'Ancient Archotech Vault',
  sunken_longship: 'Sunken Longship Wreck',
  bionic_lab: 'Abandoned Bionic Lab',
  lost_library: 'Lost Frontier Library',
  ancient_barrow: 'Forgotten Royal Barrow',
};

export const TRAVEL_MODE_SPECS: Record<TravelMode, TravelModeSpec> = {
  foot_caravan: {
    mode: 'foot_caravan',
    label: 'Foot Caravan',
    shortLabel: 'Foot',
    speedMultiplier: 1.0,
    baseCargoCapacityKg: 240,
    baseChemfuelCost: 0,
    chemfuelPerTile: 0,
    traversesWater: false,
    traversesLand: true,
    ignoresTerrain: false,
    description: 'Slow overland march with zero fuel cost. Traverses plains, forests, roads, and mountain trails.',
  },
  horse_cavalry: {
    mode: 'horse_cavalry',
    label: 'Horse Cavalry',
    shortLabel: 'Cavalry',
    speedMultiplier: 1.6,
    baseCargoCapacityKg: 320,
    baseChemfuelCost: 0,
    chemfuelPerTile: 0,
    traversesWater: false,
    traversesLand: true,
    ignoresTerrain: false,
    description: 'Swift mounted riders across open land and trade roads with zero fuel cost and lower ambush exposure.',
  },
  river_longship: {
    mode: 'river_longship',
    label: 'River Longship',
    shortLabel: 'Longship',
    speedMultiplier: 2.2,
    baseCargoCapacityKg: 520,
    baseChemfuelCost: 0,
    chemfuelPerTile: 0,
    traversesWater: true,
    traversesLand: false,
    ignoresTerrain: false,
    description: 'Sails navigable rivers and ocean sea lanes at 2.2x speed with zero chemfuel and heavy maritime cargo.',
  },
  steam_rover: {
    mode: 'steam_rover',
    label: 'Steam Rover',
    shortLabel: 'Rover',
    speedMultiplier: 2.4,
    baseCargoCapacityKg: 700,
    baseChemfuelCost: 8,
    chemfuelPerTile: 4,
    traversesWater: false,
    traversesLand: true,
    ignoresTerrain: false,
    description: 'Heavy armored road and desert hauler at 2.4x speed with high cargo capacity and real chemfuel burn.',
  },
  transport_pod: {
    mode: 'transport_pod',
    label: 'Transport Pod',
    shortLabel: 'Pod',
    speedMultiplier: 8.0,
    baseCargoCapacityKg: 180,
    baseChemfuelCost: 35,
    chemfuelPerTile: 9,
    traversesWater: true,
    traversesLand: true,
    ignoresTerrain: true,
    description: 'Direct suborbital launch ignoring oceans and mountains at 8.0x speed for high chemfuel expenditure.',
  },
};

const BASE_TERRAIN_MOVEMENT_DAYS: Record<WorldTerrainType, number> = {
  ocean: 1.65,
  river: 1.25,
  plains: 0.9,
  forest: 1.15,
  desert: 1.4,
  tundra: 1.5,
  mountain: 1.95,
  ruins: 1.2,
};

const COMMODITY_KEYS: readonly WorldCommodityId[] = [
  'grain',
  'steel',
  'furs',
  'chemfuel',
  'components',
  'books',
];

const TREATY_ENCODE: Record<DiplomaticTreatyStatus, string> = {
  allied: 'a',
  trade_pact: 't',
  vassal: 'v',
  neutral: 'n',
  embargo: 'e',
  at_war: 'w',
};

const TREATY_DECODE: Record<string, DiplomaticTreatyStatus> = {
  a: 'allied',
  t: 'trade_pact',
  v: 'vassal',
  n: 'neutral',
  e: 'embargo',
  w: 'at_war',
};

const CHRONICLE_ENCODE: Record<WorldChronicleKind, string> = {
  viking_raid: 'vr',
  kingdom_clash: 'kc',
  territory_shift: 'ts',
  spacer_supply_drop: 'sd',
  outlaw_smuggling: 'os',
  sacred_edict: 'se',
  diplomacy_treaty: 'dt',
  dynastic_marriage: 'dm',
  vassal_tribute: 'vt',
  dynastic_succession: 'ds',
  poi_discovery: 'pd',
  market_shift: 'ms',
};

const CHRONICLE_DECODE: Record<string, WorldChronicleKind> = {
  vr: 'viking_raid',
  kc: 'kingdom_clash',
  ts: 'territory_shift',
  sd: 'spacer_supply_drop',
  os: 'outlaw_smuggling',
  se: 'sacred_edict',
  dt: 'diplomacy_treaty',
  dm: 'dynastic_marriage',
  vt: 'vassal_tribute',
  ds: 'dynastic_succession',
  pd: 'poi_discovery',
  ms: 'market_shift',
};

const PLAYER_FACTION_ID = 'player_colony';

// ============================================================================
// Deterministic Seeded PRNG (Zero Non-Seeded Randomness)
// ============================================================================

function normalizeSeed(seed: number): number {
  const n = Number.isFinite(seed) ? Math.trunc(seed) : 1337;
  return (n ^ 0x9e3779b9) >>> 0 || 0x51f15e1d;
}

function hashNumbers(...values: number[]): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < values.length; i++) {
    const v = Math.trunc(values[i] ?? 0) >>> 0;
    h ^= v & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= (v >>> 8) & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= (v >>> 16) & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= (v >>> 24) & 0xff;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0 || 1;
}

function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function createSeededRng(seed: number): () => number {
  let state = normalizeSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function rngInt(rng: () => number, min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.floor(rng() * (max - min + 1));
}

function rngPick<T>(rng: () => number, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length) % list.length];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function coordKey(x: number, y: number): string {
  return `${x},${y}`;
}

function manhattan(a: WorldCoord, b: WorldCoord): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function inBounds(x: number, y: number): boolean {
  return x >= 0 && x < GRAND_WORLD_WIDTH && y >= 0 && y < GRAND_WORLD_HEIGHT;
}

function treatyPairKey(a: string, b: string): [string, string, string] {
  return a < b ? [a, b, `${a}::${b}`] : [b, a, `${b}::${a}`];
}

// ============================================================================
// Region Templates & Dynasty Name Pools
// ============================================================================

interface RegionTemplate {
  id: string;
  name: string;
  climate: WorldClimateType;
  description: string;
  baseAnchor: WorldCoord;
  dominantTerrain: WorldTerrainType;
  specialtyResources: string[];
  landmarks: string[];
  localHazard: string;
  hazardRiskBonusPct: number;
  tradeBonus: RegionTradeBonus;
  accentColorHex: string;
  basePrices: RegionalMarketPrices;
}

const REGION_TEMPLATES: readonly RegionTemplate[] = [
  {
    id: 'frostfjord_coast',
    name: 'Frostfjord Coast',
    climate: 'subarctic',
    description: 'Ice-carved coastal fjords ruled by seafaring longship clans and winter fur traders.',
    baseAnchor: { x: 4, y: 1 },
    dominantTerrain: 'tundra',
    specialtyResources: ['Winter Furs', 'Iron Ore', 'Whale Oil', 'Northern Timber'],
    landmarks: ['Shattered Fjord Cliffs', 'Driftwood Shipyards', 'Aurora Watchtower'],
    localHazard: 'Sea Ice Squalls',
    hazardRiskBonusPct: 10,
    tradeBonus: {
      commodity: 'furs',
      exportDiscountPct: 20,
      importPremiumPct: 18,
      summary: 'Cheap winter furs and iron ingots; pays premium silver for southern grain.',
    },
    accentColorHex: '#38bdf8',
    basePrices: { grain: 1.2, steel: 0.9, furs: 0.78, chemfuel: 1.15, components: 1.18, books: 1.12 },
  },
  {
    id: 'ironcrown_highlands',
    name: 'Ironcrown Highlands',
    climate: 'temperate_highland',
    description: 'Fortified granite ridges, royal toll roads, and stone castles guarding the northern passes.',
    baseAnchor: { x: 11, y: 2 },
    dominantTerrain: 'mountain',
    specialtyResources: ['Cut Stone', 'Tempered Steel', 'Highland Grain', 'Royal Chronicles'],
    landmarks: ['Granite Rampart Pass', 'Royal Toll Bridge', 'Ironcrown Quarry'],
    localHazard: 'Toll Levies & Ridge Brigands',
    hazardRiskBonusPct: 8,
    tradeBonus: {
      commodity: 'steel',
      exportDiscountPct: 18,
      importPremiumPct: 16,
      summary: 'Abundant steel, stone, and books; high demand for winter furs and bionics.',
    },
    accentColorHex: '#6366f1',
    basePrices: { grain: 0.92, steel: 0.82, furs: 1.16, chemfuel: 1.12, components: 1.14, books: 0.9 },
  },
  {
    id: 'whispering_river_delta',
    name: 'Whispering River Delta',
    climate: 'temperate_maritime',
    description: 'Fertile river crossroads where inland caravan roads meet coastal longship channels.',
    baseAnchor: { x: 4, y: 5 },
    dominantTerrain: 'river',
    specialtyResources: ['River Grain', 'Herbal Medicine', 'Timber', 'Smoked Fish'],
    landmarks: ['Fork of Three Reeds', 'Old Ferry Crossing', 'Frontier Landing'],
    localHazard: 'Spring Floodwater',
    hazardRiskBonusPct: 4,
    tradeBonus: {
      commodity: 'grain',
      exportDiscountPct: 12,
      importPremiumPct: 12,
      summary: 'Balanced frontier crossroads with direct access to both trade roads and sea lanes.',
    },
    accentColorHex: '#10b981',
    basePrices: { grain: 0.94, steel: 1.0, furs: 1.02, chemfuel: 1.04, components: 1.06, books: 1.02 },
  },
  {
    id: 'sunken_vault_archipelago',
    name: 'Sunken Vault Archipelago',
    climate: 'maritime_mist',
    description: 'Fog-wrapped islands and drowned ruins sheltering ancient libraries and sea-lane abbeys.',
    baseAnchor: { x: 2, y: 9 },
    dominantTerrain: 'ocean',
    specialtyResources: ['Knowledge Books', 'Ancient Relics', 'Sea Ambergris', 'Archotech Shards'],
    landmarks: ['Drowned Cloister', 'Lighthouse of Dawn', 'Tidal Obelisk'],
    localHazard: 'Reef Storms & Sea Fog',
    hazardRiskBonusPct: 9,
    tradeBonus: {
      commodity: 'books',
      exportDiscountPct: 20,
      importPremiumPct: 20,
      summary: 'Rare knowledge books and relics; reachable via sea lanes or transport pods.',
    },
    accentColorHex: '#a855f7',
    basePrices: { grain: 1.12, steel: 1.14, furs: 1.04, chemfuel: 1.18, components: 0.96, books: 0.78 },
  },
  {
    id: 'sunscorch_badlands',
    name: 'Sunscorch Badlands',
    climate: 'arid',
    description: 'Red-sand canyons and smuggler mesas rich in chemfuel wells and black-market weapons.',
    baseAnchor: { x: 6, y: 9 },
    dominantTerrain: 'desert',
    specialtyResources: ['Refined Chemfuel', 'Contraband Weapons', 'Silver Ore', 'Desert Spices'],
    landmarks: ['Red Canyon Cut', 'Scorpion Bazaar', 'Salt Basin Wells'],
    localHazard: 'Heatstroke & Canyon Ambushes',
    hazardRiskBonusPct: 16,
    tradeBonus: {
      commodity: 'chemfuel',
      exportDiscountPct: 22,
      importPremiumPct: 24,
      summary: 'Cheapest chemfuel and weapons on the continent; desperate for food and medicine.',
    },
    accentColorHex: '#f97316',
    basePrices: { grain: 1.28, steel: 1.05, furs: 0.96, chemfuel: 0.76, components: 1.1, books: 1.18 },
  },
  {
    id: 'golden_sun_plains',
    name: 'Golden Sun Breadbasket',
    climate: 'mediterranean',
    description: 'Sun-drenched royal heartlands of wheat estates, cavalry pastures, and tournament towns.',
    baseAnchor: { x: 10, y: 7 },
    dominantTerrain: 'plains',
    specialtyResources: ['Golden Grain', 'Warhorses', 'Fine Wine', 'Illuminated Books'],
    landmarks: ['Sunspire Aqueduct', 'Golden Granaries', 'Tournament Fields'],
    localHazard: 'Royal Tax Patrols',
    hazardRiskBonusPct: 6,
    tradeBonus: {
      commodity: 'grain',
      exportDiscountPct: 22,
      importPremiumPct: 16,
      summary: 'High-volume grain, mounts, and scrolls; pays generously for spacer components.',
    },
    accentColorHex: '#eab308',
    basePrices: { grain: 0.78, steel: 1.04, furs: 1.14, chemfuel: 1.08, components: 1.2, books: 0.92 },
  },
  {
    id: 'meridian_spire_plateau',
    name: 'Meridian Spire Plateau',
    climate: 'alpine_dry',
    description: 'Wind-scoured high plateau crowned by orbital relay spires, bionic vaults, and defense grids.',
    baseAnchor: { x: 14, y: 5 },
    dominantTerrain: 'ruins',
    specialtyResources: ['Bionic Limbs', 'Charge Rifles', 'Hi-Tech Components', 'Neural AI Chips'],
    landmarks: ['Orbital Tether Array', 'Titanium Relay Dish', 'Glass Crater'],
    localHazard: 'Autonomous Perimeter Drones',
    hazardRiskBonusPct: 12,
    tradeBonus: {
      commodity: 'components',
      exportDiscountPct: 18,
      importPremiumPct: 22,
      summary: 'Unmatched supply of bionics, charge rifles, and neural chips; buys relics and silver.',
    },
    accentColorHex: '#06b6d4',
    basePrices: { grain: 1.18, steel: 0.94, furs: 1.15, chemfuel: 0.92, components: 0.8, books: 1.05 },
  },
];

const RULER_POOLS: Record<
  string,
  { titles: readonly string[]; names: readonly string[]; traits: readonly string[] }
> = {
  ironcrown_kingdom: {
    titles: ['High King', 'Iron Queen', 'Lord Marshal'],
    names: ['Aldric Ironcrown', 'Berenice Ironcrown', 'Garrick Ironcrown', 'Helga Ironcrown', 'Cedric Ironcrown', 'Rowan Ironcrown'],
    traits: ['Fortress Builder', 'Stern Taxmaster', 'Oathkeeper', 'Siege Tactician'],
  },
  golden_sun_realm: {
    titles: ['Sun Monarch', 'Archduke', 'Empress'],
    names: ['Cassian Solari', 'Aurelia Solari', 'Valerius Solari', 'Seraphina Solari', 'Lucian Solari', 'Isolde Solari'],
    traits: ['Patron of Scholars', 'Cavalry Commander', 'Silver-Tongued', 'Granary Steward'],
  },
  frostfjord_clans: {
    titles: ['Jarl', 'Sea King', 'Shield-Matriarch'],
    names: ['Torvald Skaldvar', 'Freydis Skaldvar', 'Ragnar Skaldvar', 'Astrid Skaldvar', 'Halvor Skaldvar', 'Sigrid Skaldvar'],
    traits: ['Longship Navigator', 'Axe Berserker', 'Ice Trader', 'Coastal Reaver'],
  },
  red_dust_cartel: {
    titles: ['Canyon Boss', 'Dust Baron', 'Syndicate Chief'],
    names: ['Vex Calder', 'Sable Vance', 'Korrigan Pike', 'Mirella Rook', 'Dax Harrow', 'Nyx Redhand'],
    traits: ['Black-Market Broker', 'Ambush Tactician', 'Chemfuel Smuggler', 'Ruthless Enforcer'],
  },
  orbital_meridian: {
    titles: ['Prime Director', 'Archon-Engineer', 'Orbital Consul'],
    names: ['Dr. Evelyn Vance-9', 'Director Kaelen Orlov', 'Consul Lyra Chen', 'Arbiter Soren Kade', 'Magister Vera Solis', 'Executor Orion Hale'],
    traits: ['Cybernetic Purist', 'Orbital Logistician', 'Cold Strategist', 'Archotech Seeker'],
  },
  sacred_citadel_order: {
    titles: ['High Matriarch', 'Arch-Cantor', 'Keeper of Dawn'],
    names: ['Matriarch Miriam', 'Abbess Theresa', 'Cantor Elias', 'Seer Naomi', 'Prelate Gideon', 'Oracle Hannah'],
    traits: ['Peace Mediator', 'Lore Archivist', 'Creed Visionary', 'Relic Guardian'],
  },
};

const HEIR_TITLES: Record<string, string> = {
  ironcrown_kingdom: 'Crown Heir',
  golden_sun_realm: 'Sun Heir',
  frostfjord_clans: 'Young Hersir',
  red_dust_cartel: 'Underboss',
  orbital_meridian: 'Deputy Director',
  sacred_citadel_order: 'Novice Matriarch',
};

// ============================================================================
// Core Procedural Generator: generateGrandWorldMap(seed)
// ============================================================================

function buildMarriageNote(factionA: WorldPower, factionB: WorldPower, day: number): string {
  const [first, second] = factionA.id < factionB.id ? [factionA, factionB] : [factionB, factionA];
  return `Dynastic pact sealed between ${first.clanName} and ${second.clanName} (Day ${day}).`;
}

function isWaterTile(tile: WorldRegionTile | null): boolean {
  return tile !== null && (tile.terrain === 'ocean' || tile.terrain === 'river');
}

function hasAdjacentWater(tiles: WorldRegionTile[][], x: number, y: number): boolean {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [dx, dy] of dirs) {
    const nx = x + dx;
    const ny = y + dy;
    if (inBounds(nx, ny) && isWaterTile(tiles[ny][nx])) {
      return true;
    }
  }
  return false;
}

function hasAdjacentLand(tiles: WorldRegionTile[][], x: number, y: number): boolean {
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [dx, dy] of dirs) {
    const nx = x + dx;
    const ny = y + dy;
    if (inBounds(nx, ny) && tiles[ny][nx].terrain !== 'ocean') {
      return true;
    }
  }
  return false;
}

function carveTradeRoad(tiles: WorldRegionTile[][], from: WorldCoord, to: WorldCoord): void {
  // Deterministic A* over non-ocean tiles preferring plains/forest/desert/ruins over mountain
  const total = GRAND_WORLD_WIDTH * GRAND_WORLD_HEIGHT;
  const gScore = new Float64Array(total).fill(Infinity);
  const fScore = new Float64Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const open: number[] = [];

  const idxOf = (x: number, y: number) => y * GRAND_WORLD_WIDTH + x;
  const startIdx = idxOf(from.x, from.y);
  const goalIdx = idxOf(to.x, to.y);
  gScore[startIdx] = 0;
  fScore[startIdx] = manhattan(from, to);
  open.push(startIdx);

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (open.length > 0) {
    let bestPos = 0;
    for (let i = 1; i < open.length; i++) {
      const a = open[i];
      const b = open[bestPos];
      if (fScore[a] < fScore[b] || (fScore[a] === fScore[b] && a < b)) {
        bestPos = i;
      }
    }
    const current = open.splice(bestPos, 1)[0];
    if (current === goalIdx) break;
    if (closed[current]) continue;
    closed[current] = 1;

    const cx = current % GRAND_WORLD_WIDTH;
    const cy = Math.floor(current / GRAND_WORLD_WIDTH);

    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const tile = tiles[ny][nx];
      if (tile.terrain === 'ocean') continue;
      const nIdx = idxOf(nx, ny);
      if (closed[nIdx]) continue;

      let stepCost = 1.0;
      if (tile.hasTradeRoad) stepCost = 0.65;
      else if (tile.terrain === 'plains') stepCost = 0.9;
      else if (tile.terrain === 'forest' || tile.terrain === 'ruins') stepCost = 1.1;
      else if (tile.terrain === 'desert' || tile.terrain === 'tundra') stepCost = 1.25;
      else if (tile.terrain === 'river') stepCost = 1.35;
      else if (tile.terrain === 'mountain') stepCost = 3.2;

      const tentative = gScore[current] + stepCost;
      if (tentative < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentative;
        fScore[nIdx] = tentative + manhattan({ x: nx, y: ny }, to);
        if (!open.includes(nIdx)) open.push(nIdx);
      }
    }
  }

  let cur = goalIdx;
  if (cameFrom[cur] === -1 && cur !== startIdx) return;
  while (cur !== -1) {
    const x = cur % GRAND_WORLD_WIDTH;
    const y = Math.floor(cur / GRAND_WORLD_WIDTH);
    if (tiles[y][x].terrain !== 'ocean') {
      tiles[y][x].hasTradeRoad = true;
    }
    if (cur === startIdx) break;
    cur = cameFrom[cur];
  }
}

export function generateGrandWorldMap(seed: number): GrandWorldMapState {
  const cleanSeed = Number.isFinite(seed) ? Math.trunc(seed) : 1337;
  const normSeed = normalizeSeed(cleanSeed);
  const rng = createSeededRng(normSeed);

  // 1. Create the 7 unique named geographic regions with subtle seed-driven anchor shifts
  const regions: WorldGeographicRegion[] = REGION_TEMPLATES.map((tpl, idx) => {
    const rRng = createSeededRng(hashNumbers(normSeed, 101, idx));
    const jx = tpl.id === 'sunken_vault_archipelago' ? 0 : rngInt(rRng, -1, 1);
    const jy = tpl.id === 'sunken_vault_archipelago' ? 0 : rngInt(rRng, -1, 1);
    const anchor: WorldCoord = {
      x: clamp(tpl.baseAnchor.x + jx, 1, GRAND_WORLD_WIDTH - 2),
      y: clamp(tpl.baseAnchor.y + jy, 1, GRAND_WORLD_HEIGHT - 2),
    };
    const priceJitter = (base: number) => round2(clamp(base + (rRng() - 0.5) * 0.08, 0.72, 1.38));
    return {
      id: tpl.id,
      name: tpl.name,
      climate: tpl.climate,
      climateLabel: WORLD_CLIMATE_LABELS[tpl.climate],
      description: tpl.description,
      anchor,
      dominantTerrain: tpl.dominantTerrain,
      specialtyResources: [...tpl.specialtyResources],
      landmarks: [...tpl.landmarks],
      localHazard: tpl.localHazard,
      hazardRiskBonusPct: tpl.hazardRiskBonusPct,
      tradeBonus: { ...tpl.tradeBonus },
      accentColorHex: tpl.accentColorHex,
      marketPrices: {
        grain: priceJitter(tpl.basePrices.grain),
        steel: priceJitter(tpl.basePrices.steel),
        furs: priceJitter(tpl.basePrices.furs),
        chemfuel: priceJitter(tpl.basePrices.chemfuel),
        components: priceJitter(tpl.basePrices.components),
        books: priceJitter(tpl.basePrices.books),
      },
      tileCount: 0,
    };
  });

  // 2. Build 16x12 grid, assign regions via perturbed Voronoi, and lay down continental terrain
  const tiles: WorldRegionTile[][] = [];
  const islandCoord: WorldCoord = { x: 2, y: 9 + rngInt(rng, 0, 1) }; // Island in Sunken Vault Archipelago (2,9) or (2,10)
  const riverMouthY = 4 + rngInt(rng, 0, 1); // 4 or 5
  const northCoastDip = rngInt(rng, 0, 1);

  for (let y = 0; y < GRAND_WORLD_HEIGHT; y++) {
    const row: WorldRegionTile[] = [];
    for (let x = 0; x < GRAND_WORLD_WIDTH; x++) {
      const tileRng = createSeededRng(hashNumbers(normSeed, 202, x, y));
      // Pick closest region anchor with organic noise
      let bestRegion = regions[0];
      let bestDist = Infinity;
      for (const region of regions) {
        const dx = x - region.anchor.x;
        const dy = (y - region.anchor.y) * 1.15;
        const noise = (tileRng() - 0.5) * 1.15;
        const dist = Math.sqrt(dx * dx + dy * dy) + noise;
        if (dist < bestDist) {
          bestDist = dist;
          bestRegion = region;
        }
      }

      // Guarantee archipelago tiles near islandCoord belong to sunken_vault_archipelago
      if (x <= 3 && y >= 8) {
        bestRegion = regions.find((r) => r.id === 'sunken_vault_archipelago') ?? bestRegion;
      }

      // Continental coastline mask: western ocean + northern fjord sea + southern archipelago bay
      let isOcean = false;
      if (x === 0) isOcean = true;
      else if (x === 1) isOcean = true;
      else if (y === 0 && x <= 3 + northCoastDip) isOcean = true;
      else if (y === 1 && x <= 2) isOcean = true;
      else if (y >= 8 && x <= 3) isOcean = true;
      else if (y === 10 && x <= 4) isOcean = true;
      else if (y === 11 && x <= 6) isOcean = true;
      else if (x === 2 && (y === 6 || y === 7) && tileRng() < 0.7) isOcean = true;

      // Carve the Sunken Vault Island at islandCoord, ensuring 4 cardinal ocean neighbors!
      const isIslandTile = x === islandCoord.x && y === islandCoord.y;
      const isIslandStrait =
        (Math.abs(x - islandCoord.x) === 1 && y === islandCoord.y) ||
        (Math.abs(y - islandCoord.y) === 1 && x === islandCoord.x);
      if (isIslandStrait) isOcean = true;
      if (isIslandTile) isOcean = false;

      let terrain: WorldTerrainType = 'plains';
      let elevation = rngInt(tileRng, 18, 45);

      if (isOcean) {
        terrain = 'ocean';
        elevation = rngInt(tileRng, 0, 8);
      } else if (isIslandTile) {
        terrain = 'ruins';
        elevation = rngInt(tileRng, 22, 38);
      } else {
        const roll = tileRng();
        switch (bestRegion.id) {
          case 'frostfjord_coast':
            if (y <= 1 && x >= 7 && roll < 0.45) {
              terrain = 'mountain';
              elevation = rngInt(tileRng, 72, 92);
            } else if (roll < 0.58) {
              terrain = 'tundra';
              elevation = rngInt(tileRng, 24, 48);
            } else if (roll < 0.85) {
              terrain = 'forest';
              elevation = rngInt(tileRng, 20, 42);
            } else {
              terrain = 'plains';
              elevation = rngInt(tileRng, 18, 35);
            }
            break;
          case 'ironcrown_highlands':
            if ((y === 0 && x >= 8) || (x === 15 && y <= 3) || (roll < 0.28 && x >= 9)) {
              terrain = 'mountain';
              elevation = rngInt(tileRng, 75, 98);
            } else if (roll < 0.56) {
              terrain = 'plains';
              elevation = rngInt(tileRng, 30, 54);
            } else if (roll < 0.84) {
              terrain = 'forest';
              elevation = rngInt(tileRng, 32, 56);
            } else {
              terrain = 'tundra';
              elevation = rngInt(tileRng, 45, 65);
            }
            break;
          case 'whispering_river_delta':
            if (roll < 0.62) {
              terrain = 'plains';
              elevation = rngInt(tileRng, 14, 30);
            } else if (roll < 0.9) {
              terrain = 'forest';
              elevation = rngInt(tileRng, 18, 34);
            } else {
              terrain = 'ruins';
              elevation = rngInt(tileRng, 20, 36);
            }
            break;
          case 'sunscorch_badlands':
            if (roll < 0.64) {
              terrain = 'desert';
              elevation = rngInt(tileRng, 26, 48);
            } else if (roll < 0.84) {
              terrain = 'mountain';
              elevation = rngInt(tileRng, 68, 88);
            } else {
              terrain = 'ruins';
              elevation = rngInt(tileRng, 30, 50);
            }
            break;
          case 'golden_sun_plains':
            if (roll < 0.68) {
              terrain = 'plains';
              elevation = rngInt(tileRng, 18, 36);
            } else if (roll < 0.9) {
              terrain = 'forest';
              elevation = rngInt(tileRng, 22, 40);
            } else {
              terrain = 'ruins';
              elevation = rngInt(tileRng, 25, 42);
            }
            break;
          case 'meridian_spire_plateau':
            if (x === 12 && y >= 3 && y <= 6) {
              // Natural mountain ridge guarding Meridian Plateau (Pod flies straight over!)
              terrain = 'mountain';
              elevation = rngInt(tileRng, 78, 96);
            } else if (roll < 0.52) {
              terrain = 'ruins';
              elevation = rngInt(tileRng, 48, 68);
            } else if (roll < 0.78) {
              terrain = 'plains';
              elevation = rngInt(tileRng, 42, 60);
            } else {
              terrain = 'mountain';
              elevation = rngInt(tileRng, 74, 94);
            }
            break;
          default:
            terrain = roll < 0.5 ? 'forest' : 'ruins';
            elevation = rngInt(tileRng, 18, 38);
            break;
        }
      }

      row.push({
        x,
        y,
        terrain,
        regionId: bestRegion.id,
        hasSeaLane: false,
        hasTradeRoad: false,
        ownerFactionId: null,
        settlementId: null,
        poiId: null,
        elevation,
        movementCost: BASE_TERRAIN_MOVEMENT_DAYS[terrain],
      });
    }
    tiles.push(row);
  }

  // 3. Carve winding navigable river from Ironcrown Highlands -> Whispering River Delta -> Western Sea!
  const riverWaypoints: WorldCoord[] = [
    { x: 10, y: 2 },
    { x: 9, y: 3 },
    { x: 7, y: 4 },
    { x: 4, y: riverMouthY },
    { x: 2, y: riverMouthY },
  ];
  let rx = riverWaypoints[0].x;
  let ry = riverWaypoints[0].y;
  const setRiver = (x: number, y: number) => {
    if (!inBounds(x, y)) return;
    if (tiles[y][x].terrain !== 'ocean') {
      tiles[y][x].terrain = 'river';
      tiles[y][x].elevation = Math.min(tiles[y][x].elevation, 14);
      tiles[y][x].movementCost = BASE_TERRAIN_MOVEMENT_DAYS.river;
      tiles[y][x].hasSeaLane = true;
    }
  };
  setRiver(rx, ry);
  for (let w = 1; w < riverWaypoints.length; w++) {
    const target = riverWaypoints[w];
    let guard = 0;
    while ((rx !== target.x || ry !== target.y) && guard < 40) {
      guard++;
      const moveXFirst = rng() < 0.55;
      if (moveXFirst && rx !== target.x) {
        rx += rx < target.x ? 1 : -1;
      } else if (ry !== target.y) {
        ry += ry < target.y ? 1 : -1;
      } else if (rx !== target.x) {
        rx += rx < target.x ? 1 : -1;
      }
      setRiver(rx, ry);
    }
  }
  // Ensure clean river-to-ocean mouth at (1, riverMouthY)
  tiles[riverMouthY][1].terrain = 'ocean';
  tiles[riverMouthY][1].hasSeaLane = true;

  // 4. Carve continuous Sea Lanes along western/northern/southern ocean basin
  const markSeaLane = (x: number, y: number) => {
    if (!inBounds(x, y)) return;
    if (tiles[y][x].terrain === 'ocean' || tiles[y][x].terrain === 'river') {
      tiles[y][x].hasSeaLane = true;
    }
  };
  // Main north-south coastal lane along x=1 from y=0..11
  for (let y = 0; y < GRAND_WORLD_HEIGHT; y++) {
    tiles[y][1].terrain = 'ocean';
    tiles[y][1].movementCost = BASE_TERRAIN_MOVEMENT_DAYS.ocean;
    markSeaLane(1, y);
  }
  // Northern fjord sea lane east along y=0..1 to Viking coast
  for (let x = 1; x <= 4; x++) {
    if (x <= 3) {
      tiles[0][x].terrain = 'ocean';
      tiles[0][x].movementCost = BASE_TERRAIN_MOVEMENT_DAYS.ocean;
    }
    markSeaLane(x, 0);
  }
  markSeaLane(2, 1);
  // Southern sea lane curving around Sunken Vault Island & south coast
  for (let x = 1; x <= 5; x++) {
    tiles[11][x].terrain = 'ocean';
    tiles[11][x].movementCost = BASE_TERRAIN_MOVEMENT_DAYS.ocean;
    markSeaLane(x, 11);
  }
  // Connect sea lane straight to the island strait around islandCoord
  markSeaLane(1, islandCoord.y);
  markSeaLane(islandCoord.x, islandCoord.y - 1);
  markSeaLane(islandCoord.x, islandCoord.y + 1);
  if (inBounds(islandCoord.x + 1, islandCoord.y)) {
    markSeaLane(islandCoord.x + 1, islandCoord.y);
  }

  // 5. Instantiate the 6 World Powers across all 5 distinct WorldPowerArchetypes
  const makeLeader = (factionId: string, isHeir: boolean, offset: number): DynasticLeader => {
    const lRng = createSeededRng(hashNumbers(normSeed, 303, hashString(factionId), offset));
    const pool = RULER_POOLS[factionId];
    const rulerNameIdx = rngInt(lRng, 0, pool.names.length - 1);
    const rulerTitle = rngPick(lRng, pool.titles);
    const rulerAge = rngInt(lRng, 36, 58);
    const rulerTrait = rngPick(lRng, pool.traits);
    const heirNameIdx = (rulerNameIdx + 1 + rngInt(lRng, 0, pool.names.length - 2)) % pool.names.length;
    const heirAge = rngInt(lRng, 18, 29);
    const heirTrait = rngPick(lRng, pool.traits);
    if (isHeir) {
      return {
        name: pool.names[heirNameIdx],
        title: HEIR_TITLES[factionId],
        age: heirAge,
        trait: heirTrait,
      };
    }
    return {
      name: pool.names[rulerNameIdx],
      title: rulerTitle,
      age: rulerAge,
      trait: rulerTrait,
    };
  };

  const factions: WorldPower[] = [
    {
      id: 'ironcrown_kingdom',
      name: 'Ironcrown Kingdom',
      clanName: 'House Ironcrown',
      archetype: 'feudal_kingdom',
      archetypeLabel: WORLD_ARCHETYPE_LABELS.feudal_kingdom,
      iconKind: 'castle',
      colorHex: '#6366f1',
      bannerMotto: 'Stone endures where crowns shatter.',
      ruler: makeLeader('ironcrown_kingdom', false, 0),
      heir: makeLeader('ironcrown_kingdom', true, 0),
      militaryPower: 68 + rngInt(rng, -4, 6),
      treasurySilver: 3400 + rngInt(rng, -200, 400),
      aggression: 0.58,
      techLevel: 'medieval',
      playerStanding: 15,
      playerTreaty: 'neutral',
      vassalOfFactionId: null,
      tributeSilverPerCycle: 0,
      tradeSpecialties: ['Cut Stone', 'Grain', 'Tempered Steel', 'Chronicle Books'],
      raidStyle: 'feudal_levy',
      capitalSettlementId: 'ironcrown_keep',
    },
    {
      id: 'golden_sun_realm',
      name: 'Golden Sun Realm',
      clanName: 'House Solari',
      archetype: 'feudal_kingdom',
      archetypeLabel: WORLD_ARCHETYPE_LABELS.feudal_kingdom,
      iconKind: 'castle',
      colorHex: '#eab308',
      bannerMotto: 'Beneath the Sun, every harvest pays tribute.',
      ruler: makeLeader('golden_sun_realm', false, 1),
      heir: makeLeader('golden_sun_realm', true, 1),
      militaryPower: 65 + rngInt(rng, -4, 6),
      treasurySilver: 3800 + rngInt(rng, -200, 500),
      aggression: 0.52,
      techLevel: 'medieval',
      playerStanding: 22,
      playerTreaty: 'trade_pact',
      vassalOfFactionId: null,
      tributeSilverPerCycle: 0,
      tradeSpecialties: ['Golden Grain', 'Warhorses', 'Fine Wine', 'Royal Books'],
      raidStyle: 'feudal_levy',
      capitalSettlementId: 'solstice_citadel',
    },
    {
      id: 'frostfjord_clans',
      name: 'Frostfjord Longships',
      clanName: 'Clan Skaldvar',
      archetype: 'viking_clan',
      archetypeLabel: WORLD_ARCHETYPE_LABELS.viking_clan,
      iconKind: 'longship_fjord',
      colorHex: '#38bdf8',
      bannerMotto: 'Where the oar bites, the fjord claims.',
      ruler: makeLeader('frostfjord_clans', false, 2),
      heir: makeLeader('frostfjord_clans', true, 2),
      militaryPower: 64 + rngInt(rng, -4, 7),
      treasurySilver: 2300 + rngInt(rng, -150, 350),
      aggression: 0.78,
      techLevel: 'medieval',
      playerStanding: -18,
      playerTreaty: 'neutral',
      vassalOfFactionId: null,
      tributeSilverPerCycle: 0,
      tradeSpecialties: ['Winter Furs', 'Iron Ingots', 'Whale Oil', 'Longship Timber'],
      raidStyle: 'coastal_longship',
      capitalSettlementId: 'skaldfjord_hall',
    },
    {
      id: 'red_dust_cartel',
      name: 'Red Dust Cartel',
      clanName: 'Viper-Ash Syndicate',
      archetype: 'outlaw_syndicate',
      archetypeLabel: WORLD_ARCHETYPE_LABELS.outlaw_syndicate,
      iconKind: 'canyon_fort',
      colorHex: '#f97316',
      bannerMotto: 'No crown collects in Red Canyon.',
      ruler: makeLeader('red_dust_cartel', false, 3),
      heir: makeLeader('red_dust_cartel', true, 3),
      militaryPower: 54 + rngInt(rng, -4, 6),
      treasurySilver: 2100 + rngInt(rng, -150, 300),
      aggression: 0.85,
      techLevel: 'industrial',
      playerStanding: -42,
      playerTreaty: 'at_war',
      vassalOfFactionId: null,
      tributeSilverPerCycle: 0,
      tradeSpecialties: ['Black-Market Weapons', 'Chemfuel', 'Hired Cutthroats', 'Smuggled Silver'],
      raidStyle: 'canyon_raiders',
      capitalSettlementId: 'redrock_gulch',
    },
    {
      id: 'orbital_meridian',
      name: 'Orbital Meridian Guild',
      clanName: 'Directorate Meridian',
      archetype: 'spacer_enclave',
      archetypeLabel: WORLD_ARCHETYPE_LABELS.spacer_enclave,
      iconKind: 'spacer_citadel',
      colorHex: '#06b6d4',
      bannerMotto: 'Precision from orbit; mercy is unbudgeted.',
      ruler: makeLeader('orbital_meridian', false, 4),
      heir: makeLeader('orbital_meridian', true, 4),
      militaryPower: 79 + rngInt(rng, -3, 5),
      treasurySilver: 5600 + rngInt(rng, -300, 600),
      aggression: 0.44,
      techLevel: 'spacer',
      playerStanding: 8,
      playerTreaty: 'neutral',
      vassalOfFactionId: null,
      tributeSilverPerCycle: 0,
      tradeSpecialties: ['Bionic Limbs', 'Charge Rifles', 'Hi-Tech Components', 'Neural AI Chips'],
      raidStyle: 'drop_pod_strike',
      capitalSettlementId: 'meridian_arcology',
    },
    {
      id: 'sacred_citadel_order',
      name: 'Sanctuary of Dawn',
      clanName: 'Matriarchate of Dawn',
      archetype: 'sacred_citadel',
      archetypeLabel: WORLD_ARCHETYPE_LABELS.sacred_citadel,
      iconKind: 'sacred_spire',
      colorHex: '#a855f7',
      bannerMotto: 'Wisdom outlasts iron and fire alike.',
      ruler: makeLeader('sacred_citadel_order', false, 5),
      heir: makeLeader('sacred_citadel_order', true, 5),
      militaryPower: 52 + rngInt(rng, -4, 5),
      treasurySilver: 3100 + rngInt(rng, -200, 400),
      aggression: 0.28,
      techLevel: 'archotech',
      playerStanding: 30,
      playerTreaty: 'trade_pact',
      vassalOfFactionId: null,
      tributeSilverPerCycle: 0,
      tradeSpecialties: ['Knowledge Books', 'Ancient Relics', 'Matriarch Scrolls', 'AI Creed Texts'],
      raidStyle: 'zealot_crusade',
      capitalSettlementId: 'sanctuary_of_dawn',
    },
  ];

  // 6. Place Home Colony + 10 Named World Settlements deterministically without overlap
  const occupied = new Set<string>();
  const pickTileNear = (
    preferred: WorldCoord,
    radius: number,
    predicate: (tile: WorldRegionTile) => boolean,
    fallbackEnsureTerrain?: WorldTerrainType
  ): WorldCoord => {
    const candidates: Array<{ x: number; y: number; score: number }> = [];
    for (let y = 0; y < GRAND_WORLD_HEIGHT; y++) {
      for (let x = 0; x < GRAND_WORLD_WIDTH; x++) {
        if (occupied.has(coordKey(x, y))) continue;
        const d = manhattan({ x, y }, preferred);
        if (d > radius) continue;
        const t = tiles[y][x];
        if (!predicate(t)) continue;
        const jitter = ((hashNumbers(normSeed, 404, x, y) % 100) / 100) * 0.45;
        candidates.push({ x, y, score: d + jitter });
      }
    }
    candidates.sort((a, b) => a.score - b.score || a.y - b.y || a.x - b.x);
    if (candidates.length > 0) {
      return { x: candidates[0].x, y: candidates[0].y };
    }
    // Guaranteed fallback at preferred coordinate
    const fx = clamp(preferred.x, 1, GRAND_WORLD_WIDTH - 2);
    const fy = clamp(preferred.y, 1, GRAND_WORLD_HEIGHT - 2);
    if (fallbackEnsureTerrain) {
      tiles[fy][fx].terrain = fallbackEnsureTerrain;
      tiles[fy][fx].movementCost = BASE_TERRAIN_MOVEMENT_DAYS[fallbackEnsureTerrain];
    }
    return { x: fx, y: fy };
  };

  // Home Colony cleanly on a river/coastal frontier land node in Whispering River Delta
  const homeCoord = pickTileNear(
    { x: 3, y: riverMouthY + 1 },
    2,
    (t) => t.terrain !== 'ocean' && t.terrain !== 'mountain' && hasAdjacentWater(tiles, t.x, t.y),
    'plains'
  );
  // Guarantee Home Colony sits on non-ocean frontier land with direct river/coastal dock access
  if (tiles[homeCoord.y][homeCoord.x].terrain === 'ocean' || tiles[homeCoord.y][homeCoord.x].terrain === 'mountain') {
    tiles[homeCoord.y][homeCoord.x].terrain = 'plains';
    tiles[homeCoord.y][homeCoord.x].movementCost = BASE_TERRAIN_MOVEMENT_DAYS.plains;
  }
  tiles[homeCoord.y][homeCoord.x].regionId = 'whispering_river_delta';
  if (!hasAdjacentWater(tiles, homeCoord.x, homeCoord.y)) {
    const wy = clamp(homeCoord.y - 1, 0, GRAND_WORLD_HEIGHT - 1);
    setRiver(homeCoord.x, wy);
  }
  occupied.add(coordKey(homeCoord.x, homeCoord.y));

  interface SettlementSpec {
    id: string;
    name: string;
    factionId: string;
    isCapital: boolean;
    archetype: WorldPowerArchetype;
    iconKind: SettlementIconKind;
    preferred: WorldCoord;
    regionId: string;
    requireWaterAdj?: boolean;
    exactCoord?: WorldCoord;
    prosperity: number;
    garrisonStrength: number;
    goodsSold: string[];
    goodsDemanded: string[];
    fallbackTerrain: WorldTerrainType;
  }

  // Ensure Viking fjord coastal land tiles exist near (4,0)/(3,1)/(2,2) adjacent to sea lane
  const vikingCapPreferred: WorldCoord = { x: 4, y: 1 };
  tiles[1][2].terrain = 'ocean';
  tiles[1][2].hasSeaLane = true;
  tiles[0][3].terrain = 'ocean';
  tiles[0][3].hasSeaLane = true;
  tiles[0][4].terrain = 'ocean';
  tiles[0][4].hasSeaLane = true;
  tiles[1][3].terrain = 'tundra';
  tiles[1][3].regionId = 'frostfjord_coast';
  tiles[1][4].terrain = 'tundra';
  tiles[1][4].regionId = 'frostfjord_coast';
  tiles[2][2].terrain = 'tundra';
  tiles[2][2].regionId = 'frostfjord_coast';

  const settlementSpecs: SettlementSpec[] = [
    {
      id: 'ironcrown_keep',
      name: 'Ironcrown Keep',
      factionId: 'ironcrown_kingdom',
      isCapital: true,
      archetype: 'feudal_kingdom',
      iconKind: 'castle',
      preferred: { x: 12, y: 1 },
      regionId: 'ironcrown_highlands',
      prosperity: 84,
      garrisonStrength: 78,
      goodsSold: ['Cut Stone', 'Tempered Steel', 'Chronicle Books'],
      goodsDemanded: ['Winter Furs', 'Hi-Tech Components'],
      fallbackTerrain: 'plains',
    },
    {
      id: 'highbridge_bastion',
      name: 'Highbridge Bastion',
      factionId: 'ironcrown_kingdom',
      isCapital: false,
      archetype: 'feudal_kingdom',
      iconKind: 'castle',
      preferred: { x: 9, y: 4 },
      regionId: 'ironcrown_highlands',
      requireWaterAdj: true,
      prosperity: 66,
      garrisonStrength: 62,
      goodsSold: ['Grain', 'Cut Stone', 'Iron Shields'],
      goodsDemanded: ['Medicine', 'Chemfuel'],
      fallbackTerrain: 'plains',
    },
    {
      id: 'solstice_citadel',
      name: 'Solstice Citadel',
      factionId: 'golden_sun_realm',
      isCapital: true,
      archetype: 'feudal_kingdom',
      iconKind: 'castle',
      preferred: { x: 10, y: 8 },
      regionId: 'golden_sun_plains',
      prosperity: 88,
      garrisonStrength: 76,
      goodsSold: ['Golden Grain', 'Warhorses', 'Illuminated Books'],
      goodsDemanded: ['Hi-Tech Components', 'Winter Furs'],
      fallbackTerrain: 'plains',
    },
    {
      id: 'sunford_crossing',
      name: 'Sunford Crossing',
      factionId: 'golden_sun_realm',
      isCapital: false,
      archetype: 'feudal_kingdom',
      iconKind: 'castle',
      preferred: { x: 8, y: 5 },
      regionId: 'golden_sun_plains',
      prosperity: 72,
      garrisonStrength: 58,
      goodsSold: ['Grain', 'Fine Wine', 'Draft Horses'],
      goodsDemanded: ['Cut Stone', 'Steel'],
      fallbackTerrain: 'plains',
    },
    {
      id: 'skaldfjord_hall',
      name: 'Skaldfjord Hall',
      factionId: 'frostfjord_clans',
      isCapital: true,
      archetype: 'viking_clan',
      iconKind: 'longship_fjord',
      preferred: vikingCapPreferred,
      regionId: 'frostfjord_coast',
      requireWaterAdj: true,
      prosperity: 74,
      garrisonStrength: 75,
      goodsSold: ['Winter Furs', 'Iron Ingots', 'Longship Oars'],
      goodsDemanded: ['Grain', 'Fine Wine'],
      fallbackTerrain: 'tundra',
    },
    {
      id: 'rimekeel_anchorage',
      name: 'Rimekeel Anchorage',
      factionId: 'frostfjord_clans',
      isCapital: false,
      archetype: 'viking_clan',
      iconKind: 'longship_fjord',
      preferred: { x: 2, y: 2 },
      regionId: 'frostfjord_coast',
      requireWaterAdj: true,
      prosperity: 60,
      garrisonStrength: 60,
      goodsSold: ['Whale Oil', 'Winter Furs', 'Timber'],
      goodsDemanded: ['Grain', 'Steel'],
      fallbackTerrain: 'tundra',
    },
    {
      id: 'redrock_gulch',
      name: 'Redrock Gulch',
      factionId: 'red_dust_cartel',
      isCapital: true,
      archetype: 'outlaw_syndicate',
      iconKind: 'canyon_fort',
      preferred: { x: 6, y: 9 },
      regionId: 'sunscorch_badlands',
      prosperity: 62,
      garrisonStrength: 66,
      goodsSold: ['Chemfuel', 'Black-Market Weapons', 'Hired Mercenaries'],
      goodsDemanded: ['Grain', 'Medicine'],
      fallbackTerrain: 'desert',
    },
    {
      id: 'meridian_arcology',
      name: 'Meridian Arcology',
      factionId: 'orbital_meridian',
      isCapital: true,
      archetype: 'spacer_enclave',
      iconKind: 'spacer_citadel',
      preferred: { x: 14, y: 5 },
      regionId: 'meridian_spire_plateau',
      prosperity: 94,
      garrisonStrength: 90,
      goodsSold: ['Bionic Limbs', 'Charge Rifles', 'Hi-Tech Components', 'Neural AI Chips'],
      goodsDemanded: ['Ancient Relics', 'Silver', 'Knowledge Books'],
      fallbackTerrain: 'ruins',
    },
    {
      id: 'sanctuary_of_dawn',
      name: 'Sanctuary of Dawn',
      factionId: 'sacred_citadel_order',
      isCapital: true,
      archetype: 'sacred_citadel',
      iconKind: 'sacred_spire',
      preferred: islandCoord,
      exactCoord: islandCoord,
      regionId: 'sunken_vault_archipelago',
      requireWaterAdj: true,
      prosperity: 78,
      garrisonStrength: 58,
      goodsSold: ['Knowledge Books', 'Ancient Relics', 'Matriarch Blessings'],
      goodsDemanded: ['Grain', 'Timber', 'Silver'],
      fallbackTerrain: 'ruins',
    },
    {
      id: 'singularity_spire',
      name: 'Singularity Spire',
      factionId: 'sacred_citadel_order',
      isCapital: false,
      archetype: 'sacred_citadel',
      iconKind: 'sacred_spire',
      preferred: { x: 13, y: 10 },
      regionId: 'meridian_spire_plateau',
      prosperity: 75,
      garrisonStrength: 62,
      goodsSold: ['AI Creed Manuscripts', 'Knowledge Books', 'Relic Cores'],
      goodsDemanded: ['Hi-Tech Components', 'Grain'],
      fallbackTerrain: 'ruins',
    },
  ];

  const settlements: WorldSettlement[] = [
    {
      id: 'home_colony',
      name: 'Frontier Home Colony',
      factionId: PLAYER_FACTION_ID,
      isPlayerHome: true,
      isCapital: true,
      archetype: 'player_colony',
      iconKind: 'home_colony',
      x: homeCoord.x,
      y: homeCoord.y,
      regionId: tiles[homeCoord.y][homeCoord.x].regionId,
      prosperity: 50,
      garrisonStrength: 45,
      hasPortAccess: hasAdjacentWater(tiles, homeCoord.x, homeCoord.y),
      hasRoadAccess: true,
      goodsSold: ['Timber', 'Frontier Crafts', 'Meals'],
      goodsDemanded: ['Hi-Tech Components', 'Knowledge Books', 'Steel'],
      razed: false,
    },
  ];
  tiles[homeCoord.y][homeCoord.x].settlementId = 'home_colony';
  tiles[homeCoord.y][homeCoord.x].ownerFactionId = PLAYER_FACTION_ID;

  for (const spec of settlementSpecs) {
    let pos: WorldCoord;
    if (spec.exactCoord) {
      pos = { ...spec.exactCoord };
    } else {
      pos = pickTileNear(
        spec.preferred,
        2,
        (t) =>
          t.terrain !== 'ocean' &&
          t.terrain !== 'mountain' &&
          (!spec.requireWaterAdj || hasAdjacentWater(tiles, t.x, t.y)),
        spec.fallbackTerrain
      );
      if (spec.requireWaterAdj && !hasAdjacentWater(tiles, pos.x, pos.y)) {
        pos = { ...spec.preferred };
        if (tiles[pos.y][pos.x].terrain === 'ocean' || tiles[pos.y][pos.x].terrain === 'mountain') {
          tiles[pos.y][pos.x].terrain = spec.fallbackTerrain;
          tiles[pos.y][pos.x].movementCost = BASE_TERRAIN_MOVEMENT_DAYS[spec.fallbackTerrain];
        }
      }
    }
    occupied.add(coordKey(pos.x, pos.y));
    if (tiles[pos.y][pos.x].terrain === 'ocean' || tiles[pos.y][pos.x].terrain === 'mountain') {
      tiles[pos.y][pos.x].terrain = spec.fallbackTerrain;
      tiles[pos.y][pos.x].movementCost = BASE_TERRAIN_MOVEMENT_DAYS[spec.fallbackTerrain];
    }
    tiles[pos.y][pos.x].regionId = spec.regionId;
    tiles[pos.y][pos.x].settlementId = spec.id;
    tiles[pos.y][pos.x].ownerFactionId = spec.factionId;

    settlements.push({
      id: spec.id,
      name: spec.name,
      factionId: spec.factionId,
      isPlayerHome: false,
      isCapital: spec.isCapital,
      archetype: spec.archetype,
      iconKind: spec.iconKind,
      x: pos.x,
      y: pos.y,
      regionId: spec.regionId,
      prosperity: spec.prosperity + rngInt(rng, -5, 6),
      garrisonStrength: spec.garrisonStrength + rngInt(rng, -4, 6),
      hasPortAccess: hasAdjacentWater(tiles, pos.x, pos.y),
      hasRoadAccess: !spec.exactCoord,
      goodsSold: [...spec.goodsSold],
      goodsDemanded: [...spec.goodsDemanded],
      razed: false,
    });
  }

  // 7. Carve Trade Road Network connecting all mainland settlements
  const byId = new Map(settlements.map((s) => [s.id, s]));
  const roadPairs: Array<[string, string]> = [
    ['home_colony', 'highbridge_bastion'],
    ['highbridge_bastion', 'ironcrown_keep'],
    ['highbridge_bastion', 'sunford_crossing'],
    ['sunford_crossing', 'solstice_citadel'],
    ['home_colony', 'redrock_gulch'],
    ['redrock_gulch', 'solstice_citadel'],
    ['solstice_citadel', 'meridian_arcology'],
    ['solstice_citadel', 'singularity_spire'],
    ['ironcrown_keep', 'skaldfjord_hall'],
    ['skaldfjord_hall', 'rimekeel_anchorage'],
  ];
  for (const [aId, bId] of roadPairs) {
    const a = byId.get(aId);
    const b = byId.get(bId);
    if (a && b) {
      carveTradeRoad(tiles, { x: a.x, y: a.y }, { x: b.x, y: b.y });
    }
  }
  for (const s of settlements) {
    s.hasRoadAccess = tiles[s.y][s.x].hasTradeRoad;
    s.hasPortAccess = hasAdjacentWater(tiles, s.x, s.y);
  }

  // 8. Place 5 Discoverable Frontier Points of Interest (POIs)
  interface PoiSpec {
    id: string;
    name: string;
    kind: WorldPoiKind;
    preferred: WorldCoord;
    requiresSeaAccess: boolean;
    dangerRating: number;
    rewardPreview: string[];
    loreBlurb: string;
    forceTerrain?: WorldTerrainType;
  }

  const poiSpecs: PoiSpec[] = [
    {
      id: 'poi_archotech_vault',
      name: 'Vault of the Silent Lens',
      kind: 'archotech_vault',
      preferred: { x: 14, y: 2 },
      requiresSeaAccess: false,
      dangerRating: 5,
      rewardPreview: ['Archotech Shard', 'Neural AI Chip', 'Rare Blueprints'],
      loreBlurb: 'Sealed pre-collapse chamber humming beneath the northeastern ridge.',
      forceTerrain: 'ruins',
    },
    {
      id: 'poi_sunken_longship',
      name: 'Wreck of the Icefang',
      kind: 'sunken_longship',
      preferred: { x: 1, y: 7 },
      requiresSeaAccess: true,
      dangerRating: 3,
      rewardPreview: ['Viking Silver Hoard', 'Runed Battleaxe', 'Winter Furs'],
      loreBlurb: 'Storm-broken dragon prow wedged along the western sea lane reefs.',
      forceTerrain: 'ocean',
    },
    {
      id: 'poi_bionic_lab',
      name: 'Relay Station Zero-4',
      kind: 'bionic_lab',
      preferred: { x: 14, y: 8 },
      requiresSeaAccess: false,
      dangerRating: 4,
      rewardPreview: ['Bionic Arm', 'Hi-Tech Components', 'Glitterworld Medicine'],
      loreBlurb: 'Derelict orbital medical annex still powered by decaying RTG cells.',
      forceTerrain: 'ruins',
    },
    {
      id: 'poi_lost_library',
      name: 'Ashen Scriptorium',
      kind: 'lost_library',
      preferred: { x: 6, y: 3 },
      requiresSeaAccess: false,
      dangerRating: 2,
      rewardPreview: ['Knowledge Books', 'Historical Scrolls', 'Royal Maps'],
      loreBlurb: 'Half-overgrown river abbey preserving centuries of frontier treaties.',
      forceTerrain: 'ruins',
    },
    {
      id: 'poi_kings_barrow',
      name: 'Barrow of the First Crown',
      kind: 'ancient_barrow',
      preferred: { x: 8, y: 10 },
      requiresSeaAccess: false,
      dangerRating: 3,
      rewardPreview: ['Royal Silver', 'Masterwork Broadsword', 'Ancient Relic'],
      loreBlurb: 'Desert tomb overlooking the borderlands between Badlands and Golden Plains.',
      forceTerrain: 'ruins',
    },
  ];

  const pois: WorldPointOfInterest[] = [];
  for (const pSpec of poiSpecs) {
    const pos = pickTileNear(
      pSpec.preferred,
      2,
      (t) =>
        pSpec.requiresSeaAccess
          ? t.terrain === 'ocean' && t.hasSeaLane
          : t.terrain !== 'ocean' && t.terrain !== 'mountain',
      pSpec.forceTerrain
    );
    occupied.add(coordKey(pos.x, pos.y));
    if (pSpec.forceTerrain && tiles[pos.y][pos.x].terrain !== pSpec.forceTerrain) {
      if (pSpec.requiresSeaAccess) {
        tiles[pos.y][pos.x].terrain = 'ocean';
        tiles[pos.y][pos.x].hasSeaLane = true;
      } else {
        tiles[pos.y][pos.x].terrain = pSpec.forceTerrain;
      }
      tiles[pos.y][pos.x].movementCost = BASE_TERRAIN_MOVEMENT_DAYS[tiles[pos.y][pos.x].terrain];
    }
    tiles[pos.y][pos.x].poiId = pSpec.id;
    pois.push({
      id: pSpec.id,
      name: pSpec.name,
      kind: pSpec.kind,
      kindLabel: WORLD_POI_KIND_LABELS[pSpec.kind],
      x: pos.x,
      y: pos.y,
      regionId: tiles[pos.y][pos.x].regionId,
      discovered: pSpec.id === 'poi_lost_library', // One nearby rumor visible on Day 0
      explored: false,
      dangerRating: pSpec.dangerRating,
      requiresSeaAccess: pSpec.requiresSeaAccess,
      rewardPreview: [...pSpec.rewardPreview],
      loreBlurb: pSpec.loreBlurb,
    });
  }

  // 9. Assign territorial control (Clan & Kingdom Borders) across the 16x12 continent
  for (let y = 0; y < GRAND_WORLD_HEIGHT; y++) {
    for (let x = 0; x < GRAND_WORLD_WIDTH; x++) {
      const tile = tiles[y][x];
      if (tile.settlementId) continue;

      let bestOwner: string | null = null;
      let bestScore = Infinity;

      for (const s of settlements) {
        const d = manhattan({ x, y }, { x: s.x, y: s.y });
        const maxReach = s.isPlayerHome ? 1 : s.isCapital ? 4 : 3;
        if (d > maxReach) continue;

        // Open ocean only claimed near Viking ports or Archipelago island
        if (tile.terrain === 'ocean') {
          if (s.archetype !== 'viking_clan' && s.archetype !== 'sacred_citadel') continue;
          if (d > 2) continue;
        }
        const score = d - (s.isCapital ? 0.35 : 0);
        if (score < bestScore) {
          bestScore = score;
          bestOwner = s.factionId;
        }
      }
      tile.ownerFactionId = bestOwner;
    }
  }

  // Guarantee desert and forest presence on every seed (all 8 terrain types present)
  let hasDesert = false;
  let hasForest = false;
  for (let y = 0; y < GRAND_WORLD_HEIGHT; y++) {
    for (let x = 0; x < GRAND_WORLD_WIDTH; x++) {
      if (tiles[y][x].terrain === 'desert') hasDesert = true;
      if (tiles[y][x].terrain === 'forest') hasForest = true;
    }
  }
  if (!hasDesert) {
    const dTile = tiles[9][7];
    if (dTile && dTile.terrain !== 'ocean' && !dTile.settlementId && !dTile.poiId) {
      dTile.terrain = 'desert';
      dTile.movementCost = BASE_TERRAIN_MOVEMENT_DAYS.desert;
    }
  }
  if (!hasForest) {
    const fTile = tiles[6][5];
    if (fTile && fTile.terrain !== 'ocean' && !fTile.settlementId && !fTile.poiId) {
      fTile.terrain = 'forest';
      fTile.movementCost = BASE_TERRAIN_MOVEMENT_DAYS.forest;
    }
  }

  // Tally tile counts per region
  const regionMap = new Map(regions.map((r) => [r.id, r]));
  for (let y = 0; y < GRAND_WORLD_HEIGHT; y++) {
    for (let x = 0; x < GRAND_WORLD_WIDTH; x++) {
      const reg = regionMap.get(tiles[y][x].regionId);
      if (reg) reg.tileCount += 1;
    }
  }

  // 10. Initialize bilateral treaties, border tension & dynastic politics among all 6 World Powers
  const treaties: FactionTreaty[] = [];
  const factionById = new Map(factions.map((f) => [f.id, f]));

  const initialPairConfig: Record<
    string,
    { status: DiplomaticTreatyStatus; tension: number; marriage?: boolean; tributePayerId?: string | null; tribute?: number }
  > = {
    'golden_sun_realm::ironcrown_kingdom': { status: 'neutral', tension: 56, marriage: false },
    'frostfjord_clans::ironcrown_kingdom': { status: 'at_war', tension: 82 },
    'frostfjord_clans::sacred_citadel_order': { status: 'embargo', tension: 64 },
    'golden_sun_realm::red_dust_cartel': { status: 'at_war', tension: 78 },
    'golden_sun_realm::sacred_citadel_order': { status: 'allied', tension: 14, marriage: true },
    'orbital_meridian::sacred_citadel_order': { status: 'trade_pact', tension: 22 },
    'ironcrown_kingdom::orbital_meridian': { status: 'trade_pact', tension: 26 },
    'orbital_meridian::red_dust_cartel': { status: 'embargo', tension: 60 },
    'frostfjord_clans::red_dust_cartel': { status: 'trade_pact', tension: 34 },
  };

  for (let i = 0; i < factions.length; i++) {
    for (let j = i + 1; j < factions.length; j++) {
      const [aId, bId, key] = treatyPairKey(factions[i].id, factions[j].id);
      const preset = initialPairConfig[key];
      const status: DiplomaticTreatyStatus = preset ? preset.status : 'neutral';
      const tension = clamp((preset ? preset.tension : 35) + rngInt(rng, -5, 6), 5, 95);
      const dynasticMarriage = Boolean(preset?.marriage);
      const fA = factionById.get(aId)!;
      const fB = factionById.get(bId)!;
      treaties.push({
        id: key,
        factionAId: aId,
        factionBId: bId,
        status,
        borderTension: tension,
        dynasticMarriage,
        marriageDay: dynasticMarriage ? 0 : undefined,
        marriageNote: dynasticMarriage ? buildMarriageNote(fA, fB, 0) : undefined,
        tributePayerId: preset?.tributePayerId ?? null,
        tributeSilverPerTurn: preset?.tribute ?? 0,
        sinceDay: 0,
        warScore: status === 'at_war' ? rngInt(rng, -15, 15) : 0,
      });
    }
  }

  // 11. Opening Chronicle entry
  const initialChronicle: WorldChronicleEvent[] = [
    {
      id: 1,
      day: 0,
      kind: 'diplomacy_treaty',
      headline: `Frontier Charter signed in Whispering River Delta while Frostfjord Longships raid Ironcrown shores.`,
      actorFactionIds: ['frostfjord_clans', 'ironcrown_kingdom'],
      regionId: 'whispering_river_delta',
    },
  ];

  return {
    version: 1,
    seed: cleanSeed,
    width: GRAND_WORLD_WIDTH,
    height: GRAND_WORLD_HEIGHT,
    currentDay: 0,
    lastSteppedDay: 0,
    turnCount: 0,
    nextChronicleId: 2,
    homeColonySettlementId: 'home_colony',
    homeColonyCoord: homeCoord,
    tiles,
    regions,
    factions,
    settlements,
    pois,
    treaties,
    chronicle: initialChronicle,
    tileOwnerDeltas: {},
  };
}

// ============================================================================
// Pure Lookup Helpers
// ============================================================================

export function getWorldTile(world: GrandWorldMapState, x: number, y: number): WorldRegionTile | null {
  if (!inBounds(x, y)) return null;
  return world.tiles[y]?.[x] ?? null;
}

export function getWorldRegionById(
  world: GrandWorldMapState,
  regionId: string
): WorldGeographicRegion | undefined {
  return world.regions.find((r) => r.id === regionId);
}

export function getWorldFactionById(world: GrandWorldMapState, factionId: string): WorldPower | undefined {
  return world.factions.find((f) => f.id === factionId);
}

export function getWorldSettlementById(
  world: GrandWorldMapState,
  settlementId: string
): WorldSettlement | undefined {
  return world.settlements.find((s) => s.id === settlementId);
}

export function getTreatyBetween(
  world: GrandWorldMapState,
  factionAId: string,
  factionBId: string
): FactionTreaty | undefined {
  const [, , key] = treatyPairKey(factionAId, factionBId);
  return world.treaties.find((t) => t.id === key);
}

// ============================================================================
// Multi-Mode Realistic Multi-Day Expedition Route Planner (Pure, Zero Mutation)
// ============================================================================

function resolveEndpoint(
  world: GrandWorldMapState,
  endpoint: WorldCoord | string
): { coord: WorldCoord; settlementId: string | null } | null {
  if (typeof endpoint === 'string') {
    const s = world.settlements.find((item) => item.id === endpoint);
    if (s) return { coord: { x: s.x, y: s.y }, settlementId: s.id };
    const p = world.pois.find((item) => item.id === endpoint);
    if (p) return { coord: { x: p.x, y: p.y }, settlementId: null };
    return null;
  }
  if (!inBounds(endpoint.x, endpoint.y)) return null;
  const tile = world.tiles[endpoint.y][endpoint.x];
  return { coord: { x: endpoint.x, y: endpoint.y }, settlementId: tile.settlementId };
}

function bresenhamLine(from: WorldCoord, to: WorldCoord): WorldCoord[] {
  const path: WorldCoord[] = [];
  let x0 = from.x;
  let y0 = from.y;
  const x1 = to.x;
  const y1 = to.y;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  let guard = 0;
  while (guard < 128) {
    guard++;
    path.push({ x: x0, y: y0 });
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
  return path;
}

function tileStepDaysForMode(
  tile: WorldRegionTile,
  mode: TravelMode,
  isEndpoint: boolean
): number | null {
  const spec = TRAVEL_MODE_SPECS[mode];
  if (mode === 'transport_pod') {
    return 0.95 / spec.speedMultiplier;
  }

  if (mode === 'river_longship') {
    if (tile.terrain === 'ocean') {
      const base = tile.hasSeaLane ? 1.15 : 1.75;
      return base / spec.speedMultiplier;
    }
    if (tile.terrain === 'river') {
      const base = tile.hasSeaLane ? 1.25 : 1.35;
      return base / spec.speedMultiplier;
    }
    if (isEndpoint) {
      return 0.9 / spec.speedMultiplier;
    }
    return null;
  }

  // Land modes: foot_caravan, horse_cavalry, steam_rover
  if (tile.terrain === 'ocean') return null;

  if (mode === 'steam_rover') {
    if (tile.terrain === 'mountain' && !tile.hasTradeRoad) return null;
    let base = BASE_TERRAIN_MOVEMENT_DAYS[tile.terrain];
    if (tile.hasTradeRoad) base *= 0.72;
    else if (tile.terrain === 'plains' || tile.terrain === 'desert') base *= 0.92;
    else if (tile.terrain === 'river') base *= 1.35;
    else if (tile.terrain === 'forest') base *= 1.18;
    return base / spec.speedMultiplier;
  }

  if (mode === 'horse_cavalry') {
    let base = BASE_TERRAIN_MOVEMENT_DAYS[tile.terrain];
    if (tile.hasTradeRoad) base *= 0.78;
    else if (tile.terrain === 'plains') base *= 0.88;
    else if (tile.terrain === 'mountain') base *= 1.12;
    return base / spec.speedMultiplier;
  }

  // foot_caravan
  let base = BASE_TERRAIN_MOVEMENT_DAYS[tile.terrain];
  if (tile.hasTradeRoad) base *= 0.76;
  return base / spec.speedMultiplier;
}

function buildRouteMilestones(
  world: GrandWorldMapState,
  path: WorldCoord[],
  travelDays: number,
  mode: TravelMode,
  hostileSet: Set<string>,
  seed: number
): JourneyMilestone[] {
  if (path.length <= 1 || travelDays <= 0) return [];
  const regionMap = new Map(world.regions.map((r) => [r.id, r]));
  const totalDaysInt = Math.max(1, Math.ceil(travelDays));
  const milestoneCount = Math.min(totalDaysInt, 9);
  const milestones: JourneyMilestone[] = [];
  const mRng = createSeededRng(hashNumbers(world.seed, seed, hashString(mode), path.length, totalDaysInt));

  for (let i = 1; i <= milestoneCount; i++) {
    const dayNum =
      milestoneCount === totalDaysInt ? i : Math.max(1, Math.round((i / milestoneCount) * totalDaysInt));
    const frac = clamp(i / milestoneCount, 0, 1);
    const pIdx = clamp(Math.round(frac * (path.length - 1)), 0, path.length - 1);
    const coord = path[pIdx];
    const tile = world.tiles[coord.y][coord.x];
    const region = regionMap.get(tile.regionId);
    const regionName = region?.name ?? 'Uncharted Frontier';
    const isHostile = tile.ownerFactionId !== null && hostileSet.has(tile.ownerFactionId);
    const roll = mRng();

    let encounterKind: JourneyMilestone['encounterKind'] = 'clear_passage';
    let headline = `Day ${dayNum}: Steady travel through ${regionName} (${WORLD_TERRAIN_LABELS[tile.terrain]}).`;
    let riskPct = 8 + (region?.hazardRiskBonusPct ?? 6);

    if (mode === 'transport_pod') {
      encounterKind = i === milestoneCount ? 'clear_passage' : 'landmark_discovery';
      headline = `Day ${dayNum}: High-altitude pod burn above ${regionName}, clearing terrain barriers.`;
      riskPct = isHostile ? 18 : 6;
    } else if (isHostile && roll < 0.65) {
      encounterKind = 'ambush_threat';
      const owner = world.factions.find((f) => f.id === tile.ownerFactionId);
      headline = `Day ${dayNum}: Hostile scouts of ${owner?.name ?? 'rival raiders'} spotted in ${regionName}.`;
      riskPct = clamp(riskPct + 26, 12, 85);
    } else if (tile.hasSeaLane && mode === 'river_longship' && roll < 0.45) {
      encounterKind = 'weather_delay';
      headline = `Day ${dayNum}: Brisk sea-lane swell off ${regionName}; oarsmen hold formation.`;
      riskPct = clamp(riskPct + 8, 8, 60);
    } else if (tile.hasTradeRoad && roll < 0.45) {
      encounterKind = 'merchant_sighting';
      headline = `Day ${dayNum}: Met fellow trade caravan along the ${regionName} road.`;
      riskPct = clamp(riskPct - 6, 4, 45);
    } else if (tile.poiId && roll < 0.85) {
      encounterKind = 'landmark_discovery';
      headline = `Day ${dayNum}: Expedition charted ancient ruins near ${regionName}.`;
      riskPct = clamp(riskPct + 10, 10, 65);
    } else if (roll < 0.3) {
      encounterKind = 'patrol_check';
      headline = `Day ${dayNum}: Border patrol sighted along ${regionName} ridge.`;
      riskPct = clamp(riskPct + 6, 8, 55);
    }

    milestones.push({
      day: dayNum,
      x: coord.x,
      y: coord.y,
      regionId: tile.regionId,
      regionName,
      terrain: tile.terrain,
      headline,
      encounterKind,
      riskPct,
    });
  }
  return milestones;
}

export function planWorldExpeditionRoute(
  world: GrandWorldMapState,
  fromInput: WorldCoord | string,
  toInput: WorldCoord | string,
  mode: TravelMode,
  options: PlanExpeditionOptions = {}
): WorldExpeditionRoute {
  const spec = TRAVEL_MODE_SPECS[mode];
  const partySize = clamp(Math.trunc(options.partySize ?? 3), 1, 12);
  const cargoCapacityKg = Math.round(spec.baseCargoCapacityKg * (0.65 + partySize * 0.12));

  const fromRes = resolveEndpoint(world, fromInput);
  const toRes = resolveEndpoint(world, toInput);

  const makeBlocked = (
    reason: string,
    fromC: WorldCoord = { x: 0, y: 0 },
    toC: WorldCoord = { x: 0, y: 0 },
    fromSid: string | null = null,
    toSid: string | null = null
  ): WorldExpeditionRoute => ({
    reachable: false,
    blockedReason: reason,
    mode,
    modeLabel: spec.label,
    speedMultiplier: spec.speedMultiplier,
    from: fromC,
    to: toC,
    fromSettlementId: fromSid,
    toSettlementId: toSid,
    path: [],
    tileDistance: 0,
    travelDays: 0,
    chemfuelCost: 0,
    canAffordFuel: true,
    cargoCapacityKg,
    ambushRiskPct: 0,
    usesSeaLanes: false,
    usesTradeRoads: false,
    crossesHostileTerritory: false,
    hostileFactionIds: [],
    traversedRegionIds: [],
    milestones: [],
    summary: reason,
  });

  if (!fromRes || !toRes) {
    return makeBlocked('Origin or destination could not be found on the Grand World Map.');
  }

  const from = fromRes.coord;
  const to = toRes.coord;

  if (from.x === to.x && from.y === to.y) {
    return {
      reachable: true,
      mode,
      modeLabel: spec.label,
      speedMultiplier: spec.speedMultiplier,
      from,
      to,
      fromSettlementId: fromRes.settlementId,
      toSettlementId: toRes.settlementId,
      path: [{ ...from }],
      tileDistance: 0,
      travelDays: 0,
      chemfuelCost: 0,
      canAffordFuel: true,
      cargoCapacityKg,
      ambushRiskPct: 0,
      usesSeaLanes: false,
      usesTradeRoads: false,
      crossesHostileTerritory: false,
      hostileFactionIds: [],
      traversedRegionIds: [world.tiles[from.y][from.x].regionId],
      milestones: [],
      summary: `${spec.label} is already stationed at the destination.`,
    };
  }

  // Validate Longship endpoint anchorage upfront for crisp feedback
  if (mode === 'river_longship') {
    const startTile = world.tiles[from.y][from.x];
    const endTile = world.tiles[to.y][to.x];
    const startHasWater = isWaterTile(startTile) || hasAdjacentWater(world.tiles, from.x, from.y);
    const endHasWater = isWaterTile(endTile) || hasAdjacentWater(world.tiles, to.x, to.y);
    if (!startHasWater) {
      return makeBlocked(
        'Origin has no navigable river or coastal anchorage for a River Longship.',
        from,
        to,
        fromRes.settlementId,
        toRes.settlementId
      );
    }
    if (!endHasWater) {
      return makeBlocked(
        'Destination has no navigable river or coastal anchorage for a River Longship.',
        from,
        to,
        fromRes.settlementId,
        toRes.settlementId
      );
    }
  }

  let path: WorldCoord[] = [];
  let totalDays = 0;

  if (mode === 'transport_pod') {
    path = bresenhamLine(from, to);
    const steps = Math.max(1, path.length - 1);
    const euclid = Math.hypot(to.x - from.x, to.y - from.y);
    totalDays = Math.max(0.4, round1((Math.max(steps, euclid) * 0.95) / spec.speedMultiplier));
  } else {
    // Deterministic Dijkstra / A* over the 16x12 grid
    const total = GRAND_WORLD_WIDTH * GRAND_WORLD_HEIGHT;
    const gScore = new Float64Array(total).fill(Infinity);
    const fScore = new Float64Array(total).fill(Infinity);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const open: number[] = [];

    const idxOf = (x: number, y: number) => y * GRAND_WORLD_WIDTH + x;
    const startIdx = idxOf(from.x, from.y);
    const goalIdx = idxOf(to.x, to.y);
    gScore[startIdx] = 0;
    fScore[startIdx] = (manhattan(from, to) * 0.7) / spec.speedMultiplier;
    open.push(startIdx);

    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    while (open.length > 0) {
      let bestPos = 0;
      for (let i = 1; i < open.length; i++) {
        const a = open[i];
        const b = open[bestPos];
        if (fScore[a] < fScore[b] || (fScore[a] === fScore[b] && a < b)) {
          bestPos = i;
        }
      }
      const current = open.splice(bestPos, 1)[0];
      if (current === goalIdx) break;
      if (closed[current]) continue;
      closed[current] = 1;

      const cx = current % GRAND_WORLD_WIDTH;
      const cy = Math.floor(current / GRAND_WORLD_WIDTH);

      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const nIdx = idxOf(nx, ny);
        if (closed[nIdx]) continue;

        const nextTile = world.tiles[ny][nx];
        const isGoal = nIdx === goalIdx;

        // Prevent River Longship from stepping directly from a land start tile to a land goal tile without water
        if (mode === 'river_longship' && !isWaterTile(nextTile) && !isGoal) {
          continue;
        }
        if (mode === 'river_longship' && !isWaterTile(world.tiles[cy][cx]) && !isWaterTile(nextTile)) {
          continue;
        }

        const stepDays = tileStepDaysForMode(nextTile, mode, isGoal);
        if (stepDays === null) continue;

        const tentative = gScore[current] + stepDays;
        if (tentative < gScore[nIdx]) {
          cameFrom[nIdx] = current;
          gScore[nIdx] = tentative;
          fScore[nIdx] = tentative + (manhattan({ x: nx, y: ny }, to) * 0.65) / spec.speedMultiplier;
          if (!open.includes(nIdx)) open.push(nIdx);
        }
      }
    }

    if (cameFrom[goalIdx] === -1) {
      const reason =
        mode === 'river_longship'
          ? 'No connected river or sea-lane waterway links origin and destination.'
          : mode === 'steam_rover'
          ? 'Open ocean or impassable roadless mountains block Steam Rover passage.'
          : 'Open ocean blocks overland passage; use a River Longship or Transport Pod.';
      return makeBlocked(reason, from, to, fromRes.settlementId, toRes.settlementId);
    }

    const rev: WorldCoord[] = [];
    let cur = goalIdx;
    while (cur !== -1) {
      rev.push({ x: cur % GRAND_WORLD_WIDTH, y: Math.floor(cur / GRAND_WORLD_WIDTH) });
      if (cur === startIdx) break;
      cur = cameFrom[cur];
    }
    path = rev.reverse();
    totalDays = Math.max(0.5, round1(gScore[goalIdx]));
  }

  const tileDistance = Math.max(0, path.length - 1);

  // Real Chemfuel costs (zero for Foot/Horse/Longship; real fuel burn for Steam Rover & Transport Pod)
  let chemfuelCost = 0;
  if (mode === 'steam_rover') {
    let roughTiles = 0;
    for (let i = 1; i < path.length; i++) {
      const t = world.tiles[path[i].y][path[i].x];
      if (!t.hasTradeRoad && (t.terrain === 'desert' || t.terrain === 'tundra' || t.terrain === 'forest')) {
        roughTiles++;
      }
    }
    chemfuelCost = spec.baseChemfuelCost + tileDistance * spec.chemfuelPerTile + roughTiles;
  } else if (mode === 'transport_pod') {
    chemfuelCost = spec.baseChemfuelCost + tileDistance * spec.chemfuelPerTile;
  }

  const canAffordFuel =
    options.availableChemfuel === undefined ? true : options.availableChemfuel >= chemfuelCost;

  // Evaluate sea lanes, trade roads, regions traversed, hostile turf, and ambush risk
  const regionSet = new Set<string>();
  const hostileSet = new Set<string>();
  const factionById = new Map(world.factions.map((f) => [f.id, f]));
  const regionById = new Map(world.regions.map((r) => [r.id, r]));

  let usesSeaLanes = false;
  let usesTradeRoads = false;
  let roadTileCount = 0;
  let hazardSum = 0;

  for (let i = 0; i < path.length; i++) {
    const t = world.tiles[path[i].y][path[i].x];
    regionSet.add(t.regionId);
    if (t.hasSeaLane && isWaterTile(t)) usesSeaLanes = true;
    if (t.hasTradeRoad) {
      usesTradeRoads = true;
      roadTileCount++;
    }
    const reg = regionById.get(t.regionId);
    if (reg) hazardSum += reg.hazardRiskBonusPct;

    if (t.ownerFactionId && t.ownerFactionId !== PLAYER_FACTION_ID) {
      const f = factionById.get(t.ownerFactionId);
      if (f && (f.playerTreaty === 'at_war' || f.playerStanding <= -25 || f.archetype === 'outlaw_syndicate')) {
        hostileSet.add(f.id);
      }
    }
  }

  const avgRegionHazard = path.length > 0 ? hazardSum / path.length : 6;
  const roadRatio = path.length > 0 ? roadTileCount / path.length : 0;

  let ambushRiskPct = Math.round(avgRegionHazard + tileDistance * 1.4);
  if (hostileSet.size > 0) ambushRiskPct += 18 + (hostileSet.size - 1) * 8;
  if (roadRatio >= 0.6 && mode !== 'river_longship' && mode !== 'transport_pod') ambushRiskPct -= 8;
  if (mode === 'horse_cavalry') ambushRiskPct -= 6;
  if (mode === 'foot_caravan') ambushRiskPct += 5;
  if (mode === 'steam_rover') ambushRiskPct -= 4;
  if (mode === 'transport_pod') ambushRiskPct = Math.round(5 + hostileSet.size * 6);
  ambushRiskPct = clamp(ambushRiskPct, 4, 92);

  const milestones = buildRouteMilestones(
    world,
    path,
    totalDays,
    mode,
    hostileSet,
    options.seed ?? world.currentDay + 17
  );

  const summary =
    `${spec.label}: ${tileDistance} tiles, ${totalDays.toFixed(1)} days, ` +
    `${chemfuelCost} Chemfuel, ${cargoCapacityKg} kg cap, ${ambushRiskPct}% ambush risk.`;

  return {
    reachable: true,
    mode,
    modeLabel: spec.label,
    speedMultiplier: spec.speedMultiplier,
    from,
    to,
    fromSettlementId: fromRes.settlementId,
    toSettlementId: toRes.settlementId,
    path,
    tileDistance,
    travelDays: totalDays,
    chemfuelCost,
    canAffordFuel,
    cargoCapacityKg,
    ambushRiskPct,
    usesSeaLanes,
    usesTradeRoads,
    crossesHostileTerritory: hostileSet.size > 0,
    hostileFactionIds: [...hostileSet],
    traversedRegionIds: [...regionSet],
    milestones,
    summary,
  };
}

export function createActiveWorldExpedition(
  world: GrandWorldMapState,
  params: CreateExpeditionParams
): ActiveWorldExpedition {
  const route = planWorldExpeditionRoute(world, params.from, params.to, params.mode, {
    partySize: params.partyIds.length || 3,
    availableChemfuel: params.availableChemfuel,
    seed: params.seed,
  });
  return {
    id: params.id,
    label: params.label,
    purpose: params.purpose,
    partyIds: [...params.partyIds],
    mode: params.mode,
    route,
    departedDay: params.departedDay,
    elapsedDays: 0,
    etaDaysRemaining: route.travelDays,
    progressPct: route.travelDays <= 0 ? 100 : 0,
    currentPos: { ...route.from },
    status: route.travelDays <= 0 ? 'arrived' : 'en_route',
    carriedFuelSpent: route.reachable ? route.chemfuelCost : 0,
    cargoLoadKg: clamp(params.cargoLoadKg ?? 0, 0, route.cargoCapacityKg),
  };
}

export function advanceWorldExpedition(
  expedition: ActiveWorldExpedition,
  deltaDays: number
): ActiveWorldExpedition {
  if (!expedition.route.reachable || expedition.status === 'completed') {
    return { ...expedition };
  }
  const safeDelta = Math.max(0, Number.isFinite(deltaDays) ? deltaDays : 0);
  const total = Math.max(0.1, expedition.route.travelDays);
  const nextElapsed = round1(Math.min(total, expedition.elapsedDays + safeDelta));
  const etaDaysRemaining = round1(Math.max(0, total - nextElapsed));
  const progressPct = Math.round(clamp((nextElapsed / total) * 100, 0, 100));
  const path = expedition.route.path;
  const pIdx =
    path.length > 0 ? clamp(Math.round((progressPct / 100) * (path.length - 1)), 0, path.length - 1) : 0;
  const currentPos = path[pIdx] ? { ...path[pIdx] } : { ...expedition.currentPos };
  const status: ActiveWorldExpedition['status'] =
    etaDaysRemaining <= 0
      ? expedition.status === 'returning'
        ? 'completed'
        : 'arrived'
      : expedition.status;

  return {
    ...expedition,
    elapsedDays: nextElapsed,
    etaDaysRemaining,
    progressPct,
    currentPos,
    status,
  };
}

// ============================================================================
// Autonomous Living Overworld Simulation: stepGrandWorldTurn
// ============================================================================

function pushChronicleEvent(
  world: GrandWorldMapState,
  event: Omit<WorldChronicleEvent, 'id'>
): WorldChronicleEvent {
  const full: WorldChronicleEvent = {
    id: world.nextChronicleId++,
    ...event,
  };
  world.chronicle.push(full);
  if (world.chronicle.length > GRAND_WORLD_MAX_CHRONICLE_EVENTS) {
    world.chronicle.splice(0, world.chronicle.length - GRAND_WORLD_MAX_CHRONICLE_EVENTS);
  }
  return full;
}

function setTileOwnerWithDelta(
  world: GrandWorldMapState,
  x: number,
  y: number,
  newOwnerId: string | null
): void {
  const tile = world.tiles[y][x];
  if (tile.ownerFactionId === newOwnerId) return;
  tile.ownerFactionId = newOwnerId;
  world.tileOwnerDeltas[coordKey(x, y)] = newOwnerId;
}

function findContestedBorderTile(
  world: GrandWorldMapState,
  winnerId: string,
  loserId: string,
  rng: () => number
): WorldRegionTile | null {
  const adjacent: WorldRegionTile[] = [];
  const fallback: WorldRegionTile[] = [];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (let y = 0; y < GRAND_WORLD_HEIGHT; y++) {
    for (let x = 0; x < GRAND_WORLD_WIDTH; x++) {
      const tile = world.tiles[y][x];
      if (tile.ownerFactionId !== loserId) continue;
      if (tile.settlementId) {
        const s = getWorldSettlementById(world, tile.settlementId);
        // Never capture capital in a minor skirmish; allow border towns only if warScore is extreme
        if (s?.isCapital) continue;
      }
      let touchesWinner = false;
      for (const [dx, dy] of dirs) {
        if (inBounds(x + dx, y + dy) && world.tiles[y + dy][x + dx].ownerFactionId === winnerId) {
          touchesWinner = true;
          break;
        }
      }
      if (touchesWinner) adjacent.push(tile);
      else if (tile.terrain !== 'ocean' && !tile.settlementId) fallback.push(tile);
    }
  }
  if (adjacent.length > 0) return rngPick(rng, adjacent);
  if (fallback.length > 0) return rngPick(rng, fallback);
  return null;
}

function runSingleWorldTurn(
  world: GrandWorldMapState,
  turnDay: number,
  turnSeed: number,
  newEvents: WorldChronicleEvent[],
  territorialShifts: TerritorialShiftRecord[]
): void {
  const rng = createSeededRng(hashNumbers(world.seed, turnSeed, turnDay, world.turnCount + 1));
  const factionById = new Map(world.factions.map((f) => [f.id, f]));

  // 1. Collect tribute from vassals & minor passive treasury/power drift
  for (const treaty of world.treaties) {
    if (treaty.status === 'vassal' && treaty.tributePayerId && treaty.tributeSilverPerTurn > 0) {
      const payer = factionById.get(treaty.tributePayerId);
      const overlordId = treaty.tributePayerId === treaty.factionAId ? treaty.factionBId : treaty.factionAId;
      const overlord = factionById.get(overlordId);
      if (payer && overlord) {
        const paid = Math.min(payer.treasurySilver, treaty.tributeSilverPerTurn);
        payer.treasurySilver = Math.max(200, payer.treasurySilver - paid);
        overlord.treasurySilver += paid;
      }
    }
  }

  // 2. Viking Longship Coastal Raid (Frostfjord Longships)
  const vikings = factionById.get('frostfjord_clans');
  if (vikings && (world.turnCount % 2 === 0 || rng() < 0.65)) {
    const coastalTargets = world.settlements.filter(
      (s) => !s.isPlayerHome && s.factionId !== vikings.id && s.hasPortAccess && !s.razed
    );
    const target = coastalTargets.length > 0 ? rngPick(rng, coastalTargets) : null;
    if (target) {
      const defender = factionById.get(target.factionId);
      const raidRoll = vikings.militaryPower + rngInt(rng, -12, 18);
      const defRoll = target.garrisonStrength + rngInt(rng, -10, 14);
      const treaty = defender ? getTreatyBetween(world, vikings.id, defender.id) : undefined;
      if (treaty) {
        treaty.borderTension = clamp(treaty.borderTension + 10, 0, 100);
        if (treaty.borderTension >= 75 && treaty.status !== 'at_war') {
          treaty.status = 'at_war';
          treaty.sinceDay = turnDay;
        }
      }
      if (raidRoll >= defRoll) {
        const plunder = rngInt(rng, 180, 420);
        vikings.treasurySilver += plunder;
        vikings.militaryPower = clamp(vikings.militaryPower + 2, 15, 100);
        target.prosperity = clamp(target.prosperity - 6, 20, 100);
        if (defender) {
          defender.treasurySilver = Math.max(300, defender.treasurySilver - plunder);
          defender.militaryPower = clamp(defender.militaryPower - 2, 15, 100);
          if (raidRoll - defRoll >= 10) {
            const raidedTile = findContestedBorderTile(world, vikings.id, defender.id, rng);
            if (raidedTile && !raidedTile.settlementId) {
              const prevOwner = raidedTile.ownerFactionId;
              setTileOwnerWithDelta(world, raidedTile.x, raidedTile.y, vikings.id);
              territorialShifts.push({
                day: turnDay,
                x: raidedTile.x,
                y: raidedTile.y,
                fromFactionId: prevOwner,
                toFactionId: vikings.id,
                settlementId: null,
                settlementName: null,
                regionId: raidedTile.regionId,
              });
            }
          }
        }
        const reg = getWorldRegionById(world, target.regionId);
        if (reg) {
          reg.marketPrices.grain = round2(clamp(reg.marketPrices.grain + 0.06, 0.72, 1.45));
          reg.marketPrices.furs = round2(clamp(reg.marketPrices.furs - 0.04, 0.72, 1.45));
        }
        newEvents.push(
          pushChronicleEvent(world, {
            day: turnDay,
            kind: 'viking_raid',
            headline: `${vikings.name} raided ${target.name} by sea lane, seizing ${plunder} silver.`,
            actorFactionIds: defender ? [vikings.id, defender.id] : [vikings.id],
            regionId: target.regionId,
          })
        );
      } else {
        vikings.militaryPower = clamp(vikings.militaryPower - 2, 15, 100);
        target.garrisonStrength = clamp(target.garrisonStrength + 2, 20, 100);
        newEvents.push(
          pushChronicleEvent(world, {
            day: turnDay,
            kind: 'viking_raid',
            headline: `${target.name} coastal garrison repelled a ${vikings.clanName} longship raid.`,
            actorFactionIds: defender ? [vikings.id, defender.id] : [vikings.id],
            regionId: target.regionId,
          })
        );
      }
    }
  }

  // 3. Feudal Kingdom Clash, Border Shifts, Dynastic Marriages & Vassalage
  const kingdomTreaty = getTreatyBetween(world, 'ironcrown_kingdom', 'golden_sun_realm');
  const ironcrown = factionById.get('ironcrown_kingdom');
  const goldenSun = factionById.get('golden_sun_realm');

  if (kingdomTreaty && ironcrown && goldenSun) {
    // Escalate or resolve kingdom geopolitics
    if (kingdomTreaty.status !== 'at_war' && kingdomTreaty.borderTension >= 54 && rng() < 0.6) {
      kingdomTreaty.status = 'at_war';
      kingdomTreaty.sinceDay = turnDay;
      kingdomTreaty.borderTension = clamp(kingdomTreaty.borderTension + 14, 0, 100);
      newEvents.push(
        pushChronicleEvent(world, {
          day: turnDay,
          kind: 'diplomacy_treaty',
          headline: `${ironcrown.clanName} declared border war on ${goldenSun.clanName} over river tolls.`,
          actorFactionIds: [ironcrown.id, goldenSun.id],
          regionId: 'ironcrown_highlands',
        })
      );
    } else if (kingdomTreaty.status === 'at_war') {
      const ironRoll = ironcrown.militaryPower + rngInt(rng, -12, 15);
      const sunRoll = goldenSun.militaryPower + rngInt(rng, -12, 15);
      const winner = ironRoll >= sunRoll ? ironcrown : goldenSun;
      const loser = winner.id === ironcrown.id ? goldenSun : ironcrown;
      const deltaScore = winner.id === kingdomTreaty.factionAId ? 24 : -24;
      kingdomTreaty.warScore = clamp(kingdomTreaty.warScore + deltaScore, -100, 100);
      winner.militaryPower = clamp(winner.militaryPower + 2, 15, 100);
      loser.militaryPower = clamp(loser.militaryPower - 3, 15, 100);

      // Real Territorial Shift on the 16x12 map!
      const borderTile = findContestedBorderTile(world, winner.id, loser.id, rng);
      if (borderTile) {
        const prevOwner = borderTile.ownerFactionId;
        setTileOwnerWithDelta(world, borderTile.x, borderTile.y, winner.id);
        let capturedSettlementName: string | null = null;
        if (borderTile.settlementId) {
          const captured = getWorldSettlementById(world, borderTile.settlementId);
          if (captured && !captured.isCapital && !captured.isPlayerHome) {
            captured.factionId = winner.id;
            capturedSettlementName = captured.name;
          }
        }
        territorialShifts.push({
          day: turnDay,
          x: borderTile.x,
          y: borderTile.y,
          fromFactionId: prevOwner,
          toFactionId: winner.id,
          settlementId: borderTile.settlementId,
          settlementName: capturedSettlementName,
          regionId: borderTile.regionId,
        });
        const reg = getWorldRegionById(world, borderTile.regionId);
        newEvents.push(
          pushChronicleEvent(world, {
            day: turnDay,
            kind: 'territory_shift',
            headline: capturedSettlementName
              ? `${winner.name} seized ${capturedSettlementName} from ${loser.name}!`
              : `${winner.name} pushed ${loser.name} back across ${reg?.name ?? 'the borderlands'}.`,
            actorFactionIds: [winner.id, loser.id],
            regionId: borderTile.regionId,
          })
        );
      } else {
        newEvents.push(
          pushChronicleEvent(world, {
            day: turnDay,
            kind: 'kingdom_clash',
            headline: `${winner.clanName} knights defeated ${loser.clanName} vanguard along the royal road.`,
            actorFactionIds: [winner.id, loser.id],
            regionId: 'golden_sun_plains',
          })
        );
      }

      // Check for decisive Vassalage/Tribute or Dynastic Peace Marriage
      if (Math.abs(kingdomTreaty.warScore) >= 65) {
        if (winner.militaryPower - loser.militaryPower >= 10) {
          kingdomTreaty.status = 'vassal';
          kingdomTreaty.tributePayerId = loser.id;
          kingdomTreaty.tributeSilverPerTurn = 260;
          kingdomTreaty.borderTension = 38;
          kingdomTreaty.sinceDay = turnDay;
          loser.vassalOfFactionId = winner.id;
          loser.tributeSilverPerCycle = 260;
          newEvents.push(
            pushChronicleEvent(world, {
              day: turnDay,
              kind: 'vassal_tribute',
              headline: `${loser.clanName} swore vassalage to ${winner.clanName} for 260 silver tribute.`,
              actorFactionIds: [winner.id, loser.id],
              regionId: 'ironcrown_highlands',
            })
          );
        } else {
          kingdomTreaty.status = 'trade_pact';
          kingdomTreaty.dynasticMarriage = true;
          kingdomTreaty.marriageDay = turnDay;
          kingdomTreaty.marriageNote = buildMarriageNote(ironcrown, goldenSun, turnDay);
          kingdomTreaty.borderTension = 22;
          kingdomTreaty.warScore = 0;
          kingdomTreaty.sinceDay = turnDay;
          newEvents.push(
            pushChronicleEvent(world, {
              day: turnDay,
              kind: 'dynastic_marriage',
              headline: `${ironcrown.clanName} and ${goldenSun.clanName} ended war via a royal dynastic marriage.`,
              actorFactionIds: [ironcrown.id, goldenSun.id],
              regionId: 'golden_sun_plains',
            })
          );
        }
      }
    } else if (!kingdomTreaty.dynasticMarriage && rng() < 0.35) {
      kingdomTreaty.dynasticMarriage = true;
      kingdomTreaty.marriageDay = turnDay;
      kingdomTreaty.marriageNote = buildMarriageNote(ironcrown, goldenSun, turnDay);
      kingdomTreaty.borderTension = clamp(kingdomTreaty.borderTension - 18, 8, 100);
      if (kingdomTreaty.status === 'neutral') {
        kingdomTreaty.status = 'trade_pact';
        kingdomTreaty.sinceDay = turnDay;
      }
      newEvents.push(
        pushChronicleEvent(world, {
          day: turnDay,
          kind: 'dynastic_marriage',
          headline: `Royal wedding united ${ironcrown.clanName} and ${goldenSun.clanName}, easing border tension.`,
          actorFactionIds: [ironcrown.id, goldenSun.id],
          regionId: 'golden_sun_plains',
        })
      );
    } else {
      kingdomTreaty.borderTension = clamp(kingdomTreaty.borderTension + rngInt(rng, 4, 12), 5, 100);
    }
  }

  // 4. High-Tech Spacer Supply Drops (Orbital Meridian Guild)
  const meridian = factionById.get('orbital_meridian');
  if (meridian && (world.turnCount % 2 === 1 || rng() < 0.5)) {
    const dropRegion = rngPick(rng, world.regions);
    meridian.treasurySilver += 240;
    meridian.militaryPower = clamp(meridian.militaryPower + 1, 20, 100);
    dropRegion.marketPrices.components = round2(clamp(dropRegion.marketPrices.components - 0.08, 0.72, 1.45));
    dropRegion.marketPrices.chemfuel = round2(clamp(dropRegion.marketPrices.chemfuel + 0.04, 0.72, 1.45));
    newEvents.push(
      pushChronicleEvent(world, {
        day: turnDay,
        kind: 'spacer_supply_drop',
        headline: `${meridian.name} executed orbital supply drop over ${dropRegion.name}, lowering component prices.`,
        actorFactionIds: [meridian.id],
        regionId: dropRegion.id,
      })
    );
  }

  // 5. Outlaw Smuggling & Sacred Citadel Mediation (alternating)
  const cartel = factionById.get('red_dust_cartel');
  const sanctuary = factionById.get('sacred_citadel_order');
  if (world.turnCount % 2 === 0 && cartel) {
    const badlands = getWorldRegionById(world, 'sunscorch_badlands');
    if (badlands) {
      badlands.marketPrices.chemfuel = round2(clamp(badlands.marketPrices.chemfuel - 0.05, 0.7, 1.45));
      badlands.marketPrices.grain = round2(clamp(badlands.marketPrices.grain + 0.06, 0.7, 1.48));
    }
    cartel.treasurySilver += 190;
    newEvents.push(
      pushChronicleEvent(world, {
        day: turnDay,
        kind: 'outlaw_smuggling',
        headline: `${cartel.name} ran black-market arms convoys across Sunscorch Badlands.`,
        actorFactionIds: [cartel.id],
        regionId: 'sunscorch_badlands',
      })
    );
  } else if (sanctuary) {
    const arch = getWorldRegionById(world, 'sunken_vault_archipelago');
    if (arch) {
      arch.marketPrices.books = round2(clamp(arch.marketPrices.books - 0.06, 0.7, 1.45));
    }
    // Cool down the highest non-outlaw tension pair
    const tenseTreaty = world.treaties
      .filter((t) => t.factionAId !== 'red_dust_cartel' && t.factionBId !== 'red_dust_cartel')
      .sort((a, b) => b.borderTension - a.borderTension)[0];
    if (tenseTreaty) {
      tenseTreaty.borderTension = clamp(tenseTreaty.borderTension - 8, 5, 100);
    }
    newEvents.push(
      pushChronicleEvent(world, {
        day: turnDay,
        kind: 'sacred_edict',
        headline: `${sanctuary.name} hosted a Grand Book Fair & peace synod across the Archipelago.`,
        actorFactionIds: [sanctuary.id],
        regionId: 'sunken_vault_archipelago',
      })
    );
  }

  // 6. Regional Market Mean-Reversion + Local Volatility
  for (const reg of world.regions) {
    for (const c of COMMODITY_KEYS) {
      const drift = (rng() - 0.5) * 0.08;
      const pullToMean = (1.0 - reg.marketPrices[c]) * 0.12;
      reg.marketPrices[c] = round2(clamp(reg.marketPrices[c] + drift + pullToMean, 0.7, 1.48));
    }
  }

  // 7. Dynastic Aging & Succession Check (every 6th turn = 18 days, rulers age +1)
  if ((world.turnCount + 1) % 6 === 0) {
    for (const f of world.factions) {
      f.ruler.age += 1;
      f.heir.age += 1;
      if (f.ruler.age >= 72) {
        const oldRulerName = f.ruler.name;
        const pool = RULER_POOLS[f.id];
        f.ruler = {
          name: f.heir.name,
          title: f.ruler.title,
          age: f.heir.age,
          trait: f.heir.trait,
        };
        const nextHeirName =
          pool.names.find((n) => n !== f.ruler.name && n !== oldRulerName) ?? pool.names[0];
        f.heir = {
          name: nextHeirName,
          title: HEIR_TITLES[f.id],
          age: 19,
          trait: rngPick(rng, pool.traits),
        };
        newEvents.push(
          pushChronicleEvent(world, {
            day: turnDay,
            kind: 'dynastic_succession',
            headline: `${f.ruler.title} ${f.ruler.name} ascended the throne of ${f.name} after ${oldRulerName}.`,
            actorFactionIds: [f.id],
            regionId: getWorldSettlementById(world, f.capitalSettlementId)?.regionId ?? null,
          })
        );
      }
    }
  }

  world.turnCount += 1;
}

export function stepGrandWorldTurn(
  world: GrandWorldMapState,
  currentDay: number,
  seed: number
): WorldTurnStepResult {
  const safeDay = Math.max(world.currentDay, Math.floor(Number.isFinite(currentDay) ? currentDay : world.currentDay));
  world.currentDay = safeDay;

  const elapsedSinceStep = safeDay - world.lastSteppedDay;
  if (elapsedSinceStep < GRAND_WORLD_STEP_INTERVAL_DAYS) {
    return {
      stepped: false,
      turnsSimulated: 0,
      currentDay: world.currentDay,
      newEvents: [],
      territorialShifts: [],
      world,
    };
  }

  const turnsToRun = Math.floor(elapsedSinceStep / GRAND_WORLD_STEP_INTERVAL_DAYS);
  const newEvents: WorldChronicleEvent[] = [];
  const territorialShifts: TerritorialShiftRecord[] = [];

  for (let i = 1; i <= turnsToRun; i++) {
    const stepDay = world.lastSteppedDay + i * GRAND_WORLD_STEP_INTERVAL_DAYS;
    runSingleWorldTurn(world, stepDay, seed, newEvents, territorialShifts);
  }
  world.lastSteppedDay += turnsToRun * GRAND_WORLD_STEP_INTERVAL_DAYS;

  return {
    stepped: true,
    turnsSimulated: turnsToRun,
    currentDay: world.currentDay,
    newEvents,
    territorialShifts,
    world,
  };
}

// ============================================================================
// POI Discovery & Player Diplomacy Mutations
// ============================================================================

export function discoverWorldPoi(
  world: GrandWorldMapState,
  poiId: string,
  currentDay: number
): { discovered: boolean; alreadyExplored: boolean; rewards: string[]; event: WorldChronicleEvent | null } {
  const poi = world.pois.find((p) => p.id === poiId);
  if (!poi) {
    return { discovered: false, alreadyExplored: false, rewards: [], event: null };
  }
  if (poi.explored) {
    return { discovered: true, alreadyExplored: true, rewards: [], event: null };
  }
  poi.discovered = true;
  poi.explored = true;
  const event = pushChronicleEvent(world, {
    day: Math.max(world.currentDay, Math.floor(currentDay)),
    kind: 'poi_discovery',
    headline: `Frontier scouts explored ${poi.name}, recovering ${poi.rewardPreview[0] ?? 'ancient salvage'}.`,
    actorFactionIds: [PLAYER_FACTION_ID],
    regionId: poi.regionId,
  });
  return {
    discovered: true,
    alreadyExplored: false,
    rewards: [...poi.rewardPreview],
    event,
  };
}

export function applyPlayerDiplomacyAction(
  world: GrandWorldMapState,
  factionId: string,
  action: 'gift' | 'trade_pact' | 'alliance' | 'provoke' | 'declare_war',
  currentDay: number
): { ok: boolean; standing: number; treaty: DiplomaticTreatyStatus; event: WorldChronicleEvent | null } {
  const faction = getWorldFactionById(world, factionId);
  if (!faction) {
    return { ok: false, standing: 0, treaty: 'neutral', event: null };
  }
  const day = Math.max(world.currentDay, Math.floor(currentDay));
  let headline = '';

  switch (action) {
    case 'gift':
      faction.playerStanding = clamp(faction.playerStanding + 16, -100, 100);
      if (faction.playerTreaty === 'embargo' && faction.playerStanding >= 0) {
        faction.playerTreaty = 'neutral';
      }
      headline = `Diplomatic convoy delivered tribute gifts to ${faction.name} (${faction.clanName}).`;
      break;
    case 'trade_pact':
      faction.playerStanding = Math.max(10, clamp(faction.playerStanding + 12, -100, 100));
      faction.playerTreaty = 'trade_pact';
      headline = `Signed a regional Trade Pact with ${faction.name}.`;
      break;
    case 'alliance':
      faction.playerStanding = Math.max(40, clamp(faction.playerStanding + 22, -100, 100));
      faction.playerTreaty = 'allied';
      headline = `Forged a formal Frontier Alliance with ${faction.clanName} of ${faction.name}.`;
      break;
    case 'provoke':
      faction.playerStanding = clamp(faction.playerStanding - 28, -100, 100);
      if (faction.playerStanding <= -35) faction.playerTreaty = 'at_war';
      else faction.playerTreaty = 'embargo';
      headline = `Diplomatic provocation angered ${faction.name}; strike teams placed on alert.`;
      break;
    case 'declare_war':
      faction.playerStanding = Math.min(-40, clamp(faction.playerStanding - 45, -100, 100));
      faction.playerTreaty = 'at_war';
      headline = `Open war declared between Home Colony and ${faction.name}!`;
      break;
  }

  const event = pushChronicleEvent(world, {
    day,
    kind: 'diplomacy_treaty',
    headline,
    actorFactionIds: [PLAYER_FACTION_ID, faction.id],
    regionId: getWorldSettlementById(world, faction.capitalSettlementId)?.regionId ?? null,
  });

  return {
    ok: true,
    standing: faction.playerStanding,
    treaty: faction.playerTreaty,
    event,
  };
}

// ============================================================================
// Threat Director Integration: findActiveWorldThreatSource (Pure, Zero Mutation)
// ============================================================================

const ROSTER_HINTS_BY_ARCHETYPE: Record<WorldPowerArchetype, readonly string[]> = {
  viking_clan: ['Longship Shield-Bearer', 'Frostfjord Axe Raider', 'Harpoon Skirmisher'],
  feudal_kingdom: ['Ironcrown Man-at-Arms', 'Royal Crossbowman', 'Mounted Squire'],
  outlaw_syndicate: ['Red Dust Cutthroat', 'Canyon Rifleman', 'Chemfuel Sapper'],
  spacer_enclave: ['Drop-Pod Marine', 'Charge-Rifle Mercenary', 'Shield-Belt Enforcer'],
  sacred_citadel: ['Dawn Zealot', 'Relic Warden', 'Acolyte Marksman'],
};

function computeApproachDirection(origin: WorldCoord, home: WorldCoord): CardinalDirection {
  const dx = origin.x - home.x;
  const dy = origin.y - home.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'E' : 'W';
  }
  return dy >= 0 ? 'S' : 'N';
}

export function findActiveWorldThreatSource(
  world: GrandWorldMapState,
  currentDay: number,
  seed: number
): WorldThreatSource {
  const rng = createSeededRng(hashNumbers(world.seed, seed, Math.floor(currentDay), world.turnCount, 777));
  const home = world.homeColonyCoord;

  interface Candidate {
    faction: WorldPower;
    settlement: WorldSettlement;
    distance: number;
    score: number;
    approachMode: TravelMode;
  }

  const candidates: Candidate[] = [];

  for (const faction of world.factions) {
    const ownedSettlements = world.settlements.filter((s) => s.factionId === faction.id && !s.razed);
    if (ownedSettlements.length === 0) continue;

    // Choose nearest settlement belonging to this faction
    ownedSettlements.sort(
      (a, b) =>
        manhattan({ x: a.x, y: a.y }, home) - manhattan({ x: b.x, y: b.y }, home) ||
        a.id.localeCompare(b.id)
    );
    const nearest = ownedSettlements[0];
    const dist = Math.max(1, manhattan({ x: nearest.x, y: nearest.y }, home));

    let score = 20 + faction.aggression * 32 + faction.militaryPower * 0.28 - dist * 1.6;
    if (faction.playerTreaty === 'at_war') score += 34;
    else if (faction.playerTreaty === 'embargo') score += 16;
    else if (faction.playerTreaty === 'allied') score -= 45;
    else if (faction.playerTreaty === 'trade_pact') score -= 22;

    if (faction.playerStanding < 0) score += Math.abs(faction.playerStanding) * 0.4;
    else score -= faction.playerStanding * 0.25;

    // Spacer Enclave retaliates hard via drop pods when provoked
    let approachMode: TravelMode = 'foot_caravan';
    if (faction.archetype === 'viking_clan' && nearest.hasPortAccess) {
      approachMode = 'river_longship';
      score += 10; // Coastal raiders strike cleanly down sea lanes
    } else if (faction.archetype === 'spacer_enclave') {
      approachMode = 'transport_pod';
      if (faction.playerStanding <= -20 || faction.playerTreaty === 'at_war') {
        score += 24;
      }
    } else if (faction.archetype === 'feudal_kingdom') {
      approachMode = 'horse_cavalry';
    } else if (faction.archetype === 'outlaw_syndicate') {
      approachMode = 'steam_rover';
    }

    // Deterministic daily rotation noise so threats vary across days without losing grounding
    score += rng() * 18;
    candidates.push({
      faction,
      settlement: nearest,
      distance: dist,
      score: Math.max(5, score),
      approachMode,
    });
  }

  const hostileCandidates = candidates.filter(
    (c) =>
      c.faction.playerTreaty !== 'allied' &&
      (c.faction.playerTreaty === 'at_war' ||
        c.faction.playerTreaty === 'embargo' ||
        c.faction.playerStanding <= -15)
  );
  const nonAlliedCandidates = candidates.filter((c) => c.faction.playerTreaty !== 'allied');
  const activePool =
    hostileCandidates.length > 0
      ? hostileCandidates
      : nonAlliedCandidates.length > 0
      ? nonAlliedCandidates
      : candidates;

  activePool.sort((a, b) => b.score - a.score || a.faction.id.localeCompare(b.faction.id));
  // Weighted pick from top 3 hostile/active candidates so raiders vary deterministically while respecting diplomacy
  const topPool = activePool.slice(0, Math.min(3, activePool.length));
  const totalWeight = topPool.reduce((acc, c) => acc + c.score, 0);
  let pickRoll = rng() * totalWeight;
  let chosen = topPool[0];
  for (const c of topPool) {
    pickRoll -= c.score;
    if (pickRoll <= 0) {
      chosen = c;
      break;
    }
  }

  const route = planWorldExpeditionRoute(
    world,
    { x: chosen.settlement.x, y: chosen.settlement.y },
    home,
    chosen.approachMode,
    { seed }
  );
  const region = getWorldRegionById(world, chosen.settlement.regionId);
  const regionName = region?.name ?? 'Frontier Borderlands';
  const dir = computeApproachDirection({ x: chosen.settlement.x, y: chosen.settlement.y }, home);
  const threatScore = clamp(Math.round(chosen.score), 10, 100);
  const strengthMult = round2(clamp(0.8 + (chosen.faction.militaryPower / 100) * 0.85, 0.85, 1.75));

  const modeVerb =
    chosen.approachMode === 'river_longship'
      ? 'sailed a longship warband along the sea lanes'
      : chosen.approachMode === 'transport_pod'
      ? 'launched an orbital drop-pod strike team'
      : chosen.approachMode === 'steam_rover'
      ? 'dispatched armored desert raiders'
      : chosen.approachMode === 'horse_cavalry'
      ? 'rode a mounted war party'
      : 'marched an armed raiding band';

  return {
    factionId: chosen.faction.id,
    factionName: chosen.faction.name,
    clanName: chosen.faction.clanName,
    archetype: chosen.faction.archetype,
    originSettlementId: chosen.settlement.id,
    originSettlementName: chosen.settlement.name,
    originCoord: { x: chosen.settlement.x, y: chosen.settlement.y },
    regionId: chosen.settlement.regionId,
    regionName,
    approachDirection: dir,
    approachMode: chosen.approachMode,
    raidStyle: chosen.faction.raidStyle,
    distanceTiles: route.reachable ? route.tileDistance : chosen.distance,
    estimatedMarchDays: route.reachable ? route.travelDays : round1(chosen.distance * 0.9),
    threatScore,
    suggestedRaidStrengthMultiplier: strengthMult,
    raiderRosterHint: [...ROSTER_HINTS_BY_ARCHETYPE[chosen.faction.archetype]],
    reason: `${chosen.faction.name} (${chosen.faction.clanName}) ${modeVerb} from ${chosen.settlement.name} in ${regionName}.`,
  };
}

// ============================================================================
// Geopolitics Summary Helper for Illustrated World Map UI (Pure, Zero Mutation)
// ============================================================================

export function getGrandWorldGeopoliticsSummary(world: GrandWorldMapState): GrandWorldGeopoliticsSummary {
  const factionById = new Map(world.factions.map((f) => [f.id, f]));
  const settlementById = new Map(world.settlements.map((s) => [s.id, s]));

  // Count tiles & settlements owned per faction
  const tileCountByFaction = new Map<string, number>();
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) {
      const owner = world.tiles[y][x].ownerFactionId;
      if (owner) tileCountByFaction.set(owner, (tileCountByFaction.get(owner) ?? 0) + 1);
    }
  }

  let totalWars = 0;
  let totalAlliances = 0;
  let totalTradePacts = 0;
  let totalVassals = 0;
  let totalEmbargoes = 0;
  let totalDynasticMarriages = 0;

  const warsByFaction = new Map<string, number>();
  const alliesByFaction = new Map<string, number>();
  const marriagesByFaction = new Map<string, number>();

  const links: GeopoliticsDiplomaticLink[] = [];
  let highestTensionPair: GrandWorldGeopoliticsSummary['highestTensionPair'] = null;

  for (const treaty of world.treaties) {
    const fA = factionById.get(treaty.factionAId);
    const fB = factionById.get(treaty.factionBId);
    if (!fA || !fB) continue;

    if (treaty.status === 'at_war') {
      totalWars++;
      warsByFaction.set(fA.id, (warsByFaction.get(fA.id) ?? 0) + 1);
      warsByFaction.set(fB.id, (warsByFaction.get(fB.id) ?? 0) + 1);
    } else if (treaty.status === 'allied') {
      totalAlliances++;
      alliesByFaction.set(fA.id, (alliesByFaction.get(fA.id) ?? 0) + 1);
      alliesByFaction.set(fB.id, (alliesByFaction.get(fB.id) ?? 0) + 1);
    } else if (treaty.status === 'trade_pact') {
      totalTradePacts++;
    } else if (treaty.status === 'vassal') {
      totalVassals++;
    } else if (treaty.status === 'embargo') {
      totalEmbargoes++;
    }

    if (treaty.dynasticMarriage) {
      totalDynasticMarriages++;
      marriagesByFaction.set(fA.id, (marriagesByFaction.get(fA.id) ?? 0) + 1);
      marriagesByFaction.set(fB.id, (marriagesByFaction.get(fB.id) ?? 0) + 1);
    }

    if (!highestTensionPair || treaty.borderTension > highestTensionPair.borderTension) {
      highestTensionPair = {
        factionAName: fA.name,
        factionBName: fB.name,
        borderTension: treaty.borderTension,
        status: treaty.status,
      };
    }

    const capA = settlementById.get(fA.capitalSettlementId);
    const capB = settlementById.get(fB.capitalSettlementId);

    links.push({
      id: treaty.id,
      factionAId: fA.id,
      factionAName: fA.name,
      factionAClan: fA.clanName,
      factionACoord: capA ? { x: capA.x, y: capA.y } : { x: 0, y: 0 },
      factionBId: fB.id,
      factionBName: fB.name,
      factionBClan: fB.clanName,
      factionBCoord: capB ? { x: capB.x, y: capB.y } : { x: 0, y: 0 },
      status: treaty.status,
      statusLabel: TREATY_STATUS_LABELS[treaty.status],
      borderTension: treaty.borderTension,
      dynasticMarriage: treaty.dynasticMarriage,
      marriageNote: treaty.marriageNote,
      tributePayerId: treaty.tributePayerId,
      tributeSilverPerTurn: treaty.tributeSilverPerTurn,
      warScore: treaty.warScore,
      sinceDay: treaty.sinceDay,
    });
  }

  const standings: FactionPowerStanding[] = world.factions
    .map((f) => {
      const settlementCount = world.settlements.filter((s) => s.factionId === f.id && !s.razed).length;
      const overlord = f.vassalOfFactionId ? factionById.get(f.vassalOfFactionId) : undefined;
      return {
        factionId: f.id,
        name: f.name,
        clanName: f.clanName,
        archetype: f.archetype,
        archetypeLabel: f.archetypeLabel,
        colorHex: f.colorHex,
        rulerLabel: `${f.ruler.title} ${f.ruler.name} (Age ${f.ruler.age})`,
        heirLabel: `${f.heir.title} ${f.heir.name} (Age ${f.heir.age})`,
        militaryPower: f.militaryPower,
        settlementCount,
        controlledTileCount: tileCountByFaction.get(f.id) ?? 0,
        treasurySilver: f.treasurySilver,
        playerStanding: f.playerStanding,
        playerTreaty: f.playerTreaty,
        playerTreatyLabel: TREATY_STATUS_LABELS[f.playerTreaty],
        vassalOfName: overlord?.name ?? null,
        activeWarCount: warsByFaction.get(f.id) ?? 0,
        allianceCount: alliesByFaction.get(f.id) ?? 0,
        marriageCount: marriagesByFaction.get(f.id) ?? 0,
      };
    })
    .sort((a, b) => b.militaryPower - a.militaryPower || b.controlledTileCount - a.controlledTileCount);

  const dominant = standings[0];

  return {
    day: world.currentDay,
    turnCount: world.turnCount,
    totalWars,
    totalAlliances,
    totalTradePacts,
    totalVassals,
    totalEmbargoes,
    totalDynasticMarriages,
    dominantFactionId: dominant?.factionId ?? '',
    dominantFactionName: dominant?.name ?? 'Unclaimed Frontier',
    highestTensionPair,
    links,
    standings,
    recentEvents: [...world.chronicle].reverse().slice(0, 8),
  };
}

// ============================================================================
// Compact < 6 KB Seed + Mutable Delta Serialization
// ============================================================================

export function serializeGrandWorldMap(world: GrandWorldMapState): CompactGrandWorldSave {
  const factionIdx = new Map<string, number>(world.factions.map((f, i) => [f.id, i]));
  const regionIdx = new Map<string, number>(world.regions.map((r, i) => [r.id, i]));

  const encodeOwner = (ownerId: string | null): number => {
    if (ownerId === null) return -2;
    if (ownerId === PLAYER_FACTION_ID) return -1;
    return factionIdx.get(ownerId) ?? -2;
  };

  const fd: CompactGrandWorldSave['fd'] = world.factions.map((f) => {
    const traits = RULER_POOLS[f.id]?.traits ?? [];
    const rTraitIdx = Math.max(0, traits.indexOf(f.ruler.trait));
    const hTraitIdx = Math.max(0, traits.indexOf(f.heir.trait));
    return [
      Math.round(f.militaryPower),
      Math.round(f.treasurySilver),
      Math.round(f.playerStanding),
      TREATY_ENCODE[f.playerTreaty],
      f.vassalOfFactionId ? (factionIdx.get(f.vassalOfFactionId) ?? -1) : -1,
      Math.round(f.tributeSilverPerCycle),
      f.ruler.name,
      f.ruler.age,
      rTraitIdx,
      f.heir.name,
      f.heir.age,
      hTraitIdx,
    ];
  });

  const sd: CompactGrandWorldSave['sd'] = world.settlements.map((s) => [
    encodeOwner(s.factionId),
    Math.round(s.prosperity),
    Math.round(s.garrisonStrength),
    s.razed ? 1 : 0,
  ]);

  const td: Record<string, number> = {};
  for (const [k, ownerId] of Object.entries(world.tileOwnerDeltas)) {
    td[k] = encodeOwner(ownerId);
  }

  const pd: number[] = world.pois.map((p) => (p.discovered ? 1 : 0) | (p.explored ? 2 : 0));

  const tr: CompactGrandWorldSave['tr'] = world.treaties.map((t) => [
    factionIdx.get(t.factionAId) ?? 0,
    factionIdx.get(t.factionBId) ?? 0,
    TREATY_ENCODE[t.status],
    Math.round(t.borderTension),
    t.dynasticMarriage ? (t.marriageDay ?? t.sinceDay) : -1,
    t.tributePayerId ? (factionIdx.get(t.tributePayerId) ?? -1) : -1,
    Math.round(t.tributeSilverPerTurn),
    t.sinceDay,
    Math.round(t.warScore),
  ]);

  const rm: CompactGrandWorldSave['rm'] = world.regions.map((r) => [
    Math.round(r.marketPrices.grain * 100),
    Math.round(r.marketPrices.steel * 100),
    Math.round(r.marketPrices.furs * 100),
    Math.round(r.marketPrices.chemfuel * 100),
    Math.round(r.marketPrices.components * 100),
    Math.round(r.marketPrices.books * 100),
  ]);

  const ch: CompactGrandWorldSave['ch'] = world.chronicle
    .slice(-GRAND_WORLD_MAX_CHRONICLE_EVENTS)
    .map((ev) => [
      ev.id,
      ev.day,
      CHRONICLE_ENCODE[ev.kind],
      ev.headline.slice(0, 120),
      ev.actorFactionIds.map((id) => encodeOwner(id)),
      ev.regionId ? (regionIdx.get(ev.regionId) ?? -1) : -1,
    ]);

  return {
    v: 1,
    s: world.seed,
    d: world.currentDay,
    ld: world.lastSteppedDay,
    tc: world.turnCount,
    cid: world.nextChronicleId,
    fd,
    sd,
    td,
    pd,
    tr,
    rm,
    ch,
  };
}

export function deserializeGrandWorldMap(save: CompactGrandWorldSave): GrandWorldMapState {
  const world = generateGrandWorldMap(save.s);
  world.currentDay = save.d;
  world.lastSteppedDay = save.ld;
  world.turnCount = save.tc;
  world.nextChronicleId = save.cid;

  const decodeOwner = (code: number): string | null => {
    if (code === -1) return PLAYER_FACTION_ID;
    if (code >= 0 && code < world.factions.length) return world.factions[code].id;
    return null;
  };

  // Restore faction mutable fields
  for (let i = 0; i < Math.min(save.fd.length, world.factions.length); i++) {
    const f = world.factions[i];
    const row = save.fd[i];
    const traits = RULER_POOLS[f.id]?.traits ?? [];
    f.militaryPower = row[0];
    f.treasurySilver = row[1];
    f.playerStanding = row[2];
    f.playerTreaty = TREATY_DECODE[row[3]] ?? 'neutral';
    f.vassalOfFactionId = row[4] >= 0 ? (world.factions[row[4]]?.id ?? null) : null;
    f.tributeSilverPerCycle = row[5];
    f.ruler.name = row[6];
    f.ruler.age = row[7];
    if (traits[row[8]]) f.ruler.trait = traits[row[8]];
    f.heir.name = row[9];
    f.heir.age = row[10];
    if (traits[row[11]]) f.heir.trait = traits[row[11]];
  }

  // Restore settlement mutable fields
  for (let i = 0; i < Math.min(save.sd.length, world.settlements.length); i++) {
    const s = world.settlements[i];
    const row = save.sd[i];
    const owner = decodeOwner(row[0]);
    if (owner) s.factionId = owner;
    s.prosperity = row[1];
    s.garrisonStrength = row[2];
    s.razed = row[3] === 1;
  }

  // Restore tile owner delta overlays
  world.tileOwnerDeltas = {};
  for (const [k, ownerCode] of Object.entries(save.td)) {
    const [xs, ys] = k.split(',');
    const x = Number(xs);
    const y = Number(ys);
    if (inBounds(x, y)) {
      const ownerId = decodeOwner(ownerCode);
      world.tiles[y][x].ownerFactionId = ownerId;
      world.tileOwnerDeltas[k] = ownerId;
    }
  }

  // Restore POIs
  for (let i = 0; i < Math.min(save.pd.length, world.pois.length); i++) {
    const mask = save.pd[i];
    world.pois[i].discovered = (mask & 1) !== 0;
    world.pois[i].explored = (mask & 2) !== 0;
  }

  // Restore treaties
  world.treaties = save.tr.map((row) => {
    const fA = world.factions[row[0]];
    const fB = world.factions[row[1]];
    const [aId, bId, id] = treatyPairKey(fA.id, fB.id);
    const dynasticMarriage = row[4] >= 0;
    const marriageDay = dynasticMarriage ? row[4] : undefined;
    return {
      id,
      factionAId: aId,
      factionBId: bId,
      status: TREATY_DECODE[row[2]] ?? 'neutral',
      borderTension: row[3],
      dynasticMarriage,
      marriageDay,
      marriageNote: dynasticMarriage ? buildMarriageNote(fA, fB, row[4]) : undefined,
      tributePayerId: row[5] >= 0 ? (world.factions[row[5]]?.id ?? null) : null,
      tributeSilverPerTurn: row[6],
      sinceDay: row[7],
      warScore: row[8],
    };
  });

  // Restore regional market prices
  for (let i = 0; i < Math.min(save.rm.length, world.regions.length); i++) {
    const row = save.rm[i];
    world.regions[i].marketPrices = {
      grain: round2(row[0] / 100),
      steel: round2(row[1] / 100),
      furs: round2(row[2] / 100),
      chemfuel: round2(row[3] / 100),
      components: round2(row[4] / 100),
      books: round2(row[5] / 100),
    };
  }

  // Restore chronicle (bounded <= 20)
  world.chronicle = save.ch.slice(-GRAND_WORLD_MAX_CHRONICLE_EVENTS).map((row) => ({
    id: row[0],
    day: row[1],
    kind: CHRONICLE_DECODE[row[2]] ?? 'diplomacy_treaty',
    headline: row[3],
    actorFactionIds: row[4]
      .map((code) => decodeOwner(code))
      .filter((id): id is string => id !== null),
    regionId: row[5] >= 0 ? (world.regions[row[5]]?.id ?? null) : null,
  }));

  return world;
}

export function measureGrandWorldSaveBytes(world: GrandWorldMapState): number {
  const json = JSON.stringify(serializeGrandWorldMap(world));
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return Buffer.byteLength(json, 'utf8');
}
