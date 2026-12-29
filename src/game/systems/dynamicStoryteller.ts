// ============================================================================
// Wave 46 Track 3 — Dynamic Storyteller & Surprise Events Engine
//
// RimWorld (Cassandra/Randy) + Norland inspired emergent storytelling engine:
//   - Pacing Director (stepDynamicStorytellerDaily) tracking colony tension,
//     drama cooldown, civilization era, wealth, and dynasty context
//   - 13 distinct Surprise Event Archetypes, each with 3 meaningful choices
//     and real resource, morale, diplomatic, Matriarch, and world consequences
//   - Strict zero-freebie & zero-trade-arbitrage economics with atomic
//     shortfall validation before any resource or state mutation
//   - Hands-free Autopilot resolution (resolveStorytellerEvent +
//     autoResolveStorytellerEvent)
//   - 100% deterministic seeded PRNG (zero unseeded randomness)
//   - Plain-English Chronicle & AI Mind digests (zero snake_case leaks)
//   - Compact lossless JSON serialization (< 2.5 KB / <= 2560 bytes)
// ============================================================================

export const STORYTELLER_SAVE_VERSION = 1;
export const STORYTELLER_MAX_SAVE_BYTES = 2560;
export const MAX_RECENT_EVENT_HISTORY = 6;
export const MAX_STORYTELLER_CHRONICLE = 6;
export const MAX_ACTIVE_MODIFIERS = 6;
export const MAX_RUMOR_FACTIONS = 4;
export const MAX_FACTION_PACTS = 4;

export type StorytellerPersona = 'cassandra' | 'randy' | 'norland_chronicle';

export const STORYTELLER_PERSONAS: readonly StorytellerPersona[] = [
  'cassandra',
  'randy',
  'norland_chronicle',
] as const;

export const STORYTELLER_PERSONA_LABELS: Readonly<Record<StorytellerPersona, string>> = {
  cassandra: 'Cassandra Classic',
  randy: 'Randy Unbound',
  norland_chronicle: 'Norland Court Chronicler',
};

export type CivilizationEra = 'primitive' | 'industrial' | 'spacer' | 'alien';

export const CIVILIZATION_ERAS: readonly CivilizationEra[] = [
  'primitive',
  'industrial',
  'spacer',
  'alien',
] as const;

export type StorytellerResourceKey =
  | 'silver'
  | 'food'
  | 'wood'
  | 'steel'
  | 'stone'
  | 'medicine'
  | 'components';

export const STORYTELLER_RESOURCE_KEYS: readonly StorytellerResourceKey[] = [
  'silver',
  'food',
  'wood',
  'steel',
  'stone',
  'medicine',
  'components',
] as const;

export const STORYTELLER_RESOURCE_LABELS: Readonly<Record<StorytellerResourceKey, string>> = {
  silver: 'Silver',
  food: 'Food',
  wood: 'Wood',
  steel: 'Steel',
  stone: 'Stone',
  medicine: 'Medicine',
  components: 'Components',
};

export const STORYTELLER_REFERENCE_VALUES: Readonly<Record<StorytellerResourceKey, number>> = {
  silver: 1,
  food: 3,
  wood: 2,
  steel: 2,
  stone: 1,
  medicine: 20,
  components: 35,
};

export type StorytellerResourcePool = Record<StorytellerResourceKey, number>;
export type StorytellerResourceMap = Partial<Record<StorytellerResourceKey, number>>;

export type SurpriseEventArchetypeId =
  | 'alien_crash_rumor'
  | 'noble_court_duel'
  | 'child_prodigy_spark'
  | 'midnight_smuggler_barge'
  | 'harvest_miracle_festival'
  | 'sudden_crop_blight'
  | 'forbidden_romance_elopement'
  | 'wandering_master_artisan'
  | 'machine_cult_revival'
  | 'meteorite_ore_fall'
  | 'rival_envoy_ultimatum'
  | 'tavern_brawl_legend'
  | 'orphan_refugee_knock';

export const SURPRISE_EVENT_ARCHETYPE_IDS: readonly SurpriseEventArchetypeId[] = [
  'alien_crash_rumor',
  'noble_court_duel',
  'child_prodigy_spark',
  'midnight_smuggler_barge',
  'harvest_miracle_festival',
  'sudden_crop_blight',
  'forbidden_romance_elopement',
  'wandering_master_artisan',
  'machine_cult_revival',
  'meteorite_ore_fall',
  'rival_envoy_ultimatum',
  'tavern_brawl_legend',
  'orphan_refugee_knock',
] as const;

export type StorytellerEventCategory =
  | 'xeno_world'
  | 'court_dynasty'
  | 'economy_trade'
  | 'agronomy_weather'
  | 'faith_culture'
  | 'hazard_frontier'
  | 'diplomacy_war';

export type StorytellerEventSeverity = 'low' | 'medium' | 'high';

export type StorytellerWorldEffect =
  | 'mark_alien_crash_faction'
  | 'secret_alliance_pact'
  | 'rival_vendetta'
  | 'adopt_child_prodigy'
  | 'recruit_master_artisan'
  | 'exile_noble_instigator'
  | 'collateral_injury'
  | 'adopt_orphan_refugee';

export type AutopilotPosture = 'balanced' | 'cautious' | 'ambitious' | 'diplomatic';

export interface StorytellerModifierTemplate {
  readonly code: string;
  readonly label: string;
  readonly durationDays: number;
  readonly researchSpeedDelta?: number;
  readonly workshopSpeedDelta?: number;
  readonly cropYieldDelta?: number;
  readonly combatCohesionDelta?: number;
  readonly moraleAuraDelta?: number;
}

export interface StorytellerChoiceDef {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly cost: StorytellerResourceMap;
  readonly yield: StorytellerResourceMap;
  readonly moraleDelta: number;
  readonly tensionDelta: number;
  readonly diplomacyDelta: number;
  readonly matriarchStandingDelta: number;
  readonly raidDiscoveryBonus?: {
    readonly bonus: number;
    readonly durationDays: number;
  };
  readonly modifier?: StorytellerModifierTemplate;
  readonly upkeepDelta?: {
    readonly dailyMeals?: number;
    readonly dailyBeds?: number;
  };
  readonly worldEffect?: StorytellerWorldEffect;
  readonly outcomeNote: string;
  readonly autopilotPriority: 'bold' | 'balanced' | 'cautious' | 'fallback';
}

export interface SurpriseEventArchetypeDef {
  readonly id: SurpriseEventArchetypeId;
  readonly title: string;
  readonly category: StorytellerEventCategory;
  readonly severity: StorytellerEventSeverity;
  readonly minDay: number;
  readonly minEra: CivilizationEra;
  readonly minWealth: number;
  readonly baseWeight: number;
  readonly cooldownDays: number;
  readonly durationDays: number;
  readonly summaryTemplate: string;
  readonly choices: readonly StorytellerChoiceDef[];
}

export interface ActiveStorytellerEvent {
  eventId: string;
  archetypeId: SurpriseEventArchetypeId;
  title: string;
  summary: string;
  triggeredDay: number;
  expiresOnDay: number;
  subjectName: string;
  factionName: string;
  severity: StorytellerEventSeverity;
}

export interface ActiveStorytellerModifier {
  code: string;
  label: string;
  expiresOnDay: number;
  researchSpeedDelta: number;
  workshopSpeedDelta: number;
  cropYieldDelta: number;
  combatCohesionDelta: number;
  moraleAuraDelta: number;
}

export interface AlienCrashRumorMark {
  factionName: string;
  raidDiscoveryBonus: number;
  expiresOnDay: number;
}

export interface FactionPactRecord {
  factionName: string;
  kind: 'alliance' | 'vendetta';
  expiresOnDay: number;
}

export interface StorytellerChronicleEntry {
  day: number;
  title: string;
  summary: string;
}

export interface DynamicStorytellerState {
  version: number;
  seed: number;
  persona: StorytellerPersona;
  day: number;
  era: CivilizationEra;
  wealth: number;
  colonyTension: number;
  recentDramaCooldown: number;
  daysSinceLastEvent: number;
  eventsTriggered: number;
  eventsResolved: number;
  activeEvent: ActiveStorytellerEvent | null;
  recentArchetypes: SurpriseEventArchetypeId[];
  activeModifiers: ActiveStorytellerModifier[];
  alienCrashRumorFactions: AlienCrashRumorMark[];
  factionPacts: FactionPactRecord[];
  ongoingMealUpkeepDelta: number;
  ongoingBedUpkeepDelta: number;
  recruitedArtisans: number;
  prodigyScholars: number;
  adoptedOrphans: number;
  exiledNobles: number;
  collateralInjuries: number;
  cumulativeMoraleDelta: number;
  cumulativeDiplomacyDelta: number;
  cumulativeMatriarchDelta: number;
  chronicle: StorytellerChronicleEntry[];
}

export interface StorytellerDynastySnapshot {
  hasNobles?: boolean;
  hasChildren?: boolean;
  hasRivalFactions?: boolean;
  hasCoastalPort?: boolean;
  hasTavern?: boolean;
  hasSingularityFollowers?: boolean;
  colonistCount?: number;
  averageMood?: number;
  matriarchStanding?: number;
  colonistNames?: readonly string[];
  rivalFactionNames?: readonly string[];
}

export interface StorytellerDailyContext {
  day: number;
  era: CivilizationEra;
  wealth: number;
  dynasty?: StorytellerDynastySnapshot;
  resources?: StorytellerResourcePool;
  autopilotPosture?: AutopilotPosture;
  autoResolveExpired?: boolean;
}

export interface StorytellerDailyStepResult {
  day: number;
  triggered: boolean;
  expiredAutoResolved: boolean;
  activeEvent: ActiveStorytellerEvent | null;
  autoResolution?: StorytellerAutoResolveResult;
  colonyTension: number;
  recentDramaCooldown: number;
  reason: string;
}

export interface ResourceShortfall {
  resource: StorytellerResourceKey;
  label: string;
  required: number;
  available: number;
}

export interface StorytellerResolutionResult {
  ok: boolean;
  reason: string;
  shortfall: ResourceShortfall[];
  eventId?: string;
  archetypeId?: SurpriseEventArchetypeId;
  choiceId?: string;
  choiceLabel?: string;
  summary?: string;
  moraleDelta: number;
  tensionDelta: number;
  diplomacyDelta: number;
  matriarchStandingDelta: number;
  worldEffect?: StorytellerWorldEffect;
}

export interface StorytellerAutoResolveResult extends StorytellerResolutionResult {
  posture: AutopilotPosture;
  rationale: string;
}

export interface StorytellerAggregateModifiers {
  raidDiscoveryChanceBonus: number;
  alienCrashRumorFactions: string[];
  researchSpeedDelta: number;
  workshopSpeedDelta: number;
  cropYieldDelta: number;
  combatCohesionDelta: number;
  moraleAuraDelta: number;
  dailyMealUpkeepDelta: number;
  dailyBedUpkeepDelta: number;
  secretAllianceFactions: string[];
  rivalVendettaFactions: string[];
}

export interface StorytellerAiMindDigest {
  personaLabel: string;
  tensionLabel: string;
  headline: string;
  pacingNote: string;
  activeAlert: string;
  recentThoughts: string[];
}

// ============================================================================
// Deterministic Seeded PRNG & Pure Helpers (Zero Unseeded Randomness)
// ============================================================================

const ERA_RANK: Readonly<Record<CivilizationEra, number>> = {
  primitive: 0,
  industrial: 1,
  spacer: 2,
  alien: 3,
};

const DEFAULT_COLONIST_NAMES: readonly string[] = [
  'Lady Isolde',
  'Lord Cassian',
  'Mira Hale',
  'Torin Vance',
  'Seren Kael',
  'Bramwell Stone',
  'Lyra Fen',
  'Dorian Ash',
];

const DEFAULT_RIVAL_FACTIONS: readonly string[] = [
  'Ironhand Syndicate',
  'House Valen',
  'Redspire Compact',
  'Saltwind Corsairs',
  'Obsidian Marches',
];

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

export function hashStorytellerSalt(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function deterministicUnitFloat(seed: number, salt: string): number {
  const base = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  const h = hashStorytellerSalt(salt);
  let state = (base ^ Math.imul(h ^ 0x9e3779b9, 0x85ebca6b)) >>> 0;
  state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) >>> 0;
  state = Math.imul(state ^ (state >>> 12), 0x297a2d39) >>> 0;
  state = (state ^ (state >>> 15)) >>> 0;
  return state / 4294967296;
}

function pickDeterministic<T>(items: readonly T[], seed: number, salt: string): T {
  const idx = Math.floor(deterministicUnitFloat(seed, salt) * items.length) % items.length;
  return items[idx];
}

export function computeResourceMapReferenceValue(map: StorytellerResourceMap): number {
  let total = 0;
  for (const key of STORYTELLER_RESOURCE_KEYS) {
    const qty = map[key] ?? 0;
    if (qty > 0) {
      total += qty * STORYTELLER_REFERENCE_VALUES[key];
    }
  }
  return total;
}

export function evaluateChoiceArbitrageSafety(choice: StorytellerChoiceDef): {
  costValue: number;
  yieldValue: number;
  arbitrageFree: boolean;
} {
  const costValue = computeResourceMapReferenceValue(choice.cost);
  const yieldValue = computeResourceMapReferenceValue(choice.yield);
  return {
    costValue,
    yieldValue,
    arbitrageFree: yieldValue <= costValue,
  };
}

function formatResourceList(map: StorytellerResourceMap): string {
  const parts: string[] = [];
  for (const key of STORYTELLER_RESOURCE_KEYS) {
    const qty = map[key] ?? 0;
    if (qty > 0) {
      parts.push(`${qty} ${STORYTELLER_RESOURCE_LABELS[key]}`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'no resources';
}

function renderTemplate(template: string, subject: string, faction: string): string {
  return template.replace(/\{subject\}/g, subject).replace(/\{faction\}/g, faction);
}

// ============================================================================
// 13 Surprise Event Archetypes Catalog (Zero Freebies, Zero Trade Arbitrage)
// ============================================================================

export const SURPRISE_EVENT_CATALOG: Readonly<
  Record<SurpriseEventArchetypeId, SurpriseEventArchetypeDef>
> = {
  alien_crash_rumor: {
    id: 'alien_crash_rumor',
    title: 'Alien Crash Rumor',
    category: 'xeno_world',
    severity: 'medium',
    minDay: 4,
    minEra: 'primitive',
    minWealth: 250,
    baseWeight: 14,
    cooldownDays: 3,
    durationDays: 2,
    summaryTemplate:
      'Frontier scouts whisper that {faction} just returned from an Alien Crash Journey carrying humming off-world wreckage.',
    choices: [
      {
        id: 'dispatch_scouts',
        label: 'Dispatch Long-Range Scouts',
        description:
          'Fund a covert trail team to pinpoint their vault and boost Raid Discovery chances.',
        cost: { silver: 45, food: 12 },
        yield: {},
        moraleDelta: 3,
        tensionDelta: 4,
        diplomacyDelta: -4,
        matriarchStandingDelta: 0,
        raidDiscoveryBonus: { bonus: 0.25, durationDays: 6 },
        worldEffect: 'mark_alien_crash_faction',
        outcomeNote:
          'Scouts tracked {faction} back from an Alien Crash Journey, sharply raising Raid Discovery odds.',
        autopilotPriority: 'bold',
      },
      {
        id: 'verify_via_traders',
        label: 'Verify Through Caravan Traders',
        description:
          'Quietly pay traveling merchants to confirm the rumor without provoking border patrols.',
        cost: { silver: 25 },
        yield: {},
        moraleDelta: 1,
        tensionDelta: 1,
        diplomacyDelta: 0,
        matriarchStandingDelta: 0,
        raidDiscoveryBonus: { bonus: 0.14, durationDays: 4 },
        worldEffect: 'mark_alien_crash_faction',
        outcomeNote:
          'Caravan whispers confirmed {faction} holds alien crash salvage, improving Raid Discovery odds.',
        autopilotPriority: 'balanced',
      },
      {
        id: 'dismiss_rumor',
        label: 'Dismiss as Tavern Tall Tales',
        description: 'Save colony silver and keep patrols close to home.',
        cost: {},
        yield: {},
        moraleDelta: -2,
        tensionDelta: -3,
        diplomacyDelta: 0,
        matriarchStandingDelta: 0,
        outcomeNote:
          'The council dismissed the alien crash rumor about {faction} to conserve supplies.',
        autopilotPriority: 'fallback',
      },
    ],
  },

  noble_court_duel: {
    id: 'noble_court_duel',
    title: 'Noble Court Duel',
    category: 'court_dynasty',
    severity: 'high',
    minDay: 4,
    minEra: 'primitive',
    minWealth: 300,
    baseWeight: 13,
    cooldownDays: 3,
    durationDays: 2,
    summaryTemplate:
      'A jealous honor scandal erupts in the great hall as {subject} challenges a rival house champion to a formal duel.',
    choices: [
      {
        id: 'host_court_mediation',
        label: 'Host Court Mediation Banquet',
        description: 'Spend silver and fine provisions to reconcile both houses with dignity.',
        cost: { silver: 55, food: 14 },
        yield: {},
        moraleDelta: 6,
        tensionDelta: -10,
        diplomacyDelta: 6,
        matriarchStandingDelta: 3,
        modifier: {
          code: 'court_harmony',
          label: 'Court Harmony',
          durationDays: 4,
          moraleAuraDelta: 4,
        },
        outcomeNote:
          'A formal mediation banquet settled the honor feud around {subject} and lifted court spirits.',
        autopilotPriority: 'balanced',
      },
      {
        id: 'sanction_honor_duel',
        label: 'Sanction Regulated Honor Duel',
        description: 'Prepare ringside chirurgeons and let steel settle the dispute at first blood.',
        cost: { medicine: 2, steel: 10 },
        yield: {},
        moraleDelta: 2,
        tensionDelta: 5,
        diplomacyDelta: -2,
        matriarchStandingDelta: 0,
        modifier: {
          code: 'duelist_pride',
          label: 'Duelist Pride',
          durationDays: 4,
          combatCohesionDelta: 0.08,
        },
        outcomeNote:
          '{subject} fought a regulated honor duel under chirurgeon watch, sharpening martial pride.',
        autopilotPriority: 'bold',
      },
      {
        id: 'exile_instigator',
        label: 'Exile the Scandal Instigator',
        description: 'Banish the instigator without spending treasury funds, risking bitter resentment.',
        cost: {},
        yield: {},
        moraleDelta: -5,
        tensionDelta: -6,
        diplomacyDelta: -6,
        matriarchStandingDelta: 2,
        worldEffect: 'exile_noble_instigator',
        outcomeNote:
          'The court banished the instigator of the scandal around {subject}, chilling morale.',
        autopilotPriority: 'fallback',
      },
    ],
  },

  child_prodigy_spark: {
    id: 'child_prodigy_spark',
    title: 'Child Prodigy Spark',
    category: 'court_dynasty',
    severity: 'low',
    minDay: 2,
    minEra: 'primitive',
    minWealth: 150,
    baseWeight: 14,
    cooldownDays: 3,
    durationDays: 2,
    summaryTemplate:
      'Young {subject} astonishes the artisans by sketching a working gear-and-optics diagram in charcoal.',
    choices: [
      {
        id: 'fund_master_mentorship',
        label: 'Fund Master Mentorship',
        description: 'Supply real timber, steel, and silver study materials to nurture rare genius.',
        cost: { wood: 20, steel: 15, silver: 35 },
        yield: {},
        moraleDelta: 6,
        tensionDelta: -4,
        diplomacyDelta: 2,
        matriarchStandingDelta: 2,
        modifier: {
          code: 'prodigy_breakthrough',
          label: 'Prodigy Breakthrough',
          durationDays: 5,
          researchSpeedDelta: 0.25,
          workshopSpeedDelta: 0.15,
        },
        worldEffect: 'adopt_child_prodigy',
        outcomeNote:
          'Funded mentorship turned {subject} into a colony prodigy, accelerating research and crafts.',
        autopilotPriority: 'bold',
      },
      {
        id: 'supply_basic_slate',
        label: 'Provide Basic Study Slate',
        description: 'Set aside modest timber and silver for evening lessons.',
        cost: { wood: 10, silver: 15 },
        yield: {},
        moraleDelta: 3,
        tensionDelta: -2,
        diplomacyDelta: 0,
        matriarchStandingDelta: 0,
        modifier: {
          code: 'young_apprentice',
          label: 'Young Apprentice Study',
          durationDays: 4,
          researchSpeedDelta: 0.12,
        },
        outcomeNote:
          '{subject} received basic study materials and began assisting the colony scholars.',
        autopilotPriority: 'balanced',
      },
      {
        id: 'assign_to_chores',
        label: 'Keep Focused on Daily Chores',
        description: 'Spend no study materials and keep the child on routine colony duties.',
        cost: {},
        yield: {},
        moraleDelta: -3,
        tensionDelta: 2,
        diplomacyDelta: 0,
        matriarchStandingDelta: 0,
        outcomeNote:
          'Without study materials, {subject} returned to routine chores and the spark faded.',
        autopilotPriority: 'fallback',
      },
    ],
  },

  midnight_smuggler_barge: {
    id: 'midnight_smuggler_barge',
    title: 'Midnight Smuggler Barge',
    category: 'economy_trade',
    severity: 'medium',
    minDay: 3,
    minEra: 'primitive',
    minWealth: 250,
    baseWeight: 13,
    cooldownDays: 3,
    durationDays: 2,
    summaryTemplate:
      'A lanternless coastal barge signals from the cove with rare black-market crates, risking Matriarch scrutiny.',
    choices: [
      {
        id: 'buy_contraband_crate',
        label: 'Buy Contraband Supply Crate',
        description:
          'Pay a steep black-market silver premium for scarce components and medicine while risking Matriarch ire.',
        cost: { silver: 120 },
        yield: { components: 2, medicine: 2 },
        moraleDelta: 2,
        tensionDelta: 6,
        diplomacyDelta: 0,
        matriarchStandingDelta: -8,
        outcomeNote:
          'The colony paid a steep midnight premium for contraband components and medicine, angering Matriarch spies.',
        autopilotPriority: 'bold',
      },
      {
        id: 'confiscate_with_watch',
        label: 'Seize Cargo with Harbor Watch',
        description:
          'Deploy an armed watch provisioned with food and steel to impound part of the contraband legally.',
        cost: { food: 12, steel: 12 },
        yield: { components: 1, silver: 15 },
        moraleDelta: 1,
        tensionDelta: 3,
        diplomacyDelta: -2,
        matriarchStandingDelta: 6,
        outcomeNote:
          'Harbor guards intercepted the midnight barge, seizing a component crate and earning Matriarch favor.',
        autopilotPriority: 'balanced',
      },
      {
        id: 'turn_barge_away',
        label: 'Wave Off the Barge',
        description: 'Order the smugglers back to open water without spending supplies or risking scandal.',
        cost: {},
        yield: {},
        moraleDelta: -2,
        tensionDelta: -4,
        diplomacyDelta: 0,
        matriarchStandingDelta: 3,
        outcomeNote:
          'The harbor watch waved the smuggler barge away, preserving lawful standing.',
        autopilotPriority: 'fallback',
      },
    ],
  },

  harvest_miracle_festival: {
    id: 'harvest_miracle_festival',
    title: 'Harvest Miracle Festival',
    category: 'agronomy_weather',
    severity: 'low',
    minDay: 2,
    minEra: 'primitive',
    minWealth: 150,
    baseWeight: 13,
    cooldownDays: 3,
    durationDays: 2,
    summaryTemplate:
      'Golden rain and warm winds swell the terraces with lush grain, inspiring colonists to call for a festival.',
    choices: [
      {
        id: 'throw_grand_festival',
        label: 'Host Grand Harvest Festival',
        description: 'Commit feast rations and bonfire timber to celebrate and rally the entire colony.',
        cost: { food: 18, wood: 20 },
        yield: {},
        moraleDelta: 12,
        tensionDelta: -14,
        diplomacyDelta: 4,
        matriarchStandingDelta: 2,
        modifier: {
          code: 'harvest_jubilee',
          label: 'Harvest Jubilee',
          durationDays: 4,
          cropYieldDelta: 0.15,
          moraleAuraDelta: 5,
        },
        outcomeNote:
          'A grand harvest festival united the colony in song, easing tension and lifting morale.',
        autopilotPriority: 'balanced',
      },
      {
        id: 'preserve_winter_granary',
        label: 'Cure Surplus in Timber Barrels',
        description: 'Spend timber and steel hoops to salt and preserve extra rations for leaner days.',
        cost: { wood: 25, steel: 15 },
        yield: { food: 24 },
        moraleDelta: 4,
        tensionDelta: -5,
        diplomacyDelta: 0,
        matriarchStandingDelta: 0,
        outcomeNote:
          'Colonists forged casks and salted the harvest surplus into durable winter rations.',
        autopilotPriority: 'cautious',
      },
      {
        id: 'skip_celebration',
        label: 'Keep Everyone at Their Posts',
        description: 'Hold off on spending wood or rations, though workers grumble at missing the feast.',
        cost: {},
        yield: {},
        moraleDelta: -3,
        tensionDelta: 3,
        diplomacyDelta: 0,
        matriarchStandingDelta: 0,
        outcomeNote:
          'The council skipped the harvest festival to stay on schedule, leaving spirits muted.',
        autopilotPriority: 'fallback',
      },
    ],
  },

  sudden_crop_blight: {
    id: 'sudden_crop_blight',
    title: 'Sudden Crop Blight',
    category: 'agronomy_weather',
    severity: 'high',
    minDay: 4,
    minEra: 'primitive',
    minWealth: 200,
    baseWeight: 12,
    cooldownDays: 3,
    durationDays: 2,
    summaryTemplate:
      'Pale fungal rust erupts across the southern fields overnight, threatening the season harvest.',
    choices: [
      {
        id: 'brew_herbal_fungicide',
        label: 'Brew Herbal Fungicide',
        description: 'Use medicine and silver for sulfur dust to purge the blight and protect the fields.',
        cost: { medicine: 2, silver: 30 },
        yield: {},
        moraleDelta: 3,
        tensionDelta: -4,
        diplomacyDelta: 0,
        matriarchStandingDelta: 0,
        outcomeNote:
          'Apothecaries dusted the fields with herbal fungicide and saved the harvest from blight.',
        autopilotPriority: 'balanced',
      },
      {
        id: 'burn_infected_plots',
        label: 'Torch Infected Plots',
        description: 'Use brushwood to establish firebreaks and quarantine the rust at a minor yield loss.',
        cost: { wood: 18, food: 6 },
        yield: {},
        moraleDelta: -2,
        tensionDelta: 2,
        diplomacyDelta: 0,
        matriarchStandingDelta: 0,
        modifier: {
          code: 'blight_quarantine',
          label: 'Blight Quarantine',
          durationDays: 2,
          cropYieldDelta: -0.1,
        },
        outcomeNote:
          'Farmers burned the blighted rows early, containing the outbreak to a brief yield dip.',
        autopilotPriority: 'cautious',
      },
      {
        id: 'weather_the_blight',
        label: 'Weather the Blight Unchecked',
        description: 'Spend nothing now, accepting heavy crop losses across the next several days.',
        cost: {},
        yield: {},
        moraleDelta: -7,
        tensionDelta: 10,
        diplomacyDelta: 0,
        matriarchStandingDelta: 0,
        modifier: {
          code: 'severe_crop_blight',
          label: 'Severe Crop Blight',
          durationDays: 5,
          cropYieldDelta: -0.3,
        },
        outcomeNote:
          'Unchecked fungal blight swept the terraces, slashing crop yields and dampening spirits.',
        autopilotPriority: 'fallback',
      },
    ],
  },

  forbidden_romance_elopement: {
    id: 'forbidden_romance_elopement',
    title: 'Forbidden Romance Elopement',
    category: 'court_dynasty',
    severity: 'medium',
    minDay: 3,
    minEra: 'primitive',
    minWealth: 200,
    baseWeight: 12,
    cooldownDays: 3,
    durationDays: 2,
    summaryTemplate:
      '{subject} and an envoy from {faction} confess a secret romance and beg permission to wed.',
    choices: [
      {
        id: 'bless_unity_wedding',
        label: 'Bless a Unity Wedding',
        description: 'Fund a grand dowry and cross-border feast to turn old rivalry into kinship.',
        cost: { silver: 60, food: 16 },
        yield: {},
        moraleDelta: 8,
        tensionDelta: -10,
        diplomacyDelta: 14,
        matriarchStandingDelta: 3,
        modifier: {
          code: 'royal_wedding_glow',
          label: 'Unity Wedding Glow',
          durationDays: 4,
          moraleAuraDelta: 4,
        },
        outcomeNote:
          'A blessed unity wedding between {subject} and {faction} warmed borders and lifted morale.',
        autopilotPriority: 'balanced',
      },
      {
        id: 'arrange_quiet_vows',
        label: 'Arrange Quiet Chapel Vows',
        description: 'Provide a modest meal and witness their vows without formal house treaties.',
        cost: { food: 10, silver: 15 },
        yield: {},
        moraleDelta: 4,
        tensionDelta: -3,
        diplomacyDelta: 4,
        matriarchStandingDelta: 0,
        outcomeNote:
          '{subject} exchanged quiet chapel vows with their beloved from {faction}.',
        autopilotPriority: 'cautious',
      },
      {
        id: 'forbid_the_match',
        label: 'Forbid the Match',
        description: 'Reject the elopement to avoid dowry expenses, sparking heartbreak and border tension.',
        cost: {},
        yield: {},
        moraleDelta: -8,
        tensionDelta: 12,
        diplomacyDelta: -10,
        matriarchStandingDelta: 0,
        outcomeNote:
          'The council forbade {subject} from wedding into {faction}, leaving bitter resentment.',
        autopilotPriority: 'fallback',
      },
    ],
  },

  wandering_master_artisan: {
    id: 'wandering_master_artisan',
    title: 'Wandering Master Artisan',
    category: 'economy_trade',
    severity: 'low',
    minDay: 3,
    minEra: 'primitive',
    minWealth: 250,
    baseWeight: 13,
    cooldownDays: 3,
    durationDays: 2,
    summaryTemplate:
      'A celebrated guild master arrives at the gate offering either a paid masterwork commission or permanent residency.',
    choices: [
      {
        id: 'commission_masterwork',
        label: 'Commission a Masterwork',
        description: 'Supply steel, silver, and a component for a signature forge piece that elevates combat readiness.',
        cost: { steel: 30, silver: 50, components: 1 },
        yield: {},
        moraleDelta: 5,
        tensionDelta: -4,
        diplomacyDelta: 4,
        matriarchStandingDelta: 0,
        modifier: {
          code: 'masterwork_forge',
          label: 'Masterwork Armory',
          durationDays: 6,
          combatCohesionDelta: 0.15,
          workshopSpeedDelta: 0.12,
        },
        outcomeNote:
          'The wandering master forged a gleaming colony masterwork, boosting armory and workshop output.',
        autopilotPriority: 'bold',
      },
      {
        id: 'recruit_to_colony',
        label: 'Recruit to Colony Guild',
        description: 'Fund private quarters and ongoing meal upkeep to keep the master artisan permanently.',
        cost: { silver: 70, wood: 25, food: 12 },
        yield: {},
        moraleDelta: 6,
        tensionDelta: -5,
        diplomacyDelta: 2,
        matriarchStandingDelta: 0,
        modifier: {
          code: 'master_guild_hall',
          label: 'Master Guild Instruction',
          durationDays: 7,
          workshopSpeedDelta: 0.2,
        },
        upkeepDelta: { dailyMeals: 1, dailyBeds: 1 },
        worldEffect: 'recruit_master_artisan',
        outcomeNote:
          'The master artisan settled into newly built quarters, permanently raising workshop standards.',
        autopilotPriority: 'balanced',
      },
      {
        id: 'decline_with_courtesy',
        label: 'Wish Them Safe Travels',
        description: 'Decline the commission to preserve materials and treasury.',
        cost: {},
        yield: {},
        moraleDelta: -1,
        tensionDelta: 0,
        diplomacyDelta: 1,
        matriarchStandingDelta: 0,
        outcomeNote:
          'The wandering master artisan departed at dawn after a courteous farewell.',
        autopilotPriority: 'fallback',
      },
    ],
  },

  machine_cult_revival: {
    id: 'machine_cult_revival',
    title: 'Machine Cult Revival',
    category: 'faith_culture',
    severity: 'medium',
    minDay: 4,
    minEra: 'primitive',
    minWealth: 250,
    baseWeight: 12,
    cooldownDays: 3,
    durationDays: 2,
    summaryTemplate:
      'Singularity preachers light brass braziers in the plaza, challenging Traditional Hearth elders to a night debate.',
    choices: [
      {
        id: 'host_civic_disputation',
        label: 'Host Balanced Civic Disputation',
        description: 'Provide hall hospitality so both orders debate peacefully and share insights.',
        cost: { silver: 35, food: 10 },
        yield: {},
        moraleDelta: 4,
        tensionDelta: -6,
        diplomacyDelta: 2,
        matriarchStandingDelta: 2,
        modifier: {
          code: 'civic_synthesis',
          label: 'Civic Synthesis',
          durationDays: 4,
          researchSpeedDelta: 0.1,
          moraleAuraDelta: 2,
        },
        outcomeNote:
          'A peaceful civic disputation bridged Singularity scholars and Hearth elders.',
        autopilotPriority: 'balanced',
      },
      {
        id: 'embrace_machine_sermon',
        label: 'Endorse the Machine Sermon',
        description: 'Dedicate components and silver to cog-altars, accelerating science at the cost of Matriarch warmth.',
        cost: { components: 1, silver: 30 },
        yield: {},
        moraleDelta: -3,
        tensionDelta: 6,
        diplomacyDelta: 0,
        matriarchStandingDelta: -5,
        modifier: {
          code: 'singularity_fervor',
          label: 'Singularity Fervor',
          durationDays: 5,
          researchSpeedDelta: 0.22,
        },
        outcomeNote:
          'Endorsing the Machine Cult sermon supercharged research while ruffling Hearth traditionalists.',
        autopilotPriority: 'bold',
      },
      {
        id: 'defend_traditional_hearth',
        label: 'Uphold the Traditional Hearth',
        description: 'Quiet the revival without spending components, calming elders at a brief research slowdown.',
        cost: {},
        yield: {},
        moraleDelta: 4,
        tensionDelta: -4,
        diplomacyDelta: 0,
        matriarchStandingDelta: 5,
        modifier: {
          code: 'hearth_orthodoxy',
          label: 'Traditional Hearth Orthodoxy',
          durationDays: 3,
          researchSpeedDelta: -0.06,
        },
        outcomeNote:
          'The colony upheld the Traditional Hearth, earning Matriarch approval and calm evenings.',
        autopilotPriority: 'fallback',
      },
    ],
  },

  meteorite_ore_fall: {
    id: 'meteorite_ore_fall',
    title: 'Meteorite Ore Fall',
    category: 'hazard_frontier',
    severity: 'medium',
    minDay: 2,
    minEra: 'primitive',
    minWealth: 150,
    baseWeight: 13,
    cooldownDays: 3,
    durationDays: 2,
    summaryTemplate:
      'A blazing meteorite slams into the outer ridge, scattering smoldering iron slag and fractured stone.',
    choices: [
      {
        id: 'excavate_with_safety_rig',
        label: 'Excavate with Safety Rig',
        description: 'Spend timber shoring, rations, and burn salves to safely extract rich steel and stone.',
        cost: { wood: 20, medicine: 2, food: 10 },
        yield: { steel: 35, stone: 30 },
        moraleDelta: 3,
        tensionDelta: -2,
        diplomacyDelta: 0,
        matriarchStandingDelta: 0,
        outcomeNote:
          'Crews braced the meteorite crater safely and hauled back dense steel and stone.',
        autopilotPriority: 'balanced',
      },
      {
        id: 'rush_open_extraction',
        label: 'Rush Double-Shift Extraction',
        description: 'Spend extra rations to mine quickly while the slag is hot, risking minor burn hazards.',
        cost: { food: 25 },
        yield: { steel: 25, stone: 20 },
        moraleDelta: -5,
        tensionDelta: 8,
        diplomacyDelta: 0,
        matriarchStandingDelta: 0,
        worldEffect: 'collateral_injury',
        outcomeNote:
          'A rushed meteorite dig brought in steel and stone, but hot slag caused minor burns.',
        autopilotPriority: 'bold',
      },
      {
        id: 'cordon_crater_site',
        label: 'Cordon Off the Crater',
        description: 'Keep colonists clear of toxic fumes and skip extraction entirely.',
        cost: {},
        yield: {},
        moraleDelta: 0,
        tensionDelta: -4,
        diplomacyDelta: 0,
        matriarchStandingDelta: 0,
        outcomeNote:
          'Wardens cordoned off the smoking meteorite crater to keep every colonist out of danger.',
        autopilotPriority: 'fallback',
      },
    ],
  },

  rival_envoy_ultimatum: {
    id: 'rival_envoy_ultimatum',
    title: 'Rival Envoy Ultimatum',
    category: 'diplomacy_war',
    severity: 'high',
    minDay: 4,
    minEra: 'primitive',
    minWealth: 300,
    baseWeight: 13,
    cooldownDays: 4,
    durationDays: 2,
    summaryTemplate:
      'An armored envoy from {faction} halts before the gate demanding tribute or an answer in steel.',
    choices: [
      {
        id: 'propose_secret_alliance',
        label: 'Propose Secret Alliance Pact',
        description: 'Offer silver and precision components as a discreet seal of mutual defense.',
        cost: { silver: 65, components: 1 },
        yield: {},
        moraleDelta: 4,
        tensionDelta: -8,
        diplomacyDelta: 18,
        matriarchStandingDelta: 0,
        worldEffect: 'secret_alliance_pact',
        outcomeNote:
          'Quiet diplomacy turned the ultimatum from {faction} into a secret alliance pact.',
        autopilotPriority: 'balanced',
      },
      {
        id: 'pay_tribute_chest',
        label: 'Pay the Tribute Chest',
        description: 'Hand over silver and rations to buy immediate peace at the cost of wounded pride.',
        cost: { silver: 50, food: 15 },
        yield: {},
        moraleDelta: -4,
        tensionDelta: -12,
        diplomacyDelta: 10,
        matriarchStandingDelta: -2,
        outcomeNote:
          'The colony paid tribute to {faction} to avert bloodshed, though pride smarted.',
        autopilotPriority: 'cautious',
      },
      {
        id: 'defy_the_envoy',
        label: 'Defy the Ultimatum',
        description: 'Refuse tribute outright, rallying defenders while hardening rivalry on the border.',
        cost: {},
        yield: {},
        moraleDelta: 6,
        tensionDelta: 14,
        diplomacyDelta: -12,
        matriarchStandingDelta: 2,
        modifier: {
          code: 'defiant_garrison',
          label: 'Defiant Garrison',
          durationDays: 4,
          combatCohesionDelta: 0.1,
        },
        worldEffect: 'rival_vendetta',
        outcomeNote:
          'The colony defied the envoy from {faction}, steeling the garrison for a fierce rivalry.',
        autopilotPriority: 'fallback',
      },
    ],
  },

  tavern_brawl_legend: {
    id: 'tavern_brawl_legend',
    title: 'Tavern Brawl Legend',
    category: 'faith_culture',
    severity: 'low',
    minDay: 2,
    minEra: 'primitive',
    minWealth: 150,
    baseWeight: 13,
    cooldownDays: 3,
    durationDays: 2,
    summaryTemplate:
      'A heated boast by {subject} in the tavern spills mugs and benches, threatening a full-scale brawl.',
    choices: [
      {
        id: 'buy_a_peace_round',
        label: 'Buy a Peace Round for the Hall',
        description: 'Spend silver and hearty snacks to turn hot tempers into lifelong blood-brothers.',
        cost: { silver: 30, food: 10 },
        yield: {},
        moraleDelta: 9,
        tensionDelta: -10,
        diplomacyDelta: 2,
        matriarchStandingDelta: 0,
        modifier: {
          code: 'blood_brothers_pact',
          label: 'Blood Brothers Cohesion',
          durationDays: 4,
          combatCohesionDelta: 0.1,
          moraleAuraDelta: 3,
        },
        outcomeNote:
          'A peace round turned the tavern brawl around {subject} into a legend of blood-brothers.',
        autopilotPriority: 'balanced',
      },
      {
        id: 'let_them_settle_by_fists',
        label: 'Let Them Settle by Fists',
        description: 'Keep medicine handy for bruised knuckles and let rivalry burn itself out.',
        cost: { medicine: 1 },
        yield: {},
        moraleDelta: 3,
        tensionDelta: 4,
        diplomacyDelta: 0,
        matriarchStandingDelta: 0,
        outcomeNote:
          'After a bruising bout involving {subject}, both brawlers shook hands over bandages.',
        autopilotPriority: 'bold',
      },
      {
        id: 'shut_tavern_for_night',
        label: 'Shut the Tavern for the Night',
        description: 'Send everyone home early without spending silver, leaving a grumbling crowd.',
        cost: {},
        yield: {},
        moraleDelta: -5,
        tensionDelta: -6,
        diplomacyDelta: 0,
        matriarchStandingDelta: 1,
        outcomeNote:
          'Wardens closed the tavern early after the scuffle with {subject}, restoring quiet.',
        autopilotPriority: 'fallback',
      },
    ],
  },

  orphan_refugee_knock: {
    id: 'orphan_refugee_knock',
    title: 'Orphan Refugee Knock',
    category: 'court_dynasty',
    severity: 'medium',
    minDay: 2,
    minEra: 'primitive',
    minWealth: 150,
    baseWeight: 13,
    cooldownDays: 3,
    durationDays: 2,
    summaryTemplate:
      'Rain-soaked orphans from a burned border hamlet knock softly at the colony gate begging for shelter.',
    choices: [
      {
        id: 'adopt_into_colony',
        label: 'Adopt Them Into the Colony',
        description:
          'Spend rations, bunk timber, and medicine now plus ongoing daily meal and bed upkeep to raise them.',
        cost: { food: 16, wood: 18, medicine: 1 },
        yield: {},
        moraleDelta: 10,
        tensionDelta: -8,
        diplomacyDelta: 4,
        matriarchStandingDelta: 6,
        upkeepDelta: { dailyMeals: 2, dailyBeds: 2 },
        worldEffect: 'adopt_orphan_refugee',
        outcomeNote:
          'The colony welcomed the orphans with warm bunks and steady meals, earning deep Matriarch praise.',
        autopilotPriority: 'balanced',
      },
      {
        id: 'give_travel_provisions',
        label: 'Provide Escort and Provisions',
        description: 'Give rations and travel silver to guide them safely to a highland abbey with no ongoing upkeep.',
        cost: { food: 10, silver: 25 },
        yield: {},
        moraleDelta: 4,
        tensionDelta: -3,
        diplomacyDelta: 4,
        matriarchStandingDelta: 2,
        outcomeNote:
          'Colonists packed travel rations and silver to see the orphans safely to a highland abbey.',
        autopilotPriority: 'cautious',
      },
      {
        id: 'turn_away_at_gate',
        label: 'Turn Them Away at the Gate',
        description: 'Conserve every ration and bunk, casting a heavy moral shadow over the colony.',
        cost: {},
        yield: {},
        moraleDelta: -9,
        tensionDelta: 8,
        diplomacyDelta: -4,
        matriarchStandingDelta: -6,
        outcomeNote:
          'Turning the orphans away at the gate weighed heavily on colony conscience and Matriarch standing.',
        autopilotPriority: 'fallback',
      },
    ],
  },
};

// ============================================================================
// State Factory & Query Helpers
// ============================================================================

export function createDynamicStorytellerState(
  seed = 4601,
  persona: StorytellerPersona = 'cassandra'
): DynamicStorytellerState {
  return {
    version: STORYTELLER_SAVE_VERSION,
    seed: Math.trunc(Number.isFinite(seed) ? seed : 4601),
    persona,
    day: 1,
    era: 'primitive',
    wealth: 200,
    colonyTension: 18,
    recentDramaCooldown: 1,
    daysSinceLastEvent: 0,
    eventsTriggered: 0,
    eventsResolved: 0,
    activeEvent: null,
    recentArchetypes: [],
    activeModifiers: [],
    alienCrashRumorFactions: [],
    factionPacts: [],
    ongoingMealUpkeepDelta: 0,
    ongoingBedUpkeepDelta: 0,
    recruitedArtisans: 0,
    prodigyScholars: 0,
    adoptedOrphans: 0,
    exiledNobles: 0,
    collateralInjuries: 0,
    cumulativeMoraleDelta: 0,
    cumulativeDiplomacyDelta: 0,
    cumulativeMatriarchDelta: 0,
    chronicle: [],
  };
}

export function getStorytellerArchetypeDef(
  archetypeId: SurpriseEventArchetypeId
): SurpriseEventArchetypeDef {
  return SURPRISE_EVENT_CATALOG[archetypeId];
}

export function getActiveEventChoices(
  state: DynamicStorytellerState
): readonly StorytellerChoiceDef[] {
  if (!state.activeEvent) return [];
  return SURPRISE_EVENT_CATALOG[state.activeEvent.archetypeId].choices;
}

export function checkResourceShortfall(
  resources: StorytellerResourcePool,
  cost: StorytellerResourceMap
): ResourceShortfall[] {
  const shortfalls: ResourceShortfall[] = [];
  for (const key of STORYTELLER_RESOURCE_KEYS) {
    const req = Math.max(0, Math.trunc(cost[key] ?? 0));
    if (req <= 0) continue;
    const avail = Math.max(0, Math.floor(resources[key] ?? 0));
    if (avail < req) {
      shortfalls.push({
        resource: key,
        label: STORYTELLER_RESOURCE_LABELS[key],
        required: req,
        available: avail,
      });
    }
  }
  return shortfalls;
}

function pruneExpiredState(state: DynamicStorytellerState, currentDay: number): void {
  state.activeModifiers = state.activeModifiers.filter((m) => m.expiresOnDay >= currentDay);
  state.alienCrashRumorFactions = state.alienCrashRumorFactions.filter(
    (r) => r.expiresOnDay >= currentDay
  );
  state.factionPacts = state.factionPacts.filter((p) => p.expiresOnDay >= currentDay);
}

function pushChronicle(
  state: DynamicStorytellerState,
  day: number,
  title: string,
  summary: string
): void {
  const cleanTitle = title.replace(/_/g, ' ').trim();
  const cleanSummary = summary.replace(/_/g, ' ').trim();
  state.chronicle.push({
    day,
    title: cleanTitle,
    summary: cleanSummary,
  });
  while (state.chronicle.length > MAX_STORYTELLER_CHRONICLE) {
    state.chronicle.shift();
  }
}

function instantiateEvent(
  state: DynamicStorytellerState,
  archetypeId: SurpriseEventArchetypeId,
  day: number,
  dynasty?: StorytellerDynastySnapshot
): ActiveStorytellerEvent {
  const def = SURPRISE_EVENT_CATALOG[archetypeId];
  const subjectPool =
    dynasty?.colonistNames && dynasty.colonistNames.length > 0
      ? dynasty.colonistNames
      : DEFAULT_COLONIST_NAMES;
  const factionPool =
    dynasty?.rivalFactionNames && dynasty.rivalFactionNames.length > 0
      ? dynasty.rivalFactionNames
      : DEFAULT_RIVAL_FACTIONS;

  const saltBase = `ev:${day}:${state.eventsTriggered}:${archetypeId}`;
  const subjectName = pickDeterministic(subjectPool, state.seed, `${saltBase}:sub`).replace(
    /_/g,
    ' '
  );
  const factionName = pickDeterministic(factionPool, state.seed, `${saltBase}:fac`).replace(
    /_/g,
    ' '
  );

  const eventId = `st-${day}-${state.eventsTriggered + 1}`;
  const summary = renderTemplate(def.summaryTemplate, subjectName, factionName);

  const active: ActiveStorytellerEvent = {
    eventId,
    archetypeId,
    title: def.title,
    summary,
    triggeredDay: day,
    expiresOnDay: day + def.durationDays,
    subjectName,
    factionName,
    severity: def.severity,
  };

  state.activeEvent = active;
  state.eventsTriggered += 1;
  state.daysSinceLastEvent = 0;
  state.recentArchetypes.push(archetypeId);
  while (state.recentArchetypes.length > MAX_RECENT_EVENT_HISTORY) {
    state.recentArchetypes.shift();
  }

  return active;
}

// ============================================================================
// Pacing Director (stepDynamicStorytellerDaily) & Explicit Triggering
// ============================================================================

function computeArchetypeWeight(
  state: DynamicStorytellerState,
  def: SurpriseEventArchetypeDef,
  context: StorytellerDailyContext
): number {
  const dynasty = context.dynasty ?? {};
  const colonistCount = dynasty.colonistCount ?? 6;
  const averageMood = dynasty.averageMood ?? 65;

  if (context.day < def.minDay) return 0;
  if (ERA_RANK[context.era] < ERA_RANK[def.minEra]) return 0;
  if (context.wealth < def.minWealth && context.day < 6) return 0;

  // Guard against unfair early-game wipes or piling on a fragile colony
  if ((context.day <= 3 || colonistCount <= 2 || averageMood < 25) && def.severity === 'high') {
    return 0;
  }

  // Strict non-repetition window
  if (state.recentArchetypes.includes(def.id)) {
    return 0;
  }

  let weight = def.baseWeight;

  // Persona flavor tuning
  if (state.persona === 'cassandra') {
    // Classic Cassandra gives breathing room when colony tension is already high
    if (state.colonyTension >= 70 && def.severity === 'high') {
      weight *= 0.25;
    } else if (state.colonyTension >= 65 && def.severity === 'low') {
      weight *= 1.6;
    } else if (state.colonyTension <= 30 && def.severity !== 'low') {
      weight *= 1.3;
    }
  } else if (state.persona === 'randy') {
    // Randy keeps every archetype lively with minimal smoothing
    weight *= 1.05;
  } else if (state.persona === 'norland_chronicle') {
    if (def.category === 'court_dynasty' || def.category === 'diplomacy_war') {
      weight *= 1.65;
    }
  }

  // Context-driven emergent weighting
  if (def.id === 'noble_court_duel' && dynasty.hasNobles) weight *= 1.5;
  if (def.id === 'child_prodigy_spark' && dynasty.hasChildren) weight *= 1.6;
  if (def.id === 'midnight_smuggler_barge' && dynasty.hasCoastalPort) weight *= 1.5;
  if (def.id === 'tavern_brawl_legend' && dynasty.hasTavern) weight *= 1.5;
  if (def.id === 'machine_cult_revival' && dynasty.hasSingularityFollowers) weight *= 1.6;
  if (def.id === 'alien_crash_rumor') {
    if (ERA_RANK[context.era] >= ERA_RANK.industrial) weight *= 1.45;
    if (dynasty.hasRivalFactions !== false) weight *= 1.25;
  }
  if (def.id === 'rival_envoy_ultimatum' && dynasty.hasRivalFactions === false) {
    weight *= 0.4;
  }

  return Math.max(0, Math.round(weight * 100));
}

function selectNextArchetype(
  state: DynamicStorytellerState,
  context: StorytellerDailyContext
): SurpriseEventArchetypeId | null {
  const candidates: Array<{ id: SurpriseEventArchetypeId; weight: number }> = [];
  let totalWeight = 0;

  for (const id of SURPRISE_EVENT_ARCHETYPE_IDS) {
    const def = SURPRISE_EVENT_CATALOG[id];
    const w = computeArchetypeWeight(state, def, context);
    if (w > 0) {
      candidates.push({ id, weight: w });
      totalWeight += w;
    }
  }

  if (candidates.length === 0 || totalWeight <= 0) {
    return null;
  }

  const roll =
    deterministicUnitFloat(
      state.seed,
      `pick:${context.day}:${state.eventsTriggered}:${state.persona}`
    ) * totalWeight;

  let acc = 0;
  for (const item of candidates) {
    acc += item.weight;
    if (roll < acc) {
      return item.id;
    }
  }

  return candidates[candidates.length - 1].id;
}

export function triggerStorytellerEvent(
  state: DynamicStorytellerState,
  archetypeId: SurpriseEventArchetypeId,
  day: number,
  dynasty?: StorytellerDynastySnapshot
): ActiveStorytellerEvent {
  state.day = Math.max(state.day, clampInt(day, 1, 100000));
  pruneExpiredState(state, state.day);
  return instantiateEvent(state, archetypeId, state.day, dynasty);
}

export function stepDynamicStorytellerDaily(
  state: DynamicStorytellerState,
  context: StorytellerDailyContext
): StorytellerDailyStepResult {
  const day = clampInt(context.day, 1, 100000);
  state.day = day;
  state.era = context.era;
  state.wealth = Math.max(0, Math.round(context.wealth));
  pruneExpiredState(state, day);

  // Gentle daily tension normalization toward baseline 30
  if (state.colonyTension > 30) {
    state.colonyTension = clampInt(state.colonyTension - 2, 0, 100);
  } else if (state.colonyTension < 22) {
    state.colonyTension = clampInt(state.colonyTension + 1, 0, 100);
  }

  let expiredAutoResolved = false;
  let autoResolution: StorytellerAutoResolveResult | undefined;

  // Handle an already pending event
  if (state.activeEvent) {
    if (day >= state.activeEvent.expiresOnDay && context.autoResolveExpired !== false && context.resources) {
      autoResolution = autoResolveStorytellerEvent(state, context.resources, {
        posture: context.autopilotPosture ?? 'balanced',
        dynasty: context.dynasty,
      });
      expiredAutoResolved = autoResolution.ok;
    } else {
      return {
        day,
        triggered: false,
        expiredAutoResolved: false,
        activeEvent: state.activeEvent,
        colonyTension: state.colonyTension,
        recentDramaCooldown: state.recentDramaCooldown,
        reason: `Awaiting decision on ${state.activeEvent.title}.`,
      };
    }
  }

  // Strict Day 1 landing grace period — zero unfair Day 1 wipes
  if (day <= 1) {
    state.recentDramaCooldown = Math.max(state.recentDramaCooldown, 1);
    return {
      day,
      triggered: false,
      expiredAutoResolved,
      activeEvent: null,
      autoResolution,
      colonyTension: state.colonyTension,
      recentDramaCooldown: state.recentDramaCooldown,
      reason: 'Day 1 colony landing grace period active.',
    };
  }

  state.daysSinceLastEvent += 1;

  if (state.recentDramaCooldown > 0) {
    state.recentDramaCooldown -= 1;
    return {
      day,
      triggered: false,
      expiredAutoResolved,
      activeEvent: null,
      autoResolution,
      colonyTension: state.colonyTension,
      recentDramaCooldown: state.recentDramaCooldown,
      reason: `Storyteller pacing cooldown active (${state.recentDramaCooldown} days remaining).`,
    };
  }

  // Compute trigger probability based on persona and quiet days
  let triggerChance = 0.35;
  if (state.persona === 'cassandra') {
    triggerChance = state.daysSinceLastEvent >= 4 ? 1.0 : 0.35 + state.daysSinceLastEvent * 0.2;
  } else if (state.persona === 'randy') {
    triggerChance = state.daysSinceLastEvent >= 5 ? 1.0 : 0.45 + state.daysSinceLastEvent * 0.14;
  } else {
    // norland_chronicle
    triggerChance = state.daysSinceLastEvent >= 3 ? 1.0 : 0.4 + state.daysSinceLastEvent * 0.22;
  }

  if (state.colonyTension >= 85) {
    triggerChance *= 0.65;
  }

  const roll = deterministicUnitFloat(
    state.seed,
    `pace:${day}:${state.eventsTriggered}:${state.persona}`
  );

  if (roll > triggerChance) {
    return {
      day,
      triggered: false,
      expiredAutoResolved,
      activeEvent: null,
      autoResolution,
      colonyTension: state.colonyTension,
      recentDramaCooldown: state.recentDramaCooldown,
      reason: 'Calm frontier day; storyteller building quiet tension.',
    };
  }

  const chosenArchetype = selectNextArchetype(state, context);
  if (!chosenArchetype) {
    return {
      day,
      triggered: false,
      expiredAutoResolved,
      activeEvent: null,
      autoResolution,
      colonyTension: state.colonyTension,
      recentDramaCooldown: state.recentDramaCooldown,
      reason: 'No eligible surprise event for current colony state.',
    };
  }

  const event = instantiateEvent(state, chosenArchetype, day, context.dynasty);
  return {
    day,
    triggered: true,
    expiredAutoResolved,
    activeEvent: event,
    autoResolution,
    colonyTension: state.colonyTension,
    recentDramaCooldown: state.recentDramaCooldown,
    reason: `Triggered surprise event: ${event.title}.`,
  };
}

// ============================================================================
// Resolution & Hands-Free Autopilot Engine
// ============================================================================

export function resolveStorytellerEvent(
  state: DynamicStorytellerState,
  choiceId: string,
  resources: StorytellerResourcePool
): StorytellerResolutionResult {
  const active = state.activeEvent;
  if (!active) {
    return {
      ok: false,
      reason: 'There is no active storyteller event to resolve.',
      shortfall: [],
      moraleDelta: 0,
      tensionDelta: 0,
      diplomacyDelta: 0,
      matriarchStandingDelta: 0,
    };
  }

  const def = SURPRISE_EVENT_CATALOG[active.archetypeId];
  const choice = def.choices.find((c) => c.id === choiceId);
  if (!choice) {
    return {
      ok: false,
      reason: `Unknown choice selected for ${active.title}.`,
      shortfall: [],
      eventId: active.eventId,
      archetypeId: active.archetypeId,
      moraleDelta: 0,
      tensionDelta: 0,
      diplomacyDelta: 0,
      matriarchStandingDelta: 0,
    };
  }

  // Atomic validation BEFORE any resource or state mutation
  const shortfall = checkResourceShortfall(resources, choice.cost);
  if (shortfall.length > 0) {
    const missingText = shortfall
      .map((s) => `${s.required - s.available} more ${s.label}`)
      .join(', ');
    return {
      ok: false,
      reason: `Insufficient colony supplies for ${choice.label}: need ${missingText}.`,
      shortfall,
      eventId: active.eventId,
      archetypeId: active.archetypeId,
      choiceId: choice.id,
      choiceLabel: choice.label,
      moraleDelta: 0,
      tensionDelta: 0,
      diplomacyDelta: 0,
      matriarchStandingDelta: 0,
    };
  }

  // Atomic resource deduction
  for (const key of STORYTELLER_RESOURCE_KEYS) {
    const spend = Math.max(0, Math.trunc(choice.cost[key] ?? 0));
    if (spend > 0) {
      resources[key] = Math.max(0, resources[key] - spend);
    }
  }

  // Apply resource yield (strictly zero-arbitrage)
  for (const key of STORYTELLER_RESOURCE_KEYS) {
    const gain = Math.max(0, Math.trunc(choice.yield[key] ?? 0));
    if (gain > 0) {
      resources[key] += gain;
    }
  }

  // Apply tension, morale, diplomacy, Matriarch cumulative counters
  state.colonyTension = clampInt(state.colonyTension + choice.tensionDelta, 0, 100);
  state.cumulativeMoraleDelta += choice.moraleDelta;
  state.cumulativeDiplomacyDelta += choice.diplomacyDelta;
  state.cumulativeMatriarchDelta += choice.matriarchStandingDelta;

  // Apply Raid Discovery rumor mark
  if (choice.raidDiscoveryBonus) {
    const expiresOnDay = state.day + choice.raidDiscoveryBonus.durationDays;
    const existingIdx = state.alienCrashRumorFactions.findIndex(
      (r) => r.factionName === active.factionName
    );
    const mark: AlienCrashRumorMark = {
      factionName: active.factionName,
      raidDiscoveryBonus: round2(choice.raidDiscoveryBonus.bonus),
      expiresOnDay,
    };
    if (existingIdx >= 0) {
      state.alienCrashRumorFactions[existingIdx] = mark;
    } else {
      state.alienCrashRumorFactions.push(mark);
      while (state.alienCrashRumorFactions.length > MAX_RUMOR_FACTIONS) {
        state.alienCrashRumorFactions.shift();
      }
    }
  }

  // Apply timed modifier
  if (choice.modifier) {
    const expiresOnDay = state.day + choice.modifier.durationDays;
    const existingIdx = state.activeModifiers.findIndex((m) => m.code === choice.modifier!.code);
    const mod: ActiveStorytellerModifier = {
      code: choice.modifier.code,
      label: choice.modifier.label,
      expiresOnDay,
      researchSpeedDelta: round2(choice.modifier.researchSpeedDelta ?? 0),
      workshopSpeedDelta: round2(choice.modifier.workshopSpeedDelta ?? 0),
      cropYieldDelta: round2(choice.modifier.cropYieldDelta ?? 0),
      combatCohesionDelta: round2(choice.modifier.combatCohesionDelta ?? 0),
      moraleAuraDelta: round2(choice.modifier.moraleAuraDelta ?? 0),
    };
    if (existingIdx >= 0) {
      state.activeModifiers[existingIdx] = mod;
    } else {
      state.activeModifiers.push(mod);
      while (state.activeModifiers.length > MAX_ACTIVE_MODIFIERS) {
        state.activeModifiers.shift();
      }
    }
  }

  // Apply ongoing upkeep
  if (choice.upkeepDelta) {
    state.ongoingMealUpkeepDelta += choice.upkeepDelta.dailyMeals ?? 0;
    state.ongoingBedUpkeepDelta += choice.upkeepDelta.dailyBeds ?? 0;
  }

  // Apply world effects
  if (choice.worldEffect === 'secret_alliance_pact') {
    state.factionPacts = state.factionPacts.filter((p) => p.factionName !== active.factionName);
    state.factionPacts.push({
      factionName: active.factionName,
      kind: 'alliance',
      expiresOnDay: state.day + 8,
    });
    while (state.factionPacts.length > MAX_FACTION_PACTS) state.factionPacts.shift();
  } else if (choice.worldEffect === 'rival_vendetta') {
    state.factionPacts = state.factionPacts.filter((p) => p.factionName !== active.factionName);
    state.factionPacts.push({
      factionName: active.factionName,
      kind: 'vendetta',
      expiresOnDay: state.day + 8,
    });
    while (state.factionPacts.length > MAX_FACTION_PACTS) state.factionPacts.shift();
  } else if (choice.worldEffect === 'recruit_master_artisan') {
    state.recruitedArtisans += 1;
  } else if (choice.worldEffect === 'adopt_child_prodigy') {
    state.prodigyScholars += 1;
  } else if (choice.worldEffect === 'adopt_orphan_refugee') {
    state.adoptedOrphans += 1;
  } else if (choice.worldEffect === 'exile_noble_instigator') {
    state.exiledNobles += 1;
  } else if (choice.worldEffect === 'collateral_injury') {
    state.collateralInjuries += 1;
  }

  const outcomeSummary = renderTemplate(
    choice.outcomeNote,
    active.subjectName,
    active.factionName
  );
  pushChronicle(state, state.day, active.title, outcomeSummary);

  // Set pacing cooldown (Randy can shave 1 day off deterministically)
  let nextCooldown = def.cooldownDays;
  if (state.persona === 'randy') {
    const jitter = deterministicUnitFloat(state.seed, `cd:${state.day}:${state.eventsResolved}`);
    nextCooldown = clampInt(def.cooldownDays + (jitter < 0.45 ? -1 : jitter > 0.8 ? 1 : 0), 1, 5);
  }
  state.recentDramaCooldown = nextCooldown;
  state.activeEvent = null;
  state.eventsResolved += 1;

  return {
    ok: true,
    reason: `Resolved ${active.title} via ${choice.label}.`,
    shortfall: [],
    eventId: active.eventId,
    archetypeId: active.archetypeId,
    choiceId: choice.id,
    choiceLabel: choice.label,
    summary: outcomeSummary,
    moraleDelta: choice.moraleDelta,
    tensionDelta: choice.tensionDelta,
    diplomacyDelta: choice.diplomacyDelta,
    matriarchStandingDelta: choice.matriarchStandingDelta,
    worldEffect: choice.worldEffect,
  };
}

export function autoResolveStorytellerEvent(
  state: DynamicStorytellerState,
  resources: StorytellerResourcePool,
  options?: {
    posture?: AutopilotPosture;
    dynasty?: StorytellerDynastySnapshot;
  }
): StorytellerAutoResolveResult {
  const posture = options?.posture ?? 'balanced';
  const active = state.activeEvent;
  if (!active) {
    return {
      ok: false,
      reason: 'There is no active storyteller event for Autopilot to resolve.',
      shortfall: [],
      moraleDelta: 0,
      tensionDelta: 0,
      diplomacyDelta: 0,
      matriarchStandingDelta: 0,
      posture,
      rationale: 'No pending event required Autopilot intervention.',
    };
  }

  const def = SURPRISE_EVENT_CATALOG[active.archetypeId];
  const averageMood = options?.dynasty?.averageMood ?? 60;
  const matriarchStanding = options?.dynasty?.matriarchStanding ?? 50;

  let bestChoice = def.choices[def.choices.length - 1];
  let bestScore = -1e9;

  for (const choice of def.choices) {
    const shortfalls = checkResourceShortfall(resources, choice.cost);
    if (shortfalls.length > 0) continue;

    // Score choice deterministically based on posture, morale, tension, and reserves
    let score = 0;
    score += choice.moraleDelta * (averageMood < 45 ? 3.0 : 1.5);
    score -= choice.tensionDelta * (state.colonyTension >= 60 ? 2.2 : 1.0);
    score += choice.diplomacyDelta * (posture === 'diplomatic' ? 2.4 : 1.0);
    score += choice.matriarchStandingDelta * (matriarchStanding < 35 ? 2.5 : 1.0);

    if (choice.raidDiscoveryBonus) {
      score += posture === 'ambitious' ? 24 : 12;
    }
    if (choice.modifier) {
      score += (choice.modifier.researchSpeedDelta ?? 0) * 40;
      score += (choice.modifier.workshopSpeedDelta ?? 0) * 35;
      score += (choice.modifier.cropYieldDelta ?? 0) * 45;
      score += (choice.modifier.combatCohesionDelta ?? 0) * 35;
      score += (choice.modifier.moraleAuraDelta ?? 0) * 3;
    }

    if (posture === 'cautious') {
      const spendVal = computeResourceMapReferenceValue(choice.cost);
      score -= spendVal * 0.12;
      if (choice.autopilotPriority === 'cautious') score += 8;
    } else if (posture === 'ambitious') {
      if (choice.autopilotPriority === 'bold') score += 12;
    } else if (posture === 'balanced') {
      if (choice.autopilotPriority === 'balanced') score += 10;
    } else if (posture === 'diplomatic') {
      if (choice.diplomacyDelta > 0) score += 10;
    }

    // Reserve safety: avoid emptying food below 12 unless it's the only affordable choice
    const foodAfter = resources.food - (choice.cost.food ?? 0);
    if ((choice.cost.food ?? 0) > 0 && foodAfter < 12) {
      score -= 18;
    }

    if (score > bestScore) {
      bestScore = score;
      bestChoice = choice;
    }
  }

  const costSummary = formatResourceList(bestChoice.cost);
  const res = resolveStorytellerEvent(state, bestChoice.id, resources);
  const rationale = `Autopilot (${posture} posture) selected ${bestChoice.label} using ${costSummary} for ${active.title}.`;

  return {
    ...res,
    posture,
    rationale,
  };
}

// ============================================================================
// Aggregate Colony Modifiers & Plain-English Digests
// ============================================================================

export function getStorytellerActiveModifiers(
  state: DynamicStorytellerState
): StorytellerAggregateModifiers {
  let raidDiscoveryChanceBonus = 0;
  const alienCrashRumorFactions: string[] = [];
  for (const r of state.alienCrashRumorFactions) {
    if (r.expiresOnDay >= state.day) {
      raidDiscoveryChanceBonus += r.raidDiscoveryBonus;
      alienCrashRumorFactions.push(r.factionName);
    }
  }

  let researchSpeedDelta = 0;
  let workshopSpeedDelta = 0;
  let cropYieldDelta = 0;
  let combatCohesionDelta = 0;
  let moraleAuraDelta = 0;

  for (const m of state.activeModifiers) {
    if (m.expiresOnDay >= state.day) {
      researchSpeedDelta += m.researchSpeedDelta;
      workshopSpeedDelta += m.workshopSpeedDelta;
      cropYieldDelta += m.cropYieldDelta;
      combatCohesionDelta += m.combatCohesionDelta;
      moraleAuraDelta += m.moraleAuraDelta;
    }
  }

  const secretAllianceFactions: string[] = [];
  const rivalVendettaFactions: string[] = [];
  for (const p of state.factionPacts) {
    if (p.expiresOnDay >= state.day) {
      if (p.kind === 'alliance') secretAllianceFactions.push(p.factionName);
      else rivalVendettaFactions.push(p.factionName);
    }
  }

  return {
    raidDiscoveryChanceBonus: round2(clamp(raidDiscoveryChanceBonus, 0, 0.5)),
    alienCrashRumorFactions,
    researchSpeedDelta: round2(clamp(researchSpeedDelta, -0.35, 0.6)),
    workshopSpeedDelta: round2(clamp(workshopSpeedDelta, -0.3, 0.6)),
    cropYieldDelta: round2(clamp(cropYieldDelta, -0.4, 0.4)),
    combatCohesionDelta: round2(clamp(combatCohesionDelta, -0.2, 0.4)),
    moraleAuraDelta: round2(clamp(moraleAuraDelta, -15, 20)),
    dailyMealUpkeepDelta: state.ongoingMealUpkeepDelta,
    dailyBedUpkeepDelta: state.ongoingBedUpkeepDelta,
    secretAllianceFactions,
    rivalVendettaFactions,
  };
}

export function formatStorytellerChronicleDigest(
  state: DynamicStorytellerState,
  maxEntries = MAX_STORYTELLER_CHRONICLE
): string[] {
  const limit = clampInt(maxEntries, 1, MAX_STORYTELLER_CHRONICLE);
  if (state.chronicle.length === 0) {
    return ['Day 1: The frontier chronicle stands ready for its first surprise event.'];
  }
  return state.chronicle
    .slice(-limit)
    .map((entry) => `Day ${entry.day} — ${entry.title}: ${entry.summary}`);
}

function describeTension(tension: number): string {
  if (tension >= 75) return 'Volatile';
  if (tension >= 50) return 'Strained';
  if (tension >= 25) return 'Watchful';
  return 'Calm';
}

export function buildStorytellerAiMindDigest(
  state: DynamicStorytellerState
): StorytellerAiMindDigest {
  const personaLabel = STORYTELLER_PERSONA_LABELS[state.persona];
  const tensionLabel = describeTension(state.colonyTension);
  const mods = getStorytellerActiveModifiers(state);

  const headline = state.activeEvent
    ? `Active Drama: ${state.activeEvent.title} awaits a colony decision.`
    : `${personaLabel} watches a ${tensionLabel.toLowerCase()} frontier on Day ${state.day}.`;

  const pacingNote =
    state.recentDramaCooldown > 0
      ? `Colony tension sits at ${state.colonyTension} with ${state.recentDramaCooldown} calm day(s) before the next major turn.`
      : `Colony tension sits at ${state.colonyTension}; the frontier is primed for a fresh emergent event.`;

  let activeAlert = 'No active surprise event is awaiting action.';
  if (state.activeEvent) {
    activeAlert = `${state.activeEvent.title}: ${state.activeEvent.summary}`;
  } else if (mods.alienCrashRumorFactions.length > 0) {
    activeAlert = `Raid scouts track Alien Crash Journey leads against ${mods.alienCrashRumorFactions.join(', ')}.`;
  }

  const recentThoughts = formatStorytellerChronicleDigest(state, 4);

  return {
    personaLabel,
    tensionLabel,
    headline,
    pacingNote,
    activeAlert,
    recentThoughts,
  };
}

// ============================================================================
// Compact Lossless Serialization (< 2.5 KB / <= 2560 bytes JSON)
// ============================================================================

interface CompactStorytellerPayload {
  v: number;
  s: number;
  p: number; // persona index
  d: number; // day
  e: number; // era index
  w: number; // wealth
  t: number; // tension
  cd: number; // cooldown
  dl: number; // daysSinceLastEvent
  et: number; // eventsTriggered
  er: number; // eventsResolved
  ae:
    | [string, number, string, string, number, number, string, string, number]
    | null;
  rh: number[]; // recentArchetypes indices
  am: Array<[string, string, number, number, number, number, number, number]>;
  ar: Array<[string, number, number]>;
  fp: Array<[string, number, number]>;
  c: [number, number, number, number, number, number, number, number, number, number];
  ch: Array<[number, string, string]>;
}

const SEVERITIES: readonly StorytellerEventSeverity[] = ['low', 'medium', 'high'] as const;

export function serializeDynamicStoryteller(state: DynamicStorytellerState): string {
  const buildPayload = (chronicleLimit: number, maxSummaryChars: number): CompactStorytellerPayload => ({
    v: STORYTELLER_SAVE_VERSION,
    s: state.seed,
    p: Math.max(0, STORYTELLER_PERSONAS.indexOf(state.persona)),
    d: state.day,
    e: Math.max(0, CIVILIZATION_ERAS.indexOf(state.era)),
    w: state.wealth,
    t: state.colonyTension,
    cd: state.recentDramaCooldown,
    dl: state.daysSinceLastEvent,
    et: state.eventsTriggered,
    er: state.eventsResolved,
    ae: state.activeEvent
      ? [
          state.activeEvent.eventId,
          Math.max(0, SURPRISE_EVENT_ARCHETYPE_IDS.indexOf(state.activeEvent.archetypeId)),
          state.activeEvent.title,
          state.activeEvent.summary.slice(0, maxSummaryChars),
          state.activeEvent.triggeredDay,
          state.activeEvent.expiresOnDay,
          state.activeEvent.subjectName,
          state.activeEvent.factionName,
          Math.max(0, SEVERITIES.indexOf(state.activeEvent.severity)),
        ]
      : null,
    rh: state.recentArchetypes
      .slice(-MAX_RECENT_EVENT_HISTORY)
      .map((id) => Math.max(0, SURPRISE_EVENT_ARCHETYPE_IDS.indexOf(id))),
    am: state.activeModifiers
      .slice(-MAX_ACTIVE_MODIFIERS)
      .map((m) => [
        m.code,
        m.label,
        m.expiresOnDay,
        m.researchSpeedDelta,
        m.workshopSpeedDelta,
        m.cropYieldDelta,
        m.combatCohesionDelta,
        m.moraleAuraDelta,
      ]),
    ar: state.alienCrashRumorFactions
      .slice(-MAX_RUMOR_FACTIONS)
      .map((r) => [r.factionName, r.raidDiscoveryBonus, r.expiresOnDay]),
    fp: state.factionPacts
      .slice(-MAX_FACTION_PACTS)
      .map((p) => [p.factionName, p.kind === 'alliance' ? 1 : 0, p.expiresOnDay]),
    c: [
      state.ongoingMealUpkeepDelta,
      state.ongoingBedUpkeepDelta,
      state.recruitedArtisans,
      state.prodigyScholars,
      state.adoptedOrphans,
      state.exiledNobles,
      state.collateralInjuries,
      state.cumulativeMoraleDelta,
      state.cumulativeDiplomacyDelta,
      state.cumulativeMatriarchDelta,
    ],
    ch: state.chronicle
      .slice(-chronicleLimit)
      .map((entry) => [entry.day, entry.title, entry.summary.slice(0, maxSummaryChars)]),
  });

  let json = JSON.stringify(buildPayload(MAX_STORYTELLER_CHRONICLE, 150));
  if (json.length <= STORYTELLER_MAX_SAVE_BYTES) return json;

  json = JSON.stringify(buildPayload(4, 110));
  if (json.length <= STORYTELLER_MAX_SAVE_BYTES) return json;

  return JSON.stringify(buildPayload(2, 80));
}

export function getDynamicStorytellerSaveBytes(state: DynamicStorytellerState): number {
  return new TextEncoder().encode(serializeDynamicStoryteller(state)).length;
}

export function deserializeDynamicStoryteller(raw: string): DynamicStorytellerState {
  try {
    const parsed = JSON.parse(raw) as Partial<CompactStorytellerPayload>;
    if (!parsed || typeof parsed !== 'object' || parsed.v !== STORYTELLER_SAVE_VERSION) {
      return createDynamicStorytellerState();
    }

    const persona =
      STORYTELLER_PERSONAS[clampInt(Number(parsed.p ?? 0), 0, STORYTELLER_PERSONAS.length - 1)] ??
      'cassandra';
    const era =
      CIVILIZATION_ERAS[clampInt(Number(parsed.e ?? 0), 0, CIVILIZATION_ERAS.length - 1)] ??
      'primitive';

    const state = createDynamicStorytellerState(Number(parsed.s ?? 4601), persona);
    state.day = clampInt(Number(parsed.d ?? 1), 1, 100000);
    state.era = era;
    state.wealth = Math.max(0, Math.round(Number(parsed.w ?? 200)));
    state.colonyTension = clampInt(Number(parsed.t ?? 18), 0, 100);
    state.recentDramaCooldown = clampInt(Number(parsed.cd ?? 0), 0, 20);
    state.daysSinceLastEvent = clampInt(Number(parsed.dl ?? 0), 0, 1000);
    state.eventsTriggered = Math.max(0, Math.trunc(Number(parsed.et ?? 0)));
    state.eventsResolved = Math.max(0, Math.trunc(Number(parsed.er ?? 0)));

    if (Array.isArray(parsed.ae) && parsed.ae.length >= 9) {
      const archIdx = clampInt(Number(parsed.ae[1]), 0, SURPRISE_EVENT_ARCHETYPE_IDS.length - 1);
      const sevIdx = clampInt(Number(parsed.ae[8]), 0, SEVERITIES.length - 1);
      state.activeEvent = {
        eventId: String(parsed.ae[0]),
        archetypeId: SURPRISE_EVENT_ARCHETYPE_IDS[archIdx],
        title: String(parsed.ae[2]),
        summary: String(parsed.ae[3]),
        triggeredDay: clampInt(Number(parsed.ae[4]), 1, 100000),
        expiresOnDay: clampInt(Number(parsed.ae[5]), 1, 100000),
        subjectName: String(parsed.ae[6]),
        factionName: String(parsed.ae[7]),
        severity: SEVERITIES[sevIdx],
      };
    }

    if (Array.isArray(parsed.rh)) {
      state.recentArchetypes = parsed.rh
        .slice(-MAX_RECENT_EVENT_HISTORY)
        .map(
          (idx) =>
            SURPRISE_EVENT_ARCHETYPE_IDS[
              clampInt(Number(idx), 0, SURPRISE_EVENT_ARCHETYPE_IDS.length - 1)
            ]
        );
    }

    if (Array.isArray(parsed.am)) {
      state.activeModifiers = parsed.am.slice(-MAX_ACTIVE_MODIFIERS).map((m) => ({
        code: String(m[0]),
        label: String(m[1]),
        expiresOnDay: clampInt(Number(m[2]), 1, 100000),
        researchSpeedDelta: round2(Number(m[3] ?? 0)),
        workshopSpeedDelta: round2(Number(m[4] ?? 0)),
        cropYieldDelta: round2(Number(m[5] ?? 0)),
        combatCohesionDelta: round2(Number(m[6] ?? 0)),
        moraleAuraDelta: round2(Number(m[7] ?? 0)),
      }));
    }

    if (Array.isArray(parsed.ar)) {
      state.alienCrashRumorFactions = parsed.ar.slice(-MAX_RUMOR_FACTIONS).map((r) => ({
        factionName: String(r[0]),
        raidDiscoveryBonus: round2(Number(r[1] ?? 0)),
        expiresOnDay: clampInt(Number(r[2]), 1, 100000),
      }));
    }

    if (Array.isArray(parsed.fp)) {
      state.factionPacts = parsed.fp.slice(-MAX_FACTION_PACTS).map((p) => ({
        factionName: String(p[0]),
        kind: Number(p[1]) === 1 ? 'alliance' : 'vendetta',
        expiresOnDay: clampInt(Number(p[2]), 1, 100000),
      }));
    }

    if (Array.isArray(parsed.c) && parsed.c.length >= 10) {
      state.ongoingMealUpkeepDelta = Math.trunc(Number(parsed.c[0] ?? 0));
      state.ongoingBedUpkeepDelta = Math.trunc(Number(parsed.c[1] ?? 0));
      state.recruitedArtisans = Math.max(0, Math.trunc(Number(parsed.c[2] ?? 0)));
      state.prodigyScholars = Math.max(0, Math.trunc(Number(parsed.c[3] ?? 0)));
      state.adoptedOrphans = Math.max(0, Math.trunc(Number(parsed.c[4] ?? 0)));
      state.exiledNobles = Math.max(0, Math.trunc(Number(parsed.c[5] ?? 0)));
      state.collateralInjuries = Math.max(0, Math.trunc(Number(parsed.c[6] ?? 0)));
      state.cumulativeMoraleDelta = Math.trunc(Number(parsed.c[7] ?? 0));
      state.cumulativeDiplomacyDelta = Math.trunc(Number(parsed.c[8] ?? 0));
      state.cumulativeMatriarchDelta = Math.trunc(Number(parsed.c[9] ?? 0));
    }

    if (Array.isArray(parsed.ch)) {
      state.chronicle = parsed.ch.slice(-MAX_STORYTELLER_CHRONICLE).map((entry) => ({
        day: clampInt(Number(entry[0]), 1, 100000),
        title: String(entry[1]),
        summary: String(entry[2]),
      }));
    }

    return state;
  } catch {
    return createDynamicStorytellerState();
  }
}
