/**
 * RimWorld Comms Console, Orbital Trade Beacon & Transport Pods System
 * (Wave 36 Track 4 Standalone Core Module).
 *
 * Pure, 100% deterministic (zero non-deterministic RNG), zero-arbitrage, zero-freebie,
 * save-compact (< 4 KB) simulation engine covering:
 *  1. Comms Console (200W powered): hail rotating Orbital Trade Ships
 *     (bulk_goods, combat_supplier, exotic_goods, prosthetics_trader —
 *     deterministic 6–10d rotation, 2-day orbit window) and call Allied
 *     Factions (real 15 goodwill or 60 Silver escort fee, zero freebies).
 *  2. Orbital Trade Beacon (40W powered, radius-7 stockpile coverage):
 *     executes orbital drop-pod buys/sells with strict Silver & resource
 *     conservation and mathematical zero-arbitrage proof (buyPrice > sellPrice
 *     on every item across all ships and social skill levels).
 *  3. Pod Launcher + Transport Pod: real Chemfuel cost (2.25 Chemfuel per tile
 *     distance, max 150 kg cargo or 1 colonist + gear), supporting 3 launch
 *     missions: Gift Pod (real goods -> faction goodwill), Emergency Supply Drop
 *     (to Echo Sister Cities), and Rapid Assault Drop-Pod (deploying colonists
 *     into Offensive Raids).
 *  4. Compact lossless serialization (< 4 KB) and plain-English Chronicle &
 *     AI Mind digests.
 */

import {
  normalizeUnlockedTechs,
  type DeepTechId,
  type UnlockedTechInput,
} from './deepTechTree';

// ── CONSTANTS ────────────────────────────────────────────────────────────────

export const COMMS_ORBITAL_PODS_SAVE_VERSION = 1;
export const COMMS_ORBITAL_PODS_SAVE_MAX_BYTES = 4096;

export const MAX_RETAINED_CHRONICLE = 10;
export const MAX_RETAINED_TRADE_RECEIPTS = 6;
export const MAX_RETAINED_POD_MISSIONS = 6;
export const MAX_RETAINED_FACTION_CALLS = 6;

export const COMMS_CONSOLE_POWER_W = 200;
export const ORBITAL_TRADE_BEACON_POWER_W = 40;
export const ORBITAL_TRADE_BEACON_RADIUS = 7;

export const ORBITAL_ROTATION_MIN_DAYS = 6;
export const ORBITAL_ROTATION_MAX_DAYS = 10;
export const ORBITAL_WINDOW_DAYS = 2;

export const ALLIED_FACTION_MIN_GOODWILL = 75;
export const ALLIED_CALL_GOODWILL_COST = 15;
export const ALLIED_CALL_SILVER_FEE = 60;
export const ALLIED_CALL_COOLDOWN_DAYS = 4;

export const CHEMFUEL_PER_TILE = 2.25;
export const POD_LAUNCHER_MAX_FUEL = 150;
export const POD_LAUNCHER_MAX_RANGE_TILES = Math.floor(
  POD_LAUNCHER_MAX_FUEL / CHEMFUEL_PER_TILE
);
export const TRANSPORT_POD_MAX_MASS_KG = 150;
export const TRANSPORT_POD_MAX_COLONISTS = 1;
export const COLONIST_BASE_MASS_KG = 70;
export const SILVER_MASS_KG = 0.008;

export const GIFT_POD_SILVER_PER_GOODWILL = 25;
export const GIFT_POD_MAX_GOODWILL_PER_POD = 35;
export const SALVAGE_RECOVERY_RATIO = 0.5;

// ── CANONICAL ENUMS & TYPES ──────────────────────────────────────────────────

export const COMMS_STRUCTURE_IDS = [
  'comms_console',
  'orbital_trade_beacon',
  'pod_launcher',
  'transport_pod',
] as const;

export type CommsStructureId = (typeof COMMS_STRUCTURE_IDS)[number];

export const ORBITAL_SHIP_ARCHETYPES = [
  'bulk_goods',
  'combat_supplier',
  'exotic_goods',
  'prosthetics_trader',
] as const;

export type OrbitalShipArchetype = (typeof ORBITAL_SHIP_ARCHETYPES)[number];

export const ALLIED_CALL_PURPOSES = [
  'request_trade_caravan',
  'request_military_aid',
  'request_supply_escort',
] as const;

export type AlliedCallPurpose = (typeof ALLIED_CALL_PURPOSES)[number];

export const ALLIED_PAYMENT_METHODS = ['goodwill', 'silver'] as const;
export type AlliedPaymentMethod = (typeof ALLIED_PAYMENT_METHODS)[number];

export const POD_MISSION_KINDS = [
  'gift_pod',
  'emergency_supply_drop',
  'rapid_assault_pod',
] as const;

export type PodMissionKind = (typeof POD_MISSION_KINDS)[number];

export const CHRONICLE_CATEGORIES = [
  'comms',
  'orbital_trade',
  'diplomacy',
  'transport_pod',
  'infrastructure',
] as const;

export type CommsChronicleCategory = (typeof CHRONICLE_CATEGORIES)[number];

export const ORBITAL_ITEM_IDS = [
  // Bulk goods & colony staples
  'wood',
  'stone',
  'steel',
  'raw_food',
  'meal',
  'cloth',
  'chemfuel',
  'component',
  'medicine',
  // Combat supplier
  'plasteel',
  'flak_vest',
  'assault_rifle',
  'charge_rifle',
  'emp_grenades',
  // Exotic goods
  'gold',
  'advanced_component',
  'glitterworld_medicine',
  'psychic_soothe_pulser',
  'ai_persona_core',
  // Prosthetics trader
  'simple_prosthetic_arm',
  'bionic_arm',
  'bionic_leg',
  'bionic_eye',
  'archotech_implant',
] as const;

export type OrbitalItemId = (typeof ORBITAL_ITEM_IDS)[number];

export type ColonyResourceMap = Partial<Record<OrbitalItemId | 'silver', number>>;

export interface CommsStructureSpec {
  readonly id: CommsStructureId;
  readonly label: string;
  readonly powerW: number;
  readonly requiredTech: DeepTechId;
  readonly buildCost: Readonly<Partial<Record<OrbitalItemId, number>>>;
  readonly maxHp: number;
  readonly coverageRadius: number;
  readonly maxFuelChemfuel: number;
}

export interface OrbitalItemSpec {
  readonly id: OrbitalItemId;
  readonly label: string;
  readonly baseMarketValue: number;
  readonly massKg: number;
  readonly reliefWeight: number;
  readonly archetypes: readonly OrbitalShipArchetype[];
}

export interface OrbitalShipArchetypeSpec {
  readonly id: OrbitalShipArchetype;
  readonly label: string;
  readonly buyBias: number;
  readonly sellBias: number;
  readonly minSilverReserve: number;
  readonly maxSilverReserve: number;
  readonly namePrefixes: readonly string[];
  readonly nameSuffixes: readonly string[];
}

export interface PlacedCommsStructure {
  uid: string;
  id: Exclude<CommsStructureId, 'transport_pod'>;
  x: number;
  y: number;
  hp: number;
  fuelChemfuel: number;
  hasPod: boolean;
}

export interface OrbitalTradeShip {
  id: string;
  name: string;
  archetype: OrbitalShipArchetype;
  arrivalDay: number;
  departureDay: number;
  silverReserve: number;
  hailed: boolean;
  stock: Partial<Record<OrbitalItemId, number>>;
}

export interface OrbitalFactionStanding {
  id: string;
  name: string;
  goodwill: number;
  cooldownUntilDay: number;
}

export interface StockpileTile {
  id: string;
  x: number;
  y: number;
  silver: number;
  items: Partial<Record<OrbitalItemId, number>>;
}

export interface OrbitalTradeQuote {
  itemId: OrbitalItemId;
  label: string;
  shipStock: number;
  buyPrice: number;
  sellPrice: number;
  spreadSilver: number;
}

export interface OrbitalTradeReceipt {
  id: string;
  day: number;
  shipId: string;
  archetype: OrbitalShipArchetype;
  side: 'buy' | 'sell';
  itemId: OrbitalItemId;
  qty: number;
  unitPrice: number;
  totalSilver: number;
}

export interface AlliedFactionCallReceipt {
  id: string;
  day: number;
  factionId: string;
  purpose: AlliedCallPurpose;
  paymentMethod: AlliedPaymentMethod;
  costAmount: number;
  etaDay: number;
}

export interface PodColonistPassenger {
  colonistId: string;
  colonistName: string;
  gearMassKg: number;
  weaponId?: string;
  combatRating?: number;
}

export interface PodMissionReceipt {
  id: string;
  day: number;
  kind: PodMissionKind;
  launcherUid: string;
  targetId: string;
  targetName: string;
  distanceTiles: number;
  chemfuelSpent: number;
  totalMassKg: number;
  cargoSilverValue: number;
  colonistId: string | null;
  outcomeValue: number;
}

export interface CommsChronicleEntry {
  day: number;
  category: CommsChronicleCategory;
  text: string;
}

export interface CommsOrbitalPodsState {
  version: number;
  seed: number;
  currentDay: number;
  rotationIndex: number;
  nextShipArrivalDay: number;
  nextSeq: number;
  structures: PlacedCommsStructure[];
  activeShip: OrbitalTradeShip | null;
  factions: OrbitalFactionStanding[];
  tradeReceipts: OrbitalTradeReceipt[];
  factionCalls: AlliedFactionCallReceipt[];
  podMissions: PodMissionReceipt[];
  chronicle: CommsChronicleEntry[];
}

export interface ZeroArbitrageAuditResult {
  valid: boolean;
  itemsChecked: number;
  archetypePairsChecked: number;
  structuresChecked: number;
  minSpreadSilver: number;
  violations: string[];
}

export interface CommsOrbitalAiMindDigest {
  headline: string;
  commsStatus: string;
  orbitalTradeSummary: string;
  transportPodSummary: string;
  alerts: string[];
  recommendations: string[];
  recentChronicle: string[];
  plainText: string;
}

// ── CATALOGS ─────────────────────────────────────────────────────────────────

export const COMMS_STRUCTURE_CATALOG: Readonly<
  Record<CommsStructureId, CommsStructureSpec>
> = {
  comms_console: {
    id: 'comms_console',
    label: 'Comms Console',
    powerW: COMMS_CONSOLE_POWER_W,
    requiredTech: 'electricity',
    buildCost: { steel: 120, component: 4 },
    maxHp: 250,
    coverageRadius: 0,
    maxFuelChemfuel: 0,
  },
  orbital_trade_beacon: {
    id: 'orbital_trade_beacon',
    label: 'Orbital Trade Beacon',
    powerW: ORBITAL_TRADE_BEACON_POWER_W,
    requiredTech: 'electricity',
    buildCost: { steel: 40, component: 1 },
    maxHp: 100,
    coverageRadius: ORBITAL_TRADE_BEACON_RADIUS,
    maxFuelChemfuel: 0,
  },
  pod_launcher: {
    id: 'pod_launcher',
    label: 'Pod Launcher',
    powerW: 0,
    requiredTech: 'transport_pods',
    buildCost: { steel: 50, component: 1 },
    maxHp: 180,
    coverageRadius: 0,
    maxFuelChemfuel: POD_LAUNCHER_MAX_FUEL,
  },
  transport_pod: {
    id: 'transport_pod',
    label: 'Transport Pod',
    powerW: 0,
    requiredTech: 'transport_pods',
    buildCost: { steel: 50, component: 1 },
    maxHp: 120,
    coverageRadius: 0,
    maxFuelChemfuel: 0,
  },
};

export const ORBITAL_ITEM_CATALOG: Readonly<
  Record<OrbitalItemId, OrbitalItemSpec>
> = {
  wood: {
    id: 'wood',
    label: 'Wood',
    baseMarketValue: 2,
    massKg: 1.0,
    reliefWeight: 1.0,
    archetypes: ['bulk_goods'],
  },
  stone: {
    id: 'stone',
    label: 'Stone Blocks',
    baseMarketValue: 2,
    massKg: 1.5,
    reliefWeight: 0.9,
    archetypes: ['bulk_goods'],
  },
  steel: {
    id: 'steel',
    label: 'Steel',
    baseMarketValue: 5,
    massKg: 0.5,
    reliefWeight: 1.0,
    archetypes: ['bulk_goods', 'combat_supplier'],
  },
  raw_food: {
    id: 'raw_food',
    label: 'Raw Food',
    baseMarketValue: 3,
    massKg: 0.5,
    reliefWeight: 1.25,
    archetypes: ['bulk_goods'],
  },
  meal: {
    id: 'meal',
    label: 'Packaged Meals',
    baseMarketValue: 8,
    massKg: 0.5,
    reliefWeight: 1.4,
    archetypes: ['bulk_goods', 'combat_supplier'],
  },
  cloth: {
    id: 'cloth',
    label: 'Cloth',
    baseMarketValue: 4,
    massKg: 0.25,
    reliefWeight: 1.0,
    archetypes: ['bulk_goods', 'exotic_goods'],
  },
  chemfuel: {
    id: 'chemfuel',
    label: 'Chemfuel',
    baseMarketValue: 12,
    massKg: 0.4,
    reliefWeight: 1.1,
    archetypes: ['bulk_goods', 'combat_supplier'],
  },
  component: {
    id: 'component',
    label: 'Components',
    baseMarketValue: 35,
    massKg: 0.6,
    reliefWeight: 1.2,
    archetypes: ['bulk_goods', 'combat_supplier', 'exotic_goods', 'prosthetics_trader'],
  },
  medicine: {
    id: 'medicine',
    label: 'Industrial Medicine',
    baseMarketValue: 22,
    massKg: 0.5,
    reliefWeight: 1.5,
    archetypes: ['bulk_goods', 'combat_supplier', 'prosthetics_trader'],
  },
  plasteel: {
    id: 'plasteel',
    label: 'Plasteel',
    baseMarketValue: 14,
    massKg: 0.25,
    reliefWeight: 1.0,
    archetypes: ['combat_supplier', 'exotic_goods'],
  },
  flak_vest: {
    id: 'flak_vest',
    label: 'Flak Vest',
    baseMarketValue: 180,
    massKg: 4.0,
    reliefWeight: 1.0,
    archetypes: ['combat_supplier'],
  },
  assault_rifle: {
    id: 'assault_rifle',
    label: 'Assault Rifle',
    baseMarketValue: 360,
    massKg: 3.5,
    reliefWeight: 1.0,
    archetypes: ['combat_supplier'],
  },
  charge_rifle: {
    id: 'charge_rifle',
    label: 'Charge Rifle',
    baseMarketValue: 680,
    massKg: 4.6,
    reliefWeight: 1.0,
    archetypes: ['combat_supplier', 'exotic_goods'],
  },
  emp_grenades: {
    id: 'emp_grenades',
    label: 'EMP Grenades',
    baseMarketValue: 160,
    massKg: 1.5,
    reliefWeight: 1.0,
    archetypes: ['combat_supplier'],
  },
  gold: {
    id: 'gold',
    label: 'Gold',
    baseMarketValue: 18,
    massKg: 0.08,
    reliefWeight: 1.0,
    archetypes: ['exotic_goods', 'bulk_goods'],
  },
  advanced_component: {
    id: 'advanced_component',
    label: 'Advanced Component',
    baseMarketValue: 140,
    massKg: 0.6,
    reliefWeight: 1.15,
    archetypes: ['exotic_goods', 'prosthetics_trader'],
  },
  glitterworld_medicine: {
    id: 'glitterworld_medicine',
    label: 'Glitterworld Medicine',
    baseMarketValue: 95,
    massKg: 0.35,
    reliefWeight: 1.75,
    archetypes: ['exotic_goods', 'prosthetics_trader'],
  },
  psychic_soothe_pulser: {
    id: 'psychic_soothe_pulser',
    label: 'Psychic Soothe Pulser',
    baseMarketValue: 420,
    massKg: 1.2,
    reliefWeight: 1.2,
    archetypes: ['exotic_goods'],
  },
  ai_persona_core: {
    id: 'ai_persona_core',
    label: 'AI Persona Core',
    baseMarketValue: 950,
    massKg: 2.0,
    reliefWeight: 1.0,
    archetypes: ['exotic_goods'],
  },
  simple_prosthetic_arm: {
    id: 'simple_prosthetic_arm',
    label: 'Simple Prosthetic Arm',
    baseMarketValue: 160,
    massKg: 2.0,
    reliefWeight: 1.1,
    archetypes: ['prosthetics_trader'],
  },
  bionic_arm: {
    id: 'bionic_arm',
    label: 'Bionic Arm',
    baseMarketValue: 520,
    massKg: 1.5,
    reliefWeight: 1.2,
    archetypes: ['prosthetics_trader', 'exotic_goods'],
  },
  bionic_leg: {
    id: 'bionic_leg',
    label: 'Bionic Leg',
    baseMarketValue: 520,
    massKg: 1.8,
    reliefWeight: 1.2,
    archetypes: ['prosthetics_trader'],
  },
  bionic_eye: {
    id: 'bionic_eye',
    label: 'Bionic Eye',
    baseMarketValue: 560,
    massKg: 0.5,
    reliefWeight: 1.2,
    archetypes: ['prosthetics_trader'],
  },
  archotech_implant: {
    id: 'archotech_implant',
    label: 'Archotech Implant',
    baseMarketValue: 1100,
    massKg: 1.0,
    reliefWeight: 1.3,
    archetypes: ['prosthetics_trader', 'exotic_goods'],
  },
};

export const ORBITAL_SHIP_ARCHETYPE_SPECS: Readonly<
  Record<OrbitalShipArchetype, OrbitalShipArchetypeSpec>
> = {
  bulk_goods: {
    id: 'bulk_goods',
    label: 'Bulk Goods Trader',
    buyBias: 1.14,
    sellBias: 0.62,
    minSilverReserve: 1400,
    maxSilverReserve: 2400,
    namePrefixes: ['Vanguard', 'Ceres', 'Meridian', 'Alder'],
    nameSuffixes: ['Hauler', 'Freighter', 'Bulkline', 'Barge'],
  },
  combat_supplier: {
    id: 'combat_supplier',
    label: 'Combat Supplier',
    buyBias: 1.18,
    sellBias: 0.58,
    minSilverReserve: 1800,
    maxSilverReserve: 3000,
    namePrefixes: ['Aegis', 'Bastion', 'Valkyrie', 'Ironclad'],
    nameSuffixes: ['Armory', 'Ordnance', 'Arsenal', 'Frigate'],
  },
  exotic_goods: {
    id: 'exotic_goods',
    label: 'Exotic Goods Trader',
    buyBias: 1.22,
    sellBias: 0.56,
    minSilverReserve: 2200,
    maxSilverReserve: 3600,
    namePrefixes: ['Solstice', 'Astral', 'Mirage', 'Zenith'],
    nameSuffixes: ['Curio', 'Reliquary', 'Exchange', 'Caravel'],
  },
  prosthetics_trader: {
    id: 'prosthetics_trader',
    label: 'Prosthetics Trader',
    buyBias: 1.20,
    sellBias: 0.60,
    minSilverReserve: 2000,
    maxSilverReserve: 3400,
    namePrefixes: ['Helix', 'Synapse', 'Vitruvian', 'Biolab'],
    nameSuffixes: ['Medship', 'Clinic', 'Augments', 'Cruiser'],
  },
};

export const DEFAULT_ORBITAL_FACTIONS: readonly OrbitalFactionStanding[] = [
  { id: 'outlander_union', name: 'Outlander Union', goodwill: 82, cooldownUntilDay: 1 },
  { id: 'iron_pact', name: 'Iron Pact', goodwill: 76, cooldownUntilDay: 1 },
  { id: 'sable_guild', name: 'Sable Guild', goodwill: 25, cooldownUntilDay: 1 },
];

// ── DETERMINISTIC HASH / PRNG HELPERS (ZERO NON-DETERMINISTIC RNG) ───────────

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Deterministic 32-bit FNV-1a + Murmur finalizer hash. Zero non-deterministic RNG. */
export function deterministicHash(seed: number, salt: string): number {
  let h = (2166136261 ^ (seed >>> 0)) >>> 0;
  for (let i = 0; i < salt.length; i += 1) {
    h ^= salt.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** Deterministic integer in [min, max] inclusive. */
export function deterministicInt(
  seed: number,
  salt: string,
  min: number,
  max: number
): number {
  const lo = Math.floor(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  if (lo === hi) return lo;
  const span = hi - lo + 1;
  return lo + (deterministicHash(seed, salt) % span);
}

function appendChronicle(
  entries: readonly CommsChronicleEntry[],
  day: number,
  category: CommsChronicleCategory,
  text: string
): CommsChronicleEntry[] {
  const next = [...entries, { day, category, text }];
  return next.slice(-MAX_RETAINED_CHRONICLE);
}

function cloneResources(bag: ColonyResourceMap): ColonyResourceMap {
  const out: ColonyResourceMap = {};
  for (const [k, v] of Object.entries(bag)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      out[k as keyof ColonyResourceMap] = round2(v);
    }
  }
  return out;
}

function cloneTiles(tiles: readonly StockpileTile[]): StockpileTile[] {
  return tiles.map((t) => ({
    id: t.id,
    x: t.x,
    y: t.y,
    silver: Math.max(0, Math.floor(t.silver)),
    items: { ...t.items },
  }));
}

// ── 1. INITIALIZATION & DETERMINISTIC ORBITAL ROTATION ───────────────────────

export function getRotationIntervalDays(seed: number, rotationIndex: number): number {
  return deterministicInt(
    seed,
    `orbit_interval_${rotationIndex}`,
    ORBITAL_ROTATION_MIN_DAYS,
    ORBITAL_ROTATION_MAX_DAYS
  );
}

export function getRotationArchetype(
  seed: number,
  rotationIndex: number
): OrbitalShipArchetype {
  // Deterministic Fisher-Yates permutation per 4-ship cycle so all 4 archetypes appear regularly
  const cycle = Math.floor(rotationIndex / ORBITAL_SHIP_ARCHETYPES.length);
  const slot = rotationIndex % ORBITAL_SHIP_ARCHETYPES.length;
  const pool: OrbitalShipArchetype[] = [...ORBITAL_SHIP_ARCHETYPES];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = deterministicInt(seed, `orbit_perm_${cycle}_${i}`, 0, i);
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool[slot];
}

export function generateOrbitalTradeShip(
  seed: number,
  rotationIndex: number,
  arrivalDay: number
): OrbitalTradeShip {
  const archetype = getRotationArchetype(seed, rotationIndex);
  const spec = ORBITAL_SHIP_ARCHETYPE_SPECS[archetype];
  const prefix =
    spec.namePrefixes[
      deterministicInt(seed, `ship_pre_${rotationIndex}`, 0, spec.namePrefixes.length - 1)
    ];
  const suffix =
    spec.nameSuffixes[
      deterministicInt(seed, `ship_suf_${rotationIndex}`, 0, spec.nameSuffixes.length - 1)
    ];
  const silverReserve = deterministicInt(
    seed,
    `ship_silver_${rotationIndex}`,
    spec.minSilverReserve,
    spec.maxSilverReserve
  );

  const stock: Partial<Record<OrbitalItemId, number>> = {};
  for (const itemId of ORBITAL_ITEM_IDS) {
    const item = ORBITAL_ITEM_CATALOG[itemId];
    if (!item.archetypes.includes(archetype)) continue;
    // Scale stock count inversely with item value so bulk goods have high stacks and archotech has 1–2
    let minQty = 1;
    let maxQty = 2;
    if (item.baseMarketValue <= 10) {
      minQty = 60;
      maxQty = 180;
    } else if (item.baseMarketValue <= 30) {
      minQty = 18;
      maxQty = 55;
    } else if (item.baseMarketValue <= 100) {
      minQty = 6;
      maxQty = 18;
    } else if (item.baseMarketValue <= 400) {
      minQty = 2;
      maxQty = 6;
    }
    stock[itemId] = deterministicInt(
      seed,
      `ship_stock_${rotationIndex}_${itemId}`,
      minQty,
      maxQty
    );
  }

  return {
    id: `orb_${rotationIndex}_${arrivalDay}`,
    name: `${prefix} ${suffix}`,
    archetype,
    arrivalDay,
    departureDay: arrivalDay + ORBITAL_WINDOW_DAYS,
    silverReserve,
    hailed: false,
    stock,
  };
}

export function createInitialCommsOrbitalPodsState(options?: {
  seed?: number;
  day?: number;
  factions?: readonly OrbitalFactionStanding[];
}): CommsOrbitalPodsState {
  const seed =
    typeof options?.seed === 'number' && Number.isFinite(options.seed)
      ? Math.floor(options.seed) >>> 0
      : 1337;
  const currentDay =
    typeof options?.day === 'number' && options.day >= 1
      ? Math.floor(options.day)
      : 1;
  const firstInterval = getRotationIntervalDays(seed, 0);
  const factions = (options?.factions ?? DEFAULT_ORBITAL_FACTIONS).map((f) => ({
    id: f.id,
    name: f.name,
    goodwill: clamp(Math.floor(f.goodwill), -100, 100),
    cooldownUntilDay: Math.max(1, Math.floor(f.cooldownUntilDay)),
  }));

  return {
    version: COMMS_ORBITAL_PODS_SAVE_VERSION,
    seed,
    currentDay,
    rotationIndex: 0,
    nextShipArrivalDay: currentDay + firstInterval,
    nextSeq: 1,
    structures: [],
    activeShip: null,
    factions,
    tradeReceipts: [],
    factionCalls: [],
    podMissions: [],
    chronicle: [],
  };
}

export function isShipInOrbit(
  ship: OrbitalTradeShip | null,
  currentDay: number
): boolean {
  if (!ship) return false;
  return currentDay >= ship.arrivalDay && currentDay < ship.departureDay;
}

/**
 * Deterministically advances the orbital rotation clock to `targetDay`.
 * Jumping N days produces the exact same state as ticking 1 day at a time.
 */
export function tickCommsOrbitalPods(
  state: CommsOrbitalPodsState,
  targetDay: number
): CommsOrbitalPodsState {
  const finalDay = Math.max(state.currentDay, Math.floor(targetDay));
  if (finalDay === state.currentDay) {
    return state;
  }

  let activeShip = state.activeShip
    ? { ...state.activeShip, stock: { ...state.activeShip.stock } }
    : null;
  let rotationIndex = state.rotationIndex;
  let nextShipArrivalDay = state.nextShipArrivalDay;
  let chronicle = [...state.chronicle];

  for (let d = state.currentDay + 1; d <= finalDay; d += 1) {
    if (activeShip && d >= activeShip.departureDay) {
      chronicle = appendChronicle(
        chronicle,
        d,
        'orbital_trade',
        `${activeShip.name} (${ORBITAL_SHIP_ARCHETYPE_SPECS[activeShip.archetype].label}) left orbit after its 2-day trade window.`
      );
      activeShip = null;
    }

    if (!activeShip && d >= nextShipArrivalDay) {
      const ship = generateOrbitalTradeShip(state.seed, rotationIndex, d);
      activeShip = ship;
      rotationIndex += 1;
      const interval = getRotationIntervalDays(state.seed, rotationIndex);
      nextShipArrivalDay = d + interval;
      chronicle = appendChronicle(
        chronicle,
        d,
        'orbital_trade',
        `${ship.name} (${ORBITAL_SHIP_ARCHETYPE_SPECS[ship.archetype].label}) entered orbit for 2 days (leaves Day ${ship.departureDay}).`
      );
    }
  }

  return {
    ...state,
    currentDay: finalDay,
    rotationIndex,
    nextShipArrivalDay,
    activeShip,
    chronicle,
  };
}

// ── 2. STRUCTURE CONSTRUCTION, POWER & BEACON COVERAGE ───────────────────────

export function getStructureBuildCostSilver(id: CommsStructureId): number {
  const cost = COMMS_STRUCTURE_CATALOG[id].buildCost;
  let total = 0;
  for (const [mat, qty] of Object.entries(cost)) {
    if (!qty || qty <= 0) continue;
    const item = ORBITAL_ITEM_CATALOG[mat as OrbitalItemId];
    total += qty * (item?.baseMarketValue ?? 1);
  }
  return total;
}

export function getStructureSalvageSilver(id: CommsStructureId): number {
  const cost = COMMS_STRUCTURE_CATALOG[id].buildCost;
  let total = 0;
  for (const [mat, qty] of Object.entries(cost)) {
    if (!qty || qty <= 0) continue;
    const refunded = Math.floor(qty * SALVAGE_RECOVERY_RATIO);
    const item = ORBITAL_ITEM_CATALOG[mat as OrbitalItemId];
    total += refunded * (item?.baseMarketValue ?? 1);
  }
  return total;
}

export function getTotalCommsPowerDrawW(
  state: CommsOrbitalPodsState,
  gridPowered: boolean
): number {
  if (!gridPowered) return 0;
  let total = 0;
  for (const s of state.structures) {
    if (s.hp <= 0) continue;
    total += COMMS_STRUCTURE_CATALOG[s.id].powerW;
  }
  return total;
}

export function hasPoweredCommsConsole(
  state: CommsOrbitalPodsState,
  gridPowered: boolean
): boolean {
  if (!gridPowered) return false;
  return state.structures.some((s) => s.id === 'comms_console' && s.hp > 0);
}

export function getPoweredBeacons(
  state: CommsOrbitalPodsState,
  gridPowered: boolean
): PlacedCommsStructure[] {
  if (!gridPowered) return [];
  return state.structures.filter(
    (s) => s.id === 'orbital_trade_beacon' && s.hp > 0
  );
}

export function isTileCoveredByBeacon(
  x: number,
  y: number,
  state: CommsOrbitalPodsState,
  gridPowered: boolean
): boolean {
  const beacons = getPoweredBeacons(state, gridPowered);
  const r2 = ORBITAL_TRADE_BEACON_RADIUS * ORBITAL_TRADE_BEACON_RADIUS;
  for (const b of beacons) {
    const dx = x - b.x;
    const dy = y - b.y;
    if (dx * dx + dy * dy <= r2) {
      return true;
    }
  }
  return false;
}

export function getBeaconCoveredInventory(
  state: CommsOrbitalPodsState,
  tiles: readonly StockpileTile[],
  gridPowered: boolean
): {
  coveredTileCount: number;
  uncoveredTileCount: number;
  silver: number;
  items: Partial<Record<OrbitalItemId, number>>;
} {
  let coveredTileCount = 0;
  let uncoveredTileCount = 0;
  let silver = 0;
  const items: Partial<Record<OrbitalItemId, number>> = {};

  for (const t of tiles) {
    if (!isTileCoveredByBeacon(t.x, t.y, state, gridPowered)) {
      uncoveredTileCount += 1;
      continue;
    }
    coveredTileCount += 1;
    silver += Math.max(0, Math.floor(t.silver));
    for (const [k, qty] of Object.entries(t.items)) {
      if (typeof qty !== 'number' || qty <= 0) continue;
      const itemId = k as OrbitalItemId;
      items[itemId] = (items[itemId] ?? 0) + Math.floor(qty);
    }
  }

  return { coveredTileCount, uncoveredTileCount, silver, items };
}

export interface BuildCommsStructureResult {
  ok: boolean;
  reason?: string;
  uid?: string;
  state: CommsOrbitalPodsState;
  resources: ColonyResourceMap;
}

export function buildCommsStructure(
  state: CommsOrbitalPodsState,
  params: {
    id: CommsStructureId;
    x: number;
    y: number;
    resources: ColonyResourceMap;
    unlockedTechs: UnlockedTechInput;
    launcherUid?: string;
  }
): BuildCommsStructureResult {
  const spec = COMMS_STRUCTURE_CATALOG[params.id];
  const unlocked = normalizeUnlockedTechs(params.unlockedTechs);
  const nextResources = cloneResources(params.resources);

  if (!unlocked.has(spec.requiredTech)) {
    return {
      ok: false,
      reason: `Requires technology '${spec.requiredTech}' to build ${spec.label}.`,
      state,
      resources: nextResources,
    };
  }

  // Validate materials
  for (const [mat, needed] of Object.entries(spec.buildCost)) {
    if (!needed || needed <= 0) continue;
    const have = nextResources[mat as keyof ColonyResourceMap] ?? 0;
    if (have < needed) {
      return {
        ok: false,
        reason: `Insufficient ${mat}: need ${needed}, have ${have}.`,
        state,
        resources: nextResources,
      };
    }
  }

  if (params.id === 'transport_pod') {
    const launcher = state.structures.find(
      (s) =>
        s.id === 'pod_launcher' &&
        s.hp > 0 &&
        (params.launcherUid ? s.uid === params.launcherUid : s.x === params.x && s.y === params.y)
    );
    if (!launcher) {
      return {
        ok: false,
        reason: 'Transport Pod must be built on an intact Pod Launcher.',
        state,
        resources: nextResources,
      };
    }
    if (launcher.hasPod) {
      return {
        ok: false,
        reason: `Pod Launcher ${launcher.uid} already has a mounted Transport Pod.`,
        state,
        resources: nextResources,
      };
    }

    for (const [mat, needed] of Object.entries(spec.buildCost)) {
      if (!needed || needed <= 0) continue;
      nextResources[mat as keyof ColonyResourceMap] = round2(
        (nextResources[mat as keyof ColonyResourceMap] ?? 0) - needed
      );
    }

    const nextStructures = state.structures.map((s) =>
      s.uid === launcher.uid ? { ...s, hasPod: true } : s
    );
    const chronicle = appendChronicle(
      state.chronicle,
      state.currentDay,
      'infrastructure',
      `Mounted a new Transport Pod onto launcher ${launcher.uid}.`
    );

    return {
      ok: true,
      uid: launcher.uid,
      state: {
        ...state,
        structures: nextStructures,
        chronicle,
      },
      resources: nextResources,
    };
  }

  const occupied = state.structures.some(
    (s) => s.hp > 0 && s.x === params.x && s.y === params.y
  );
  if (occupied) {
    return {
      ok: false,
      reason: `Tile (${params.x}, ${params.y}) is already occupied.`,
      state,
      resources: nextResources,
    };
  }

  for (const [mat, needed] of Object.entries(spec.buildCost)) {
    if (!needed || needed <= 0) continue;
    nextResources[mat as keyof ColonyResourceMap] = round2(
      (nextResources[mat as keyof ColonyResourceMap] ?? 0) - needed
    );
  }

  const uid = `${params.id}_${state.nextSeq}`;
  const placed: PlacedCommsStructure = {
    uid,
    id: params.id,
    x: Math.floor(params.x),
    y: Math.floor(params.y),
    hp: spec.maxHp,
    fuelChemfuel: 0,
    hasPod: false,
  };

  const chronicle = appendChronicle(
    state.chronicle,
    state.currentDay,
    'infrastructure',
    `Built ${spec.label} at (${placed.x}, ${placed.y})${spec.powerW > 0 ? ` (${spec.powerW}W)` : ''}.`
  );

  return {
    ok: true,
    uid,
    state: {
      ...state,
      nextSeq: state.nextSeq + 1,
      structures: [...state.structures, placed],
      chronicle,
    },
    resources: nextResources,
  };
}

export function deconstructCommsStructure(
  state: CommsOrbitalPodsState,
  params: { uid: string; resources: ColonyResourceMap }
): {
  ok: boolean;
  reason?: string;
  state: CommsOrbitalPodsState;
  resources: ColonyResourceMap;
} {
  const nextResources = cloneResources(params.resources);
  const target = state.structures.find((s) => s.uid === params.uid);
  if (!target) {
    return {
      ok: false,
      reason: `Structure '${params.uid}' not found.`,
      state,
      resources: nextResources,
    };
  }

  const spec = COMMS_STRUCTURE_CATALOG[target.id];
  for (const [mat, cost] of Object.entries(spec.buildCost)) {
    if (!cost || cost <= 0) continue;
    const refund = Math.floor(cost * SALVAGE_RECOVERY_RATIO);
    if (refund > 0) {
      nextResources[mat as keyof ColonyResourceMap] = round2(
        (nextResources[mat as keyof ColonyResourceMap] ?? 0) + refund
      );
    }
  }

  if (target.id === 'pod_launcher' && target.hasPod) {
    const podCost = COMMS_STRUCTURE_CATALOG.transport_pod.buildCost;
    for (const [mat, cost] of Object.entries(podCost)) {
      if (!cost || cost <= 0) continue;
      const refund = Math.floor(cost * SALVAGE_RECOVERY_RATIO);
      if (refund > 0) {
        nextResources[mat as keyof ColonyResourceMap] = round2(
          (nextResources[mat as keyof ColonyResourceMap] ?? 0) + refund
        );
      }
    }
  }

  return {
    ok: true,
    state: {
      ...state,
      structures: state.structures.filter((s) => s.uid !== params.uid),
      chronicle: appendChronicle(
        state.chronicle,
        state.currentDay,
        'infrastructure',
        `Deconstructed ${spec.label} (${target.uid}) for 50% salvage.`
      ),
    },
    resources: nextResources,
  };
}

// ── 3. ZERO-ARBITRAGE PRICING & ORBITAL TRADE EXECUTION ──────────────────────

/**
 * Deterministic buy/sell price calculation with mathematical zero-arbitrage guarantee:
 * - Minimum possible buyPrice (social 20, lowest buyBias 1.14): ceil(V * 1.14 * 1.08) = ceil(1.2312 * V)
 * - Maximum possible sellPrice (social 20, highest sellBias 0.62): floor(V * 0.62 * 0.92) = floor(0.5704 * V)
 * Therefore buyPrice > sellPrice strictly holds for every item, every ship pair, and every social level.
 */
export function getOrbitalItemPrices(
  itemId: OrbitalItemId,
  archetype: OrbitalShipArchetype,
  negotiatorSocial = 5
): { buyPrice: number; sellPrice: number } {
  const item = ORBITAL_ITEM_CATALOG[itemId];
  const shipSpec = ORBITAL_SHIP_ARCHETYPE_SPECS[archetype];
  const social = clamp(Math.floor(negotiatorSocial), 0, 20);
  const socialFactor = social * 0.01; // 0.00 .. 0.20

  const buyMult = shipSpec.buyBias * (1.2 - socialFactor * 0.6); // >= 1.2312
  const sellMult = shipSpec.sellBias * (0.8 + socialFactor * 0.6); // <= 0.5704

  const buyPrice = Math.max(2, Math.ceil(item.baseMarketValue * buyMult));
  const sellPrice = Math.max(
    1,
    Math.min(buyPrice - 1, Math.floor(item.baseMarketValue * sellMult))
  );

  return { buyPrice, sellPrice };
}

/**
 * Exhaustive mathematical zero-arbitrage proof across:
 *  1. Every item x every ship archetype x every social skill (0..20): buyPrice > sellPrice.
 *  2. Cross-ship zero-arbitrage: min(buyPrice across all ships/skills) > max(sellPrice across all ships/skills).
 *  3. Structure build vs deconstruct salvage: salvageSilver < buildSilver.
 */
export function verifyOrbitalZeroArbitrage(): ZeroArbitrageAuditResult {
  const violations: string[] = [];
  let minSpreadSilver = Number.POSITIVE_INFINITY;
  let archetypePairsChecked = 0;

  for (const itemId of ORBITAL_ITEM_IDS) {
    let globalMinBuy = Number.POSITIVE_INFINITY;
    let globalMaxSell = 0;

    for (const arch of ORBITAL_SHIP_ARCHETYPES) {
      for (let social = 0; social <= 20; social += 1) {
        const { buyPrice, sellPrice } = getOrbitalItemPrices(itemId, arch, social);
        const spread = buyPrice - sellPrice;
        if (spread < minSpreadSilver) minSpreadSilver = spread;
        if (buyPrice <= sellPrice) {
          violations.push(
            `${itemId}@${arch}(social=${social}): buy=${buyPrice} <= sell=${sellPrice}`
          );
        }
        if (buyPrice < globalMinBuy) globalMinBuy = buyPrice;
        if (sellPrice > globalMaxSell) globalMaxSell = sellPrice;
      }
    }

    archetypePairsChecked +=
      ORBITAL_SHIP_ARCHETYPES.length * ORBITAL_SHIP_ARCHETYPES.length;
    if (globalMinBuy <= globalMaxSell) {
      violations.push(
        `Cross-ship arbitrage on ${itemId}: globalMinBuy=${globalMinBuy} <= globalMaxSell=${globalMaxSell}`
      );
    }
  }

  for (const sid of COMMS_STRUCTURE_IDS) {
    const buildSilver = getStructureBuildCostSilver(sid);
    const salvageSilver = getStructureSalvageSilver(sid);
    if (salvageSilver >= buildSilver) {
      violations.push(
        `Structure ${sid}: salvage=${salvageSilver} >= build=${buildSilver}`
      );
    }
  }

  return {
    valid: violations.length === 0,
    itemsChecked: ORBITAL_ITEM_IDS.length,
    archetypePairsChecked,
    structuresChecked: COMMS_STRUCTURE_IDS.length,
    minSpreadSilver: Number.isFinite(minSpreadSilver) ? minSpreadSilver : 0,
    violations,
  };
}

export interface HailOrbitalShipResult {
  ok: boolean;
  reason?: string;
  state: CommsOrbitalPodsState;
  ship: OrbitalTradeShip | null;
  remainingOrbitDays: number;
  quotes: OrbitalTradeQuote[];
}

export function hailOrbitalShip(
  state: CommsOrbitalPodsState,
  params: {
    gridPowered: boolean;
    negotiatorName: string;
    negotiatorSocial?: number;
  }
): HailOrbitalShipResult {
  if (!hasPoweredCommsConsole(state, params.gridPowered)) {
    return {
      ok: false,
      reason: `Requires a powered Comms Console (${COMMS_CONSOLE_POWER_W}W) to hail orbital ships.`,
      state,
      ship: state.activeShip,
      remainingOrbitDays: 0,
      quotes: [],
    };
  }

  if (!state.activeShip || !isShipInOrbit(state.activeShip, state.currentDay)) {
    return {
      ok: false,
      reason: `No orbital trade ship is currently in range (next expected Day ${state.nextShipArrivalDay}).`,
      state,
      ship: null,
      remainingOrbitDays: 0,
      quotes: [],
    };
  }

  const ship: OrbitalTradeShip = {
    ...state.activeShip,
    hailed: true,
    stock: { ...state.activeShip.stock },
  };
  const social = params.negotiatorSocial ?? 5;
  const quotes: OrbitalTradeQuote[] = [];

  for (const itemId of ORBITAL_ITEM_IDS) {
    const spec = ORBITAL_ITEM_CATALOG[itemId];
    if (!spec.archetypes.includes(ship.archetype)) continue;
    const { buyPrice, sellPrice } = getOrbitalItemPrices(
      itemId,
      ship.archetype,
      social
    );
    quotes.push({
      itemId,
      label: spec.label,
      shipStock: ship.stock[itemId] ?? 0,
      buyPrice,
      sellPrice,
      spreadSilver: buyPrice - sellPrice,
    });
  }

  const chronicle = appendChronicle(
    state.chronicle,
    state.currentDay,
    'comms',
    `${params.negotiatorName} hailed ${ship.name} (${ORBITAL_SHIP_ARCHETYPE_SPECS[ship.archetype].label}) via Comms Console.`
  );

  return {
    ok: true,
    state: {
      ...state,
      activeShip: ship,
      chronicle,
    },
    ship,
    remainingOrbitDays: Math.max(0, ship.departureDay - state.currentDay),
    quotes,
  };
}

export interface OrbitalTradeResult {
  ok: boolean;
  reason?: string;
  state: CommsOrbitalPodsState;
  tiles: StockpileTile[];
  receipt?: OrbitalTradeReceipt;
  conservation?: {
    colonySilverBefore: number;
    colonySilverAfter: number;
    shipSilverBefore: number;
    shipSilverAfter: number;
    totalSilverBefore: number;
    totalSilverAfter: number;
    colonyItemBefore: number;
    colonyItemAfter: number;
    shipItemBefore: number;
    shipItemAfter: number;
    totalItemBefore: number;
    totalItemAfter: number;
  };
}

export function executeOrbitalTrade(
  state: CommsOrbitalPodsState,
  params: {
    side: 'buy' | 'sell';
    itemId: OrbitalItemId;
    qty: number;
    tiles: readonly StockpileTile[];
    gridPowered: boolean;
    negotiatorSocial?: number;
  }
): OrbitalTradeResult {
  const nextTiles = cloneTiles(params.tiles);
  const qty = Math.floor(params.qty);

  if (!Number.isFinite(qty) || qty <= 0) {
    return {
      ok: false,
      reason: 'Trade quantity must be a positive integer.',
      state,
      tiles: nextTiles,
    };
  }

  if (!hasPoweredCommsConsole(state, params.gridPowered)) {
    return {
      ok: false,
      reason: `Requires a powered Comms Console (${COMMS_CONSOLE_POWER_W}W).`,
      state,
      tiles: nextTiles,
    };
  }

  const beacons = getPoweredBeacons(state, params.gridPowered);
  if (beacons.length === 0) {
    return {
      ok: false,
      reason: `Requires at least one powered Orbital Trade Beacon (${ORBITAL_TRADE_BEACON_POWER_W}W).`,
      state,
      tiles: nextTiles,
    };
  }

  if (!state.activeShip || !isShipInOrbit(state.activeShip, state.currentDay)) {
    return {
      ok: false,
      reason: 'No orbital trade ship is currently in orbit.',
      state,
      tiles: nextTiles,
    };
  }

  const ship = {
    ...state.activeShip,
    stock: { ...state.activeShip.stock },
  };
  const itemSpec = ORBITAL_ITEM_CATALOG[params.itemId];
  if (!itemSpec.archetypes.includes(ship.archetype)) {
    return {
      ok: false,
      reason: `${ship.name} (${ORBITAL_SHIP_ARCHETYPE_SPECS[ship.archetype].label}) does not trade ${itemSpec.label}.`,
      state,
      tiles: nextTiles,
    };
  }

  const coveredTiles = nextTiles.filter((t) =>
    isTileCoveredByBeacon(t.x, t.y, state, params.gridPowered)
  );
  if (coveredTiles.length === 0) {
    return {
      ok: false,
      reason: `No stockpile tiles are within radius ${ORBITAL_TRADE_BEACON_RADIUS} of a powered Orbital Trade Beacon.`,
      state,
      tiles: nextTiles,
    };
  }

  const { buyPrice, sellPrice } = getOrbitalItemPrices(
    params.itemId,
    ship.archetype,
    params.negotiatorSocial ?? 5
  );
  const unitPrice = params.side === 'buy' ? buyPrice : sellPrice;
  const totalSilver = unitPrice * qty;

  const colonySilverBefore = nextTiles.reduce((sum, t) => sum + t.silver, 0);
  const colonyItemBefore = nextTiles.reduce(
    (sum, t) => sum + Math.floor(t.items[params.itemId] ?? 0),
    0
  );
  const shipSilverBefore = ship.silverReserve;
  const shipItemBefore = Math.floor(ship.stock[params.itemId] ?? 0);

  if (params.side === 'buy') {
    if (shipItemBefore < qty) {
      return {
        ok: false,
        reason: `${ship.name} only has ${shipItemBefore} ${itemSpec.label} in stock.`,
        state,
        tiles: nextTiles,
      };
    }
    const coveredSilver = coveredTiles.reduce((sum, t) => sum + t.silver, 0);
    if (coveredSilver < totalSilver) {
      return {
        ok: false,
        reason: `Insufficient beacon-covered Silver: need ${totalSilver}, have ${coveredSilver} within radius ${ORBITAL_TRADE_BEACON_RADIUS}.`,
        state,
        tiles: nextTiles,
      };
    }

    // Deduct Silver strictly from covered tiles
    let remainingSilver = totalSilver;
    for (const tile of coveredTiles) {
      if (remainingSilver <= 0) break;
      const take = Math.min(tile.silver, remainingSilver);
      tile.silver -= take;
      remainingSilver -= take;
    }

    // Transfer Silver to ship and drop bought items onto primary covered tile
    ship.silverReserve += totalSilver;
    ship.stock[params.itemId] = shipItemBefore - qty;
    coveredTiles[0].items[params.itemId] =
      Math.floor(coveredTiles[0].items[params.itemId] ?? 0) + qty;
  } else {
    const coveredItemQty = coveredTiles.reduce(
      (sum, t) => sum + Math.floor(t.items[params.itemId] ?? 0),
      0
    );
    if (coveredItemQty < qty) {
      return {
        ok: false,
        reason: `Insufficient beacon-covered ${itemSpec.label}: need ${qty}, have ${coveredItemQty} within radius ${ORBITAL_TRADE_BEACON_RADIUS}.`,
        state,
        tiles: nextTiles,
      };
    }
    if (shipSilverBefore < totalSilver) {
      return {
        ok: false,
        reason: `${ship.name} lacks Silver reserve (need ${totalSilver}, ship has ${shipSilverBefore}).`,
        state,
        tiles: nextTiles,
      };
    }

    // Deduct items strictly from covered tiles
    let remainingItems = qty;
    for (const tile of coveredTiles) {
      if (remainingItems <= 0) break;
      const have = Math.floor(tile.items[params.itemId] ?? 0);
      const take = Math.min(have, remainingItems);
      if (take > 0) {
        const left = have - take;
        if (left > 0) tile.items[params.itemId] = left;
        else delete tile.items[params.itemId];
        remainingItems -= take;
      }
    }

    // Transfer items to ship and drop Silver onto primary covered tile
    ship.stock[params.itemId] = shipItemBefore + qty;
    ship.silverReserve -= totalSilver;
    coveredTiles[0].silver += totalSilver;
  }

  const colonySilverAfter = nextTiles.reduce((sum, t) => sum + t.silver, 0);
  const colonyItemAfter = nextTiles.reduce(
    (sum, t) => sum + Math.floor(t.items[params.itemId] ?? 0),
    0
  );
  const shipSilverAfter = ship.silverReserve;
  const shipItemAfter = Math.floor(ship.stock[params.itemId] ?? 0);

  const receipt: OrbitalTradeReceipt = {
    id: `tr_${state.nextSeq}`,
    day: state.currentDay,
    shipId: ship.id,
    archetype: ship.archetype,
    side: params.side,
    itemId: params.itemId,
    qty,
    unitPrice,
    totalSilver,
  };

  const tradeReceipts = [...state.tradeReceipts, receipt].slice(
    -MAX_RETAINED_TRADE_RECEIPTS
  );
  const verb = params.side === 'buy' ? 'Bought' : 'Sold';
  const prep = params.side === 'buy' ? 'from' : 'to';
  const chronicle = appendChronicle(
    state.chronicle,
    state.currentDay,
    'orbital_trade',
    `${verb} ${qty}x ${itemSpec.label} ${prep} ${ship.name} for ${totalSilver} Silver (${unitPrice} each) via orbital drop-pod.`
  );

  return {
    ok: true,
    state: {
      ...state,
      nextSeq: state.nextSeq + 1,
      activeShip: { ...ship, hailed: true },
      tradeReceipts,
      chronicle,
    },
    tiles: nextTiles,
    receipt,
    conservation: {
      colonySilverBefore,
      colonySilverAfter,
      shipSilverBefore,
      shipSilverAfter,
      totalSilverBefore: colonySilverBefore + shipSilverBefore,
      totalSilverAfter: colonySilverAfter + shipSilverAfter,
      colonyItemBefore,
      colonyItemAfter,
      shipItemBefore,
      shipItemAfter,
      totalItemBefore: colonyItemBefore + shipItemBefore,
      totalItemAfter: colonyItemAfter + shipItemAfter,
    },
  };
}

// ── 4. CALLING ALLIED FACTIONS (15 GOODWILL OR 60 SILVER, ZERO FREEBIES) ─────

export interface CallAlliedFactionResult {
  ok: boolean;
  reason?: string;
  state: CommsOrbitalPodsState;
  colonySilver: number;
  receipt?: AlliedFactionCallReceipt;
}

export function callAlliedFaction(
  state: CommsOrbitalPodsState,
  params: {
    factionId: string;
    purpose: AlliedCallPurpose;
    paymentMethod: AlliedPaymentMethod;
    gridPowered: boolean;
    colonySilver: number;
    negotiatorName: string;
  }
): CallAlliedFactionResult {
  const silverBefore = Math.max(0, Math.floor(params.colonySilver));

  if (!hasPoweredCommsConsole(state, params.gridPowered)) {
    return {
      ok: false,
      reason: `Requires a powered Comms Console (${COMMS_CONSOLE_POWER_W}W) to contact allied factions.`,
      state,
      colonySilver: silverBefore,
    };
  }

  const faction = state.factions.find((f) => f.id === params.factionId);
  if (!faction) {
    return {
      ok: false,
      reason: `Faction '${params.factionId}' not found.`,
      state,
      colonySilver: silverBefore,
    };
  }

  if (faction.goodwill < ALLIED_FACTION_MIN_GOODWILL) {
    return {
      ok: false,
      reason: `${faction.name} is not allied (goodwill ${faction.goodwill} < ${ALLIED_FACTION_MIN_GOODWILL}).`,
      state,
      colonySilver: silverBefore,
    };
  }

  if (state.currentDay < faction.cooldownUntilDay) {
    return {
      ok: false,
      reason: `${faction.name} comms channel is on cooldown until Day ${faction.cooldownUntilDay}.`,
      state,
      colonySilver: silverBefore,
    };
  }

  let nextSilver = silverBefore;
  let nextGoodwill = faction.goodwill;
  let costAmount = 0;

  if (params.paymentMethod === 'goodwill') {
    costAmount = ALLIED_CALL_GOODWILL_COST;
    nextGoodwill = clamp(faction.goodwill - ALLIED_CALL_GOODWILL_COST, -100, 100);
  } else if (params.paymentMethod === 'silver') {
    if (silverBefore < ALLIED_CALL_SILVER_FEE) {
      return {
        ok: false,
        reason: `Insufficient Silver for escort fee: need ${ALLIED_CALL_SILVER_FEE}, have ${silverBefore}.`,
        state,
        colonySilver: silverBefore,
      };
    }
    costAmount = ALLIED_CALL_SILVER_FEE;
    nextSilver = silverBefore - ALLIED_CALL_SILVER_FEE;
  } else {
    return {
      ok: false,
      reason: 'Zero freebies: allied calls require 15 goodwill or 60 Silver escort fee.',
      state,
      colonySilver: silverBefore,
    };
  }

  const etaDays = params.purpose === 'request_military_aid' ? 1 : 2;
  const etaDay = state.currentDay + etaDays;
  const receipt: AlliedFactionCallReceipt = {
    id: `call_${state.nextSeq}`,
    day: state.currentDay,
    factionId: faction.id,
    purpose: params.purpose,
    paymentMethod: params.paymentMethod,
    costAmount,
    etaDay,
  };

  const nextFactions = state.factions.map((f) =>
    f.id === faction.id
      ? {
          ...f,
          goodwill: nextGoodwill,
          cooldownUntilDay: state.currentDay + ALLIED_CALL_COOLDOWN_DAYS,
        }
      : f
  );

  const purposeLabel =
    params.purpose === 'request_military_aid'
      ? 'military reinforcements'
      : params.purpose === 'request_trade_caravan'
        ? 'a trade caravan'
        : 'a supply escort';
  const feeText =
    params.paymentMethod === 'goodwill'
      ? `-${ALLIED_CALL_GOODWILL_COST} goodwill`
      : `${ALLIED_CALL_SILVER_FEE} Silver escort fee`;

  const chronicle = appendChronicle(
    state.chronicle,
    state.currentDay,
    'diplomacy',
    `${params.negotiatorName} called ${faction.name} for ${purposeLabel} (${feeText}, ETA Day ${etaDay}).`
  );

  return {
    ok: true,
    state: {
      ...state,
      nextSeq: state.nextSeq + 1,
      factions: nextFactions,
      factionCalls: [...state.factionCalls, receipt].slice(-MAX_RETAINED_FACTION_CALLS),
      chronicle,
    },
    colonySilver: nextSilver,
    receipt,
  };
}

// ── 5. TRANSPORT PODS (2.25 CHEMFUEL/TILE, 150 KG OR 1 COLONIST + GEAR) ──────

export function calculatePodFuelCost(distanceTiles: number): number {
  if (!Number.isFinite(distanceTiles) || distanceTiles <= 0) return 0;
  return round2(distanceTiles * CHEMFUEL_PER_TILE);
}

export function calculatePodPayloadMassKg(params: {
  cargo?: Partial<Record<OrbitalItemId, number>>;
  silver?: number;
  colonist?: PodColonistPassenger | null;
}): number {
  let mass = 0;
  if (params.colonist) {
    mass += COLONIST_BASE_MASS_KG + Math.max(0, params.colonist.gearMassKg);
  }
  if (params.cargo) {
    for (const [k, qty] of Object.entries(params.cargo)) {
      if (typeof qty !== 'number' || qty <= 0) continue;
      const spec = ORBITAL_ITEM_CATALOG[k as OrbitalItemId];
      if (!spec) continue;
      mass += Math.floor(qty) * spec.massKg;
    }
  }
  if (params.silver && params.silver > 0) {
    mass += Math.floor(params.silver) * SILVER_MASS_KG;
  }
  return round2(mass);
}

export function calculateCargoSilverValue(
  cargo?: Partial<Record<OrbitalItemId, number>>,
  silver = 0
): number {
  let value = Math.max(0, Math.floor(silver));
  if (cargo) {
    for (const [k, qty] of Object.entries(cargo)) {
      if (typeof qty !== 'number' || qty <= 0) continue;
      const spec = ORBITAL_ITEM_CATALOG[k as OrbitalItemId];
      if (!spec) continue;
      value += Math.floor(qty) * spec.baseMarketValue;
    }
  }
  return value;
}

export function refuelPodLauncher(
  state: CommsOrbitalPodsState,
  params: {
    launcherUid: string;
    chemfuelAmount: number;
    resources: ColonyResourceMap;
  }
): {
  ok: boolean;
  reason?: string;
  addedChemfuel: number;
  state: CommsOrbitalPodsState;
  resources: ColonyResourceMap;
} {
  const nextResources = cloneResources(params.resources);
  const launcher = state.structures.find(
    (s) => s.uid === params.launcherUid && s.id === 'pod_launcher' && s.hp > 0
  );
  if (!launcher) {
    return {
      ok: false,
      reason: `Intact Pod Launcher '${params.launcherUid}' not found.`,
      addedChemfuel: 0,
      state,
      resources: nextResources,
    };
  }

  const requested = round2(params.chemfuelAmount);
  if (!Number.isFinite(requested) || requested <= 0) {
    return {
      ok: false,
      reason: 'Refuel amount must be positive.',
      addedChemfuel: 0,
      state,
      resources: nextResources,
    };
  }

  const tankSpace = round2(POD_LAUNCHER_MAX_FUEL - launcher.fuelChemfuel);
  if (tankSpace <= 0) {
    return {
      ok: false,
      reason: `Pod Launcher ${launcher.uid} fuel tank is already full (${POD_LAUNCHER_MAX_FUEL} Chemfuel).`,
      addedChemfuel: 0,
      state,
      resources: nextResources,
    };
  }

  const haveFuel = round2(nextResources.chemfuel ?? 0);
  const toLoad = round2(Math.min(requested, tankSpace));
  if (haveFuel < toLoad) {
    return {
      ok: false,
      reason: `Insufficient Chemfuel: need ${toLoad}, have ${haveFuel}.`,
      addedChemfuel: 0,
      state,
      resources: nextResources,
    };
  }

  nextResources.chemfuel = round2(haveFuel - toLoad);
  const nextStructures = state.structures.map((s) =>
    s.uid === launcher.uid
      ? { ...s, fuelChemfuel: round2(s.fuelChemfuel + toLoad) }
      : s
  );

  return {
    ok: true,
    addedChemfuel: toLoad,
    state: {
      ...state,
      structures: nextStructures,
    },
    resources: nextResources,
  };
}

export interface LaunchTransportPodRequest {
  launcherUid: string;
  kind: PodMissionKind;
  distanceTiles: number;
  targetId: string;
  targetName: string;
  resources: ColonyResourceMap;
  cargo?: Partial<Record<OrbitalItemId, number>>;
  silver?: number;
  colonist?: PodColonistPassenger | null;
  extraColonists?: readonly PodColonistPassenger[];
  dropZoneX?: number;
  dropZoneY?: number;
}

export interface LaunchTransportPodResult {
  ok: boolean;
  reason?: string;
  state: CommsOrbitalPodsState;
  resources: ColonyResourceMap;
  receipt?: PodMissionReceipt;
  giftGoodwillGain?: number;
  emergencySupplyPayload?: {
    targetCityId: string;
    targetCityName: string;
    cargo: Partial<Record<OrbitalItemId, number>>;
    silver: number;
    cargoSilverValue: number;
    reliefPoints: number;
    loyaltyBoost: number;
  };
  rapidAssaultPayload?: {
    raidId: string;
    targetName: string;
    travelMode: 'transport_pod';
    colonist: PodColonistPassenger;
    supplies: Partial<Record<OrbitalItemId, number>>;
    dropZoneX: number;
    dropZoneY: number;
  };
}

export function launchTransportPod(
  state: CommsOrbitalPodsState,
  req: LaunchTransportPodRequest
): LaunchTransportPodResult {
  const nextResources = cloneResources(req.resources);

  const launcher = state.structures.find(
    (s) => s.uid === req.launcherUid && s.id === 'pod_launcher' && s.hp > 0
  );
  if (!launcher) {
    return {
      ok: false,
      reason: `Intact Pod Launcher '${req.launcherUid}' not found.`,
      state,
      resources: nextResources,
    };
  }

  if (!launcher.hasPod) {
    return {
      ok: false,
      reason: `Pod Launcher '${launcher.uid}' has no mounted Transport Pod.`,
      state,
      resources: nextResources,
    };
  }

  if (!Number.isFinite(req.distanceTiles) || req.distanceTiles <= 0) {
    return {
      ok: false,
      reason: 'Launch distance must be greater than 0 tiles.',
      state,
      resources: nextResources,
    };
  }

  const requiredFuel = calculatePodFuelCost(req.distanceTiles);
  if (requiredFuel > POD_LAUNCHER_MAX_FUEL) {
    return {
      ok: false,
      reason: `Target distance ${req.distanceTiles} tiles requires ${requiredFuel} Chemfuel, exceeding max tank ${POD_LAUNCHER_MAX_FUEL} (max ${POD_LAUNCHER_MAX_RANGE_TILES} tiles).`,
      state,
      resources: nextResources,
    };
  }
  if (launcher.fuelChemfuel < requiredFuel) {
    return {
      ok: false,
      reason: `Insufficient launcher Chemfuel: need ${requiredFuel} (${CHEMFUEL_PER_TILE}/tile x ${req.distanceTiles}), loaded ${launcher.fuelChemfuel}.`,
      state,
      resources: nextResources,
    };
  }

  // Enforce max 1 colonist per pod
  const colonistCount =
    (req.colonist ? 1 : 0) + (req.extraColonists ? req.extraColonists.length : 0);
  if (colonistCount > TRANSPORT_POD_MAX_COLONISTS) {
    return {
      ok: false,
      reason: `Transport Pod capacity exceeded: max ${TRANSPORT_POD_MAX_COLONISTS} colonist per pod (got ${colonistCount}).`,
      state,
      resources: nextResources,
    };
  }

  // Validate cargo quantities & stockpile availability
  const cleanCargo: Partial<Record<OrbitalItemId, number>> = {};
  let hasAnyCargo = false;
  if (req.cargo) {
    for (const [k, rawQty] of Object.entries(req.cargo)) {
      const qty = Math.floor(rawQty ?? 0);
      if (qty <= 0) continue;
      const itemId = k as OrbitalItemId;
      if (!ORBITAL_ITEM_CATALOG[itemId]) {
        return {
          ok: false,
          reason: `Unknown cargo item '${k}'.`,
          state,
          resources: nextResources,
        };
      }
      const have = Math.floor(nextResources[itemId] ?? 0);
      if (have < qty) {
        return {
          ok: false,
          reason: `Insufficient ${itemId} in stockpile: need ${qty}, have ${have}.`,
          state,
          resources: nextResources,
        };
      }
      cleanCargo[itemId] = qty;
      hasAnyCargo = true;
    }
  }

  const cleanSilver = Math.max(0, Math.floor(req.silver ?? 0));
  if (cleanSilver > 0) {
    const haveSilver = Math.floor(nextResources.silver ?? 0);
    if (haveSilver < cleanSilver) {
      return {
        ok: false,
        reason: `Insufficient Silver in stockpile: need ${cleanSilver}, have ${haveSilver}.`,
        state,
        resources: nextResources,
      };
    }
    hasAnyCargo = true;
  }

  // Enforce 150 kg max mass
  const totalMassKg = calculatePodPayloadMassKg({
    cargo: cleanCargo,
    silver: cleanSilver,
    colonist: req.colonist ?? null,
  });
  if (totalMassKg > TRANSPORT_POD_MAX_MASS_KG) {
    return {
      ok: false,
      reason: `Transport Pod overloaded: ${totalMassKg} kg exceeds max ${TRANSPORT_POD_MAX_MASS_KG} kg.`,
      state,
      resources: nextResources,
    };
  }

  const cargoSilverValue = calculateCargoSilverValue(cleanCargo, cleanSilver);

  // Mission-specific checks
  let nextFactions = state.factions;
  let outcomeValue = 0;
  let giftGoodwillGain: number | undefined;
  let emergencySupplyPayload: LaunchTransportPodResult['emergencySupplyPayload'];
  let rapidAssaultPayload: LaunchTransportPodResult['rapidAssaultPayload'];
  let chronicleText = '';

  if (req.kind === 'gift_pod') {
    if (req.colonist) {
      return {
        ok: false,
        reason: 'Gift Pod carries goods only, not colonists.',
        state,
        resources: nextResources,
      };
    }
    if (!hasAnyCargo || cargoSilverValue < GIFT_POD_SILVER_PER_GOODWILL) {
      return {
        ok: false,
        reason: `Gift Pod requires real goods worth at least ${GIFT_POD_SILVER_PER_GOODWILL} Silver (got ${cargoSilverValue}).`,
        state,
        resources: nextResources,
      };
    }
    const targetFaction = state.factions.find((f) => f.id === req.targetId);
    if (!targetFaction) {
      return {
        ok: false,
        reason: `Target faction '${req.targetId}' not found for Gift Pod.`,
        state,
        resources: nextResources,
      };
    }
    const gain = Math.min(
      GIFT_POD_MAX_GOODWILL_PER_POD,
      Math.floor(cargoSilverValue / GIFT_POD_SILVER_PER_GOODWILL)
    );
    giftGoodwillGain = gain;
    outcomeValue = gain;
    nextFactions = state.factions.map((f) =>
      f.id === targetFaction.id
        ? { ...f, goodwill: clamp(f.goodwill + gain, -100, 100) }
        : f
    );
    chronicleText = `Launched Gift Pod (${totalMassKg} kg, ${cargoSilverValue} Silver value, ${requiredFuel} Chemfuel) to ${targetFaction.name}: +${gain} goodwill.`;
  } else if (req.kind === 'emergency_supply_drop') {
    if (req.colonist) {
      return {
        ok: false,
        reason: 'Emergency Supply Drop carries relief supplies only, not colonists.',
        state,
        resources: nextResources,
      };
    }
    if (!hasAnyCargo || cargoSilverValue <= 0) {
      return {
        ok: false,
        reason: 'Emergency Supply Drop requires real relief goods.',
        state,
        resources: nextResources,
      };
    }
    let reliefPoints = cleanSilver;
    for (const [k, qty] of Object.entries(cleanCargo)) {
      if (!qty) continue;
      const spec = ORBITAL_ITEM_CATALOG[k as OrbitalItemId];
      reliefPoints += Math.round(qty * spec.baseMarketValue * spec.reliefWeight);
    }
    const loyaltyBoost = Math.min(25, Math.max(1, Math.floor(reliefPoints / 20)));
    outcomeValue = loyaltyBoost;
    emergencySupplyPayload = {
      targetCityId: req.targetId,
      targetCityName: req.targetName,
      cargo: cleanCargo,
      silver: cleanSilver,
      cargoSilverValue,
      reliefPoints,
      loyaltyBoost,
    };
    chronicleText = `Launched Emergency Supply Drop (${totalMassKg} kg, ${reliefPoints} relief pts, ${requiredFuel} Chemfuel) to Echo Sister City ${req.targetName}: +${loyaltyBoost} loyalty.`;
  } else if (req.kind === 'rapid_assault_pod') {
    if (!req.colonist) {
      return {
        ok: false,
        reason: 'Rapid Assault Drop-Pod requires 1 colonist passenger.',
        state,
        resources: nextResources,
      };
    }
    const dropX = Math.max(0, Math.floor(req.dropZoneX ?? 12));
    const dropY = Math.max(0, Math.floor(req.dropZoneY ?? 9));
    outcomeValue = Math.max(1, Math.floor(req.colonist.combatRating ?? 10));
    rapidAssaultPayload = {
      raidId: req.targetId,
      targetName: req.targetName,
      travelMode: 'transport_pod',
      colonist: { ...req.colonist },
      supplies: cleanCargo,
      dropZoneX: dropX,
      dropZoneY: dropY,
    };
    chronicleText = `Launched Rapid Assault Drop-Pod carrying ${req.colonist.colonistName} (${totalMassKg} kg, ${requiredFuel} Chemfuel) into raid ${req.targetName} at (${dropX}, ${dropY}).`;
  }

  // Atomically deduct cargo + silver + chemfuel + consume mounted transport pod
  for (const [k, qty] of Object.entries(cleanCargo)) {
    if (!qty) continue;
    const itemId = k as OrbitalItemId;
    nextResources[itemId] = round2((nextResources[itemId] ?? 0) - qty);
  }
  if (cleanSilver > 0) {
    nextResources.silver = round2((nextResources.silver ?? 0) - cleanSilver);
  }

  const nextStructures = state.structures.map((s) =>
    s.uid === launcher.uid
      ? {
          ...s,
          fuelChemfuel: round2(s.fuelChemfuel - requiredFuel),
          hasPod: false,
        }
      : s
  );

  const receipt: PodMissionReceipt = {
    id: `pod_${state.nextSeq}`,
    day: state.currentDay,
    kind: req.kind,
    launcherUid: launcher.uid,
    targetId: req.targetId,
    targetName: req.targetName,
    distanceTiles: round2(req.distanceTiles),
    chemfuelSpent: requiredFuel,
    totalMassKg,
    cargoSilverValue,
    colonistId: req.colonist ? req.colonist.colonistId : null,
    outcomeValue,
  };

  return {
    ok: true,
    state: {
      ...state,
      nextSeq: state.nextSeq + 1,
      structures: nextStructures,
      factions: nextFactions,
      podMissions: [...state.podMissions, receipt].slice(-MAX_RETAINED_POD_MISSIONS),
      chronicle: appendChronicle(
        state.chronicle,
        state.currentDay,
        'transport_pod',
        chronicleText
      ),
    },
    resources: nextResources,
    receipt,
    giftGoodwillGain,
    emergencySupplyPayload,
    rapidAssaultPayload,
  };
}

// ── 6. COMPACT LOSSLESS SERIALIZATION (< 4 KB) ───────────────────────────────

type PlacedStructureKind = Exclude<CommsStructureId, 'transport_pod'>;
const PLACED_STRUCTURE_KINDS: readonly PlacedStructureKind[] = [
  'comms_console',
  'orbital_trade_beacon',
  'pod_launcher',
];

const PLACED_STRUCT_TO_IDX: Record<PlacedStructureKind, number> = {
  comms_console: 0,
  orbital_trade_beacon: 1,
  pod_launcher: 2,
};

const ARCHETYPE_TO_IDX: Record<OrbitalShipArchetype, number> = {
  bulk_goods: 0,
  combat_supplier: 1,
  exotic_goods: 2,
  prosthetics_trader: 3,
};

const ITEM_TO_IDX: Record<OrbitalItemId, number> = Object.fromEntries(
  ORBITAL_ITEM_IDS.map((id, i) => [id, i])
) as Record<OrbitalItemId, number>;

const PURPOSE_TO_IDX: Record<AlliedCallPurpose, number> = {
  request_trade_caravan: 0,
  request_military_aid: 1,
  request_supply_escort: 2,
};

const PAYMENT_TO_IDX: Record<AlliedPaymentMethod, number> = {
  goodwill: 0,
  silver: 1,
};

const MISSION_TO_IDX: Record<PodMissionKind, number> = {
  gift_pod: 0,
  emergency_supply_drop: 1,
  rapid_assault_pod: 2,
};

const CHRONICLE_TO_IDX: Record<CommsChronicleCategory, number> = {
  comms: 0,
  orbital_trade: 1,
  diplomacy: 2,
  transport_pod: 3,
  infrastructure: 4,
};

export interface CompactCommsOrbitalPodsSave {
  v: number;
  sd: number;
  d: number;
  ri: number;
  na: number;
  ns: number;
  s: Array<[string, number, number, number, number, number, number]>;
  sh:
    | [
        string,
        string,
        number,
        number,
        number,
        number,
        number,
        Array<[number, number]>,
      ]
    | null;
  f: Array<[string, string, number, number]>;
  tr: Array<[string, number, string, number, number, number, number, number, number]>;
  fc: Array<[string, number, string, number, number, number, number]>;
  pm: Array<
    [string, number, number, string, string, string, number, number, number, number, string | null, number]
  >;
  c: Array<[number, number, string]>;
}

export function serializeCommsOrbitalPodsState(
  state: CommsOrbitalPodsState
): CompactCommsOrbitalPodsSave {
  const structures: CompactCommsOrbitalPodsSave['s'] = state.structures.map((st) => [
    st.uid,
    PLACED_STRUCT_TO_IDX[st.id],
    st.x,
    st.y,
    st.hp,
    round2(st.fuelChemfuel),
    st.hasPod ? 1 : 0,
  ]);

  let shipTuple: CompactCommsOrbitalPodsSave['sh'] = null;
  if (state.activeShip) {
    const sh = state.activeShip;
    const stockPairs: Array<[number, number]> = [];
    for (const itemId of ORBITAL_ITEM_IDS) {
      const qty = sh.stock[itemId];
      if (typeof qty === 'number' && qty > 0) {
        stockPairs.push([ITEM_TO_IDX[itemId], Math.floor(qty)]);
      }
    }
    shipTuple = [
      sh.id,
      sh.name,
      ARCHETYPE_TO_IDX[sh.archetype],
      sh.arrivalDay,
      sh.departureDay,
      sh.silverReserve,
      sh.hailed ? 1 : 0,
      stockPairs,
    ];
  }

  const factions: CompactCommsOrbitalPodsSave['f'] = state.factions.map((fac) => [
    fac.id,
    fac.name,
    fac.goodwill,
    fac.cooldownUntilDay,
  ]);

  const tradeReceipts: CompactCommsOrbitalPodsSave['tr'] = state.tradeReceipts
    .slice(-MAX_RETAINED_TRADE_RECEIPTS)
    .map((r) => [
      r.id,
      r.day,
      r.shipId,
      ARCHETYPE_TO_IDX[r.archetype],
      r.side === 'buy' ? 0 : 1,
      ITEM_TO_IDX[r.itemId],
      r.qty,
      r.unitPrice,
      r.totalSilver,
    ]);

  const factionCalls: CompactCommsOrbitalPodsSave['fc'] = state.factionCalls
    .slice(-MAX_RETAINED_FACTION_CALLS)
    .map((c) => [
      c.id,
      c.day,
      c.factionId,
      PURPOSE_TO_IDX[c.purpose],
      PAYMENT_TO_IDX[c.paymentMethod],
      c.costAmount,
      c.etaDay,
    ]);

  const podMissions: CompactCommsOrbitalPodsSave['pm'] = state.podMissions
    .slice(-MAX_RETAINED_POD_MISSIONS)
    .map((m) => [
      m.id,
      m.day,
      MISSION_TO_IDX[m.kind],
      m.launcherUid,
      m.targetId,
      m.targetName,
      round2(m.distanceTiles),
      round2(m.chemfuelSpent),
      round2(m.totalMassKg),
      m.cargoSilverValue,
      m.colonistId,
      m.outcomeValue,
    ]);

  const chronicle: CompactCommsOrbitalPodsSave['c'] = state.chronicle
    .slice(-MAX_RETAINED_CHRONICLE)
    .map((ch) => [ch.day, CHRONICLE_TO_IDX[ch.category], ch.text]);

  return {
    v: state.version,
    sd: state.seed,
    d: state.currentDay,
    ri: state.rotationIndex,
    na: state.nextShipArrivalDay,
    ns: state.nextSeq,
    s: structures,
    sh: shipTuple,
    f: factions,
    tr: tradeReceipts,
    fc: factionCalls,
    pm: podMissions,
    c: chronicle,
  };
}

export function deserializeCommsOrbitalPodsState(
  raw: unknown
): CommsOrbitalPodsState {
  if (!raw || typeof raw !== 'object') {
    return createInitialCommsOrbitalPodsState();
  }
  const obj = raw as Partial<CompactCommsOrbitalPodsSave>;
  const version =
    typeof obj.v === 'number' ? obj.v : COMMS_ORBITAL_PODS_SAVE_VERSION;
  const seed = typeof obj.sd === 'number' ? Math.floor(obj.sd) >>> 0 : 1337;
  const currentDay =
    typeof obj.d === 'number' && obj.d >= 1 ? Math.floor(obj.d) : 1;
  const rotationIndex =
    typeof obj.ri === 'number' && obj.ri >= 0 ? Math.floor(obj.ri) : 0;
  const nextShipArrivalDay =
    typeof obj.na === 'number' && obj.na >= 1
      ? Math.floor(obj.na)
      : currentDay + getRotationIntervalDays(seed, rotationIndex);
  const nextSeq =
    typeof obj.ns === 'number' && obj.ns >= 1 ? Math.floor(obj.ns) : 1;

  const structures: PlacedCommsStructure[] = [];
  if (Array.isArray(obj.s)) {
    for (const row of obj.s) {
      if (!Array.isArray(row) || row.length < 7) continue;
      const kind = PLACED_STRUCTURE_KINDS[Number(row[1])];
      if (!kind) continue;
      structures.push({
        uid: String(row[0]),
        id: kind,
        x: Math.floor(Number(row[2]) || 0),
        y: Math.floor(Number(row[3]) || 0),
        hp: Math.max(0, Math.floor(Number(row[4]) || 0)),
        fuelChemfuel: Math.max(0, round2(Number(row[5]) || 0)),
        hasPod: Boolean(row[6]),
      });
    }
  }

  let activeShip: OrbitalTradeShip | null = null;
  if (Array.isArray(obj.sh) && obj.sh.length >= 8) {
    const archetype = ORBITAL_SHIP_ARCHETYPES[Number(obj.sh[2])];
    if (archetype) {
      const stock: Partial<Record<OrbitalItemId, number>> = {};
      if (Array.isArray(obj.sh[7])) {
        for (const pair of obj.sh[7]) {
          if (!Array.isArray(pair) || pair.length < 2) continue;
          const itemId = ORBITAL_ITEM_IDS[Number(pair[0])];
          const qty = Math.floor(Number(pair[1]) || 0);
          if (itemId && qty > 0) {
            stock[itemId] = qty;
          }
        }
      }
      activeShip = {
        id: String(obj.sh[0]),
        name: String(obj.sh[1]),
        archetype,
        arrivalDay: Math.max(1, Math.floor(Number(obj.sh[3]) || 1)),
        departureDay: Math.max(1, Math.floor(Number(obj.sh[4]) || 3)),
        silverReserve: Math.max(0, Math.floor(Number(obj.sh[5]) || 0)),
        hailed: Boolean(obj.sh[6]),
        stock,
      };
    }
  }

  const factions: OrbitalFactionStanding[] = [];
  if (Array.isArray(obj.f)) {
    for (const row of obj.f) {
      if (!Array.isArray(row) || row.length < 4) continue;
      factions.push({
        id: String(row[0]),
        name: String(row[1]),
        goodwill: clamp(Math.floor(Number(row[2]) || 0), -100, 100),
        cooldownUntilDay: Math.max(1, Math.floor(Number(row[3]) || 1)),
      });
    }
  }

  const tradeReceipts: OrbitalTradeReceipt[] = [];
  if (Array.isArray(obj.tr)) {
    for (const row of obj.tr) {
      if (!Array.isArray(row) || row.length < 9) continue;
      const archetype = ORBITAL_SHIP_ARCHETYPES[Number(row[3])];
      const itemId = ORBITAL_ITEM_IDS[Number(row[5])];
      if (!archetype || !itemId) continue;
      tradeReceipts.push({
        id: String(row[0]),
        day: Math.max(1, Math.floor(Number(row[1]) || 1)),
        shipId: String(row[2]),
        archetype,
        side: Number(row[4]) === 0 ? 'buy' : 'sell',
        itemId,
        qty: Math.max(1, Math.floor(Number(row[6]) || 1)),
        unitPrice: Math.max(1, Math.floor(Number(row[7]) || 1)),
        totalSilver: Math.max(1, Math.floor(Number(row[8]) || 1)),
      });
    }
  }

  const factionCalls: AlliedFactionCallReceipt[] = [];
  if (Array.isArray(obj.fc)) {
    for (const row of obj.fc) {
      if (!Array.isArray(row) || row.length < 7) continue;
      const purpose = ALLIED_CALL_PURPOSES[Number(row[3])];
      const paymentMethod = ALLIED_PAYMENT_METHODS[Number(row[4])];
      if (!purpose || !paymentMethod) continue;
      factionCalls.push({
        id: String(row[0]),
        day: Math.max(1, Math.floor(Number(row[1]) || 1)),
        factionId: String(row[2]),
        purpose,
        paymentMethod,
        costAmount: Math.max(0, Math.floor(Number(row[5]) || 0)),
        etaDay: Math.max(1, Math.floor(Number(row[6]) || 1)),
      });
    }
  }

  const podMissions: PodMissionReceipt[] = [];
  if (Array.isArray(obj.pm)) {
    for (const row of obj.pm) {
      if (!Array.isArray(row) || row.length < 12) continue;
      const kind = POD_MISSION_KINDS[Number(row[2])];
      if (!kind) continue;
      podMissions.push({
        id: String(row[0]),
        day: Math.max(1, Math.floor(Number(row[1]) || 1)),
        kind,
        launcherUid: String(row[3]),
        targetId: String(row[4]),
        targetName: String(row[5]),
        distanceTiles: round2(Number(row[6]) || 0),
        chemfuelSpent: round2(Number(row[7]) || 0),
        totalMassKg: round2(Number(row[8]) || 0),
        cargoSilverValue: Math.max(0, Math.floor(Number(row[9]) || 0)),
        colonistId: row[10] === null || row[10] === undefined ? null : String(row[10]),
        outcomeValue: Math.floor(Number(row[11]) || 0),
      });
    }
  }

  const chronicle: CommsChronicleEntry[] = [];
  if (Array.isArray(obj.c)) {
    for (const row of obj.c) {
      if (!Array.isArray(row) || row.length < 3) continue;
      const category = CHRONICLE_CATEGORIES[Number(row[1])] ?? 'comms';
      chronicle.push({
        day: Math.max(1, Math.floor(Number(row[0]) || 1)),
        category,
        text: String(row[2]),
      });
    }
  }

  return {
    version,
    seed,
    currentDay,
    rotationIndex,
    nextShipArrivalDay,
    nextSeq,
    structures,
    activeShip,
    factions,
    tradeReceipts: tradeReceipts.slice(-MAX_RETAINED_TRADE_RECEIPTS),
    factionCalls: factionCalls.slice(-MAX_RETAINED_FACTION_CALLS),
    podMissions: podMissions.slice(-MAX_RETAINED_POD_MISSIONS),
    chronicle: chronicle.slice(-MAX_RETAINED_CHRONICLE),
  };
}

export function measureCommsOrbitalPodsSaveBytes(
  state: CommsOrbitalPodsState
): number {
  const json = JSON.stringify(serializeCommsOrbitalPodsState(state));
  return new TextEncoder().encode(json).length;
}

// ── 7. PLAIN-ENGLISH CHRONICLE & AI MIND DIGESTS ─────────────────────────────

export function formatCommsOrbitalChronicleDigest(
  state: CommsOrbitalPodsState,
  maxEntries = 6
): string[] {
  const limit = Math.max(1, Math.floor(maxEntries));
  return state.chronicle.slice(-limit).map((e) => `Day ${e.day}: ${e.text}`);
}

export function buildCommsOrbitalAiMindDigest(
  state: CommsOrbitalPodsState,
  options?: { gridPowered?: boolean }
): CommsOrbitalAiMindDigest {
  const gridPowered = options?.gridPowered ?? true;
  const intact = state.structures.filter((s) => s.hp > 0);
  const consoles = intact.filter((s) => s.id === 'comms_console');
  const beacons = intact.filter((s) => s.id === 'orbital_trade_beacon');
  const launchers = intact.filter((s) => s.id === 'pod_launcher');
  const readyPods = launchers.filter((l) => l.hasPod && l.fuelChemfuel >= CHEMFUEL_PER_TILE);
  const alliedCount = state.factions.filter(
    (f) => f.goodwill >= ALLIED_FACTION_MIN_GOODWILL
  ).length;
  const powerDrawW = getTotalCommsPowerDrawW(state, gridPowered);

  const shipActive =
    state.activeShip && isShipInOrbit(state.activeShip, state.currentDay)
      ? state.activeShip
      : null;

  const alerts: string[] = [];
  const recommendations: string[] = [];

  if (!gridPowered && (consoles.length > 0 || beacons.length > 0)) {
    alerts.push(
      `Power offline: ${consoles.length} Comms Console(s) (200W) and ${beacons.length} Orbital Trade Beacon(s) (40W) are unpowered.`
    );
    recommendations.push('Restore grid power before hailing orbital traders or allied factions.');
  }

  if (shipActive) {
    const daysLeft = shipActive.departureDay - state.currentDay;
    if (consoles.length === 0) {
      alerts.push(
        `${shipActive.name} is in orbit (${daysLeft}d left), but no Comms Console is built.`
      );
      recommendations.push('Build a 200W Comms Console to hail passing orbital ships.');
    } else if (beacons.length === 0) {
      alerts.push(
        `${shipActive.name} is in orbit, but no Orbital Trade Beacon (40W, r=7) covers stockpiles.`
      );
      recommendations.push('Build an Orbital Trade Beacon in the main storage room.');
    } else if (!shipActive.hailed && gridPowered) {
      recommendations.push(
        `Hail ${shipActive.name} (${ORBITAL_SHIP_ARCHETYPE_SPECS[shipActive.archetype].label}) — ${daysLeft}d orbit window remaining.`
      );
    }
  }

  const dryLaunchers = launchers.filter((l) => l.hasPod && l.fuelChemfuel < CHEMFUEL_PER_TILE * 10);
  if (dryLaunchers.length > 0) {
    recommendations.push(
      `Refuel ${dryLaunchers.length} pod launcher(s) with Chemfuel (2.25/tile) for long-range drops.`
    );
  }

  const headline = `Comms, Orbital Trade & Transport Pods (Day ${state.currentDay}): ${powerDrawW}W draw, ${alliedCount} allied faction(s), ${readyPods.length}/${launchers.length} pod(s) launch-ready.`;
  const commsStatus =
    consoles.length > 0
      ? `${consoles.length} Comms Console(s) (${gridPowered ? `${consoles.length * COMMS_CONSOLE_POWER_W}W online` : 'offline'}) with ${alliedCount} allied faction(s) reachable (15 goodwill or 60 Silver escort fee).`
      : 'No Comms Console built yet (requires Electricity, 200W).';

  const orbitalTradeSummary = shipActive
    ? `${shipActive.name} (${ORBITAL_SHIP_ARCHETYPE_SPECS[shipActive.archetype].label}) in orbit until Day ${shipActive.departureDay} with ${shipActive.silverReserve} Silver reserve; ${beacons.length} trade beacon(s) (r=7).`
    : `No orbital ship in range (next arrival Day ${state.nextShipArrivalDay}); ${beacons.length} trade beacon(s) (r=7).`;

  const transportPodSummary = `${launchers.length} Pod Launcher(s), ${launchers.filter((l) => l.hasPod).length} mounted Transport Pod(s), ${readyPods.length} fueled & launch-ready (2.25 Chemfuel/tile, 150 kg or 1 colonist + gear); ${state.podMissions.length} recent launch(es).`;

  const recentChronicle = formatCommsOrbitalChronicleDigest(state, 5);
  const plainText = [
    headline,
    commsStatus,
    orbitalTradeSummary,
    transportPodSummary,
    ...(alerts.length > 0 ? [`Alerts: ${alerts.join(' ')}`] : []),
    ...(recommendations.length > 0
      ? [`Next steps: ${recommendations.join(' ')}`]
      : []),
  ].join('\n');

  return {
    headline,
    commsStatus,
    orbitalTradeSummary,
    transportPodSummary,
    alerts,
    recommendations,
    recentChronicle,
    plainText,
  };
}
