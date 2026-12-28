/**
 * RimFront Wave 36 — Non-Repetitive RimWorld Dynamic Threat & Disaster Director
 *
 * Standalone, 100% deterministic (zero non-deterministic RNG), zero-enemy-nerf,
 * save-compact (< 4 KB JSON) storytelling threat engine.
 *
 * Covers six escalating threat categories across all colony eras and biomes:
 *  1. wildlife_manhunter       — Biome-matched packs (Wolf, Boar, Cougar, Polar Bear, Fleshwolf)
 *  2. natural_disaster         — Toxic Fallout, Volcanic Winter, Flash Wildfire, Seismic Tremor,
 *                                Frontier Pox, Crop Blight, Eclipse
 *  3. outlaw_gang              — Frontier bandit scouts, arson crews, smash-and-grab looters
 *  4. viking_longship          — Nordic/River Viking raiders arriving by longship (longship_landing)
 *  5. kingdom_army             — Rival Feudal Kingdom expeditionary siege force + tributary ultimatum
 *  6. hightech_spacer_or_mech  — Spacer Mercenary Drop-Pod strikes (drop_pod) & Rogue Mechanoid Clusters
 */

import type { BiomeType, DifficultyType, DirectorId, SeasonType } from '../types';

// ---------------------------------------------------------------------------
// 1. Core Threat Taxonomy & Constants
// ---------------------------------------------------------------------------

export type ThreatCategory =
  | 'wildlife_manhunter'
  | 'natural_disaster'
  | 'outlaw_gang'
  | 'viking_longship'
  | 'kingdom_army'
  | 'hightech_spacer_or_mech';

export const THREAT_CATEGORIES: readonly ThreatCategory[] = [
  'wildlife_manhunter',
  'natural_disaster',
  'outlaw_gang',
  'viking_longship',
  'kingdom_army',
  'hightech_spacer_or_mech',
] as const;

export type NaturalDisasterKind =
  | 'toxic_fallout'
  | 'volcanic_winter'
  | 'flash_wildfire'
  | 'seismic_tremor'
  | 'frontier_pox'
  | 'crop_blight'
  | 'eclipse';

export const NATURAL_DISASTER_KINDS: readonly NaturalDisasterKind[] = [
  'toxic_fallout',
  'volcanic_winter',
  'flash_wildfire',
  'seismic_tremor',
  'frontier_pox',
  'crop_blight',
  'eclipse',
] as const;

export type WildlifeArchetypeId =
  | 'mad_wolf_pack'
  | 'feral_boar_herd'
  | 'stalking_cougar'
  | 'tundra_polar_bear_pack'
  | 'fleshwolf_swarm';

export type OutlawArchetypeId =
  | 'frontier_bandit_scouts'
  | 'outlaw_arson_crew'
  | 'bandit_smash_and_grab';

export type VikingArchetypeId =
  | 'viking_longship_raiders'
  | 'viking_berserker_flotilla';

export type KingdomArchetypeId =
  | 'kingdom_vanguard_levy'
  | 'kingdom_expeditionary_force';

export type SpacerOrMechArchetypeId =
  | 'spacer_drop_pod_strike'
  | 'rogue_mechanoid_cluster';

export type ThreatArchetypeId =
  | WildlifeArchetypeId
  | NaturalDisasterKind
  | OutlawArchetypeId
  | VikingArchetypeId
  | KingdomArchetypeId
  | SpacerOrMechArchetypeId;

export type ThreatEntryMode =
  | 'land_edge'
  | 'longship_landing'
  | 'drop_pod'
  | 'sapper_breach';

export type ThreatEntryEdge = 'N' | 'S' | 'E' | 'W';

export type ThreatArmorTier =
  | 'none'
  | 'natural_hide'
  | 'leather_scrap'
  | 'chainmail_shield'
  | 'plate_steel'
  | 'recon_power'
  | 'mechanoid_plasteel';

export type ThreatWeaponId =
  | 'fangs_and_claws'
  | 'tusks_charge'
  | 'polar_maul'
  | 'rending_jaws'
  | 'club'
  | 'knife'
  | 'bow'
  | 'pistol'
  | 'smg'
  | 'rifle'
  | 'molotov_torch'
  | 'sapper_pick'
  | 'battle_axe'
  | 'heavy_shield'
  | 'war_horn'
  | 'sword'
  | 'spear'
  | 'heavy_crossbow'
  | 'war_banner'
  | 'battering_ram'
  | 'charge_rifle'
  | 'shield_belt'
  | 'pulse_grenade'
  | 'charge_blaster'
  | 'charge_lance'
  | 'mech_blade'
  | 'emi_dynamo';

export type ThreatWeaponTrait =
  | 'pack_bleed'
  | 'trample_charge'
  | 'apex_maul'
  | 'armor_shatter'
  | 'shield_wall'
  | 'berserker_horn'
  | 'incendiary_fire'
  | 'wall_breacher'
  | 'shield_parry'
  | 'armor_piercing_bolt'
  | 'commander_morale_aura'
  | 'high_ap_energy'
  | 'energy_shield_belt'
  | 'emi_pulse'
  | 'emp_vulnerable';

export type ThreatTacticId =
  | 'pack_flank_rush'
  | 'ambush_stalk'
  | 'environmental_crisis'
  | 'skirmish_and_loot'
  | 'arson_probe'
  | 'sapper_wall_breach'
  | 'berserker_longship_charge'
  | 'disciplined_siege_formation'
  | 'courtyard_drop_pod_assault'
  | 'mechanoid_emi_entrenchment';

export type ThreatObjective =
  | 'hunt_exposed_colonists'
  | 'endure_environment'
  | 'smash_and_grab'
  | 'ignite_perimeter'
  | 'plunder_silver'
  | 'abduct_captives'
  | 'demand_tribute'
  | 'siege_fortifications'
  | 'courtyard_assault'
  | 'emi_disruption';

/**
 * Compatible with Wave 30 deepTechTree eras (`frontier`..`orbital`)
 * plus classic aliases (`neolithic`, `medieval`, `spacer`).
 */
export type ThreatTechEra =
  | 'frontier'
  | 'masonry'
  | 'industrial'
  | 'mechanized'
  | 'cybernetic'
  | 'orbital'
  | 'neolithic'
  | 'medieval'
  | 'spacer';

export const THREAT_DIRECTOR_MAX_SAVE_BYTES = 4096;
export const MAX_RECENT_CATEGORIES = 12;
export const MAX_RECENT_DISASTERS = 6;

const CARDINAL_EDGES: readonly ThreatEntryEdge[] = ['N', 'S', 'E', 'W'] as const;

const ERA_RANK: Record<ThreatTechEra, number> = {
  neolithic: 1,
  frontier: 1,
  masonry: 2,
  medieval: 2,
  industrial: 3,
  mechanized: 4,
  cybernetic: 5,
  spacer: 5,
  orbital: 6,
};

const ERA_ESCALATION_MULT: Record<number, number> = {
  1: 1.0,
  2: 1.15,
  3: 1.32,
  4: 1.5,
  5: 1.7,
  6: 1.92,
};

const ARMOR_TIER_PCT: Record<ThreatArmorTier, number> = {
  none: 0,
  natural_hide: 14,
  leather_scrap: 18,
  chainmail_shield: 36,
  plate_steel: 52,
  recon_power: 62,
  mechanoid_plasteel: 72,
};

const DIFFICULTY_THREAT_MULT: Record<DifficultyType, number> = {
  chill: 0.85,
  classic: 1.0,
  merciless: 1.35,
};

const DIRECTOR_THREAT_MULT: Record<DirectorId, number> = {
  vera: 0.9,
  kestrel: 1.0,
  zero_signal: 1.2,
};

// ---------------------------------------------------------------------------
// 2. State, Context, Disaster & Encounter Interfaces
// ---------------------------------------------------------------------------

export interface ActiveDisaster {
  kind: NaturalDisasterKind;
  label: string;
  startedDay: number;
  durationDays: number; // 1..4 game days
  remainingDays: number; // 0..4 game days
  severity: number; // 0.6..1.5
  chronicleHeadline: string;
  counterplayHint: string;
}

export interface ActiveDisasterModifiers {
  active: boolean;
  kind: NaturalDisasterKind | null;
  temperatureDeltaC: number;
  solarMultiplier: number; // 0..1 (0 for eclipse, 0.55 for volcanic winter)
  outdoorToxicBuildupPerDay: number; // >0 for toxic fallout, 0 otherwise
  indoorToxicBuildupPerDay: number; // always 0 (blocked indoors)
  blockedIndoors: boolean;
  cropBlightRisk: number; // 0..1
  cropGrowthMultiplier: number; // 0..1
  fireIgnitionRisk: number; // 0..1
  fireSpreadMultiplier: number; // >= 1
  timberWallDamagePct: number; // 0..1
  stoneWallDamagePct: number; // 0..1
  steelWallDamagePct: number; // 0..1
  outbreakInfectionRisk: number; // 0..1
  medicineRequiredPerPatient: number;
  remainingDays: number;
}

export interface ThreatDirectorState {
  recentCategories: ThreatCategory[];
  activeDisaster: ActiveDisaster | null;
  threatEscalationPoints: number;
  vikingRaidCount: number;
  kingdomInvasionCount: number;
  spacerRaidCount: number;
  // Compact auxiliary tracking (kept strictly bounded for < 4 KB serialization)
  recentDisasters?: NaturalDisasterKind[];
  totalThreatsDispatched?: number;
  lastThreatDay?: number;
  lastEntryEdge?: ThreatEntryEdge;
  spacerDropPodCount?: number;
  mechanoidClusterCount?: number;
}

export interface ThreatNeighborContext {
  factionId: string;
  factionName: string;
  archetype:
    | 'viking_clan'
    | 'feudal_kingdom'
    | 'outlaw_syndicate'
    | 'spacer_enclave'
    | 'mechanoid_hive';
  relation: number; // -100..100
  atWar?: boolean;
  rulerName?: string;
  strength?: number; // 1..10
}

export interface ThreatDirectorContext {
  day: number;
  colonyWealth: number;
  colonistCount: number;
  techEra: ThreatTechEra;
  biome: BiomeType;
  season?: SeasonType;
  difficulty?: DifficultyType;
  directorId?: DirectorId;
  /** True when map has a navigable river or coastal water edge (defaults to true). */
  hasRiverOrCoast?: boolean;
  /** True when colony has enclosed walls, prompting sappers or siege breachers. */
  hasWalledPerimeter?: boolean;
  /** Optional count/score of colony defensive emplacements (turrets + traps). */
  colonyDefenseScore?: number;
  /** Living world neighboring clans, kingdoms, syndicates, enclaves, or mech hives. */
  neighbors?: readonly ThreatNeighborContext[];
}

export interface ThreatUnitSpec {
  role: string;
  weapon: ThreatWeaponId;
  secondaryGear?: ThreatWeaponId;
  armorTier: ThreatArmorTier;
  armorPct: number;
  maxHp: number;
  damageMultiplier: number;
  traits: readonly ThreatWeaponTrait[];
}

export interface TributaryDemand {
  factionId: string;
  factionName: string;
  rulerName: string;
  silverAmount: number;
  deadlineHours: number;
  canNegotiate: boolean;
  ifRefused: 'siege_assault';
  demandText: string;
}

export interface EmiPulseSpec {
  active: boolean;
  radiusTiles: number;
  disablesTurretsUntilDestroyed: boolean;
  empStunVulnerabilitySec: number;
}

export interface ThreatEncounterSpec {
  id: string;
  category: ThreatCategory;
  categoryLabel: string;
  archetype: ThreatArchetypeId;
  archetypeLabel: string;
  factionId: string;
  factionName: string;
  entryMode: ThreatEntryMode;
  entryEdge: ThreatEntryEdge;
  unitCount: number;
  weapons: readonly ThreatWeaponId[];
  weaponTraits: readonly ThreatWeaponTrait[];
  armorTier: ThreatArmorTier;
  armorRatingPct: number;
  tactic: ThreatTacticId;
  tacticLabel: string;
  objectives: readonly ThreatObjective[];
  threatPoints: number;
  powerRating: number;
  isEnvironmental: boolean;
  squadRoster: readonly ThreatUnitSpec[];
  tributaryDemand: TributaryDemand | null;
  emiPulse: EmiPulseSpec | null;
  disaster: ActiveDisaster | null;
  disasterModifiers: ActiveDisasterModifiers | null;
  chronicleHeadline: string;
  counterplayHint: string;
}

export interface DynamicThreatSelectionResult {
  state: ThreatDirectorState;
  category: ThreatCategory;
  encounter: ThreatEncounterSpec;
  selectionReason: string;
  avoidedCategories: readonly ThreatCategory[];
}

export interface StepActiveDisasterResult {
  state: ThreatDirectorState;
  activeDisaster: ActiveDisaster | null;
  expiredDisaster: ActiveDisaster | null;
  modifiers: ActiveDisasterModifiers;
}

export interface GenerateEncounterOptions {
  forcedDisasterKind?: NaturalDisasterKind;
  forcedWildlifeArchetype?: WildlifeArchetypeId;
  forcedSpacerOrMechVariant?: SpacerOrMechArchetypeId;
  forcedEntryEdge?: ThreatEntryEdge;
}

export interface ThreatDirectorSummary {
  totalThreatsDispatched: number;
  threatEscalationPoints: number;
  activeDisasterLabel: string | null;
  activeDisasterRemainingDays: number;
  lastCategoryLabel: string | null;
  vikingRaidCount: number;
  kingdomInvasionCount: number;
  spacerRaidCount: number;
  serializedBytes: number;
}

// ---------------------------------------------------------------------------
// 3. Deterministic Hashing & PRNG (Zero Non-Deterministic Calls)
// ---------------------------------------------------------------------------

function normalizeSeed(seed: number): number {
  const safe = Number.isFinite(seed) ? Math.trunc(seed) : 1337;
  return (safe ^ 0x9e3779b9) >>> 0;
}

/** Pure splitmix32 hash producing a deterministic unsigned 32-bit integer. */
export function hashThreatSeed(seed: number, salt: number): number {
  let z = (normalizeSeed(seed) + Math.imul(Math.trunc(salt) | 0, 0x9e3779b9)) >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return (z ^ (z >>> 16)) >>> 0;
}

/** Deterministic float in [0, 1). */
export function deterministicUnit(seed: number, salt: number): number {
  return hashThreatSeed(seed, salt) / 4294967296;
}

/** Deterministic integer in [min, max] inclusive. */
export function deterministicInt(seed: number, salt: number, min: number, max: number): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  if (lo === hi) return lo;
  const span = hi - lo + 1;
  return lo + (hashThreatSeed(seed, salt) % span);
}

function deterministicPick<T>(items: readonly T[], seed: number, salt: number): T {
  const idx = hashThreatSeed(seed, salt) % items.length;
  return items[idx];
}

function deterministicWeightedPick<T>(
  entries: ReadonlyArray<{ item: T; weight: number }>,
  seed: number,
  salt: number
): T {
  let total = 0;
  for (const e of entries) {
    if (e.weight > 0 && Number.isFinite(e.weight)) {
      total += e.weight;
    }
  }
  if (total <= 0) {
    return entries[0].item;
  }
  const target = deterministicUnit(seed, salt) * total;
  let running = 0;
  for (const e of entries) {
    if (e.weight <= 0 || !Number.isFinite(e.weight)) continue;
    running += e.weight;
    if (target < running) {
      return e.item;
    }
  }
  return entries[entries.length - 1].item;
}

function round3(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1000) / 1000;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function getEraRank(era: ThreatTechEra): number {
  return ERA_RANK[era] ?? 1;
}

// ---------------------------------------------------------------------------
// 4. Static Catalogs: Wildlife, Natural Disasters & Labels
// ---------------------------------------------------------------------------

export interface WildlifeArchetypeDef {
  readonly id: WildlifeArchetypeId;
  readonly label: string;
  readonly biomes: readonly BiomeType[];
  readonly minDay: number;
  readonly baseHp: number;
  readonly armorTier: ThreatArmorTier;
  readonly damageMultiplier: number;
  readonly weapon: ThreatWeaponId;
  readonly traits: readonly ThreatWeaponTrait[];
  readonly tactic: ThreatTacticId;
  readonly unitCostPoints: number;
  readonly minCount: number;
  readonly maxCount: number;
  readonly headlineTemplate: string;
  readonly counterplayHint: string;
}

export const WILDLIFE_ARCHETYPES: Record<WildlifeArchetypeId, WildlifeArchetypeDef> = {
  mad_wolf_pack: {
    id: 'mad_wolf_pack',
    label: 'Mad Wolf Pack',
    biomes: ['temperate', 'tundra'],
    minDay: 1,
    baseHp: 95,
    armorTier: 'natural_hide',
    damageMultiplier: 1.05,
    weapon: 'fangs_and_claws',
    traits: ['pack_bleed'],
    tactic: 'pack_flank_rush',
    unitCostPoints: 58,
    minCount: 2,
    maxCount: 10,
    headlineTemplate: 'A snarling Mad Wolf Pack lunges out of the wilderness toward the outer yards!',
    counterplayHint: 'Pull gatherers behind closed doors and hold a choke point with melee blockers and ranged cover.',
  },
  feral_boar_herd: {
    id: 'feral_boar_herd',
    label: 'Feral Boar Herd',
    biomes: ['temperate'],
    minDay: 1,
    baseHp: 115,
    armorTier: 'natural_hide',
    damageMultiplier: 1.1,
    weapon: 'tusks_charge',
    traits: ['trample_charge'],
    tactic: 'pack_flank_rush',
    unitCostPoints: 64,
    minCount: 2,
    maxCount: 9,
    headlineTemplate: 'A stampeding Feral Boar Herd crashes through the treeline straight for the crop fields!',
    counterplayHint: 'Fence farm plots, funnel the herd onto spike traps, and focus fire before tusks splinter wooden doors.',
  },
  stalking_cougar: {
    id: 'stalking_cougar',
    label: 'Stalking Cougar',
    biomes: ['temperate', 'desert'],
    minDay: 1,
    baseHp: 120,
    armorTier: 'natural_hide',
    damageMultiplier: 1.25,
    weapon: 'fangs_and_claws',
    traits: ['pack_bleed'],
    tactic: 'ambush_stalk',
    unitCostPoints: 82,
    minCount: 1,
    maxCount: 6,
    headlineTemplate: 'A silent Stalking Cougar circles the perimeter, hunting lone colonists far from shelter!',
    counterplayHint: 'Keep haulers paired up near lantern-lit walls and draft ranged marksmen before it pounces.',
  },
  tundra_polar_bear_pack: {
    id: 'tundra_polar_bear_pack',
    label: 'Tundra Polar Bear Pack',
    biomes: ['tundra'],
    minDay: 2,
    baseHp: 210,
    armorTier: 'natural_hide',
    damageMultiplier: 1.48,
    weapon: 'polar_maul',
    traits: ['apex_maul'],
    tactic: 'pack_flank_rush',
    unitCostPoints: 135,
    minCount: 1,
    maxCount: 6,
    headlineTemplate: 'A massive Tundra Polar Bear Pack charges across the snowdrift with bone-crushing fury!',
    counterplayHint: 'Never duel polar bears in the open; kite behind stone walls, barricades, and sustained gunfire.',
  },
  fleshwolf_swarm: {
    id: 'fleshwolf_swarm',
    label: 'Fleshwolf Swarm',
    biomes: ['desert'],
    minDay: 2,
    baseHp: 110,
    armorTier: 'natural_hide',
    damageMultiplier: 1.28,
    weapon: 'rending_jaws',
    traits: ['pack_bleed'],
    tactic: 'pack_flank_rush',
    unitCostPoints: 66,
    minCount: 3,
    maxCount: 12,
    headlineTemplate: 'A ravenous Fleshwolf Swarm surges across the sun-baked dunes in a relentless pack frenzy!',
    counterplayHint: 'Seal courtyard gates, deploy overlapping fields of fire, and tend bleeding wounds immediately.',
  },
};

export interface NaturalDisasterDef {
  readonly kind: NaturalDisasterKind;
  readonly label: string;
  readonly minDay: number;
  readonly minDurationDays: number;
  readonly maxDurationDays: number;
  readonly temperatureDeltaC: number;
  readonly solarMultiplier: number;
  readonly outdoorToxicBuildupPerDay: number;
  readonly blockedIndoors: boolean;
  readonly cropBlightRisk: number;
  readonly cropGrowthMultiplier: number;
  readonly fireIgnitionRisk: number;
  readonly fireSpreadMultiplier: number;
  readonly timberWallDamagePct: number;
  readonly stoneWallDamagePct: number;
  readonly steelWallDamagePct: number;
  readonly outbreakInfectionRisk: number;
  readonly medicineRequiredPerPatient: number;
  readonly headline: string;
  readonly counterplayHint: string;
}

export const NATURAL_DISASTER_CATALOG: Record<NaturalDisasterKind, NaturalDisasterDef> = {
  toxic_fallout: {
    kind: 'toxic_fallout',
    label: 'Toxic Fallout',
    minDay: 6,
    minDurationDays: 2,
    maxDurationDays: 4,
    temperatureDeltaC: 0,
    solarMultiplier: 0.78,
    outdoorToxicBuildupPerDay: 38,
    blockedIndoors: true,
    cropBlightRisk: 0.35,
    cropGrowthMultiplier: 0.45,
    fireIgnitionRisk: 0,
    fireSpreadMultiplier: 1.0,
    timberWallDamagePct: 0,
    stoneWallDamagePct: 0,
    steelWallDamagePct: 0,
    outbreakInfectionRisk: 0,
    medicineRequiredPerPatient: 1,
    headline: 'A sickly ash haze blankets the sky — Toxic Fallout poisons all unroofed ground!',
    counterplayHint: 'Keep colonists under solid roofs, build covered walkways, and rely on indoor hydroponics until the ash clears.',
  },
  volcanic_winter: {
    kind: 'volcanic_winter',
    label: 'Volcanic Winter',
    minDay: 6,
    minDurationDays: 2.5,
    maxDurationDays: 4,
    temperatureDeltaC: -10,
    solarMultiplier: 0.55,
    outdoorToxicBuildupPerDay: 0,
    blockedIndoors: false,
    cropBlightRisk: 0.15,
    cropGrowthMultiplier: 0.55,
    fireIgnitionRisk: 0,
    fireSpreadMultiplier: 0.85,
    timberWallDamagePct: 0,
    stoneWallDamagePct: 0,
    steelWallDamagePct: 0,
    outbreakInfectionRisk: 0,
    medicineRequiredPerPatient: 0,
    headline: 'High-altitude volcanic ash dims the sun by 45% and plunges temperatures by 10 degrees Celsius!',
    counterplayHint: 'Power up indoor heaters, issue warm coats, back up solar panels with batteries or fuel, and stretch food reserves.',
  },
  flash_wildfire: {
    kind: 'flash_wildfire',
    label: 'Flash Wildfire',
    minDay: 2,
    minDurationDays: 1,
    maxDurationDays: 2,
    temperatureDeltaC: 4,
    solarMultiplier: 0.85,
    outdoorToxicBuildupPerDay: 0,
    blockedIndoors: false,
    cropBlightRisk: 0.1,
    cropGrowthMultiplier: 0.85,
    fireIgnitionRisk: 0.85,
    fireSpreadMultiplier: 1.65,
    timberWallDamagePct: 0.12,
    stoneWallDamagePct: 0,
    steelWallDamagePct: 0,
    outbreakInfectionRisk: 0,
    medicineRequiredPerPatient: 0,
    headline: 'Dry lightning splits the forest edge, igniting a racing Flash Wildfire toward the timberline!',
    counterplayHint: 'Cut stone firebreaks around wooden structures, trigger firefoam defenses, and beat back edge flames early.',
  },
  seismic_tremor: {
    kind: 'seismic_tremor',
    label: 'Seismic Tremor',
    minDay: 6,
    minDurationDays: 1,
    maxDurationDays: 2,
    temperatureDeltaC: 0,
    solarMultiplier: 1.0,
    outdoorToxicBuildupPerDay: 0,
    blockedIndoors: false,
    cropBlightRisk: 0,
    cropGrowthMultiplier: 1.0,
    fireIgnitionRisk: 0.1,
    fireSpreadMultiplier: 1.0,
    timberWallDamagePct: 0.35,
    stoneWallDamagePct: 0.08,
    steelWallDamagePct: 0.02,
    outbreakInfectionRisk: 0,
    medicineRequiredPerPatient: 0,
    headline: 'A violent Seismic Tremor shakes the bedrock, cracking timber frames and testing colony masonry!',
    counterplayHint: 'Upgrade outer timber walls to stone or steel fortifications and queue builders to mend hairline fractures.',
  },
  frontier_pox: {
    kind: 'frontier_pox',
    label: 'Frontier Pox Outbreak',
    minDay: 6,
    minDurationDays: 2,
    maxDurationDays: 3.5,
    temperatureDeltaC: 0,
    solarMultiplier: 1.0,
    outdoorToxicBuildupPerDay: 0,
    blockedIndoors: false,
    cropBlightRisk: 0,
    cropGrowthMultiplier: 1.0,
    fireIgnitionRisk: 0,
    fireSpreadMultiplier: 1.0,
    timberWallDamagePct: 0,
    stoneWallDamagePct: 0,
    steelWallDamagePct: 0,
    outbreakInfectionRisk: 0.65,
    medicineRequiredPerPatient: 2,
    headline: 'Fever sweeps the bunkhouses as a virulent Frontier Pox outbreak demands urgent medical triage!',
    counterplayHint: 'Assign sick colonists to medical beds for bed rest and keep doctors stocked with fresh medicine.',
  },
  crop_blight: {
    kind: 'crop_blight',
    label: 'Crop Blight',
    minDay: 2,
    minDurationDays: 1,
    maxDurationDays: 2.5,
    temperatureDeltaC: 0,
    solarMultiplier: 1.0,
    outdoorToxicBuildupPerDay: 0,
    blockedIndoors: false,
    cropBlightRisk: 0.75,
    cropGrowthMultiplier: 0.35,
    fireIgnitionRisk: 0,
    fireSpreadMultiplier: 1.0,
    timberWallDamagePct: 0,
    stoneWallDamagePct: 0,
    steelWallDamagePct: 0,
    outbreakInfectionRisk: 0,
    medicineRequiredPerPatient: 0,
    headline: 'Blackened spores sweep across open fields — Crop Blight threatens to ruin all untended harvests!',
    counterplayHint: 'Cut blighted plants immediately to halt contagion, separate field plots, and cook stored rations.',
  },
  eclipse: {
    kind: 'eclipse',
    label: 'Total Eclipse',
    minDay: 1,
    minDurationDays: 1,
    maxDurationDays: 1.5,
    temperatureDeltaC: -3,
    solarMultiplier: 0,
    outdoorToxicBuildupPerDay: 0,
    blockedIndoors: false,
    cropBlightRisk: 0,
    cropGrowthMultiplier: 0.8,
    fireIgnitionRisk: 0,
    fireSpreadMultiplier: 1.0,
    timberWallDamagePct: 0,
    stoneWallDamagePct: 0,
    steelWallDamagePct: 0,
    outbreakInfectionRisk: 0,
    medicineRequiredPerPatient: 0,
    headline: 'A moon slides dead across the noon sun — Total Eclipse cuts solar power to zero midday!',
    counterplayHint: 'Rely on charged battery banks or geothermal/fuel generators so turrets and lamps stay online in the dark.',
  },
};

const CATEGORY_LABELS: Record<ThreatCategory, string> = {
  wildlife_manhunter: 'Manhunter Wildlife Pack',
  natural_disaster: 'Natural Disaster',
  outlaw_gang: 'Frontier Outlaw Gang',
  viking_longship: 'Viking Longship Raiders',
  kingdom_army: 'Rival Kingdom Army',
  hightech_spacer_or_mech: 'High-Tech Spacer / Mechanoid Strike',
};

const ENTRY_MODE_LABELS: Record<ThreatEntryMode, string> = {
  land_edge: 'Frontier Land Approach',
  longship_landing: 'River & Coastal Longship Landing',
  drop_pod: 'Orbital Drop-Pod Strike',
  sapper_breach: 'Sapper & Siege Wall Breach',
};

const TACTIC_LABELS: Record<ThreatTacticId, string> = {
  pack_flank_rush: 'Pack Flank Rush',
  ambush_stalk: 'Perimeter Ambush Stalk',
  environmental_crisis: 'Colony-Wide Environmental Crisis',
  skirmish_and_loot: 'Smash-and-Grab Skirmish',
  arson_probe: 'Perimeter Arson Probe',
  sapper_wall_breach: 'Fortification Sapper Breach',
  berserker_longship_charge: 'Longship Shieldwall & Berserker Charge',
  disciplined_siege_formation: 'Disciplined Banner Siege Formation',
  courtyard_drop_pod_assault: 'Courtyard Drop-Pod Shock Assault',
  mechanoid_emi_entrenchment: 'Mechanoid Cluster & EMI Disruption',
};

const DEFAULT_FACTIONS: Record<
  Exclude<ThreatCategory, 'wildlife_manhunter' | 'natural_disaster'>,
  { factionId: string; factionName: string; rulerName: string }
> = {
  outlaw_gang: {
    factionId: 'redrock_outlaws',
    factionName: 'Redrock Outlaw Syndicate',
    rulerName: 'Vex Ironjaw',
  },
  viking_longship: {
    factionId: 'skaldfjord_vikings',
    factionName: 'Skaldfjord Longship Clan',
    rulerName: 'Jarl Halvar Stormoar',
  },
  kingdom_army: {
    factionId: 'ironmark_kingdom',
    factionName: 'Ironmark Feudal Crown',
    rulerName: 'King Aldric of Ironmark',
  },
  hightech_spacer_or_mech: {
    factionId: 'vanguard_orbital_mercs',
    factionName: 'Vanguard Orbital Syndicate',
    rulerName: 'Commander Nyx Calder',
  },
};

const DEFAULT_MECH_FACTION = {
  factionId: 'obsidian_mech_hive',
  factionName: 'Obsidian Mechanoid Hive',
  rulerName: 'Arch-Node Theta',
};

// ---------------------------------------------------------------------------
// 5. Initial State & Biome Wildlife Helpers
// ---------------------------------------------------------------------------

export function createInitialThreatDirectorState(): ThreatDirectorState {
  return {
    recentCategories: [],
    activeDisaster: null,
    threatEscalationPoints: 0,
    vikingRaidCount: 0,
    kingdomInvasionCount: 0,
    spacerRaidCount: 0,
    recentDisasters: [],
    totalThreatsDispatched: 0,
    lastThreatDay: 0,
    lastEntryEdge: undefined,
    spacerDropPodCount: 0,
    mechanoidClusterCount: 0,
  };
}

export function formatThreatCategoryLabel(category: ThreatCategory): string {
  return CATEGORY_LABELS[category];
}

export function formatEntryModeLabel(entryMode: ThreatEntryMode): string {
  return ENTRY_MODE_LABELS[entryMode];
}

export function getBiomeWildlifePool(biome: BiomeType): readonly WildlifeArchetypeDef[] {
  const list = Object.values(WILDLIFE_ARCHETYPES).filter((w) => w.biomes.includes(biome));
  return list.length > 0 ? list : [WILDLIFE_ARCHETYPES.mad_wolf_pack];
}

// ---------------------------------------------------------------------------
// 6. Escalation Math (Real Wealth / Population / Era Scaling — ZERO Nerfs)
// ---------------------------------------------------------------------------

export function computeThreatEscalationPoints(
  context: ThreatDirectorContext,
  state?: ThreatDirectorState
): number {
  const day = Math.max(1, Number.isFinite(context.day) ? context.day : 1);
  const wealth = Math.max(0, Number.isFinite(context.colonyWealth) ? context.colonyWealth : 0);
  const colonists = Math.max(1, Number.isFinite(context.colonistCount) ? context.colonistCount : 1);
  const eraRank = getEraRank(context.techEra);

  // Piecewise continuous wealth curve: never flatlines, never nerfs late raids.
  let wealthPoints: number;
  if (wealth <= 10_000) {
    wealthPoints = wealth * 0.035;
  } else if (wealth <= 40_000) {
    wealthPoints = 350 + (wealth - 10_000) * 0.025;
  } else {
    wealthPoints = 1100 + (wealth - 40_000) * 0.018;
  }

  // Population points + day progression.
  const popPoints = colonists * 55 + Math.max(0, colonists - 6) * 20;
  const dayPoints = day * 14;

  const eraMult = ERA_ESCALATION_MULT[eraRank] ?? 1.0;
  const diffMult = DIFFICULTY_THREAT_MULT[context.difficulty ?? 'classic'] ?? 1.0;
  const dirMult = DIRECTOR_THREAT_MULT[context.directorId ?? 'kestrel'] ?? 1.0;

  // Veteran escalation bonus from prior major raids (enemies adapt & reinforce, never weaken).
  const priorMajorRaids =
    (state?.vikingRaidCount ?? 0) +
    (state?.kingdomInvasionCount ?? 0) +
    (state?.spacerRaidCount ?? 0);
  const veteranMult = 1 + Math.min(0.4, priorMajorRaids * 0.04);

  // Hostile living-world neighbor pressure adds authentic geopolitical intensity.
  let neighborWarBonus = 1.0;
  if (context.neighbors && context.neighbors.length > 0) {
    const hostileCount = context.neighbors.filter((n) => n.atWar || n.relation <= -25).length;
    neighborWarBonus = 1 + Math.min(0.25, hostileCount * 0.06);
  }

  const rawPoints =
    (popPoints + wealthPoints + dayPoints) *
    eraMult *
    diffMult *
    dirMult *
    veteranMult *
    neighborWarBonus;

  return Math.max(120, Math.round(rawPoints));
}

// ---------------------------------------------------------------------------
// 7. Active Disaster Modifiers & Stepping
// ---------------------------------------------------------------------------

export function getActiveDisasterModifiers(
  activeDisaster: ActiveDisaster | null
): ActiveDisasterModifiers {
  if (!activeDisaster || activeDisaster.remainingDays <= 0) {
    return {
      active: false,
      kind: null,
      temperatureDeltaC: 0,
      solarMultiplier: 1.0,
      outdoorToxicBuildupPerDay: 0,
      indoorToxicBuildupPerDay: 0,
      blockedIndoors: false,
      cropBlightRisk: 0,
      cropGrowthMultiplier: 1.0,
      fireIgnitionRisk: 0,
      fireSpreadMultiplier: 1.0,
      timberWallDamagePct: 0,
      stoneWallDamagePct: 0,
      steelWallDamagePct: 0,
      outbreakInfectionRisk: 0,
      medicineRequiredPerPatient: 0,
      remainingDays: 0,
    };
  }

  const def = NATURAL_DISASTER_CATALOG[activeDisaster.kind];
  return {
    active: true,
    kind: def.kind,
    temperatureDeltaC: def.temperatureDeltaC,
    solarMultiplier: def.solarMultiplier,
    outdoorToxicBuildupPerDay: def.outdoorToxicBuildupPerDay,
    indoorToxicBuildupPerDay: 0, // Strictly blocked under solid roofs!
    blockedIndoors: def.blockedIndoors,
    cropBlightRisk: def.cropBlightRisk,
    cropGrowthMultiplier: def.cropGrowthMultiplier,
    fireIgnitionRisk: def.fireIgnitionRisk,
    fireSpreadMultiplier: def.fireSpreadMultiplier,
    timberWallDamagePct: def.timberWallDamagePct,
    stoneWallDamagePct: def.stoneWallDamagePct,
    steelWallDamagePct: def.steelWallDamagePct,
    outbreakInfectionRisk: def.outbreakInfectionRisk,
    medicineRequiredPerPatient: def.medicineRequiredPerPatient,
    remainingDays: round3(Math.max(0, activeDisaster.remainingDays)),
  };
}

/**
 * Computes deterministic toxic buildup added to a colonist over `dtDays`.
 * Always returns 0 when `isIndoors` is true (solid roof shelter blocks Toxic Fallout).
 */
export function computePawnToxicBuildup(
  activeDisaster: ActiveDisaster | null,
  dtDays: number,
  isIndoors: boolean
): number {
  if (!activeDisaster || activeDisaster.remainingDays <= 0 || dtDays <= 0) return 0;
  const mods = getActiveDisasterModifiers(activeDisaster);
  if (mods.outdoorToxicBuildupPerDay <= 0) return 0;
  if (isIndoors && mods.blockedIndoors) return 0;
  const effectiveDays = Math.min(dtDays, activeDisaster.remainingDays);
  return round3(mods.outdoorToxicBuildupPerDay * effectiveDays);
}

/**
 * Computes structural wall damage from an active Seismic Tremor by material tier.
 * Wood timber suffers heavily while stone masonry & steel walls hold firm.
 */
export function computeSeismicWallDamage(
  activeDisaster: ActiveDisaster | null,
  wallMaterial: 'wood' | 'stone' | 'steel' | 'plasteel',
  maxHp: number
): number {
  if (!activeDisaster || activeDisaster.remainingDays <= 0 || maxHp <= 0) return 0;
  const mods = getActiveDisasterModifiers(activeDisaster);
  const pct =
    wallMaterial === 'wood'
      ? mods.timberWallDamagePct
      : wallMaterial === 'stone'
      ? mods.stoneWallDamagePct
      : wallMaterial === 'steel'
      ? mods.steelWallDamagePct
      : mods.steelWallDamagePct * 0.5;
  if (pct <= 0) return 0;
  return Math.max(1, Math.round(maxHp * pct));
}

/**
 * Pure deterministic countdown for an active natural disaster (1..4 game days).
 * Never mutates the input state.
 */
export function stepActiveDisaster(
  state: ThreatDirectorState,
  dtDays: number
): StepActiveDisasterResult {
  const safeDt = Number.isFinite(dtDays) ? Math.max(0, dtDays) : 0;
  if (!state.activeDisaster) {
    return {
      state: { ...state, recentCategories: [...state.recentCategories] },
      activeDisaster: null,
      expiredDisaster: null,
      modifiers: getActiveDisasterModifiers(null),
    };
  }

  const nextRemaining = round3(state.activeDisaster.remainingDays - safeDt);
  if (nextRemaining <= 0.0005) {
    const expired: ActiveDisaster = {
      ...state.activeDisaster,
      remainingDays: 0,
    };
    const nextState: ThreatDirectorState = {
      ...state,
      recentCategories: [...state.recentCategories],
      recentDisasters: state.recentDisasters ? [...state.recentDisasters] : [],
      activeDisaster: null,
    };
    return {
      state: nextState,
      activeDisaster: null,
      expiredDisaster: expired,
      modifiers: getActiveDisasterModifiers(null),
    };
  }

  const updatedDisaster: ActiveDisaster = {
    ...state.activeDisaster,
    remainingDays: nextRemaining,
  };
  const nextState: ThreatDirectorState = {
    ...state,
    recentCategories: [...state.recentCategories],
    recentDisasters: state.recentDisasters ? [...state.recentDisasters] : [],
    activeDisaster: updatedDisaster,
  };
  return {
    state: nextState,
    activeDisaster: updatedDisaster,
    expiredDisaster: null,
    modifiers: getActiveDisasterModifiers(updatedDisaster),
  };
}

// ---------------------------------------------------------------------------
// 8. Living-World Neighbor Lookup & Era Eligibility
// ---------------------------------------------------------------------------

function findMatchingNeighbor(
  neighbors: readonly ThreatNeighborContext[] | undefined,
  archetype: ThreatNeighborContext['archetype'],
  seed: number,
  salt: number
): ThreatNeighborContext | null {
  if (!neighbors || neighbors.length === 0) return null;
  const matching = neighbors.filter((n) => n.archetype === archetype);
  if (matching.length === 0) return null;
  const hostile = matching.filter((n) => n.atWar || n.relation <= -25);
  const pool = hostile.length > 0 ? hostile : matching;
  return deterministicPick(pool, seed, salt);
}

export function getEligibleThreatCategories(
  context: ThreatDirectorContext,
  _state?: ThreatDirectorState
): ThreatCategory[] {
  const day = Math.max(1, Number.isFinite(context.day) ? context.day : 1);
  const eraRank = getEraRank(context.techEra);
  const hasWater = context.hasRiverOrCoast !== false;

  // Days 1–5 (Early frontier): wildlife, mild disasters, scout outlaws.
  if (day <= 5 && eraRank <= 1) {
    return ['wildlife_manhunter', 'natural_disaster', 'outlaw_gang'];
  }

  const eligible: ThreatCategory[] = [
    'wildlife_manhunter',
    'natural_disaster',
    'outlaw_gang',
  ];

  // Days 6+ (or Masonry era+): Viking Longship Raiders enter along rivers/coasts!
  if ((day >= 6 || eraRank >= 2) && hasWater) {
    eligible.push('viking_longship');
  }

  // Days 12+ (or Industrial era+ or hostile Feudal Kingdom neighbor): Rival Kingdom Armies!
  const hasHostileKingdom = Boolean(
    context.neighbors?.some((n) => n.archetype === 'feudal_kingdom' && (n.atWar || n.relation <= -35))
  );
  if (day >= 12 || eraRank >= 3 || (day >= 8 && hasHostileKingdom)) {
    eligible.push('kingdom_army');
  }

  // Days 18+ (or Mechanized / Cybernetic / Orbital era): High-Tech Spacer Drop-Pods & Mechanoids!
  if (day >= 18 || eraRank >= 4) {
    eligible.push('hightech_spacer_or_mech');
  }

  return eligible;
}

function getCategoryBaseWeight(
  category: ThreatCategory,
  context: ThreatDirectorContext
): number {
  const day = Math.max(1, Number.isFinite(context.day) ? context.day : 1);
  const eraRank = getEraRank(context.techEra);

  let weight: number;
  if (day <= 5 && eraRank <= 1) {
    // Early days: wildlife + mild weather/disaster + scout outlaws
    switch (category) {
      case 'wildlife_manhunter':
        weight = 3.2;
        break;
      case 'natural_disaster':
        weight = 2.6;
        break;
      case 'outlaw_gang':
        weight = 2.4;
        break;
      default:
        weight = 0;
        break;
    }
  } else if (day < 18 && eraRank < 4) {
    // Days 6–17: disasters, Viking longships, outlaw gangs, wildlife, rising kingdoms
    switch (category) {
      case 'viking_longship':
        weight = 3.2;
        break;
      case 'natural_disaster':
        weight = 2.7;
        break;
      case 'outlaw_gang':
        weight = 2.3;
        break;
      case 'wildlife_manhunter':
        weight = 1.9;
        break;
      case 'kingdom_army':
        weight = 2.6;
        break;
      case 'hightech_spacer_or_mech':
        weight = 0.8;
        break;
    }
  } else {
    // Days 18+: Kingdom armies, High-Tech drop-pod spacers & mechanoids, Viking longships, major disasters
    switch (category) {
      case 'hightech_spacer_or_mech':
        weight = 3.6;
        break;
      case 'kingdom_army':
        weight = 3.3;
        break;
      case 'viking_longship':
        weight = 2.6;
        break;
      case 'natural_disaster':
        weight = 2.5;
        break;
      case 'outlaw_gang':
        weight = 1.5;
        break;
      case 'wildlife_manhunter':
        weight = 1.4;
        break;
    }
  }

  // Living-world geopolitical hostilities organically shift threat weights.
  if (context.neighbors && context.neighbors.length > 0) {
    for (const n of context.neighbors) {
      const hostile = n.atWar || n.relation <= -25;
      if (!hostile) continue;
      if (category === 'viking_longship' && n.archetype === 'viking_clan') weight *= 1.35;
      if (category === 'kingdom_army' && n.archetype === 'feudal_kingdom') weight *= 1.4;
      if (category === 'outlaw_gang' && n.archetype === 'outlaw_syndicate') weight *= 1.25;
      if (
        category === 'hightech_spacer_or_mech' &&
        (n.archetype === 'spacer_enclave' || n.archetype === 'mechanoid_hive')
      ) {
        weight *= 1.4;
      }
    }
  }

  return weight;
}

// ---------------------------------------------------------------------------
// 9. Tactical Encounter Spec Generator (`generateThreatEncounterSpec`)
// ---------------------------------------------------------------------------

function pickEntryEdge(
  seed: number,
  salt: number,
  lastEdge?: ThreatEntryEdge,
  forcedEdge?: ThreatEntryEdge
): ThreatEntryEdge {
  if (forcedEdge) return forcedEdge;
  const pool = lastEdge ? CARDINAL_EDGES.filter((e) => e !== lastEdge) : CARDINAL_EDGES;
  return deterministicPick(pool, seed, salt);
}

function selectDisasterKind(
  context: ThreatDirectorContext,
  state: ThreatDirectorState | undefined,
  seed: number,
  forced?: NaturalDisasterKind
): NaturalDisasterKind {
  if (forced) return forced;

  const day = Math.max(1, Number.isFinite(context.day) ? context.day : 1);
  const eraRank = getEraRank(context.techEra);

  const eligible = NATURAL_DISASTER_KINDS.filter((kind) => {
    const def = NATURAL_DISASTER_CATALOG[kind];
    if (day <= 5 && eraRank <= 1) {
      return def.minDay <= 5;
    }
    return day >= def.minDay || eraRank >= 2;
  });

  const recent = state?.recentDisasters ?? [];
  const last1 = recent.length >= 1 ? recent[recent.length - 1] : null;
  const last2 = recent.slice(-2);

  let pool = eligible.filter((k) => !last2.includes(k));
  if (pool.length === 0) {
    pool = eligible.filter((k) => k !== last1);
  }
  if (pool.length === 0) {
    pool = [...eligible];
  }

  const weighted = pool.map((kind) => {
    let weight = 1.0;
    if (kind === 'volcanic_winter' && (context.biome === 'tundra' || context.season === 'winter')) {
      weight *= 1.35;
    }
    if (kind === 'flash_wildfire' && (context.biome === 'desert' || context.season === 'summer')) {
      weight *= 1.35;
    }
    if (kind === 'toxic_fallout' && (day >= 10 || eraRank >= 3)) {
      weight *= 1.25;
    }
    if (kind === 'seismic_tremor' && day >= 8) {
      weight *= 1.15;
    }
    // Drought bonus for unseen disasters
    if (!recent.includes(kind)) {
      weight *= 1.4;
    }
    return { item: kind, weight };
  });

  return deterministicWeightedPick(weighted, seed, 203);
}

function buildWildlifeEncounter(
  context: ThreatDirectorContext,
  threatPoints: number,
  seed: number,
  entryEdge: ThreatEntryEdge,
  encounterId: string,
  forcedArchetype?: WildlifeArchetypeId
): ThreatEncounterSpec {
  const biomePool = getBiomeWildlifePool(context.biome);
  const def =
    forcedArchetype
      ? WILDLIFE_ARCHETYPES[forcedArchetype]
      : deterministicPick(biomePool, seed, 311);

  const rawUnits = Math.round(threatPoints / def.unitCostPoints);
  const unitCount = clamp(rawUnits, def.minCount, def.maxCount);
  const hpScale = 1 + Math.min(0.65, Math.max(0, threatPoints - 350) / 2800);
  const dmgScale = round3(def.damageMultiplier * (1 + Math.min(0.35, Math.max(0, threatPoints - 400) / 4500)));

  const squadRoster: ThreatUnitSpec[] = [];
  for (let i = 0; i < unitCount; i++) {
    const isAlpha = i === 0 && unitCount >= 2;
    squadRoster.push({
      role: isAlpha ? 'Alpha Pack Leader' : 'Manhunter Beast',
      weapon: def.weapon,
      armorTier: def.armorTier,
      armorPct: ARMOR_TIER_PCT[def.armorTier],
      maxHp: Math.round(def.baseHp * hpScale * (isAlpha ? 1.2 : 1.0)),
      damageMultiplier: round3(dmgScale * (isAlpha ? 1.12 : 1.0)),
      traits: def.traits,
    });
  }

  const powerRating = Math.round(
    squadRoster.reduce((acc, u) => acc + u.maxHp * u.damageMultiplier * (1 + u.armorPct / 100), 0)
  );

  return {
    id: encounterId,
    category: 'wildlife_manhunter',
    categoryLabel: CATEGORY_LABELS.wildlife_manhunter,
    archetype: def.id,
    archetypeLabel: def.label,
    factionId: 'frontier_wildlife',
    factionName: 'Wild Frontier Fauna',
    entryMode: 'land_edge',
    entryEdge,
    unitCount,
    weapons: [def.weapon],
    weaponTraits: def.traits,
    armorTier: def.armorTier,
    armorRatingPct: ARMOR_TIER_PCT[def.armorTier],
    tactic: def.tactic,
    tacticLabel: TACTIC_LABELS[def.tactic],
    objectives: ['hunt_exposed_colonists'],
    threatPoints,
    powerRating,
    isEnvironmental: false,
    squadRoster,
    tributaryDemand: null,
    emiPulse: null,
    disaster: null,
    disasterModifiers: null,
    chronicleHeadline: def.headlineTemplate,
    counterplayHint: def.counterplayHint,
  };
}

function buildNaturalDisasterEncounter(
  context: ThreatDirectorContext,
  state: ThreatDirectorState | undefined,
  threatPoints: number,
  seed: number,
  entryEdge: ThreatEntryEdge,
  encounterId: string,
  forcedDisaster?: NaturalDisasterKind
): ThreatEncounterSpec {
  const kind = selectDisasterKind(context, state, seed, forcedDisaster);
  const def = NATURAL_DISASTER_CATALOG[kind];

  // Deterministic duration in [minDurationDays, maxDurationDays] strictly bounded to [1, 4] game days.
  const u = deterministicUnit(seed, 409);
  const durationDays = clamp(
    round3(def.minDurationDays + u * (def.maxDurationDays - def.minDurationDays)),
    1,
    4
  );
  const severity = round3(clamp(0.75 + threatPoints / 2600, 0.75, 1.5));

  const disaster: ActiveDisaster = {
    kind: def.kind,
    label: def.label,
    startedDay: Math.max(1, Math.floor(context.day)),
    durationDays,
    remainingDays: durationDays,
    severity,
    chronicleHeadline: def.headline,
    counterplayHint: def.counterplayHint,
  };

  const modifiers = getActiveDisasterModifiers(disaster);

  return {
    id: encounterId,
    category: 'natural_disaster',
    categoryLabel: CATEGORY_LABELS.natural_disaster,
    archetype: def.kind,
    archetypeLabel: def.label,
    factionId: 'frontier_environment',
    factionName: 'Frontier Elements',
    entryMode: 'land_edge',
    entryEdge,
    unitCount: 0,
    weapons: [],
    weaponTraits: [],
    armorTier: 'none',
    armorRatingPct: 0,
    tactic: 'environmental_crisis',
    tacticLabel: TACTIC_LABELS.environmental_crisis,
    objectives: ['endure_environment'],
    threatPoints,
    powerRating: Math.round(threatPoints * 0.85),
    isEnvironmental: true,
    squadRoster: [],
    tributaryDemand: null,
    emiPulse: null,
    disaster,
    disasterModifiers: modifiers,
    chronicleHeadline: def.headline,
    counterplayHint: def.counterplayHint,
  };
}

function buildOutlawGangEncounter(
  context: ThreatDirectorContext,
  threatPoints: number,
  seed: number,
  entryEdge: ThreatEntryEdge,
  encounterId: string
): ThreatEncounterSpec {
  const day = Math.max(1, context.day);
  const eraRank = getEraRank(context.techEra);
  const neighbor = findMatchingNeighbor(context.neighbors, 'outlaw_syndicate', seed, 503);
  const factionId = neighbor?.factionId ?? DEFAULT_FACTIONS.outlaw_gang.factionId;
  const factionName = neighbor?.factionName ?? DEFAULT_FACTIONS.outlaw_gang.factionName;

  let archetype: OutlawArchetypeId;
  if (day <= 5 && eraRank <= 1) {
    archetype = 'frontier_bandit_scouts';
  } else {
    const roll = deterministicUnit(seed, 509);
    archetype = roll < 0.45 ? 'outlaw_arson_crew' : 'bandit_smash_and_grab';
  }

  const useSapperBreach =
    Boolean(context.hasWalledPerimeter || (context.colonyDefenseScore ?? 0) >= 6) &&
    archetype === 'bandit_smash_and_grab' &&
    day >= 7;

  const entryMode: ThreatEntryMode = useSapperBreach ? 'sapper_breach' : 'land_edge';
  const tactic: ThreatTacticId = useSapperBreach
    ? 'sapper_wall_breach'
    : archetype === 'outlaw_arson_crew'
    ? 'arson_probe'
    : 'skirmish_and_loot';

  const unitCost = eraRank >= 3 ? 95 : 78;
  const unitCount = clamp(Math.round(threatPoints / unitCost), day <= 3 ? 2 : 3, 14);
  const armorTier: ThreatArmorTier =
    eraRank >= 3 || threatPoints >= 1100 ? 'chainmail_shield' : 'leather_scrap';
  const armorPct = ARMOR_TIER_PCT[armorTier];

  const primaryPool: ThreatWeaponId[] =
    eraRank >= 3
      ? ['smg', 'rifle', 'pistol', 'knife']
      : day <= 5
      ? ['knife', 'club', 'bow', 'pistol']
      : ['pistol', 'bow', 'smg', 'knife'];

  const weaponSet = new Set<ThreatWeaponId>();
  const traitSet = new Set<ThreatWeaponTrait>();
  const squadRoster: ThreatUnitSpec[] = [];

  for (let i = 0; i < unitCount; i++) {
    let role = 'Bandit Skirmisher';
    let weapon: ThreatWeaponId = primaryPool[i % primaryPool.length];
    let secondaryGear: ThreatWeaponId | undefined;
    const unitTraits: ThreatWeaponTrait[] = [];

    if (archetype === 'outlaw_arson_crew' && i % 2 === 0) {
      role = 'Outlaw Fire-Starter';
      weapon = 'molotov_torch';
      secondaryGear = 'knife';
      unitTraits.push('incendiary_fire');
    } else if (useSapperBreach && i === 0) {
      role = 'Bandit Sapper';
      weapon = 'sapper_pick';
      secondaryGear = 'pistol';
      unitTraits.push('wall_breacher');
    } else if (archetype === 'bandit_smash_and_grab' && i % 3 === 1) {
      role = 'Smash-and-Grab Looter';
    }

    weaponSet.add(weapon);
    if (secondaryGear) weaponSet.add(secondaryGear);
    for (const tr of unitTraits) traitSet.add(tr);

    squadRoster.push({
      role,
      weapon,
      secondaryGear,
      armorTier,
      armorPct,
      maxHp: Math.round(105 + Math.min(45, threatPoints / 45)),
      damageMultiplier: round3(1.0 + Math.min(0.4, threatPoints / 3500)),
      traits: unitTraits,
    });
  }

  const labelMap: Record<OutlawArchetypeId, string> = {
    frontier_bandit_scouts: 'Frontier Bandit Scouts',
    outlaw_arson_crew: 'Outlaw Arson Crew',
    bandit_smash_and_grab: 'Smash-and-Grab Bandit Gang',
  };

  const objectives: ThreatObjective[] =
    archetype === 'outlaw_arson_crew'
      ? ['ignite_perimeter', 'smash_and_grab']
      : ['smash_and_grab'];

  const headline =
    archetype === 'outlaw_arson_crew'
      ? `${factionName} fire-starters dash out of the brush with lit torches aimed at outer walls and fields!`
      : useSapperBreach
      ? `${factionName} looters haul breach picks toward the weakest flank for a smash-and-grab raid!`
      : `${factionName} raiders sprint into view to probe defenses and snatch exposed colony supplies!`;

  const counterplayHint =
    archetype === 'outlaw_arson_crew'
      ? 'Intercept torchbearers before they reach wooden walls, and position firefoam or stone firebreaks around storage.'
      : 'Guard stockpile doors behind 55% sandbag or 75% corner-peek cover and cut off retreating looters.';

  const powerRating = Math.round(
    squadRoster.reduce((acc, u) => acc + u.maxHp * u.damageMultiplier * (1 + u.armorPct / 100), 0)
  );

  return {
    id: encounterId,
    category: 'outlaw_gang',
    categoryLabel: CATEGORY_LABELS.outlaw_gang,
    archetype,
    archetypeLabel: labelMap[archetype],
    factionId,
    factionName,
    entryMode,
    entryEdge,
    unitCount,
    weapons: Array.from(weaponSet),
    weaponTraits: Array.from(traitSet),
    armorTier,
    armorRatingPct: armorPct,
    tactic,
    tacticLabel: TACTIC_LABELS[tactic],
    objectives,
    threatPoints,
    powerRating,
    isEnvironmental: false,
    squadRoster,
    tributaryDemand: null,
    emiPulse: null,
    disaster: null,
    disasterModifiers: null,
    chronicleHeadline: headline,
    counterplayHint,
  };
}

function buildVikingLongshipEncounter(
  context: ThreatDirectorContext,
  threatPoints: number,
  seed: number,
  entryEdge: ThreatEntryEdge,
  encounterId: string,
  state?: ThreatDirectorState
): ThreatEncounterSpec {
  const neighbor = findMatchingNeighbor(context.neighbors, 'viking_clan', seed, 607);
  const factionId = neighbor?.factionId ?? DEFAULT_FACTIONS.viking_longship.factionId;
  const factionName = neighbor?.factionName ?? DEFAULT_FACTIONS.viking_longship.factionName;
  const jarlName = neighbor?.rulerName ?? DEFAULT_FACTIONS.viking_longship.rulerName;
  const clanStrengthBonus = neighbor?.strength ? 1 + (neighbor.strength - 5) * 0.04 : 1.0;
  const effectivePoints = Math.round(threatPoints * Math.max(0.95, clanStrengthBonus));

  const priorVikings = state?.vikingRaidCount ?? 0;
  const archetype: VikingArchetypeId =
    effectivePoints >= 1150 || priorVikings >= 2
      ? 'viking_berserker_flotilla'
      : 'viking_longship_raiders';

  const unitCount = clamp(Math.round(effectivePoints / 120), 4, 15);
  const armorTier: ThreatArmorTier =
    effectivePoints >= 1450 ? 'plate_steel' : 'chainmail_shield';
  const armorPct = ARMOR_TIER_PCT[armorTier];

  const weapons: ThreatWeaponId[] = ['battle_axe', 'heavy_shield', 'war_horn'];
  const weaponTraits: ThreatWeaponTrait[] = ['armor_shatter', 'shield_wall', 'berserker_horn'];

  const squadRoster: ThreatUnitSpec[] = [];
  for (let i = 0; i < unitCount; i++) {
    const isHornbearer = i === 0;
    const isBerserker = i % 3 === 1;
    const role = isHornbearer
      ? 'Longship War-Horn Huscarl'
      : isBerserker
      ? 'Nordic Berserker Axeman'
      : 'Shieldwall Longship Raider';

    squadRoster.push({
      role,
      weapon: 'battle_axe',
      secondaryGear: isHornbearer ? 'war_horn' : 'heavy_shield',
      armorTier,
      armorPct,
      maxHp: Math.round((isBerserker ? 155 : 140) + Math.min(75, effectivePoints / 35)),
      damageMultiplier: round3((isBerserker ? 1.32 : 1.18) + Math.min(0.45, effectivePoints / 3200)),
      traits: isHornbearer
        ? ['armor_shatter', 'berserker_horn', 'shield_wall']
        : isBerserker
        ? ['armor_shatter', 'berserker_horn']
        : ['armor_shatter', 'shield_wall'],
    });
  }

  const powerRating = Math.round(
    squadRoster.reduce((acc, u) => acc + u.maxHp * u.damageMultiplier * (1 + u.armorPct / 100), 0)
  );

  const label =
    archetype === 'viking_berserker_flotilla'
      ? 'Viking Berserker Longship Flotilla'
      : 'Nordic River Longship Raiders';

  const chronicleHeadline =
    `Dragon-prow longships of ${factionName} beach along the riverbank as ${jarlName}'s raiders sound war horns for Silver and captives!`;

  const counterplayHint =
    'Fortify river landings with spike traps, autocannons, and ranged crossfire; down the War-Horn Huscarl early before battle axes shatter frontline armor.';

  return {
    id: encounterId,
    category: 'viking_longship',
    categoryLabel: CATEGORY_LABELS.viking_longship,
    archetype,
    archetypeLabel: label,
    factionId,
    factionName,
    entryMode: 'longship_landing',
    entryEdge,
    unitCount,
    weapons,
    weaponTraits,
    armorTier,
    armorRatingPct: armorPct,
    tactic: 'berserker_longship_charge',
    tacticLabel: TACTIC_LABELS.berserker_longship_charge,
    objectives: ['plunder_silver', 'abduct_captives'],
    threatPoints: effectivePoints,
    powerRating,
    isEnvironmental: false,
    squadRoster,
    tributaryDemand: null,
    emiPulse: null,
    disaster: null,
    disasterModifiers: null,
    chronicleHeadline,
    counterplayHint,
  };
}

function buildKingdomArmyEncounter(
  context: ThreatDirectorContext,
  threatPoints: number,
  seed: number,
  entryEdge: ThreatEntryEdge,
  encounterId: string
): ThreatEncounterSpec {
  const neighbor = findMatchingNeighbor(context.neighbors, 'feudal_kingdom', seed, 709);
  const factionId = neighbor?.factionId ?? DEFAULT_FACTIONS.kingdom_army.factionId;
  const factionName = neighbor?.factionName ?? DEFAULT_FACTIONS.kingdom_army.factionName;
  const rulerName = neighbor?.rulerName ?? DEFAULT_FACTIONS.kingdom_army.rulerName;
  const strengthBonus = neighbor?.strength ? 1 + (neighbor.strength - 5) * 0.05 : 1.0;
  const effectivePoints = Math.round(threatPoints * Math.max(0.95, strengthBonus));

  const archetype: KingdomArchetypeId =
    effectivePoints >= 1100 || context.day >= 18
      ? 'kingdom_expeditionary_force'
      : 'kingdom_vanguard_levy';

  const useSapperBreach = Boolean(context.hasWalledPerimeter || (context.colonyDefenseScore ?? 0) >= 8);
  const entryMode: ThreatEntryMode = useSapperBreach ? 'sapper_breach' : 'land_edge';

  const unitCount = clamp(Math.round(effectivePoints / 135), 5, 18);
  const armorTier: ThreatArmorTier = 'plate_steel';
  const armorPct = ARMOR_TIER_PCT[armorTier];

  const weapons: ThreatWeaponId[] = useSapperBreach
    ? ['sword', 'spear', 'heavy_crossbow', 'war_banner', 'battering_ram']
    : ['sword', 'spear', 'heavy_crossbow', 'war_banner'];
  const weaponTraits: ThreatWeaponTrait[] = useSapperBreach
    ? ['shield_parry', 'armor_piercing_bolt', 'commander_morale_aura', 'wall_breacher']
    : ['shield_parry', 'armor_piercing_bolt', 'commander_morale_aura'];

  const squadRoster: ThreatUnitSpec[] = [];
  for (let i = 0; i < unitCount; i++) {
    let role: string;
    let weapon: ThreatWeaponId;
    let secondaryGear: ThreatWeaponId | undefined;
    let traits: ThreatWeaponTrait[];
    let hpBonus = 0;

    if (i === 0) {
      role = 'War-Banner Commander';
      weapon = 'sword';
      secondaryGear = 'war_banner';
      traits = ['shield_parry', 'commander_morale_aura'];
      hpBonus = 45;
    } else if (useSapperBreach && i === 1) {
      role = 'Royal Siege Breacher';
      weapon = 'battering_ram';
      secondaryGear = 'heavy_shield';
      traits = ['wall_breacher', 'shield_wall'];
      hpBonus = 30;
    } else if (i % 3 === 2) {
      role = 'Armored Crossbowman';
      weapon = 'heavy_crossbow';
      traits = ['armor_piercing_bolt'];
    } else if (i % 2 === 0) {
      role = 'Feudal Pikeman';
      weapon = 'spear';
      secondaryGear = 'heavy_shield';
      traits = ['shield_wall'];
    } else {
      role = 'Steel-Plated Footman';
      weapon = 'sword';
      secondaryGear = 'heavy_shield';
      traits = ['shield_parry', 'shield_wall'];
    }

    squadRoster.push({
      role,
      weapon,
      secondaryGear,
      armorTier,
      armorPct,
      maxHp: Math.round(150 + hpBonus + Math.min(85, effectivePoints / 32)),
      damageMultiplier: round3(1.22 + Math.min(0.48, effectivePoints / 3000)),
      traits,
    });
  }

  // Formal tributary demand scales authentically with colony wealth (zero freebies!).
  const wealthFloor = Math.max(200, Math.round(context.colonyWealth * 0.08));
  const silverDemand = clamp(Math.round((wealthFloor + effectivePoints * 0.22) / 10) * 10, 180, 4500);
  const tributaryDemand: TributaryDemand = {
    factionId,
    factionName,
    rulerName,
    silverAmount: silverDemand,
    deadlineHours: 8,
    canNegotiate: true,
    ifRefused: 'siege_assault',
    demandText: `Heralds of ${rulerName} (${factionName}) demand ${silverDemand} Silver in formal tribute within 8 hours or the expeditionary siege begins.`,
  };

  const powerRating = Math.round(
    squadRoster.reduce((acc, u) => acc + u.maxHp * u.damageMultiplier * (1 + u.armorPct / 100), 0)
  );

  const label =
    archetype === 'kingdom_expeditionary_force'
      ? 'Rival Kingdom Expeditionary Force'
      : 'Rival Kingdom Vanguard Levy';

  const chronicleHeadline =
    `${factionName} marches in disciplined steel ranks under a crimson war banner, delivering ${rulerName}'s ${silverDemand}-Silver tributary ultimatum!`;

  const counterplayHint =
    'Pay formal tribute only to buy vital time; in battle, focus snipers and mortars on the War-Banner Commander to shatter enemy morale and trigger a rout.';

  return {
    id: encounterId,
    category: 'kingdom_army',
    categoryLabel: CATEGORY_LABELS.kingdom_army,
    archetype,
    archetypeLabel: label,
    factionId,
    factionName,
    entryMode,
    entryEdge,
    unitCount,
    weapons,
    weaponTraits,
    armorTier,
    armorRatingPct: armorPct,
    tactic: 'disciplined_siege_formation',
    tacticLabel: TACTIC_LABELS.disciplined_siege_formation,
    objectives: ['demand_tribute', 'siege_fortifications'],
    threatPoints: effectivePoints,
    powerRating,
    isEnvironmental: false,
    squadRoster,
    tributaryDemand,
    emiPulse: null,
    disaster: null,
    disasterModifiers: null,
    chronicleHeadline,
    counterplayHint,
  };
}

function buildHighTechSpacerOrMechEncounter(
  context: ThreatDirectorContext,
  threatPoints: number,
  seed: number,
  entryEdge: ThreatEntryEdge,
  encounterId: string,
  state?: ThreatDirectorState,
  forcedVariant?: SpacerOrMechArchetypeId
): ThreatEncounterSpec {
  const spacerNeighbor = findMatchingNeighbor(context.neighbors, 'spacer_enclave', seed, 809);
  const mechNeighbor = findMatchingNeighbor(context.neighbors, 'mechanoid_hive', seed, 811);

  let variant: SpacerOrMechArchetypeId;
  if (forcedVariant) {
    variant = forcedVariant;
  } else {
    const spacerCount = state?.spacerDropPodCount ?? 0;
    const mechCount = state?.mechanoidClusterCount ?? 0;
    if (spacerCount < mechCount) {
      variant = 'spacer_drop_pod_strike';
    } else if (mechCount < spacerCount) {
      variant = 'rogue_mechanoid_cluster';
    } else {
      let spacerWeight = 1.15;
      let mechWeight = 1.0;
      if (spacerNeighbor && (spacerNeighbor.atWar || spacerNeighbor.relation <= -25)) {
        spacerWeight *= 1.35;
      }
      if (mechNeighbor && (mechNeighbor.atWar || mechNeighbor.relation <= -25)) {
        mechWeight *= 1.35;
      }
      variant = deterministicWeightedPick(
        [
          { item: 'spacer_drop_pod_strike' as const, weight: spacerWeight },
          { item: 'rogue_mechanoid_cluster' as const, weight: mechWeight },
        ],
        seed,
        821
      );
    }
  }

  if (variant === 'spacer_drop_pod_strike') {
    const factionId = spacerNeighbor?.factionId ?? DEFAULT_FACTIONS.hightech_spacer_or_mech.factionId;
    const factionName =
      spacerNeighbor?.factionName ?? DEFAULT_FACTIONS.hightech_spacer_or_mech.factionName;

    const unitCount = clamp(Math.round(threatPoints / 185), 3, 14);
    const armorTier: ThreatArmorTier = 'recon_power';
    const armorPct = ARMOR_TIER_PCT[armorTier];
    const weapons: ThreatWeaponId[] = ['charge_rifle', 'shield_belt', 'pulse_grenade'];
    const weaponTraits: ThreatWeaponTrait[] = [
      'high_ap_energy',
      'energy_shield_belt',
      'emp_vulnerable',
    ];

    const squadRoster: ThreatUnitSpec[] = [];
    for (let i = 0; i < unitCount; i++) {
      const isLead = i === 0;
      const isBreacher = i % 3 === 1;
      squadRoster.push({
        role: isLead
          ? 'Spacer Drop-Pod Commander'
          : isBreacher
          ? 'Shield-Belt Shock Trooper'
          : 'Charge-Rifle Mercenary',
        weapon: isBreacher ? 'pulse_grenade' : 'charge_rifle',
        secondaryGear: 'shield_belt',
        armorTier,
        armorPct,
        maxHp: Math.round((isLead ? 195 : 165) + Math.min(90, threatPoints / 30)),
        damageMultiplier: round3(1.38 + Math.min(0.55, threatPoints / 2800)),
        traits: weaponTraits,
      });
    }

    const powerRating = Math.round(
      squadRoster.reduce((acc, u) => acc + u.maxHp * u.damageMultiplier * (1 + u.armorPct / 100), 0)
    );

    return {
      id: encounterId,
      category: 'hightech_spacer_or_mech',
      categoryLabel: CATEGORY_LABELS.hightech_spacer_or_mech,
      archetype: 'spacer_drop_pod_strike',
      archetypeLabel: 'High-Tech Spacer Mercenary Drop-Pod Strike',
      factionId,
      factionName,
      entryMode: 'drop_pod',
      entryEdge,
      unitCount,
      weapons,
      weaponTraits,
      armorTier,
      armorRatingPct: armorPct,
      tactic: 'courtyard_drop_pod_assault',
      tacticLabel: TACTIC_LABELS.courtyard_drop_pod_assault,
      objectives: ['courtyard_assault'],
      threatPoints,
      powerRating,
      isEnvironmental: false,
      squadRoster,
      tributaryDemand: null,
      emiPulse: null,
      disaster: null,
      disasterModifiers: null,
      chronicleHeadline: `Screaming orbital drop pods of ${factionName} punch down near the outer courtyards with charge rifles and shield belts!`,
      counterplayHint:
        'Trigger EMP mines or mortar EMP shells to collapse Spacer Shield Belts instantly, then fight from interior doorway cover.',
    };
  }

  // Rogue Mechanoid Cluster (armored automatons + EMI pulse)
  const factionId = mechNeighbor?.factionId ?? DEFAULT_MECH_FACTION.factionId;
  const factionName = mechNeighbor?.factionName ?? DEFAULT_MECH_FACTION.factionName;
  const unitCount = clamp(Math.round(threatPoints / 225), 3, 12);
  const armorTier: ThreatArmorTier = 'mechanoid_plasteel';
  const armorPct = ARMOR_TIER_PCT[armorTier];
  const weapons: ThreatWeaponId[] = ['charge_blaster', 'charge_lance', 'mech_blade', 'emi_dynamo'];
  const weaponTraits: ThreatWeaponTrait[] = ['high_ap_energy', 'emi_pulse', 'emp_vulnerable'];

  const squadRoster: ThreatUnitSpec[] = [];
  for (let i = 0; i < unitCount; i++) {
    let role: string;
    let weapon: ThreatWeaponId;
    let baseHp: number;
    if (i === 0) {
      role = 'Heavy Centipede Automaton';
      weapon = 'charge_blaster';
      baseHp = 290;
    } else if (i % 3 === 1) {
      role = 'Scyther Blade Automaton';
      weapon = 'mech_blade';
      baseHp = 195;
    } else {
      role = 'Lancer Sniper Automaton';
      weapon = 'charge_lance';
      baseHp = 185;
    }

    squadRoster.push({
      role,
      weapon,
      secondaryGear: i === 0 ? 'emi_dynamo' : undefined,
      armorTier,
      armorPct,
      maxHp: Math.round(baseHp + Math.min(120, threatPoints / 26)),
      damageMultiplier: round3(1.45 + Math.min(0.55, threatPoints / 2600)),
      traits: i === 0 ? weaponTraits : ['high_ap_energy', 'emp_vulnerable'],
    });
  }

  const emiPulse: EmiPulseSpec = {
    active: true,
    radiusTiles: clamp(Math.round(14 + threatPoints / 280), 14, 30),
    disablesTurretsUntilDestroyed: true,
    empStunVulnerabilitySec: 8,
  };

  const powerRating = Math.round(
    squadRoster.reduce((acc, u) => acc + u.maxHp * u.damageMultiplier * (1 + u.armorPct / 100), 0)
  );

  return {
    id: encounterId,
    category: 'hightech_spacer_or_mech',
    categoryLabel: CATEGORY_LABELS.hightech_spacer_or_mech,
    archetype: 'rogue_mechanoid_cluster',
    archetypeLabel: 'Rogue Mechanoid Cluster',
    factionId,
    factionName,
    entryMode: 'drop_pod',
    entryEdge,
    unitCount,
    weapons,
    weaponTraits,
    armorTier,
    armorRatingPct: armorPct,
    tactic: 'mechanoid_emi_entrenchment',
    tacticLabel: TACTIC_LABELS.mechanoid_emi_entrenchment,
    objectives: ['emi_disruption', 'courtyard_assault'],
    threatPoints,
    powerRating,
    isEnvironmental: false,
    squadRoster,
    tributaryDemand: null,
    emiPulse,
    disaster: null,
    disasterModifiers: null,
    chronicleHeadline: `A ${factionName} Mechanoid Cluster slams down with armored automatons and an active EMI pulse disrupting grid electronics!`,
    counterplayHint:
      'Use non-electric mortars with EMP and HE shells, uranium slug turrets outside EMI range, and smoke cover to dismantle the dynamo.',
  };
}

export function generateThreatEncounterSpec(
  category: ThreatCategory,
  context: ThreatDirectorContext,
  seed: number,
  state?: ThreatDirectorState,
  options?: GenerateEncounterOptions
): ThreatEncounterSpec {
  const threatPoints = computeThreatEscalationPoints(context, state);
  const entryEdge = pickEntryEdge(seed, 101, state?.lastEntryEdge, options?.forcedEntryEdge);
  const seq = (state?.totalThreatsDispatched ?? 0) + 1;
  const dayNum = Math.max(1, Math.floor(context.day));
  const idHash = (hashThreatSeed(seed, seq * 37) % 100000).toString(36);
  const encounterId = `threat_${category}_d${dayNum}_${seq}_${idHash}`;

  switch (category) {
    case 'wildlife_manhunter':
      return buildWildlifeEncounter(
        context,
        threatPoints,
        seed,
        entryEdge,
        encounterId,
        options?.forcedWildlifeArchetype
      );
    case 'natural_disaster':
      return buildNaturalDisasterEncounter(
        context,
        state,
        threatPoints,
        seed,
        entryEdge,
        encounterId,
        options?.forcedDisasterKind
      );
    case 'outlaw_gang':
      return buildOutlawGangEncounter(context, threatPoints, seed, entryEdge, encounterId);
    case 'viking_longship':
      return buildVikingLongshipEncounter(context, threatPoints, seed, entryEdge, encounterId, state);
    case 'kingdom_army':
      return buildKingdomArmyEncounter(context, threatPoints, seed, entryEdge, encounterId);
    case 'hightech_spacer_or_mech':
      return buildHighTechSpacerOrMechEncounter(
        context,
        threatPoints,
        seed,
        entryEdge,
        encounterId,
        state,
        options?.forcedSpacerOrMechVariant
      );
  }
}

// ---------------------------------------------------------------------------
// 10. Anti-Repetition Storyteller Deck (`selectNextDynamicThreat`)
// ---------------------------------------------------------------------------

/**
 * Selects the next dynamic threat using an anti-repetition storyteller deck.
 *
 * Guarantees:
 * - NEVER selects the same ThreatCategory twice in a row.
 * - Avoids repeating any category from the last 2 threats whenever the eligible pool allows.
 * - Prevents overlapping natural disasters when an active disaster is still underway
 *   (while preserving the strict no-back-to-back rule).
 * - Applies drought fairness weights so every unlocked category surfaces naturally.
 * - Pure & deterministic: zero mutation of input state, zero non-deterministic RNG.
 */
export function selectNextDynamicThreat(
  state: ThreatDirectorState,
  context: ThreatDirectorContext,
  seed: number
): DynamicThreatSelectionResult {
  const eligible = getEligibleThreatCategories(context, state);
  const recent = state.recentCategories;
  const last1 = recent.length >= 1 ? recent[recent.length - 1] : null;
  const last2 = recent.slice(-2);
  const disasterActive = Boolean(state.activeDisaster && state.activeDisaster.remainingDays > 0);

  // Filter out overlapping disasters first when other non-repeating categories exist.
  const withoutOverlap = disasterActive
    ? eligible.filter((c) => c !== 'natural_disaster')
    : [...eligible];
  const basePool = withoutOverlap.length >= 2 ? withoutOverlap : [...eligible];

  // Tier 1: Strictly avoid last 2 categories when pool allows.
  let candidates = basePool.filter((c) => !last2.includes(c));
  let selectionReason = 'strict_2_step_anti_repetition';

  // Tier 2: Hard guarantee — NEVER pick the immediately previous category twice in a row!
  if (candidates.length === 0) {
    candidates = basePool.filter((c) => c !== last1);
    selectionReason = 'strict_no_back_to_back';
  }
  if (candidates.length === 0) {
    candidates = eligible.filter((c) => c !== last1);
    selectionReason = 'strict_no_back_to_back_fallback';
  }

  const avoidedCategories = eligible.filter((c) => !candidates.includes(c));

  // Drought weighting: categories unseen in recent history earn a strong freshness boost
  // so no threat category starves out over a multi-season colony arc.
  const seqSalt = (state.totalThreatsDispatched ?? recent.length) * 97 + Math.floor(context.day) * 13;
  const weightedEntries = candidates.map((cat) => {
    const baseWeight = getCategoryBaseWeight(cat, context);
    const lastIdx = recent.lastIndexOf(cat);
    const stepsSinceSeen = lastIdx === -1 ? recent.length + 4 : recent.length - 1 - lastIdx;
    const droughtBoost = 1 + Math.min(3.5, stepsSinceSeen * 0.42);
    return {
      item: cat,
      weight: Math.max(0.25, baseWeight) * droughtBoost,
    };
  });

  const chosenCategory = deterministicWeightedPick(weightedEntries, seed, 907 + seqSalt);

  // Generate the concrete tactical encounter spec using the pre-update state + deterministic sub-seed.
  const encounterSeed = hashThreatSeed(seed, 1409 + seqSalt);
  const encounter = generateThreatEncounterSpec(chosenCategory, context, encounterSeed, state);

  // Build updated immutable state with bounded history windows (< 4 KB save guarantee).
  const nextRecentCategories = [...state.recentCategories, chosenCategory].slice(
    -MAX_RECENT_CATEGORIES
  );
  const prevRecentDisasters = state.recentDisasters ?? [];
  const nextRecentDisasters =
    encounter.disaster
      ? [...prevRecentDisasters, encounter.disaster.kind].slice(-MAX_RECENT_DISASTERS)
      : [...prevRecentDisasters];

  const nextState: ThreatDirectorState = {
    recentCategories: nextRecentCategories,
    activeDisaster: encounter.disaster ? { ...encounter.disaster } : state.activeDisaster ? { ...state.activeDisaster } : null,
    threatEscalationPoints: encounter.threatPoints,
    vikingRaidCount:
      state.vikingRaidCount + (chosenCategory === 'viking_longship' ? 1 : 0),
    kingdomInvasionCount:
      state.kingdomInvasionCount + (chosenCategory === 'kingdom_army' ? 1 : 0),
    spacerRaidCount:
      state.spacerRaidCount + (chosenCategory === 'hightech_spacer_or_mech' ? 1 : 0),
    recentDisasters: nextRecentDisasters,
    totalThreatsDispatched: (state.totalThreatsDispatched ?? 0) + 1,
    lastThreatDay: Math.max(1, Math.floor(context.day)),
    lastEntryEdge: encounter.entryEdge,
    spacerDropPodCount:
      (state.spacerDropPodCount ?? 0) + (encounter.archetype === 'spacer_drop_pod_strike' ? 1 : 0),
    mechanoidClusterCount:
      (state.mechanoidClusterCount ?? 0) + (encounter.archetype === 'rogue_mechanoid_cluster' ? 1 : 0),
  };

  return {
    state: nextState,
    category: chosenCategory,
    encounter,
    selectionReason,
    avoidedCategories,
  };
}

// ---------------------------------------------------------------------------
// 11. Compact Save Serialization (< 4 KB Guarantee) & Read-Only UI Summary
// ---------------------------------------------------------------------------

function isValidThreatCategory(value: unknown): value is ThreatCategory {
  return typeof value === 'string' && (THREAT_CATEGORIES as readonly string[]).includes(value);
}

function isValidDisasterKind(value: unknown): value is NaturalDisasterKind {
  return typeof value === 'string' && (NATURAL_DISASTER_KINDS as readonly string[]).includes(value);
}

function isValidEntryEdge(value: unknown): value is ThreatEntryEdge {
  return typeof value === 'string' && (CARDINAL_EDGES as readonly string[]).includes(value);
}

/**
 * Serializes ThreatDirectorState into a compact JSON string strictly bounded below 4 KB.
 */
export function serializeThreatDirectorState(state: ThreatDirectorState): string {
  const compact: ThreatDirectorState = {
    recentCategories: state.recentCategories.filter(isValidThreatCategory).slice(-MAX_RECENT_CATEGORIES),
    activeDisaster: state.activeDisaster
      ? {
          kind: state.activeDisaster.kind,
          label: state.activeDisaster.label,
          startedDay: Math.max(1, Math.trunc(state.activeDisaster.startedDay)),
          durationDays: round3(clamp(state.activeDisaster.durationDays, 1, 4)),
          remainingDays: round3(clamp(state.activeDisaster.remainingDays, 0, 4)),
          severity: round3(clamp(state.activeDisaster.severity, 0.5, 2)),
          chronicleHeadline: state.activeDisaster.chronicleHeadline,
          counterplayHint: state.activeDisaster.counterplayHint,
        }
      : null,
    threatEscalationPoints: Math.max(0, Math.round(state.threatEscalationPoints || 0)),
    vikingRaidCount: Math.max(0, Math.trunc(state.vikingRaidCount || 0)),
    kingdomInvasionCount: Math.max(0, Math.trunc(state.kingdomInvasionCount || 0)),
    spacerRaidCount: Math.max(0, Math.trunc(state.spacerRaidCount || 0)),
    recentDisasters: (state.recentDisasters ?? [])
      .filter(isValidDisasterKind)
      .slice(-MAX_RECENT_DISASTERS),
    totalThreatsDispatched: Math.max(0, Math.trunc(state.totalThreatsDispatched ?? 0)),
    lastThreatDay: Math.max(0, Math.trunc(state.lastThreatDay ?? 0)),
    lastEntryEdge: isValidEntryEdge(state.lastEntryEdge) ? state.lastEntryEdge : undefined,
    spacerDropPodCount: Math.max(0, Math.trunc(state.spacerDropPodCount ?? 0)),
    mechanoidClusterCount: Math.max(0, Math.trunc(state.mechanoidClusterCount ?? 0)),
  };

  return JSON.stringify(compact);
}

/**
 * Safely restores ThreatDirectorState from serialized JSON with full validation and NaN protection.
 */
export function deserializeThreatDirectorState(raw: string): ThreatDirectorState {
  const fallback = createInitialThreatDirectorState();
  if (!raw || typeof raw !== 'string') return fallback;

  try {
    const parsed = JSON.parse(raw) as Partial<ThreatDirectorState> | null;
    if (!parsed || typeof parsed !== 'object') return fallback;

    let activeDisaster: ActiveDisaster | null = null;
    if (
      parsed.activeDisaster &&
      typeof parsed.activeDisaster === 'object' &&
      isValidDisasterKind(parsed.activeDisaster.kind)
    ) {
      const def = NATURAL_DISASTER_CATALOG[parsed.activeDisaster.kind];
      const rem = round3(clamp(Number(parsed.activeDisaster.remainingDays), 0, 4));
      if (rem > 0) {
        activeDisaster = {
          kind: def.kind,
          label: typeof parsed.activeDisaster.label === 'string' ? parsed.activeDisaster.label : def.label,
          startedDay: Math.max(1, Math.trunc(Number(parsed.activeDisaster.startedDay) || 1)),
          durationDays: round3(clamp(Number(parsed.activeDisaster.durationDays) || def.minDurationDays, 1, 4)),
          remainingDays: rem,
          severity: round3(clamp(Number(parsed.activeDisaster.severity) || 1, 0.5, 2)),
          chronicleHeadline:
            typeof parsed.activeDisaster.chronicleHeadline === 'string'
              ? parsed.activeDisaster.chronicleHeadline
              : def.headline,
          counterplayHint:
            typeof parsed.activeDisaster.counterplayHint === 'string'
              ? parsed.activeDisaster.counterplayHint
              : def.counterplayHint,
        };
      }
    }

    return {
      recentCategories: Array.isArray(parsed.recentCategories)
        ? parsed.recentCategories.filter(isValidThreatCategory).slice(-MAX_RECENT_CATEGORIES)
        : [],
      activeDisaster,
      threatEscalationPoints: Math.max(0, Math.round(Number(parsed.threatEscalationPoints) || 0)),
      vikingRaidCount: Math.max(0, Math.trunc(Number(parsed.vikingRaidCount) || 0)),
      kingdomInvasionCount: Math.max(0, Math.trunc(Number(parsed.kingdomInvasionCount) || 0)),
      spacerRaidCount: Math.max(0, Math.trunc(Number(parsed.spacerRaidCount) || 0)),
      recentDisasters: Array.isArray(parsed.recentDisasters)
        ? parsed.recentDisasters.filter(isValidDisasterKind).slice(-MAX_RECENT_DISASTERS)
        : [],
      totalThreatsDispatched: Math.max(0, Math.trunc(Number(parsed.totalThreatsDispatched) || 0)),
      lastThreatDay: Math.max(0, Math.trunc(Number(parsed.lastThreatDay) || 0)),
      lastEntryEdge: isValidEntryEdge(parsed.lastEntryEdge) ? parsed.lastEntryEdge : undefined,
      spacerDropPodCount: Math.max(0, Math.trunc(Number(parsed.spacerDropPodCount) || 0)),
      mechanoidClusterCount: Math.max(0, Math.trunc(Number(parsed.mechanoidClusterCount) || 0)),
    };
  } catch {
    return fallback;
  }
}

export function getThreatDirectorSaveBytes(state: ThreatDirectorState): number {
  return new TextEncoder().encode(serializeThreatDirectorState(state)).length;
}

export function getThreatDirectorSummary(state: ThreatDirectorState): ThreatDirectorSummary {
  const lastCat =
    state.recentCategories.length > 0
      ? state.recentCategories[state.recentCategories.length - 1]
      : null;
  return {
    totalThreatsDispatched: state.totalThreatsDispatched ?? state.recentCategories.length,
    threatEscalationPoints: state.threatEscalationPoints,
    activeDisasterLabel: state.activeDisaster ? state.activeDisaster.label : null,
    activeDisasterRemainingDays: state.activeDisaster
      ? round3(state.activeDisaster.remainingDays)
      : 0,
    lastCategoryLabel: lastCat ? CATEGORY_LABELS[lastCat] : null,
    vikingRaidCount: state.vikingRaidCount,
    kingdomInvasionCount: state.kingdomInvasionCount,
    spacerRaidCount: state.spacerRaidCount,
    serializedBytes: getThreatDirectorSaveBytes(state),
  };
}
