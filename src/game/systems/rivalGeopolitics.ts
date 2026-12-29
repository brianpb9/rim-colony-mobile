// ============================================================================
// Wave 52 Track 1 — Living World Rival Empire Geopolitics, Ideoligion Crusades
// & Peace Summits Core
//
// Pure, 100% deterministic TypeScript simulation module:
//   - Zero non-seeded RNG calls (deterministic mulberry32 + FNV-1a 32-bit hash)
//   - Zero runtime-bridge imports, zero UI imports, zero side effects on import
//   - Strictly < 2.0 KB (< 2048 bytes UTF-8) lossless compact serialization
//   - 100% plain-English user-facing labels (zero raw snake_case leaks)
//   - Zero freebies, zero arbitrage, strict atomic supply deductions
//   - Zero enemy nerfs: Crusade raids always scale honestly to full rival power
//
// Models 5 Living Rival Empires & Blocs:
//   1. Iron Crown Dominion  (Iron Martial)
//   2. Solstice Synod       (Solstice Orthodox)
//   3. Ashen Freehold       (Free Mercantile)
//   4. Emerald Covenant     (Verdant Harmony)
//   5. Cyber-Archon Cult    (Cyber Singularity)
// ============================================================================

export const RIVAL_GEOPOLITICS_SAVE_VERSION = 1;
export const RIVAL_GEOPOLITICS_MAX_SAVE_BYTES = 2048;

export const MIN_EMPIRE_TERRITORY = 1;
export const MAX_EMPIRE_TERRITORY = 8;
export const MIN_EMPIRE_MILITARY = 20;
export const MAX_EMPIRE_MILITARY = 100;
export const MIN_EMPIRE_RELATION = -100;
export const MAX_EMPIRE_RELATION = 100;

export const CRUSADE_ULTIMATUM_WINDOW_DAYS = 3;
export const MISSIONARY_WAVE_DURATION_DAYS = 4;
export const COUNTER_COALITION_MIN_RELATION = 20;
export const PEACE_SUMMIT_COOLDOWN_DAYS = 3;

export const MAX_ACTIVE_BLOCS = 3;
export const MAX_ACTIVE_ULTIMATUMS = 2;
export const MAX_ACTIVE_MISSIONARIES = 2;
export const MAX_ACTIVE_RAID_ALERTS = 2;
export const MAX_GEOPOLITICS_CHRONICLE = 6;
export const MAX_GEOPOLITICS_AI_MIND = 4;

export const COUNTER_COALITION_BLOC_ID = 'bloc-pact';
export const DEFAULT_GEOPOLITICS_SEED = 5201;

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
  const r = seededFloat(seed, ...parts);
  return lo + Math.floor(r * (hi - lo + 1));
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

// ---------------------------------------------------------------------------
// 2. Core Types, Constants & Plain-English Labels
// ---------------------------------------------------------------------------

export type RivalEmpireId =
  | 'iron_crown_dominion'
  | 'solstice_synod'
  | 'ashen_freehold'
  | 'emerald_covenant'
  | 'cyber_archon_cult';

export const RIVAL_EMPIRE_IDS: readonly RivalEmpireId[] = Object.freeze([
  'iron_crown_dominion',
  'solstice_synod',
  'ashen_freehold',
  'emerald_covenant',
  'cyber_archon_cult',
]);

export type RivalIdeoligionEthos =
  | 'iron_martial'
  | 'solstice_orthodox'
  | 'free_mercantile'
  | 'verdant_harmony'
  | 'cyber_singularity';

export const RIVAL_ETHOS_IDS: readonly RivalIdeoligionEthos[] = Object.freeze([
  'iron_martial',
  'solstice_orthodox',
  'free_mercantile',
  'verdant_harmony',
  'cyber_singularity',
]);

export const RIVAL_ETHOS_LABELS: Readonly<Record<RivalIdeoligionEthos, string>> = Object.freeze({
  iron_martial: 'Iron Martial',
  solstice_orthodox: 'Solstice Orthodox',
  free_mercantile: 'Free Mercantile',
  verdant_harmony: 'Verdant Harmony',
  cyber_singularity: 'Cyber Singularity',
});

export type DiplomaticStance =
  | 'allied'
  | 'trade_pact'
  | 'neutral'
  | 'tense'
  | 'hostile'
  | 'crusade';

export const DIPLOMATIC_STANCES: readonly DiplomaticStance[] = Object.freeze([
  'allied',
  'trade_pact',
  'neutral',
  'tense',
  'hostile',
  'crusade',
]);

export const DIPLOMATIC_STANCE_LABELS: Readonly<Record<DiplomaticStance, string>> = Object.freeze({
  allied: 'Allied',
  trade_pact: 'Trade Pact',
  neutral: 'Neutral',
  tense: 'Tense',
  hostile: 'Hostile',
  crusade: 'Crusade',
});

export type GeopoliticalBlocKind =
  | 'trade_bloc'
  | 'anti_colony_coalition'
  | 'counter_coalition';

export const BLOC_KINDS: readonly GeopoliticalBlocKind[] = Object.freeze([
  'trade_bloc',
  'anti_colony_coalition',
  'counter_coalition',
]);

export const BLOC_KIND_LABELS: Readonly<Record<GeopoliticalBlocKind, string>> = Object.freeze({
  trade_bloc: 'Trade Bloc',
  anti_colony_coalition: 'Anti-Colony Coalition',
  counter_coalition: 'Counter-Coalition Pact',
});

export type GeopoliticsResourceKey = 'silver' | 'meal' | 'steel' | 'books';

export const GEOPOLITICS_RESOURCE_KEYS: readonly GeopoliticsResourceKey[] = Object.freeze([
  'silver',
  'meal',
  'steel',
  'books',
]);

export const GEOPOLITICS_RESOURCE_LABELS: Readonly<Record<GeopoliticsResourceKey, string>> =
  Object.freeze({
    silver: 'Silver',
    meal: 'Meals',
    steel: 'Steel',
    books: 'Knowledge Books',
  });

export interface GeopoliticsSupplyPool {
  silver: number;
  meal: number;
  steel: number;
  books: number;
  wood?: number;
  stone?: number;
  raw_food?: number;
  cloth?: number;
  component?: number;
  chemfuel?: number;
}

export type SupplyCostManifest = Partial<Record<GeopoliticsResourceKey, number>>;

export interface SupplyShortfall {
  readonly resource: GeopoliticsResourceKey;
  readonly label: string;
  readonly required: number;
  readonly available: number;
  readonly missing: number;
}

export function createGeopoliticsSupplyPool(
  overrides: Partial<GeopoliticsSupplyPool> = {}
): Required<Pick<GeopoliticsSupplyPool, GeopoliticsResourceKey>> & GeopoliticsSupplyPool {
  return {
    silver: Math.max(0, Math.floor(overrides.silver ?? 0)),
    meal: Math.max(0, Math.floor(overrides.meal ?? 0)),
    steel: Math.max(0, Math.floor(overrides.steel ?? 0)),
    books: Math.max(0, Math.floor(overrides.books ?? 0)),
    ...(overrides.wood !== undefined ? { wood: Math.max(0, Math.floor(overrides.wood)) } : {}),
    ...(overrides.stone !== undefined ? { stone: Math.max(0, Math.floor(overrides.stone)) } : {}),
    ...(overrides.raw_food !== undefined
      ? { raw_food: Math.max(0, Math.floor(overrides.raw_food)) }
      : {}),
    ...(overrides.cloth !== undefined ? { cloth: Math.max(0, Math.floor(overrides.cloth)) } : {}),
    ...(overrides.component !== undefined
      ? { component: Math.max(0, Math.floor(overrides.component)) }
      : {}),
    ...(overrides.chemfuel !== undefined
      ? { chemfuel: Math.max(0, Math.floor(overrides.chemfuel)) }
      : {}),
  };
}

export type CrusadeUltimatumChoice = 'pay_tribute' | 'summit_parley' | 'defy_crusade';
export type MissionaryResponseMode = 'tolerate_integrate' | 'counter_debate';

export type GeopoliticsChronicleKind =
  | 'expansion'
  | 'skirmish'
  | 'bloc_formed'
  | 'missionary'
  | 'ultimatum'
  | 'summit'
  | 'tribute'
  | 'crusade_raid'
  | 'counter_coalition'
  | 'raid_outcome';

const CHRONICLE_KINDS: readonly GeopoliticsChronicleKind[] = Object.freeze([
  'expansion',
  'skirmish',
  'bloc_formed',
  'missionary',
  'ultimatum',
  'summit',
  'tribute',
  'crusade_raid',
  'counter_coalition',
  'raid_outcome',
]);

// Plain-English catalogs for compact lossless serialization
const ULTIMATUM_REASON_CATALOG: readonly string[] = Object.freeze([
  'Demands tribute to curb your expanding frontier dominion.',
  'Condemns your unorthodox alien blueprints as a threat to regional order.',
  'Declares an ideological crusade against your colony creed and growing wealth.',
  'Enforces an Anti-Colony Coalition mandate demanding immediate submission.',
  'Claims disputed borderlands surrounding your daughter colonies.',
]);

const MISSIONARY_THEME_CATALOG: readonly string[] = Object.freeze([
  'Martial Discipline vs Civic Pluralism',
  'Solar Orthodoxy vs Colony Tolerance',
  'Free Exchange Creed vs Communal Oath',
  'Verdant Stewardship vs Industrial Extraction',
  'Machine Transcendence vs Human Hearth',
]);

const RAID_REASON_CATALOG: readonly string[] = Object.freeze([
  'Colony defied the Crusade Ultimatum and prepared for battle.',
  'Crusade Ultimatum deadline expired without tribute or peace summit.',
]);

const KNOWN_IDEOLIGION_LABELS: Readonly<Record<string, string>> = Object.freeze({
  church_of_dawn: 'Church of Dawn',
  wilderness_pact: 'Wilderness Pact',
  iron_vanguard: 'Iron Vanguard',
  church_of_singularity: 'Church of the Singularity',
  archon_logic_creed: 'Archon Logic Creed',
  iron_martial: 'Iron Martial',
  solstice_orthodox: 'Solstice Orthodox',
  free_mercantile: 'Free Mercantile',
  verdant_harmony: 'Verdant Harmony',
  cyber_singularity: 'Cyber Singularity',
});

export function formatPlainIdeoligionLabel(ideoligion: string): string {
  const trimmed = String(ideoligion ?? '').trim();
  if (!trimmed) return 'Frontier Hearth';
  const normalized = trimmed.toLowerCase();
  if (KNOWN_IDEOLIGION_LABELS[normalized]) {
    return KNOWN_IDEOLIGION_LABELS[normalized];
  }
  const words = trimmed
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length > 0);
  if (words.length === 0) return 'Frontier Hearth';
  return words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ')
    .slice(0, 40);
}

function sanitizePlainText(input: string, fallback: string, maxLen: number): string {
  const cleaned = String(input ?? '')
    .replace(/\b([a-z][a-z0-9]*)_([a-z0-9_]+)\b/g, (_m, a: string, b: string) => {
      return `${a} ${b.replace(/_/g, ' ')}`;
    })
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

function sanitizeIdentifier(input: string, fallback: string, maxLen: number): string {
  const cleaned = String(input ?? '')
    .replace(/[^a-zA-Z0-9-]/g, '')
    .slice(0, maxLen);
  return cleaned || fallback;
}

// ---------------------------------------------------------------------------
// 3. Rival Empire Catalog (5 Distinct Living Powers)
// ---------------------------------------------------------------------------

export interface RivalEmpireProfile {
  readonly id: RivalEmpireId;
  readonly name: string;
  readonly ethos: RivalIdeoligionEthos;
  readonly ethosLabel: string;
  readonly capitalName: string;
  readonly leaderTitle: string;
  readonly summary: string;
  readonly initialTerritory: number;
  readonly initialMilitary: number;
  readonly initialRelation: number;
  readonly expansionDrive: number; // 1..3
  readonly missionaryZeal: number; // 1..3
  readonly crusadeAggression: number; // 1..3
  readonly tradeInclination: number; // 1..3
  readonly alienSuspicion: number; // 0..3
  readonly defaultMissionaryThemeIndex: number;
}

export const RIVAL_EMPIRE_CATALOG: Readonly<Record<RivalEmpireId, RivalEmpireProfile>> =
  Object.freeze({
    iron_crown_dominion: Object.freeze({
      id: 'iron_crown_dominion',
      name: 'Iron Crown Dominion',
      ethos: 'iron_martial',
      ethosLabel: RIVAL_ETHOS_LABELS.iron_martial,
      capitalName: 'Ironspire Bastion',
      leaderTitle: 'Marshal-Regent',
      summary:
        'Expansionist martial monarchy demanding frontier deference, steel tribute, and decisive trials of strength.',
      initialTerritory: 3,
      initialMilitary: 74,
      initialRelation: -18,
      expansionDrive: 3,
      missionaryZeal: 1,
      crusadeAggression: 3,
      tradeInclination: 1,
      alienSuspicion: 1,
      defaultMissionaryThemeIndex: 0,
    }),
    solstice_synod: Object.freeze({
      id: 'solstice_synod',
      name: 'Solstice Synod',
      ethos: 'solstice_orthodox',
      ethosLabel: RIVAL_ETHOS_LABELS.solstice_orthodox,
      capitalName: 'Sunspire Abbey',
      leaderTitle: 'High Prelate',
      summary:
        'Zealous orthodox sun-faith theocracy dispatching preachers across the frontier and opposing forbidden machine creeds.',
      initialTerritory: 3,
      initialMilitary: 58,
      initialRelation: 5,
      expansionDrive: 2,
      missionaryZeal: 3,
      crusadeAggression: 2,
      tradeInclination: 2,
      alienSuspicion: 3,
      defaultMissionaryThemeIndex: 1,
    }),
    ashen_freehold: Object.freeze({
      id: 'ashen_freehold',
      name: 'Ashen Freehold',
      ethos: 'free_mercantile',
      ethosLabel: RIVAL_ETHOS_LABELS.free_mercantile,
      capitalName: 'Ashport Exchange',
      leaderTitle: 'Guild Syndic',
      summary:
        'Pragmatic merchant league valuing open trade blocs, caravan peace, and mutual defense against warmongers.',
      initialTerritory: 2,
      initialMilitary: 46,
      initialRelation: 24,
      expansionDrive: 1,
      missionaryZeal: 1,
      crusadeAggression: 1,
      tradeInclination: 3,
      alienSuspicion: 0,
      defaultMissionaryThemeIndex: 2,
    }),
    emerald_covenant: Object.freeze({
      id: 'emerald_covenant',
      name: 'Emerald Covenant',
      ethos: 'verdant_harmony',
      ethosLabel: RIVAL_ETHOS_LABELS.verdant_harmony,
      capitalName: 'Thornvale Sanctum',
      leaderTitle: 'Grove Warden',
      summary:
        'Naturalist woodland league defending living groves and urging agrarian harmony over harsh industrialization.',
      initialTerritory: 2,
      initialMilitary: 52,
      initialRelation: 18,
      expansionDrive: 2,
      missionaryZeal: 2,
      crusadeAggression: 1,
      tradeInclination: 2,
      alienSuspicion: 2,
      defaultMissionaryThemeIndex: 3,
    }),
    cyber_archon_cult: Object.freeze({
      id: 'cyber_archon_cult',
      name: 'Cyber-Archon Cult',
      ethos: 'cyber_singularity',
      ethosLabel: RIVAL_ETHOS_LABELS.cyber_singularity,
      capitalName: 'Chrome Spire',
      leaderTitle: 'Arch-Fabricator',
      summary:
        'Transhumanist machine sect coveting alien blueprints and preaching neural transcendence across rival frontiers.',
      initialTerritory: 2,
      initialMilitary: 68,
      initialRelation: -12,
      expansionDrive: 2,
      missionaryZeal: 3,
      crusadeAggression: 3,
      tradeInclination: 1,
      alienSuspicion: 3,
      defaultMissionaryThemeIndex: 4,
    }),
  });

const EMPIRE_INDEX: ReadonlyMap<RivalEmpireId, number> = new Map(
  RIVAL_EMPIRE_IDS.map((id, idx) => [id, idx])
);

// ---------------------------------------------------------------------------
// 4. State Interfaces
// ---------------------------------------------------------------------------

export interface RivalEmpireState {
  id: RivalEmpireId;
  name: string;
  ethos: RivalIdeoligionEthos;
  ethosLabel: string;
  territoryCount: number; // 1..8
  militaryStrength: number; // 20..100
  relation: number; // -100..+100
  stance: DiplomaticStance;
  coalitionId: string | null;
  truceUntilDay: number;
  crusadeActiveUntilDay: number;
  lastSummitDay: number;
  expansionCount: number;
  skirmishesWon: number;
}

export interface GeopoliticalBloc {
  id: string;
  name: string;
  kind: GeopoliticalBlocKind;
  leaderId: RivalEmpireId;
  memberIds: RivalEmpireId[];
  formedDay: number;
  threatLevel: number; // 0..100
}

export interface IdeoligionMissionaryWave {
  id: string;
  empireId: RivalEmpireId;
  empireName: string;
  ethos: RivalIdeoligionEthos;
  ethosLabel: string;
  doctrineTheme: string;
  themeIndex: number;
  arrivedDay: number;
  expiresDay: number;
  intensity: number; // 1..3
  counterCost: SupplyCostManifest;
}

export interface CrusadeUltimatum {
  id: string;
  empireId: RivalEmpireId;
  empireName: string;
  ethos: RivalIdeoligionEthos;
  ethosLabel: string;
  issuedDay: number;
  deadlineDay: number;
  reason: string;
  reasonIndex: number;
  tributeCost: SupplyCostManifest;
  summitCost: SupplyCostManifest;
  projectedRaidStrength: number; // 55..100, never nerfed
  projectedRaiderMultiplier: number; // >= 1.15, never nerfed
  valorPrestigeOnSurvival: number; // 30..65
}

export interface ActiveCrusadeRaidAlert {
  id: string;
  empireId: RivalEmpireId;
  empireName: string;
  triggeredDay: number;
  raidStrength: number; // 55..100, full un-nerfed strength
  raiderForceMultiplier: number; // >= 1.15, zero enemy nerfs
  valorPrestigeReward: number;
  defied: boolean;
  reason: string;
  reasonIndex: number;
}

export interface GeopoliticsChronicleEntry {
  day: number;
  kind: GeopoliticsChronicleKind;
  text: string;
}

export interface GeopoliticsAiMindEntry {
  day: number;
  text: string;
}

export interface RivalGeopoliticsState {
  version: number;
  seed: number;
  day: number;
  lastSimulatedDay: number;
  empires: RivalEmpireState[];
  blocs: GeopoliticalBloc[];
  activeMissionaries: IdeoligionMissionaryWave[];
  activeUltimatums: CrusadeUltimatum[];
  activeRaidAlerts: ActiveCrusadeRaidAlert[];
  coalitionThreat: number; // 0..100
  counterCoalitionDeterrence: number; // 0..100
  nextUltimatumSeq: number;
  nextMissionarySeq: number;
  nextRaidSeq: number;
  nextBlocSeq: number;
  totalSummitsConvened: number;
  totalMissionariesResolved: number;
  totalTributesPaid: number;
  totalCrusadesDefied: number;
  totalCrusadeRaidsRepelled: number;
  totalValorPrestige: number;
  chronicle: GeopoliticsChronicleEntry[];
  aiMindLog: GeopoliticsAiMindEntry[];
}

export interface RivalGeopoliticsDailyOptions {
  day: number;
  colonyPop: number;
  colonyWealth: number;
  colonyIdeoligion: string;
  daughterColonies: number;
  alienBlueprints: number;
}

export interface GeopoliticsDailyEvent {
  day: number;
  kind: GeopoliticsChronicleKind;
  empireId?: RivalEmpireId;
  secondaryEmpireId?: RivalEmpireId;
  summary: string;
}

export interface RivalGeopoliticsDailyResult {
  day: number;
  skipped: boolean;
  colonyPowerScore: number;
  coalitionThreat: number;
  counterCoalitionDeterrence: number;
  events: GeopoliticsDailyEvent[];
  newMissionaries: IdeoligionMissionaryWave[];
  newUltimatums: CrusadeUltimatum[];
  triggeredRaids: ActiveCrusadeRaidAlert[];
  moodDelta: number;
  faithDelta: number;
}

export type GeopoliticsActionCode =
  | 'ok'
  | 'empire_not_found'
  | 'ultimatum_not_found'
  | 'raid_not_found'
  | 'insufficient_supplies'
  | 'summit_cooldown'
  | 'no_active_missionary'
  | 'relation_too_low'
  | 'already_in_counter_coalition'
  | 'empire_at_crusade';

export interface GeopoliticsActionResult {
  ok: boolean;
  code: GeopoliticsActionCode;
  reason: string;
  costPaid: Readonly<SupplyCostManifest>;
  shortfalls: readonly SupplyShortfall[];
  empireId?: RivalEmpireId;
  newStance?: DiplomaticStance;
  newRelation?: number;
  moodDelta: number;
  faithDelta: number;
  valorPrestigeAwarded: number;
  coalitionThreatAfter: number;
  counterCoalitionDeterrenceAfter: number;
  raidTriggered: ActiveCrusadeRaidAlert | null;
  chronicleEntry: string | null;
  aiMindEntry: string | null;
}

export interface RivalEmpireSummaryCard {
  readonly id: RivalEmpireId;
  readonly name: string;
  readonly ethos: RivalIdeoligionEthos;
  readonly ethosLabel: string;
  readonly capitalName: string;
  readonly leaderTitle: string;
  readonly territoryCount: number;
  readonly militaryStrength: number;
  readonly relation: number;
  readonly stance: DiplomaticStance;
  readonly stanceLabel: string;
  readonly coalitionId: string | null;
  readonly coalitionName: string | null;
  readonly coalitionKindLabel: string | null;
  readonly inCounterCoalition: boolean;
  readonly hasActiveUltimatum: boolean;
  readonly hasActiveMissionary: boolean;
  readonly truceDaysRemaining: number;
}

export interface GeopoliticalBlocSummary {
  readonly id: string;
  readonly name: string;
  readonly kind: GeopoliticalBlocKind;
  readonly kindLabel: string;
  readonly leaderId: RivalEmpireId;
  readonly leaderName: string;
  readonly memberIds: readonly RivalEmpireId[];
  readonly memberNames: readonly string[];
  readonly formedDay: number;
  readonly threatLevel: number;
}

export interface RivalGeopoliticsSummary {
  readonly day: number;
  readonly empires: readonly RivalEmpireSummaryCard[];
  readonly blocs: readonly GeopoliticalBlocSummary[];
  readonly activeUltimatums: readonly (CrusadeUltimatum & { readonly daysRemaining: number })[];
  readonly activeMissionaries: readonly (IdeoligionMissionaryWave & {
    readonly daysRemaining: number;
  })[];
  readonly activeRaidAlerts: readonly ActiveCrusadeRaidAlert[];
  readonly raidAlertActive: boolean;
  readonly debateActive: boolean;
  readonly coalitionThreat: number;
  readonly counterCoalitionDeterrence: number;
  readonly counterCoalitionCount: number;
  readonly antiColonyMemberCount: number;
  readonly hostileOrCrusadeCount: number;
  readonly totalValorPrestige: number;
  readonly totalSummitsConvened: number;
  readonly totalMissionariesResolved: number;
  readonly totalTributesPaid: number;
  readonly totalCrusadesDefied: number;
  readonly totalCrusadeRaidsRepelled: number;
  readonly headline: string;
  readonly aiMindDigest: string;
  readonly recentChronicle: readonly string[];
  readonly saveBytes: number;
}

// ---------------------------------------------------------------------------
// 5. Internal Helpers: Stance, Affinity, Blocs, Supply Accounting, Logs
// ---------------------------------------------------------------------------

export function computeIdeoligionAffinity(
  rivalEthos: RivalIdeoligionEthos,
  colonyIdeoligion: string
): number {
  const norm = String(colonyIdeoligion ?? '')
    .trim()
    .toLowerCase();

  const isDawnOrOrthodox =
    norm.includes('dawn') || norm.includes('solstice') || norm.includes('orthodox');
  const isWildernessOrVerdant =
    norm.includes('wilderness') || norm.includes('verdant') || norm.includes('nature');
  const isIronOrMartial =
    norm.includes('iron') || norm.includes('vanguard') || norm.includes('martial');
  const isCyberOrArchon =
    norm.includes('cyber') || norm.includes('singularity') || norm.includes('archon');
  const isMercantile = norm.includes('mercantile') || norm.includes('trade') || norm.includes('free');

  switch (rivalEthos) {
    case 'iron_martial':
      if (isIronOrMartial) return 2;
      if (isWildernessOrVerdant) return -1;
      if (isCyberOrArchon) return -1;
      return 0;
    case 'solstice_orthodox':
      if (isDawnOrOrthodox) return 2;
      if (isCyberOrArchon) return -2;
      if (isWildernessOrVerdant) return 1;
      if (isIronOrMartial) return -1;
      return 0;
    case 'free_mercantile':
      if (isMercantile) return 2;
      if (isDawnOrOrthodox || isWildernessOrVerdant) return 1;
      if (isCyberOrArchon) return -1;
      return 0;
    case 'verdant_harmony':
      if (isWildernessOrVerdant) return 2;
      if (isDawnOrOrthodox) return 1;
      if (isCyberOrArchon) return -2;
      if (isIronOrMartial) return -1;
      return 0;
    case 'cyber_singularity':
      if (isCyberOrArchon) return 2;
      if (isDawnOrOrthodox || isWildernessOrVerdant) return -2;
      return 0;
  }
}

export function deriveDiplomaticStance(
  relation: number,
  options: {
    hasActiveCrusade: boolean;
    inCounterCoalition: boolean;
  }
): DiplomaticStance {
  if (options.hasActiveCrusade) return 'crusade';
  if (options.inCounterCoalition && relation >= COUNTER_COALITION_MIN_RELATION) {
    return 'allied';
  }
  if (relation >= 55) return 'allied';
  if (relation >= 20) return 'trade_pact';
  if (relation >= -10) return 'neutral';
  if (relation >= -40) return 'tense';
  return 'hostile';
}

function getEmpireById(
  state: RivalGeopoliticsState,
  empireId: RivalEmpireId
): RivalEmpireState | undefined {
  return state.empires.find((e) => e.id === empireId);
}

function syncEmpireStance(state: RivalGeopoliticsState, empire: RivalEmpireState, day: number): void {
  const hasUltimatum = state.activeUltimatums.some((u) => u.empireId === empire.id);
  const hasRaid = state.activeRaidAlerts.some((r) => r.empireId === empire.id);
  const hasActiveCrusade = hasUltimatum || hasRaid || empire.crusadeActiveUntilDay >= day;
  const inCounterCoalition = empire.coalitionId === COUNTER_COALITION_BLOC_ID;

  empire.territoryCount = clamp(Math.floor(empire.territoryCount), MIN_EMPIRE_TERRITORY, MAX_EMPIRE_TERRITORY);
  empire.militaryStrength = clamp(
    Math.floor(empire.militaryStrength),
    MIN_EMPIRE_MILITARY,
    MAX_EMPIRE_MILITARY
  );
  empire.relation = clamp(Math.floor(empire.relation), MIN_EMPIRE_RELATION, MAX_EMPIRE_RELATION);
  empire.stance = deriveDiplomaticStance(empire.relation, {
    hasActiveCrusade,
    inCounterCoalition,
  });
}

function pushChronicle(
  state: RivalGeopoliticsState,
  day: number,
  kind: GeopoliticsChronicleKind,
  text: string
): string {
  const clean = sanitizePlainText(text, 'Geopolitical dispatch logged.', 104);
  state.chronicle.push({ day: Math.max(1, Math.floor(day)), kind, text: clean });
  if (state.chronicle.length > MAX_GEOPOLITICS_CHRONICLE) {
    state.chronicle.splice(0, state.chronicle.length - MAX_GEOPOLITICS_CHRONICLE);
  }
  return clean;
}

function pushAiMind(state: RivalGeopoliticsState, day: number, text: string): string {
  const clean = sanitizePlainText(text, 'World geopolitics assessed.', 84);
  state.aiMindLog.push({ day: Math.max(1, Math.floor(day)), text: clean });
  if (state.aiMindLog.length > MAX_GEOPOLITICS_AI_MIND) {
    state.aiMindLog.splice(0, state.aiMindLog.length - MAX_GEOPOLITICS_AI_MIND);
  }
  return clean;
}

function checkSupplyShortfalls(
  pool: Readonly<GeopoliticsSupplyPool>,
  cost: Readonly<SupplyCostManifest>
): SupplyShortfall[] {
  const shortfalls: SupplyShortfall[] = [];
  for (const key of GEOPOLITICS_RESOURCE_KEYS) {
    const required = Math.max(0, Math.floor(cost[key] ?? 0));
    if (required <= 0) continue;
    const available = Math.max(0, Math.floor(pool[key] ?? 0));
    if (available < required) {
      shortfalls.push({
        resource: key,
        label: GEOPOLITICS_RESOURCE_LABELS[key],
        required,
        available,
        missing: required - available,
      });
    }
  }
  return shortfalls;
}

function deductSuppliesAtomic(
  pool: GeopoliticsSupplyPool,
  cost: Readonly<SupplyCostManifest>
): { ok: true; paid: SupplyCostManifest } | { ok: false; shortfalls: SupplyShortfall[] } {
  const shortfalls = checkSupplyShortfalls(pool, cost);
  if (shortfalls.length > 0) {
    return { ok: false, shortfalls };
  }
  const paid: SupplyCostManifest = {};
  for (const key of GEOPOLITICS_RESOURCE_KEYS) {
    const required = Math.max(0, Math.floor(cost[key] ?? 0));
    if (required > 0) {
      pool[key] = Math.max(0, Math.floor(pool[key] ?? 0) - required);
      paid[key] = required;
    }
  }
  return { ok: true, paid };
}

function formatShortfallReason(shortfalls: readonly SupplyShortfall[]): string {
  const parts = shortfalls.map((s) => `${s.missing} ${s.label} (need ${s.required}, have ${s.available})`);
  return `Insufficient supplies: short ${parts.join(', ')}.`;
}

function removeEmpireFromCurrentBloc(state: RivalGeopoliticsState, empire: RivalEmpireState): void {
  const oldBlocId = empire.coalitionId;
  empire.coalitionId = null;
  if (!oldBlocId) return;

  const blocIdx = state.blocs.findIndex((b) => b.id === oldBlocId);
  if (blocIdx < 0) return;

  const bloc = state.blocs[blocIdx];
  bloc.memberIds = bloc.memberIds.filter((id) => id !== empire.id);

  // Counter-Coalition Pact stays active with >= 1 allied partner (anchored by the player colony).
  // Rival Trade Blocs and Anti-Colony Coalitions require >= 2 rival empires.
  const minMembers = bloc.kind === 'counter_coalition' ? 1 : 2;
  if (bloc.memberIds.length < minMembers) {
    for (const remainingId of bloc.memberIds) {
      const member = getEmpireById(state, remainingId);
      if (member && member.coalitionId === bloc.id) {
        member.coalitionId = null;
      }
    }
    state.blocs.splice(blocIdx, 1);
  } else if (bloc.leaderId === empire.id) {
    bloc.leaderId = bloc.memberIds[0];
  }
}

function recalculateCoalitionMetrics(state: RivalGeopoliticsState): void {
  const antiBloc = state.blocs.find((b) => b.kind === 'anti_colony_coalition');
  const counterBloc = state.blocs.find((b) => b.kind === 'counter_coalition');

  let deterrence = 0;
  if (counterBloc) {
    for (const memberId of counterBloc.memberIds) {
      const emp = getEmpireById(state, memberId);
      if (emp) {
        deterrence += Math.round(emp.militaryStrength * 0.35 + emp.territoryCount * 2.5);
      }
    }
  }
  state.counterCoalitionDeterrence = clamp(deterrence, 0, 75);

  let rawThreat = 0;
  if (antiBloc && antiBloc.memberIds.length >= 2) {
    let sum = 0;
    for (const memberId of antiBloc.memberIds) {
      const emp = getEmpireById(state, memberId);
      if (emp) {
        sum += emp.militaryStrength * 0.45 + emp.territoryCount * 3.5;
      }
    }
    rawThreat = clamp(Math.round(sum), 20, 100);
    antiBloc.threatLevel = clamp(rawThreat - Math.round(state.counterCoalitionDeterrence * 0.55), 10, 100);
  } else {
    let hostileScore = 0;
    for (const emp of state.empires) {
      if (emp.stance === 'crusade') hostileScore += 24;
      else if (emp.stance === 'hostile') hostileScore += 15;
    }
    rawThreat = clamp(hostileScore, 0, 75);
  }

  state.coalitionThreat = clamp(
    rawThreat - Math.round(state.counterCoalitionDeterrence * 0.55),
    0,
    100
  );
}

// ---------------------------------------------------------------------------
// 6. Pure Cost & Raid Strength Calculators (Zero Enemy Nerfs, Zero Freebies)
// ---------------------------------------------------------------------------

export function computeCrusadeRaidProfile(
  state: Readonly<RivalGeopoliticsState>,
  empireId: RivalEmpireId
): {
  readonly raidStrength: number;
  readonly raiderForceMultiplier: number;
  readonly valorPrestigeOnSurvival: number;
} {
  const emp = state.empires.find((e) => e.id === empireId);
  const military = emp ? emp.militaryStrength : 65;
  const territories = emp ? emp.territoryCount : 3;

  // Honest full-force calculation: Anti-Colony Coalition allies reinforce the Crusade;
  // Counter-Coalition deterrence NEVER nerfs an active Crusade raid's combat strength!
  let antiColonyAllies = 0;
  if (emp && emp.coalitionId) {
    const bloc = state.blocs.find((b) => b.id === emp.coalitionId);
    if (bloc && bloc.kind === 'anti_colony_coalition') {
      antiColonyAllies = Math.max(0, bloc.memberIds.length - 1);
    }
  }

  const raidStrength = clamp(
    Math.round(military * 0.85 + territories * 4 + antiColonyAllies * 9),
    55,
    100
  );
  const rawMultiplier = 1.15 + (military - MIN_EMPIRE_MILITARY) / 200 + antiColonyAllies * 0.08;
  const raiderForceMultiplier = Number(clamp(rawMultiplier, 1.15, 1.75).toFixed(2));
  const valorPrestigeOnSurvival = clamp(
    Math.round(25 + raidStrength * 0.32 + antiColonyAllies * 6),
    30,
    65
  );

  return {
    raidStrength,
    raiderForceMultiplier,
    valorPrestigeOnSurvival,
  };
}

export function computePeaceSummitCost(
  state: Readonly<RivalGeopoliticsState>,
  empireId: RivalEmpireId
): SupplyCostManifest {
  const activeUlt = state.activeUltimatums.find((u) => u.empireId === empireId);
  if (activeUlt) {
    return {
      silver: Math.max(1, Math.floor(activeUlt.summitCost.silver ?? 140)),
      meal: Math.max(1, Math.floor(activeUlt.summitCost.meal ?? 24)),
    };
  }
  const emp = state.empires.find((e) => e.id === empireId);
  const territories = emp ? emp.territoryCount : 2;
  const stance = emp ? emp.stance : 'neutral';

  if (stance === 'crusade') {
    return {
      silver: 145 + territories * 15,
      meal: 22 + territories * 2,
    };
  }
  if (stance === 'hostile') {
    return {
      silver: 120 + territories * 12,
      meal: 18 + territories * 2,
    };
  }
  if (stance === 'tense') {
    return {
      silver: 95 + territories * 10,
      meal: 14 + territories,
    };
  }
  return {
    silver: 80 + territories * 8,
    meal: 12 + territories,
  };
}

export function computeCounterMissionaryCost(
  state: Readonly<RivalGeopoliticsState>,
  empireId: RivalEmpireId
): SupplyCostManifest {
  const wave = state.activeMissionaries.find((m) => m.empireId === empireId);
  if (wave) {
    return {
      silver: Math.max(1, Math.floor(wave.counterCost.silver ?? 65)),
      books: Math.max(1, Math.floor(wave.counterCost.books ?? 1)),
    };
  }
  return {
    silver: 65,
    books: 1,
  };
}

export function computeCounterCoalitionCost(
  empire: Readonly<Pick<RivalEmpireState, 'territoryCount' | 'militaryStrength'>>
): SupplyCostManifest {
  return {
    silver: 110 + clamp(Math.floor(empire.territoryCount), 1, 8) * 18,
    steel: 45 + Math.floor(clamp(Math.floor(empire.militaryStrength), 20, 100) * 0.45),
  };
}

function computeUltimatumTributeCost(
  empire: Readonly<RivalEmpireState>,
  colonyWealth: number
): SupplyCostManifest {
  const wealthFactor = Math.min(80, Math.floor(Math.max(0, colonyWealth) / 140));
  return {
    silver: 125 + empire.territoryCount * 16 + wealthFactor,
    steel: 30 + Math.floor(empire.militaryStrength * 0.4),
    meal: 12 + empire.territoryCount * 2,
  };
}

// ---------------------------------------------------------------------------
// 7. State Creation
// ---------------------------------------------------------------------------

export function createRivalGeopoliticsState(
  seed: number = DEFAULT_GEOPOLITICS_SEED,
  initialDay: number = 1
): RivalGeopoliticsState {
  const normalizedSeed = (Math.floor(seed) || DEFAULT_GEOPOLITICS_SEED) >>> 0;
  const day = Math.max(1, Math.floor(initialDay));

  const empires: RivalEmpireState[] = RIVAL_EMPIRE_IDS.map((id) => {
    const profile = RIVAL_EMPIRE_CATALOG[id];
    const relation = clamp(profile.initialRelation, MIN_EMPIRE_RELATION, MAX_EMPIRE_RELATION);
    return {
      id: profile.id,
      name: profile.name,
      ethos: profile.ethos,
      ethosLabel: profile.ethosLabel,
      territoryCount: clamp(profile.initialTerritory, MIN_EMPIRE_TERRITORY, MAX_EMPIRE_TERRITORY),
      militaryStrength: clamp(profile.initialMilitary, MIN_EMPIRE_MILITARY, MAX_EMPIRE_MILITARY),
      relation,
      stance: deriveDiplomaticStance(relation, {
        hasActiveCrusade: false,
        inCounterCoalition: false,
      }),
      coalitionId: null,
      truceUntilDay: 0,
      crusadeActiveUntilDay: 0,
      lastSummitDay: 0,
      expansionCount: 0,
      skirmishesWon: 0,
    };
  });

  const state: RivalGeopoliticsState = {
    version: RIVAL_GEOPOLITICS_SAVE_VERSION,
    seed: normalizedSeed,
    day,
    lastSimulatedDay: 0,
    empires,
    blocs: [],
    activeMissionaries: [],
    activeUltimatums: [],
    activeRaidAlerts: [],
    coalitionThreat: 0,
    counterCoalitionDeterrence: 0,
    nextUltimatumSeq: 1,
    nextMissionarySeq: 1,
    nextRaidSeq: 1,
    nextBlocSeq: 1,
    totalSummitsConvened: 0,
    totalMissionariesResolved: 0,
    totalTributesPaid: 0,
    totalCrusadesDefied: 0,
    totalCrusadeRaidsRepelled: 0,
    totalValorPrestige: 0,
    chronicle: [],
    aiMindLog: [],
  };

  recalculateCoalitionMetrics(state);
  return state;
}

// ---------------------------------------------------------------------------
// 8. Autonomous Daily World Geopolitics Simulation
// ---------------------------------------------------------------------------

export function stepRivalGeopoliticsDaily(
  state: RivalGeopoliticsState,
  opts: RivalGeopoliticsDailyOptions
): RivalGeopoliticsDailyResult {
  const day = Math.max(1, Math.floor(opts.day));
  const colonyPop = Math.max(0, Math.floor(opts.colonyPop));
  const colonyWealth = Math.max(0, Math.floor(opts.colonyWealth));
  const daughterColonies = Math.max(0, Math.floor(opts.daughterColonies));
  const alienBlueprints = Math.max(0, Math.floor(opts.alienBlueprints));
  const colonyIdeoligion = String(opts.colonyIdeoligion ?? 'church_of_dawn');

  const colonyPowerScore = clamp(
    Math.floor(colonyPop * 2.4 + colonyWealth / 420 + daughterColonies * 12 + alienBlueprints * 9),
    0,
    100
  );

  // Strict per-day idempotency guard
  if (day <= state.lastSimulatedDay) {
    return {
      day,
      skipped: true,
      colonyPowerScore,
      coalitionThreat: state.coalitionThreat,
      counterCoalitionDeterrence: state.counterCoalitionDeterrence,
      events: [],
      newMissionaries: [],
      newUltimatums: [],
      triggeredRaids: [],
      moodDelta: 0,
      faithDelta: 0,
    };
  }

  state.day = day;
  state.lastSimulatedDay = day;

  const events: GeopoliticsDailyEvent[] = [];
  const newMissionaries: IdeoligionMissionaryWave[] = [];
  const newUltimatums: CrusadeUltimatum[] = [];
  const triggeredRaids: ActiveCrusadeRaidAlert[] = [];
  let moodDelta = 0;
  let faithDelta = 0;

  // -------------------------------------------------------------------------
  // Phase 1: Resolve Expired Crusade Ultimatums (3-day deadline elapsed -> FULL RAID)
  // -------------------------------------------------------------------------
  const survivingUltimatums: CrusadeUltimatum[] = [];
  for (const ult of state.activeUltimatums) {
    if (day > ult.deadlineDay) {
      const emp = getEmpireById(state, ult.empireId);
      if (emp) {
        emp.relation = clamp(emp.relation - 10, MIN_EMPIRE_RELATION, MAX_EMPIRE_RELATION);
        emp.crusadeActiveUntilDay = Math.max(emp.crusadeActiveUntilDay, day + 5);
        syncEmpireStance(state, emp, day);
      }
      if (state.activeRaidAlerts.length < MAX_ACTIVE_RAID_ALERTS) {
        const raidAlert: ActiveCrusadeRaidAlert = {
          id: `raid-${state.nextRaidSeq++}`,
          empireId: ult.empireId,
          empireName: ult.empireName,
          triggeredDay: day,
          raidStrength: ult.projectedRaidStrength,
          raiderForceMultiplier: ult.projectedRaiderMultiplier,
          valorPrestigeReward: ult.valorPrestigeOnSurvival,
          defied: false,
          reason: RAID_REASON_CATALOG[1],
          reasonIndex: 1,
        };
        state.activeRaidAlerts.push(raidAlert);
        triggeredRaids.push(raidAlert);
        const text = `${ult.empireName} launched a full-strength Crusade Raid after the 3-day ultimatum expired.`;
        pushChronicle(state, day, 'crusade_raid', text);
        pushAiMind(
          state,
          day,
          `Crusade alert: ${ult.empireName} forces march at strength ${raidAlert.raidStrength}.`
        );
        events.push({
          day,
          kind: 'crusade_raid',
          empireId: ult.empireId,
          summary: text,
        });
      }
    } else {
      survivingUltimatums.push(ult);
    }
  }
  state.activeUltimatums = survivingUltimatums;

  // -------------------------------------------------------------------------
  // Phase 2: Resolve Unaddressed Expired Ideoligion Missionary Waves
  // -------------------------------------------------------------------------
  const survivingMissionaries: IdeoligionMissionaryWave[] = [];
  for (const wave of state.activeMissionaries) {
    if (day > wave.expiresDay) {
      moodDelta -= 2;
      faithDelta -= 4 * wave.intensity;
      const text = `${wave.empireName} preachers departed after stirring an unresolved doctrine debate.`;
      pushChronicle(state, day, 'missionary', text);
      events.push({
        day,
        kind: 'missionary',
        empireId: wave.empireId,
        summary: text,
      });
    } else {
      survivingMissionaries.push(wave);
    }
  }
  state.activeMissionaries = survivingMissionaries;

  // -------------------------------------------------------------------------
  // Phase 3: Daily Diplomatic Drift, Ideology Pressure & Autonomous Expansion
  // -------------------------------------------------------------------------
  for (let i = 0; i < state.empires.length; i += 1) {
    const emp = state.empires[i];
    const profile = RIVAL_EMPIRE_CATALOG[emp.id];
    const affinity = computeIdeoligionAffinity(emp.ethos, colonyIdeoligion);
    const inTruce = emp.truceUntilDay >= day;
    const inCounterCoalition = emp.coalitionId === COUNTER_COALITION_BLOC_ID;

    // Gradual diplomatic drift driven by ethos affinity, alien blueprints, daughter colonies & wealth
    let relDelta = 0;
    const driftRoll = seededFloat(state.seed, day, 'drift', i);
    if (driftRoll < 0.55) {
      if (affinity >= 2) relDelta += 2;
      else if (affinity === 1) relDelta += 1;
      else if (affinity === -1 && !inTruce && !inCounterCoalition) relDelta -= 2;
      else if (affinity <= -2 && !inTruce && !inCounterCoalition) relDelta -= 3;
    }

    if (!inTruce && !inCounterCoalition) {
      // Alien Ascension sparks orthodox alarm & Cyber-Archon covetousness
      if (alienBlueprints >= 2 && profile.alienSuspicion >= 2) {
        if (emp.id === 'cyber_archon_cult' && affinity >= 2) {
          relDelta += 1;
        } else {
          relDelta -= Math.min(4, profile.alienSuspicion + (alienBlueprints >= 4 ? 1 : 0));
        }
      }

      // Daughter Colony frontier expansion alarms martial/territorial rivals
      if (daughterColonies >= 1 && profile.expansionDrive >= 2) {
        relDelta -= Math.min(3, daughterColonies + (emp.id === 'iron_crown_dominion' ? 1 : 0));
      }

      // Mercantile empire appreciates wealthy trade partners
      if (emp.id === 'ashen_freehold' && colonyWealth >= 2500 && emp.relation >= -10) {
        relDelta += 1;
      }

      // Hegemony jealousy when colony is very powerful
      if (colonyPowerScore >= 55 && profile.crusadeAggression >= 2 && emp.relation < 10) {
        relDelta -= 2;
      }
    }

    if (inCounterCoalition && relDelta < 0) {
      relDelta = 0;
    }

    if (relDelta !== 0) {
      emp.relation = clamp(emp.relation + relDelta, MIN_EMPIRE_RELATION, MAX_EMPIRE_RELATION);
    }

    // Autonomous garrison reinforcement & frontier territory expansion
    const regenRoll = seededFloat(state.seed, day, 'mil', i);
    if (emp.militaryStrength < MAX_EMPIRE_MILITARY && regenRoll < 0.45) {
      const blocBonus = emp.coalitionId ? 1 : 0;
      emp.militaryStrength = clamp(
        emp.militaryStrength + 1 + blocBonus,
        MIN_EMPIRE_MILITARY,
        MAX_EMPIRE_MILITARY
      );
    }

    const expandThreshold = 0.08 + profile.expansionDrive * 0.045;
    const expandRoll = seededFloat(state.seed, day, 'expand', i);
    if (
      emp.territoryCount < MAX_EMPIRE_TERRITORY &&
      emp.militaryStrength >= 42 &&
      expandRoll < expandThreshold
    ) {
      emp.territoryCount = clamp(
        emp.territoryCount + 1,
        MIN_EMPIRE_TERRITORY,
        MAX_EMPIRE_TERRITORY
      );
      emp.militaryStrength = clamp(
        emp.militaryStrength + 2,
        MIN_EMPIRE_MILITARY,
        MAX_EMPIRE_MILITARY
      );
      emp.expansionCount += 1;
      const text = `${emp.name} annexed a frontier march, expanding to ${emp.territoryCount} territories.`;
      pushChronicle(state, day, 'expansion', text);
      events.push({
        day,
        kind: 'expansion',
        empireId: emp.id,
        summary: text,
      });
    }

    syncEmpireStance(state, emp, day);
  }

  // -------------------------------------------------------------------------
  // Phase 4: Autonomous Inter-Rival Skirmishes
  // -------------------------------------------------------------------------
  const skirmishRoll = seededFloat(state.seed, day, 'skirmish_gate');
  if (day >= 3 && skirmishRoll < 0.28) {
    // Pick two rivals not in the same bloc
    const idxA = seededInt(state.seed, 0, state.empires.length - 1, day, 'skirmish_a');
    let idxB = seededInt(state.seed, 0, state.empires.length - 2, day, 'skirmish_b');
    if (idxB >= idxA) idxB += 1;

    const empA = state.empires[idxA];
    const empB = state.empires[idxB];
    const sameBloc = empA.coalitionId !== null && empA.coalitionId === empB.coalitionId;

    if (!sameBloc) {
      const powerA =
        empA.militaryStrength +
        empA.territoryCount * 4 +
        seededInt(state.seed, 0, 22, day, 'skirmish_pow_a');
      const powerB =
        empB.militaryStrength +
        empB.territoryCount * 4 +
        seededInt(state.seed, 0, 22, day, 'skirmish_pow_b');

      const victor = powerA >= powerB ? empA : empB;
      const loser = powerA >= powerB ? empB : empA;

      victor.skirmishesWon += 1;
      victor.militaryStrength = clamp(
        victor.militaryStrength - seededInt(state.seed, 2, 4, day, 'skirmish_v_loss'),
        MIN_EMPIRE_MILITARY,
        MAX_EMPIRE_MILITARY
      );
      loser.militaryStrength = clamp(
        loser.militaryStrength - seededInt(state.seed, 5, 9, day, 'skirmish_l_loss'),
        MIN_EMPIRE_MILITARY,
        MAX_EMPIRE_MILITARY
      );

      let text: string;
      if (loser.territoryCount > MIN_EMPIRE_TERRITORY && victor.territoryCount < MAX_EMPIRE_TERRITORY) {
        loser.territoryCount = clamp(
          loser.territoryCount - 1,
          MIN_EMPIRE_TERRITORY,
          MAX_EMPIRE_TERRITORY
        );
        victor.territoryCount = clamp(
          victor.territoryCount + 1,
          MIN_EMPIRE_TERRITORY,
          MAX_EMPIRE_TERRITORY
        );
        text = `Border skirmish: ${victor.name} seized a province from ${loser.name} (${victor.territoryCount} vs ${loser.territoryCount}).`;
      } else {
        text = `Border skirmish: ${victor.name} outmatched ${loser.name} along disputed frontier marches.`;
      }

      pushChronicle(state, day, 'skirmish', text);
      events.push({
        day,
        kind: 'skirmish',
        empireId: victor.id,
        secondaryEmpireId: loser.id,
        summary: text,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Phase 5: Dynamic Trade Bloc & Anti-Colony Coalition Formation
  // -------------------------------------------------------------------------
  // 5A. Trade Bloc formation among peaceful/neutral non-coalition rivals
  const existingTradeBloc = state.blocs.find((b) => b.kind === 'trade_bloc');
  const tradeCandidates = state.empires.filter(
    (e) =>
      e.coalitionId === null &&
      e.relation >= -5 &&
      e.stance !== 'hostile' &&
      e.stance !== 'crusade' &&
      RIVAL_EMPIRE_CATALOG[e.id].tradeInclination >= 2
  );

  if (!existingTradeBloc && state.blocs.length < MAX_ACTIVE_BLOCS && tradeCandidates.length >= 2) {
    const tradeRoll = seededFloat(state.seed, day, 'trade_bloc');
    if (day >= 2 && tradeRoll < 0.35) {
      const members = tradeCandidates.slice(0, 2);
      const blocId = `bloc-trade-${state.nextBlocSeq++}`;
      const blocName = 'Freeport Trade League';
      const newBloc: GeopoliticalBloc = {
        id: blocId,
        name: blocName,
        kind: 'trade_bloc',
        leaderId: members[0].id,
        memberIds: members.map((m) => m.id),
        formedDay: day,
        threatLevel: 0,
      };
      state.blocs.push(newBloc);
      for (const m of members) {
        m.coalitionId = blocId;
      }
      const text = `${members[0].name} and ${members[1].name} formed the ${blocName}.`;
      pushChronicle(state, day, 'bloc_formed', text);
      pushAiMind(state, day, `Trade bloc formed: ${blocName} deepens frontier commerce.`);
      events.push({
        day,
        kind: 'bloc_formed',
        empireId: members[0].id,
        secondaryEmpireId: members[1].id,
        summary: text,
      });
    }
  } else if (existingTradeBloc && tradeCandidates.length >= 1) {
    const joinRoll = seededFloat(state.seed, day, 'trade_bloc_join');
    if (joinRoll < 0.16 && existingTradeBloc.memberIds.length < 3) {
      const joiner = tradeCandidates[0];
      joiner.coalitionId = existingTradeBloc.id;
      existingTradeBloc.memberIds.push(joiner.id);
      const text = `${joiner.name} joined the ${existingTradeBloc.name}.`;
      pushChronicle(state, day, 'bloc_formed', text);
      events.push({
        day,
        kind: 'bloc_formed',
        empireId: joiner.id,
        summary: text,
      });
    }
  }

  // 5B. Anti-Colony Coalition formation when colony grows strong or alien-ascended
  const colonyTriggersAlarm =
    colonyPowerScore >= 30 ||
    daughterColonies >= 1 ||
    alienBlueprints >= 2 ||
    colonyWealth >= 4000 ||
    colonyPop >= 12;

  if (colonyTriggersAlarm) {
    const existingAnti = state.blocs.find((b) => b.kind === 'anti_colony_coalition');
    const antiCandidates = state.empires.filter((e) => {
      if (e.coalitionId === COUNTER_COALITION_BLOC_ID) return false;
      if (existingAnti && e.coalitionId === existingAnti.id) return false;
      if (e.truceUntilDay >= day) return false;
      const inTradeBloc = e.coalitionId !== null;
      return inTradeBloc ? e.relation <= -25 : e.relation <= -14;
    });

    if (!existingAnti && state.blocs.length < MAX_ACTIVE_BLOCS && antiCandidates.length >= 2) {
      const antiRoll = seededFloat(state.seed, day, 'anti_coalition');
      if (antiRoll < 0.48 + (alienBlueprints >= 2 ? 0.18 : 0)) {
        const sorted = [...antiCandidates].sort((a, b) => a.relation - b.relation);
        const members = sorted.slice(0, Math.min(3, sorted.length));
        for (const m of members) {
          removeEmpireFromCurrentBloc(state, m);
        }
        const blocId = `bloc-anti-${state.nextBlocSeq++}`;
        const blocName =
          alienBlueprints >= 2
            ? 'Anti-Ascension Containment Pact'
            : 'Frontier Containment Coalition';
        const antiBloc: GeopoliticalBloc = {
          id: blocId,
          name: blocName,
          kind: 'anti_colony_coalition',
          leaderId: members[0].id,
          memberIds: members.map((m) => m.id),
          formedDay: day,
          threatLevel: 50,
        };
        state.blocs.push(antiBloc);
        for (const m of members) {
          m.coalitionId = blocId;
        }
        recalculateCoalitionMetrics(state);
        const text = `${members[0].name} and ${members.length - 1} rival(s) formed ${blocName}.`;
        pushChronicle(state, day, 'bloc_formed', text);
        pushAiMind(
          state,
          day,
          `Coalition alert: ${blocName} formed (threat ${state.coalitionThreat}%).`
        );
        events.push({
          day,
          kind: 'bloc_formed',
          empireId: members[0].id,
          secondaryEmpireId: members[1].id,
          summary: text,
        });
      }
    } else if (existingAnti && antiCandidates.length >= 1) {
      const joinRoll = seededFloat(state.seed, day, 'anti_coalition_join');
      if (joinRoll < 0.28) {
        const joiner = [...antiCandidates].sort((a, b) => a.relation - b.relation)[0];
        removeEmpireFromCurrentBloc(state, joiner);
        joiner.coalitionId = existingAnti.id;
        existingAnti.memberIds.push(joiner.id);
        recalculateCoalitionMetrics(state);
        const text = `${joiner.name} entered the ${existingAnti.name}.`;
        pushChronicle(state, day, 'bloc_formed', text);
        events.push({
          day,
          kind: 'bloc_formed',
          empireId: joiner.id,
          summary: text,
        });
      }
    }
  }

  recalculateCoalitionMetrics(state);

  // -------------------------------------------------------------------------
  // Phase 6: Autonomous Ideoligion Missionary Dispatches
  // -------------------------------------------------------------------------
  if (day >= 3 && state.activeMissionaries.length < MAX_ACTIVE_MISSIONARIES) {
    const missionaryCandidates = state.empires.filter((emp) => {
      if (emp.stance === 'allied') return false;
      if (state.activeMissionaries.some((m) => m.empireId === emp.id)) return false;
      const profile = RIVAL_EMPIRE_CATALOG[emp.id];
      const affinity = computeIdeoligionAffinity(emp.ethos, colonyIdeoligion);
      return profile.missionaryZeal >= 2 || affinity <= -1 || alienBlueprints >= 1;
    });

    if (missionaryCandidates.length > 0) {
      const misRoll = seededFloat(state.seed, day, 'missionary_gate');
      const misChance = 0.26 + (alienBlueprints >= 1 ? 0.1 : 0);
      if (misRoll < misChance) {
        const pickIdx = seededInt(state.seed, 0, missionaryCandidates.length - 1, day, 'mis_pick');
        const sender = missionaryCandidates[pickIdx];
        const profile = RIVAL_EMPIRE_CATALOG[sender.id];
        const affinity = computeIdeoligionAffinity(sender.ethos, colonyIdeoligion);
        const intensity = clamp(
          1 + (affinity <= -2 ? 1 : 0) + (sender.territoryCount >= 4 || alienBlueprints >= 2 ? 1 : 0),
          1,
          3
        );
        const themeIndex = profile.defaultMissionaryThemeIndex;
        const wave: IdeoligionMissionaryWave = {
          id: `mis-${state.nextMissionarySeq++}`,
          empireId: sender.id,
          empireName: sender.name,
          ethos: sender.ethos,
          ethosLabel: sender.ethosLabel,
          doctrineTheme: MISSIONARY_THEME_CATALOG[themeIndex],
          themeIndex,
          arrivedDay: day,
          expiresDay: day + MISSIONARY_WAVE_DURATION_DAYS,
          intensity,
          counterCost: {
            silver: 45 + intensity * 20,
            books: intensity,
          },
        };
        state.activeMissionaries.push(wave);
        newMissionaries.push(wave);
        const text = `${sender.name} sent ${sender.ethosLabel} missionaries (${wave.doctrineTheme}).`;
        pushChronicle(state, day, 'missionary', text);
        pushAiMind(
          state,
          day,
          `Missionaries from ${sender.name}: debate or welcome with Silver and Books.`
        );
        events.push({
          day,
          kind: 'missionary',
          empireId: sender.id,
          summary: text,
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Phase 7: Autonomous Crusade Ultimatums (3-Day Deadline, Counter-Coalition Deterrence)
  // -------------------------------------------------------------------------
  const counterBloc = state.blocs.find((b) => b.kind === 'counter_coalition');
  const counterPartnerCount = counterBloc ? counterBloc.memberIds.length : 0;

  if (day >= 5 && state.activeUltimatums.length < MAX_ACTIVE_ULTIMATUMS) {
    const antiBloc = state.blocs.find((b) => b.kind === 'anti_colony_coalition');
    const crusadeCandidates = state.empires.filter((emp) => {
      if (emp.coalitionId === COUNTER_COALITION_BLOC_ID) return false;
      if (emp.truceUntilDay >= day) return false;
      if (state.activeUltimatums.some((u) => u.empireId === emp.id)) return false;
      if (state.activeRaidAlerts.some((r) => r.empireId === emp.id)) return false;

      const inAnti = Boolean(antiBloc && emp.coalitionId === antiBloc.id);
      const deepHostile = emp.relation <= -30;
      const coalitionHostile = inAnti && emp.relation <= -20 && colonyPowerScore >= 30;
      const alienHostile =
        alienBlueprints >= 3 &&
        RIVAL_EMPIRE_CATALOG[emp.id].alienSuspicion >= 2 &&
        emp.relation <= -20;

      return deepHostile || coalitionHostile || alienHostile;
    });

    if (crusadeCandidates.length > 0) {
      const sorted = [...crusadeCandidates].sort((a, b) => a.relation - b.relation);
      const aggressor = sorted[0];
      const inAnti = Boolean(antiBloc && aggressor.coalitionId === antiBloc.id);

      let triggerChance = 0.36;
      if (aggressor.relation <= -55) triggerChance += 0.16;
      if (inAnti) triggerChance += 0.14;
      if (alienBlueprints >= 3) triggerChance += 0.1;
      // Counter-Coalition Pact genuinely deters rival Crusades (without nerfing raid strength!)
      triggerChance = clamp(triggerChance - counterPartnerCount * 0.15, 0.08, 0.78);

      const ultRoll = seededFloat(state.seed, day, 'crusade_ultimatum', aggressor.id);
      if (ultRoll < triggerChance) {
        let reasonIndex = 0;
        if (alienBlueprints >= 2 && RIVAL_EMPIRE_CATALOG[aggressor.id].alienSuspicion >= 2) {
          reasonIndex = 1;
        } else if (inAnti) {
          reasonIndex = 3;
        } else if (daughterColonies >= 1) {
          reasonIndex = 4;
        } else if (computeIdeoligionAffinity(aggressor.ethos, colonyIdeoligion) <= -2) {
          reasonIndex = 2;
        }

        const raidProfile = computeCrusadeRaidProfile(state, aggressor.id);
        const tributeCost = computeUltimatumTributeCost(aggressor, colonyWealth);
        const summitCost: SupplyCostManifest = {
          silver: 145 + aggressor.territoryCount * 15,
          meal: 22 + aggressor.territoryCount * 2,
        };

        const ultimatum: CrusadeUltimatum = {
          id: `ult-${state.nextUltimatumSeq++}`,
          empireId: aggressor.id,
          empireName: aggressor.name,
          ethos: aggressor.ethos,
          ethosLabel: aggressor.ethosLabel,
          issuedDay: day,
          deadlineDay: day + CRUSADE_ULTIMATUM_WINDOW_DAYS,
          reason: ULTIMATUM_REASON_CATALOG[reasonIndex],
          reasonIndex,
          tributeCost,
          summitCost,
          projectedRaidStrength: raidProfile.raidStrength,
          projectedRaiderMultiplier: raidProfile.raiderForceMultiplier,
          valorPrestigeOnSurvival: raidProfile.valorPrestigeOnSurvival,
        };

        state.activeUltimatums.push(ultimatum);
        newUltimatums.push(ultimatum);
        aggressor.crusadeActiveUntilDay = Math.max(
          aggressor.crusadeActiveUntilDay,
          ultimatum.deadlineDay
        );
        syncEmpireStance(state, aggressor, day);
        recalculateCoalitionMetrics(state);

        const text = `${aggressor.name} issued a 3-day Crusade Ultimatum (deadline Day ${ultimatum.deadlineDay}).`;
        pushChronicle(state, day, 'ultimatum', text);
        pushAiMind(
          state,
          day,
          `Ultimatum from ${aggressor.name}: answer by Day ${ultimatum.deadlineDay} or face Crusade.`
        );
        events.push({
          day,
          kind: 'ultimatum',
          empireId: aggressor.id,
          summary: text,
        });
      }
    }
  }

  for (const emp of state.empires) {
    syncEmpireStance(state, emp, day);
  }
  recalculateCoalitionMetrics(state);

  return {
    day,
    skipped: false,
    colonyPowerScore,
    coalitionThreat: state.coalitionThreat,
    counterCoalitionDeterrence: state.counterCoalitionDeterrence,
    events,
    newMissionaries,
    newUltimatums,
    triggeredRaids,
    moodDelta,
    faithDelta,
  };
}

// ---------------------------------------------------------------------------
// 9. Paid Zero-Freebie Diplomatic Actions
// ---------------------------------------------------------------------------

export function convenePeaceSummit(
  state: RivalGeopoliticsState,
  empireId: RivalEmpireId,
  supplyPool: GeopoliticsSupplyPool,
  day: number
): GeopoliticsActionResult {
  const currentDay = Math.max(1, Math.floor(day));
  const emp = getEmpireById(state, empireId);
  if (!emp) {
    return {
      ok: false,
      code: 'empire_not_found',
      reason: 'Unknown rival empire selected for Peace Summit.',
      costPaid: {},
      shortfalls: [],
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  if (state.activeRaidAlerts.some((r) => r.empireId === emp.id)) {
    return {
      ok: false,
      code: 'empire_at_crusade',
      reason: `Cannot convene a Peace Summit with ${emp.name} while their Crusade Raid is actively marching.`,
      costPaid: {},
      shortfalls: [],
      empireId: emp.id,
      newStance: emp.stance,
      newRelation: emp.relation,
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  const activeUltIdx = state.activeUltimatums.findIndex((u) => u.empireId === emp.id);
  const hasActiveUltimatum = activeUltIdx >= 0;

  if (
    !hasActiveUltimatum &&
    emp.lastSummitDay > 0 &&
    currentDay - emp.lastSummitDay < PEACE_SUMMIT_COOLDOWN_DAYS
  ) {
    const remaining = PEACE_SUMMIT_COOLDOWN_DAYS - (currentDay - emp.lastSummitDay);
    return {
      ok: false,
      code: 'summit_cooldown',
      reason: `${emp.name} envoys require ${remaining} more day(s) before another Peace Summit.`,
      costPaid: {},
      shortfalls: [],
      empireId: emp.id,
      newStance: emp.stance,
      newRelation: emp.relation,
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  const cost = computePeaceSummitCost(state, emp.id);
  const debit = deductSuppliesAtomic(supplyPool, cost);
  if (!debit.ok) {
    return {
      ok: false,
      code: 'insufficient_supplies',
      reason: formatShortfallReason(debit.shortfalls),
      costPaid: {},
      shortfalls: debit.shortfalls,
      empireId: emp.id,
      newStance: emp.stance,
      newRelation: emp.relation,
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  state.day = Math.max(state.day, currentDay);

  if (hasActiveUltimatum) {
    state.activeUltimatums.splice(activeUltIdx, 1);
  }

  // Exit Anti-Colony Coalition if the empire was part of one
  if (emp.coalitionId) {
    const bloc = state.blocs.find((b) => b.id === emp.coalitionId);
    if (bloc && bloc.kind === 'anti_colony_coalition') {
      removeEmpireFromCurrentBloc(state, emp);
    }
  }

  // Clear non-defied crusade countdown (cannot erase an already-marching defied raid alert!)
  emp.crusadeActiveUntilDay = 0;
  emp.truceUntilDay = Math.max(emp.truceUntilDay, currentDay + 6);
  emp.lastSummitDay = currentDay;

  const priorStance = emp.stance;
  if (priorStance === 'crusade' || priorStance === 'hostile') {
    emp.relation = clamp(Math.max(0, emp.relation + 42), MIN_EMPIRE_RELATION, MAX_EMPIRE_RELATION);
  } else {
    emp.relation = clamp(emp.relation + 26, MIN_EMPIRE_RELATION, MAX_EMPIRE_RELATION);
  }

  syncEmpireStance(state, emp, currentDay);
  recalculateCoalitionMetrics(state);
  state.totalSummitsConvened += 1;

  const stanceLabel = DIPLOMATIC_STANCE_LABELS[emp.stance];
  const chronicleEntry = pushChronicle(
    state,
    currentDay,
    'summit',
    hasActiveUltimatum
      ? `Peace Summit with ${emp.name} ended their Crusade and restored ${stanceLabel} ties.`
      : `Peace Summit with ${emp.name} lifted diplomatic ties to ${stanceLabel}.`
  );
  const aiMindEntry = pushAiMind(
    state,
    currentDay,
    `Peace Summit with ${emp.name} (${stanceLabel}); threat ${state.coalitionThreat}%.`
  );

  return {
    ok: true,
    code: 'ok',
    reason: chronicleEntry,
    costPaid: debit.paid,
    shortfalls: [],
    empireId: emp.id,
    newStance: emp.stance,
    newRelation: emp.relation,
    moodDelta: 4,
    faithDelta: 1,
    valorPrestigeAwarded: 0,
    coalitionThreatAfter: state.coalitionThreat,
    counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
    raidTriggered: null,
    chronicleEntry,
    aiMindEntry,
  };
}

export function dispatchCounterMissionary(
  state: RivalGeopoliticsState,
  empireId: RivalEmpireId,
  supplyPool: GeopoliticsSupplyPool,
  day: number,
  approach: MissionaryResponseMode = 'counter_debate'
): GeopoliticsActionResult {
  const currentDay = Math.max(1, Math.floor(day));
  const emp = getEmpireById(state, empireId);
  if (!emp) {
    return {
      ok: false,
      code: 'empire_not_found',
      reason: 'Unknown rival empire selected for counter-missionary dispatch.',
      costPaid: {},
      shortfalls: [],
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  const waveIdx = state.activeMissionaries.findIndex((m) => m.empireId === emp.id);
  if (waveIdx < 0) {
    return {
      ok: false,
      code: 'no_active_missionary',
      reason: `${emp.name} has no active Ideoligion Missionary wave to address.`,
      costPaid: {},
      shortfalls: [],
      empireId: emp.id,
      newStance: emp.stance,
      newRelation: emp.relation,
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  const wave = state.activeMissionaries[waveIdx];
  const cost = computeCounterMissionaryCost(state, emp.id);
  const debit = deductSuppliesAtomic(supplyPool, cost);
  if (!debit.ok) {
    return {
      ok: false,
      code: 'insufficient_supplies',
      reason: formatShortfallReason(debit.shortfalls),
      costPaid: {},
      shortfalls: debit.shortfalls,
      empireId: emp.id,
      newStance: emp.stance,
      newRelation: emp.relation,
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  state.day = Math.max(state.day, currentDay);
  state.activeMissionaries.splice(waveIdx, 1);
  state.totalMissionariesResolved += 1;

  let moodDelta: number;
  let faithDelta: number;
  let chronicleText: string;
  let aiMindText: string;

  if (approach === 'tolerate_integrate') {
    emp.relation = clamp(emp.relation + 8 + wave.intensity * 2, MIN_EMPIRE_RELATION, MAX_EMPIRE_RELATION);
    moodDelta = 3;
    faithDelta = -(2 + wave.intensity);
    chronicleText = `Colony hosted ${emp.name} preachers in open dialogue, warming ties across creeds.`;
    aiMindText = `Tolerance dialogue with ${emp.name} raised ties (${emp.relation}) with mild faith drift.`;
  } else {
    const profile = RIVAL_EMPIRE_CATALOG[emp.id];
    const relShift = profile.missionaryZeal >= 3 ? -3 : 2;
    emp.relation = clamp(emp.relation + relShift, MIN_EMPIRE_RELATION, MAX_EMPIRE_RELATION);
    moodDelta = 4;
    faithDelta = 6 + wave.intensity * 2;
    chronicleText = `Colony scholars debated ${emp.name} missionaries, fortifying civic orthodoxy.`;
    aiMindText = `Counter-debate resolved ${emp.name} missionaries (+${faithDelta} faith).`;
  }

  syncEmpireStance(state, emp, currentDay);
  recalculateCoalitionMetrics(state);

  const chronicleEntry = pushChronicle(state, currentDay, 'missionary', chronicleText);
  const aiMindEntry = pushAiMind(state, currentDay, aiMindText);

  return {
    ok: true,
    code: 'ok',
    reason: chronicleEntry,
    costPaid: debit.paid,
    shortfalls: [],
    empireId: emp.id,
    newStance: emp.stance,
    newRelation: emp.relation,
    moodDelta,
    faithDelta,
    valorPrestigeAwarded: 0,
    coalitionThreatAfter: state.coalitionThreat,
    counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
    raidTriggered: null,
    chronicleEntry,
    aiMindEntry,
  };
}

export function forgeCounterCoalition(
  state: RivalGeopoliticsState,
  empireId: RivalEmpireId,
  supplyPool: GeopoliticsSupplyPool,
  day: number
): GeopoliticsActionResult {
  const currentDay = Math.max(1, Math.floor(day));
  const emp = getEmpireById(state, empireId);
  if (!emp) {
    return {
      ok: false,
      code: 'empire_not_found',
      reason: 'Unknown rival empire selected for Counter-Coalition Pact.',
      costPaid: {},
      shortfalls: [],
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  if (emp.coalitionId === COUNTER_COALITION_BLOC_ID) {
    return {
      ok: false,
      code: 'already_in_counter_coalition',
      reason: `${emp.name} is already pledged to your Counter-Coalition Pact.`,
      costPaid: {},
      shortfalls: [],
      empireId: emp.id,
      newStance: emp.stance,
      newRelation: emp.relation,
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  if (emp.stance === 'crusade' || state.activeUltimatums.some((u) => u.empireId === emp.id)) {
    return {
      ok: false,
      code: 'empire_at_crusade',
      reason: `Cannot forge a Counter-Coalition Pact with ${emp.name} while a Crusade is active.`,
      costPaid: {},
      shortfalls: [],
      empireId: emp.id,
      newStance: emp.stance,
      newRelation: emp.relation,
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  if (emp.relation < COUNTER_COALITION_MIN_RELATION) {
    return {
      ok: false,
      code: 'relation_too_low',
      reason: `${emp.name} requires at least +${COUNTER_COALITION_MIN_RELATION} relation to join a Counter-Coalition Pact (currently ${emp.relation}).`,
      costPaid: {},
      shortfalls: [],
      empireId: emp.id,
      newStance: emp.stance,
      newRelation: emp.relation,
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  const cost = computeCounterCoalitionCost(emp);
  const debit = deductSuppliesAtomic(supplyPool, cost);
  if (!debit.ok) {
    return {
      ok: false,
      code: 'insufficient_supplies',
      reason: formatShortfallReason(debit.shortfalls),
      costPaid: {},
      shortfalls: debit.shortfalls,
      empireId: emp.id,
      newStance: emp.stance,
      newRelation: emp.relation,
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  state.day = Math.max(state.day, currentDay);

  removeEmpireFromCurrentBloc(state, emp);

  let pact = state.blocs.find((b) => b.id === COUNTER_COALITION_BLOC_ID);
  if (!pact) {
    // Ensure bloc cap never blocks the player's defensive pact (replace oldest non-anti trade bloc if full)
    if (state.blocs.length >= MAX_ACTIVE_BLOCS) {
      const dropIdx = state.blocs.findIndex((b) => b.kind === 'trade_bloc');
      if (dropIdx >= 0) {
        const dropped = state.blocs[dropIdx];
        for (const mId of dropped.memberIds) {
          const m = getEmpireById(state, mId);
          if (m && m.coalitionId === dropped.id) m.coalitionId = null;
        }
        state.blocs.splice(dropIdx, 1);
      }
    }
    pact = {
      id: COUNTER_COALITION_BLOC_ID,
      name: 'Frontier Counter-Coalition Pact',
      kind: 'counter_coalition',
      leaderId: emp.id,
      memberIds: [emp.id],
      formedDay: currentDay,
      threatLevel: 0,
    };
    state.blocs.push(pact);
  } else if (!pact.memberIds.includes(emp.id)) {
    pact.memberIds.push(emp.id);
  }

  emp.coalitionId = COUNTER_COALITION_BLOC_ID;
  emp.relation = clamp(emp.relation + 15, MIN_EMPIRE_RELATION, MAX_EMPIRE_RELATION);
  syncEmpireStance(state, emp, currentDay);
  recalculateCoalitionMetrics(state);

  const chronicleEntry = pushChronicle(
    state,
    currentDay,
    'counter_coalition',
    `${emp.name} signed the Frontier Counter-Coalition Pact, bolstering deterrence.`
  );
  const aiMindEntry = pushAiMind(
    state,
    currentDay,
    `${emp.name} joined Counter-Coalition (deterrence ${state.counterCoalitionDeterrence}%, threat ${state.coalitionThreat}%).`
  );

  return {
    ok: true,
    code: 'ok',
    reason: chronicleEntry,
    costPaid: debit.paid,
    shortfalls: [],
    empireId: emp.id,
    newStance: emp.stance,
    newRelation: emp.relation,
    moodDelta: 5,
    faithDelta: 0,
    valorPrestigeAwarded: 0,
    coalitionThreatAfter: state.coalitionThreat,
    counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
    raidTriggered: null,
    chronicleEntry,
    aiMindEntry,
  };
}

export function resolveCrusadeUltimatum(
  state: RivalGeopoliticsState,
  ultimatumId: string,
  choice: CrusadeUltimatumChoice,
  supplyPool: GeopoliticsSupplyPool,
  day: number
): GeopoliticsActionResult {
  const currentDay = Math.max(1, Math.floor(day));
  const ultIdx = state.activeUltimatums.findIndex((u) => u.id === ultimatumId);
  if (ultIdx < 0) {
    return {
      ok: false,
      code: 'ultimatum_not_found',
      reason: 'No matching active Crusade Ultimatum found.',
      costPaid: {},
      shortfalls: [],
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  const ult = state.activeUltimatums[ultIdx];
  const emp = getEmpireById(state, ult.empireId);
  if (!emp) {
    return {
      ok: false,
      code: 'empire_not_found',
      reason: 'Issuing rival empire could not be located.',
      costPaid: {},
      shortfalls: [],
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  // Path 1: Pay Tribute (real supply deduction, buys temporary truce)
  if (choice === 'pay_tribute') {
    const debit = deductSuppliesAtomic(supplyPool, ult.tributeCost);
    if (!debit.ok) {
      return {
        ok: false,
        code: 'insufficient_supplies',
        reason: formatShortfallReason(debit.shortfalls),
        costPaid: {},
        shortfalls: debit.shortfalls,
        empireId: emp.id,
        newStance: emp.stance,
        newRelation: emp.relation,
        moodDelta: 0,
        faithDelta: 0,
        valorPrestigeAwarded: 0,
        coalitionThreatAfter: state.coalitionThreat,
        counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
        raidTriggered: null,
        chronicleEntry: null,
        aiMindEntry: null,
      };
    }

    state.day = Math.max(state.day, currentDay);
    state.activeUltimatums.splice(ultIdx, 1);
    state.totalTributesPaid += 1;

    emp.crusadeActiveUntilDay = 0;
    emp.truceUntilDay = Math.max(emp.truceUntilDay, currentDay + 7);
    emp.relation = clamp(Math.min(0, emp.relation + 18), MIN_EMPIRE_RELATION, MAX_EMPIRE_RELATION);
    emp.militaryStrength = clamp(emp.militaryStrength + 2, MIN_EMPIRE_MILITARY, MAX_EMPIRE_MILITARY);
    syncEmpireStance(state, emp, currentDay);
    recalculateCoalitionMetrics(state);

    const chronicleEntry = pushChronicle(
      state,
      currentDay,
      'tribute',
      `Colony paid tribute to ${emp.name}, averting their Crusade for a 7-day truce.`
    );
    const aiMindEntry = pushAiMind(
      state,
      currentDay,
      `Tribute paid to ${emp.name}; crusade averted but rival strength grew.`
    );

    return {
      ok: true,
      code: 'ok',
      reason: chronicleEntry,
      costPaid: debit.paid,
      shortfalls: [],
      empireId: emp.id,
      newStance: emp.stance,
      newRelation: emp.relation,
      moodDelta: -3,
      faithDelta: -1,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry,
      aiMindEntry,
    };
  }

  // Path 2: Summit Parley (paid Silver + Meals hosting cost; resolves ultimatum & lifts stance)
  if (choice === 'summit_parley') {
    return convenePeaceSummit(state, emp.id, supplyPool, currentDay);
  }

  // Path 3: Defy Crusade (zero tribute paid, triggers genuine full-strength Crusade Raid alert!)
  state.day = Math.max(state.day, currentDay);
  state.activeUltimatums.splice(ultIdx, 1);
  state.totalCrusadesDefied += 1;

  emp.relation = clamp(emp.relation - 15, MIN_EMPIRE_RELATION, MAX_EMPIRE_RELATION);
  emp.crusadeActiveUntilDay = Math.max(emp.crusadeActiveUntilDay, currentDay + 6);

  const raidAlert: ActiveCrusadeRaidAlert = {
    id: `raid-${state.nextRaidSeq++}`,
    empireId: emp.id,
    empireName: emp.name,
    triggeredDay: currentDay,
    raidStrength: ult.projectedRaidStrength,
    raiderForceMultiplier: ult.projectedRaiderMultiplier,
    valorPrestigeReward: ult.valorPrestigeOnSurvival,
    defied: true,
    reason: RAID_REASON_CATALOG[0],
    reasonIndex: 0,
  };

  if (state.activeRaidAlerts.length >= MAX_ACTIVE_RAID_ALERTS) {
    state.activeRaidAlerts.shift();
  }
  state.activeRaidAlerts.push(raidAlert);

  syncEmpireStance(state, emp, currentDay);
  recalculateCoalitionMetrics(state);

  const chronicleEntry = pushChronicle(
    state,
    currentDay,
    'crusade_raid',
    `Colony defied ${emp.name}; a Crusade Raid (power ${raidAlert.raidStrength}) is inbound!`
  );
  const aiMindEntry = pushAiMind(
    state,
    currentDay,
    `Defied ${emp.name}! Brace for strength ${raidAlert.raidStrength} raid (+${raidAlert.valorPrestigeReward} valor on win).`
  );

  return {
    ok: true,
    code: 'ok',
    reason: chronicleEntry,
    costPaid: {},
    shortfalls: [],
    empireId: emp.id,
    newStance: emp.stance,
    newRelation: emp.relation,
    moodDelta: 2,
    faithDelta: 3,
    valorPrestigeAwarded: 0,
    coalitionThreatAfter: state.coalitionThreat,
    counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
    raidTriggered: raidAlert,
    chronicleEntry,
    aiMindEntry,
  };
}

export function recordCrusadeRaidOutcome(
  state: RivalGeopoliticsState,
  raidAlertId: string,
  survived: boolean,
  day: number
): GeopoliticsActionResult {
  const currentDay = Math.max(1, Math.floor(day));
  const idx = state.activeRaidAlerts.findIndex((r) => r.id === raidAlertId);
  if (idx < 0) {
    return {
      ok: false,
      code: 'raid_not_found',
      reason: 'No matching active Crusade Raid alert found.',
      costPaid: {},
      shortfalls: [],
      moodDelta: 0,
      faithDelta: 0,
      valorPrestigeAwarded: 0,
      coalitionThreatAfter: state.coalitionThreat,
      counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
      raidTriggered: null,
      chronicleEntry: null,
      aiMindEntry: null,
    };
  }

  const raid = state.activeRaidAlerts[idx];
  state.activeRaidAlerts.splice(idx, 1);
  state.day = Math.max(state.day, currentDay);

  const emp = getEmpireById(state, raid.empireId);
  let valorPrestigeAwarded = 0;
  let moodDelta = 0;
  let faithDelta = 0;
  let chronicleText: string;
  let aiMindText: string;

  if (survived) {
    valorPrestigeAwarded = raid.valorPrestigeReward;
    state.totalValorPrestige += valorPrestigeAwarded;
    state.totalCrusadeRaidsRepelled += 1;
    moodDelta = 7;
    faithDelta = 5;
    if (emp) {
      emp.militaryStrength = clamp(
        emp.militaryStrength - 10,
        MIN_EMPIRE_MILITARY,
        MAX_EMPIRE_MILITARY
      );
      emp.crusadeActiveUntilDay = 0;
      emp.truceUntilDay = Math.max(emp.truceUntilDay, currentDay + 4);
      syncEmpireStance(state, emp, currentDay);
    }
    chronicleText = `Repelled ${raid.empireName} Crusade Raid, earning +${valorPrestigeAwarded} Valor Prestige!`;
    aiMindText = `Crusade win vs ${raid.empireName} (+${valorPrestigeAwarded} valor); enemy battered.`;
  } else {
    moodDelta = -8;
    faithDelta = -4;
    if (emp) {
      emp.militaryStrength = clamp(
        emp.militaryStrength + 4,
        MIN_EMPIRE_MILITARY,
        MAX_EMPIRE_MILITARY
      );
      emp.crusadeActiveUntilDay = 0;
      syncEmpireStance(state, emp, currentDay);
    }
    chronicleText = `${raid.empireName} crusaders breached outer defenses before withdrawing.`;
    aiMindText = `Crusade raid by ${raid.empireName} caused heavy losses; reinforce perimeter.`;
  }

  recalculateCoalitionMetrics(state);
  const chronicleEntry = pushChronicle(state, currentDay, 'raid_outcome', chronicleText);
  const aiMindEntry = pushAiMind(state, currentDay, aiMindText);

  return {
    ok: true,
    code: 'ok',
    reason: chronicleEntry,
    costPaid: {},
    shortfalls: [],
    empireId: raid.empireId,
    newStance: emp?.stance,
    newRelation: emp?.relation,
    moodDelta,
    faithDelta,
    valorPrestigeAwarded,
    coalitionThreatAfter: state.coalitionThreat,
    counterCoalitionDeterrenceAfter: state.counterCoalitionDeterrence,
    raidTriggered: null,
    chronicleEntry,
    aiMindEntry,
  };
}

// ---------------------------------------------------------------------------
// 10. Pure Read-Only Summary & Digests (100% Plain English, Zero Mutation)
// ---------------------------------------------------------------------------

export function buildRivalGeopoliticsAiMindDigest(
  state: Readonly<RivalGeopoliticsState>
): string {
  if (state.activeRaidAlerts.length > 0) {
    const raid = state.activeRaidAlerts[0];
    return `Crusade Raid Alert: ${raid.empireName} advancing at strength ${raid.raidStrength} (force x${raid.raiderForceMultiplier.toFixed(2)}).`;
  }
  if (state.activeUltimatums.length > 0) {
    const ult = state.activeUltimatums[0];
    const daysLeft = Math.max(0, ult.deadlineDay - state.day);
    return `Urgent Ultimatum: ${ult.empireName} demands action within ${daysLeft} day(s) or full Crusade begins.`;
  }
  if (state.activeMissionaries.length > 0) {
    const mis = state.activeMissionaries[0];
    return `Doctrine Debate: ${mis.empireName} missionaries present (${mis.doctrineTheme}); debate or integrate.`;
  }
  if (state.aiMindLog.length > 0) {
    return state.aiMindLog[state.aiMindLog.length - 1].text;
  }
  const counterBloc = state.blocs.find((b) => b.kind === 'counter_coalition');
  const antiBloc = state.blocs.find((b) => b.kind === 'anti_colony_coalition');
  if (antiBloc) {
    return `Geopolitics Watch: ${antiBloc.name} active (threat ${state.coalitionThreat}%, deterrence ${state.counterCoalitionDeterrence}%).`;
  }
  if (counterBloc) {
    return `Geopolitics Watch: ${counterBloc.name} holds ${counterBloc.memberIds.length} partner(s) at ${state.counterCoalitionDeterrence}% deterrence.`;
  }
  return 'Geopolitics Watch: Five rival empires maneuver across frontier marches; maintain trade and watch border tensions.';
}

export function formatRivalGeopoliticsChronicleDigest(
  state: Readonly<RivalGeopoliticsState>
): string {
  if (state.chronicle.length === 0) {
    return 'No major geopolitical dispatches recorded yet.';
  }
  return state.chronicle.map((c) => `Day ${c.day}: ${c.text}`).join(' | ');
}

export function getRivalGeopoliticsSummary(
  state: Readonly<RivalGeopoliticsState>
): RivalGeopoliticsSummary {
  const blocById = new Map<string, GeopoliticalBloc>();
  for (const b of state.blocs) {
    blocById.set(b.id, b);
  }

  const empires: RivalEmpireSummaryCard[] = state.empires.map((emp) => {
    const profile = RIVAL_EMPIRE_CATALOG[emp.id];
    const bloc = emp.coalitionId ? blocById.get(emp.coalitionId) : undefined;
    return {
      id: emp.id,
      name: emp.name,
      ethos: emp.ethos,
      ethosLabel: emp.ethosLabel,
      capitalName: profile.capitalName,
      leaderTitle: profile.leaderTitle,
      territoryCount: emp.territoryCount,
      militaryStrength: emp.militaryStrength,
      relation: emp.relation,
      stance: emp.stance,
      stanceLabel: DIPLOMATIC_STANCE_LABELS[emp.stance],
      coalitionId: emp.coalitionId,
      coalitionName: bloc ? bloc.name : null,
      coalitionKindLabel: bloc ? BLOC_KIND_LABELS[bloc.kind] : null,
      inCounterCoalition: emp.coalitionId === COUNTER_COALITION_BLOC_ID,
      hasActiveUltimatum: state.activeUltimatums.some((u) => u.empireId === emp.id),
      hasActiveMissionary: state.activeMissionaries.some((m) => m.empireId === emp.id),
      truceDaysRemaining: Math.max(0, emp.truceUntilDay - state.day),
    };
  });

  const blocs: GeopoliticalBlocSummary[] = state.blocs.map((b) => ({
    id: b.id,
    name: b.name,
    kind: b.kind,
    kindLabel: BLOC_KIND_LABELS[b.kind],
    leaderId: b.leaderId,
    leaderName: RIVAL_EMPIRE_CATALOG[b.leaderId].name,
    memberIds: [...b.memberIds],
    memberNames: b.memberIds.map((id) => RIVAL_EMPIRE_CATALOG[id].name),
    formedDay: b.formedDay,
    threatLevel: b.threatLevel,
  }));

  const activeUltimatums = state.activeUltimatums.map((u) => ({
    ...u,
    tributeCost: { ...u.tributeCost },
    summitCost: { ...u.summitCost },
    daysRemaining: Math.max(0, u.deadlineDay - state.day),
  }));

  const activeMissionaries = state.activeMissionaries.map((m) => ({
    ...m,
    counterCost: { ...m.counterCost },
    daysRemaining: Math.max(0, m.expiresDay - state.day),
  }));

  const activeRaidAlerts = state.activeRaidAlerts.map((r) => ({ ...r }));

  const counterBloc = state.blocs.find((b) => b.kind === 'counter_coalition');
  const antiBloc = state.blocs.find((b) => b.kind === 'anti_colony_coalition');
  const counterCoalitionCount = counterBloc ? counterBloc.memberIds.length : 0;
  const antiColonyMemberCount = antiBloc ? antiBloc.memberIds.length : 0;
  const hostileOrCrusadeCount = state.empires.filter(
    (e) => e.stance === 'hostile' || e.stance === 'crusade'
  ).length;

  let headline: string;
  if (activeRaidAlerts.length > 0) {
    headline = `Crusade Raid Inbound: ${activeRaidAlerts[0].empireName} (Strength ${activeRaidAlerts[0].raidStrength})`;
  } else if (activeUltimatums.length > 0) {
    headline = `Crusade Ultimatum: ${activeUltimatums[0].empireName} (${activeUltimatums[0].daysRemaining}d left)`;
  } else if (antiBloc) {
    headline = `${antiBloc.name} Active · Threat ${state.coalitionThreat}%`;
  } else if (counterCoalitionCount > 0) {
    headline = `Counter-Coalition Pact (${counterCoalitionCount} Allied) · Deterrence ${state.counterCoalitionDeterrence}%`;
  } else if (activeMissionaries.length > 0) {
    headline = `Missionary Debate: ${activeMissionaries[0].empireName} (${activeMissionaries[0].doctrineTheme})`;
  } else {
    headline = `Frontier Balance: ${hostileOrCrusadeCount} Hostile · Coalition Threat ${state.coalitionThreat}%`;
  }

  return {
    day: state.day,
    empires,
    blocs,
    activeUltimatums,
    activeMissionaries,
    activeRaidAlerts,
    raidAlertActive: activeRaidAlerts.length > 0,
    debateActive: activeMissionaries.length > 0,
    coalitionThreat: state.coalitionThreat,
    counterCoalitionDeterrence: state.counterCoalitionDeterrence,
    counterCoalitionCount,
    antiColonyMemberCount,
    hostileOrCrusadeCount,
    totalValorPrestige: state.totalValorPrestige,
    totalSummitsConvened: state.totalSummitsConvened,
    totalMissionariesResolved: state.totalMissionariesResolved,
    totalTributesPaid: state.totalTributesPaid,
    totalCrusadesDefied: state.totalCrusadesDefied,
    totalCrusadeRaidsRepelled: state.totalCrusadeRaidsRepelled,
    headline,
    aiMindDigest: buildRivalGeopoliticsAiMindDigest(state),
    recentChronicle: state.chronicle.map((c) => `Day ${c.day}: ${c.text}`),
    saveBytes: getRivalGeopoliticsSaveBytes(state),
  };
}

// ---------------------------------------------------------------------------
// 11. Lossless Compact Serialization (< 2.0 KB / < 2048 B UTF-8)
// ---------------------------------------------------------------------------

type CompactEmpireTuple = [
  number, // territoryCount
  number, // militaryStrength
  number, // relation
  number, // stanceIndex
  number, // blocIndex (-1 if null)
  number, // truceUntilDay
  number, // crusadeActiveUntilDay
  number, // lastSummitDay
  number, // expansionCount
  number, // skirmishesWon
];

type CompactBlocTuple = [
  string, // id
  number, // kindIndex
  number, // leaderIndex
  number[], // memberIndices
  number, // formedDay
  number, // threatLevel
  string, // name
];

type CompactMissionaryTuple = [
  string, // id
  number, // empireIndex
  number, // arrivedDay
  number, // expiresDay
  number, // intensity
  number, // themeIndex
  [number, number], // [silver, books]
];

type CompactUltimatumTuple = [
  string, // id
  number, // empireIndex
  number, // issuedDay
  number, // deadlineDay
  number, // reasonIndex
  [number, number, number], // tributeCost [silver, steel, meal]
  [number, number], // summitCost [silver, meal]
  number, // projectedRaidStrength
  number, // projectedRaiderMultiplier * 100
  number, // valorPrestigeOnSurvival
];

type CompactRaidTuple = [
  string, // id
  number, // empireIndex
  number, // triggeredDay
  number, // raidStrength
  number, // raiderForceMultiplier * 100
  number, // valorPrestigeReward
  number, // defied (1 or 0)
  number, // reasonIndex
];

interface CompactRivalGeopoliticsSave {
  v: number;
  s: number;
  d: number;
  ld: number;
  st: [
    number, // nextUltimatumSeq
    number, // nextMissionarySeq
    number, // nextRaidSeq
    number, // nextBlocSeq
    number, // totalSummitsConvened
    number, // totalMissionariesResolved
    number, // totalTributesPaid
    number, // totalCrusadesDefied
    number, // totalCrusadeRaidsRepelled
    number, // totalValorPrestige
    number, // coalitionThreat
    number, // counterCoalitionDeterrence
  ];
  e: CompactEmpireTuple[];
  b: CompactBlocTuple[];
  m: CompactMissionaryTuple[];
  u: CompactUltimatumTuple[];
  r: CompactRaidTuple[];
  ch: [number, number, string][];
  am: [number, string][];
}

export function serializeRivalGeopolitics(state: Readonly<RivalGeopoliticsState>): string {
  const blocsSlice = state.blocs.slice(0, MAX_ACTIVE_BLOCS);
  const blocIndexMap = new Map<string, number>(blocsSlice.map((b, idx) => [b.id, idx]));

  const compact: CompactRivalGeopoliticsSave = {
    v: RIVAL_GEOPOLITICS_SAVE_VERSION,
    s: state.seed >>> 0,
    d: Math.max(1, Math.floor(state.day)),
    ld: Math.max(0, Math.floor(state.lastSimulatedDay)),
    st: [
      Math.max(1, Math.floor(state.nextUltimatumSeq)),
      Math.max(1, Math.floor(state.nextMissionarySeq)),
      Math.max(1, Math.floor(state.nextRaidSeq)),
      Math.max(1, Math.floor(state.nextBlocSeq)),
      Math.max(0, Math.floor(state.totalSummitsConvened)),
      Math.max(0, Math.floor(state.totalMissionariesResolved)),
      Math.max(0, Math.floor(state.totalTributesPaid)),
      Math.max(0, Math.floor(state.totalCrusadesDefied)),
      Math.max(0, Math.floor(state.totalCrusadeRaidsRepelled)),
      Math.max(0, Math.floor(state.totalValorPrestige)),
      clamp(Math.floor(state.coalitionThreat), 0, 100),
      clamp(Math.floor(state.counterCoalitionDeterrence), 0, 100),
    ],
    e: RIVAL_EMPIRE_IDS.map((id) => {
      const emp = state.empires.find((entry) => entry.id === id);
      if (!emp) {
        const p = RIVAL_EMPIRE_CATALOG[id];
        return [p.initialTerritory, p.initialMilitary, p.initialRelation, 2, -1, 0, 0, 0, 0, 0];
      }
      return [
        clamp(Math.floor(emp.territoryCount), MIN_EMPIRE_TERRITORY, MAX_EMPIRE_TERRITORY),
        clamp(Math.floor(emp.militaryStrength), MIN_EMPIRE_MILITARY, MAX_EMPIRE_MILITARY),
        clamp(Math.floor(emp.relation), MIN_EMPIRE_RELATION, MAX_EMPIRE_RELATION),
        Math.max(0, DIPLOMATIC_STANCES.indexOf(emp.stance)),
        emp.coalitionId !== null ? (blocIndexMap.get(emp.coalitionId) ?? -1) : -1,
        Math.max(0, Math.floor(emp.truceUntilDay)),
        Math.max(0, Math.floor(emp.crusadeActiveUntilDay)),
        Math.max(0, Math.floor(emp.lastSummitDay)),
        Math.max(0, Math.floor(emp.expansionCount)),
        Math.max(0, Math.floor(emp.skirmishesWon)),
      ];
    }),
    b: blocsSlice.map((b) => [
      sanitizeIdentifier(b.id, 'bloc-1', 16),
      Math.max(0, BLOC_KINDS.indexOf(b.kind)),
      EMPIRE_INDEX.get(b.leaderId) ?? 0,
      b.memberIds
        .map((id) => EMPIRE_INDEX.get(id) ?? -1)
        .filter((idx) => idx >= 0),
      Math.max(1, Math.floor(b.formedDay)),
      clamp(Math.floor(b.threatLevel), 0, 100),
      sanitizePlainText(b.name, 'Frontier Pact', 34),
    ]),
    m: state.activeMissionaries.slice(0, MAX_ACTIVE_MISSIONARIES).map((m) => [
      sanitizeIdentifier(m.id, 'mis-1', 12),
      EMPIRE_INDEX.get(m.empireId) ?? 0,
      Math.max(1, Math.floor(m.arrivedDay)),
      Math.max(1, Math.floor(m.expiresDay)),
      clamp(Math.floor(m.intensity), 1, 3),
      clamp(Math.floor(m.themeIndex), 0, MISSIONARY_THEME_CATALOG.length - 1),
      [
        Math.max(1, Math.floor(m.counterCost.silver ?? 65)),
        Math.max(1, Math.floor(m.counterCost.books ?? 1)),
      ],
    ]),
    u: state.activeUltimatums.slice(0, MAX_ACTIVE_ULTIMATUMS).map((u) => [
      sanitizeIdentifier(u.id, 'ult-1', 12),
      EMPIRE_INDEX.get(u.empireId) ?? 0,
      Math.max(1, Math.floor(u.issuedDay)),
      Math.max(1, Math.floor(u.deadlineDay)),
      clamp(Math.floor(u.reasonIndex), 0, ULTIMATUM_REASON_CATALOG.length - 1),
      [
        Math.max(1, Math.floor(u.tributeCost.silver ?? 150)),
        Math.max(0, Math.floor(u.tributeCost.steel ?? 0)),
        Math.max(0, Math.floor(u.tributeCost.meal ?? 0)),
      ],
      [
        Math.max(1, Math.floor(u.summitCost.silver ?? 150)),
        Math.max(1, Math.floor(u.summitCost.meal ?? 24)),
      ],
      clamp(Math.floor(u.projectedRaidStrength), 55, 100),
      Math.round(clamp(u.projectedRaiderMultiplier, 1.15, 1.75) * 100),
      clamp(Math.floor(u.valorPrestigeOnSurvival), 30, 65),
    ]),
    r: state.activeRaidAlerts.slice(0, MAX_ACTIVE_RAID_ALERTS).map((r) => [
      sanitizeIdentifier(r.id, 'raid-1', 12),
      EMPIRE_INDEX.get(r.empireId) ?? 0,
      Math.max(1, Math.floor(r.triggeredDay)),
      clamp(Math.floor(r.raidStrength), 55, 100),
      Math.round(clamp(r.raiderForceMultiplier, 1.15, 1.75) * 100),
      clamp(Math.floor(r.valorPrestigeReward), 30, 65),
      r.defied ? 1 : 0,
      clamp(Math.floor(r.reasonIndex), 0, RAID_REASON_CATALOG.length - 1),
    ]),
    ch: state.chronicle.slice(-MAX_GEOPOLITICS_CHRONICLE).map((c) => [
      Math.max(1, Math.floor(c.day)),
      Math.max(0, CHRONICLE_KINDS.indexOf(c.kind)),
      sanitizePlainText(c.text, 'Geopolitical dispatch.', 104),
    ]),
    am: state.aiMindLog.slice(-MAX_GEOPOLITICS_AI_MIND).map((a) => [
      Math.max(1, Math.floor(a.day)),
      sanitizePlainText(a.text, 'World geopolitics assessed.', 84),
    ]),
  };

  let json = JSON.stringify(compact);
  while (utf8ByteLength(json) >= RIVAL_GEOPOLITICS_MAX_SAVE_BYTES && compact.am.length > 0) {
    compact.am.shift();
    json = JSON.stringify(compact);
  }
  while (utf8ByteLength(json) >= RIVAL_GEOPOLITICS_MAX_SAVE_BYTES && compact.ch.length > 0) {
    compact.ch.shift();
    json = JSON.stringify(compact);
  }
  return json;
}

export function deserializeRivalGeopolitics(raw: string): RivalGeopoliticsState {
  try {
    const parsed = JSON.parse(raw) as Partial<CompactRivalGeopoliticsSave>;
    if (!parsed || typeof parsed !== 'object') {
      return createRivalGeopoliticsState();
    }

    const seed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s)
        ? parsed.s >>> 0
        : DEFAULT_GEOPOLITICS_SEED;
    const day =
      typeof parsed.d === 'number' && Number.isFinite(parsed.d)
        ? Math.max(1, Math.floor(parsed.d))
        : 1;

    const state = createRivalGeopoliticsState(seed, day);
    state.lastSimulatedDay =
      typeof parsed.ld === 'number' && Number.isFinite(parsed.ld)
        ? Math.max(0, Math.floor(parsed.ld))
        : 0;

    if (Array.isArray(parsed.st) && parsed.st.length >= 12) {
      state.nextUltimatumSeq = Math.max(1, Math.floor(Number(parsed.st[0]) || 1));
      state.nextMissionarySeq = Math.max(1, Math.floor(Number(parsed.st[1]) || 1));
      state.nextRaidSeq = Math.max(1, Math.floor(Number(parsed.st[2]) || 1));
      state.nextBlocSeq = Math.max(1, Math.floor(Number(parsed.st[3]) || 1));
      state.totalSummitsConvened = Math.max(0, Math.floor(Number(parsed.st[4]) || 0));
      state.totalMissionariesResolved = Math.max(0, Math.floor(Number(parsed.st[5]) || 0));
      state.totalTributesPaid = Math.max(0, Math.floor(Number(parsed.st[6]) || 0));
      state.totalCrusadesDefied = Math.max(0, Math.floor(Number(parsed.st[7]) || 0));
      state.totalCrusadeRaidsRepelled = Math.max(0, Math.floor(Number(parsed.st[8]) || 0));
      state.totalValorPrestige = Math.max(0, Math.floor(Number(parsed.st[9]) || 0));
      state.coalitionThreat = clamp(Math.floor(Number(parsed.st[10]) || 0), 0, 100);
      state.counterCoalitionDeterrence = clamp(Math.floor(Number(parsed.st[11]) || 0), 0, 100);
    }

    if (Array.isArray(parsed.b)) {
      for (const row of parsed.b.slice(0, MAX_ACTIVE_BLOCS)) {
        if (!Array.isArray(row) || row.length < 7) continue;
        const kind = BLOC_KINDS[Number(row[1])] ?? 'trade_bloc';
        const leaderId = RIVAL_EMPIRE_IDS[Number(row[2])] ?? RIVAL_EMPIRE_IDS[0];
        const memberIds: RivalEmpireId[] = [];
        if (Array.isArray(row[3])) {
          for (const idx of row[3]) {
            const memberId = RIVAL_EMPIRE_IDS[Number(idx)];
            if (memberId && !memberIds.includes(memberId)) {
              memberIds.push(memberId);
            }
          }
        }
        state.blocs.push({
          id: sanitizeIdentifier(String(row[0] ?? 'bloc-1'), 'bloc-1', 16),
          name: sanitizePlainText(String(row[6] ?? ''), BLOC_KIND_LABELS[kind], 34),
          kind,
          leaderId,
          memberIds,
          formedDay: Math.max(1, Math.floor(Number(row[4]) || 1)),
          threatLevel: clamp(Math.floor(Number(row[5]) || 0), 0, 100),
        });
      }
    }

    if (Array.isArray(parsed.e)) {
      for (let i = 0; i < RIVAL_EMPIRE_IDS.length; i += 1) {
        const row = parsed.e[i];
        const emp = state.empires[i];
        if (!Array.isArray(row) || row.length < 10 || !emp) continue;
        const blocIdx = Math.floor(Number(row[4]));
        const bloc = blocIdx >= 0 && state.blocs[blocIdx] ? state.blocs[blocIdx] : null;

        emp.territoryCount = clamp(
          Math.floor(Number(row[0]) || emp.territoryCount),
          MIN_EMPIRE_TERRITORY,
          MAX_EMPIRE_TERRITORY
        );
        emp.militaryStrength = clamp(
          Math.floor(Number(row[1]) || emp.militaryStrength),
          MIN_EMPIRE_MILITARY,
          MAX_EMPIRE_MILITARY
        );
        const parsedRel = Number(row[2]);
        emp.relation = clamp(
          Number.isFinite(parsedRel) ? Math.floor(parsedRel) : emp.relation,
          MIN_EMPIRE_RELATION,
          MAX_EMPIRE_RELATION
        );
        emp.stance = DIPLOMATIC_STANCES[Number(row[3])] ?? emp.stance;
        emp.coalitionId = bloc ? bloc.id : null;
        emp.truceUntilDay = Math.max(0, Math.floor(Number(row[5]) || 0));
        emp.crusadeActiveUntilDay = Math.max(0, Math.floor(Number(row[6]) || 0));
        emp.lastSummitDay = Math.max(0, Math.floor(Number(row[7]) || 0));
        emp.expansionCount = Math.max(0, Math.floor(Number(row[8]) || 0));
        emp.skirmishesWon = Math.max(0, Math.floor(Number(row[9]) || 0));
      }
    }

    if (Array.isArray(parsed.m)) {
      for (const row of parsed.m.slice(0, MAX_ACTIVE_MISSIONARIES)) {
        if (!Array.isArray(row) || row.length < 7) continue;
        const empireId = RIVAL_EMPIRE_IDS[Number(row[1])] ?? RIVAL_EMPIRE_IDS[0];
        const profile = RIVAL_EMPIRE_CATALOG[empireId];
        const parsedTheme = Number(row[5]);
        const themeIndex = clamp(
          Number.isFinite(parsedTheme) ? Math.floor(parsedTheme) : profile.defaultMissionaryThemeIndex,
          0,
          MISSIONARY_THEME_CATALOG.length - 1
        );
        const costs = Array.isArray(row[6]) ? row[6] : [65, 1];
        state.activeMissionaries.push({
          id: sanitizeIdentifier(String(row[0] ?? 'mis-1'), 'mis-1', 12),
          empireId,
          empireName: profile.name,
          ethos: profile.ethos,
          ethosLabel: profile.ethosLabel,
          doctrineTheme: MISSIONARY_THEME_CATALOG[themeIndex],
          themeIndex,
          arrivedDay: Math.max(1, Math.floor(Number(row[2]) || 1)),
          expiresDay: Math.max(1, Math.floor(Number(row[3]) || 5)),
          intensity: clamp(Math.floor(Number(row[4]) || 1), 1, 3),
          counterCost: {
            silver: Math.max(1, Math.floor(Number(costs[0]) || 65)),
            books: Math.max(1, Math.floor(Number(costs[1]) || 1)),
          },
        });
      }
    }

    if (Array.isArray(parsed.u)) {
      for (const row of parsed.u.slice(0, MAX_ACTIVE_ULTIMATUMS)) {
        if (!Array.isArray(row) || row.length < 10) continue;
        const empireId = RIVAL_EMPIRE_IDS[Number(row[1])] ?? RIVAL_EMPIRE_IDS[0];
        const profile = RIVAL_EMPIRE_CATALOG[empireId];
        const reasonIndex = clamp(
          Math.floor(Number(row[4]) || 0),
          0,
          ULTIMATUM_REASON_CATALOG.length - 1
        );
        const trib = Array.isArray(row[5]) ? row[5] : [150, 40, 16];
        const summ = Array.isArray(row[6]) ? row[6] : [160, 24];
        const tributeCost: SupplyCostManifest = {
          silver: Math.max(1, Math.floor(Number(trib[0]) || 150)),
        };
        const tribSteel = Math.max(0, Math.floor(Number(trib[1]) || 0));
        const tribMeal = Math.max(0, Math.floor(Number(trib[2]) || 0));
        if (tribSteel > 0) tributeCost.steel = tribSteel;
        if (tribMeal > 0) tributeCost.meal = tribMeal;

        state.activeUltimatums.push({
          id: sanitizeIdentifier(String(row[0] ?? 'ult-1'), 'ult-1', 12),
          empireId,
          empireName: profile.name,
          ethos: profile.ethos,
          ethosLabel: profile.ethosLabel,
          issuedDay: Math.max(1, Math.floor(Number(row[2]) || 1)),
          deadlineDay: Math.max(1, Math.floor(Number(row[3]) || 4)),
          reason: ULTIMATUM_REASON_CATALOG[reasonIndex],
          reasonIndex,
          tributeCost,
          summitCost: {
            silver: Math.max(1, Math.floor(Number(summ[0]) || 160)),
            meal: Math.max(1, Math.floor(Number(summ[1]) || 24)),
          },
          projectedRaidStrength: clamp(Math.floor(Number(row[7]) || 65), 55, 100),
          projectedRaiderMultiplier: Number(
            clamp((Number(row[8]) || 115) / 100, 1.15, 1.75).toFixed(2)
          ),
          valorPrestigeOnSurvival: clamp(Math.floor(Number(row[9]) || 35), 30, 65),
        });
      }
    }

    if (Array.isArray(parsed.r)) {
      for (const row of parsed.r.slice(0, MAX_ACTIVE_RAID_ALERTS)) {
        if (!Array.isArray(row) || row.length < 8) continue;
        const empireId = RIVAL_EMPIRE_IDS[Number(row[1])] ?? RIVAL_EMPIRE_IDS[0];
        const profile = RIVAL_EMPIRE_CATALOG[empireId];
        const reasonIndex = clamp(
          Math.floor(Number(row[7]) || 0),
          0,
          RAID_REASON_CATALOG.length - 1
        );
        state.activeRaidAlerts.push({
          id: sanitizeIdentifier(String(row[0] ?? 'raid-1'), 'raid-1', 12),
          empireId,
          empireName: profile.name,
          triggeredDay: Math.max(1, Math.floor(Number(row[2]) || 1)),
          raidStrength: clamp(Math.floor(Number(row[3]) || 65), 55, 100),
          raiderForceMultiplier: Number(
            clamp((Number(row[4]) || 115) / 100, 1.15, 1.75).toFixed(2)
          ),
          valorPrestigeReward: clamp(Math.floor(Number(row[5]) || 35), 30, 65),
          defied: Number(row[6]) === 1,
          reason: RAID_REASON_CATALOG[reasonIndex],
          reasonIndex,
        });
      }
    }

    if (Array.isArray(parsed.ch)) {
      for (const row of parsed.ch.slice(-MAX_GEOPOLITICS_CHRONICLE)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        state.chronicle.push({
          day: Math.max(1, Math.floor(Number(row[0]) || 1)),
          kind: CHRONICLE_KINDS[Number(row[1])] ?? 'expansion',
          text: sanitizePlainText(String(row[2] ?? ''), 'Geopolitical dispatch.', 104),
        });
      }
    }

    if (Array.isArray(parsed.am)) {
      for (const row of parsed.am.slice(-MAX_GEOPOLITICS_AI_MIND)) {
        if (!Array.isArray(row) || row.length < 2) continue;
        state.aiMindLog.push({
          day: Math.max(1, Math.floor(Number(row[0]) || 1)),
          text: sanitizePlainText(String(row[1] ?? ''), 'World geopolitics assessed.', 84),
        });
      }
    }

    return state;
  } catch {
    return createRivalGeopoliticsState();
  }
}

export function getRivalGeopoliticsSaveBytes(state: Readonly<RivalGeopoliticsState>): number {
  return utf8ByteLength(serializeRivalGeopolitics(state));
}
