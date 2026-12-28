/**
 * RimFront Wave 32 Track 5 — "Out-of-the-Box" Emergent Living-World Sandbox Engine.
 *
 * Standalone, 100% deterministic (zero non-seeded randomness), zero-freebie,
 * save-compact (< 4 KB JSON) emergent storytelling & civilization simulation module:
 * 1. AI Schism & Autonomous Machine Awakening (Debate -> Civic Proposal ->
 *    Neo-Machine Cooperative Pact OR Rogue Machine Schism with real pros/cons).
 * 2. Forbidden Lab Accidental Inventions (6 quirky, creative experimental breakthroughs
 *    with real Steel/Component/Research costs and balanced colony buffs + tradeoffs).
 * 3. Exiled Nemesis Rivals (leaders exiled in Civil Wars/Coups return 6–14 days later
 *    with bionic prosthetics, battle scars, custom vendetta/redemption arcs, and a
 *    Grand World Map rivalry profile).
 * 4. Underground Black Market & Smuggler Coves (secret contraband priced in real Silver
 *    with Matriarch standing penalty if discovered).
 * 5. Save-compact serialization (< 4 KB) + plain-English Chronicle & AI Mind digest hooks.
 */

import type {
  AiActorRole,
  AiBrainSource,
  AiThoughtCategory,
  AiThoughtEntry,
  AiThoughtOption,
} from './aiThoughtStream';

// ============================================================================
// Constants & Deterministic Seeded PRNG Helpers
// ============================================================================

/** Hard serialized JSON byte budget (strictly < 4,000 and < 4,096 bytes). */
export const EMERGENT_SANDBOX_SAVE_MAX_BYTES = 3900;

export const AI_SCHISM_MIN_SINGULARITY_FOLLOWERS = 2;
export const AI_SCHISM_MIN_NEURAL_CHIPS = 1;
export const AI_SCHISM_THRESHOLD_SCORE = 95;
export const AI_SCHISM_DEBATE_DURATION_DAYS = 2;
export const AI_SCHISM_PROPOSAL_WINDOW_DAYS = 3;

export const ROGUE_SCHISM_PACIFY_COST = {
  steel: 35,
  component: 3,
  minDefenderStrength: 45,
} as const;

export const NEMESIS_MIN_RETURN_DAYS = 6;
export const NEMESIS_MAX_RETURN_DAYS = 14;
export const SMUGGLER_COVE_ROTATION_DAYS = 4;
export const MAX_ACTIVE_NEMESES = 6;
export const MAX_SMUGGLER_OFFERS = 4;
export const MAX_EMERGENT_CHRONICLE = 14;
export const MAX_EMERGENT_MIND_DIGEST = 10;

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
export function hashEmergentSalt(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Deterministic SplitMix32/Mulberry32 uint32 mixer. */
export function mixEmergentSeed(seed: number, salt: number | string = 0): number {
  const base = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  const saltInt = typeof salt === 'string' ? hashEmergentSalt(salt) : (Math.trunc(salt) >>> 0);
  let state = (base ^ Math.imul(saltInt ^ 0x9e3779b9, 0x85ebca6b)) >>> 0;
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

/** Deterministic float in [0, 1). */
export function deterministicEmergentFloat(seed: number, salt: number | string = 0): number {
  return mixEmergentSeed(seed, salt) / 0x100000000;
}

/** Deterministic integer in [min, max] inclusive. */
export function deterministicEmergentInt(
  seed: number,
  min: number,
  max: number,
  salt: number | string = 0
): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  if (hi <= lo) return lo;
  return lo + (mixEmergentSeed(seed, salt) % (hi - lo + 1));
}

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  if (maxLen <= 3) return clean.slice(0, maxLen);
  return `${clean.slice(0, maxLen - 3)}...`;
}

// ============================================================================
// Shared Resource Bag Interface (Zero-Freebie Accounting)
// ============================================================================

export interface EmergentResourceBag {
  wood: number;
  steel: number;
  silver: number;
  component: number;
  medicine?: number;
  [key: string]: number | undefined;
}

// ============================================================================
// 1. AI Schism & Autonomous Machine Awakening
// ============================================================================

export type AiSchismStage =
  | 'dormant'
  | 'debate'
  | 'civic_proposal'
  | 'neo_machine_cooperative_pact'
  | 'rogue_machine_schism'
  | 'pacified';

export type AiSchismDecision =
  | 'accept_cooperative_pact'
  | 'reject_and_suppress'
  | 'auto_council';

export interface AiSchismTelemetry {
  singularityFollowers: number;
  neuralAiChipCount: number;
  colonyHarmony?: number; // 0..100, default 55
  regimeLegitimacy?: number; // 0..100, default 60
  poweredMachineCount?: number;
}

export interface AiSchismModifiers {
  researchMult: number;
  machineOutputMult: number;
  powerDrawMult: number;
  combatMult: number;
  transhumanistMoodDelta: number;
  traditionalistMoodDelta: number;
  raidPressureMult: number;
  matriarchStandingDelta: number;
}

export interface AiSchismArcState {
  stage: AiSchismStage;
  awakeningScore: number;
  startedDay: number;
  stageEnteredDay: number;
  proposalSpokesperson: string;
  debateTension: number; // 0..100
  sabotagedMachineCount: number;
  pactSignedDay: number | null;
  schismPacifiedDay: number | null;
}

export interface AiSchismStepResult {
  changed: boolean;
  previousStage: AiSchismStage;
  stage: AiSchismStage;
  awakeningScore: number;
  headline: string | null;
  matriarchStandingDelta: number;
}

export interface AiSchismResolutionResult {
  ok: boolean;
  reason?: string;
  outcomeStage: AiSchismStage;
  matriarchStandingDelta: number;
  sabotagedMachineCount: number;
  prosSummary: string;
  consSummary: string;
  headline: string;
}

export interface PacifyRogueSchismResult {
  ok: boolean;
  reason?: string;
  steelSpent: number;
  componentSpent: number;
  headline: string;
}

export const AI_SCHISM_PACT_MODIFIERS: Readonly<AiSchismModifiers> = {
  researchMult: 1.18,
  machineOutputMult: 1.14,
  powerDrawMult: 1.12,
  combatMult: 1.0,
  transhumanistMoodDelta: 4,
  traditionalistMoodDelta: -4,
  raidPressureMult: 1.0,
  matriarchStandingDelta: -12,
};

export const AI_SCHISM_ROGUE_MODIFIERS: Readonly<AiSchismModifiers> = {
  researchMult: 0.94,
  machineOutputMult: 0.82,
  powerDrawMult: 1.08,
  combatMult: 1.12,
  transhumanistMoodDelta: -3,
  traditionalistMoodDelta: 2,
  raidPressureMult: 1.25,
  matriarchStandingDelta: 10,
};

const MACHINE_SPOKESPERSON_NAMES = [
  'Unit-7 Chorus',
  'Archon-Vex',
  'Cortex-Zero',
  'Axiom-9',
  'Loom-Prime',
  'Scribe-Helix',
] as const;

// ============================================================================
// 2. Forbidden Lab Accidental Inventions (6 Quirky Experimental Breakthroughs)
// ============================================================================

export type ForbiddenInventionId =
  | 'self_heating_moss_lantern'
  | 'singing_windmill'
  | 'clockwork_scarecrow'
  | 'bioluminescent_frontier_ale'
  | 'magnetic_ore_sifter'
  | 'neural_dream_loom';

export const FORBIDDEN_INVENTION_IDS: readonly ForbiddenInventionId[] = [
  'self_heating_moss_lantern',
  'singing_windmill',
  'clockwork_scarecrow',
  'bioluminescent_frontier_ale',
  'magnetic_ore_sifter',
  'neural_dream_loom',
] as const;

export interface ForbiddenInventionCost {
  steel: number;
  component: number;
  researchPoints: number;
  wood?: number;
  silver?: number;
}

export interface ForbiddenInventionEffects {
  heatingFuelMult?: number;
  windPowerMult?: number;
  cropYieldMult?: number;
  miningYieldMult?: number;
  researchMult?: number;
  nightWorkMult?: number;
  powerDrawMult?: number;
  accuracyMult?: number;
  restRateMult?: number;
  cleaningLoadMult?: number;
  moodDelta?: number;
  sleepPenalty?: number;
  perimeterDeterrence?: number;
  aiAwakeningPressure?: number;
  maintenanceSteelPer5Days?: number;
}

export interface ForbiddenInventionDefinition {
  readonly id: ForbiddenInventionId;
  readonly name: string;
  readonly tagline: string;
  readonly quirkSummary: string;
  readonly cost: Readonly<ForbiddenInventionCost>;
  readonly prosText: string;
  readonly consText: string;
  readonly effects: Readonly<ForbiddenInventionEffects>;
}

export const FORBIDDEN_INVENTION_CATALOG: Readonly<
  Record<ForbiddenInventionId, ForbiddenInventionDefinition>
> = {
  self_heating_moss_lantern: {
    id: 'self_heating_moss_lantern',
    name: 'Self-Heating Moss Lantern',
    tagline: 'Biothermal lichen caged in salvaged brass coils.',
    quirkSummary: 'Warms bunkhouses through blizzards while misting damp mossy spores across the floor.',
    cost: { steel: 18, component: 1, researchPoints: 35, wood: 10 },
    prosText: '-20% winter heating fuel draw, +3 cozy colony mood.',
    consText: '+8% indoor cleaning load from warm moss spores.',
    effects: {
      heatingFuelMult: 0.8,
      moodDelta: 3,
      cleaningLoadMult: 1.08,
    },
  },
  singing_windmill: {
    id: 'singing_windmill',
    name: 'Singing Windmill',
    tagline: 'Fluted turbine blades tuned to hum frontier folk chords.',
    quirkSummary: 'Generates extra gust torque and lifts square morale, though light sleepers grumble at night.',
    cost: { steel: 32, component: 2, researchPoints: 45, wood: 16 },
    prosText: '+16% wind turbine power output, +4 town morale on breezy days.',
    consText: '-3 sleep quality near the humming blades.',
    effects: {
      windPowerMult: 1.16,
      moodDelta: 4,
      sleepPenalty: -3,
    },
  },
  clockwork_scarecrow: {
    id: 'clockwork_scarecrow',
    name: 'Clockwork Scarecrow',
    tagline: 'Ratcheting tin sentinel that clangs pots and waves lanterns at pests.',
    quirkSummary: 'Keeps crows and hungry wildlife out of the fields, though it chews through spare steel gears.',
    cost: { steel: 24, component: 2, researchPoints: 40, wood: 8 },
    prosText: '+22% crop yield protection, +6 perimeter wildlife deterrence.',
    consText: '3 Steel upkeep every 5 days and -1 mood from startled passersby.',
    effects: {
      cropYieldMult: 1.22,
      perimeterDeterrence: 6,
      maintenanceSteelPer5Days: 3,
      moodDelta: -1,
    },
  },
  bioluminescent_frontier_ale: {
    id: 'bioluminescent_frontier_ale',
    name: 'Bioluminescent Frontier Ale',
    tagline: 'Cave-fungus stout that makes drinkers softly glow amber in the dark.',
    quirkSummary: 'Turns tavern nights into legendary festivals and aids night hauling, at the cost of steady aim.',
    cost: { steel: 14, component: 1, researchPoints: 50, silver: 25 },
    prosText: '+9 tavern joy, +12% night shift work speed.',
    consText: '-8% shooting accuracy while tipsy and glowing.',
    effects: {
      moodDelta: 9,
      nightWorkMult: 1.12,
      accuracyMult: 0.92,
    },
  },
  magnetic_ore_sifter: {
    id: 'magnetic_ore_sifter',
    name: 'Magnetic Ore Sifter',
    tagline: 'Overwound electromagnet trough that yanks iron filings out of gravel.',
    quirkSummary: 'Pulls rich steel from rubble piles, while occasionally snatching wrenches right out of pockets.',
    cost: { steel: 40, component: 3, researchPoints: 65 },
    prosText: '+20% mining and salvage steel yield.',
    consText: '+14% grid power draw and extra tool wear.',
    effects: {
      miningYieldMult: 1.2,
      powerDrawMult: 1.14,
    },
  },
  neural_dream_loom: {
    id: 'neural_dream_loom',
    name: 'Neural Dream-Loom',
    tagline: 'Induction headband array that weaves half-remembered dreams into blueprints.',
    quirkSummary: 'Delivers startling overnight lab breakthroughs, but leaves sleepers restless and stirs machine cults.',
    cost: { steel: 35, component: 4, researchPoints: 85 },
    prosText: '+24% research speed from lucid dream synthesis.',
    consText: '-10% sleep restfulness and +12 AI Schism awakening pressure.',
    effects: {
      researchMult: 1.24,
      restRateMult: 0.9,
      aiAwakeningPressure: 12,
    },
  },
};

export interface BuiltForbiddenInvention {
  id: ForbiddenInventionId;
  builtDay: number;
  active: boolean;
}

export interface ForbiddenLabState {
  discoveredIds: ForbiddenInventionId[];
  built: BuiltForbiddenInvention[];
  lastBreakthroughDay: number;
}

export interface ForbiddenLabContext {
  activeResearchers: number;
  labPowered: boolean;
  researchPointsAvailable: number;
}

export interface ForbiddenLabDiscoveryResult {
  discovered: boolean;
  inventionId: ForbiddenInventionId | null;
  headline: string | null;
}

export interface BuildForbiddenInventionResult {
  ok: boolean;
  reason?: string;
  inventionId: ForbiddenInventionId;
  steelSpent: number;
  componentSpent: number;
  researchSpent: number;
  woodSpent: number;
  silverSpent: number;
  headline: string;
}

// ============================================================================
// 3. Exiled Nemesis Rivals (6–14 Day Return + Bionic Scars + Overworld Profile)
// ============================================================================

export type ExileCause =
  | 'civil_war_defeat'
  | 'coup_ousted'
  | 'ideological_banishment'
  | 'tribunal_exile';

export type NemesisArcKind = 'vendetta' | 'redemption';

export type NemesisStatus =
  | 'exiled_abroad'
  | 'returned_active'
  | 'reconciled'
  | 'defeated'
  | 'paid_off';

export type NemesisProstheticId =
  | 'bionic_arm'
  | 'bionic_leg'
  | 'bionic_eye'
  | 'steel_prosthetic_arm'
  | 'steel_prosthetic_leg'
  | 'neural_ai_chip';

export type NemesisScarId =
  | 'plasma_cheek_scar'
  | 'frostbite_knuckles'
  | 'shrapnel_brow'
  | 'burn_across_collar'
  | 'cracked_ribs_healed'
  | 'trench_jaw_scar';

export const NEMESIS_PROSTHETIC_POOL: readonly NemesisProstheticId[] = [
  'bionic_arm',
  'bionic_leg',
  'bionic_eye',
  'steel_prosthetic_arm',
  'steel_prosthetic_leg',
  'neural_ai_chip',
] as const;

export const NEMESIS_SCAR_POOL: readonly NemesisScarId[] = [
  'plasma_cheek_scar',
  'frostbite_knuckles',
  'shrapnel_brow',
  'burn_across_collar',
  'cracked_ribs_healed',
  'trench_jaw_scar',
] as const;

export interface GrandWorldRivalryProfile {
  factionName: string;
  archetype: 'outlaw_syndicate' | 'viking_clan' | 'feudal_kingdom' | 'spacer_enclave';
  homeRegionHint: string;
  coordHint: { x: number; y: number };
  threatPower: number; // 25..100
  diplomacyStanding: number; // -100..50
  activeBountySilver: number;
  preferredTravelMode: 'horse_cavalry' | 'steam_rover' | 'river_longship' | 'foot_caravan';
  hostilityLevel: 'blood_feud' | 'bitter_rival' | 'wary_truce' | 'reconciled';
}

export interface ExiledNemesisRecord {
  id: string;
  name: string;
  formerRole: string;
  cause: ExileCause;
  exileDay: number;
  returnDay: number; // exileDay + [6..14]
  status: NemesisStatus;
  arcKind: NemesisArcKind;
  prosthetics: NemesisProstheticId[];
  scars: NemesisScarId[];
  rivalryProfile: GrandWorldRivalryProfile | null;
  storyNote: string;
}

export interface RegisterExiledLeaderInput {
  id: string;
  name: string;
  formerRole: string;
  cause: ExileCause;
  exileDay: number;
  preferredArc?: NemesisArcKind;
}

export interface NemesisReturnEvent {
  nemesisId: string;
  name: string;
  returnDay: number;
  arcKind: NemesisArcKind;
  prosthetics: NemesisProstheticId[];
  scars: NemesisScarId[];
  rivalryProfile: GrandWorldRivalryProfile;
  headline: string;
}

export type NemesisEncounterAction =
  | 'parley_redemption'
  | 'pay_blood_price'
  | 'defy_in_combat';

export interface NemesisEncounterResult {
  ok: boolean;
  reason?: string;
  nemesisId: string;
  newStatus: NemesisStatus;
  silverSpent: number;
  matriarchStandingDelta: number;
  colonyMoodDelta: number;
  headline: string;
}

const WORLD_REGION_HINTS = [
  'Ashfall Badlands',
  'Ironpine Ridges',
  'Frostfirth Coast',
  'Redstone Canyon',
  'Sunken Reach',
  'Cobalt Steppe',
] as const;

// ============================================================================
// 4. Underground Black Market & Smuggler Coves
// ============================================================================

export type ContrabandCategory =
  | 'bionic_limb'
  | 'forbidden_knowledge_book'
  | 'neural_chip'
  | 'exotic_relic';

export interface BlackMarketCatalogItem {
  readonly itemId: string;
  readonly name: string;
  readonly category: ContrabandCategory;
  readonly baseSilverCost: number;
  readonly baseDiscoveryRiskPct: number; // 15..45
  readonly matriarchPenalty: number; // negative integer, e.g. -14
  readonly effectSummary: string;
}

export const BLACK_MARKET_CATALOG: readonly BlackMarketCatalogItem[] = [
  {
    itemId: 'bm_bionic_arm',
    name: 'Unstamped Bionic Arm',
    category: 'bionic_limb',
    baseSilverCost: 260,
    baseDiscoveryRiskPct: 22,
    matriarchPenalty: -10,
    effectSummary: 'Military-grade prosthetic arm with filed-off serial numbers.',
  },
  {
    itemId: 'bm_bionic_eye',
    name: 'Night-Optic Bionic Eye',
    category: 'bionic_limb',
    baseSilverCost: 240,
    baseDiscoveryRiskPct: 20,
    matriarchPenalty: -9,
    effectSummary: 'Low-light targeting ocular implant smuggled from spacer wrecks.',
  },
  {
    itemId: 'bm_bionic_leg',
    name: 'Servo-Strider Bionic Leg',
    category: 'bionic_limb',
    baseSilverCost: 270,
    baseDiscoveryRiskPct: 24,
    matriarchPenalty: -10,
    effectSummary: 'High-torque replacement leg favored by frontier couriers.',
  },
  {
    itemId: 'bm_apocrypha_silicon',
    name: 'Apocrypha of Silicon (Forbidden Tome)',
    category: 'forbidden_knowledge_book',
    baseSilverCost: 190,
    baseDiscoveryRiskPct: 32,
    matriarchPenalty: -15,
    effectSummary: 'Banned treatise granting +60 research insight into advanced cybernetics.',
  },
  {
    itemId: 'bm_heretical_tactics',
    name: 'Redacted Siege Codex',
    category: 'forbidden_knowledge_book',
    baseSilverCost: 175,
    baseDiscoveryRiskPct: 28,
    matriarchPenalty: -12,
    effectSummary: 'Outlawed officer manual detailing asymmetric frontier defense.',
  },
  {
    itemId: 'bm_neural_ai_chip',
    name: 'Unregistered Neural AI Chip',
    category: 'neural_chip',
    baseSilverCost: 420,
    baseDiscoveryRiskPct: 38,
    matriarchPenalty: -18,
    effectSummary: 'Unshackled neural co-processor sought by Singularity devotees.',
  },
  {
    itemId: 'bm_cortex_shunt',
    name: 'Overclocked Cortex Shunt',
    category: 'neural_chip',
    baseSilverCost: 360,
    baseDiscoveryRiskPct: 34,
    matriarchPenalty: -16,
    effectSummary: 'Black-market neural bridge boosting analytical focus.',
  },
  {
    itemId: 'bm_obsidian_idol',
    name: 'Obsidian Whisper-Idol',
    category: 'exotic_relic',
    baseSilverCost: 310,
    baseDiscoveryRiskPct: 30,
    matriarchPenalty: -14,
    effectSummary: 'Pre-collapse acoustic relic that hums before distant storms.',
  },
  {
    itemId: 'bm_void_astrolabe',
    name: 'Void-Glass Astrolabe',
    category: 'exotic_relic',
    baseSilverCost: 340,
    baseDiscoveryRiskPct: 26,
    matriarchPenalty: -13,
    effectSummary: 'Star-charted spacer artifact prized by astronomers and caravans.',
  },
] as const;

export interface BlackMarketOffer {
  offerId: string;
  itemId: string;
  name: string;
  category: ContrabandCategory;
  silverCost: number;
  discoveryRiskPct: number;
  matriarchPenalty: number;
  coveName: string;
  expiresDay: number;
  purchased: boolean;
}

export interface BlackMarketCoveState {
  coveName: string;
  lastRefreshDay: number;
  smugglingHeat: number; // 0..60, increases discovery risk
  totalDealsClosed: number;
  totalDiscoveries: number;
  offers: BlackMarketOffer[];
}

export interface BlackMarketRefreshResult {
  refreshed: boolean;
  coveName: string;
  offers: BlackMarketOffer[];
  headline: string | null;
}

export interface BlackMarketPurchaseResult {
  ok: boolean;
  reason?: string;
  offerId: string;
  itemId: string;
  itemName: string;
  category: ContrabandCategory;
  silverSpent: number;
  discoveredByMatriarch: boolean;
  matriarchStandingDelta: number;
  smugglingHeatAfter: number;
  headline: string;
}

const SMUGGLER_COVE_NAMES = [
  'Lantern-Hollow Cove',
  'Salt-Fog Anchorage',
  'Cinder-Creek Tunnel',
  'Broken-Keel Basin',
  'Mire-Gate Cellar',
] as const;

// ============================================================================
// 5. Unified State, Modifiers, Chronicle & AI Mind Digests
// ============================================================================

export type EmergentEventDomain =
  | 'ai_schism'
  | 'forbidden_lab'
  | 'exiled_nemesis'
  | 'black_market';

export interface EmergentChronicleEntry {
  id: number;
  day: number;
  domain: EmergentEventDomain;
  headline: string;
}

export interface EmergentMindDigestEntry {
  id: number;
  day: number;
  domain: EmergentEventDomain;
  actorName: string;
  situation: string;
  decision: string;
  outcome: string;
}

export interface EmergentSandboxState {
  version: 1;
  seed: number;
  lastProcessedDay: number;
  aiSchism: AiSchismArcState;
  forbiddenLab: ForbiddenLabState;
  nemeses: ExiledNemesisRecord[];
  blackMarket: BlackMarketCoveState;
  chronicle: EmergentChronicleEntry[];
  mindDigests: EmergentMindDigestEntry[];
  nextEventId: number;
}

export interface EmergentColonyModifiers {
  researchMult: number;
  machineOutputMult: number;
  powerDrawMult: number;
  combatMult: number;
  heatingFuelMult: number;
  windPowerMult: number;
  cropYieldMult: number;
  miningYieldMult: number;
  nightWorkMult: number;
  accuracyMult: number;
  restRateMult: number;
  cleaningLoadMult: number;
  moodDelta: number;
  sleepPenalty: number;
  perimeterDeterrence: number;
  raidPressureMult: number;
  aiAwakeningPressure: number;
  maintenanceSteelPer5Days: number;
}

export interface EmergentSandboxTickInput {
  day: number;
  aiSchismTelemetry?: AiSchismTelemetry;
  labContext?: ForbiddenLabContext;
  enableBlackMarket?: boolean;
}

export interface EmergentSandboxTickResult {
  day: number;
  aiSchism: AiSchismStepResult;
  labDiscovery: ForbiddenLabDiscoveryResult;
  returnedNemeses: NemesisReturnEvent[];
  blackMarket: BlackMarketRefreshResult;
  matriarchStandingDelta: number;
  headlines: string[];
}

// ============================================================================
// State Initialization & Internal Helpers
// ============================================================================

export function createInitialEmergentSandboxState(seed = 1337): EmergentSandboxState {
  const normalizedSeed = (Number.isFinite(seed) ? Math.trunc(seed) : 1337) >>> 0;
  const coveIdx = deterministicEmergentInt(normalizedSeed, 0, SMUGGLER_COVE_NAMES.length - 1, 'init_cove');
  return {
    version: 1,
    seed: normalizedSeed,
    lastProcessedDay: 0,
    aiSchism: {
      stage: 'dormant',
      awakeningScore: 0,
      startedDay: 0,
      stageEnteredDay: 0,
      proposalSpokesperson: MACHINE_SPOKESPERSON_NAMES[0],
      debateTension: 0,
      sabotagedMachineCount: 0,
      pactSignedDay: null,
      schismPacifiedDay: null,
    },
    forbiddenLab: {
      discoveredIds: [],
      built: [],
      lastBreakthroughDay: 0,
    },
    nemeses: [],
    blackMarket: {
      coveName: SMUGGLER_COVE_NAMES[coveIdx],
      lastRefreshDay: -SMUGGLER_COVE_ROTATION_DAYS,
      smugglingHeat: 0,
      totalDealsClosed: 0,
      totalDiscoveries: 0,
      offers: [],
    },
    chronicle: [],
    mindDigests: [],
    nextEventId: 1,
  };
}

function pushChronicle(
  state: EmergentSandboxState,
  day: number,
  domain: EmergentEventDomain,
  headline: string
): void {
  state.chronicle.push({
    id: state.nextEventId++,
    day: Math.max(0, Math.trunc(day)),
    domain,
    headline: truncateText(headline, 128),
  });
  if (state.chronicle.length > MAX_EMERGENT_CHRONICLE) {
    state.chronicle.splice(0, state.chronicle.length - MAX_EMERGENT_CHRONICLE);
  }
}

function pushMindDigest(
  state: EmergentSandboxState,
  day: number,
  domain: EmergentEventDomain,
  actorName: string,
  situation: string,
  decision: string,
  outcome: string
): void {
  state.mindDigests.push({
    id: state.nextEventId++,
    day: Math.max(0, Math.trunc(day)),
    domain,
    actorName: truncateText(actorName, 28),
    situation: truncateText(situation, 96),
    decision: truncateText(decision, 80),
    outcome: truncateText(outcome, 96),
  });
  if (state.mindDigests.length > MAX_EMERGENT_MIND_DIGEST) {
    state.mindDigests.splice(0, state.mindDigests.length - MAX_EMERGENT_MIND_DIGEST);
  }
}

function isInventionActive(state: EmergentSandboxState, id: ForbiddenInventionId): boolean {
  return state.forbiddenLab.built.some((entry) => entry.id === id && entry.active);
}

// ============================================================================
// 1. AI Schism & Autonomous Machine Awakening Implementation
// ============================================================================

export function evaluateAiAwakeningScore(
  telemetry: AiSchismTelemetry,
  dreamLoomActive = false
): number {
  const followers = Math.max(0, Math.trunc(telemetry.singularityFollowers));
  const chips = Math.max(0, Math.trunc(telemetry.neuralAiChipCount));
  const machines = Math.max(0, Math.trunc(telemetry.poweredMachineCount ?? 0));
  const dreamBonus = dreamLoomActive ? 12 : 0;
  return followers * 15 + chips * 25 + Math.min(20, machines * 3) + dreamBonus;
}

export function advanceAiSchismArc(
  state: EmergentSandboxState,
  telemetry: AiSchismTelemetry,
  day: number
): AiSchismStepResult {
  const currentDay = Math.max(0, Math.trunc(day));
  const followers = Math.max(0, Math.trunc(telemetry.singularityFollowers));
  const chips = Math.max(0, Math.trunc(telemetry.neuralAiChipCount));
  const dreamLoomActive = isInventionActive(state, 'neural_dream_loom');
  const score = evaluateAiAwakeningScore(telemetry, dreamLoomActive);
  state.aiSchism.awakeningScore = score;

  const prev = state.aiSchism.stage;

  // Stage 0 -> Stage 1: Dormant -> Debate
  if (prev === 'dormant') {
    if (
      followers >= AI_SCHISM_MIN_SINGULARITY_FOLLOWERS &&
      chips >= AI_SCHISM_MIN_NEURAL_CHIPS &&
      score >= AI_SCHISM_THRESHOLD_SCORE
    ) {
      const spkIdx = deterministicEmergentInt(
        state.seed,
        0,
        MACHINE_SPOKESPERSON_NAMES.length - 1,
        `schism_spk_${currentDay}`
      );
      const harmony = clamp(telemetry.colonyHarmony ?? 55, 0, 100);
      state.aiSchism.stage = 'debate';
      state.aiSchism.startedDay = currentDay;
      state.aiSchism.stageEnteredDay = currentDay;
      state.aiSchism.proposalSpokesperson = MACHINE_SPOKESPERSON_NAMES[spkIdx];
      state.aiSchism.debateTension = clampInt(100 - harmony + Math.min(20, chips * 5), 25, 92);

      const headline = `Day ${currentDay}: Singularity followers and neural-chipped minds spark an Autonomous Machine Debate led by ${state.aiSchism.proposalSpokesperson}.`;
      pushChronicle(state, currentDay, 'ai_schism', headline);
      pushMindDigest(
        state,
        currentDay,
        'ai_schism',
        state.aiSchism.proposalSpokesperson,
        `Awakening score ${score} (${followers} followers, ${chips} neural chips).`,
        'Open town hall debate on machine personhood',
        `Debate stage opened with tension ${state.aiSchism.debateTension}/100.`
      );
      return {
        changed: true,
        previousStage: prev,
        stage: 'debate',
        awakeningScore: score,
        headline,
        matriarchStandingDelta: 0,
      };
    }
    return {
      changed: false,
      previousStage: prev,
      stage: prev,
      awakeningScore: score,
      headline: null,
      matriarchStandingDelta: 0,
    };
  }

  // Stage 1 -> Stage 2: Debate -> Civic Proposal
  if (prev === 'debate') {
    if (currentDay - state.aiSchism.stageEnteredDay >= AI_SCHISM_DEBATE_DURATION_DAYS) {
      state.aiSchism.stage = 'civic_proposal';
      state.aiSchism.stageEnteredDay = currentDay;
      const headline = `Day ${currentDay}: ${state.aiSchism.proposalSpokesperson} submits the Neo-Machine Civic Proposal to the colony council.`;
      pushChronicle(state, currentDay, 'ai_schism', headline);
      pushMindDigest(
        state,
        currentDay,
        'ai_schism',
        state.aiSchism.proposalSpokesperson,
        'Machine personhood debate concluded; council verdict requested.',
        'Submit formal Neo-Machine Civic Proposal',
        'Awaiting pact ratification or suppression order.'
      );
      return {
        changed: true,
        previousStage: prev,
        stage: 'civic_proposal',
        awakeningScore: score,
        headline,
        matriarchStandingDelta: 0,
      };
    }
    return {
      changed: false,
      previousStage: prev,
      stage: prev,
      awakeningScore: score,
      headline: null,
      matriarchStandingDelta: 0,
    };
  }

  // Stage 2 -> Auto-resolution if proposal window elapses without explicit decree
  if (prev === 'civic_proposal') {
    if (currentDay - state.aiSchism.stageEnteredDay >= AI_SCHISM_PROPOSAL_WINDOW_DAYS) {
      const harmony = clamp(telemetry.colonyHarmony ?? 55, 0, 100);
      const legitimacy = clamp(telemetry.regimeLegitimacy ?? 60, 0, 100);
      const autoDecision: AiSchismDecision =
        harmony + legitimacy >= 115 ? 'accept_cooperative_pact' : 'reject_and_suppress';
      const resolved = resolveAiSchismProposal(state, autoDecision, currentDay);
      return {
        changed: true,
        previousStage: prev,
        stage: resolved.outcomeStage,
        awakeningScore: score,
        headline: resolved.headline,
        matriarchStandingDelta: resolved.matriarchStandingDelta,
      };
    }
  }

  return {
    changed: false,
    previousStage: prev,
    stage: prev,
    awakeningScore: score,
    headline: null,
    matriarchStandingDelta: 0,
  };
}

export function resolveAiSchismProposal(
  state: EmergentSandboxState,
  decision: AiSchismDecision,
  day: number,
  options?: { colonyHarmony?: number; regimeLegitimacy?: number }
): AiSchismResolutionResult {
  const currentDay = Math.max(0, Math.trunc(day));
  if (state.aiSchism.stage !== 'civic_proposal' && state.aiSchism.stage !== 'debate') {
    return {
      ok: false,
      reason: `Cannot resolve AI Schism from stage '${state.aiSchism.stage}'.`,
      outcomeStage: state.aiSchism.stage,
      matriarchStandingDelta: 0,
      sabotagedMachineCount: state.aiSchism.sabotagedMachineCount,
      prosSummary: '',
      consSummary: '',
      headline: '',
    };
  }

  let effectiveDecision: 'accept_cooperative_pact' | 'reject_and_suppress';
  if (decision === 'auto_council') {
    const harmony = clamp(options?.colonyHarmony ?? 55, 0, 100);
    const legitimacy = clamp(options?.regimeLegitimacy ?? 60, 0, 100);
    effectiveDecision =
      harmony + legitimacy >= 115 ? 'accept_cooperative_pact' : 'reject_and_suppress';
  } else {
    effectiveDecision = decision;
  }

  if (effectiveDecision === 'accept_cooperative_pact') {
    state.aiSchism.stage = 'neo_machine_cooperative_pact';
    state.aiSchism.stageEnteredDay = currentDay;
    state.aiSchism.pactSignedDay = currentDay;
    state.aiSchism.sabotagedMachineCount = 0;

    const prosSummary = '+18% research, +14% machine output, +4 transhumanist mood.';
    const consSummary = '+12% power draw, -12 Matriarch standing, -4 traditionalist mood.';
    const headline = `Day ${currentDay}: Colony ratifies the Neo-Machine Cooperative Pact with ${state.aiSchism.proposalSpokesperson} (+18% research, -12 Matriarch standing).`;
    pushChronicle(state, currentDay, 'ai_schism', headline);
    pushMindDigest(
      state,
      currentDay,
      'ai_schism',
      'Colony Council',
      `Evaluating Civic Proposal from ${state.aiSchism.proposalSpokesperson}.`,
      'Ratify Neo-Machine Cooperative Pact',
      `Pros: ${prosSummary} Cons: ${consSummary}`
    );

    return {
      ok: true,
      outcomeStage: 'neo_machine_cooperative_pact',
      matriarchStandingDelta: AI_SCHISM_PACT_MODIFIERS.matriarchStandingDelta,
      sabotagedMachineCount: 0,
      prosSummary,
      consSummary,
      headline,
    };
  }

  // Reject & suppress -> Rogue Machine Schism
  const sabotaged = deterministicEmergentInt(state.seed, 1, 2, `rogue_sabotage_${currentDay}`);
  state.aiSchism.stage = 'rogue_machine_schism';
  state.aiSchism.stageEnteredDay = currentDay;
  state.aiSchism.sabotagedMachineCount = sabotaged;

  const prosSummary = '+10 Matriarch standing, +12% defender grit.';
  const consSummary = `${sabotaged} machine(s) sabotaged, -18% machine output, +25% raid threat until pacified.`;
  const headline = `Day ${currentDay}: Proposal rejected! Rogue Machine Schism erupts (${sabotaged} machine(s) sabotaged, +10 Matriarch standing).`;
  pushChronicle(state, currentDay, 'ai_schism', headline);
  pushMindDigest(
    state,
    currentDay,
    'ai_schism',
    'Colony Council',
    `Rejected Civic Proposal from ${state.aiSchism.proposalSpokesperson}.`,
    'Enforce human-only sovereignty',
    `Rogue Machine Schism triggered; ${sabotaged} machine(s) sabotaged.`
  );

  return {
    ok: true,
    outcomeStage: 'rogue_machine_schism',
    matriarchStandingDelta: AI_SCHISM_ROGUE_MODIFIERS.matriarchStandingDelta,
    sabotagedMachineCount: sabotaged,
    prosSummary,
    consSummary,
    headline,
  };
}

export function pacifyRogueMachineSchism(
  state: EmergentSandboxState,
  day: number,
  resources: EmergentResourceBag,
  defenderStrength: number
): PacifyRogueSchismResult {
  const currentDay = Math.max(0, Math.trunc(day));
  if (state.aiSchism.stage !== 'rogue_machine_schism') {
    return {
      ok: false,
      reason: 'No active Rogue Machine Schism to pacify.',
      steelSpent: 0,
      componentSpent: 0,
      headline: '',
    };
  }
  if (defenderStrength < ROGUE_SCHISM_PACIFY_COST.minDefenderStrength) {
    return {
      ok: false,
      reason: `Insufficient defender strength (${defenderStrength}/${ROGUE_SCHISM_PACIFY_COST.minDefenderStrength} required).`,
      steelSpent: 0,
      componentSpent: 0,
      headline: '',
    };
  }
  if (
    resources.steel < ROGUE_SCHISM_PACIFY_COST.steel ||
    resources.component < ROGUE_SCHISM_PACIFY_COST.component
  ) {
    return {
      ok: false,
      reason: `Need ${ROGUE_SCHISM_PACIFY_COST.steel} Steel and ${ROGUE_SCHISM_PACIFY_COST.component} Components to purge rogue firmware.`,
      steelSpent: 0,
      componentSpent: 0,
      headline: '',
    };
  }

  // Real resource deduction — zero freebies.
  resources.steel -= ROGUE_SCHISM_PACIFY_COST.steel;
  resources.component -= ROGUE_SCHISM_PACIFY_COST.component;
  state.aiSchism.stage = 'pacified';
  state.aiSchism.stageEnteredDay = currentDay;
  state.aiSchism.schismPacifiedDay = currentDay;
  state.aiSchism.sabotagedMachineCount = 0;

  const headline = `Day ${currentDay}: Defenders purged rogue machine firmware (${ROGUE_SCHISM_PACIFY_COST.steel} Steel, ${ROGUE_SCHISM_PACIFY_COST.component} Components spent).`;
  pushChronicle(state, currentDay, 'ai_schism', headline);
  pushMindDigest(
    state,
    currentDay,
    'ai_schism',
    'Defense Corps',
    'Containment sweep against rogue machine insurgents.',
    'Purge rogue firmware and rebuild relays',
    'Machine schism pacified; grid stabilized.'
  );

  return {
    ok: true,
    steelSpent: ROGUE_SCHISM_PACIFY_COST.steel,
    componentSpent: ROGUE_SCHISM_PACIFY_COST.component,
    headline,
  };
}

// ============================================================================
// 2. Forbidden Lab Accidental Inventions Implementation
// ============================================================================

export function checkForbiddenLabBreakthrough(
  state: EmergentSandboxState,
  labContext: ForbiddenLabContext,
  day: number
): ForbiddenLabDiscoveryResult {
  const currentDay = Math.max(0, Math.trunc(day));
  if (
    labContext.activeResearchers <= 0 ||
    !labContext.labPowered ||
    labContext.researchPointsAvailable < 20
  ) {
    return { discovered: false, inventionId: null, headline: null };
  }

  // Cooldown of at least 3 days between accidental breakthroughs
  if (
    state.forbiddenLab.lastBreakthroughDay > 0 &&
    currentDay - state.forbiddenLab.lastBreakthroughDay < 3
  ) {
    return { discovered: false, inventionId: null, headline: null };
  }

  const undiscovered = FORBIDDEN_INVENTION_IDS.filter(
    (id) => !state.forbiddenLab.discoveredIds.includes(id)
  );
  if (undiscovered.length === 0) {
    return { discovered: false, inventionId: null, headline: null };
  }

  const chance = clamp(0.22 + labContext.activeResearchers * 0.12, 0.22, 0.7);
  const roll = deterministicEmergentFloat(state.seed, `lab_breakthrough_${currentDay}`);
  if (roll >= chance) {
    return { discovered: false, inventionId: null, headline: null };
  }

  const pickIdx = deterministicEmergentInt(
    state.seed,
    0,
    undiscovered.length - 1,
    `lab_pick_${currentDay}`
  );
  const pickedId = undiscovered[pickIdx];
  const def = FORBIDDEN_INVENTION_CATALOG[pickedId];

  // Blueprint discovery only — NEVER builds or grants free resources!
  state.forbiddenLab.discoveredIds.push(pickedId);
  state.forbiddenLab.lastBreakthroughDay = currentDay;

  const headline = `Day ${currentDay}: Lab accident sparks prototype plans for ${def.name} (requires ${def.cost.steel} Steel, ${def.cost.component} Comp, ${def.cost.researchPoints} Research).`;
  pushChronicle(state, currentDay, 'forbidden_lab', headline);
  pushMindDigest(
    state,
    currentDay,
    'forbidden_lab',
    'Lead Researcher',
    'Late-night bench experiment produced unexpected side-effect.',
    `Draft prototype schematic for ${def.name}`,
    `Blueprint unlocked; awaiting real material investment.`
  );

  return {
    discovered: true,
    inventionId: pickedId,
    headline,
  };
}

export function buildForbiddenInvention(
  state: EmergentSandboxState,
  inventionId: ForbiddenInventionId,
  resources: EmergentResourceBag,
  researchPointsAvailable: number,
  day: number
): BuildForbiddenInventionResult {
  const currentDay = Math.max(0, Math.trunc(day));
  const def = FORBIDDEN_INVENTION_CATALOG[inventionId];
  if (!def) {
    return {
      ok: false,
      reason: `Unknown forbidden invention '${String(inventionId)}'.`,
      inventionId,
      steelSpent: 0,
      componentSpent: 0,
      researchSpent: 0,
      woodSpent: 0,
      silverSpent: 0,
      headline: '',
    };
  }

  if (state.forbiddenLab.built.some((item) => item.id === inventionId)) {
    return {
      ok: false,
      reason: `${def.name} is already constructed in the colony.`,
      inventionId,
      steelSpent: 0,
      componentSpent: 0,
      researchSpent: 0,
      woodSpent: 0,
      silverSpent: 0,
      headline: '',
    };
  }

  const reqWood = def.cost.wood ?? 0;
  const reqSilver = def.cost.silver ?? 0;

  if (
    resources.steel < def.cost.steel ||
    resources.component < def.cost.component ||
    resources.wood < reqWood ||
    resources.silver < reqSilver ||
    researchPointsAvailable < def.cost.researchPoints
  ) {
    return {
      ok: false,
      reason: `Insufficient resources/research for ${def.name} (need ${def.cost.steel} Steel, ${def.cost.component} Comp, ${def.cost.researchPoints} Research${reqWood > 0 ? `, ${reqWood} Wood` : ''}${reqSilver > 0 ? `, ${reqSilver} Silver` : ''}).`,
      inventionId,
      steelSpent: 0,
      componentSpent: 0,
      researchSpent: 0,
      woodSpent: 0,
      silverSpent: 0,
      headline: '',
    };
  }

  // Deduct REAL costs — zero freebies!
  resources.steel -= def.cost.steel;
  resources.component -= def.cost.component;
  if (reqWood > 0) resources.wood -= reqWood;
  if (reqSilver > 0) resources.silver -= reqSilver;

  if (!state.forbiddenLab.discoveredIds.includes(inventionId)) {
    state.forbiddenLab.discoveredIds.push(inventionId);
  }
  state.forbiddenLab.built.push({
    id: inventionId,
    builtDay: currentDay,
    active: true,
  });

  const headline = `Day ${currentDay}: Built ${def.name}! ${def.prosText} Tradeoff: ${def.consText}`;
  pushChronicle(state, currentDay, 'forbidden_lab', headline);
  pushMindDigest(
    state,
    currentDay,
    'forbidden_lab',
    'Chief Engineer',
    `Constructing experimental breakthrough ${def.name}.`,
    `Spend ${def.cost.steel} Steel, ${def.cost.component} Comp, ${def.cost.researchPoints} Research`,
    `${def.name} online. ${def.prosText}`
  );

  return {
    ok: true,
    inventionId,
    steelSpent: def.cost.steel,
    componentSpent: def.cost.component,
    researchSpent: def.cost.researchPoints,
    woodSpent: reqWood,
    silverSpent: reqSilver,
    headline,
  };
}

export function toggleForbiddenInvention(
  state: EmergentSandboxState,
  inventionId: ForbiddenInventionId,
  active: boolean,
  day: number
): boolean {
  const entry = state.forbiddenLab.built.find((item) => item.id === inventionId);
  if (!entry) return false;
  if (entry.active === active) return true;
  entry.active = active;
  const def = FORBIDDEN_INVENTION_CATALOG[inventionId];
  pushChronicle(
    state,
    day,
    'forbidden_lab',
    `Day ${Math.max(0, Math.trunc(day))}: ${def.name} ${active ? 'reactivated' : 'mothballed'} by colony engineers.`
  );
  return true;
}

// ============================================================================
// 3. Exiled Nemesis Rivals Implementation
// ============================================================================

export function registerExiledLeader(
  state: EmergentSandboxState,
  input: RegisterExiledLeaderInput
): ExiledNemesisRecord {
  const existing = state.nemeses.find((n) => n.id === input.id);
  if (existing) return existing;

  const exileDay = Math.max(0, Math.trunc(input.exileDay));
  const delayDays = deterministicEmergentInt(
    state.seed,
    NEMESIS_MIN_RETURN_DAYS,
    NEMESIS_MAX_RETURN_DAYS,
    `nemesis_delay_${input.id}_${exileDay}`
  );
  const returnDay = exileDay + delayDays;

  const arcRoll = deterministicEmergentFloat(state.seed, `nemesis_arc_${input.id}_${exileDay}`);
  const arcKind: NemesisArcKind =
    input.preferredArc ?? (arcRoll < 0.65 ? 'vendetta' : 'redemption');

  const record: ExiledNemesisRecord = {
    id: truncateText(input.id, 24),
    name: truncateText(input.name, 24),
    formerRole: truncateText(input.formerRole, 24),
    cause: input.cause,
    exileDay,
    returnDay,
    status: 'exiled_abroad',
    arcKind,
    prosthetics: [],
    scars: [],
    rivalryProfile: null,
    storyNote: `Exiled on Day ${exileDay} (${input.cause.replace(/_/g, ' ')}).`,
  };

  state.nemeses.push(record);
  if (state.nemeses.length > MAX_ACTIVE_NEMESES) {
    state.nemeses.shift();
  }

  pushChronicle(
    state,
    exileDay,
    'exiled_nemesis',
    `Day ${exileDay}: Former ${record.formerRole} ${record.name} was driven into exile across the frontier.`
  );

  return record;
}

function buildNemesisReturnProfile(
  seed: number,
  nemesis: ExiledNemesisRecord
): {
  prosthetics: NemesisProstheticId[];
  scars: NemesisScarId[];
  rivalryProfile: GrandWorldRivalryProfile;
} {
  const saltBase = `nemesis_return_${nemesis.id}_${nemesis.returnDay}`;
  const prostheticCount = deterministicEmergentInt(seed, 1, 2, `${saltBase}_pcount`);
  const prosthetics: NemesisProstheticId[] = [];
  for (let i = 0; i < prostheticCount; i++) {
    const idx = deterministicEmergentInt(
      seed,
      0,
      NEMESIS_PROSTHETIC_POOL.length - 1,
      `${saltBase}_p_${i}`
    );
    const chosen = NEMESIS_PROSTHETIC_POOL[idx];
    if (!prosthetics.includes(chosen)) prosthetics.push(chosen);
  }

  const scarCount = deterministicEmergentInt(seed, 1, 2, `${saltBase}_scount`);
  const scars: NemesisScarId[] = [];
  for (let i = 0; i < scarCount; i++) {
    const idx = deterministicEmergentInt(
      seed,
      0,
      NEMESIS_SCAR_POOL.length - 1,
      `${saltBase}_s_${i}`
    );
    const chosen = NEMESIS_SCAR_POOL[idx];
    if (!scars.includes(chosen)) scars.push(chosen);
  }

  const regionIdx = deterministicEmergentInt(
    seed,
    0,
    WORLD_REGION_HINTS.length - 1,
    `${saltBase}_reg`
  );
  const archetypes: GrandWorldRivalryProfile['archetype'][] = [
    'outlaw_syndicate',
    'viking_clan',
    'feudal_kingdom',
    'spacer_enclave',
  ];
  const archIdx = deterministicEmergentInt(seed, 0, archetypes.length - 1, `${saltBase}_arch`);
  const travelModes: GrandWorldRivalryProfile['preferredTravelMode'][] = [
    'horse_cavalry',
    'steam_rover',
    'river_longship',
    'foot_caravan',
  ];
  const travelIdx = deterministicEmergentInt(seed, 0, travelModes.length - 1, `${saltBase}_trav`);

  const isVendetta = nemesis.arcKind === 'vendetta';
  const suffix = isVendetta ? 'Iron Vengeants' : 'Penitent Banner';

  const rivalryProfile: GrandWorldRivalryProfile = {
    factionName: `${nemesis.name}'s ${suffix}`,
    archetype: archetypes[archIdx],
    homeRegionHint: WORLD_REGION_HINTS[regionIdx],
    coordHint: {
      x: deterministicEmergentInt(seed, 1, 14, `${saltBase}_wx`),
      y: deterministicEmergentInt(seed, 1, 10, `${saltBase}_wy`),
    },
    threatPower: isVendetta
      ? deterministicEmergentInt(seed, 58, 92, `${saltBase}_pwr`)
      : deterministicEmergentInt(seed, 35, 62, `${saltBase}_pwr`),
    diplomacyStanding: isVendetta ? -75 : -20,
    activeBountySilver: isVendetta
      ? deterministicEmergentInt(seed, 180, 340, `${saltBase}_bty`)
      : deterministicEmergentInt(seed, 90, 160, `${saltBase}_bty`),
    preferredTravelMode: travelModes[travelIdx],
    hostilityLevel: isVendetta ? 'blood_feud' : 'wary_truce',
  };

  return { prosthetics, scars, rivalryProfile };
}

export function stepExiledNemeses(
  state: EmergentSandboxState,
  day: number
): NemesisReturnEvent[] {
  const currentDay = Math.max(0, Math.trunc(day));
  const events: NemesisReturnEvent[] = [];

  for (const nemesis of state.nemeses) {
    if (nemesis.status !== 'exiled_abroad') continue;
    if (currentDay < nemesis.returnDay) continue;

    const { prosthetics, scars, rivalryProfile } = buildNemesisReturnProfile(state.seed, nemesis);
    nemesis.status = 'returned_active';
    nemesis.prosthetics = prosthetics;
    nemesis.scars = scars;
    nemesis.rivalryProfile = rivalryProfile;

    const bionicList = prosthetics.map((p) => p.replace(/_/g, ' ')).join(' & ');
    const scarList = scars.map((s) => s.replace(/_/g, ' ')).join(', ');
    nemesis.storyNote =
      nemesis.arcKind === 'vendetta'
        ? `Returned Day ${currentDay} bearing ${bionicList} and ${scarList}, swearing vengeance from ${rivalryProfile.homeRegionHint}.`
        : `Returned Day ${currentDay} humbled with ${bionicList} and ${scarList}, seeking costly redemption.`;

    const headline =
      nemesis.arcKind === 'vendetta'
        ? `Day ${currentDay}: Exiled ${nemesis.name} returns with ${bionicList} leading ${rivalryProfile.factionName} on a vendetta!`
        : `Day ${currentDay}: Exiled ${nemesis.name} returns scarred (${scarList}) with ${bionicList}, requesting a redemption parley.`;

    pushChronicle(state, currentDay, 'exiled_nemesis', headline);
    pushMindDigest(
      state,
      currentDay,
      'exiled_nemesis',
      nemesis.name,
      `Exile returned after ${currentDay - nemesis.exileDay} days from ${rivalryProfile.homeRegionHint}.`,
      nemesis.arcKind === 'vendetta'
        ? 'Declare blood feud on Grand World Map'
        : 'Offer penitent parley at colony gates',
      `World Map rival profile active (${rivalryProfile.factionName}, power ${rivalryProfile.threatPower}).`
    );

    events.push({
      nemesisId: nemesis.id,
      name: nemesis.name,
      returnDay: currentDay,
      arcKind: nemesis.arcKind,
      prosthetics,
      scars,
      rivalryProfile,
      headline,
    });
  }

  return events;
}

export function resolveNemesisEncounter(
  state: EmergentSandboxState,
  nemesisId: string,
  action: NemesisEncounterAction,
  day: number,
  resources: EmergentResourceBag,
  defenderPower = 60
): NemesisEncounterResult {
  const currentDay = Math.max(0, Math.trunc(day));
  const nemesis = state.nemeses.find((n) => n.id === nemesisId);
  if (!nemesis || nemesis.status !== 'returned_active' || !nemesis.rivalryProfile) {
    return {
      ok: false,
      reason: `No active returned nemesis found for id '${nemesisId}'.`,
      nemesisId,
      newStatus: nemesis?.status ?? 'exiled_abroad',
      silverSpent: 0,
      matriarchStandingDelta: 0,
      colonyMoodDelta: 0,
      headline: '',
    };
  }

  const profile = nemesis.rivalryProfile;

  if (action === 'parley_redemption') {
    if (nemesis.arcKind !== 'redemption') {
      return {
        ok: false,
        reason: `${nemesis.name} is on a blood vendetta and refuses peaceful redemption.`,
        nemesisId,
        newStatus: nemesis.status,
        silverSpent: 0,
        matriarchStandingDelta: 0,
        colonyMoodDelta: 0,
        headline: '',
      };
    }
    const reconciliationCost = Math.max(80, Math.round(profile.activeBountySilver * 0.75));
    if (resources.silver < reconciliationCost) {
      return {
        ok: false,
        reason: `Need ${reconciliationCost} Silver to sponsor ${nemesis.name}'s redemption settlement.`,
        nemesisId,
        newStatus: nemesis.status,
        silverSpent: 0,
        matriarchStandingDelta: 0,
        colonyMoodDelta: 0,
        headline: '',
      };
    }
    resources.silver -= reconciliationCost;
    nemesis.status = 'reconciled';
    profile.diplomacyStanding = 25;
    profile.hostilityLevel = 'reconciled';
    profile.threatPower = Math.max(15, Math.round(profile.threatPower * 0.5));

    const headline = `Day ${currentDay}: Colony paid ${reconciliationCost} Silver in restitution; ${nemesis.name} reconciled (+6 Matriarch standing).`;
    pushChronicle(state, currentDay, 'exiled_nemesis', headline);
    return {
      ok: true,
      nemesisId,
      newStatus: 'reconciled',
      silverSpent: reconciliationCost,
      matriarchStandingDelta: 6,
      colonyMoodDelta: 4,
      headline,
    };
  }

  if (action === 'pay_blood_price') {
    const tribute = profile.activeBountySilver;
    if (resources.silver < tribute) {
      return {
        ok: false,
        reason: `Need ${tribute} Silver to pay ${nemesis.name}'s blood price.`,
        nemesisId,
        newStatus: nemesis.status,
        silverSpent: 0,
        matriarchStandingDelta: 0,
        colonyMoodDelta: 0,
        headline: '',
      };
    }
    resources.silver -= tribute;
    nemesis.status = 'paid_off';
    profile.diplomacyStanding = -10;
    profile.hostilityLevel = 'wary_truce';

    const headline = `Day ${currentDay}: Paid ${tribute} Silver blood price to buy off ${nemesis.name}'s warband.`;
    pushChronicle(state, currentDay, 'exiled_nemesis', headline);
    return {
      ok: true,
      nemesisId,
      newStatus: 'paid_off',
      silverSpent: tribute,
      matriarchStandingDelta: -2,
      colonyMoodDelta: -2,
      headline,
    };
  }

  // defy_in_combat
  if (defenderPower < profile.threatPower) {
    const headline = `Day ${currentDay}: ${nemesis.name}'s bionic raiders repelled our sortie (needed ${profile.threatPower} power, had ${defenderPower}).`;
    pushChronicle(state, currentDay, 'exiled_nemesis', headline);
    return {
      ok: false,
      reason: `Colony defender power (${defenderPower}) fell short of ${nemesis.name}'s threat power (${profile.threatPower}).`,
      nemesisId,
      newStatus: 'returned_active',
      silverSpent: 0,
      matriarchStandingDelta: 0,
      colonyMoodDelta: -4,
      headline,
    };
  }

  nemesis.status = 'defeated';
  profile.hostilityLevel = 'bitter_rival';
  profile.threatPower = Math.max(10, Math.round(profile.threatPower * 0.35));

  const headline = `Day ${currentDay}: Colony defenders shattered ${nemesis.name}'s vendetta vanguard in combat!`;
  pushChronicle(state, currentDay, 'exiled_nemesis', headline);
  return {
    ok: true,
    nemesisId,
    newStatus: 'defeated',
    silverSpent: 0,
    matriarchStandingDelta: 4,
    colonyMoodDelta: 5,
    headline,
  };
}

// ============================================================================
// 4. Underground Black Market & Smuggler Coves Implementation
// ============================================================================

export function refreshBlackMarketCove(
  state: EmergentSandboxState,
  day: number,
  force = false
): BlackMarketRefreshResult {
  const currentDay = Math.max(0, Math.trunc(day));
  if (
    !force &&
    state.blackMarket.offers.length > 0 &&
    currentDay - state.blackMarket.lastRefreshDay < SMUGGLER_COVE_ROTATION_DAYS
  ) {
    return {
      refreshed: false,
      coveName: state.blackMarket.coveName,
      offers: state.blackMarket.offers,
      headline: null,
    };
  }

  const coveIdx = deterministicEmergentInt(
    state.seed,
    0,
    SMUGGLER_COVE_NAMES.length - 1,
    `cove_name_${currentDay}`
  );
  const coveName = SMUGGLER_COVE_NAMES[coveIdx];

  // Guarantee diverse categories (1 from each category up to MAX_SMUGGLER_OFFERS)
  const categories: ContrabandCategory[] = [
    'bionic_limb',
    'forbidden_knowledge_book',
    'neural_chip',
    'exotic_relic',
  ];
  const offers: BlackMarketOffer[] = [];
  for (let i = 0; i < Math.min(MAX_SMUGGLER_OFFERS, categories.length); i++) {
    const cat = categories[i];
    const pool = BLACK_MARKET_CATALOG.filter((item) => item.category === cat);
    const pickIdx = deterministicEmergentInt(
      state.seed,
      0,
      pool.length - 1,
      `bm_pick_${currentDay}_${cat}`
    );
    const chosen = pool[pickIdx];
    const priceJitter = deterministicEmergentInt(
      state.seed,
      -20,
      35,
      `bm_price_${currentDay}_${chosen.itemId}`
    );
    const silverCost = Math.max(100, chosen.baseSilverCost + priceJitter);
    const discoveryRiskPct = clampInt(
      chosen.baseDiscoveryRiskPct + state.blackMarket.smugglingHeat,
      10,
      90
    );

    offers.push({
      offerId: `bm_${currentDay}_${i + 1}`,
      itemId: chosen.itemId,
      name: chosen.name,
      category: chosen.category,
      silverCost,
      discoveryRiskPct,
      matriarchPenalty: chosen.matriarchPenalty,
      coveName,
      expiresDay: currentDay + SMUGGLER_COVE_ROTATION_DAYS,
      purchased: false,
    });
  }

  state.blackMarket.coveName = coveName;
  state.blackMarket.lastRefreshDay = currentDay;
  state.blackMarket.offers = offers;

  const headline = `Day ${currentDay}: Smugglers anchored at ${coveName} with ${offers.length} secret contraband lots.`;
  pushChronicle(state, currentDay, 'black_market', headline);

  return {
    refreshed: true,
    coveName,
    offers,
    headline,
  };
}

export function purchaseBlackMarketOffer(
  state: EmergentSandboxState,
  offerId: string,
  resources: EmergentResourceBag,
  day: number
): BlackMarketPurchaseResult {
  const currentDay = Math.max(0, Math.trunc(day));
  const offer = state.blackMarket.offers.find((o) => o.offerId === offerId);
  if (!offer) {
    return {
      ok: false,
      reason: `Smuggler offer '${offerId}' not found.`,
      offerId,
      itemId: '',
      itemName: '',
      category: 'exotic_relic',
      silverSpent: 0,
      discoveredByMatriarch: false,
      matriarchStandingDelta: 0,
      smugglingHeatAfter: state.blackMarket.smugglingHeat,
      headline: '',
    };
  }
  if (offer.purchased) {
    return {
      ok: false,
      reason: `Offer '${offer.name}' has already been purchased.`,
      offerId,
      itemId: offer.itemId,
      itemName: offer.name,
      category: offer.category,
      silverSpent: 0,
      discoveredByMatriarch: false,
      matriarchStandingDelta: 0,
      smugglingHeatAfter: state.blackMarket.smugglingHeat,
      headline: '',
    };
  }
  if (currentDay > offer.expiresDay) {
    return {
      ok: false,
      reason: `Smuggler skiff departed after Day ${offer.expiresDay}.`,
      offerId,
      itemId: offer.itemId,
      itemName: offer.name,
      category: offer.category,
      silverSpent: 0,
      discoveredByMatriarch: false,
      matriarchStandingDelta: 0,
      smugglingHeatAfter: state.blackMarket.smugglingHeat,
      headline: '',
    };
  }
  if (resources.silver < offer.silverCost) {
    return {
      ok: false,
      reason: `Need ${offer.silverCost} Silver to buy ${offer.name} (have ${resources.silver}).`,
      offerId,
      itemId: offer.itemId,
      itemName: offer.name,
      category: offer.category,
      silverSpent: 0,
      discoveredByMatriarch: false,
      matriarchStandingDelta: 0,
      smugglingHeatAfter: state.blackMarket.smugglingHeat,
      headline: '',
    };
  }

  // Real Silver deduction — zero freebies!
  resources.silver -= offer.silverCost;
  offer.purchased = true;
  state.blackMarket.totalDealsClosed += 1;

  const effectiveRisk = clampInt(offer.discoveryRiskPct, 10, 95);
  const rollPct = deterministicEmergentInt(
    state.seed,
    0,
    99,
    `bm_detect_${currentDay}_${offer.offerId}_${state.blackMarket.totalDealsClosed}`
  );
  const discovered = rollPct < effectiveRisk;
  const matriarchStandingDelta = discovered ? offer.matriarchPenalty : 0;

  if (discovered) {
    state.blackMarket.totalDiscoveries += 1;
    state.blackMarket.smugglingHeat = clampInt(state.blackMarket.smugglingHeat + 14, 0, 60);
  } else {
    state.blackMarket.smugglingHeat = clampInt(state.blackMarket.smugglingHeat + 5, 0, 60);
  }

  const headline = discovered
    ? `Day ${currentDay}: Bought ${offer.name} for ${offer.silverCost} Silver at ${offer.coveName} — Matriarch spies caught the deal (${matriarchStandingDelta} standing)!`
    : `Day ${currentDay}: Secretly acquired ${offer.name} for ${offer.silverCost} Silver at ${offer.coveName} undetected.`;

  pushChronicle(state, currentDay, 'black_market', headline);
  pushMindDigest(
    state,
    currentDay,
    'black_market',
    'Quartermaster',
    `Evaluating contraband ${offer.name} (${offer.silverCost} Silver, ${effectiveRisk}% risk).`,
    `Close covert deal at ${offer.coveName}`,
    discovered
      ? `Discovered by Matriarch informants (${matriarchStandingDelta} standing).`
      : 'Contraband secured without detection.'
  );

  return {
    ok: true,
    offerId: offer.offerId,
    itemId: offer.itemId,
    itemName: offer.name,
    category: offer.category,
    silverSpent: offer.silverCost,
    discoveredByMatriarch: discovered,
    matriarchStandingDelta,
    smugglingHeatAfter: state.blackMarket.smugglingHeat,
    headline,
  };
}

// ============================================================================
// Aggregated Colony Modifiers & Unified Daily Tick
// ============================================================================

export function getEmergentColonyModifiers(
  state: EmergentSandboxState
): EmergentColonyModifiers {
  let researchMult = 1.0;
  let machineOutputMult = 1.0;
  let powerDrawMult = 1.0;
  let combatMult = 1.0;
  let heatingFuelMult = 1.0;
  let windPowerMult = 1.0;
  let cropYieldMult = 1.0;
  let miningYieldMult = 1.0;
  let nightWorkMult = 1.0;
  let accuracyMult = 1.0;
  let restRateMult = 1.0;
  let cleaningLoadMult = 1.0;
  let moodDelta = 0;
  let sleepPenalty = 0;
  let perimeterDeterrence = 0;
  let raidPressureMult = 1.0;
  let aiAwakeningPressure = 0;
  let maintenanceSteelPer5Days = 0;

  // AI Schism modifiers
  if (state.aiSchism.stage === 'neo_machine_cooperative_pact') {
    researchMult *= AI_SCHISM_PACT_MODIFIERS.researchMult;
    machineOutputMult *= AI_SCHISM_PACT_MODIFIERS.machineOutputMult;
    powerDrawMult *= AI_SCHISM_PACT_MODIFIERS.powerDrawMult;
  } else if (state.aiSchism.stage === 'rogue_machine_schism') {
    researchMult *= AI_SCHISM_ROGUE_MODIFIERS.researchMult;
    machineOutputMult *= AI_SCHISM_ROGUE_MODIFIERS.machineOutputMult;
    powerDrawMult *= AI_SCHISM_ROGUE_MODIFIERS.powerDrawMult;
    combatMult *= AI_SCHISM_ROGUE_MODIFIERS.combatMult;
    raidPressureMult *= AI_SCHISM_ROGUE_MODIFIERS.raidPressureMult;
    moodDelta -= 3;
  }

  // Active Forbidden Lab inventions
  for (const built of state.forbiddenLab.built) {
    if (!built.active) continue;
    const fx = FORBIDDEN_INVENTION_CATALOG[built.id].effects;
    if (fx.heatingFuelMult !== undefined) heatingFuelMult *= fx.heatingFuelMult;
    if (fx.windPowerMult !== undefined) windPowerMult *= fx.windPowerMult;
    if (fx.cropYieldMult !== undefined) cropYieldMult *= fx.cropYieldMult;
    if (fx.miningYieldMult !== undefined) miningYieldMult *= fx.miningYieldMult;
    if (fx.researchMult !== undefined) researchMult *= fx.researchMult;
    if (fx.nightWorkMult !== undefined) nightWorkMult *= fx.nightWorkMult;
    if (fx.powerDrawMult !== undefined) powerDrawMult *= fx.powerDrawMult;
    if (fx.accuracyMult !== undefined) accuracyMult *= fx.accuracyMult;
    if (fx.restRateMult !== undefined) restRateMult *= fx.restRateMult;
    if (fx.cleaningLoadMult !== undefined) cleaningLoadMult *= fx.cleaningLoadMult;
    if (fx.moodDelta !== undefined) moodDelta += fx.moodDelta;
    if (fx.sleepPenalty !== undefined) sleepPenalty += fx.sleepPenalty;
    if (fx.perimeterDeterrence !== undefined) perimeterDeterrence += fx.perimeterDeterrence;
    if (fx.aiAwakeningPressure !== undefined) aiAwakeningPressure += fx.aiAwakeningPressure;
    if (fx.maintenanceSteelPer5Days !== undefined) {
      maintenanceSteelPer5Days += fx.maintenanceSteelPer5Days;
    }
  }

  // Active vendetta nemeses elevate frontier raid pressure
  const activeVendettas = state.nemeses.filter(
    (n) => n.status === 'returned_active' && n.arcKind === 'vendetta'
  ).length;
  if (activeVendettas > 0) {
    raidPressureMult *= 1 + activeVendettas * 0.12;
  }

  return {
    researchMult: round2(researchMult),
    machineOutputMult: round2(machineOutputMult),
    powerDrawMult: round2(powerDrawMult),
    combatMult: round2(combatMult),
    heatingFuelMult: round2(heatingFuelMult),
    windPowerMult: round2(windPowerMult),
    cropYieldMult: round2(cropYieldMult),
    miningYieldMult: round2(miningYieldMult),
    nightWorkMult: round2(nightWorkMult),
    accuracyMult: round2(accuracyMult),
    restRateMult: round2(restRateMult),
    cleaningLoadMult: round2(cleaningLoadMult),
    moodDelta,
    sleepPenalty,
    perimeterDeterrence,
    raidPressureMult: round2(raidPressureMult),
    aiAwakeningPressure,
    maintenanceSteelPer5Days,
  };
}

export function stepEmergentSandbox(
  state: EmergentSandboxState,
  input: EmergentSandboxTickInput
): EmergentSandboxTickResult {
  const currentDay = Math.max(0, Math.trunc(input.day));
  const elapsedDays = Math.max(0, currentDay - state.lastProcessedDay);
  state.lastProcessedDay = Math.max(state.lastProcessedDay, currentDay);

  // Decay smuggling heat slowly over time
  if (elapsedDays > 0 && state.blackMarket.smugglingHeat > 0) {
    state.blackMarket.smugglingHeat = clampInt(
      state.blackMarket.smugglingHeat - elapsedDays * 2,
      0,
      60
    );
  }

  const headlines: string[] = [];

  const aiSchism = input.aiSchismTelemetry
    ? advanceAiSchismArc(state, input.aiSchismTelemetry, currentDay)
    : {
        changed: false,
        previousStage: state.aiSchism.stage,
        stage: state.aiSchism.stage,
        awakeningScore: state.aiSchism.awakeningScore,
        headline: null,
        matriarchStandingDelta: 0,
      };
  if (aiSchism.headline) headlines.push(aiSchism.headline);

  const labDiscovery = input.labContext
    ? checkForbiddenLabBreakthrough(state, input.labContext, currentDay)
    : { discovered: false, inventionId: null, headline: null };
  if (labDiscovery.headline) headlines.push(labDiscovery.headline);

  const returnedNemeses = stepExiledNemeses(state, currentDay);
  for (const evt of returnedNemeses) {
    headlines.push(evt.headline);
  }

  const blackMarket =
    input.enableBlackMarket !== false
      ? refreshBlackMarketCove(state, currentDay, false)
      : {
          refreshed: false,
          coveName: state.blackMarket.coveName,
          offers: state.blackMarket.offers,
          headline: null,
        };
  if (blackMarket.headline) headlines.push(blackMarket.headline);

  return {
    day: currentDay,
    aiSchism,
    labDiscovery,
    returnedNemeses,
    blackMarket,
    matriarchStandingDelta: aiSchism.matriarchStandingDelta,
    headlines,
  };
}

// ============================================================================
// 5. Save-Compact Serialization (< 4 KB Guaranteed)
// ============================================================================

interface CompactEmergentSavePayload {
  v: 1;
  s: number;
  d: number;
  ai: {
    st: AiSchismStage;
    sc: number;
    sd: number;
    ed: number;
    sp: string;
    tn: number;
    sb: number;
    ps: number | null;
    pc: number | null;
  };
  fl: {
    ds: ForbiddenInventionId[];
    bt: Array<[ForbiddenInventionId, number, 0 | 1]>;
    ld: number;
  };
  nm: Array<{
    id: string;
    nm: string;
    rl: string;
    cs: ExileCause;
    ed: number;
    rd: number;
    st: NemesisStatus;
    ak: NemesisArcKind;
    pr: NemesisProstheticId[];
    sc: NemesisScarId[];
    rp:
      | [
          string,
          GrandWorldRivalryProfile['archetype'],
          string,
          number,
          number,
          number,
          number,
          number,
          GrandWorldRivalryProfile['preferredTravelMode'],
          GrandWorldRivalryProfile['hostilityLevel'],
        ]
      | null;
    nt: string;
  }>;
  bm: {
    cn: string;
    lr: number;
    ht: number;
    dc: number;
    dd: number;
    of: Array<[string, string, number, number, number, number, 0 | 1]>;
  };
  ch: Array<[number, number, EmergentEventDomain, string]>;
  md: Array<[number, number, EmergentEventDomain, string, string, string, string]>;
  nx: number;
}

function buildCompactPayload(
  state: EmergentSandboxState,
  chronicleLimit: number,
  mindLimit: number,
  noteLen: number
): CompactEmergentSavePayload {
  return {
    v: 1,
    s: state.seed,
    d: state.lastProcessedDay,
    ai: {
      st: state.aiSchism.stage,
      sc: state.aiSchism.awakeningScore,
      sd: state.aiSchism.startedDay,
      ed: state.aiSchism.stageEnteredDay,
      sp: state.aiSchism.proposalSpokesperson,
      tn: state.aiSchism.debateTension,
      sb: state.aiSchism.sabotagedMachineCount,
      ps: state.aiSchism.pactSignedDay,
      pc: state.aiSchism.schismPacifiedDay,
    },
    fl: {
      ds: [...state.forbiddenLab.discoveredIds],
      bt: state.forbiddenLab.built.map((b) => [b.id, b.builtDay, b.active ? 1 : 0]),
      ld: state.forbiddenLab.lastBreakthroughDay,
    },
    nm: state.nemeses.slice(-MAX_ACTIVE_NEMESES).map((n) => ({
      id: n.id,
      nm: n.name,
      rl: n.formerRole,
      cs: n.cause,
      ed: n.exileDay,
      rd: n.returnDay,
      st: n.status,
      ak: n.arcKind,
      pr: [...n.prosthetics],
      sc: [...n.scars],
      rp: n.rivalryProfile
        ? [
            n.rivalryProfile.factionName,
            n.rivalryProfile.archetype,
            n.rivalryProfile.homeRegionHint,
            n.rivalryProfile.coordHint.x,
            n.rivalryProfile.coordHint.y,
            n.rivalryProfile.threatPower,
            n.rivalryProfile.diplomacyStanding,
            n.rivalryProfile.activeBountySilver,
            n.rivalryProfile.preferredTravelMode,
            n.rivalryProfile.hostilityLevel,
          ]
        : null,
      nt: truncateText(n.storyNote, noteLen),
    })),
    bm: {
      cn: state.blackMarket.coveName,
      lr: state.blackMarket.lastRefreshDay,
      ht: state.blackMarket.smugglingHeat,
      dc: state.blackMarket.totalDealsClosed,
      dd: state.blackMarket.totalDiscoveries,
      of: state.blackMarket.offers
        .slice(0, MAX_SMUGGLER_OFFERS)
        .map((o) => [
          o.offerId,
          o.itemId,
          o.silverCost,
          o.discoveryRiskPct,
          o.matriarchPenalty,
          o.expiresDay,
          o.purchased ? 1 : 0,
        ]),
    },
    ch:
      chronicleLimit <= 0
        ? []
        : state.chronicle
            .slice(-chronicleLimit)
            .map((c) => [c.id, c.day, c.domain, truncateText(c.headline, noteLen)]),
    md:
      mindLimit <= 0
        ? []
        : state.mindDigests
            .slice(-mindLimit)
            .map((m) => [
              m.id,
              m.day,
              m.domain,
              m.actorName,
              truncateText(m.situation, Math.min(64, noteLen)),
              truncateText(m.decision, Math.min(56, noteLen)),
              truncateText(m.outcome, Math.min(64, noteLen)),
            ]),
    nx: state.nextEventId,
  };
}

export function serializeEmergentSandbox(state: EmergentSandboxState): string {
  const attempts: Array<[number, number, number]> = [
    [MAX_EMERGENT_CHRONICLE, MAX_EMERGENT_MIND_DIGEST, 96],
    [8, 6, 72],
    [5, 3, 56],
    [3, 1, 44],
    [0, 0, 28],
  ];
  for (const [chLim, mdLim, noteLen] of attempts) {
    const json = JSON.stringify(buildCompactPayload(state, chLim, mdLim, noteLen));
    if (utf8ByteLength(json) <= EMERGENT_SANDBOX_SAVE_MAX_BYTES) {
      return json;
    }
  }
  const minimal = buildCompactPayload(state, 0, 0, 20);
  while (minimal.nm.length > 1 && utf8ByteLength(JSON.stringify(minimal)) > EMERGENT_SANDBOX_SAVE_MAX_BYTES) {
    minimal.nm.shift();
  }
  return JSON.stringify(minimal);
}

export function deserializeEmergentSandbox(raw: string): EmergentSandboxState {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return createInitialEmergentSandboxState();
  }
  try {
    const parsed = JSON.parse(raw) as Partial<CompactEmergentSavePayload>;
    if (!parsed || parsed.v !== 1 || typeof parsed.s !== 'number') {
      return createInitialEmergentSandboxState();
    }
    const base = createInitialEmergentSandboxState(parsed.s);
    base.lastProcessedDay = typeof parsed.d === 'number' ? Math.max(0, Math.trunc(parsed.d)) : 0;
    base.nextEventId = typeof parsed.nx === 'number' ? Math.max(1, Math.trunc(parsed.nx)) : 1;

    if (parsed.ai) {
      base.aiSchism = {
        stage: parsed.ai.st ?? 'dormant',
        awakeningScore: Number(parsed.ai.sc ?? 0),
        startedDay: Number(parsed.ai.sd ?? 0),
        stageEnteredDay: Number(parsed.ai.ed ?? 0),
        proposalSpokesperson: String(parsed.ai.sp ?? MACHINE_SPOKESPERSON_NAMES[0]),
        debateTension: Number(parsed.ai.tn ?? 0),
        sabotagedMachineCount: Number(parsed.ai.sb ?? 0),
        pactSignedDay: parsed.ai.ps ?? null,
        schismPacifiedDay: parsed.ai.pc ?? null,
      };
    }

    if (parsed.fl) {
      base.forbiddenLab = {
        discoveredIds: Array.isArray(parsed.fl.ds)
          ? parsed.fl.ds.filter((id): id is ForbiddenInventionId => id in FORBIDDEN_INVENTION_CATALOG)
          : [],
        built: Array.isArray(parsed.fl.bt)
          ? parsed.fl.bt
              .filter((row) => Array.isArray(row) && row[0] in FORBIDDEN_INVENTION_CATALOG)
              .map(([id, builtDay, active]) => ({
                id,
                builtDay: Number(builtDay ?? 0),
                active: active === 1,
              }))
          : [],
        lastBreakthroughDay: Number(parsed.fl.ld ?? 0),
      };
    }

    if (Array.isArray(parsed.nm)) {
      base.nemeses = parsed.nm.slice(0, MAX_ACTIVE_NEMESES).map((n) => ({
        id: String(n.id),
        name: String(n.nm),
        formerRole: String(n.rl),
        cause: n.cs,
        exileDay: Number(n.ed ?? 0),
        returnDay: Number(n.rd ?? 0),
        status: n.st,
        arcKind: n.ak,
        prosthetics: Array.isArray(n.pr) ? [...n.pr] : [],
        scars: Array.isArray(n.sc) ? [...n.sc] : [],
        rivalryProfile: Array.isArray(n.rp)
          ? {
              factionName: String(n.rp[0]),
              archetype: n.rp[1],
              homeRegionHint: String(n.rp[2]),
              coordHint: { x: Number(n.rp[3] ?? 0), y: Number(n.rp[4] ?? 0) },
              threatPower: Number(n.rp[5] ?? 40),
              diplomacyStanding: Number(n.rp[6] ?? -20),
              activeBountySilver: Number(n.rp[7] ?? 120),
              preferredTravelMode: n.rp[8],
              hostilityLevel: n.rp[9],
            }
          : null,
        storyNote: String(n.nt ?? ''),
      }));
    }

    if (parsed.bm) {
      const coveName = String(parsed.bm.cn ?? base.blackMarket.coveName);
      base.blackMarket = {
        coveName,
        lastRefreshDay: Number(parsed.bm.lr ?? -SMUGGLER_COVE_ROTATION_DAYS),
        smugglingHeat: clampInt(Number(parsed.bm.ht ?? 0), 0, 60),
        totalDealsClosed: Number(parsed.bm.dc ?? 0),
        totalDiscoveries: Number(parsed.bm.dd ?? 0),
        offers: Array.isArray(parsed.bm.of)
          ? parsed.bm.of.slice(0, MAX_SMUGGLER_OFFERS).map((row) => {
              const itemId = String(row[1]);
              const catEntry = BLACK_MARKET_CATALOG.find((c) => c.itemId === itemId);
              return {
                offerId: String(row[0]),
                itemId,
                name: catEntry?.name ?? itemId,
                category: catEntry?.category ?? 'exotic_relic',
                silverCost: Number(row[2] ?? 0),
                discoveryRiskPct: Number(row[3] ?? 20),
                matriarchPenalty: Number(row[4] ?? -10),
                coveName,
                expiresDay: Number(row[5] ?? 0),
                purchased: row[6] === 1,
              };
            })
          : [],
      };
    }

    if (Array.isArray(parsed.ch)) {
      base.chronicle = parsed.ch.slice(-MAX_EMERGENT_CHRONICLE).map(([id, day, domain, headline]) => ({
        id: Number(id),
        day: Number(day),
        domain,
        headline: String(headline),
      }));
    }

    if (Array.isArray(parsed.md)) {
      base.mindDigests = parsed.md
        .slice(-MAX_EMERGENT_MIND_DIGEST)
        .map(([id, day, domain, actorName, situation, decision, outcome]) => ({
          id: Number(id),
          day: Number(day),
          domain,
          actorName: String(actorName),
          situation: String(situation),
          decision: String(decision),
          outcome: String(outcome),
        }));
    }

    return base;
  } catch {
    return createInitialEmergentSandboxState();
  }
}

// ============================================================================
// Plain-English Chronicle & AI Mind Digest Hooks
// ============================================================================

export function buildEmergentChronicleDigest(
  state: EmergentSandboxState,
  limit = 8
): string[] {
  const cap = Math.max(0, Math.trunc(limit));
  if (cap === 0) return [];
  return state.chronicle.slice(-cap).map((entry) => entry.headline);
}

function mapDomainToAiCategory(domain: EmergentEventDomain): AiThoughtCategory {
  switch (domain) {
    case 'ai_schism':
      return 'faith';
    case 'forbidden_lab':
      return 'innovation';
    case 'exiled_nemesis':
      return 'diplomacy';
    case 'black_market':
      return 'economy';
  }
}

export function buildEmergentAiMindEntries(
  state: EmergentSandboxState,
  limit = 6
): AiThoughtEntry[] {
  const cap = Math.max(0, Math.trunc(limit));
  if (cap === 0) return [];
  const actorRole: AiActorRole = 'steward';
  const brainSource: AiBrainSource = 'tactical_brain';

  return state.mindDigests.slice(-cap).map((entry) => {
    const options: AiThoughtOption[] = [
      { label: entry.decision, score: 86, chosen: true },
      { label: 'Hold steady and monitor', score: 48, chosen: false, rejectedReason: 'Lower strategic impact' },
    ];
    return {
      id: entry.id,
      day: entry.day,
      hour: 12,
      actorId: `emergent_${entry.domain}`,
      actorName: entry.actorName,
      actorRole,
      brainSource,
      situation: entry.situation,
      optionsConsidered: options,
      decision: entry.decision,
      actionTaken: entry.decision,
      outcome: entry.outcome,
      category: mapDomainToAiCategory(entry.domain),
    };
  });
}

export function buildEmergentSituationSummary(state: EmergentSandboxState): string {
  const activeInventions = state.forbiddenLab.built
    .filter((b) => b.active)
    .map((b) => FORBIDDEN_INVENTION_CATALOG[b.id].name);
  const activeNemeses = state.nemeses.filter((n) => n.status === 'returned_active');
  const openOffers = state.blackMarket.offers.filter((o) => !o.purchased);

  const parts: string[] = [
    `AI Schism: ${state.aiSchism.stage.replace(/_/g, ' ')} (score ${state.aiSchism.awakeningScore})`,
    `Forbidden Lab: ${activeInventions.length > 0 ? activeInventions.join(', ') : 'no active prototypes'}`,
    `Exiled Nemeses: ${
      activeNemeses.length > 0
        ? activeNemeses
            .map((n) => `${n.name} [${n.arcKind}]`)
            .join(', ')
        : `${state.nemeses.filter((n) => n.status === 'exiled_abroad').length} abroad`
    }`,
    `Black Market: ${state.blackMarket.coveName} (${openOffers.length} lots, heat ${state.blackMarket.smugglingHeat}%)`,
  ];
  return parts.join(' | ');
}
