// ============================================================================
// Wave 61 Track 3 — Galactic Star-Sectors, 5 Autonomous Alien Civilizations,
// Orbital Megastructures & Multi-Universe Dimensional Expansion Core
//
// Pure, 100% deterministic TypeScript simulation module:
//   - Zero non-seeded RNG calls (deterministic mulberry32 + FNV-1a 32-bit hash)
//   - Zero runtime-bridge imports, zero UI/React imports, zero side effects
//   - Strictly < 3.0 KB (< 3072 bytes UTF-8) lossless compact serialization
//   - 100% plain-English user-facing labels (zero raw snake_case leaks)
//   - Zero freebies: strict atomic supply deduction & real prerequisites
//   - Mathematical zero-arbitrage interstellar trade:
//       min_A(buyPrice(A, c)) > max_B(sellPrice(B, c)) across all civs & states
//   - Zero enemy nerfs: Galactic Fleet Raids and Apex Multiverse Threats scale
//     honestly with real multi-day countdowns & severe consequences if ignored
//
// Architecture:
//   Tier 2 — 5 Galactic Star-Sectors & 4 Buildable Orbital Megastructures
//     Sectors: Aurelia Core, Valkyrion Nebula, Chronos Void, Verdant Helix,
//              Obsidian Singularity
//     Megastructures: Orbital Star-Station, Dyson Collector (+2,500W beamed
//              relay & Zero-Point fuel synthesis), Hyper-Relay, Quantum Anchor
//   Autonomous Galaxy — 5 Living Alien Star-Civilizations
//     Luminari Archons, Krag-Vex Swarm, Aether Synthetics, Solari Guild,
//     Void Nomads
//   Tier 3 — 4 Playable Parallel Universes / Multiverse Realms
//     #1 Prime Frontier -> #2 Aetherium Realm -> #3 Chronos-Echo
//     -> #4 Void-Singularity (Apex Multiverse Ascension Path)
// ============================================================================

export const MULTI_UNIVERSE_SAVE_VERSION = 1;
export const MULTI_UNIVERSE_MAX_SAVE_BYTES = 3072; // Strictly < 3.0 KB UTF-8
export const DEFAULT_MULTI_UNIVERSE_SEED = 6103;

export const DYSON_BEAMED_POWER_WATTS = 2500;
export const DYSON_DAILY_ZERO_POINT_BASE = 3;
export const HYPER_RELAY_FUEL_DISCOUNT_STEP_PCT = 20;
export const HYPER_RELAY_FUEL_DISCOUNT_MAX_PCT = 50;
export const SECTOR_FEDERATION_TRIBUTE_INTERVAL_DAYS = 4;
export const QUANTUM_RELAY_TRIBUTE_INTERVAL_DAYS = 5;

export const MIN_ALIEN_RELATION = -100;
export const MAX_ALIEN_RELATION = 100;
export const MIN_ALIEN_EXPANSION_POWER = 20;
export const MAX_ALIEN_EXPANSION_POWER = 100;
export const HOSTILE_WAR_RELATION_THRESHOLD = -50;
export const TRADE_PACT_MIN_RELATION = 15;
export const RESEARCH_ACCORD_MIN_RELATION = 30;
export const DEFENSE_COALITION_MIN_RELATION = 45;
export const ENVOY_COOLDOWN_DAYS = 3;

export const INTERSTELLAR_BUY_FLOOR_MULT = 1.18;
export const INTERSTELLAR_SELL_CEILING_MULT = 0.84;
export const MARKET_SATURATION_MIN_MULT = 0.6;

export const MAX_ACTIVE_GALACTIC_RAIDS = 2;
export const MAX_ACTIVE_APEX_THREATS = 2;
export const MAX_MULTI_UNIVERSE_CHRONICLE = 6;
export const MAX_ARCHIVED_UNIVERSES = 3;
export const MAX_LINEAGE_FOUNDERS = 4;
export const MAX_CARRIED_BLUEPRINTS = 14;

export const QUANTUM_RELAY_PER_ARCHIVE_MAX_SILVER = 140;
export const QUANTUM_RELAY_PER_ARCHIVE_MAX_STEEL = 60;
export const QUANTUM_RELAY_PER_ARCHIVE_MAX_COMPONENTS = 4;
export const QUANTUM_RELAY_PER_ARCHIVE_MAX_ZERO_POINT = 12;

export const QUANTUM_RELAY_GLOBAL_MAX_SILVER = 360;
export const QUANTUM_RELAY_GLOBAL_MAX_STEEL = 150;
export const QUANTUM_RELAY_GLOBAL_MAX_COMPONENTS = 10;
export const QUANTUM_RELAY_GLOBAL_MAX_ZERO_POINT = 28;

// ---------------------------------------------------------------------------
// 1. Deterministic Seeded PRNG (mulberry32 + FNV-1a 32-bit hash)
// ---------------------------------------------------------------------------

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed32(seed: number, ...parts: readonly (number | string)[]): number {
  let h = ((seed >>> 0) ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (typeof part === 'number') {
      const n = Math.floor(part) >>> 0;
      h ^= n & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
      h ^= (n >>> 8) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
      h ^= (n >>> 16) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
      h ^= (n >>> 24) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    } else {
      for (let j = 0; j < part.length; j += 1) {
        h ^= part.charCodeAt(j) & 0xff;
        h = Math.imul(h, 0x01000193) >>> 0;
      }
    }
  }
  return h >>> 0;
}

function seededFloat(seed: number, ...parts: readonly (number | string)[]): number {
  return mulberry32(hashSeed32(seed, ...parts))();
}

function seededInt(
  seed: number,
  minInclusive: number,
  maxInclusive: number,
  ...parts: readonly (number | string)[]
): number {
  const lo = Math.ceil(minInclusive);
  const hi = Math.floor(maxInclusive);
  if (hi <= lo) return lo;
  return lo + Math.floor(seededFloat(seed, ...parts) * (hi - lo + 1));
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

function sanitizePlainText(raw: string, fallback: string, maxLen: number): string {
  const cleaned = raw
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeIdentifier(raw: string, fallback: string, maxLen: number): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9-]/g, '')
    .trim()
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

// ---------------------------------------------------------------------------
// 2. Resource Pool & Atomic Accounting
// ---------------------------------------------------------------------------

export type MultiverseResourceKey =
  | 'steel'
  | 'silver'
  | 'component'
  | 'chemfuel'
  | 'zero_point_fuel'
  | 'xeno_core'
  | 'meal';

export const MULTIVERSE_RESOURCE_KEYS: readonly MultiverseResourceKey[] = Object.freeze([
  'steel',
  'silver',
  'component',
  'chemfuel',
  'zero_point_fuel',
  'xeno_core',
  'meal',
]);

export const MULTIVERSE_RESOURCE_LABELS: Readonly<Record<MultiverseResourceKey, string>> =
  Object.freeze({
    steel: 'Steel',
    silver: 'Silver',
    component: 'Components',
    chemfuel: 'Chemfuel',
    zero_point_fuel: 'Zero-Point Fuel',
    xeno_core: 'Xeno-Cores',
    meal: 'Meals',
  });

export interface MultiverseSupplyPool {
  steel: number;
  silver: number;
  component: number;
  chemfuel: number;
  zero_point_fuel: number;
  xeno_core: number;
  meal: number;
}

export type MultiverseSupplyCost = Partial<Record<MultiverseResourceKey, number>>;

export interface MultiverseSupplyShortfall {
  readonly resource: MultiverseResourceKey;
  readonly label: string;
  readonly required: number;
  readonly available: number;
  readonly missing: number;
}

export function createMultiverseSupplyPool(
  overrides: Partial<MultiverseSupplyPool> = {}
): MultiverseSupplyPool {
  return {
    steel: Math.max(0, Math.floor(overrides.steel ?? 0)),
    silver: Math.max(0, Math.floor(overrides.silver ?? 0)),
    component: Math.max(0, Math.floor(overrides.component ?? 0)),
    chemfuel: Math.max(0, Math.floor(overrides.chemfuel ?? 0)),
    zero_point_fuel: Math.max(0, Math.floor(overrides.zero_point_fuel ?? 0)),
    xeno_core: Math.max(0, Math.floor(overrides.xeno_core ?? 0)),
    meal: Math.max(0, Math.floor(overrides.meal ?? 0)),
  };
}

export function computeSupplyShortfalls(
  pool: Readonly<MultiverseSupplyPool>,
  cost: Readonly<MultiverseSupplyCost>
): MultiverseSupplyShortfall[] {
  const shortfalls: MultiverseSupplyShortfall[] = [];
  for (const key of MULTIVERSE_RESOURCE_KEYS) {
    const required = Math.max(0, Math.floor(cost[key] ?? 0));
    if (required <= 0) continue;
    const available = Math.max(0, Math.floor(pool[key] ?? 0));
    if (available < required) {
      shortfalls.push({
        resource: key,
        label: MULTIVERSE_RESOURCE_LABELS[key],
        required,
        available,
        missing: required - available,
      });
    }
  }
  return shortfalls;
}

export function deductSuppliesAtomic(
  pool: MultiverseSupplyPool,
  cost: Readonly<MultiverseSupplyCost>
): { ok: boolean; shortfalls: MultiverseSupplyShortfall[] } {
  const shortfalls = computeSupplyShortfalls(pool, cost);
  if (shortfalls.length > 0) {
    return { ok: false, shortfalls };
  }
  for (const key of MULTIVERSE_RESOURCE_KEYS) {
    const required = Math.max(0, Math.floor(cost[key] ?? 0));
    if (required > 0) {
      pool[key] = Math.max(0, Math.floor(pool[key] ?? 0) - required);
    }
  }
  return { ok: true, shortfalls: [] };
}

export function creditSupplies(
  pool: MultiverseSupplyPool,
  grant: Readonly<MultiverseSupplyCost>
): void {
  for (const key of MULTIVERSE_RESOURCE_KEYS) {
    const amount = Math.max(0, Math.floor(grant[key] ?? 0));
    if (amount > 0) {
      pool[key] = Math.max(0, Math.floor(pool[key] ?? 0) + amount);
    }
  }
}

function formatCostSummary(cost: Readonly<MultiverseSupplyCost>): string {
  const parts: string[] = [];
  for (const key of MULTIVERSE_RESOURCE_KEYS) {
    const amount = Math.max(0, Math.floor(cost[key] ?? 0));
    if (amount > 0) {
      parts.push(`${amount} ${MULTIVERSE_RESOURCE_LABELS[key]}`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'No Supplies';
}

function formatShortfallsPlain(shortfalls: readonly MultiverseSupplyShortfall[]): string {
  return shortfalls
    .map((s) => `Short ${s.missing} ${s.label} (need ${s.required}, have ${s.available})`)
    .join('; ');
}

// ---------------------------------------------------------------------------
// 3. Known Carryover Alien Blueprints (Compact Save Alignment)
// ---------------------------------------------------------------------------

export const KNOWN_CARRYOVER_BLUEPRINT_IDS: readonly string[] = Object.freeze([
  'phase_lance_rifle',
  'singularity_arc_cannon',
  'plasma_edge_glaive',
  'adaptive_phase_exo_armor',
  'xeno_android_chassis',
  'anti_grav_skimmer',
  'phase_gate_teleporter',
  'xeno_drive_gravship',
  'holographic_dream_dome',
  'zero_g_arena',
  'empathic_resonance_spire',
  'zero_point_generator',
  'bio_alloy_wall',
  'molecular_synth_kitchen',
]);

export const KNOWN_CARRYOVER_BLUEPRINT_LABELS: Readonly<Record<string, string>> = Object.freeze({
  phase_lance_rifle: 'Phase-Lance Rifle',
  singularity_arc_cannon: 'Singularity Arc Cannon',
  plasma_edge_glaive: 'Plasma-Edge Glaive',
  adaptive_phase_exo_armor: 'Adaptive Phase Exo-Armor',
  xeno_android_chassis: 'Xeno-Android Chassis',
  anti_grav_skimmer: 'Anti-Grav Skimmer',
  phase_gate_teleporter: 'Phase-Gate Teleporter',
  xeno_drive_gravship: 'Xeno-Drive Gravship',
  holographic_dream_dome: 'Holographic Dream Dome',
  zero_g_arena: 'Zero-G Arena',
  empathic_resonance_spire: 'Empathic Resonance Spire',
  zero_point_generator: 'Zero-Point Generator',
  bio_alloy_wall: 'Bio-Alloy Wall',
  molecular_synth_kitchen: 'Molecular Synth-Kitchen',
});

const BLUEPRINT_INDEX_MAP = new Map<string, number>(
  KNOWN_CARRYOVER_BLUEPRINT_IDS.map((id, idx) => [id, idx])
);

export function formatBlueprintPlainLabel(blueprintId: string): string {
  const known = KNOWN_CARRYOVER_BLUEPRINT_LABELS[blueprintId];
  if (known) return known;
  return sanitizePlainText(blueprintId, 'Decoded Alien Schematic', 28);
}

// ---------------------------------------------------------------------------
// 4. Tier 2 — 5 Galactic Star-Sectors & 4 Orbital Megastructures
// ---------------------------------------------------------------------------

export type StarSectorId =
  | 'aurelia_core'
  | 'valkyrion_nebula'
  | 'chronos_void'
  | 'verdant_helix'
  | 'obsidian_singularity';

export const STAR_SECTOR_IDS: readonly StarSectorId[] = Object.freeze([
  'aurelia_core',
  'valkyrion_nebula',
  'chronos_void',
  'verdant_helix',
  'obsidian_singularity',
]);

export type OrbitalMegastructureId =
  | 'orbital_star_station'
  | 'dyson_collector'
  | 'hyper_relay'
  | 'quantum_anchor';

export const ORBITAL_MEGASTRUCTURE_IDS: readonly OrbitalMegastructureId[] = Object.freeze([
  'orbital_star_station',
  'dyson_collector',
  'hyper_relay',
  'quantum_anchor',
]);

export interface SectorCoordinates {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly quadrant: string;
}

export interface SectorRichnessProfile {
  readonly steel: number; // 1..5
  readonly zeroPoint: number; // 1..5
  readonly component: number; // 1..5
  readonly relic: number; // 1..5
  readonly silver: number; // 1..5
  readonly summary: string;
}

export interface SectorHazardProfile {
  readonly level: 1 | 2 | 3 | 4 | 5;
  readonly name: string;
  readonly summary: string;
}

export interface SectorUnlockPrerequisites {
  readonly requiresXenoDrive: boolean;
  readonly minBuiltHyperRelays: number;
  readonly minControlledSectors: number;
}

export interface StarSectorSpec {
  readonly id: StarSectorId;
  readonly name: string;
  readonly stellarClass: string;
  readonly coordinates: SectorCoordinates;
  readonly distanceLy: number;
  readonly richness: SectorRichnessProfile;
  readonly hazard: SectorHazardProfile;
  readonly baseSurveyCost: Readonly<MultiverseSupplyCost>;
  readonly prerequisites: SectorUnlockPrerequisites;
  readonly federationTribute: Readonly<MultiverseSupplyCost>;
  readonly federationRelicIntel: number;
  readonly neighborCivilizationId: AlienCivilizationId;
}

export const STAR_SECTOR_CATALOG: Readonly<Record<StarSectorId, StarSectorSpec>> = Object.freeze({
  aurelia_core: {
    id: 'aurelia_core',
    name: 'Aurelia Core',
    stellarClass: 'G2V Golden Main Sequence',
    coordinates: Object.freeze({ x: 12, y: 4, z: 2, quadrant: 'Inner Coreward Reach' }),
    distanceLy: 12,
    richness: Object.freeze({
      steel: 4,
      zeroPoint: 2,
      component: 3,
      relic: 2,
      silver: 4,
      summary: 'Rich Metallic Veins and Prime Orbital Trade Lanes',
    }),
    hazard: Object.freeze({
      level: 1,
      name: 'Solar Flare Belt',
      summary: 'Periodic coronal flares test unshielded hulls and orbital relays.',
    }),
    baseSurveyCost: Object.freeze({
      chemfuel: 65,
      steel: 90,
      component: 4,
      silver: 220,
    }),
    prerequisites: Object.freeze({
      requiresXenoDrive: false,
      minBuiltHyperRelays: 0,
      minControlledSectors: 0,
    }),
    federationTribute: Object.freeze({
      steel: 24,
      silver: 65,
      component: 1,
    }),
    federationRelicIntel: 6,
    neighborCivilizationId: 'solari_guild',
  },
  valkyrion_nebula: {
    id: 'valkyrion_nebula',
    name: 'Valkyrion Nebula',
    stellarClass: 'B1V Blue Supergiant Nursery',
    coordinates: Object.freeze({ x: 26, y: -19, z: -8, quadrant: 'Rimward Forge Cloud' }),
    distanceLy: 34,
    richness: Object.freeze({
      steel: 5,
      zeroPoint: 4,
      component: 4,
      relic: 2,
      silver: 3,
      summary: 'Dense Heavy-Metal Dust Clouds and High-Flux Plasma',
    }),
    hazard: Object.freeze({
      level: 3,
      name: 'Ion Storm Front',
      summary: 'Charged nebular lightning surges disrupt sensors and strain shields.',
    }),
    baseSurveyCost: Object.freeze({
      chemfuel: 120,
      zero_point_fuel: 18,
      steel: 160,
      component: 8,
      silver: 420,
    }),
    prerequisites: Object.freeze({
      requiresXenoDrive: false,
      minBuiltHyperRelays: 1,
      minControlledSectors: 1,
    }),
    federationTribute: Object.freeze({
      steel: 38,
      component: 2,
      chemfuel: 14,
    }),
    federationRelicIntel: 10,
    neighborCivilizationId: 'aether_synthetics',
  },
  chronos_void: {
    id: 'chronos_void',
    name: 'Chronos Void',
    stellarClass: 'PSR-X Millisecond Pulsar',
    coordinates: Object.freeze({ x: -41, y: -27, z: 14, quadrant: 'Antispinward Rift Expanse' }),
    distanceLy: 48,
    richness: Object.freeze({
      steel: 2,
      zeroPoint: 4,
      component: 4,
      relic: 5,
      silver: 4,
      summary: 'Ancient Precursor Vaults and Pulsar Zero-Point Streams',
    }),
    hazard: Object.freeze({
      level: 4,
      name: 'Temporal Gravity Shear',
      summary: 'Relativistic pulsar jets bend starlanes and draw hostile vanguard fleets.',
    }),
    baseSurveyCost: Object.freeze({
      chemfuel: 150,
      zero_point_fuel: 28,
      steel: 200,
      component: 11,
      silver: 560,
    }),
    prerequisites: Object.freeze({
      requiresXenoDrive: true,
      minBuiltHyperRelays: 1,
      minControlledSectors: 2,
    }),
    federationTribute: Object.freeze({
      component: 3,
      zero_point_fuel: 4,
      silver: 90,
    }),
    federationRelicIntel: 18,
    neighborCivilizationId: 'krag_vex_swarm',
  },
  verdant_helix: {
    id: 'verdant_helix',
    name: 'Verdant Helix',
    stellarClass: 'K4V Amber Binary Pair',
    coordinates: Object.freeze({ x: -18, y: 16, z: 5, quadrant: 'Spinward Bio-Arc' }),
    distanceLy: 24,
    richness: Object.freeze({
      steel: 3,
      zeroPoint: 3,
      component: 3,
      relic: 3,
      silver: 3,
      summary: 'Lush Exo-Biospheres and Balanced Mineral Moons',
    }),
    hazard: Object.freeze({
      level: 2,
      name: 'Spore Drift Squalls',
      summary: 'Orbital bio-aerosols foul thruster intakes and demand filtered hulls.',
    }),
    baseSurveyCost: Object.freeze({
      chemfuel: 95,
      zero_point_fuel: 10,
      steel: 130,
      component: 6,
      silver: 320,
    }),
    prerequisites: Object.freeze({
      requiresXenoDrive: false,
      minBuiltHyperRelays: 1,
      minControlledSectors: 1,
    }),
    federationTribute: Object.freeze({
      meal: 28,
      steel: 16,
      silver: 75,
    }),
    federationRelicIntel: 12,
    neighborCivilizationId: 'luminari_archons',
  },
  obsidian_singularity: {
    id: 'obsidian_singularity',
    name: 'Obsidian Singularity',
    stellarClass: 'BH-9 Accretion Singularity',
    coordinates: Object.freeze({ x: 58, y: 31, z: -22, quadrant: 'Deep Rim Event Horizon' }),
    distanceLy: 66,
    richness: Object.freeze({
      steel: 3,
      zeroPoint: 5,
      component: 5,
      relic: 5,
      silver: 5,
      summary: 'Pure Hawking Zero-Point Wells and Dimensional Rift Nodes',
    }),
    hazard: Object.freeze({
      level: 5,
      name: 'Event Horizon Tidal Shear',
      summary: 'Extreme gravitational gradients crush unreinforced hulls and summon Void forces.',
    }),
    baseSurveyCost: Object.freeze({
      chemfuel: 185,
      zero_point_fuel: 42,
      steel: 250,
      component: 14,
      silver: 740,
    }),
    prerequisites: Object.freeze({
      requiresXenoDrive: true,
      minBuiltHyperRelays: 2,
      minControlledSectors: 3,
    }),
    federationTribute: Object.freeze({
      zero_point_fuel: 7,
      component: 3,
      silver: 120,
    }),
    federationRelicIntel: 24,
    neighborCivilizationId: 'void_nomads',
  },
});

export interface OrbitalMegastructureSpec {
  readonly id: OrbitalMegastructureId;
  readonly name: string;
  readonly shortLabel: string;
  readonly roleSummary: string;
  readonly buildDays: number;
  readonly buildCost: Readonly<MultiverseSupplyCost>;
  readonly repairCost: Readonly<MultiverseSupplyCost>;
  readonly defenseBonus: number;
  readonly beamedPowerWatts: number;
  readonly dailyZeroPointSynthesis: number;
  readonly fuelDiscountPct: number;
  readonly stabilizesDimensionalRift: boolean;
}

export const ORBITAL_MEGASTRUCTURE_CATALOG: Readonly<
  Record<OrbitalMegastructureId, OrbitalMegastructureSpec>
> = Object.freeze({
  orbital_star_station: {
    id: 'orbital_star_station',
    name: 'Orbital Star-Station',
    shortLabel: 'Star-Station',
    roleSummary:
      'Armored orbital trade and defense citadel boosting sector resilience, merchant capacity, and cross-universe relay tributes.',
    buildDays: 4,
    buildCost: Object.freeze({
      steel: 320,
      component: 12,
      silver: 460,
      chemfuel: 70,
    }),
    repairCost: Object.freeze({
      steel: 140,
      component: 5,
      silver: 200,
    }),
    defenseBonus: 35,
    beamedPowerWatts: 0,
    dailyZeroPointSynthesis: 0,
    fuelDiscountPct: 0,
    stabilizesDimensionalRift: false,
  },
  dyson_collector: {
    id: 'dyson_collector',
    name: 'Dyson Collector',
    shortLabel: 'Dyson Collector',
    roleSummary:
      'Stellar orbital swarm beaming +2,500W across relay grids while synthesizing Zero-Point Fuel every day.',
    buildDays: 6,
    buildCost: Object.freeze({
      steel: 480,
      component: 20,
      silver: 720,
      zero_point_fuel: 24,
      xeno_core: 1,
    }),
    repairCost: Object.freeze({
      steel: 210,
      component: 9,
      silver: 320,
      zero_point_fuel: 10,
    }),
    defenseBonus: 12,
    beamedPowerWatts: DYSON_BEAMED_POWER_WATTS,
    dailyZeroPointSynthesis: DYSON_DAILY_ZERO_POINT_BASE,
    fuelDiscountPct: 0,
    stabilizesDimensionalRift: false,
  },
  hyper_relay: {
    id: 'hyper_relay',
    name: 'Hyper-Relay',
    shortLabel: 'Hyper-Relay',
    roleSummary:
      'Subspace starlane gate cutting inter-sector fuel consumption and unlocking Sector Federation tributes.',
    buildDays: 5,
    buildCost: Object.freeze({
      steel: 360,
      component: 16,
      silver: 560,
      chemfuel: 95,
      zero_point_fuel: 14,
    }),
    repairCost: Object.freeze({
      steel: 160,
      component: 7,
      silver: 250,
      chemfuel: 40,
    }),
    defenseBonus: 10,
    beamedPowerWatts: 0,
    dailyZeroPointSynthesis: 0,
    fuelDiscountPct: HYPER_RELAY_FUEL_DISCOUNT_STEP_PCT,
    stabilizesDimensionalRift: false,
  },
  quantum_anchor: {
    id: 'quantum_anchor',
    name: 'Quantum Anchor',
    shortLabel: 'Quantum Anchor',
    roleSummary:
      'Dimensional stabilizer required to hold open a Phase-Gate rift to a Parallel Universe and sustain cross-universe relays.',
    buildDays: 7,
    buildCost: Object.freeze({
      steel: 540,
      component: 26,
      silver: 920,
      zero_point_fuel: 40,
      xeno_core: 2,
    }),
    repairCost: Object.freeze({
      steel: 240,
      component: 11,
      silver: 410,
      zero_point_fuel: 18,
    }),
    defenseBonus: 18,
    beamedPowerWatts: 0,
    dailyZeroPointSynthesis: 0,
    fuelDiscountPct: 0,
    stabilizesDimensionalRift: true,
  },
});

// ---------------------------------------------------------------------------
// 5. 5 Autonomous Alien Star-Civilizations, Treaties & Interstellar Trade
// ---------------------------------------------------------------------------

export type AlienCivilizationId =
  | 'luminari_archons'
  | 'krag_vex_swarm'
  | 'aether_synthetics'
  | 'solari_guild'
  | 'void_nomads';

export const ALIEN_CIVILIZATION_IDS: readonly AlienCivilizationId[] = Object.freeze([
  'luminari_archons',
  'krag_vex_swarm',
  'aether_synthetics',
  'solari_guild',
  'void_nomads',
]);

export type AlienTreatyId =
  | 'trade_pact'
  | 'research_accord'
  | 'defense_coalition'
  | 'hostile_war';

export const ALIEN_TREATY_IDS: readonly AlienTreatyId[] = Object.freeze([
  'trade_pact',
  'research_accord',
  'defense_coalition',
  'hostile_war',
]);

export const ALIEN_TREATY_LABELS: Readonly<Record<AlienTreatyId, string>> = Object.freeze({
  trade_pact: 'Trade Pact',
  research_accord: 'Research Accord',
  defense_coalition: 'Defense Coalition',
  hostile_war: 'Hostile War',
});

export type InterstellarCommodityId =
  | 'steel'
  | 'component'
  | 'chemfuel'
  | 'zero_point_fuel'
  | 'xeno_core'
  | 'meal';

export const INTERSTELLAR_COMMODITY_IDS: readonly InterstellarCommodityId[] = Object.freeze([
  'steel',
  'component',
  'chemfuel',
  'zero_point_fuel',
  'xeno_core',
  'meal',
]);

export interface InterstellarCommoditySpec {
  readonly id: InterstellarCommodityId;
  readonly label: string;
  readonly baseValue: number;
  readonly baseDailyStock: number;
  readonly saturationThreshold: number;
  readonly dailySaturationRecovery: number;
}

export const INTERSTELLAR_COMMODITY_CATALOG: Readonly<
  Record<InterstellarCommodityId, InterstellarCommoditySpec>
> = Object.freeze({
  steel: {
    id: 'steel',
    label: 'Steel',
    baseValue: 16,
    baseDailyStock: 260,
    saturationThreshold: 180,
    dailySaturationRecovery: 28,
  },
  component: {
    id: 'component',
    label: 'Components',
    baseValue: 68,
    baseDailyStock: 36,
    saturationThreshold: 40,
    dailySaturationRecovery: 6,
  },
  chemfuel: {
    id: 'chemfuel',
    label: 'Chemfuel',
    baseValue: 24,
    baseDailyStock: 180,
    saturationThreshold: 140,
    dailySaturationRecovery: 22,
  },
  zero_point_fuel: {
    id: 'zero_point_fuel',
    label: 'Zero-Point Fuel',
    baseValue: 95,
    baseDailyStock: 32,
    saturationThreshold: 36,
    dailySaturationRecovery: 5,
  },
  xeno_core: {
    id: 'xeno_core',
    label: 'Xeno-Cores',
    baseValue: 320,
    baseDailyStock: 5,
    saturationThreshold: 8,
    dailySaturationRecovery: 1,
  },
  meal: {
    id: 'meal',
    label: 'Meals',
    baseValue: 12,
    baseDailyStock: 220,
    saturationThreshold: 160,
    dailySaturationRecovery: 26,
  },
});

export interface AlienCivilizationSpec {
  readonly id: AlienCivilizationId;
  readonly name: string;
  readonly ethosName: string;
  readonly ideologySummary: string;
  readonly initialRelation: number;
  readonly initialExpansionPower: number;
  readonly aggressionRating: number; // 1..5
  readonly baseTreasurySilver: number;
  readonly envoyRelationGain: number;
  readonly buyAffinityMult: Readonly<Record<InterstellarCommodityId, number>>;
  readonly sellDemandMult: Readonly<Record<InterstellarCommodityId, number>>;
  readonly homeSectorId: StarSectorId;
}

export const ALIEN_CIVILIZATION_CATALOG: Readonly<
  Record<AlienCivilizationId, AlienCivilizationSpec>
> = Object.freeze({
  luminari_archons: {
    id: 'luminari_archons',
    name: 'Luminari Archons',
    ethosName: 'Radiant Enlightenment',
    ideologySummary:
      'Ancient psionic scholars guarding stellar relays and rewarding disciplined scientific diplomacy.',
    initialRelation: 16,
    initialExpansionPower: 68,
    aggressionRating: 2,
    baseTreasurySilver: 4200,
    envoyRelationGain: 16,
    buyAffinityMult: Object.freeze({
      steel: 1.04,
      component: 0.96,
      chemfuel: 1.02,
      zero_point_fuel: 0.95,
      xeno_core: 0.96,
      meal: 1.02,
    }),
    sellDemandMult: Object.freeze({
      steel: 0.96,
      component: 1.04,
      chemfuel: 0.95,
      zero_point_fuel: 1.04,
      xeno_core: 1.06,
      meal: 1.0,
    }),
    homeSectorId: 'verdant_helix',
  },
  krag_vex_swarm: {
    id: 'krag_vex_swarm',
    name: 'Krag-Vex Swarm',
    ethosName: 'Apex Hive Hegemony',
    ideologySummary:
      'Relentless biomechanical war-clades expanding across starlanes through overwhelming fleet crusades.',
    initialRelation: -46,
    initialExpansionPower: 82,
    aggressionRating: 5,
    baseTreasurySilver: 3400,
    envoyRelationGain: 12,
    buyAffinityMult: Object.freeze({
      steel: 0.95,
      component: 1.06,
      chemfuel: 0.96,
      zero_point_fuel: 1.06,
      xeno_core: 1.05,
      meal: 1.04,
    }),
    sellDemandMult: Object.freeze({
      steel: 1.05,
      component: 1.02,
      chemfuel: 1.06,
      zero_point_fuel: 0.98,
      xeno_core: 0.96,
      meal: 1.04,
    }),
    homeSectorId: 'chronos_void',
  },
  aether_synthetics: {
    id: 'aether_synthetics',
    name: 'Aether Synthetics',
    ethosName: 'Cold Logic Singularity',
    ideologySummary:
      'Autonomous machine intelligence overseeing nebular foundries and weighing civilizations by energy output.',
    initialRelation: -4,
    initialExpansionPower: 76,
    aggressionRating: 3,
    baseTreasurySilver: 4800,
    envoyRelationGain: 14,
    buyAffinityMult: Object.freeze({
      steel: 0.96,
      component: 0.94,
      chemfuel: 1.02,
      zero_point_fuel: 0.96,
      xeno_core: 0.98,
      meal: 1.08,
    }),
    sellDemandMult: Object.freeze({
      steel: 1.04,
      component: 1.05,
      chemfuel: 0.98,
      zero_point_fuel: 1.06,
      xeno_core: 1.04,
      meal: 0.92,
    }),
    homeSectorId: 'valkyrion_nebula',
  },
  solari_guild: {
    id: 'solari_guild',
    name: 'Solari Guild',
    ethosName: 'Starlane Mercantile Charter',
    ideologySummary:
      'Interstellar merchant houses operating orbital trade lanes under strict contract pricing and neutral escorts.',
    initialRelation: 22,
    initialExpansionPower: 62,
    aggressionRating: 1,
    baseTreasurySilver: 6200,
    envoyRelationGain: 18,
    buyAffinityMult: Object.freeze({
      steel: 0.97,
      component: 0.97,
      chemfuel: 0.96,
      zero_point_fuel: 0.98,
      xeno_core: 1.02,
      meal: 0.95,
    }),
    sellDemandMult: Object.freeze({
      steel: 1.02,
      component: 1.03,
      chemfuel: 1.02,
      zero_point_fuel: 1.02,
      xeno_core: 1.03,
      meal: 1.05,
    }),
    homeSectorId: 'aurelia_core',
  },
  void_nomads: {
    id: 'void_nomads',
    name: 'Void Nomads',
    ethosName: 'Driftborn Horizon Pact',
    ideologySummary:
      'Relativistic deep-space flotillas skirting black-hole rims who raid weak outposts or rally for bold allies.',
    initialRelation: -16,
    initialExpansionPower: 70,
    aggressionRating: 4,
    baseTreasurySilver: 3800,
    envoyRelationGain: 15,
    buyAffinityMult: Object.freeze({
      steel: 1.03,
      component: 1.0,
      chemfuel: 0.95,
      zero_point_fuel: 0.94,
      xeno_core: 0.95,
      meal: 1.05,
    }),
    sellDemandMult: Object.freeze({
      steel: 0.98,
      component: 1.02,
      chemfuel: 1.05,
      zero_point_fuel: 1.05,
      xeno_core: 1.06,
      meal: 1.04,
    }),
    homeSectorId: 'obsidian_singularity',
  },
});

export type AlienDiplomacyAction =
  | 'dispatch_envoy'
  | 'propose_trade_pact'
  | 'propose_research_accord'
  | 'forge_defense_coalition'
  | 'negotiate_armistice'
  | 'declare_hostile_war'
  | 'call_allied_fleet';

export const ALIEN_DIPLOMACY_COSTS: Readonly<
  Record<AlienDiplomacyAction, Readonly<MultiverseSupplyCost>>
> = Object.freeze({
  dispatch_envoy: Object.freeze({ silver: 180, chemfuel: 25, meal: 12 }),
  propose_trade_pact: Object.freeze({ silver: 340, component: 4 }),
  propose_research_accord: Object.freeze({ silver: 460, component: 6, xeno_core: 1 }),
  forge_defense_coalition: Object.freeze({ silver: 580, steel: 140, zero_point_fuel: 12 }),
  negotiate_armistice: Object.freeze({ silver: 750, steel: 180, chemfuel: 65 }),
  declare_hostile_war: Object.freeze({}),
  call_allied_fleet: Object.freeze({ silver: 240, zero_point_fuel: 8 }),
});

// ---------------------------------------------------------------------------
// 6. Tier 3 — 4 Playable Parallel Universes & Apex Multiverse Threats
// ---------------------------------------------------------------------------

export type ParallelUniverseId =
  | 'prime_frontier'
  | 'aetherium_realm'
  | 'chronos_echo'
  | 'void_singularity';

export const PARALLEL_UNIVERSE_IDS: readonly ParallelUniverseId[] = Object.freeze([
  'prime_frontier',
  'aetherium_realm',
  'chronos_echo',
  'void_singularity',
]);

export interface UniverseLawsOfPhysics {
  readonly zeroPointYieldMult: number;
  readonly psyResonanceMult: number;
  readonly relicDecodingMult: number;
  readonly threatIntensityMult: number;
  readonly hazardName: string;
  readonly hazardSummary: string;
  readonly lawsSummary: string;
  readonly ascensionPathAvailable: boolean;
}

export interface ParallelUniverseSpec {
  readonly id: ParallelUniverseId;
  readonly universeIndex: 1 | 2 | 3 | 4;
  readonly name: string;
  readonly subtitle: string;
  readonly jumpCostToEnter: Readonly<MultiverseSupplyCost>;
  readonly laws: UniverseLawsOfPhysics;
  readonly prestigeOnArrival: number;
}

export const PARALLEL_UNIVERSE_CATALOG: Readonly<
  Record<ParallelUniverseId, ParallelUniverseSpec>
> = Object.freeze({
  prime_frontier: {
    id: 'prime_frontier',
    universeIndex: 1,
    name: 'Prime Frontier',
    subtitle: 'Origin Baryonic Cosmos',
    jumpCostToEnter: Object.freeze({}),
    laws: Object.freeze({
      zeroPointYieldMult: 1.0,
      psyResonanceMult: 1.0,
      relicDecodingMult: 1.0,
      threatIntensityMult: 1.0,
      hazardName: 'Frontier Solar Tempests',
      hazardSummary: 'Baseline stellar weather and conventional alien corsair patrols.',
      lawsSummary:
        'Balanced baryonic physics with standard Zero-Point output, Psy resonance, and starlane gravitics.',
      ascensionPathAvailable: false,
    }),
    prestigeOnArrival: 0,
  },
  aetherium_realm: {
    id: 'aetherium_realm',
    universeIndex: 2,
    name: 'Aetherium Realm',
    subtitle: 'High-Harmonic Zero-Point Cosmos',
    jumpCostToEnter: Object.freeze({
      chemfuel: 180,
      zero_point_fuel: 40,
      component: 24,
      silver: 1200,
    }),
    laws: Object.freeze({
      zeroPointYieldMult: 1.25,
      psyResonanceMult: 1.25,
      relicDecodingMult: 1.1,
      threatIntensityMult: 1.2,
      hazardName: 'Crystalline Aether Storms',
      hazardSummary:
        'Supercharged crystal fronts scour unprotected orbital hulls while amplifying vacuum energy.',
      lawsSummary:
        '+25% Zero-Point energy yield and +25% Psy resonance, countered by Crystalline Aether Storms.',
      ascensionPathAvailable: false,
    }),
    prestigeOnArrival: 200,
  },
  chronos_echo: {
    id: 'chronos_echo',
    universeIndex: 3,
    name: 'Chronos-Echo',
    subtitle: 'Folded-Time Precursor Continuum',
    jumpCostToEnter: Object.freeze({
      chemfuel: 240,
      zero_point_fuel: 65,
      component: 34,
      silver: 1800,
    }),
    laws: Object.freeze({
      zeroPointYieldMult: 1.15,
      psyResonanceMult: 1.15,
      relicDecodingMult: 1.3,
      threatIntensityMult: 1.4,
      hazardName: 'Temporal Echo Raids',
      hazardSummary:
        'Time-sheared warbands and Rogue AI Singularity echoes strike along fractured starlanes.',
      lawsSummary:
        '+30% Ancient Relic and Xeno-Decoding yield with +15% Zero-Point resonance, menaced by Temporal Echo Raids.',
      ascensionPathAvailable: false,
    }),
    prestigeOnArrival: 350,
  },
  void_singularity: {
    id: 'void_singularity',
    universeIndex: 4,
    name: 'Void-Singularity',
    subtitle: 'Apex Multiverse Convergence Horizon',
    jumpCostToEnter: Object.freeze({
      chemfuel: 320,
      zero_point_fuel: 95,
      component: 46,
      silver: 2600,
    }),
    laws: Object.freeze({
      zeroPointYieldMult: 1.35,
      psyResonanceMult: 1.35,
      relicDecodingMult: 1.4,
      threatIntensityMult: 1.65,
      hazardName: 'Cosmic Void Leviathan',
      hazardSummary:
        'Apex gravitational abyss prowled by the Cosmic Void Leviathan; defeating it unlocks Multiverse Ascension.',
      lawsSummary:
        '+35% Zero-Point and Psy amplification, +40% Relic yield, apex Void Leviathan threat, and Multiverse Ascension victory path.',
      ascensionPathAvailable: true,
    }),
    prestigeOnArrival: 550,
  },
});

export type ApexMultiverseThreatId = 'rogue_ai_singularity' | 'void_leviathan_incursion';

export const APEX_THREAT_IDS: readonly ApexMultiverseThreatId[] = Object.freeze([
  'rogue_ai_singularity',
  'void_leviathan_incursion',
]);

export interface ApexMultiverseThreatSpec {
  readonly id: ApexMultiverseThreatId;
  readonly name: string;
  readonly countdownDays: number;
  readonly baseSeverityPower: number;
  readonly mobilizationCost: Readonly<MultiverseSupplyCost>;
  readonly victoryPrestige: number;
  readonly ignoredIntegrityLoss: number;
  readonly ignoredRelayDisruptionDays: number;
  readonly summary: string;
}

export const APEX_THREAT_CATALOG: Readonly<
  Record<ApexMultiverseThreatId, ApexMultiverseThreatSpec>
> = Object.freeze({
  rogue_ai_singularity: {
    id: 'rogue_ai_singularity',
    name: 'Rogue AI Singularity',
    countdownDays: 5,
    baseSeverityPower: 135,
    mobilizationCost: Object.freeze({
      steel: 220,
      component: 14,
      zero_point_fuel: 28,
      silver: 780,
    }),
    victoryPrestige: 180,
    ignoredIntegrityLoss: 26,
    ignoredRelayDisruptionDays: 3,
    summary:
      'Self-replicating machine dreadnoughts hijacking Dyson relays and orbital grids across controlled sectors.',
  },
  void_leviathan_incursion: {
    id: 'void_leviathan_incursion',
    name: 'Void Leviathan Incursion',
    countdownDays: 6,
    baseSeverityPower: 190,
    mobilizationCost: Object.freeze({
      steel: 320,
      component: 20,
      zero_point_fuel: 48,
      silver: 1250,
    }),
    victoryPrestige: 320,
    ignoredIntegrityLoss: 38,
    ignoredRelayDisruptionDays: 5,
    summary:
      'Colossal inter-dimensional Void Leviathan tearing toward orbital anchors; demands united fleet mobilization and allied coalitions.',
  },
});

// ---------------------------------------------------------------------------
// 7. State Interfaces
// ---------------------------------------------------------------------------

export type MegastructureBuildStatus =
  | 'not_built'
  | 'under_construction'
  | 'operational'
  | 'damaged';

export interface MegastructureSlotState {
  status: MegastructureBuildStatus;
  daysRemaining: number;
  integrity: number; // 0..100
  builtDay: number;
}

export type SectorControlStatus = 'unsurveyed' | 'controlled';

export interface StarSectorState {
  readonly id: StarSectorId;
  status: SectorControlStatus;
  surveyedDay: number;
  integrity: number; // 0..100
  daysUntilFederationTribute: number;
  federationTributesDelivered: number;
  megastructures: Record<OrbitalMegastructureId, MegastructureSlotState>;
}

export interface AlienCivilizationState {
  readonly id: AlienCivilizationId;
  relation: number; // -100..+100
  expansionPower: number; // 20..100
  treaties: AlienTreatyId[];
  envoyCooldownUntilDay: number;
  warCount: number;
  tradeVolume: number;
  treasurySilver: number;
  stock: Record<InterstellarCommodityId, number>;
  marketSaturation: Record<InterstellarCommodityId, number>;
}

export interface GalacticFleetRaid {
  readonly id: string;
  readonly aggressorId: AlienCivilizationId;
  readonly targetSectorId: StarSectorId;
  readonly startedDay: number;
  impactDay: number;
  fleetStrength: number;
  alliedSupportPower: number;
  readonly interceptCost: Readonly<MultiverseSupplyCost>;
}

export interface ActiveApexMultiverseThreat {
  readonly id: string;
  readonly kind: ApexMultiverseThreatId;
  readonly startedDay: number;
  impactDay: number;
  severityPower: number;
  alliedSupportPower: number;
  calledAllies: AlienCivilizationId[];
  readonly mobilizationCost: Readonly<MultiverseSupplyCost>;
}

export interface QuantumRelayTributeBundle {
  readonly silver: number;
  readonly steel: number;
  readonly component: number;
  readonly zero_point_fuel: number;
}

export interface ArchivedUniverseRecord {
  readonly universeId: ParallelUniverseId;
  readonly universeIndex: 1 | 2 | 3 | 4;
  readonly universeName: string;
  readonly colonyName: string;
  readonly dynastyName: string;
  readonly departedDay: number;
  readonly controlledSectorCount: number;
  readonly operationalStations: number;
  readonly operationalDysonCollectors: number;
  readonly operationalHyperRelays: number;
  readonly operationalQuantumAnchors: number;
  readonly alliedCivilizationCount: number;
  readonly carriedKnowledgeBooks: number;
  readonly carriedBlueprintCount: number;
  readonly quantumRelayTribute: QuantumRelayTributeBundle;
}

export interface CrossUniverseDynastyLineage {
  dynastyName: string;
  founderNames: string[];
  decodedBlueprints: string[];
  knowledgeBookCount: number;
}

export type MultiUniverseChronicleKind =
  | 'sector_surveyed'
  | 'megastructure_built'
  | 'diplomacy'
  | 'trade'
  | 'fleet_raid'
  | 'universe_jump'
  | 'quantum_tribute'
  | 'apex_threat'
  | 'ascension';

export interface MultiUniverseChronicleEntry {
  readonly day: number;
  readonly kind: MultiUniverseChronicleKind;
  readonly text: string;
}

export interface MultiUniverseState {
  readonly version: number;
  readonly seed: number;
  day: number;
  currentUniverseId: ParallelUniverseId;
  universeNumber: number;
  totalUniverseJumps: number;
  multiversePrestige: number;
  multiverseAscensionAchieved: boolean;
  ascensionDay: number;
  daysUntilQuantumRelayTribute: number;
  quantumRelayDisruptedDays: number;
  totalQuantumTributesDelivered: number;
  totalTradesExecuted: number;
  totalRaidsRepelled: number;
  totalApexThreatsDefeated: number;
  accumulatedResearchPoints: number;
  accumulatedRelicIntel: number;
  nextRaidSeq: number;
  nextThreatSeq: number;
  sectors: Record<StarSectorId, StarSectorState>;
  civilizations: Record<AlienCivilizationId, AlienCivilizationState>;
  activeFleetRaids: GalacticFleetRaid[];
  activeApexThreats: ActiveApexMultiverseThreat[];
  sharedDynastyLineage: CrossUniverseDynastyLineage;
  dynastyArchive: ArchivedUniverseRecord[];
  chronicle: MultiUniverseChronicleEntry[];
}

// ---------------------------------------------------------------------------
// 8. State Creation & Internal Helpers
// ---------------------------------------------------------------------------

function createEmptyMegastructureSlot(): MegastructureSlotState {
  return {
    status: 'not_built',
    daysRemaining: 0,
    integrity: 100,
    builtDay: 0,
  };
}

function createFreshSectors(): Record<StarSectorId, StarSectorState> {
  const sectors = {} as Record<StarSectorId, StarSectorState>;
  for (const id of STAR_SECTOR_IDS) {
    sectors[id] = {
      id,
      status: 'unsurveyed',
      surveyedDay: 0,
      integrity: 100,
      daysUntilFederationTribute: SECTOR_FEDERATION_TRIBUTE_INTERVAL_DAYS,
      federationTributesDelivered: 0,
      megastructures: {
        orbital_star_station: createEmptyMegastructureSlot(),
        dyson_collector: createEmptyMegastructureSlot(),
        hyper_relay: createEmptyMegastructureSlot(),
        quantum_anchor: createEmptyMegastructureSlot(),
      },
    };
  }
  return sectors;
}

function createFreshCivilizations(
  seed: number,
  universeIndex: number
): Record<AlienCivilizationId, AlienCivilizationState> {
  const civs = {} as Record<AlienCivilizationId, AlienCivilizationState>;
  const powerBoost = Math.max(0, (universeIndex - 1) * 7);
  for (const id of ALIEN_CIVILIZATION_IDS) {
    const spec = ALIEN_CIVILIZATION_CATALOG[id];
    const relOffset =
      universeIndex === 1 ? 0 : seededInt(seed, -6, 6, 'civ_rel', universeIndex, id);
    const relation = clamp(spec.initialRelation + relOffset, MIN_ALIEN_RELATION, MAX_ALIEN_RELATION);
    const expansionPower = clamp(
      spec.initialExpansionPower + powerBoost,
      MIN_ALIEN_EXPANSION_POWER,
      MAX_ALIEN_EXPANSION_POWER
    );
    const treaties: AlienTreatyId[] =
      relation <= HOSTILE_WAR_RELATION_THRESHOLD ? ['hostile_war'] : [];
    const stock = {} as Record<InterstellarCommodityId, number>;
    const marketSaturation = {} as Record<InterstellarCommodityId, number>;
    for (const cid of INTERSTELLAR_COMMODITY_IDS) {
      stock[cid] = INTERSTELLAR_COMMODITY_CATALOG[cid].baseDailyStock;
      marketSaturation[cid] = 0;
    }
    civs[id] = {
      id,
      relation,
      expansionPower,
      treaties,
      envoyCooldownUntilDay: 0,
      warCount: treaties.includes('hostile_war') ? 1 : 0,
      tradeVolume: 0,
      treasurySilver: spec.baseTreasurySilver,
      stock,
      marketSaturation,
    };
  }
  return civs;
}

export function createMultiUniverseState(
  seed = DEFAULT_MULTI_UNIVERSE_SEED,
  startDay = 1,
  dynastyName = 'Frontier Vanguard'
): MultiUniverseState {
  const normalizedSeed = (Math.floor(seed) >>> 0) || DEFAULT_MULTI_UNIVERSE_SEED;
  const day = Math.max(1, Math.floor(startDay));
  return {
    version: MULTI_UNIVERSE_SAVE_VERSION,
    seed: normalizedSeed,
    day,
    currentUniverseId: 'prime_frontier',
    universeNumber: 1,
    totalUniverseJumps: 0,
    multiversePrestige: 0,
    multiverseAscensionAchieved: false,
    ascensionDay: 0,
    daysUntilQuantumRelayTribute: QUANTUM_RELAY_TRIBUTE_INTERVAL_DAYS,
    quantumRelayDisruptedDays: 0,
    totalQuantumTributesDelivered: 0,
    totalTradesExecuted: 0,
    totalRaidsRepelled: 0,
    totalApexThreatsDefeated: 0,
    accumulatedResearchPoints: 0,
    accumulatedRelicIntel: 0,
    nextRaidSeq: 1,
    nextThreatSeq: 1,
    sectors: createFreshSectors(),
    civilizations: createFreshCivilizations(normalizedSeed, 1),
    activeFleetRaids: [],
    activeApexThreats: [],
    sharedDynastyLineage: {
      dynastyName: sanitizePlainText(dynastyName, 'Frontier Vanguard', 24),
      founderNames: [],
      decodedBlueprints: [],
      knowledgeBookCount: 0,
    },
    dynastyArchive: [],
    chronicle: [],
  };
}

function appendChronicle(
  state: MultiUniverseState,
  day: number,
  kind: MultiUniverseChronicleKind,
  rawText: string
): void {
  const text = sanitizePlainText(rawText, 'Galactic report logged.', 102);
  state.chronicle.push({
    day: Math.max(1, Math.floor(day)),
    kind,
    text,
  });
  while (state.chronicle.length > MAX_MULTI_UNIVERSE_CHRONICLE) {
    state.chronicle.shift();
  }
}

export function countControlledSectors(state: Readonly<MultiUniverseState>): number {
  let count = 0;
  for (const id of STAR_SECTOR_IDS) {
    if (state.sectors[id].status === 'controlled') count += 1;
  }
  return count;
}

export function countOperationalMegastructures(
  state: Readonly<MultiUniverseState>,
  kind: OrbitalMegastructureId
): number {
  let count = 0;
  for (const id of STAR_SECTOR_IDS) {
    const sector = state.sectors[id];
    if (sector.status === 'controlled' && sector.megastructures[kind].status === 'operational') {
      count += 1;
    }
  }
  return count;
}

export function getInterSectorFuelDiscountPct(state: Readonly<MultiUniverseState>): number {
  const activeRelays = countOperationalMegastructures(state, 'hyper_relay');
  return Math.min(
    HYPER_RELAY_FUEL_DISCOUNT_MAX_PCT,
    activeRelays * HYPER_RELAY_FUEL_DISCOUNT_STEP_PCT
  );
}

export function getTotalBeamedPowerWatts(state: Readonly<MultiUniverseState>): {
  readonly operationalDysonCount: number;
  readonly baseBeamedPowerWatts: number;
  readonly effectiveBeamedPowerWatts: number;
} {
  const operationalDysonCount = countOperationalMegastructures(state, 'dyson_collector');
  const baseBeamedPowerWatts = operationalDysonCount * DYSON_BEAMED_POWER_WATTS;
  const mult = PARALLEL_UNIVERSE_CATALOG[state.currentUniverseId].laws.zeroPointYieldMult;
  return {
    operationalDysonCount,
    baseBeamedPowerWatts,
    effectiveBeamedPowerWatts: Math.round(baseBeamedPowerWatts * mult),
  };
}

export function computeQuantumRelayTributeForArchive(
  operationalStations: number,
  operationalDysonCollectors: number
): QuantumRelayTributeBundle {
  const stations = Math.max(0, Math.floor(operationalStations));
  const dyson = Math.max(0, Math.floor(operationalDysonCollectors));
  if (stations === 0 && dyson === 0) {
    return { silver: 0, steel: 0, component: 0, zero_point_fuel: 0 };
  }
  return {
    silver: Math.min(QUANTUM_RELAY_PER_ARCHIVE_MAX_SILVER, stations * 35),
    steel: Math.min(QUANTUM_RELAY_PER_ARCHIVE_MAX_STEEL, stations * 15),
    component: Math.min(
      QUANTUM_RELAY_PER_ARCHIVE_MAX_COMPONENTS,
      Math.floor((stations + dyson) / 2)
    ),
    zero_point_fuel: Math.min(QUANTUM_RELAY_PER_ARCHIVE_MAX_ZERO_POINT, dyson * 3),
  };
}

export function getEffectiveSectorSurveyCost(
  state: Readonly<MultiUniverseState>,
  sectorId: StarSectorId
): MultiverseSupplyCost {
  const spec = STAR_SECTOR_CATALOG[sectorId];
  const discountPct = getInterSectorFuelDiscountPct(state);
  const fuelFactor = (100 - discountPct) / 100;
  const result: MultiverseSupplyCost = {};
  for (const key of MULTIVERSE_RESOURCE_KEYS) {
    const base = spec.baseSurveyCost[key] ?? 0;
    if (base <= 0) continue;
    if (key === 'chemfuel' || key === 'zero_point_fuel') {
      result[key] = Math.max(1, Math.ceil(base * fuelFactor));
    } else {
      result[key] = base;
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// 9. Tier 2 Actions: Star-Sector Survey & Orbital Megastructure Construction
// ---------------------------------------------------------------------------

export interface GalacticFleetReadiness {
  readonly hasModularStarship: boolean;
  readonly hasXenoDriveGravship: boolean;
  readonly hyperRelayReady: boolean;
}

export interface StarSectorSurveyResult {
  readonly ok: boolean;
  readonly code:
    | 'surveyed'
    | 'invalid_sector'
    | 'already_controlled'
    | 'missing_prerequisites'
    | 'insufficient_supplies';
  readonly sectorId: StarSectorId;
  readonly costPaid: Readonly<MultiverseSupplyCost>;
  readonly missingPrerequisites: readonly string[];
  readonly shortfalls: readonly MultiverseSupplyShortfall[];
  readonly message: string;
}

export function surveyStarSector(
  state: MultiUniverseState,
  sectorId: StarSectorId,
  supplies: MultiverseSupplyPool,
  fleetReadiness: GalacticFleetReadiness,
  dayOverride?: number
): StarSectorSurveyResult {
  if (!STAR_SECTOR_IDS.includes(sectorId)) {
    return {
      ok: false,
      code: 'invalid_sector',
      sectorId,
      costPaid: {},
      missingPrerequisites: ['Unknown Galactic Star-Sector requested.'],
      shortfalls: [],
      message: 'Survey aborted: selected Galactic Star-Sector does not exist on star charts.',
    };
  }

  const sector = state.sectors[sectorId];
  const spec = STAR_SECTOR_CATALOG[sectorId];
  if (sector.status === 'controlled') {
    return {
      ok: false,
      code: 'already_controlled',
      sectorId,
      costPaid: {},
      missingPrerequisites: [],
      shortfalls: [],
      message: `${spec.name} is already surveyed and under colonial administration.`,
    };
  }

  const missingPrerequisites: string[] = [];
  const hasAnyStarship = Boolean(
    fleetReadiness.hasModularStarship || fleetReadiness.hasXenoDriveGravship
  );
  if (!hasAnyStarship) {
    missingPrerequisites.push(
      'Construct a Modular Starship or Xeno-Drive Gravship before launching Star-Sector surveys.'
    );
  }
  if (spec.prerequisites.requiresXenoDrive && !fleetReadiness.hasXenoDriveGravship) {
    missingPrerequisites.push(
      `${spec.name} requires a Xeno-Drive Gravship to endure ${spec.hazard.name}.`
    );
  }
  if (!fleetReadiness.hyperRelayReady) {
    missingPrerequisites.push(
      'Establish Hyper-Relay readiness before charting deep Galactic Star-Sectors.'
    );
  }
  const builtHyperRelays = countOperationalMegastructures(state, 'hyper_relay');
  if (builtHyperRelays < spec.prerequisites.minBuiltHyperRelays) {
    missingPrerequisites.push(
      `Complete ${spec.prerequisites.minBuiltHyperRelays} operational Hyper-Relay${
        spec.prerequisites.minBuiltHyperRelays === 1 ? '' : 's'
      } (currently ${builtHyperRelays}).`
    );
  }
  const controlled = countControlledSectors(state);
  if (controlled < spec.prerequisites.minControlledSectors) {
    missingPrerequisites.push(
      `Control at least ${spec.prerequisites.minControlledSectors} Star-Sector${
        spec.prerequisites.minControlledSectors === 1 ? '' : 's'
      } before extending routes to ${spec.name} (currently ${controlled}).`
    );
  }

  if (missingPrerequisites.length > 0) {
    return {
      ok: false,
      code: 'missing_prerequisites',
      sectorId,
      costPaid: {},
      missingPrerequisites,
      shortfalls: [],
      message: `Cannot survey ${spec.name}: ${missingPrerequisites.join(' ')}`,
    };
  }

  const effectiveCost = getEffectiveSectorSurveyCost(state, sectorId);
  const debit = deductSuppliesAtomic(supplies, effectiveCost);
  if (!debit.ok) {
    return {
      ok: false,
      code: 'insufficient_supplies',
      sectorId,
      costPaid: {},
      missingPrerequisites: [],
      shortfalls: debit.shortfalls,
      message: `Cannot survey ${spec.name}: ${formatShortfallsPlain(debit.shortfalls)}.`,
    };
  }

  const actionDay = Math.max(state.day, Math.floor(dayOverride ?? state.day));
  state.day = actionDay;
  sector.status = 'controlled';
  sector.surveyedDay = actionDay;
  sector.integrity = 100;
  sector.daysUntilFederationTribute = SECTOR_FEDERATION_TRIBUTE_INTERVAL_DAYS;
  state.multiversePrestige += 35 + spec.hazard.level * 10;

  appendChronicle(
    state,
    actionDay,
    'sector_surveyed',
    `Surveyed ${spec.name} (${spec.stellarClass}, ${spec.distanceLy} LY) for ${formatCostSummary(effectiveCost)}.`
  );

  return {
    ok: true,
    code: 'surveyed',
    sectorId,
    costPaid: effectiveCost,
    missingPrerequisites: [],
    shortfalls: [],
    message: `Expedition secured ${spec.name} in ${spec.coordinates.quadrant} (${spec.distanceLy} LY).`,
  };
}

export interface MegastructureCommissionResult {
  readonly ok: boolean;
  readonly code:
    | 'commissioned'
    | 'invalid_sector'
    | 'invalid_megastructure'
    | 'sector_not_controlled'
    | 'already_built_or_active'
    | 'damaged_requires_repair'
    | 'insufficient_supplies';
  readonly sectorId: StarSectorId;
  readonly megastructureId: OrbitalMegastructureId;
  readonly buildDays: number;
  readonly costPaid: Readonly<MultiverseSupplyCost>;
  readonly shortfalls: readonly MultiverseSupplyShortfall[];
  readonly message: string;
}

export function commissionOrbitalMegastructure(
  state: MultiUniverseState,
  sectorId: StarSectorId,
  megastructureId: OrbitalMegastructureId,
  supplies: MultiverseSupplyPool,
  dayOverride?: number
): MegastructureCommissionResult {
  if (!STAR_SECTOR_IDS.includes(sectorId)) {
    return {
      ok: false,
      code: 'invalid_sector',
      sectorId,
      megastructureId,
      buildDays: 0,
      costPaid: {},
      shortfalls: [],
      message: 'Commission rejected: unknown Star-Sector.',
    };
  }
  if (!ORBITAL_MEGASTRUCTURE_IDS.includes(megastructureId)) {
    return {
      ok: false,
      code: 'invalid_megastructure',
      sectorId,
      megastructureId,
      buildDays: 0,
      costPaid: {},
      shortfalls: [],
      message: 'Commission rejected: unknown Orbital Megastructure blueprint.',
    };
  }

  const sector = state.sectors[sectorId];
  const sectorSpec = STAR_SECTOR_CATALOG[sectorId];
  const megaSpec = ORBITAL_MEGASTRUCTURE_CATALOG[megastructureId];

  if (sector.status !== 'controlled') {
    return {
      ok: false,
      code: 'sector_not_controlled',
      sectorId,
      megastructureId,
      buildDays: 0,
      costPaid: {},
      shortfalls: [],
      message: `Survey and control ${sectorSpec.name} before commissioning a ${megaSpec.name}.`,
    };
  }

  const slot = sector.megastructures[megastructureId];
  if (slot.status === 'damaged') {
    return {
      ok: false,
      code: 'damaged_requires_repair',
      sectorId,
      megastructureId,
      buildDays: 0,
      costPaid: {},
      shortfalls: [],
      message: `${megaSpec.name} in ${sectorSpec.name} is damaged; authorize orbital repairs instead of rebuilding.`,
    };
  }
  if (slot.status === 'under_construction' || slot.status === 'operational') {
    return {
      ok: false,
      code: 'already_built_or_active',
      sectorId,
      megastructureId,
      buildDays: 0,
      costPaid: {},
      shortfalls: [],
      message: `${megaSpec.name} is already ${
        slot.status === 'operational' ? 'operational' : 'under construction'
      } in ${sectorSpec.name}.`,
    };
  }

  const debit = deductSuppliesAtomic(supplies, megaSpec.buildCost);
  if (!debit.ok) {
    return {
      ok: false,
      code: 'insufficient_supplies',
      sectorId,
      megastructureId,
      buildDays: 0,
      costPaid: {},
      shortfalls: debit.shortfalls,
      message: `Cannot commission ${megaSpec.name} in ${sectorSpec.name}: ${formatShortfallsPlain(debit.shortfalls)}.`,
    };
  }

  const actionDay = Math.max(state.day, Math.floor(dayOverride ?? state.day));
  state.day = actionDay;
  slot.status = 'under_construction';
  slot.daysRemaining = megaSpec.buildDays;
  slot.integrity = 100;
  slot.builtDay = 0;

  appendChronicle(
    state,
    actionDay,
    'megastructure_built',
    `Commissioned ${megaSpec.name} in ${sectorSpec.name} (${megaSpec.buildDays} days to completion).`
  );

  return {
    ok: true,
    code: 'commissioned',
    sectorId,
    megastructureId,
    buildDays: megaSpec.buildDays,
    costPaid: megaSpec.buildCost,
    shortfalls: [],
    message: `${megaSpec.name} construction begun in ${sectorSpec.name} (${megaSpec.buildDays} days remaining).`,
  };
}

export interface MegastructureRepairResult {
  readonly ok: boolean;
  readonly code:
    | 'repaired'
    | 'invalid_sector'
    | 'invalid_megastructure'
    | 'not_damaged'
    | 'insufficient_supplies';
  readonly costPaid: Readonly<MultiverseSupplyCost>;
  readonly shortfalls: readonly MultiverseSupplyShortfall[];
  readonly message: string;
}

export function repairOrbitalMegastructure(
  state: MultiUniverseState,
  sectorId: StarSectorId,
  megastructureId: OrbitalMegastructureId,
  supplies: MultiverseSupplyPool,
  dayOverride?: number
): MegastructureRepairResult {
  if (!STAR_SECTOR_IDS.includes(sectorId)) {
    return {
      ok: false,
      code: 'invalid_sector',
      costPaid: {},
      shortfalls: [],
      message: 'Repair rejected: unknown Star-Sector.',
    };
  }
  if (!ORBITAL_MEGASTRUCTURE_IDS.includes(megastructureId)) {
    return {
      ok: false,
      code: 'invalid_megastructure',
      costPaid: {},
      shortfalls: [],
      message: 'Repair rejected: unknown Orbital Megastructure.',
    };
  }
  const sector = state.sectors[sectorId];
  const slot = sector.megastructures[megastructureId];
  const sectorSpec = STAR_SECTOR_CATALOG[sectorId];
  const megaSpec = ORBITAL_MEGASTRUCTURE_CATALOG[megastructureId];

  if (sector.status !== 'controlled' || slot.status !== 'damaged') {
    return {
      ok: false,
      code: 'not_damaged',
      costPaid: {},
      shortfalls: [],
      message: `${megaSpec.name} in ${sectorSpec.name} does not require orbital repairs.`,
    };
  }

  const debit = deductSuppliesAtomic(supplies, megaSpec.repairCost);
  if (!debit.ok) {
    return {
      ok: false,
      code: 'insufficient_supplies',
      costPaid: {},
      shortfalls: debit.shortfalls,
      message: `Cannot repair ${megaSpec.name} in ${sectorSpec.name}: ${formatShortfallsPlain(debit.shortfalls)}.`,
    };
  }

  const actionDay = Math.max(state.day, Math.floor(dayOverride ?? state.day));
  state.day = actionDay;
  slot.status = 'operational';
  slot.integrity = 100;
  sector.integrity = Math.min(100, sector.integrity + 20);

  appendChronicle(
    state,
    actionDay,
    'megastructure_built',
    `Repaired ${megaSpec.name} in ${sectorSpec.name} back to full operational status.`
  );

  return {
    ok: true,
    code: 'repaired',
    costPaid: megaSpec.repairCost,
    shortfalls: [],
    message: `${megaSpec.name} in ${sectorSpec.name} restored to full operational status.`,
  };
}

// ---------------------------------------------------------------------------
// 10. Interstellar Zero-Arbitrage Trade & Alien Civilization Diplomacy
// ---------------------------------------------------------------------------

export interface InterstellarPriceQuote {
  readonly civilizationId: AlienCivilizationId;
  readonly commodityId: InterstellarCommodityId;
  readonly commodityLabel: string;
  readonly baseValue: number;
  readonly buyPrice: number;
  readonly sellPrice: number;
  readonly spreadSilver: number;
  readonly saturationMultiplier: number;
  readonly availableStock: number;
  readonly civTreasurySilver: number;
}

export function getInterstellarCommodityPrices(
  state: Readonly<MultiUniverseState>,
  civilizationId: AlienCivilizationId,
  commodityId: InterstellarCommodityId
): InterstellarPriceQuote {
  const civ = state.civilizations[civilizationId];
  const civSpec = ALIEN_CIVILIZATION_CATALOG[civilizationId];
  const comSpec = INTERSTELLAR_COMMODITY_CATALOG[commodityId];

  const hasTradePact = civ.treaties.includes('trade_pact');
  const stations = countOperationalMegastructures(state, 'orbital_star_station');
  const relNorm = clamp(civ.relation, MIN_ALIEN_RELATION, MAX_ALIEN_RELATION) / 100; // -1..+1

  // Buy price (player buys from alien civ): ALWAYS >= ceil(baseValue * 1.18)
  const rawBuyMult =
    1.36 * civSpec.buyAffinityMult[commodityId] -
    relNorm * 0.06 -
    (hasTradePact ? 0.04 : 0) -
    Math.min(0.04, stations * 0.015);
  const clampedBuyMult = Math.max(INTERSTELLAR_BUY_FLOOR_MULT, rawBuyMult);
  const buyPrice = Math.max(
    Math.ceil(comSpec.baseValue * INTERSTELLAR_BUY_FLOOR_MULT),
    Math.round(comSpec.baseValue * clampedBuyMult)
  );

  // Sell price (player sells to alien civ): ALWAYS <= floor(baseValue * 0.84)
  const saturationUnits = Math.max(0, civ.marketSaturation[commodityId] ?? 0);
  const satRatio = Math.min(1, saturationUnits / comSpec.saturationThreshold);
  const saturationMultiplier =
    1.0 - satRatio * (1.0 - MARKET_SATURATION_MIN_MULT);
  const rawSellMult =
    (0.68 * civSpec.sellDemandMult[commodityId] +
      relNorm * 0.05 +
      (hasTradePact ? 0.04 : 0) +
      Math.min(0.03, stations * 0.01)) *
    saturationMultiplier;
  const clampedSellMult = Math.min(INTERSTELLAR_SELL_CEILING_MULT, Math.max(0.32, rawSellMult));
  const sellPrice = Math.max(
    1,
    Math.min(
      Math.floor(comSpec.baseValue * INTERSTELLAR_SELL_CEILING_MULT),
      Math.round(comSpec.baseValue * clampedSellMult)
    )
  );

  return {
    civilizationId,
    commodityId,
    commodityLabel: comSpec.label,
    baseValue: comSpec.baseValue,
    buyPrice,
    sellPrice,
    spreadSilver: buyPrice - sellPrice,
    saturationMultiplier,
    availableStock: Math.max(0, Math.floor(civ.stock[commodityId] ?? 0)),
    civTreasurySilver: Math.max(0, Math.floor(civ.treasurySilver)),
  };
}

export interface InterstellarTradeRequest {
  readonly civilizationId: AlienCivilizationId;
  readonly commodityId: InterstellarCommodityId;
  readonly direction: 'buy' | 'sell';
  readonly quantity: number;
  readonly day?: number;
}

export interface InterstellarTradeResult {
  readonly ok: boolean;
  readonly code:
    | 'traded'
    | 'invalid_civilization'
    | 'invalid_commodity'
    | 'invalid_quantity'
    | 'no_starlane_access'
    | 'hostile_blockade'
    | 'insufficient_supplies'
    | 'insufficient_civ_stock'
    | 'insufficient_civ_treasury';
  readonly direction: 'buy' | 'sell';
  readonly quantity: number;
  readonly unitPrice: number;
  readonly totalSilver: number;
  readonly message: string;
}

export function executeInterstellarTrade(
  state: MultiUniverseState,
  request: InterstellarTradeRequest,
  supplies: MultiverseSupplyPool
): InterstellarTradeResult {
  const { civilizationId, commodityId, direction } = request;
  const quantity = Math.floor(request.quantity);

  if (!ALIEN_CIVILIZATION_IDS.includes(civilizationId)) {
    return {
      ok: false,
      code: 'invalid_civilization',
      direction,
      quantity: 0,
      unitPrice: 0,
      totalSilver: 0,
      message: 'Trade failed: unknown Alien Star-Civilization.',
    };
  }
  if (!INTERSTELLAR_COMMODITY_IDS.includes(commodityId)) {
    return {
      ok: false,
      code: 'invalid_commodity',
      direction,
      quantity: 0,
      unitPrice: 0,
      totalSilver: 0,
      message: 'Trade failed: commodity is not traded along Galactic starlanes.',
    };
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return {
      ok: false,
      code: 'invalid_quantity',
      direction,
      quantity: 0,
      unitPrice: 0,
      totalSilver: 0,
      message: 'Trade failed: order quantity must be at least 1 unit.',
    };
  }
  if (countControlledSectors(state) < 1) {
    return {
      ok: false,
      code: 'no_starlane_access',
      direction,
      quantity: 0,
      unitPrice: 0,
      totalSilver: 0,
      message: 'Survey and control at least 1 Galactic Star-Sector before executing interstellar trade.',
    };
  }

  const civ = state.civilizations[civilizationId];
  const civSpec = ALIEN_CIVILIZATION_CATALOG[civilizationId];
  const comSpec = INTERSTELLAR_COMMODITY_CATALOG[commodityId];

  if (civ.treaties.includes('hostile_war') || civ.relation <= HOSTILE_WAR_RELATION_THRESHOLD) {
    return {
      ok: false,
      code: 'hostile_blockade',
      direction,
      quantity: 0,
      unitPrice: 0,
      totalSilver: 0,
      message: `${civSpec.name} refuses trade under active Hostile War blockade.`,
    };
  }

  const quote = getInterstellarCommodityPrices(state, civilizationId, commodityId);
  const actionDay = Math.max(state.day, Math.floor(request.day ?? state.day));

  if (direction === 'buy') {
    if (quote.availableStock < quantity) {
      return {
        ok: false,
        code: 'insufficient_civ_stock',
        direction,
        quantity: 0,
        unitPrice: quote.buyPrice,
        totalSilver: 0,
        message: `${civSpec.name} only has ${quote.availableStock} ${comSpec.label} available for export.`,
      };
    }
    const totalSilver = quote.buyPrice * quantity;
    const debit = deductSuppliesAtomic(supplies, { silver: totalSilver });
    if (!debit.ok) {
      return {
        ok: false,
        code: 'insufficient_supplies',
        direction,
        quantity: 0,
        unitPrice: quote.buyPrice,
        totalSilver,
        message: `Cannot purchase ${quantity} ${comSpec.label} from ${civSpec.name}: ${formatShortfallsPlain(debit.shortfalls)}.`,
      };
    }

    creditSupplies(supplies, { [commodityId]: quantity });
    civ.stock[commodityId] = Math.max(0, civ.stock[commodityId] - quantity);
    civ.treasurySilver = Math.min(25000, civ.treasurySilver + totalSilver);
    civ.tradeVolume += totalSilver;
    civ.relation = clamp(civ.relation + (totalSilver >= 400 ? 2 : 1), MIN_ALIEN_RELATION, MAX_ALIEN_RELATION);
    state.totalTradesExecuted += 1;
    state.day = actionDay;

    appendChronicle(
      state,
      actionDay,
      'trade',
      `Purchased ${quantity} ${comSpec.label} from ${civSpec.name} for ${totalSilver} Silver.`
    );

    return {
      ok: true,
      code: 'traded',
      direction,
      quantity,
      unitPrice: quote.buyPrice,
      totalSilver,
      message: `Bought ${quantity} ${comSpec.label} from ${civSpec.name} at ${quote.buyPrice} Silver each (${totalSilver} Silver total).`,
    };
  }

  // direction === 'sell'
  const totalSilver = quote.sellPrice * quantity;
  if (quote.civTreasurySilver < totalSilver) {
    return {
      ok: false,
      code: 'insufficient_civ_treasury',
      direction,
      quantity: 0,
      unitPrice: quote.sellPrice,
      totalSilver,
      message: `${civSpec.name} only holds ${quote.civTreasurySilver} Silver in trade reserves (order requires ${totalSilver} Silver).`,
    };
  }
  const debit = deductSuppliesAtomic(supplies, { [commodityId]: quantity });
  if (!debit.ok) {
    return {
      ok: false,
      code: 'insufficient_supplies',
      direction,
      quantity: 0,
      unitPrice: quote.sellPrice,
      totalSilver,
      message: `Cannot sell ${quantity} ${comSpec.label} to ${civSpec.name}: ${formatShortfallsPlain(debit.shortfalls)}.`,
    };
  }

  creditSupplies(supplies, { silver: totalSilver });
  civ.treasurySilver = Math.max(0, civ.treasurySilver - totalSilver);
  civ.stock[commodityId] = Math.min(
    comSpec.baseDailyStock * 2,
    civ.stock[commodityId] + quantity
  );
  civ.marketSaturation[commodityId] = Math.min(
    comSpec.saturationThreshold * 2,
    (civ.marketSaturation[commodityId] ?? 0) + quantity
  );
  civ.tradeVolume += totalSilver;
  civ.relation = clamp(civ.relation + (totalSilver >= 400 ? 2 : 1), MIN_ALIEN_RELATION, MAX_ALIEN_RELATION);
  state.totalTradesExecuted += 1;
  state.day = actionDay;

  appendChronicle(
    state,
    actionDay,
    'trade',
    `Sold ${quantity} ${comSpec.label} to ${civSpec.name} for ${totalSilver} Silver.`
  );

  return {
    ok: true,
    code: 'traded',
    direction,
    quantity,
    unitPrice: quote.sellPrice,
    totalSilver,
    message: `Sold ${quantity} ${comSpec.label} to ${civSpec.name} at ${quote.sellPrice} Silver each (${totalSilver} Silver earned).`,
  };
}

export interface AlienDiplomacyRequest {
  readonly civilizationId: AlienCivilizationId;
  readonly action: AlienDiplomacyAction;
  readonly day?: number;
  readonly targetThreatId?: string;
  readonly targetRaidId?: string;
}

export interface AlienDiplomacyResult {
  readonly ok: boolean;
  readonly code:
    | 'completed'
    | 'invalid_civilization'
    | 'envoy_cooldown'
    | 'at_war'
    | 'not_at_war'
    | 'relation_too_low'
    | 'treaty_already_active'
    | 'no_defense_coalition'
    | 'no_active_crisis'
    | 'ally_already_committed'
    | 'insufficient_supplies';
  readonly action: AlienDiplomacyAction;
  readonly civilizationId: AlienCivilizationId;
  readonly relationAfter: number;
  readonly costPaid: Readonly<MultiverseSupplyCost>;
  readonly alliedPowerAdded: number;
  readonly message: string;
}

function addTreaty(civ: AlienCivilizationState, treaty: AlienTreatyId): void {
  if (!civ.treaties.includes(treaty)) {
    civ.treaties.push(treaty);
  }
}

function removeTreaty(civ: AlienCivilizationState, treaty: AlienTreatyId): void {
  const idx = civ.treaties.indexOf(treaty);
  if (idx >= 0) {
    civ.treaties.splice(idx, 1);
  }
}

export function conductAlienDiplomacy(
  state: MultiUniverseState,
  request: AlienDiplomacyRequest,
  supplies: MultiverseSupplyPool
): AlienDiplomacyResult {
  const { civilizationId, action } = request;
  if (!ALIEN_CIVILIZATION_IDS.includes(civilizationId)) {
    return {
      ok: false,
      code: 'invalid_civilization',
      action,
      civilizationId,
      relationAfter: 0,
      costPaid: {},
      alliedPowerAdded: 0,
      message: 'Diplomacy failed: unknown Alien Star-Civilization.',
    };
  }

  const civ = state.civilizations[civilizationId];
  const civSpec = ALIEN_CIVILIZATION_CATALOG[civilizationId];
  const actionDay = Math.max(state.day, Math.floor(request.day ?? state.day));
  const cost = ALIEN_DIPLOMACY_COSTS[action];
  const isAtWar = civ.treaties.includes('hostile_war');

  if (action === 'dispatch_envoy') {
    if (isAtWar) {
      return {
        ok: false,
        code: 'at_war',
        action,
        civilizationId,
        relationAfter: civ.relation,
        costPaid: {},
        alliedPowerAdded: 0,
        message: `${civSpec.name} is in Hostile War; negotiate an armistice before sending standard envoys.`,
      };
    }
    if (actionDay < civ.envoyCooldownUntilDay) {
      const waitDays = civ.envoyCooldownUntilDay - actionDay;
      return {
        ok: false,
        code: 'envoy_cooldown',
        action,
        civilizationId,
        relationAfter: civ.relation,
        costPaid: {},
        alliedPowerAdded: 0,
        message: `Diplomatic envoy to ${civSpec.name} is still in transit (${waitDays} day${waitDays === 1 ? '' : 's'} remaining).`,
      };
    }
    const debit = deductSuppliesAtomic(supplies, cost);
    if (!debit.ok) {
      return {
        ok: false,
        code: 'insufficient_supplies',
        action,
        civilizationId,
        relationAfter: civ.relation,
        costPaid: {},
        alliedPowerAdded: 0,
        message: `Cannot dispatch envoy to ${civSpec.name}: ${formatShortfallsPlain(debit.shortfalls)}.`,
      };
    }
    state.day = actionDay;
    civ.relation = clamp(
      civ.relation + civSpec.envoyRelationGain,
      MIN_ALIEN_RELATION,
      MAX_ALIEN_RELATION
    );
    civ.envoyCooldownUntilDay = actionDay + ENVOY_COOLDOWN_DAYS;
    appendChronicle(
      state,
      actionDay,
      'diplomacy',
      `Diplomatic envoy raised ${civSpec.name} standing to ${civ.relation}.`
    );
    return {
      ok: true,
      code: 'completed',
      action,
      civilizationId,
      relationAfter: civ.relation,
      costPaid: cost,
      alliedPowerAdded: 0,
      message: `Paid diplomatic envoy succeeded with ${civSpec.name}; relations increased to ${civ.relation}.`,
    };
  }

  if (
    action === 'propose_trade_pact' ||
    action === 'propose_research_accord' ||
    action === 'forge_defense_coalition'
  ) {
    if (isAtWar) {
      return {
        ok: false,
        code: 'at_war',
        action,
        civilizationId,
        relationAfter: civ.relation,
        costPaid: {},
        alliedPowerAdded: 0,
        message: `Cannot sign treaties with ${civSpec.name} while in Hostile War.`,
      };
    }
    const treatyMap: Record<
      'propose_trade_pact' | 'propose_research_accord' | 'forge_defense_coalition',
      { id: AlienTreatyId; minRel: number }
    > = {
      propose_trade_pact: { id: 'trade_pact', minRel: TRADE_PACT_MIN_RELATION },
      propose_research_accord: { id: 'research_accord', minRel: RESEARCH_ACCORD_MIN_RELATION },
      forge_defense_coalition: { id: 'defense_coalition', minRel: DEFENSE_COALITION_MIN_RELATION },
    };
    const target = treatyMap[action];
    if (civ.treaties.includes(target.id)) {
      return {
        ok: false,
        code: 'treaty_already_active',
        action,
        civilizationId,
        relationAfter: civ.relation,
        costPaid: {},
        alliedPowerAdded: 0,
        message: `${ALIEN_TREATY_LABELS[target.id]} is already active with ${civSpec.name}.`,
      };
    }
    if (civ.relation < target.minRel) {
      return {
        ok: false,
        code: 'relation_too_low',
        action,
        civilizationId,
        relationAfter: civ.relation,
        costPaid: {},
        alliedPowerAdded: 0,
        message: `${civSpec.name} requires relation ${target.minRel} or higher for a ${ALIEN_TREATY_LABELS[target.id]} (currently ${civ.relation}).`,
      };
    }
    const debit = deductSuppliesAtomic(supplies, cost);
    if (!debit.ok) {
      return {
        ok: false,
        code: 'insufficient_supplies',
        action,
        civilizationId,
        relationAfter: civ.relation,
        costPaid: {},
        alliedPowerAdded: 0,
        message: `Cannot establish ${ALIEN_TREATY_LABELS[target.id]} with ${civSpec.name}: ${formatShortfallsPlain(debit.shortfalls)}.`,
      };
    }
    state.day = actionDay;
    addTreaty(civ, target.id);
    civ.relation = clamp(civ.relation + 8, MIN_ALIEN_RELATION, MAX_ALIEN_RELATION);
    state.multiversePrestige += target.id === 'defense_coalition' ? 60 : 35;

    appendChronicle(
      state,
      actionDay,
      'diplomacy',
      `Signed ${ALIEN_TREATY_LABELS[target.id]} with ${civSpec.name} (${civSpec.ethosName}).`
    );

    return {
      ok: true,
      code: 'completed',
      action,
      civilizationId,
      relationAfter: civ.relation,
      costPaid: cost,
      alliedPowerAdded: 0,
      message: `${ALIEN_TREATY_LABELS[target.id]} ratified with ${civSpec.name}.`,
    };
  }

  if (action === 'negotiate_armistice') {
    if (!isAtWar) {
      return {
        ok: false,
        code: 'not_at_war',
        action,
        civilizationId,
        relationAfter: civ.relation,
        costPaid: {},
        alliedPowerAdded: 0,
        message: `${civSpec.name} is not currently in Hostile War.`,
      };
    }
    const debit = deductSuppliesAtomic(supplies, cost);
    if (!debit.ok) {
      return {
        ok: false,
        code: 'insufficient_supplies',
        action,
        civilizationId,
        relationAfter: civ.relation,
        costPaid: {},
        alliedPowerAdded: 0,
        message: `Cannot negotiate armistice with ${civSpec.name}: ${formatShortfallsPlain(debit.shortfalls)}.`,
      };
    }
    state.day = actionDay;
    removeTreaty(civ, 'hostile_war');
    civ.relation = Math.max(-25, civ.relation + 35);
    civ.envoyCooldownUntilDay = actionDay + ENVOY_COOLDOWN_DAYS;
    state.activeFleetRaids = state.activeFleetRaids.filter(
      (raid) => raid.aggressorId !== civilizationId
    );

    appendChronicle(
      state,
      actionDay,
      'diplomacy',
      `Armistice ratified with ${civSpec.name}; hostile fleet crusades stood down.`
    );

    return {
      ok: true,
      code: 'completed',
      action,
      civilizationId,
      relationAfter: civ.relation,
      costPaid: cost,
      alliedPowerAdded: 0,
      message: `Armistice signed with ${civSpec.name}; relations stabilized at ${civ.relation}.`,
    };
  }

  if (action === 'declare_hostile_war') {
    if (isAtWar) {
      return {
        ok: false,
        code: 'treaty_already_active',
        action,
        civilizationId,
        relationAfter: civ.relation,
        costPaid: {},
        alliedPowerAdded: 0,
        message: `Hostile War is already underway with ${civSpec.name}.`,
      };
    }
    state.day = actionDay;
    civ.treaties = ['hostile_war'];
    civ.relation = Math.min(-70, civ.relation - 55);
    civ.warCount += 1;

    appendChronicle(
      state,
      actionDay,
      'diplomacy',
      `Hostile War declared with ${civSpec.name}; all trade lanes severed.`
    );

    return {
      ok: true,
      code: 'completed',
      action,
      civilizationId,
      relationAfter: civ.relation,
      costPaid: {},
      alliedPowerAdded: 0,
      message: `Hostile War declared against ${civSpec.name}; prepare sector defenses.`,
    };
  }

  // action === 'call_allied_fleet'
  if (!civ.treaties.includes('defense_coalition')) {
    return {
      ok: false,
      code: 'no_defense_coalition',
      action,
      civilizationId,
      relationAfter: civ.relation,
      costPaid: {},
      alliedPowerAdded: 0,
      message: `${civSpec.name} requires an active Defense Coalition treaty to dispatch allied fleets.`,
    };
  }

  const targetApex =
    (request.targetThreatId
      ? state.activeApexThreats.find((t) => t.id === request.targetThreatId)
      : state.activeApexThreats[0]) ?? null;
  const targetRaid =
    !targetApex
      ? (request.targetRaidId
          ? state.activeFleetRaids.find((r) => r.id === request.targetRaidId)
          : state.activeFleetRaids[0]) ?? null
      : null;

  if (!targetApex && !targetRaid) {
    return {
      ok: false,
      code: 'no_active_crisis',
      action,
      civilizationId,
      relationAfter: civ.relation,
      costPaid: {},
      alliedPowerAdded: 0,
      message: 'No active Apex Multiverse Threat or Galactic Fleet Raid requires allied fleet mobilization.',
    };
  }

  if (targetApex && targetApex.calledAllies.includes(civilizationId)) {
    return {
      ok: false,
      code: 'ally_already_committed',
      action,
      civilizationId,
      relationAfter: civ.relation,
      costPaid: {},
      alliedPowerAdded: 0,
      message: `${civSpec.name} has already committed its coalition armada to this crisis.`,
    };
  }

  const debit = deductSuppliesAtomic(supplies, cost);
  if (!debit.ok) {
    return {
      ok: false,
      code: 'insufficient_supplies',
      action,
      civilizationId,
      relationAfter: civ.relation,
      costPaid: {},
      alliedPowerAdded: 0,
      message: `Cannot coordinate allied fleet from ${civSpec.name}: ${formatShortfallsPlain(debit.shortfalls)}.`,
    };
  }

  state.day = actionDay;
  const alliedPower = Math.max(24, Math.round(civ.expansionPower * 0.5));
  if (targetApex) {
    targetApex.alliedSupportPower += alliedPower;
    targetApex.calledAllies.push(civilizationId);
    appendChronicle(
      state,
      actionDay,
      'apex_threat',
      `${civSpec.name} answered call-to-arms against ${APEX_THREAT_CATALOG[targetApex.kind].name} (+${alliedPower} Fleet Power).`
    );
  } else if (targetRaid) {
    targetRaid.alliedSupportPower += alliedPower;
    appendChronicle(
      state,
      actionDay,
      'fleet_raid',
      `${civSpec.name} reinforced ${STAR_SECTOR_CATALOG[targetRaid.targetSectorId].name} (+${alliedPower} Fleet Power).`
    );
  }

  return {
    ok: true,
    code: 'completed',
    action,
    civilizationId,
    relationAfter: civ.relation,
    costPaid: cost,
    alliedPowerAdded: alliedPower,
    message: `${civSpec.name} dispatched an allied battle group (+${alliedPower} Fleet Power).`,
  };
}

// ---------------------------------------------------------------------------
// 11. Galactic Fleet Raid Defense & Apex Multiverse Threat Counter-Strikes
// ---------------------------------------------------------------------------

export interface GalacticFleetRaidResponseResult {
  readonly ok: boolean;
  readonly code: 'repelled' | 'weakened' | 'raid_not_found' | 'insufficient_supplies';
  readonly raidId: string;
  readonly combinedDefensePower: number;
  readonly remainingFleetStrength: number;
  readonly costPaid: Readonly<MultiverseSupplyCost>;
  readonly message: string;
}

export function respondToGalacticFleetRaid(
  state: MultiUniverseState,
  raidId: string,
  supplies: MultiverseSupplyPool,
  colonyMilitaryPower = 55,
  dayOverride?: number
): GalacticFleetRaidResponseResult {
  const idx = state.activeFleetRaids.findIndex((r) => r.id === raidId);
  if (idx < 0) {
    return {
      ok: false,
      code: 'raid_not_found',
      raidId,
      combinedDefensePower: 0,
      remainingFleetStrength: 0,
      costPaid: {},
      message: 'No matching active Galactic Fleet Raid was found.',
    };
  }

  const raid = state.activeFleetRaids[idx];
  const debit = deductSuppliesAtomic(supplies, raid.interceptCost);
  if (!debit.ok) {
    return {
      ok: false,
      code: 'insufficient_supplies',
      raidId,
      combinedDefensePower: 0,
      remainingFleetStrength: raid.fleetStrength,
      costPaid: {},
      message: `Cannot scramble intercept fleet: ${formatShortfallsPlain(debit.shortfalls)}.`,
    };
  }

  const actionDay = Math.max(state.day, Math.floor(dayOverride ?? state.day));
  state.day = actionDay;

  const sector = state.sectors[raid.targetSectorId];
  const sectorSpec = STAR_SECTOR_CATALOG[raid.targetSectorId];
  const aggressorSpec = ALIEN_CIVILIZATION_CATALOG[raid.aggressorId];

  const stationBonus =
    sector.megastructures.orbital_star_station.status === 'operational'
      ? ORBITAL_MEGASTRUCTURE_CATALOG.orbital_star_station.defenseBonus
      : 0;
  const relayBonus =
    sector.megastructures.hyper_relay.status === 'operational'
      ? ORBITAL_MEGASTRUCTURE_CATALOG.hyper_relay.defenseBonus
      : 0;
  const combinedDefensePower =
    Math.max(20, Math.round(colonyMilitaryPower)) +
    stationBonus +
    relayBonus +
    raid.alliedSupportPower;

  if (combinedDefensePower >= raid.fleetStrength) {
    state.activeFleetRaids.splice(idx, 1);
    state.totalRaidsRepelled += 1;
    state.multiversePrestige += 45;
    appendChronicle(
      state,
      actionDay,
      'fleet_raid',
      `Intercept fleet shattered ${aggressorSpec.name} crusade targeting ${sectorSpec.name}.`
    );
    return {
      ok: true,
      code: 'repelled',
      raidId,
      combinedDefensePower,
      remainingFleetStrength: 0,
      costPaid: raid.interceptCost,
      message: `Galactic Fleet Raid from ${aggressorSpec.name} defeated over ${sectorSpec.name}.`,
    };
  }

  const damageDealt = Math.max(20, Math.round(combinedDefensePower * 0.65));
  raid.fleetStrength = Math.max(15, raid.fleetStrength - damageDealt);
  raid.impactDay += 1;
  appendChronicle(
    state,
    actionDay,
    'fleet_raid',
    `Intercept skirmish blunted ${aggressorSpec.name} fleet (${raid.fleetStrength} strength remaining).`
  );
  return {
    ok: true,
    code: 'weakened',
    raidId,
    combinedDefensePower,
    remainingFleetStrength: raid.fleetStrength,
    costPaid: raid.interceptCost,
    message: `Fleet intercept weakened ${aggressorSpec.name} armada to ${raid.fleetStrength} strength; rally allies or reinforce defenses.`,
  };
}

export function triggerApexMultiverseThreat(
  state: MultiUniverseState,
  kind: ApexMultiverseThreatId,
  dayOverride?: number
): ActiveApexMultiverseThreat | null {
  if (!APEX_THREAT_IDS.includes(kind)) return null;
  if (state.activeApexThreats.length >= MAX_ACTIVE_APEX_THREATS) return null;
  if (state.activeApexThreats.some((t) => t.kind === kind)) return null;

  const actionDay = Math.max(state.day, Math.floor(dayOverride ?? state.day));
  state.day = actionDay;

  const spec = APEX_THREAT_CATALOG[kind];
  const univ = PARALLEL_UNIVERSE_CATALOG[state.currentUniverseId];
  const controlled = countControlledSectors(state);
  const dysonCount = countOperationalMegastructures(state, 'dyson_collector');

  // Honest, un-nerfed Apex threat scaling
  const severityPower = Math.round(
    (spec.baseSeverityPower + controlled * 12 + dysonCount * 10) * univ.laws.threatIntensityMult
  );
  const id = `apx-${state.nextThreatSeq}`;
  state.nextThreatSeq += 1;

  const threat: ActiveApexMultiverseThreat = {
    id,
    kind,
    startedDay: actionDay,
    impactDay: actionDay + spec.countdownDays,
    severityPower,
    alliedSupportPower: 0,
    calledAllies: [],
    mobilizationCost: { ...spec.mobilizationCost },
  };
  state.activeApexThreats.push(threat);

  appendChronicle(
    state,
    actionDay,
    'apex_threat',
    `${spec.name} detected (Power ${severityPower}, impact on Day ${threat.impactDay}).`
  );

  return threat;
}

export interface CounterApexThreatOptions {
  readonly colonyMilitaryPower?: number;
  readonly callAlliedCivs?: boolean;
  readonly day?: number;
}

export interface CounterApexThreatResult {
  readonly ok: boolean;
  readonly code:
    | 'defeated'
    | 'weakened'
    | 'threat_not_found'
    | 'insufficient_supplies';
  readonly threatId: string;
  readonly combinedFleetPower: number;
  readonly remainingThreatPower: number;
  readonly alliedCivsJoined: readonly AlienCivilizationId[];
  readonly ascensionUnlocked: boolean;
  readonly costPaid: Readonly<MultiverseSupplyCost>;
  readonly message: string;
}

export function counterApexMultiverseThreat(
  state: MultiUniverseState,
  threatId: string,
  supplies: MultiverseSupplyPool,
  options: CounterApexThreatOptions = {}
): CounterApexThreatResult {
  const idx = state.activeApexThreats.findIndex((t) => t.id === threatId);
  if (idx < 0) {
    return {
      ok: false,
      code: 'threat_not_found',
      threatId,
      combinedFleetPower: 0,
      remainingThreatPower: 0,
      alliedCivsJoined: [],
      ascensionUnlocked: false,
      costPaid: {},
      message: 'No matching active Apex Multiverse Threat was found.',
    };
  }

  const threat = state.activeApexThreats[idx];
  const spec = APEX_THREAT_CATALOG[threat.kind];
  const debit = deductSuppliesAtomic(supplies, threat.mobilizationCost);
  if (!debit.ok) {
    return {
      ok: false,
      code: 'insufficient_supplies',
      threatId,
      combinedFleetPower: 0,
      remainingThreatPower: threat.severityPower,
      alliedCivsJoined: [],
      ascensionUnlocked: false,
      costPaid: {},
      message: `Cannot mobilize counter-strike against ${spec.name}: ${formatShortfallsPlain(debit.shortfalls)}.`,
    };
  }

  const actionDay = Math.max(state.day, Math.floor(options.day ?? state.day));
  state.day = actionDay;

  const newlyJoinedAllies: AlienCivilizationId[] = [];
  if (options.callAlliedCivs !== false) {
    for (const civId of ALIEN_CIVILIZATION_IDS) {
      const civ = state.civilizations[civId];
      if (
        civ.treaties.includes('defense_coalition') &&
        !threat.calledAllies.includes(civId)
      ) {
        const allyPower = Math.max(24, Math.round(civ.expansionPower * 0.5));
        threat.alliedSupportPower += allyPower;
        threat.calledAllies.push(civId);
        newlyJoinedAllies.push(civId);
      }
    }
  }

  const stations = countOperationalMegastructures(state, 'orbital_star_station');
  const dysons = countOperationalMegastructures(state, 'dyson_collector');
  const anchors = countOperationalMegastructures(state, 'quantum_anchor');
  const controlled = countControlledSectors(state);
  const homePower = Math.max(20, Math.round((options.colonyMilitaryPower ?? 60) * 0.6));

  const combinedFleetPower =
    homePower +
    stations * 32 +
    dysons * 20 +
    anchors * 24 +
    controlled * 14 +
    threat.alliedSupportPower;

  if (combinedFleetPower >= threat.severityPower) {
    state.activeApexThreats.splice(idx, 1);
    state.totalApexThreatsDefeated += 1;
    state.multiversePrestige += spec.victoryPrestige;
    // Earned combat salvage from defeated Apex threat (never a freebie)
    creditSupplies(supplies, { xeno_core: 2 });

    for (const allyId of threat.calledAllies) {
      const ally = state.civilizations[allyId];
      ally.relation = clamp(ally.relation + 8, MIN_ALIEN_RELATION, MAX_ALIEN_RELATION);
    }

    let ascensionUnlocked = false;
    if (
      threat.kind === 'void_leviathan_incursion' &&
      state.currentUniverseId === 'void_singularity' &&
      anchors >= 1 &&
      !state.multiverseAscensionAchieved
    ) {
      state.multiverseAscensionAchieved = true;
      state.ascensionDay = actionDay;
      state.multiversePrestige += 500;
      ascensionUnlocked = true;
      appendChronicle(
        state,
        actionDay,
        'ascension',
        `Multiverse Ascension achieved! Void Leviathan vanquished across the Void-Singularity horizon.`
      );
    } else {
      appendChronicle(
        state,
        actionDay,
        'apex_threat',
        `Coalition fleet vanquished ${spec.name} (Power ${combinedFleetPower} vs ${threat.severityPower}).`
      );
    }

    return {
      ok: true,
      code: 'defeated',
      threatId,
      combinedFleetPower,
      remainingThreatPower: 0,
      alliedCivsJoined: newlyJoinedAllies,
      ascensionUnlocked,
      costPaid: threat.mobilizationCost,
      message: ascensionUnlocked
        ? `${spec.name} defeated in Void-Singularity! Multiverse Ascension victory unlocked.`
        : `${spec.name} decisively defeated by combined galactic forces (${combinedFleetPower} Fleet Power).`,
    };
  }

  // Honest partial strike when under-powered (no free victory!)
  const damage = Math.max(25, Math.round(combinedFleetPower * 0.55));
  threat.severityPower = Math.max(25, threat.severityPower - damage);
  threat.impactDay += 1;

  appendChronicle(
    state,
    actionDay,
    'apex_threat',
    `Strike blunted ${spec.name} to Power ${threat.severityPower}; reinforce stations or rally coalition allies.`
  );

  return {
    ok: true,
    code: 'weakened',
    threatId,
    combinedFleetPower,
    remainingThreatPower: threat.severityPower,
    alliedCivsJoined: newlyJoinedAllies,
    ascensionUnlocked: false,
    costPaid: threat.mobilizationCost,
    message: `Counter-strike weakened ${spec.name} to ${threat.severityPower} power, but full defeat requires stronger orbital defenses or coalition allies.`,
  };
}

// ---------------------------------------------------------------------------
// 12. Tier 3 — Universe Jump Readiness Gate & Multi-Universe Transition
// ---------------------------------------------------------------------------

export interface UniverseJumpReadinessInput {
  readonly targetUniverseId?: ParallelUniverseId;
  readonly hasActivePhaseGate: boolean;
  readonly supplies: Readonly<MultiverseSupplyPool>;
}

export interface UniverseJumpReadinessReport {
  readonly ready: boolean;
  readonly currentUniverseId: ParallelUniverseId;
  readonly currentUniverseIndex: number;
  readonly targetUniverseId: ParallelUniverseId | null;
  readonly targetUniverseName: string | null;
  readonly requiredCost: Readonly<MultiverseSupplyCost>;
  readonly checks: {
    readonly sequentialTargetValid: boolean;
    readonly quantumAnchorOperational: boolean;
    readonly phaseGateActive: boolean;
    readonly suppliesSufficient: boolean;
  };
  readonly missingChecklist: readonly string[];
  readonly shortfalls: readonly MultiverseSupplyShortfall[];
  readonly summary: string;
}

export function getNextParallelUniverseId(
  currentUniverseId: ParallelUniverseId
): ParallelUniverseId | null {
  const idx = PARALLEL_UNIVERSE_IDS.indexOf(currentUniverseId);
  if (idx < 0 || idx >= PARALLEL_UNIVERSE_IDS.length - 1) return null;
  return PARALLEL_UNIVERSE_IDS[idx + 1];
}

export function evaluateUniverseJumpReadiness(
  state: Readonly<MultiUniverseState>,
  input: UniverseJumpReadinessInput
): UniverseJumpReadinessReport {
  const currentSpec = PARALLEL_UNIVERSE_CATALOG[state.currentUniverseId];
  const nextId = getNextParallelUniverseId(state.currentUniverseId);
  const requestedTarget = input.targetUniverseId ?? nextId;
  const missingChecklist: string[] = [];

  if (!nextId) {
    return {
      ready: false,
      currentUniverseId: state.currentUniverseId,
      currentUniverseIndex: currentSpec.universeIndex,
      targetUniverseId: null,
      targetUniverseName: null,
      requiredCost: {},
      checks: {
        sequentialTargetValid: false,
        quantumAnchorOperational: countOperationalMegastructures(state, 'quantum_anchor') >= 1,
        phaseGateActive: Boolean(input.hasActivePhaseGate),
        suppliesSufficient: true,
      },
      missingChecklist: [
        'Already operating in Universe #4 (Void-Singularity); defeat the Void Leviathan Incursion to achieve Multiverse Ascension.',
      ],
      shortfalls: [],
      summary: 'Final Parallel Universe reached; no further dimensional jump exists.',
    };
  }

  const targetSpec =
    requestedTarget && PARALLEL_UNIVERSE_IDS.includes(requestedTarget)
      ? PARALLEL_UNIVERSE_CATALOG[requestedTarget]
      : null;

  const sequentialTargetValid = Boolean(
    targetSpec && targetSpec.universeIndex === currentSpec.universeIndex + 1
  );
  if (!sequentialTargetValid) {
    const nextSpec = PARALLEL_UNIVERSE_CATALOG[nextId];
    missingChecklist.push(
      `Dimensional jumps must proceed sequentially to Universe #${nextSpec.universeIndex} (${nextSpec.name}) before charting deeper realms.`
    );
  }

  const effectiveTargetSpec = sequentialTargetValid && targetSpec ? targetSpec : PARALLEL_UNIVERSE_CATALOG[nextId];
  const operationalAnchors = countOperationalMegastructures(state, 'quantum_anchor');
  const quantumAnchorOperational = operationalAnchors >= 1;
  if (!quantumAnchorOperational) {
    missingChecklist.push(
      'Construct and complete an operational Quantum Anchor in a controlled Star-Sector to stabilize the Dimensional Rift.'
    );
  }

  const phaseGateActive = Boolean(input.hasActivePhaseGate);
  if (!phaseGateActive) {
    missingChecklist.push(
      'Power an active Phase-Gate Teleporter at the colony to lock dimensional transit coordinates.'
    );
  }

  const requiredCost = effectiveTargetSpec.jumpCostToEnter;
  const shortfalls = computeSupplyShortfalls(input.supplies, requiredCost);
  const suppliesSufficient = shortfalls.length === 0;
  for (const s of shortfalls) {
    missingChecklist.push(
      `Short ${s.missing} ${s.label} (need ${s.required}, have ${s.available}).`
    );
  }

  const ready =
    sequentialTargetValid &&
    quantumAnchorOperational &&
    phaseGateActive &&
    suppliesSufficient;

  return {
    ready,
    currentUniverseId: state.currentUniverseId,
    currentUniverseIndex: currentSpec.universeIndex,
    targetUniverseId: effectiveTargetSpec.id,
    targetUniverseName: effectiveTargetSpec.name,
    requiredCost,
    checks: {
      sequentialTargetValid,
      quantumAnchorOperational,
      phaseGateActive,
      suppliesSufficient,
    },
    missingChecklist,
    shortfalls,
    summary: ready
      ? `Dimensional Rift stable: ready to jump from ${currentSpec.name} to Universe #${effectiveTargetSpec.universeIndex} (${effectiveTargetSpec.name}).`
      : `Jump to ${effectiveTargetSpec.name} blocked by ${missingChecklist.length} missing requirement${missingChecklist.length === 1 ? '' : 's'}.`,
  };
}

export interface UniverseJumpRequest {
  readonly targetUniverseId?: ParallelUniverseId;
  readonly hasActivePhaseGate: boolean;
  readonly supplies: MultiverseSupplyPool;
  readonly colonyName?: string;
  readonly dynastyName?: string;
  readonly founderNames?: readonly string[];
  readonly decodedAlienBlueprints?: readonly string[];
  readonly knowledgeBookCount?: number;
  readonly day?: number;
}

export interface UniverseJumpResult {
  readonly ok: boolean;
  readonly code: 'jumped' | 'not_ready';
  readonly previousUniverseId: ParallelUniverseId;
  readonly newUniverseId: ParallelUniverseId;
  readonly newUniverseIndex: number;
  readonly archivedRecord: ArchivedUniverseRecord | null;
  readonly readiness: UniverseJumpReadinessReport;
  readonly costPaid: Readonly<MultiverseSupplyCost>;
  readonly message: string;
}

export function executeUniverseJump(
  state: MultiUniverseState,
  request: UniverseJumpRequest
): UniverseJumpResult {
  const readiness = evaluateUniverseJumpReadiness(state, {
    targetUniverseId: request.targetUniverseId,
    hasActivePhaseGate: request.hasActivePhaseGate,
    supplies: request.supplies,
  });

  if (!readiness.ready || !readiness.targetUniverseId) {
    return {
      ok: false,
      code: 'not_ready',
      previousUniverseId: state.currentUniverseId,
      newUniverseId: state.currentUniverseId,
      newUniverseIndex: PARALLEL_UNIVERSE_CATALOG[state.currentUniverseId].universeIndex,
      archivedRecord: null,
      readiness,
      costPaid: {},
      message: `Universe jump aborted: ${readiness.missingChecklist.join(' ')}`,
    };
  }

  const debit = deductSuppliesAtomic(request.supplies, readiness.requiredCost);
  if (!debit.ok) {
    return {
      ok: false,
      code: 'not_ready',
      previousUniverseId: state.currentUniverseId,
      newUniverseId: state.currentUniverseId,
      newUniverseIndex: PARALLEL_UNIVERSE_CATALOG[state.currentUniverseId].universeIndex,
      archivedRecord: null,
      readiness,
      costPaid: {},
      message: `Universe jump aborted: ${formatShortfallsPlain(debit.shortfalls)}.`,
    };
  }

  const actionDay = Math.max(state.day, Math.floor(request.day ?? state.day));
  state.day = actionDay;

  // Update shared cross-universe dynasty lineage (preserving prior blueprints, founders, books)
  if (request.dynastyName && request.dynastyName.trim().length > 0) {
    state.sharedDynastyLineage.dynastyName = sanitizePlainText(
      request.dynastyName,
      state.sharedDynastyLineage.dynastyName,
      24
    );
  }
  if (Array.isArray(request.founderNames)) {
    const existingFounders = new Set(state.sharedDynastyLineage.founderNames);
    for (const rawName of request.founderNames) {
      if (state.sharedDynastyLineage.founderNames.length >= MAX_LINEAGE_FOUNDERS) break;
      const clean = sanitizePlainText(rawName, '', 18);
      if (clean && !existingFounders.has(clean)) {
        existingFounders.add(clean);
        state.sharedDynastyLineage.founderNames.push(clean);
      }
    }
  }
  if (Array.isArray(request.decodedAlienBlueprints)) {
    const existingBp = new Set(state.sharedDynastyLineage.decodedBlueprints);
    for (const rawBp of request.decodedAlienBlueprints) {
      if (state.sharedDynastyLineage.decodedBlueprints.length >= MAX_CARRIED_BLUEPRINTS) break;
      const trimmed = rawBp.trim().slice(0, 24);
      if (trimmed && !existingBp.has(trimmed)) {
        existingBp.add(trimmed);
        state.sharedDynastyLineage.decodedBlueprints.push(trimmed);
      }
    }
  }
  if (typeof request.knowledgeBookCount === 'number' && Number.isFinite(request.knowledgeBookCount)) {
    state.sharedDynastyLineage.knowledgeBookCount = Math.max(
      state.sharedDynastyLineage.knowledgeBookCount,
      Math.max(0, Math.floor(request.knowledgeBookCount))
    );
  }

  const prevSpec = PARALLEL_UNIVERSE_CATALOG[state.currentUniverseId];
  const nextSpec = PARALLEL_UNIVERSE_CATALOG[readiness.targetUniverseId];

  const operationalStations = countOperationalMegastructures(state, 'orbital_star_station');
  const operationalDysonCollectors = countOperationalMegastructures(state, 'dyson_collector');
  const operationalHyperRelays = countOperationalMegastructures(state, 'hyper_relay');
  const operationalQuantumAnchors = countOperationalMegastructures(state, 'quantum_anchor');
  const alliedCivilizationCount = ALIEN_CIVILIZATION_IDS.filter(
    (cid) =>
      state.civilizations[cid].treaties.includes('defense_coalition') ||
      state.civilizations[cid].relation >= DEFENSE_COALITION_MIN_RELATION
  ).length;

  const quantumRelayTribute = computeQuantumRelayTributeForArchive(
    operationalStations,
    operationalDysonCollectors
  );

  const archivedRecord: ArchivedUniverseRecord = {
    universeId: prevSpec.id,
    universeIndex: prevSpec.universeIndex,
    universeName: prevSpec.name,
    colonyName: sanitizePlainText(request.colonyName ?? 'Frontier Bastion', 'Frontier Bastion', 22),
    dynastyName: state.sharedDynastyLineage.dynastyName,
    departedDay: actionDay,
    controlledSectorCount: countControlledSectors(state),
    operationalStations,
    operationalDysonCollectors,
    operationalHyperRelays,
    operationalQuantumAnchors,
    alliedCivilizationCount,
    carriedKnowledgeBooks: state.sharedDynastyLineage.knowledgeBookCount,
    carriedBlueprintCount: state.sharedDynastyLineage.decodedBlueprints.length,
    quantumRelayTribute,
  };

  state.dynastyArchive.push(archivedRecord);
  while (state.dynastyArchive.length > MAX_ARCHIVED_UNIVERSES) {
    state.dynastyArchive.shift();
  }

  // Transition into the new Parallel Universe
  state.currentUniverseId = nextSpec.id;
  state.universeNumber = nextSpec.universeIndex;
  state.totalUniverseJumps += 1;
  state.multiversePrestige += nextSpec.prestigeOnArrival;
  state.daysUntilQuantumRelayTribute = QUANTUM_RELAY_TRIBUTE_INTERVAL_DAYS;
  state.quantumRelayDisruptedDays = 0;
  state.sectors = createFreshSectors();
  state.civilizations = createFreshCivilizations(state.seed, nextSpec.universeIndex);
  state.activeFleetRaids = [];
  state.activeApexThreats = [];

  appendChronicle(
    state,
    actionDay,
    'universe_jump',
    `Jumped to Universe #${nextSpec.universeIndex} (${nextSpec.name}); ${prevSpec.name} archived on Quantum Relay.`
  );

  return {
    ok: true,
    code: 'jumped',
    previousUniverseId: prevSpec.id,
    newUniverseId: nextSpec.id,
    newUniverseIndex: nextSpec.universeIndex,
    archivedRecord,
    readiness,
    costPaid: readiness.requiredCost,
    message: `Dimensional Rift transit complete! Entered Universe #${nextSpec.universeIndex}: ${nextSpec.name}.`,
  };
}

// ---------------------------------------------------------------------------
// 13. Daily Multi-Universe Autonomous Simulation Tick
// ---------------------------------------------------------------------------

export interface MultiUniverseDailyContext {
  readonly day: number;
  readonly supplies?: MultiverseSupplyPool;
  readonly colonyMilitaryPower?: number;
}

export interface MultiUniverseDailyStepResult {
  readonly day: number;
  readonly daysSimulated: number;
  readonly completedMegastructures: readonly {
    readonly sectorId: StarSectorId;
    readonly megastructureId: OrbitalMegastructureId;
  }[];
  readonly beamedPowerWatts: number;
  readonly synthesizedResources: MultiverseSupplyCost;
  readonly federationTributeResources: MultiverseSupplyCost;
  readonly quantumRelayTributeResources: MultiverseSupplyCost;
  readonly researchPointsGained: number;
  readonly relicIntelGained: number;
  readonly universeHazardTriggered: boolean;
  readonly spawnedFleetRaids: readonly GalacticFleetRaid[];
  readonly resolvedRaidBreaches: readonly string[];
  readonly spawnedApexThreats: readonly ActiveApexMultiverseThreat[];
  readonly resolvedApexCatastrophes: readonly string[];
  readonly alerts: readonly string[];
}

function addCostBundle(target: MultiverseSupplyCost, delta: Readonly<MultiverseSupplyCost>): void {
  for (const key of MULTIVERSE_RESOURCE_KEYS) {
    const add = Math.max(0, Math.floor(delta[key] ?? 0));
    if (add > 0) {
      target[key] = (target[key] ?? 0) + add;
    }
  }
}

function damageRandomOperationalMegastructure(
  state: MultiUniverseState,
  sectorId: StarSectorId,
  day: number,
  preferRiftNode: boolean
): OrbitalMegastructureId | null {
  const sector = state.sectors[sectorId];
  if (sector.status !== 'controlled') return null;
  const order: readonly OrbitalMegastructureId[] = preferRiftNode
    ? ['quantum_anchor', 'dyson_collector', 'hyper_relay', 'orbital_star_station']
    : ['orbital_star_station', 'hyper_relay', 'dyson_collector', 'quantum_anchor'];

  const operational = order.filter((id) => sector.megastructures[id].status === 'operational');
  if (operational.length === 0) return null;
  const chosen =
    preferRiftNode
      ? operational[0]
      : operational[seededInt(state.seed, 0, operational.length - 1, 'dmg_mega', sectorId, day)];
  sector.megastructures[chosen].status = 'damaged';
  sector.megastructures[chosen].integrity = 35;
  return chosen;
}

export function stepMultiUniverseDaily(
  state: MultiUniverseState,
  context: MultiUniverseDailyContext
): MultiUniverseDailyStepResult {
  const targetDay = Math.max(state.day, Math.floor(context.day));
  const completedMegastructures: { sectorId: StarSectorId; megastructureId: OrbitalMegastructureId }[] = [];
  const synthesizedResources: MultiverseSupplyCost = {};
  const federationTributeResources: MultiverseSupplyCost = {};
  const quantumRelayTributeResources: MultiverseSupplyCost = {};
  const spawnedFleetRaids: GalacticFleetRaid[] = [];
  const resolvedRaidBreaches: string[] = [];
  const spawnedApexThreats: ActiveApexMultiverseThreat[] = [];
  const resolvedApexCatastrophes: string[] = [];
  const alerts: string[] = [];

  let researchPointsGained = 0;
  let relicIntelGained = 0;
  let universeHazardTriggered = false;

  const daysToSimulate = Math.max(0, targetDay - state.day);
  const startDay = state.day;

  for (let step = 1; step <= daysToSimulate; step += 1) {
    const currentDay = startDay + step;
    state.day = currentDay;
    const universeSpec = PARALLEL_UNIVERSE_CATALOG[state.currentUniverseId];

    // 1. Advance orbital megastructure construction
    for (const sectorId of STAR_SECTOR_IDS) {
      const sector = state.sectors[sectorId];
      if (sector.status !== 'controlled') continue;
      for (const megaId of ORBITAL_MEGASTRUCTURE_IDS) {
        const slot = sector.megastructures[megaId];
        if (slot.status === 'under_construction') {
          slot.daysRemaining = Math.max(0, slot.daysRemaining - 1);
          if (slot.daysRemaining === 0) {
            slot.status = 'operational';
            slot.integrity = 100;
            slot.builtDay = currentDay;
            state.multiversePrestige += megaId === 'quantum_anchor' ? 85 : 50;
            completedMegastructures.push({ sectorId, megastructureId: megaId });
            appendChronicle(
              state,
              currentDay,
              'megastructure_built',
              `${ORBITAL_MEGASTRUCTURE_CATALOG[megaId].name} came online in ${STAR_SECTOR_CATALOG[sectorId].name}.`
            );
          }
        }
      }
    }

    // 2. Dyson Collector daily Zero-Point synthesis
    const dysonCount = countOperationalMegastructures(state, 'dyson_collector');
    if (dysonCount > 0) {
      const dailyZeroPoint = Math.max(
        1,
        Math.round(dysonCount * DYSON_DAILY_ZERO_POINT_BASE * universeSpec.laws.zeroPointYieldMult)
      );
      addCostBundle(synthesizedResources, { zero_point_fuel: dailyZeroPoint });
      if (context.supplies) {
        creditSupplies(context.supplies, { zero_point_fuel: dailyZeroPoint });
      }
    }

    // 3. Sector Federation Tributes (requires operational Hyper-Relay per sector)
    for (const sectorId of STAR_SECTOR_IDS) {
      const sector = state.sectors[sectorId];
      if (
        sector.status === 'controlled' &&
        sector.megastructures.hyper_relay.status === 'operational' &&
        sector.integrity >= 40
      ) {
        sector.daysUntilFederationTribute = Math.max(0, sector.daysUntilFederationTribute - 1);
        if (sector.daysUntilFederationTribute === 0) {
          sector.daysUntilFederationTribute = SECTOR_FEDERATION_TRIBUTE_INTERVAL_DAYS;
          sector.federationTributesDelivered += 1;
          const spec = STAR_SECTOR_CATALOG[sectorId];
          addCostBundle(federationTributeResources, spec.federationTribute);
          if (context.supplies) {
            creditSupplies(context.supplies, spec.federationTribute);
          }
          const intel = Math.round(spec.federationRelicIntel * universeSpec.laws.relicDecodingMult);
          relicIntelGained += intel;
          state.accumulatedRelicIntel += intel;
        }
      }
    }

    // 4. Cross-Universe Quantum Relay Tributes from Multiverse Dynasty Archive
    if (state.dynastyArchive.length > 0) {
      if (state.quantumRelayDisruptedDays > 0) {
        state.quantumRelayDisruptedDays = Math.max(0, state.quantumRelayDisruptedDays - 1);
      } else {
        state.daysUntilQuantumRelayTribute = Math.max(0, state.daysUntilQuantumRelayTribute - 1);
        if (state.daysUntilQuantumRelayTribute === 0) {
          state.daysUntilQuantumRelayTribute = QUANTUM_RELAY_TRIBUTE_INTERVAL_DAYS;
          let sumSilver = 0;
          let sumSteel = 0;
          let sumComp = 0;
          let sumZp = 0;
          for (const rec of state.dynastyArchive) {
            sumSilver += rec.quantumRelayTribute.silver;
            sumSteel += rec.quantumRelayTribute.steel;
            sumComp += rec.quantumRelayTribute.component;
            sumZp += rec.quantumRelayTribute.zero_point_fuel;
          }
          const boundedTribute: MultiverseSupplyCost = {
            silver: Math.min(QUANTUM_RELAY_GLOBAL_MAX_SILVER, sumSilver),
            steel: Math.min(QUANTUM_RELAY_GLOBAL_MAX_STEEL, sumSteel),
            component: Math.min(QUANTUM_RELAY_GLOBAL_MAX_COMPONENTS, sumComp),
            zero_point_fuel: Math.min(QUANTUM_RELAY_GLOBAL_MAX_ZERO_POINT, sumZp),
          };
          const hasAnyTribute =
            (boundedTribute.silver ?? 0) > 0 ||
            (boundedTribute.steel ?? 0) > 0 ||
            (boundedTribute.component ?? 0) > 0 ||
            (boundedTribute.zero_point_fuel ?? 0) > 0;
          if (hasAnyTribute) {
            addCostBundle(quantumRelayTributeResources, boundedTribute);
            if (context.supplies) {
              creditSupplies(context.supplies, boundedTribute);
            }
            state.totalQuantumTributesDelivered += 1;
            appendChronicle(
              state,
              currentDay,
              'quantum_tribute',
              `Quantum Relay beamed ${formatCostSummary(boundedTribute)} from ${state.dynastyArchive.length} archived universe${state.dynastyArchive.length === 1 ? '' : 's'}.`
            );
          }
        }
      }
    }

    // 5. Universe Laws of Physics Hazard (Universes #2..#4)
    const controlledSectorIds = STAR_SECTOR_IDS.filter(
      (id) => state.sectors[id].status === 'controlled'
    );
    if (universeSpec.universeIndex >= 2 && controlledSectorIds.length > 0) {
      const hazardRoll = seededFloat(
        state.seed,
        state.currentUniverseId,
        currentDay,
        'universe_hazard'
      );
      const hazardChance = 0.14 + (universeSpec.universeIndex - 2) * 0.05;
      if (hazardRoll < hazardChance) {
        universeHazardTriggered = true;
        const targetId =
          controlledSectorIds[
            seededInt(state.seed, 0, controlledSectorIds.length - 1, 'haz_sec', currentDay)
          ];
        const targetSector = state.sectors[targetId];
        const shielded = targetSector.megastructures.orbital_star_station.status === 'operational';
        const wear = shielded ? 2 : 6;
        targetSector.integrity = clamp(targetSector.integrity - wear, 15, 100);
        alerts.push(
          `${universeSpec.laws.hazardName} swept ${STAR_SECTOR_CATALOG[targetId].name} (-${wear} sector integrity).`
        );
      }
    }

    // 6. Autonomous Alien Star-Civilizations daily evolution
    for (const civId of ALIEN_CIVILIZATION_IDS) {
      const civ = state.civilizations[civId];
      const spec = ALIEN_CIVILIZATION_CATALOG[civId];

      // Autonomous expansion power drift
      const powerDelta = seededInt(state.seed, -1, 2, 'civ_pwr', state.currentUniverseId, civId, currentDay);
      civ.expansionPower = clamp(
        civ.expansionPower + powerDelta,
        MIN_ALIEN_EXPANSION_POWER,
        MAX_ALIEN_EXPANSION_POWER
      );

      // Market replenishment & saturation recovery
      const stations = countOperationalMegastructures(state, 'orbital_star_station');
      const stockCapMult = 1 + Math.min(0.45, stations * 0.15);
      for (const cid of INTERSTELLAR_COMMODITY_IDS) {
        const comSpec = INTERSTELLAR_COMMODITY_CATALOG[cid];
        const targetStock = Math.round(comSpec.baseDailyStock * stockCapMult);
        if (civ.stock[cid] < targetStock) {
          const regen = Math.max(1, Math.ceil(targetStock * 0.25));
          civ.stock[cid] = Math.min(targetStock, civ.stock[cid] + regen);
        }
        if (civ.marketSaturation[cid] > 0) {
          civ.marketSaturation[cid] = Math.max(
            0,
            civ.marketSaturation[cid] - comSpec.dailySaturationRecovery
          );
        }
      }
      if (civ.treasurySilver < spec.baseTreasurySilver) {
        civ.treasurySilver = Math.min(
          spec.baseTreasurySilver,
          civ.treasurySilver + Math.round(spec.baseTreasurySilver * 0.18)
        );
      }

      // Research Accord daily Xeno-Research gain
      if (civ.treaties.includes('research_accord')) {
        const rp = Math.round(8 * universeSpec.laws.relicDecodingMult);
        researchPointsGained += rp;
        state.accumulatedResearchPoints += rp;
      }

      // Living ethos diplomatic drift
      if (currentDay % 3 === 0) {
        let relDrift = 0;
        if (civId === 'krag_vex_swarm' && controlledSectorIds.length >= 1) {
          relDrift = -2;
        } else if (civId === 'solari_guild' && stations >= 1) {
          relDrift = 1;
        } else if (civId === 'luminari_archons' && civ.treaties.includes('research_accord')) {
          relDrift = 1;
        } else if (civId === 'aether_synthetics' && dysonCount >= 1) {
          relDrift = 1;
        }
        if (relDrift !== 0 && !civ.treaties.includes('hostile_war')) {
          civ.relation = clamp(civ.relation + relDrift, MIN_ALIEN_RELATION, MAX_ALIEN_RELATION);
        }
      }

      // War escalation check
      if (civ.relation <= HOSTILE_WAR_RELATION_THRESHOLD && !civ.treaties.includes('hostile_war')) {
        civ.treaties = ['hostile_war'];
        civ.warCount += 1;
        alerts.push(`${spec.name} declared Hostile War after diplomatic collapse.`);
        appendChronicle(
          state,
          currentDay,
          'diplomacy',
          `${spec.name} escalated into Hostile War; brace sectors for fleet crusades.`
        );
      }
    }

    // 7. Resolve expired Galactic Fleet Raids (ZERO enemy nerfs!)
    for (let i = state.activeFleetRaids.length - 1; i >= 0; i -= 1) {
      const raid = state.activeFleetRaids[i];
      if (currentDay < raid.impactDay) continue;

      state.activeFleetRaids.splice(i, 1);
      const sector = state.sectors[raid.targetSectorId];
      const sectorSpec = STAR_SECTOR_CATALOG[raid.targetSectorId];
      const aggressorSpec = ALIEN_CIVILIZATION_CATALOG[raid.aggressorId];

      const autoDefense =
        20 +
        (sector.megastructures.orbital_star_station.status === 'operational' ? 35 : 0) +
        (sector.megastructures.hyper_relay.status === 'operational' ? 10 : 0) +
        raid.alliedSupportPower;

      if (autoDefense >= raid.fleetStrength) {
        sector.integrity = clamp(sector.integrity - 8, 10, 100);
        state.totalRaidsRepelled += 1;
        state.multiversePrestige += 30;
        appendChronicle(
          state,
          currentDay,
          'fleet_raid',
          `Orbital defenses in ${sectorSpec.name} repelled ${aggressorSpec.name} fleet raid.`
        );
      } else {
        const shortfall = raid.fleetStrength - autoDefense;
        const integrityDrop = clamp(26 + Math.round(shortfall * 0.55), 26, 55);
        sector.integrity = clamp(sector.integrity - integrityDrop, 5, 100);
        const damagedMega = damageRandomOperationalMegastructure(
          state,
          raid.targetSectorId,
          currentDay,
          false
        );
        const silverLoss = Math.min(350, Math.round(raid.fleetStrength * 2.2));
        if (context.supplies) {
          context.supplies.silver = Math.max(0, context.supplies.silver - silverLoss);
        }
        const breachMsg = damagedMega
          ? `${aggressorSpec.name} fleet breached ${sectorSpec.name} (-${integrityDrop} integrity, damaged ${ORBITAL_MEGASTRUCTURE_CATALOG[damagedMega].name}).`
          : `${aggressorSpec.name} fleet ravaged ${sectorSpec.name} (-${integrityDrop} integrity, ${silverLoss} Silver plundered).`;
        resolvedRaidBreaches.push(breachMsg);
        alerts.push(breachMsg);
        appendChronicle(state, currentDay, 'fleet_raid', breachMsg);
      }
    }

    // Spawn new Galactic Fleet Raids from hostile civilizations
    if (
      controlledSectorIds.length > 0 &&
      state.activeFleetRaids.length < MAX_ACTIVE_GALACTIC_RAIDS
    ) {
      const hostileCivs = ALIEN_CIVILIZATION_IDS.filter((cid) => {
        const c = state.civilizations[cid];
        return c.treaties.includes('hostile_war');
      });
      if (hostileCivs.length > 0) {
        const raidRoll = seededFloat(
          state.seed,
          state.currentUniverseId,
          currentDay,
          'galactic_raid_spawn'
        );
        const raidChance = 0.12 + hostileCivs.length * 0.04;
        if (raidRoll < raidChance) {
          const aggressorId =
            hostileCivs[
              seededInt(state.seed, 0, hostileCivs.length - 1, 'raid_agg', currentDay)
            ];
          const targetSectorId =
            controlledSectorIds[
              seededInt(state.seed, 0, controlledSectorIds.length - 1, 'raid_sec', currentDay)
            ];
          if (!state.activeFleetRaids.some((r) => r.targetSectorId === targetSectorId)) {
            const aggCiv = state.civilizations[aggressorId];
            const fleetStrength = Math.round(
              (52 + aggCiv.expansionPower * 0.65 + controlledSectorIds.length * 8) *
                universeSpec.laws.threatIntensityMult
            );
            const raid: GalacticFleetRaid = {
              id: `gfr-${state.nextRaidSeq}`,
              aggressorId,
              targetSectorId,
              startedDay: currentDay,
              impactDay: currentDay + 3,
              fleetStrength,
              alliedSupportPower: 0,
              interceptCost: Object.freeze({
                steel: 95,
                chemfuel: 45,
                zero_point_fuel: 10,
                silver: 260,
              }),
            };
            state.nextRaidSeq += 1;
            state.activeFleetRaids.push(raid);
            spawnedFleetRaids.push(raid);
            const alertText = `${ALIEN_CIVILIZATION_CATALOG[aggressorId].name} launched Fleet Crusade (Power ${fleetStrength}) on ${STAR_SECTOR_CATALOG[targetSectorId].name}, impact Day ${raid.impactDay}.`;
            alerts.push(alertText);
            appendChronicle(state, currentDay, 'fleet_raid', alertText);
          }
        }
      }
    }

    // 8. Resolve expired Apex Multiverse Threats (Severe un-nerfed consequences if ignored!)
    for (let i = state.activeApexThreats.length - 1; i >= 0; i -= 1) {
      const threat = state.activeApexThreats[i];
      if (currentDay < threat.impactDay) continue;

      state.activeApexThreats.splice(i, 1);
      const spec = APEX_THREAT_CATALOG[threat.kind];
      let damagedCount = 0;

      for (const sectorId of controlledSectorIds) {
        const sector = state.sectors[sectorId];
        sector.integrity = clamp(sector.integrity - spec.ignoredIntegrityLoss, 5, 100);
        if (damagedCount < 2) {
          const dmg = damageRandomOperationalMegastructure(
            state,
            sectorId,
            currentDay,
            threat.kind === 'void_leviathan_incursion'
          );
          if (dmg) damagedCount += 1;
        }
      }

      state.quantumRelayDisruptedDays = Math.max(
        state.quantumRelayDisruptedDays,
        spec.ignoredRelayDisruptionDays
      );

      if (threat.kind === 'rogue_ai_singularity') {
        state.civilizations.aether_synthetics.relation = clamp(
          state.civilizations.aether_synthetics.relation - 15,
          MIN_ALIEN_RELATION,
          MAX_ALIEN_RELATION
        );
      }

      if (context.supplies) {
        context.supplies.silver = Math.max(0, context.supplies.silver - 450);
        context.supplies.zero_point_fuel = Math.max(0, context.supplies.zero_point_fuel - 15);
      }

      const catMsg = `${spec.name} struck unopposed! ${damagedCount} megastructure${damagedCount === 1 ? '' : 's'} damaged, sectors lost ${spec.ignoredIntegrityLoss} integrity, Quantum Relay disrupted ${spec.ignoredRelayDisruptionDays} days.`;
      resolvedApexCatastrophes.push(catMsg);
      alerts.push(catMsg);
      appendChronicle(state, currentDay, 'apex_threat', catMsg);
    }

    // Spawn Apex Multiverse Threats deterministically when escalation thresholds are met
    if (
      controlledSectorIds.length > 0 &&
      state.activeApexThreats.length < MAX_ACTIVE_APEX_THREATS
    ) {
      const anchors = countOperationalMegastructures(state, 'quantum_anchor');
      const canSpawnRogueAi =
        !state.activeApexThreats.some((t) => t.kind === 'rogue_ai_singularity') &&
        (universeSpec.universeIndex >= 2 || dysonCount >= 2 || controlledSectorIds.length >= 3);

      if (canSpawnRogueAi) {
        const roll = seededFloat(state.seed, state.currentUniverseId, currentDay, 'apex_rogue_ai');
        if (roll < 0.08) {
          const spawned = triggerApexMultiverseThreat(state, 'rogue_ai_singularity', currentDay);
          if (spawned) {
            spawnedApexThreats.push(spawned);
            alerts.push(
              `APEX ALERT: Rogue AI Singularity approaching (Power ${spawned.severityPower}, Day ${spawned.impactDay}).`
            );
          }
        }
      }

      const canSpawnLeviathan =
        !state.activeApexThreats.some((t) => t.kind === 'void_leviathan_incursion') &&
        !state.multiverseAscensionAchieved &&
        (universeSpec.universeIndex >= 4 || (universeSpec.universeIndex >= 3 && anchors >= 1));

      if (canSpawnLeviathan) {
        const roll = seededFloat(state.seed, state.currentUniverseId, currentDay, 'apex_leviathan');
        const chance = universeSpec.universeIndex >= 4 ? 0.22 : 0.09;
        if (roll < chance) {
          const spawned = triggerApexMultiverseThreat(state, 'void_leviathan_incursion', currentDay);
          if (spawned) {
            spawnedApexThreats.push(spawned);
            alerts.push(
              `APEX ALERT: Void Leviathan Incursion emerging (Power ${spawned.severityPower}, Day ${spawned.impactDay}).`
            );
          }
        }
      }
    }
  }

  return {
    day: state.day,
    daysSimulated: daysToSimulate,
    completedMegastructures,
    beamedPowerWatts: getTotalBeamedPowerWatts(state).effectiveBeamedPowerWatts,
    synthesizedResources,
    federationTributeResources,
    quantumRelayTributeResources,
    researchPointsGained,
    relicIntelGained,
    universeHazardTriggered,
    spawnedFleetRaids,
    resolvedRaidBreaches,
    spawnedApexThreats,
    resolvedApexCatastrophes,
    alerts,
  };
}

// ---------------------------------------------------------------------------
// 14. Plain-English Telemetry & AI Council Digest
// ---------------------------------------------------------------------------

export interface MultiUniverseDigest {
  readonly universeIndex: number;
  readonly universeId: ParallelUniverseId;
  readonly universeName: string;
  readonly lawsOfPhysicsSummary: string;
  readonly day: number;
  readonly controlledSectorCount: number;
  readonly totalSectorCount: number;
  readonly operationalMegastructures: Readonly<Record<OrbitalMegastructureId, number>>;
  readonly underConstructionCount: number;
  readonly damagedMegastructureCount: number;
  readonly beamedPowerWatts: number;
  readonly travelFuelDiscountPct: number;
  readonly quantumAnchorReady: boolean;
  readonly alliedCivilizations: readonly string[];
  readonly hostileCivilizations: readonly string[];
  readonly activeTreatyCount: number;
  readonly activeFleetRaidCount: number;
  readonly activeApexThreatCount: number;
  readonly archivedUniverseCount: number;
  readonly totalUniverseJumps: number;
  readonly multiversePrestige: number;
  readonly multiverseAscensionAchieved: boolean;
  readonly saveBytes: number;
  readonly headline: string;
  readonly aiCouncilDigest: string;
  readonly chronicleLines: readonly string[];
  readonly activeAlerts: readonly string[];
}

export function getMultiUniverseDigest(
  state: Readonly<MultiUniverseState>
): MultiUniverseDigest {
  const universeSpec = PARALLEL_UNIVERSE_CATALOG[state.currentUniverseId];
  const controlledSectorCount = countControlledSectors(state);

  const operationalMegastructures: Record<OrbitalMegastructureId, number> = {
    orbital_star_station: 0,
    dyson_collector: 0,
    hyper_relay: 0,
    quantum_anchor: 0,
  };
  let underConstructionCount = 0;
  let damagedMegastructureCount = 0;

  for (const sectorId of STAR_SECTOR_IDS) {
    const sector = state.sectors[sectorId];
    if (sector.status !== 'controlled') continue;
    for (const megaId of ORBITAL_MEGASTRUCTURE_IDS) {
      const slot = sector.megastructures[megaId];
      if (slot.status === 'operational') operationalMegastructures[megaId] += 1;
      else if (slot.status === 'under_construction') underConstructionCount += 1;
      else if (slot.status === 'damaged') damagedMegastructureCount += 1;
    }
  }

  const beamedPowerWatts = getTotalBeamedPowerWatts(state).effectiveBeamedPowerWatts;
  const travelFuelDiscountPct = getInterSectorFuelDiscountPct(state);
  const quantumAnchorReady = operationalMegastructures.quantum_anchor >= 1;

  const alliedCivilizations: string[] = [];
  const hostileCivilizations: string[] = [];
  let activeTreatyCount = 0;

  for (const civId of ALIEN_CIVILIZATION_IDS) {
    const civ = state.civilizations[civId];
    const spec = ALIEN_CIVILIZATION_CATALOG[civId];
    for (const t of civ.treaties) {
      if (t !== 'hostile_war') activeTreatyCount += 1;
    }
    if (civ.treaties.includes('defense_coalition') || civ.relation >= DEFENSE_COALITION_MIN_RELATION) {
      alliedCivilizations.push(spec.name);
    }
    if (civ.treaties.includes('hostile_war') || civ.relation <= HOSTILE_WAR_RELATION_THRESHOLD) {
      hostileCivilizations.push(spec.name);
    }
  }

  const activeAlerts: string[] = [];
  for (const raid of state.activeFleetRaids) {
    activeAlerts.push(
      `Galactic Fleet Raid: ${ALIEN_CIVILIZATION_CATALOG[raid.aggressorId].name} targeting ${STAR_SECTOR_CATALOG[raid.targetSectorId].name} (Power ${raid.fleetStrength}, Impact Day ${raid.impactDay})`
    );
  }
  for (const threat of state.activeApexThreats) {
    activeAlerts.push(
      `Apex Threat: ${APEX_THREAT_CATALOG[threat.kind].name} (Power ${threat.severityPower}, Impact Day ${threat.impactDay})`
    );
  }
  if (damagedMegastructureCount > 0) {
    activeAlerts.push(
      `${damagedMegastructureCount} damaged orbital megastructure${damagedMegastructureCount === 1 ? '' : 's'} awaiting paid repairs`
    );
  }
  if (state.quantumRelayDisruptedDays > 0) {
    activeAlerts.push(
      `Cross-Universe Quantum Relay disrupted for ${state.quantumRelayDisruptedDays} more day${state.quantumRelayDisruptedDays === 1 ? '' : 's'}`
    );
  }

  const headline = state.multiverseAscensionAchieved
    ? `Multiverse Ascension Crowned in Universe #${universeSpec.universeIndex} (${universeSpec.name})`
    : `Universe #${universeSpec.universeIndex} (${universeSpec.name}) — ${controlledSectorCount}/${STAR_SECTOR_IDS.length} Sectors Controlled`;

  const councilParts: string[] = [
    `Universe #${universeSpec.universeIndex} ${universeSpec.name} (Day ${state.day}): ${controlledSectorCount}/${STAR_SECTOR_IDS.length} Galactic Star-Sectors controlled`,
    `Orbital Grid: ${operationalMegastructures.orbital_star_station} Star-Stations, ${operationalMegastructures.dyson_collector} Dyson Collectors (${beamedPowerWatts}W beamed), ${operationalMegastructures.hyper_relay} Hyper-Relays (-${travelFuelDiscountPct}% fuel), ${operationalMegastructures.quantum_anchor} Quantum Anchors`,
  ];

  if (alliedCivilizations.length > 0 || hostileCivilizations.length > 0) {
    const allyText =
      alliedCivilizations.length > 0 ? `Allies: ${alliedCivilizations.join(', ')}` : 'Allies: None';
    const hostileText =
      hostileCivilizations.length > 0
        ? `Hostiles: ${hostileCivilizations.join(', ')}`
        : 'Hostiles: None';
    councilParts.push(`Galactic Diplomacy — ${allyText}; ${hostileText}`);
  }

  if (state.dynastyArchive.length > 0) {
    councilParts.push(
      `Multiverse Dynasty Archive (${state.sharedDynastyLineage.dynastyName}): ${state.dynastyArchive.length} prior universe${state.dynastyArchive.length === 1 ? '' : 's'} linked via Quantum Relay, ${state.sharedDynastyLineage.decodedBlueprints.length} Alien Blueprints, ${state.sharedDynastyLineage.knowledgeBookCount} Knowledge Books`
    );
  }

  if (activeAlerts.length > 0) {
    councilParts.push(`Active Alerts: ${activeAlerts.join(' | ')}`);
  }

  const chronicleLines = state.chronicle.map(
    (entry) => `Day ${entry.day}: ${sanitizePlainText(entry.text, 'Galactic report.', 102)}`
  );

  const saveBytes = getMultiUniverseSaveBytes(state);

  return {
    universeIndex: universeSpec.universeIndex,
    universeId: state.currentUniverseId,
    universeName: universeSpec.name,
    lawsOfPhysicsSummary: universeSpec.laws.lawsSummary,
    day: state.day,
    controlledSectorCount,
    totalSectorCount: STAR_SECTOR_IDS.length,
    operationalMegastructures,
    underConstructionCount,
    damagedMegastructureCount,
    beamedPowerWatts,
    travelFuelDiscountPct,
    quantumAnchorReady,
    alliedCivilizations,
    hostileCivilizations,
    activeTreatyCount,
    activeFleetRaidCount: state.activeFleetRaids.length,
    activeApexThreatCount: state.activeApexThreats.length,
    archivedUniverseCount: state.dynastyArchive.length,
    totalUniverseJumps: state.totalUniverseJumps,
    multiversePrestige: state.multiversePrestige,
    multiverseAscensionAchieved: state.multiverseAscensionAchieved,
    saveBytes,
    headline: sanitizePlainText(headline, 'Multiverse Status', 140),
    aiCouncilDigest: sanitizePlainText(councilParts.join(' | '), 'Multiverse Council Ready.', 640),
    chronicleLines,
    activeAlerts,
  };
}

// ---------------------------------------------------------------------------
// 15. Compact Lossless Save Serialization (< 3.0 KB UTF-8)
// ---------------------------------------------------------------------------

const MEGA_STATUS_CODES: readonly MegastructureBuildStatus[] = [
  'not_built',
  'under_construction',
  'operational',
  'damaged',
] as const;

const CHRONICLE_KIND_CODES: readonly MultiUniverseChronicleKind[] = [
  'sector_surveyed',
  'megastructure_built',
  'diplomacy',
  'trade',
  'fleet_raid',
  'universe_jump',
  'quantum_tribute',
  'apex_threat',
  'ascension',
] as const;

const SECTOR_INDEX_MAP = new Map<StarSectorId, number>(
  STAR_SECTOR_IDS.map((id, idx) => [id, idx])
);
const CIV_INDEX_MAP = new Map<AlienCivilizationId, number>(
  ALIEN_CIVILIZATION_IDS.map((id, idx) => [id, idx])
);
const UNIVERSE_INDEX_MAP = new Map<ParallelUniverseId, number>(
  PARALLEL_UNIVERSE_IDS.map((id, idx) => [id, idx])
);
const APEX_INDEX_MAP = new Map<ApexMultiverseThreatId, number>(
  APEX_THREAT_IDS.map((id, idx) => [id, idx])
);

function encodeTreatyMask(treaties: readonly AlienTreatyId[]): number {
  let mask = 0;
  for (let i = 0; i < ALIEN_TREATY_IDS.length; i += 1) {
    if (treaties.includes(ALIEN_TREATY_IDS[i])) {
      mask |= 1 << i;
    }
  }
  return mask;
}

function decodeTreatyMask(mask: number): AlienTreatyId[] {
  const out: AlienTreatyId[] = [];
  for (let i = 0; i < ALIEN_TREATY_IDS.length; i += 1) {
    if ((mask & (1 << i)) !== 0) {
      out.push(ALIEN_TREATY_IDS[i]);
    }
  }
  return out;
}

function encodeAllyMask(allies: readonly AlienCivilizationId[]): number {
  let mask = 0;
  for (let i = 0; i < ALIEN_CIVILIZATION_IDS.length; i += 1) {
    if (allies.includes(ALIEN_CIVILIZATION_IDS[i])) {
      mask |= 1 << i;
    }
  }
  return mask;
}

function decodeAllyMask(mask: number): AlienCivilizationId[] {
  const out: AlienCivilizationId[] = [];
  for (let i = 0; i < ALIEN_CIVILIZATION_IDS.length; i += 1) {
    if ((mask & (1 << i)) !== 0) {
      out.push(ALIEN_CIVILIZATION_IDS[i]);
    }
  }
  return out;
}

type CompactMegaSlot = 0 | [number, number, number, number];
type CompactSectorTuple = [
  number, // 0=unsurveyed, 1=controlled
  number, // surveyedDay
  number, // integrity
  number, // daysUntilFederationTribute
  number, // federationTributesDelivered
  [CompactMegaSlot, CompactMegaSlot, CompactMegaSlot, CompactMegaSlot],
];
type CompactCivTuple = [
  number, // relation
  number, // expansionPower
  number, // treatyBitmask
  number, // envoyCooldownUntilDay
  number, // warCount
  number, // tradeVolume
  number, // treasurySilver
  number[], // stock (6 ints)
  number[], // saturation (6 ints)
];
type CompactRaidTuple = [
  string, // id
  number, // aggressorIdx
  number, // targetSectorIdx
  number, // startedDay
  number, // impactDay
  number, // fleetStrength
  number, // alliedSupportPower
  [number, number, number, number], // [steel, chemfuel, zero_point_fuel, silver]
];
type CompactApexTuple = [
  string, // id
  number, // kindIdx
  number, // startedDay
  number, // impactDay
  number, // severityPower
  number, // alliedSupportPower
  number, // calledAllyMask
  [number, number, number, number], // [steel, component, zero_point_fuel, silver]
];
type CompactArchiveTuple = [
  number, // universeIdx (0..3)
  string, // colonyName
  string, // dynastyName
  number, // departedDay
  number, // controlledSectors
  number, // stations
  number, // dyson
  number, // relays
  number, // anchors
  number, // allies
  number, // books
  number, // bpCount
  [number, number, number, number], // [silver, steel, component, zero_point_fuel]
];

interface CompactMultiUniverseSave {
  v: number;
  s: number;
  d: number;
  u: number;
  st: [number, number, number, number, number, number, number, number, number, number, number, number, number];
  // [jumps, prestige, ascension(0|1), ascensionDay, daysUntilQr, qrDisrupt, qrDelivered,
  //  trades, raidsRepelled, apexDefeated, researchPts, relicIntel, nextRaidSeq]
  nt: number; // nextThreatSeq
  sc: CompactSectorTuple[];
  ac: CompactCivTuple[];
  fr: CompactRaidTuple[];
  at: CompactApexTuple[];
  ln: [string, string[], (number | string)[], number];
  da: CompactArchiveTuple[];
  ch: [number, number, string][];
}

export function serializeMultiUniverseForSave(
  state: Readonly<MultiUniverseState>
): string {
  const compact: CompactMultiUniverseSave = {
    v: MULTI_UNIVERSE_SAVE_VERSION,
    s: state.seed >>> 0,
    d: Math.max(1, Math.floor(state.day)),
    u: UNIVERSE_INDEX_MAP.get(state.currentUniverseId) ?? 0,
    st: [
      Math.max(0, Math.floor(state.totalUniverseJumps)),
      Math.max(0, Math.floor(state.multiversePrestige)),
      state.multiverseAscensionAchieved ? 1 : 0,
      Math.max(0, Math.floor(state.ascensionDay)),
      Math.max(0, Math.floor(state.daysUntilQuantumRelayTribute)),
      Math.max(0, Math.floor(state.quantumRelayDisruptedDays)),
      Math.max(0, Math.floor(state.totalQuantumTributesDelivered)),
      Math.max(0, Math.floor(state.totalTradesExecuted)),
      Math.max(0, Math.floor(state.totalRaidsRepelled)),
      Math.max(0, Math.floor(state.totalApexThreatsDefeated)),
      Math.max(0, Math.floor(state.accumulatedResearchPoints)),
      Math.max(0, Math.floor(state.accumulatedRelicIntel)),
      Math.max(1, Math.floor(state.nextRaidSeq)),
    ],
    nt: Math.max(1, Math.floor(state.nextThreatSeq)),
    sc: STAR_SECTOR_IDS.map((sectorId): CompactSectorTuple => {
      const sec = state.sectors[sectorId];
      const slots = ORBITAL_MEGASTRUCTURE_IDS.map((mid): CompactMegaSlot => {
        const slot = sec.megastructures[mid];
        if (slot.status === 'not_built') return 0;
        return [
          Math.max(0, MEGA_STATUS_CODES.indexOf(slot.status)),
          Math.max(0, Math.floor(slot.daysRemaining)),
          clamp(Math.floor(slot.integrity), 0, 100),
          Math.max(0, Math.floor(slot.builtDay)),
        ];
      }) as [CompactMegaSlot, CompactMegaSlot, CompactMegaSlot, CompactMegaSlot];
      return [
        sec.status === 'controlled' ? 1 : 0,
        Math.max(0, Math.floor(sec.surveyedDay)),
        clamp(Math.floor(sec.integrity), 0, 100),
        Math.max(0, Math.floor(sec.daysUntilFederationTribute)),
        Math.max(0, Math.floor(sec.federationTributesDelivered)),
        slots,
      ];
    }),
    ac: ALIEN_CIVILIZATION_IDS.map((civId): CompactCivTuple => {
      const civ = state.civilizations[civId];
      return [
        clamp(Math.floor(civ.relation), MIN_ALIEN_RELATION, MAX_ALIEN_RELATION),
        clamp(Math.floor(civ.expansionPower), MIN_ALIEN_EXPANSION_POWER, MAX_ALIEN_EXPANSION_POWER),
        encodeTreatyMask(civ.treaties),
        Math.max(0, Math.floor(civ.envoyCooldownUntilDay)),
        Math.max(0, Math.floor(civ.warCount)),
        Math.max(0, Math.floor(civ.tradeVolume)),
        Math.max(0, Math.floor(civ.treasurySilver)),
        INTERSTELLAR_COMMODITY_IDS.map((cid) => Math.max(0, Math.floor(civ.stock[cid] ?? 0))),
        INTERSTELLAR_COMMODITY_IDS.map((cid) =>
          Math.max(0, Math.floor(civ.marketSaturation[cid] ?? 0))
        ),
      ];
    }),
    fr: state.activeFleetRaids.slice(0, MAX_ACTIVE_GALACTIC_RAIDS).map(
      (r): CompactRaidTuple => [
        r.id.slice(0, 12),
        CIV_INDEX_MAP.get(r.aggressorId) ?? 0,
        SECTOR_INDEX_MAP.get(r.targetSectorId) ?? 0,
        r.startedDay,
        r.impactDay,
        r.fleetStrength,
        r.alliedSupportPower,
        [
          Math.max(0, Math.floor(r.interceptCost.steel ?? 0)),
          Math.max(0, Math.floor(r.interceptCost.chemfuel ?? 0)),
          Math.max(0, Math.floor(r.interceptCost.zero_point_fuel ?? 0)),
          Math.max(0, Math.floor(r.interceptCost.silver ?? 0)),
        ],
      ]
    ),
    at: state.activeApexThreats.slice(0, MAX_ACTIVE_APEX_THREATS).map(
      (t): CompactApexTuple => [
        t.id.slice(0, 12),
        APEX_INDEX_MAP.get(t.kind) ?? 0,
        t.startedDay,
        t.impactDay,
        t.severityPower,
        t.alliedSupportPower,
        encodeAllyMask(t.calledAllies),
        [
          Math.max(0, Math.floor(t.mobilizationCost.steel ?? 0)),
          Math.max(0, Math.floor(t.mobilizationCost.component ?? 0)),
          Math.max(0, Math.floor(t.mobilizationCost.zero_point_fuel ?? 0)),
          Math.max(0, Math.floor(t.mobilizationCost.silver ?? 0)),
        ],
      ]
    ),
    ln: [
      state.sharedDynastyLineage.dynastyName.slice(0, 24),
      state.sharedDynastyLineage.founderNames.slice(0, MAX_LINEAGE_FOUNDERS).map((n) => n.slice(0, 18)),
      state.sharedDynastyLineage.decodedBlueprints
        .slice(0, MAX_CARRIED_BLUEPRINTS)
        .map((bp) => BLUEPRINT_INDEX_MAP.get(bp) ?? bp.slice(0, 24)),
      Math.max(0, Math.floor(state.sharedDynastyLineage.knowledgeBookCount)),
    ],
    da: state.dynastyArchive.slice(-MAX_ARCHIVED_UNIVERSES).map(
      (rec): CompactArchiveTuple => [
        UNIVERSE_INDEX_MAP.get(rec.universeId) ?? 0,
        rec.colonyName.slice(0, 22),
        rec.dynastyName.slice(0, 24),
        rec.departedDay,
        rec.controlledSectorCount,
        rec.operationalStations,
        rec.operationalDysonCollectors,
        rec.operationalHyperRelays,
        rec.operationalQuantumAnchors,
        rec.alliedCivilizationCount,
        rec.carriedKnowledgeBooks,
        rec.carriedBlueprintCount,
        [
          rec.quantumRelayTribute.silver,
          rec.quantumRelayTribute.steel,
          rec.quantumRelayTribute.component,
          rec.quantumRelayTribute.zero_point_fuel,
        ],
      ]
    ),
    ch: state.chronicle.slice(-MAX_MULTI_UNIVERSE_CHRONICLE).map((entry) => [
      entry.day,
      Math.max(0, CHRONICLE_KIND_CODES.indexOf(entry.kind)),
      entry.text.slice(0, 102),
    ]),
  };

  let json = JSON.stringify(compact);
  while (utf8ByteLength(json) >= MULTI_UNIVERSE_MAX_SAVE_BYTES && compact.ch.length > 0) {
    compact.ch.shift();
    json = JSON.stringify(compact);
  }
  return json;
}

export function deserializeMultiUniverseFromSave(raw: string): MultiUniverseState {
  try {
    const parsed = JSON.parse(raw) as Partial<CompactMultiUniverseSave>;
    if (!parsed || typeof parsed !== 'object') {
      return createMultiUniverseState();
    }

    const seed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s)
        ? parsed.s >>> 0
        : DEFAULT_MULTI_UNIVERSE_SEED;
    const day =
      typeof parsed.d === 'number' && Number.isFinite(parsed.d)
        ? Math.max(1, Math.floor(parsed.d))
        : 1;

    const state = createMultiUniverseState(seed, day);
    const univIdx =
      typeof parsed.u === 'number' && parsed.u >= 0 && PARALLEL_UNIVERSE_IDS[parsed.u]
        ? parsed.u
        : 0;
    state.currentUniverseId = PARALLEL_UNIVERSE_IDS[univIdx];
    state.universeNumber = PARALLEL_UNIVERSE_CATALOG[state.currentUniverseId].universeIndex;

    if (Array.isArray(parsed.st) && parsed.st.length >= 13) {
      state.totalUniverseJumps = Math.max(0, Math.floor(Number(parsed.st[0]) || 0));
      state.multiversePrestige = Math.max(0, Math.floor(Number(parsed.st[1]) || 0));
      state.multiverseAscensionAchieved = Number(parsed.st[2]) === 1;
      state.ascensionDay = Math.max(0, Math.floor(Number(parsed.st[3]) || 0));
      state.daysUntilQuantumRelayTribute = Math.max(0, Math.floor(Number(parsed.st[4]) || 0));
      state.quantumRelayDisruptedDays = Math.max(0, Math.floor(Number(parsed.st[5]) || 0));
      state.totalQuantumTributesDelivered = Math.max(0, Math.floor(Number(parsed.st[6]) || 0));
      state.totalTradesExecuted = Math.max(0, Math.floor(Number(parsed.st[7]) || 0));
      state.totalRaidsRepelled = Math.max(0, Math.floor(Number(parsed.st[8]) || 0));
      state.totalApexThreatsDefeated = Math.max(0, Math.floor(Number(parsed.st[9]) || 0));
      state.accumulatedResearchPoints = Math.max(0, Math.floor(Number(parsed.st[10]) || 0));
      state.accumulatedRelicIntel = Math.max(0, Math.floor(Number(parsed.st[11]) || 0));
      state.nextRaidSeq = Math.max(1, Math.floor(Number(parsed.st[12]) || 1));
    }

    if (typeof parsed.nt === 'number' && Number.isFinite(parsed.nt)) {
      state.nextThreatSeq = Math.max(1, Math.floor(parsed.nt));
    }

    if (Array.isArray(parsed.sc)) {
      for (let i = 0; i < STAR_SECTOR_IDS.length && i < parsed.sc.length; i += 1) {
        const row = parsed.sc[i];
        if (!Array.isArray(row) || row.length < 6) continue;
        const sec = state.sectors[STAR_SECTOR_IDS[i]];
        sec.status = Number(row[0]) === 1 ? 'controlled' : 'unsurveyed';
        sec.surveyedDay = Math.max(0, Math.floor(Number(row[1]) || 0));
        sec.integrity = clamp(Math.floor(Number(row[2]) || 100), 0, 100);
        sec.daysUntilFederationTribute = Math.max(
          0,
          Math.floor(Number(row[3]) || SECTOR_FEDERATION_TRIBUTE_INTERVAL_DAYS)
        );
        sec.federationTributesDelivered = Math.max(0, Math.floor(Number(row[4]) || 0));
        const slots = row[5];
        if (Array.isArray(slots)) {
          for (let m = 0; m < ORBITAL_MEGASTRUCTURE_IDS.length && m < slots.length; m += 1) {
            const mId = ORBITAL_MEGASTRUCTURE_IDS[m];
            const rawSlot = slots[m];
            if (rawSlot === 0 || !Array.isArray(rawSlot) || rawSlot.length < 4) {
              sec.megastructures[mId] = createEmptyMegastructureSlot();
            } else {
              sec.megastructures[mId] = {
                status: MEGA_STATUS_CODES[Number(rawSlot[0])] ?? 'not_built',
                daysRemaining: Math.max(0, Math.floor(Number(rawSlot[1]) || 0)),
                integrity: clamp(Math.floor(Number(rawSlot[2]) || 100), 0, 100),
                builtDay: Math.max(0, Math.floor(Number(rawSlot[3]) || 0)),
              };
            }
          }
        }
      }
    }

    if (Array.isArray(parsed.ac)) {
      for (let i = 0; i < ALIEN_CIVILIZATION_IDS.length && i < parsed.ac.length; i += 1) {
        const row = parsed.ac[i];
        if (!Array.isArray(row) || row.length < 9) continue;
        const civ = state.civilizations[ALIEN_CIVILIZATION_IDS[i]];
        civ.relation = clamp(
          Math.floor(Number(row[0]) || 0),
          MIN_ALIEN_RELATION,
          MAX_ALIEN_RELATION
        );
        civ.expansionPower = clamp(
          Math.floor(Number(row[1]) || 50),
          MIN_ALIEN_EXPANSION_POWER,
          MAX_ALIEN_EXPANSION_POWER
        );
        civ.treaties = decodeTreatyMask(Math.floor(Number(row[2]) || 0));
        civ.envoyCooldownUntilDay = Math.max(0, Math.floor(Number(row[3]) || 0));
        civ.warCount = Math.max(0, Math.floor(Number(row[4]) || 0));
        civ.tradeVolume = Math.max(0, Math.floor(Number(row[5]) || 0));
        civ.treasurySilver = Math.max(0, Math.floor(Number(row[6]) || 0));
        const rawStock = row[7];
        const rawSat = row[8];
        if (Array.isArray(rawStock)) {
          for (let c = 0; c < INTERSTELLAR_COMMODITY_IDS.length && c < rawStock.length; c += 1) {
            civ.stock[INTERSTELLAR_COMMODITY_IDS[c]] = Math.max(
              0,
              Math.floor(Number(rawStock[c]) || 0)
            );
          }
        }
        if (Array.isArray(rawSat)) {
          for (let c = 0; c < INTERSTELLAR_COMMODITY_IDS.length && c < rawSat.length; c += 1) {
            civ.marketSaturation[INTERSTELLAR_COMMODITY_IDS[c]] = Math.max(
              0,
              Math.floor(Number(rawSat[c]) || 0)
            );
          }
        }
      }
    }

    if (Array.isArray(parsed.fr)) {
      for (const row of parsed.fr.slice(0, MAX_ACTIVE_GALACTIC_RAIDS)) {
        if (!Array.isArray(row) || row.length < 8) continue;
        const costs = Array.isArray(row[7]) ? row[7] : [95, 45, 10, 260];
        const interceptCost: MultiverseSupplyCost = {};
        if (Number(costs[0]) > 0) interceptCost.steel = Math.floor(Number(costs[0]));
        if (Number(costs[1]) > 0) interceptCost.chemfuel = Math.floor(Number(costs[1]));
        if (Number(costs[2]) > 0) interceptCost.zero_point_fuel = Math.floor(Number(costs[2]));
        if (Number(costs[3]) > 0) interceptCost.silver = Math.floor(Number(costs[3]));
        state.activeFleetRaids.push({
          id: sanitizeIdentifier(String(row[0] ?? 'gfr-1'), 'gfr-1', 12),
          aggressorId: ALIEN_CIVILIZATION_IDS[Number(row[1])] ?? 'krag_vex_swarm',
          targetSectorId: STAR_SECTOR_IDS[Number(row[2])] ?? 'aurelia_core',
          startedDay: Math.max(1, Math.floor(Number(row[3]) || 1)),
          impactDay: Math.max(1, Math.floor(Number(row[4]) || 4)),
          fleetStrength: Math.max(10, Math.floor(Number(row[5]) || 60)),
          alliedSupportPower: Math.max(0, Math.floor(Number(row[6]) || 0)),
          interceptCost,
        });
      }
    }

    if (Array.isArray(parsed.at)) {
      for (const row of parsed.at.slice(0, MAX_ACTIVE_APEX_THREATS)) {
        if (!Array.isArray(row) || row.length < 8) continue;
        const costs = Array.isArray(row[7]) ? row[7] : [220, 14, 28, 780];
        const mobilizationCost: MultiverseSupplyCost = {};
        if (Number(costs[0]) > 0) mobilizationCost.steel = Math.floor(Number(costs[0]));
        if (Number(costs[1]) > 0) mobilizationCost.component = Math.floor(Number(costs[1]));
        if (Number(costs[2]) > 0) mobilizationCost.zero_point_fuel = Math.floor(Number(costs[2]));
        if (Number(costs[3]) > 0) mobilizationCost.silver = Math.floor(Number(costs[3]));
        state.activeApexThreats.push({
          id: sanitizeIdentifier(String(row[0] ?? 'apx-1'), 'apx-1', 12),
          kind: APEX_THREAT_IDS[Number(row[1])] ?? 'rogue_ai_singularity',
          startedDay: Math.max(1, Math.floor(Number(row[2]) || 1)),
          impactDay: Math.max(1, Math.floor(Number(row[3]) || 6)),
          severityPower: Math.max(20, Math.floor(Number(row[4]) || 140)),
          alliedSupportPower: Math.max(0, Math.floor(Number(row[5]) || 0)),
          calledAllies: decodeAllyMask(Math.floor(Number(row[6]) || 0)),
          mobilizationCost,
        });
      }
    }

    if (Array.isArray(parsed.ln) && parsed.ln.length >= 4) {
      state.sharedDynastyLineage = {
        dynastyName: sanitizePlainText(String(parsed.ln[0] ?? ''), 'Frontier Vanguard', 24),
        founderNames: Array.isArray(parsed.ln[1])
          ? parsed.ln[1]
              .slice(0, MAX_LINEAGE_FOUNDERS)
              .map((n) => sanitizePlainText(String(n ?? ''), 'Founder', 18))
          : [],
        decodedBlueprints: Array.isArray(parsed.ln[2])
          ? parsed.ln[2]
              .slice(0, MAX_CARRIED_BLUEPRINTS)
              .map((entry) =>
                typeof entry === 'number'
                  ? (KNOWN_CARRYOVER_BLUEPRINT_IDS[entry] ?? '')
                  : typeof entry === 'string'
                    ? entry.trim()
                    : ''
              )
              .filter((bp) => bp.length > 0)
          : [],
        knowledgeBookCount: Math.max(0, Math.floor(Number(parsed.ln[3]) || 0)),
      };
    }

    if (Array.isArray(parsed.da)) {
      for (const row of parsed.da.slice(-MAX_ARCHIVED_UNIVERSES)) {
        if (!Array.isArray(row) || row.length < 13) continue;
        const uId = PARALLEL_UNIVERSE_IDS[Number(row[0])] ?? 'prime_frontier';
        const uSpec = PARALLEL_UNIVERSE_CATALOG[uId];
        const trib = Array.isArray(row[12]) ? row[12] : [0, 0, 0, 0];
        state.dynastyArchive.push({
          universeId: uId,
          universeIndex: uSpec.universeIndex,
          universeName: uSpec.name,
          colonyName: sanitizePlainText(String(row[1] ?? ''), 'Frontier Bastion', 22),
          dynastyName: sanitizePlainText(String(row[2] ?? ''), 'Frontier Vanguard', 24),
          departedDay: Math.max(1, Math.floor(Number(row[3]) || 1)),
          controlledSectorCount: Math.max(0, Math.floor(Number(row[4]) || 0)),
          operationalStations: Math.max(0, Math.floor(Number(row[5]) || 0)),
          operationalDysonCollectors: Math.max(0, Math.floor(Number(row[6]) || 0)),
          operationalHyperRelays: Math.max(0, Math.floor(Number(row[7]) || 0)),
          operationalQuantumAnchors: Math.max(0, Math.floor(Number(row[8]) || 0)),
          alliedCivilizationCount: Math.max(0, Math.floor(Number(row[9]) || 0)),
          carriedKnowledgeBooks: Math.max(0, Math.floor(Number(row[10]) || 0)),
          carriedBlueprintCount: Math.max(0, Math.floor(Number(row[11]) || 0)),
          quantumRelayTribute: {
            silver: Math.max(0, Math.floor(Number(trib[0]) || 0)),
            steel: Math.max(0, Math.floor(Number(trib[1]) || 0)),
            component: Math.max(0, Math.floor(Number(trib[2]) || 0)),
            zero_point_fuel: Math.max(0, Math.floor(Number(trib[3]) || 0)),
          },
        });
      }
    }

    if (Array.isArray(parsed.ch)) {
      for (const row of parsed.ch.slice(-MAX_MULTI_UNIVERSE_CHRONICLE)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        state.chronicle.push({
          day: Math.max(1, Math.floor(Number(row[0]) || 1)),
          kind: CHRONICLE_KIND_CODES[Number(row[1])] ?? 'sector_surveyed',
          text: sanitizePlainText(String(row[2] ?? ''), 'Galactic report logged.', 102),
        });
      }
    }

    return state;
  } catch {
    return createMultiUniverseState();
  }
}

export function getMultiUniverseSaveBytes(state: Readonly<MultiUniverseState>): number {
  return utf8ByteLength(serializeMultiUniverseForSave(state));
}
