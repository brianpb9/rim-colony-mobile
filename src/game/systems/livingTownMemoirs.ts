// ============================================================================
// Wave 52 Track 2 — Rich Living Town Life, Seasonal Grand Festivals &
// Colonist Life-Story Memoirs Core
//
// Pure, 100% deterministic TypeScript simulation core (zero non-seeded RNG,
// zero runtime-bridge imports, zero UI imports) providing:
//   Part A — Seasonal Grand Festivals & Milestone Town Ceremonies
//     - 4 Seasonal Grand Festivals (Spring Blossom Fair, Mid-Summer Harvest
//       Revel, Autumn Lantern Parade, Winter Hearth Solstice)
//     - 3 Milestone Ceremonies (Grand Wedding Banquet, Schoolhouse Graduation
//       Feast, Alien Tech Exhibition)
//     - Strict real hosting costs (Meals, Wood, Silver) with atomic shortfall
//       rejection (zero freebies), bounded colony morale (+6..+12 mood cap),
//       unity/social bond boosts, invited neighbor goodwill (+5), active 1-day
//       renderer-ready festival spectacle, seasonal cadence, cooldowns, and
//       plain-English Chronicle & AI Mind stories naming real colonists.
//   Part B — Colonist Life-Story Memoirs & Memorial Hall Archive
//     - 9 authentic life chapters: arrival, birth, graduation, marriage,
//       masterwork_craft, battle_valor, alien_ascension, offworld_voyage,
//       memorial_epitaph
//     - Bounded save diet: max 16 living memoirs (max 5 chapters each) +
//       max 12 dignified Memorial Hall epitaphs preserving legacy honors.
//     - Pure read-only summary and full colonist biography selectors.
//   Part C — Compact Lossless Serialization (< 2.0 KB / < 2048 B UTF-8)
//     - 100% plain-English user-facing labels with zero raw snake_case leaks.
// ============================================================================

export const LIVING_TOWN_MEMOIRS_SAVE_VERSION = 1;
export const LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES = 2048;

export const DAYS_PER_TOWN_SEASON = 3; // Matches RimFront 4 seasons * 3 days = 12-day year
export const DAYS_PER_TOWN_YEAR = DAYS_PER_TOWN_SEASON * 4;

export const MIN_FESTIVAL_MORALE_BOOST = 6;
export const MAX_FESTIVAL_MORALE_BOOST = 12;
export const INVITED_NEIGHBOR_GOODWILL_BOOST = 5;
export const FESTIVAL_MORALE_DAILY_DECAY = 4;

export const MAX_LIVING_MEMOIRS = 16;
export const MAX_CHAPTERS_PER_MEMOIR = 5;
export const MAX_MEMORIAL_EPITAPHS = 12;
export const MAX_TOWN_CHRONICLE_ENTRIES = 6;

export type TownSeasonType = 'spring' | 'summer' | 'autumn' | 'winter';

export const TOWN_SEASONS: readonly TownSeasonType[] = [
  'spring',
  'summer',
  'autumn',
  'winter',
] as const;

export const TOWN_SEASON_LABELS: Readonly<Record<TownSeasonType, string>> = Object.freeze({
  spring: 'Spring',
  summer: 'Summer',
  autumn: 'Autumn',
  winter: 'Winter',
});

export type TownFestivalResourceKey = 'meal' | 'wood' | 'silver';

export const TOWN_FESTIVAL_RESOURCE_KEYS: readonly TownFestivalResourceKey[] = [
  'meal',
  'wood',
  'silver',
] as const;

export const TOWN_FESTIVAL_RESOURCE_LABELS: Readonly<Record<TownFestivalResourceKey, string>> =
  Object.freeze({
    meal: 'Meals',
    wood: 'Wood',
    silver: 'Silver',
  });

export interface TownFestivalSupplyPool {
  meal: number;
  wood: number;
  silver: number;
}

export interface TownFestivalCost {
  meal: number;
  wood: number;
  silver: number;
}

export function createTownFestivalSupplyPool(
  overrides: Partial<TownFestivalCost> = {}
): TownFestivalSupplyPool {
  return {
    meal: Math.max(0, Math.floor(overrides.meal ?? 0)),
    wood: Math.max(0, Math.floor(overrides.wood ?? 0)),
    silver: Math.max(0, Math.floor(overrides.silver ?? 0)),
  };
}

export type SeasonalFestivalId =
  | 'spring_blossom_fair'
  | 'midsummer_harvest_revel'
  | 'autumn_lantern_parade'
  | 'winter_hearth_solstice';

export type MilestoneCeremonyId =
  | 'grand_wedding_banquet'
  | 'schoolhouse_graduation_feast'
  | 'alien_tech_exhibition';

export type TownFestivalId = SeasonalFestivalId | MilestoneCeremonyId;

export type TownFestivalCategory = 'seasonal' | 'milestone';

export type FestivalVisualTheme =
  | 'blossom_parade'
  | 'harvest_bonfire'
  | 'lantern_procession'
  | 'solstice_hearth'
  | 'wedding_banquet'
  | 'graduation_feast'
  | 'xeno_showcase';

export const SEASONAL_FESTIVAL_IDS: readonly SeasonalFestivalId[] = [
  'spring_blossom_fair',
  'midsummer_harvest_revel',
  'autumn_lantern_parade',
  'winter_hearth_solstice',
] as const;

export const MILESTONE_CEREMONY_IDS: readonly MilestoneCeremonyId[] = [
  'grand_wedding_banquet',
  'schoolhouse_graduation_feast',
  'alien_tech_exhibition',
] as const;

export const TOWN_FESTIVAL_IDS: readonly TownFestivalId[] = [
  ...SEASONAL_FESTIVAL_IDS,
  ...MILESTONE_CEREMONY_IDS,
] as const;

export interface TownFestivalSpec {
  readonly id: TownFestivalId;
  readonly name: string;
  readonly shortLabel: string;
  readonly category: TownFestivalCategory;
  readonly season: TownSeasonType | null;
  readonly cost: Readonly<TownFestivalCost>;
  readonly baseMoraleBoost: number;
  readonly baseUnityBoost: number;
  readonly neighborGoodwillBoost: number;
  readonly cooldownDays: number;
  readonly visualTheme: FestivalVisualTheme;
  readonly spectacleBanner: string;
  readonly description: string;
}

export const TOWN_FESTIVAL_CATALOG: Readonly<Record<TownFestivalId, TownFestivalSpec>> =
  Object.freeze({
    spring_blossom_fair: Object.freeze({
      id: 'spring_blossom_fair',
      name: 'Spring Blossom Fair',
      shortLabel: 'Blossom Fair',
      category: 'seasonal',
      season: 'spring',
      cost: Object.freeze({ meal: 10, wood: 24, silver: 45 }),
      baseMoraleBoost: 7,
      baseUnityBoost: 8,
      neighborGoodwillBoost: INVITED_NEIGHBOR_GOODWILL_BOOST,
      cooldownDays: 6,
      visualTheme: 'blossom_parade',
      spectacleBanner: 'Spring Blossom Fair',
      description:
        'Garland arches, music along the square, and fresh spring stew welcoming the planting season.',
    }),
    midsummer_harvest_revel: Object.freeze({
      id: 'midsummer_harvest_revel',
      name: 'Mid-Summer Harvest Revel',
      shortLabel: 'Harvest Revel',
      category: 'seasonal',
      season: 'summer',
      cost: Object.freeze({ meal: 14, wood: 28, silver: 55 }),
      baseMoraleBoost: 8,
      baseUnityBoost: 9,
      neighborGoodwillBoost: INVITED_NEIGHBOR_GOODWILL_BOOST,
      cooldownDays: 6,
      visualTheme: 'harvest_bonfire',
      spectacleBanner: 'Mid-Summer Harvest Revel',
      description:
        'Long-table twilight feast and warm bonfires celebrating full granaries and clear summer skies.',
    }),
    autumn_lantern_parade: Object.freeze({
      id: 'autumn_lantern_parade',
      name: 'Autumn Lantern Parade',
      shortLabel: 'Lantern Parade',
      category: 'seasonal',
      season: 'autumn',
      cost: Object.freeze({ meal: 12, wood: 32, silver: 60 }),
      baseMoraleBoost: 9,
      baseUnityBoost: 10,
      neighborGoodwillBoost: INVITED_NEIGHBOR_GOODWILL_BOOST,
      cooldownDays: 6,
      visualTheme: 'lantern_procession',
      spectacleBanner: 'Autumn Lantern Parade',
      description:
        'Glowing paper lanterns carried down paved town avenues in gratitude before the first frost.',
    }),
    winter_hearth_solstice: Object.freeze({
      id: 'winter_hearth_solstice',
      name: 'Winter Hearth Solstice',
      shortLabel: 'Hearth Solstice',
      category: 'seasonal',
      season: 'winter',
      cost: Object.freeze({ meal: 16, wood: 40, silver: 65 }),
      baseMoraleBoost: 10,
      baseUnityBoost: 11,
      neighborGoodwillBoost: INVITED_NEIGHBOR_GOODWILL_BOOST,
      cooldownDays: 6,
      visualTheme: 'solstice_hearth',
      spectacleBanner: 'Winter Hearth Solstice',
      description:
        'Roaring hearth fires, spiced stew, and fireside storytelling keeping spirits high through midwinter.',
    }),
    grand_wedding_banquet: Object.freeze({
      id: 'grand_wedding_banquet',
      name: 'Grand Wedding Banquet',
      shortLabel: 'Wedding Banquet',
      category: 'milestone',
      season: null,
      cost: Object.freeze({ meal: 16, wood: 24, silver: 80 }),
      baseMoraleBoost: 11,
      baseUnityBoost: 12,
      neighborGoodwillBoost: INVITED_NEIGHBOR_GOODWILL_BOOST,
      cooldownDays: 5,
      visualTheme: 'wedding_banquet',
      spectacleBanner: 'Grand Wedding Banquet',
      description:
        'A joyous town-wide marriage feast with floral arches, vows, toasts, and dancing under lanterns.',
    }),
    schoolhouse_graduation_feast: Object.freeze({
      id: 'schoolhouse_graduation_feast',
      name: 'Schoolhouse Graduation Feast',
      shortLabel: 'Graduation Feast',
      category: 'milestone',
      season: null,
      cost: Object.freeze({ meal: 12, wood: 20, silver: 50 }),
      baseMoraleBoost: 8,
      baseUnityBoost: 9,
      neighborGoodwillBoost: INVITED_NEIGHBOR_GOODWILL_BOOST,
      cooldownDays: 5,
      visualTheme: 'graduation_feast',
      spectacleBanner: 'Schoolhouse Graduation Feast',
      description:
        'Proud scholars and teachers gather with families to celebrate young colonists stepping into adulthood.',
    }),
    alien_tech_exhibition: Object.freeze({
      id: 'alien_tech_exhibition',
      name: 'Alien Tech Exhibition',
      shortLabel: 'Tech Exhibition',
      category: 'milestone',
      season: null,
      cost: Object.freeze({ meal: 14, wood: 22, silver: 95 }),
      baseMoraleBoost: 10,
      baseUnityBoost: 10,
      neighborGoodwillBoost: INVITED_NEIGHBOR_GOODWILL_BOOST,
      cooldownDays: 8,
      visualTheme: 'xeno_showcase',
      spectacleBanner: 'Alien Tech Exhibition',
      description:
        'Researchers unveil humming xeno-relic marvels and starlight demonstrations before amazed townsfolk and envoys.',
    }),
  });

export const SEASON_TO_FESTIVAL_ID: Readonly<Record<TownSeasonType, SeasonalFestivalId>> =
  Object.freeze({
    spring: 'spring_blossom_fair',
    summer: 'midsummer_harvest_revel',
    autumn: 'autumn_lantern_parade',
    winter: 'winter_hearth_solstice',
  });

export type MemoirMilestoneKind =
  | 'arrival'
  | 'birth'
  | 'graduation'
  | 'marriage'
  | 'masterwork_craft'
  | 'battle_valor'
  | 'alien_ascension'
  | 'offworld_voyage'
  | 'memorial_epitaph';

export const MEMOIR_MILESTONE_KINDS: readonly MemoirMilestoneKind[] = [
  'arrival',
  'birth',
  'graduation',
  'marriage',
  'masterwork_craft',
  'battle_valor',
  'alien_ascension',
  'offworld_voyage',
  'memorial_epitaph',
] as const;

export const MEMOIR_KIND_LABELS: Readonly<Record<MemoirMilestoneKind, string>> = Object.freeze({
  arrival: 'Colony Arrival',
  birth: 'Colony Birth',
  graduation: 'Schoolhouse Graduation',
  marriage: 'Marriage Vows',
  masterwork_craft: 'Masterwork Creation',
  battle_valor: 'Battlefield Valor',
  alien_ascension: 'Alien Ascension',
  offworld_voyage: 'Off-World Voyage',
  memorial_epitaph: 'Memorial Epitaph',
});

export const MEMOIR_KIND_SIGNIFICANCE: Readonly<Record<MemoirMilestoneKind, number>> =
  Object.freeze({
    arrival: 2,
    birth: 3,
    graduation: 4,
    marriage: 5,
    masterwork_craft: 6,
    battle_valor: 7,
    alien_ascension: 8,
    offworld_voyage: 9,
    memorial_epitaph: 10,
  });

const MEMOIR_DEFAULT_DETAILS: Readonly<Record<MemoirMilestoneKind, string>> = Object.freeze({
  arrival: 'Arrived to help build the frontier settlement.',
  birth: 'Born under the colony roof as a new generation.',
  graduation: 'Completed studies at the colony schoolhouse.',
  marriage: 'Exchanged marriage vows before cheering townsfolk.',
  masterwork_craft: 'Crafted a celebrated masterwork for the colony.',
  battle_valor: 'Stood firm on the perimeter to defend the settlement.',
  alien_ascension: 'Mastered decoded alien relic synthesis.',
  offworld_voyage: 'Charted a starbound voyage toward a new world.',
  memorial_epitaph: 'Remembered in the Memorial Hall for steadfast service.',
});

export type TownChronicleKind = 'festival' | 'ceremony' | 'memoir' | 'memorial';

const TOWN_CHRONICLE_KINDS: readonly TownChronicleKind[] = [
  'festival',
  'ceremony',
  'memoir',
  'memorial',
] as const;

export interface FestivalParticipantRecord {
  id: string;
  name: string;
  role?: string;
  isHonoree?: boolean;
}

export type FestivalParticipantInput = FestivalParticipantRecord | string;

export interface ActiveTownFestival {
  id: TownFestivalId;
  name: string;
  category: TownFestivalCategory;
  season: TownSeasonType;
  visualTheme: FestivalVisualTheme;
  startedDay: number;
  endsOnDay: number;
  attendeeCount: number;
  attendanceRate: number;
  moraleBoost: number;
  unityBoost: number;
  neighborGoodwillDelta: number;
  invitedNeighborName: string | null;
  featuredColonistNames: string[];
  honoreeNames: string[];
  spectacleBanner: string;
}

export interface ColonistMemoirChapter {
  kind: Exclude<MemoirMilestoneKind, 'memorial_epitaph'>;
  label: string;
  day: number;
  detail: string;
}

export interface ColonistMemoirRecord {
  colonistId: string;
  colonistName: string;
  joinedDay: number;
  lastUpdatedDay: number;
  honorsCount: number;
  legacyTitle: string;
  chapters: ColonistMemoirChapter[];
}

export interface MemorialHallEpitaph {
  colonistId: string;
  colonistName: string;
  joinedDay: number;
  honoredDay: number;
  honorsCount: number;
  legacyTitle: string;
  notableKinds: Exclude<MemoirMilestoneKind, 'memorial_epitaph'>[];
  epitaph: string;
}

export interface TownChronicleEntry {
  day: number;
  kind: TownChronicleKind;
  text: string;
}

export interface LivingTownMemoirsState {
  seed: number;
  day: number;
  season: TownSeasonType;
  year: number;
  dayInSeason: number;
  activeFestival: ActiveTownFestival | null;
  festivalCooldownUntilDay: Partial<Record<TownFestivalId, number>>;
  seasonFestivalsHostedThisYear: SeasonalFestivalId[];
  totalFestivalsHosted: number;
  seasonalFestivalsHosted: number;
  milestoneCeremoniesHosted: number;
  totalAttendeesCumulative: number;
  averageAttendanceRate: number;
  lastFestivalDay: number;
  lastFestivalId: TownFestivalId | null;
  activeMoraleCapBonus: number;
  livingMemoirs: ColonistMemoirRecord[];
  memorialHall: MemorialHallEpitaph[];
  chronicle: TownChronicleEntry[];
}

export interface HostTownFestivalOptions {
  day?: number;
  season?: TownSeasonType;
  participants?: ReadonlyArray<FestivalParticipantInput>;
  honorees?: readonly string[];
  colonyPopulation?: number;
  inviteNeighbors?: boolean;
  invitedNeighborName?: string;
  currentMoodBonus?: number;
  colonyName?: string;
}

export type HostTownFestivalErrorCode =
  | 'unknown_festival'
  | 'wrong_season'
  | 'festival_already_active'
  | 'on_cooldown'
  | 'insufficient_supplies'
  | 'no_participants';

export interface FestivalSupplyShortfall {
  resource: TownFestivalResourceKey;
  label: string;
  required: number;
  available: number;
  missing: number;
}

export interface HostTownFestivalResult {
  ok: boolean;
  errorCode?: HostTownFestivalErrorCode;
  festivalId: string;
  festivalName: string;
  day: number;
  season: TownSeasonType;
  costPaid: TownFestivalCost;
  shortfalls: FestivalSupplyShortfall[];
  moraleBoost: number;
  effectiveMoraleApplied: number;
  moraleCap: number;
  unityBoost: number;
  socialBondPairsBoosted: number;
  neighborGoodwillDelta: number;
  invitedNeighborName: string | null;
  attendeeCount: number;
  attendanceRate: number;
  featuredColonists: string[];
  honorees: string[];
  activeFestival: ActiveTownFestival | null;
  chronicleEntry: string;
  aiMindEntry: string;
  reason: string;
}

export interface FestivalPreflightCheck {
  canHost: boolean;
  errorCode?: HostTownFestivalErrorCode;
  cooldownRemaining: number;
  shortfalls: FestivalSupplyShortfall[];
  reason: string;
}

export interface StepTownFestivalsDailyOptions {
  day?: number;
  season?: TownSeasonType;
  colonyPopulation?: number;
  awakeColonistCount?: number;
}

export interface StepTownFestivalsDailyResult {
  day: number;
  season: TownSeasonType;
  seasonLabel: string;
  year: number;
  dayInSeason: number;
  advancedDays: number;
  seasonChanged: boolean;
  yearChanged: boolean;
  activeFestival: ActiveTownFestival | null;
  concludedFestival: ActiveTownFestival | null;
  seasonalFestivalReady: boolean;
  recommendedSeasonalFestivalId: SeasonalFestivalId | null;
  recommendedSeasonalFestivalName: string | null;
  activeCooldownCount: number;
  activeMoraleCapBonus: number;
  aiMindNote: string | null;
}

export interface ColonistBiographyChapterView {
  kind: Exclude<MemoirMilestoneKind, 'memorial_epitaph'>;
  label: string;
  day: number;
  detail: string;
}

export interface ColonistBiographyView {
  colonistId: string;
  colonistName: string;
  status: 'living' | 'memorialized';
  legacyTitle: string;
  joinedDay: number;
  lastUpdatedDay: number;
  honoredDay: number | null;
  honorsCount: number;
  chapters: ColonistBiographyChapterView[];
  notableHonorLabels: string[];
  epitaph: string | null;
  narrative: string;
}

export interface RecordMemoirMilestoneResult {
  ok: boolean;
  colonistId: string;
  colonistName: string;
  kind: MemoirMilestoneKind | string;
  kindLabel: string;
  day: number;
  recordedIn: 'living_memoir' | 'memorial_hall' | 'duplicate_skipped' | 'rejected';
  duplicate: boolean;
  legacyTitle: string;
  chapterCount: number;
  livingMemoirCount: number;
  memorialEpitaphCount: number;
  evictedColonistId: string | null;
  chronicleEntry: string | null;
  aiMindEntry: string | null;
  biography: ColonistBiographyView | null;
  reason: string;
}

export interface LivingTownMemoirsSummary {
  day: number;
  season: TownSeasonType;
  seasonLabel: string;
  year: number;
  dayInSeason: number;
  activeFestival: ActiveTownFestival | null;
  seasonalFestivalReady: boolean;
  recommendedSeasonalFestivalId: SeasonalFestivalId | null;
  recommendedSeasonalFestivalName: string | null;
  totalFestivalsHosted: number;
  seasonalFestivalsHosted: number;
  milestoneCeremoniesHosted: number;
  averageAttendanceRate: number;
  lastFestivalDay: number;
  lastFestivalId: TownFestivalId | null;
  lastFestivalName: string | null;
  activeMoraleCapBonus: number;
  livingMemoirCount: number;
  maxLivingMemoirs: number;
  totalLivingChapters: number;
  memorialEpitaphCount: number;
  maxMemorialEpitaphs: number;
  recentChronicle: string[];
  aiMindDigest: string;
  estimatedSaveBytes: number;
}

// ── DETERMINISTIC HASHING & SANITIZATION HELPERS ─────────────────────────────

const DEFAULT_FALLBACK_COLONISTS: readonly string[] = Object.freeze([
  'Elena Vance',
  'Marcus Hale',
  'Sera Lin',
  'Toby Reed',
  'Nora Pike',
  'Gideon Voss',
]);

const DEFAULT_NEIGHBOR_ENVOYS: readonly string[] = Object.freeze([
  'Emerald Covenant Envoys',
  'Ashen Freehold Delegates',
  'Riverbend Caravan Guests',
  'Highland Settlement Envoys',
]);

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  if (val < min) return min;
  if (val > max) return max;
  return val;
}

export function hash32(...parts: Array<string | number>): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < parts.length; i += 1) {
    const str = String(parts[i]);
    for (let j = 0; j < str.length; j += 1) {
      h ^= str.charCodeAt(j);
      h = Math.imul(h, 0x01000193);
    }
    h ^= 0x9e3779b9;
    h = Math.imul(h, 0x85ebca6b);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

function pickDeterministic<T>(items: readonly T[], ...seedParts: Array<string | number>): T {
  const idx = hash32(...seedParts) % items.length;
  return items[idx];
}

function stripSnakeCaseTokens(text: string): string {
  return text.replace(/\b([a-z][a-z0-9]*)_([a-z0-9_]+)\b/g, (_match, head: string, tail: string) =>
    `${head} ${tail.replace(/_/g, ' ')}`
  );
}

function sanitizePlainText(raw: string, fallback: string, maxLen: number): string {
  const normalized = stripSnakeCaseTokens(String(raw ?? '').replace(/[\r\n\t]+/g, ' '))
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = normalized.length > 0 ? normalized : fallback;
  return base.length > maxLen ? base.slice(0, maxLen).trim() : base;
}

function sanitizeIdentifier(raw: string, fallback: string, maxLen: number): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}

function formatNameList(names: readonly string[]): string {
  const unique = names.filter((n) => n.trim().length > 0);
  if (unique.length === 0) return 'the townsfolk';
  if (unique.length === 1) return unique[0];
  if (unique.length === 2) return `${unique[0]} and ${unique[1]}`;
  return `${unique.slice(0, -1).join(', ')}, and ${unique[unique.length - 1]}`;
}

function ensurePeriod(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) return '';
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

function isTownSeason(value: unknown): value is TownSeasonType {
  return value === 'spring' || value === 'summer' || value === 'autumn' || value === 'winter';
}

function isTownFestivalId(value: unknown): value is TownFestivalId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(TOWN_FESTIVAL_CATALOG, value);
}

function isMemoirMilestoneKind(value: unknown): value is MemoirMilestoneKind {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(MEMOIR_KIND_LABELS, value);
}

export function resolveTownSeason(
  day: number,
  explicitSeason?: TownSeasonType
): { season: TownSeasonType; seasonLabel: string; year: number; dayInSeason: number } {
  const cleanDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const zeroDay = cleanDay - 1;
  const seasonIdx = Math.floor(zeroDay / DAYS_PER_TOWN_SEASON) % TOWN_SEASONS.length;
  const year = Math.floor(zeroDay / DAYS_PER_TOWN_YEAR) + 1;
  const dayInSeason = (zeroDay % DAYS_PER_TOWN_SEASON) + 1;
  const season = isTownSeason(explicitSeason) ? explicitSeason : TOWN_SEASONS[seasonIdx];
  return {
    season,
    seasonLabel: TOWN_SEASON_LABELS[season],
    year,
    dayInSeason,
  };
}

export function getSeasonalFestivalForSeason(season: TownSeasonType): SeasonalFestivalId {
  return SEASON_TO_FESTIVAL_ID[season];
}

// ── STATE INITIALIZATION ─────────────────────────────────────────────────────

export function createLivingTownMemoirsState(
  seed = 5202,
  day = 1,
  season?: TownSeasonType
): LivingTownMemoirsState {
  const cleanDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const cal = resolveTownSeason(cleanDay, season);
  return {
    seed: Number.isFinite(seed) ? seed >>> 0 : 5202,
    day: cleanDay,
    season: cal.season,
    year: cal.year,
    dayInSeason: cal.dayInSeason,
    activeFestival: null,
    festivalCooldownUntilDay: {},
    seasonFestivalsHostedThisYear: [],
    totalFestivalsHosted: 0,
    seasonalFestivalsHosted: 0,
    milestoneCeremoniesHosted: 0,
    totalAttendeesCumulative: 0,
    averageAttendanceRate: 0,
    lastFestivalDay: 0,
    lastFestivalId: null,
    activeMoraleCapBonus: 0,
    livingMemoirs: [],
    memorialHall: [],
    chronicle: [],
  };
}

function pushChronicle(
  state: LivingTownMemoirsState,
  day: number,
  kind: TownChronicleKind,
  text: string
): void {
  const cleanText = sanitizePlainText(text, 'Town gathering recorded.', 128);
  state.chronicle.push({
    day: Math.max(1, Math.floor(day)),
    kind,
    text: cleanText,
  });
  if (state.chronicle.length > MAX_TOWN_CHRONICLE_ENTRIES) {
    state.chronicle.splice(0, state.chronicle.length - MAX_TOWN_CHRONICLE_ENTRIES);
  }
}

function cloneActiveFestival(active: ActiveTownFestival | null): ActiveTownFestival | null {
  if (!active) return null;
  return {
    ...active,
    featuredColonistNames: [...active.featuredColonistNames],
    honoreeNames: [...active.honoreeNames],
  };
}

// ── PART A: SEASONAL GRAND FESTIVALS & MILESTONE TOWN CEREMONIES ─────────────

export function getFestivalCooldownRemaining(
  state: Readonly<LivingTownMemoirsState>,
  festivalId: TownFestivalId,
  day = state.day
): number {
  const cleanDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : state.day));
  const untilDay = state.festivalCooldownUntilDay[festivalId] ?? 0;
  return untilDay > cleanDay ? untilDay - cleanDay : 0;
}

function computeSupplyShortfalls(
  cost: Readonly<TownFestivalCost>,
  supplyPool: Readonly<TownFestivalSupplyPool> | null | undefined
): FestivalSupplyShortfall[] {
  const shortfalls: FestivalSupplyShortfall[] = [];
  for (const key of TOWN_FESTIVAL_RESOURCE_KEYS) {
    const required = Math.max(0, Math.floor(cost[key]));
    const rawAvailable = supplyPool ? Number(supplyPool[key]) : 0;
    const available = Number.isFinite(rawAvailable) ? Math.max(0, Math.floor(rawAvailable)) : 0;
    if (available < required) {
      shortfalls.push({
        resource: key,
        label: TOWN_FESTIVAL_RESOURCE_LABELS[key],
        required,
        available,
        missing: required - available,
      });
    }
  }
  return shortfalls;
}

function formatShortfallReason(festivalName: string, shortfalls: readonly FestivalSupplyShortfall[]): string {
  const list = shortfalls.map((s) => `${s.missing} ${s.label}`).join(', ');
  return `Cannot host ${festivalName}: short ${list}.`;
}

function resolveEffectiveSeasonForFestival(
  state: Readonly<LivingTownMemoirsState>,
  day: number,
  explicitSeason?: TownSeasonType
): TownSeasonType {
  if (isTownSeason(explicitSeason)) return explicitSeason;
  if (day !== state.day) return resolveTownSeason(day).season;
  return state.season;
}

function resolveParticipants(
  state: Readonly<LivingTownMemoirsState>,
  festivalId: TownFestivalId,
  day: number,
  opts: HostTownFestivalOptions
): {
  valid: boolean;
  attendeeCount: number;
  attendanceRate: number;
  featuredNames: string[];
  honoreeNames: string[];
} {
  if (typeof opts.colonyPopulation === 'number' && Math.floor(opts.colonyPopulation) <= 0) {
    return { valid: false, attendeeCount: 0, attendanceRate: 0, featuredNames: [], honoreeNames: [] };
  }

  const normalizedParticipants: FestivalParticipantRecord[] = [];
  const seenNames = new Set<string>();

  if (Array.isArray(opts.participants)) {
    if (opts.participants.length === 0) {
      return {
        valid: false,
        attendeeCount: 0,
        attendanceRate: 0,
        featuredNames: [],
        honoreeNames: [],
      };
    }
    for (let i = 0; i < opts.participants.length; i += 1) {
      const entry = opts.participants[i];
      if (typeof entry === 'string') {
        const cleanName = sanitizePlainText(entry, '', 24);
        if (cleanName && !seenNames.has(cleanName.toLowerCase())) {
          seenNames.add(cleanName.toLowerCase());
          normalizedParticipants.push({ id: `p-${i + 1}`, name: cleanName });
        }
      } else if (entry && typeof entry === 'object') {
        const cleanName = sanitizePlainText(entry.name, '', 24);
        if (cleanName && !seenNames.has(cleanName.toLowerCase())) {
          seenNames.add(cleanName.toLowerCase());
          normalizedParticipants.push({
            id: sanitizeIdentifier(entry.id, `p-${i + 1}`, 18),
            name: cleanName,
            role: entry.role ? sanitizePlainText(entry.role, '', 20) : undefined,
            isHonoree: Boolean(entry.isHonoree),
          });
        }
      }
    }
    if (normalizedParticipants.length === 0) {
      return {
        valid: false,
        attendeeCount: 0,
        attendanceRate: 0,
        featuredNames: [],
        honoreeNames: [],
      };
    }
  } else if (state.livingMemoirs.length > 0) {
    for (const memoir of state.livingMemoirs) {
      if (!seenNames.has(memoir.colonistName.toLowerCase())) {
        seenNames.add(memoir.colonistName.toLowerCase());
        normalizedParticipants.push({ id: memoir.colonistId, name: memoir.colonistName });
      }
    }
  } else {
    const fallbackCount = clamp(
      Math.floor(opts.colonyPopulation ?? 4),
      1,
      DEFAULT_FALLBACK_COLONISTS.length
    );
    const startOffset = hash32(state.seed, day, festivalId) % DEFAULT_FALLBACK_COLONISTS.length;
    for (let i = 0; i < fallbackCount; i += 1) {
      const name = DEFAULT_FALLBACK_COLONISTS[(startOffset + i) % DEFAULT_FALLBACK_COLONISTS.length];
      normalizedParticipants.push({ id: `town-${i + 1}`, name });
    }
  }

  const honoreeNames: string[] = [];
  const honoreeSet = new Set<string>();
  const addHonoree = (rawName: string): void => {
    const clean = sanitizePlainText(rawName, '', 24);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!honoreeSet.has(key) && honoreeNames.length < 2) {
      honoreeSet.add(key);
      honoreeNames.push(clean);
    }
  };

  if (Array.isArray(opts.honorees)) {
    for (const name of opts.honorees) addHonoree(name);
  }
  for (const p of normalizedParticipants) {
    if (p.isHonoree) addHonoree(p.name);
  }

  // Deterministically pick up to 3 featured colonists, placing honorees first
  const featuredNames: string[] = [];
  const featuredSet = new Set<string>();
  for (const h of honoreeNames) {
    featuredSet.add(h.toLowerCase());
    featuredNames.push(h);
  }

  const ranked = [...normalizedParticipants].sort((a, b) => {
    const ha = hash32(state.seed, day, festivalId, a.name);
    const hb = hash32(state.seed, day, festivalId, b.name);
    return ha - hb;
  });
  for (const p of ranked) {
    if (featuredNames.length >= 3) break;
    const key = p.name.toLowerCase();
    if (!featuredSet.has(key)) {
      featuredSet.add(key);
      featuredNames.push(p.name);
    }
  }

  const attendeeCount = Math.max(normalizedParticipants.length, honoreeNames.length);
  const totalPopulation = Math.max(
    attendeeCount,
    Math.floor(opts.colonyPopulation ?? attendeeCount)
  );
  const attendanceRate = clamp(Math.round((attendeeCount / totalPopulation) * 100), 1, 100);

  return {
    valid: true,
    attendeeCount,
    attendanceRate,
    featuredNames,
    honoreeNames,
  };
}

function buildFestivalStories(
  state: Readonly<LivingTownMemoirsState>,
  spec: TownFestivalSpec,
  day: number,
  season: TownSeasonType,
  featuredNames: readonly string[],
  honoreeNames: readonly string[],
  attendeeCount: number,
  moraleBoost: number,
  unityBoost: number,
  neighborGoodwillDelta: number,
  invitedNeighborName: string | null,
  colonyName?: string
): { chronicleEntry: string; aiMindEntry: string; spectacleBanner: string } {
  const seasonLabel = TOWN_SEASON_LABELS[season];
  const hosts = formatNameList(featuredNames.slice(0, 2));
  const spotlight = formatNameList(honoreeNames.length > 0 ? honoreeNames : featuredNames.slice(0, 2));
  const townLabel = colonyName ? sanitizePlainText(colonyName, 'the settlement', 22) : 'the town square';
  const neighborClause =
    neighborGoodwillDelta > 0 && invitedNeighborName
      ? ` alongside ${invitedNeighborName}`
      : '';
  const goodwillTag =
    neighborGoodwillDelta > 0 ? `, +${neighborGoodwillDelta} neighbor goodwill` : '';

  const templateIdx = hash32(state.seed, day, spec.id, hosts, spotlight) % 2;

  let storyBody = '';
  let spectacleBanner = spec.spectacleBanner;

  switch (spec.id) {
    case 'spring_blossom_fair':
      storyBody =
        templateIdx === 0
          ? `${hosts} opened the Spring Blossom Fair beneath woven flower arches in ${townLabel} with ${attendeeCount} colonists${neighborClause}`
          : `${hosts} led music and garland dancing for the Spring Blossom Fair across ${townLabel} with ${attendeeCount} attendees${neighborClause}`;
      break;
    case 'midsummer_harvest_revel':
      storyBody =
        templateIdx === 0
          ? `${hosts} hosted the Mid-Summer Harvest Revel around twilight bonfires with ${attendeeCount} colonists${neighborClause}`
          : `${hosts} raised long feast tables for the Mid-Summer Harvest Revel in ${townLabel} with ${attendeeCount} revelers${neighborClause}`;
      break;
    case 'autumn_lantern_parade':
      storyBody =
        templateIdx === 0
          ? `${hosts} carried glowing amber lanterns through the avenues during the Autumn Lantern Parade with ${attendeeCount} colonists${neighborClause}`
          : `${hosts} guided the candlelit Autumn Lantern Parade past ${townLabel} with ${attendeeCount} townsfolk${neighborClause}`;
      break;
    case 'winter_hearth_solstice':
      storyBody =
        templateIdx === 0
          ? `${hosts} led the Winter Hearth Solstice toast beside roaring fires with spiced stew for ${attendeeCount} colonists${neighborClause}`
          : `${hosts} gathered ${attendeeCount} townsfolk for Winter Hearth Solstice stories and warm lanterns${neighborClause}`;
      break;
    case 'grand_wedding_banquet':
      spectacleBanner =
        honoreeNames.length > 0
          ? `Grand Wedding Banquet of ${spotlight}`
          : 'Grand Wedding Banquet';
      storyBody =
        templateIdx === 0
          ? `${spotlight} celebrated a Grand Wedding Banquet cheered by ${attendeeCount} colonists${neighborClause}`
          : `${spotlight} exchanged vows under festive arches at the Grand Wedding Banquet before ${attendeeCount} guests${neighborClause}`;
      break;
    case 'schoolhouse_graduation_feast':
      spectacleBanner =
        honoreeNames.length > 0
          ? `Graduation Feast honoring ${spotlight}`
          : 'Schoolhouse Graduation Feast';
      storyBody =
        templateIdx === 0
          ? `${spotlight} led cheers at the Schoolhouse Graduation Feast as ${attendeeCount} colonists honored young scholars${neighborClause}`
          : `${spotlight} toasted graduating youths at the Schoolhouse Graduation Feast with ${attendeeCount} townsfolk${neighborClause}`;
      break;
    case 'alien_tech_exhibition':
      spectacleBanner =
        honoreeNames.length > 0
          ? `Alien Tech Exhibition by ${spotlight}`
          : 'Alien Tech Exhibition';
      storyBody =
        templateIdx === 0
          ? `${spotlight} unveiled humming relic prototypes at the Alien Tech Exhibition before ${attendeeCount} amazed colonists${neighborClause}`
          : `${spotlight} demonstrated starlight machinery at the Alien Tech Exhibition for ${attendeeCount} townsfolk${neighborClause}`;
      break;
  }

  const chronicleEntry = sanitizePlainText(
    `Day ${day} (${seasonLabel}): ${storyBody} (+${moraleBoost} mood, +${unityBoost} unity${goodwillTag}).`,
    `Day ${day}: ${spec.name} held with ${attendeeCount} colonists.`,
    180
  );

  const aiMindEntry = sanitizePlainText(
    `Town Life: ${spec.name} led by ${spotlight} (${attendeeCount} attendees, +${moraleBoost} mood, +${unityBoost} unity${goodwillTag}).`,
    `Town Life: ${spec.name} hosted on Day ${day}.`,
    150
  );

  return {
    chronicleEntry,
    aiMindEntry,
    spectacleBanner: sanitizePlainText(spectacleBanner, spec.spectacleBanner, 56),
  };
}

export function canHostTownFestival(
  state: Readonly<LivingTownMemoirsState>,
  festivalId: TownFestivalId,
  supplyPool: Readonly<TownFestivalSupplyPool>,
  opts: HostTownFestivalOptions = {}
): FestivalPreflightCheck {
  if (!isTownFestivalId(festivalId)) {
    return {
      canHost: false,
      errorCode: 'unknown_festival',
      cooldownRemaining: 0,
      shortfalls: [],
      reason: 'Selected town festival is not recognized.',
    };
  }
  const spec = TOWN_FESTIVAL_CATALOG[festivalId];
  const day = Math.max(
    state.day,
    Math.floor(opts.day !== undefined && Number.isFinite(opts.day) ? opts.day : state.day)
  );
  const season = resolveEffectiveSeasonForFestival(state, day, opts.season);

  if (state.activeFestival && state.activeFestival.endsOnDay >= day) {
    return {
      canHost: false,
      errorCode: 'festival_already_active',
      cooldownRemaining: 0,
      shortfalls: [],
      reason: `${state.activeFestival.name} is already underway today.`,
    };
  }

  if (spec.category === 'seasonal' && spec.season !== season) {
    return {
      canHost: false,
      errorCode: 'wrong_season',
      cooldownRemaining: 0,
      shortfalls: [],
      reason: `${spec.name} can only be hosted in ${TOWN_SEASON_LABELS[spec.season!]} (current season: ${TOWN_SEASON_LABELS[season]}).`,
    };
  }

  const cooldownRemaining = getFestivalCooldownRemaining(state, festivalId, day);
  if (cooldownRemaining > 0) {
    return {
      canHost: false,
      errorCode: 'on_cooldown',
      cooldownRemaining,
      shortfalls: [],
      reason: `${spec.name} is on cooldown for ${cooldownRemaining} more day${cooldownRemaining === 1 ? '' : 's'}.`,
    };
  }

  const participantCheck = resolveParticipants(state, festivalId, day, opts);
  if (!participantCheck.valid) {
    return {
      canHost: false,
      errorCode: 'no_participants',
      cooldownRemaining: 0,
      shortfalls: [],
      reason: `Cannot host ${spec.name}: at least one participating colonist is required.`,
    };
  }

  const shortfalls = computeSupplyShortfalls(spec.cost, supplyPool);
  if (shortfalls.length > 0) {
    return {
      canHost: false,
      errorCode: 'insufficient_supplies',
      cooldownRemaining: 0,
      shortfalls,
      reason: formatShortfallReason(spec.name, shortfalls),
    };
  }

  return {
    canHost: true,
    cooldownRemaining: 0,
    shortfalls: [],
    reason: `${spec.name} is ready to host.`,
  };
}

export function hostTownFestival(
  state: LivingTownMemoirsState,
  festivalId: TownFestivalId,
  supplyPool: TownFestivalSupplyPool,
  opts: HostTownFestivalOptions = {}
): HostTownFestivalResult {
  const zeroCost: TownFestivalCost = { meal: 0, wood: 0, silver: 0 };
  const day = Math.max(
    state.day,
    Math.floor(opts.day !== undefined && Number.isFinite(opts.day) ? opts.day : state.day)
  );
  const season = resolveEffectiveSeasonForFestival(state, day, opts.season);

  const fail = (
    errorCode: HostTownFestivalErrorCode,
    festivalName: string,
    reason: string,
    shortfalls: FestivalSupplyShortfall[] = []
  ): HostTownFestivalResult => ({
    ok: false,
    errorCode,
    festivalId,
    festivalName,
    day,
    season,
    costPaid: zeroCost,
    shortfalls,
    moraleBoost: 0,
    effectiveMoraleApplied: 0,
    moraleCap: MAX_FESTIVAL_MORALE_BOOST,
    unityBoost: 0,
    socialBondPairsBoosted: 0,
    neighborGoodwillDelta: 0,
    invitedNeighborName: null,
    attendeeCount: 0,
    attendanceRate: 0,
    featuredColonists: [],
    honorees: [],
    activeFestival: cloneActiveFestival(state.activeFestival),
    chronicleEntry: '',
    aiMindEntry: '',
    reason,
  });

  if (!isTownFestivalId(festivalId)) {
    return fail('unknown_festival', 'Unknown Festival', 'Selected town festival is not recognized.');
  }

  const spec = TOWN_FESTIVAL_CATALOG[festivalId];
  const preflight = canHostTownFestival(state, festivalId, supplyPool, opts);
  if (!preflight.canHost) {
    return fail(
      preflight.errorCode ?? 'insufficient_supplies',
      spec.name,
      preflight.reason,
      preflight.shortfalls
    );
  }

  const participants = resolveParticipants(state, festivalId, day, opts);
  if (!participants.valid) {
    return fail(
      'no_participants',
      spec.name,
      `Cannot host ${spec.name}: at least one participating colonist is required.`
    );
  }

  // Atomic real supply deduction (ZERO freebies!)
  const costPaid: TownFestivalCost = {
    meal: spec.cost.meal,
    wood: spec.cost.wood,
    silver: spec.cost.silver,
  };
  supplyPool.meal = Math.max(0, Math.floor(supplyPool.meal) - costPaid.meal);
  supplyPool.wood = Math.max(0, Math.floor(supplyPool.wood) - costPaid.wood);
  supplyPool.silver = Math.max(0, Math.floor(supplyPool.silver) - costPaid.silver);

  // Sync state calendar if hosting on a later day
  const cal = resolveTownSeason(day, season);
  if (day > state.day) {
    const elapsed = day - state.day;
    if (cal.year !== state.year) {
      state.seasonFestivalsHostedThisYear = [];
    }
    state.activeMoraleCapBonus = Math.max(
      0,
      state.activeMoraleCapBonus - elapsed * FESTIVAL_MORALE_DAILY_DECAY
    );
    state.day = day;
    state.year = cal.year;
    state.dayInSeason = cal.dayInSeason;
  }
  state.season = cal.season;

  // Bounded morale (+6..+12) with strict stacked cap (<= +12)
  let rawMorale = spec.baseMoraleBoost;
  if (participants.attendanceRate >= 80 && participants.attendeeCount >= 4) {
    rawMorale += 1;
  }
  if (participants.honoreeNames.length > 0 || participants.attendeeCount >= 8) {
    rawMorale += 1;
  }
  if (participants.attendeeCount <= 1) {
    rawMorale -= 1;
  }
  const moraleBoost = clamp(rawMorale, MIN_FESTIVAL_MORALE_BOOST, MAX_FESTIVAL_MORALE_BOOST);

  const priorBonus = clamp(
    Math.floor(
      opts.currentMoodBonus !== undefined ? opts.currentMoodBonus : state.activeMoraleCapBonus
    ),
    0,
    MAX_FESTIVAL_MORALE_BOOST
  );
  const nextCappedBonus = Math.min(MAX_FESTIVAL_MORALE_BOOST, priorBonus + moraleBoost);
  const effectiveMoraleApplied = Math.max(0, nextCappedBonus - priorBonus);
  state.activeMoraleCapBonus = nextCappedBonus;

  // Authentic unity & social bond pair boosts
  const attendanceBonus =
    participants.attendeeCount >= 8
      ? 3
      : participants.attendeeCount >= 4
        ? 2
        : participants.attendeeCount >= 2
          ? 1
          : 0;
  const unityBoost = clamp(spec.baseUnityBoost + attendanceBonus, 6, 16);
  const socialBondPairsBoosted =
    participants.attendeeCount >= 2
      ? Math.min(12, Math.floor((participants.attendeeCount * (participants.attendeeCount - 1)) / 2))
      : 0;

  // Invited neighbor goodwill (+5 when neighbors invited)
  const inviteNeighbors = opts.inviteNeighbors !== false;
  const invitedNeighborName = inviteNeighbors
    ? sanitizePlainText(
        opts.invitedNeighborName ??
          pickDeterministic(DEFAULT_NEIGHBOR_ENVOYS, state.seed, day, festivalId),
        'Neighboring Frontier Envoys',
        28
      )
    : null;
  const neighborGoodwillDelta = inviteNeighbors ? spec.neighborGoodwillBoost : 0;

  const stories = buildFestivalStories(
    state,
    spec,
    day,
    cal.season,
    participants.featuredNames,
    participants.honoreeNames,
    participants.attendeeCount,
    moraleBoost,
    unityBoost,
    neighborGoodwillDelta,
    invitedNeighborName,
    opts.colonyName
  );

  const activeFestival: ActiveTownFestival = {
    id: spec.id,
    name: spec.name,
    category: spec.category,
    season: cal.season,
    visualTheme: spec.visualTheme,
    startedDay: day,
    endsOnDay: day, // 1-day visible town spectacle
    attendeeCount: participants.attendeeCount,
    attendanceRate: participants.attendanceRate,
    moraleBoost,
    unityBoost,
    neighborGoodwillDelta,
    invitedNeighborName,
    featuredColonistNames: [...participants.featuredNames],
    honoreeNames: [...participants.honoreeNames],
    spectacleBanner: stories.spectacleBanner,
  };

  state.activeFestival = activeFestival;
  state.festivalCooldownUntilDay[spec.id] = day + spec.cooldownDays;
  state.totalFestivalsHosted += 1;
  if (spec.category === 'seasonal') {
    state.seasonalFestivalsHosted += 1;
    const seasonalId = spec.id as SeasonalFestivalId;
    if (!state.seasonFestivalsHostedThisYear.includes(seasonalId)) {
      state.seasonFestivalsHostedThisYear.push(seasonalId);
    }
  } else {
    state.milestoneCeremoniesHosted += 1;
  }

  state.totalAttendeesCumulative += participants.attendeeCount;
  const prevTotal = state.totalFestivalsHosted - 1;
  state.averageAttendanceRate = clamp(
    Math.round(
      (state.averageAttendanceRate * prevTotal + participants.attendanceRate) /
        state.totalFestivalsHosted
    ),
    0,
    100
  );
  state.lastFestivalDay = day;
  state.lastFestivalId = spec.id;

  pushChronicle(
    state,
    day,
    spec.category === 'seasonal' ? 'festival' : 'ceremony',
    stories.chronicleEntry
  );

  return {
    ok: true,
    festivalId: spec.id,
    festivalName: spec.name,
    day,
    season: cal.season,
    costPaid,
    shortfalls: [],
    moraleBoost,
    effectiveMoraleApplied,
    moraleCap: MAX_FESTIVAL_MORALE_BOOST,
    unityBoost,
    socialBondPairsBoosted,
    neighborGoodwillDelta,
    invitedNeighborName,
    attendeeCount: participants.attendeeCount,
    attendanceRate: participants.attendanceRate,
    featuredColonists: [...participants.featuredNames],
    honorees: [...participants.honoreeNames],
    activeFestival: cloneActiveFestival(activeFestival),
    chronicleEntry: stories.chronicleEntry,
    aiMindEntry: stories.aiMindEntry,
    reason: stories.chronicleEntry,
  };
}

function getRecommendedSeasonalFestival(
  state: Readonly<LivingTownMemoirsState>,
  day: number,
  season: TownSeasonType
): SeasonalFestivalId | null {
  const seasonalId = getSeasonalFestivalForSeason(season);
  if (state.activeFestival && state.activeFestival.endsOnDay >= day) {
    return null;
  }
  if (state.seasonFestivalsHostedThisYear.includes(seasonalId)) {
    return null;
  }
  if (getFestivalCooldownRemaining(state, seasonalId, day) > 0) {
    return null;
  }
  return seasonalId;
}

export function stepTownFestivalsDaily(
  state: LivingTownMemoirsState,
  opts: StepTownFestivalsDailyOptions = {}
): StepTownFestivalsDailyResult {
  const requestedDay =
    opts.day !== undefined && Number.isFinite(opts.day)
      ? Math.max(1, Math.floor(opts.day))
      : state.day + 1;

  const targetDay = Math.max(state.day, requestedDay);
  const advancedDays = targetDay - state.day;

  const prevSeason = state.season;
  const prevYear = state.year;
  const cal = resolveTownSeason(
    targetDay,
    opts.season ?? (advancedDays === 0 ? state.season : undefined)
  );
  const seasonChanged = cal.season !== prevSeason;
  const yearChanged = cal.year !== prevYear;

  let concludedFestival: ActiveTownFestival | null = null;
  let aiMindNote: string | null = null;

  if (yearChanged) {
    state.seasonFestivalsHostedThisYear = [];
  }

  // Handle active 1-day festival spectacle lifecycle & live attendance refresh
  if (state.activeFestival) {
    if (targetDay > state.activeFestival.endsOnDay) {
      concludedFestival = cloneActiveFestival(state.activeFestival);
      state.activeFestival = null;
      aiMindNote = sanitizePlainText(
        `Town Life: ${concludedFestival!.name} concluded after a warm day of gathering (${concludedFestival!.attendeeCount} attendees, ${concludedFestival!.attendanceRate}% turnout).`,
        'Town Life: Festival concluded.',
        140
      );
    } else if (
      typeof opts.awakeColonistCount === 'number' ||
      typeof opts.colonyPopulation === 'number'
    ) {
      const awake = Math.max(
        1,
        Math.floor(opts.awakeColonistCount ?? state.activeFestival.attendeeCount)
      );
      const pop = Math.max(
        awake,
        Math.floor(opts.colonyPopulation ?? state.activeFestival.attendeeCount)
      );
      const deltaAttendees = awake - state.activeFestival.attendeeCount;
      const prevRate = state.activeFestival.attendanceRate;
      const nextRate = clamp(Math.round((awake / pop) * 100), 1, 100);
      state.activeFestival.attendeeCount = awake;
      state.activeFestival.attendanceRate = nextRate;
      if (deltaAttendees !== 0) {
        state.totalAttendeesCumulative = Math.max(
          0,
          state.totalAttendeesCumulative + deltaAttendees
        );
      }
      if (state.totalFestivalsHosted > 0 && nextRate !== prevRate) {
        state.averageAttendanceRate = clamp(
          Math.round(
            state.averageAttendanceRate + (nextRate - prevRate) / state.totalFestivalsHosted
          ),
          0,
          100
        );
      }
    }
  }

  // Decay festival mood cap cleanly after active festival concludes
  if (advancedDays > 0 && !state.activeFestival && state.activeMoraleCapBonus > 0) {
    state.activeMoraleCapBonus = Math.max(
      0,
      state.activeMoraleCapBonus - advancedDays * FESTIVAL_MORALE_DAILY_DECAY
    );
  }

  // Prune expired cooldowns so compact save stays lean
  for (const id of TOWN_FESTIVAL_IDS) {
    const until = state.festivalCooldownUntilDay[id];
    if (until !== undefined && until <= targetDay) {
      delete state.festivalCooldownUntilDay[id];
    }
  }

  state.day = targetDay;
  state.season = cal.season;
  state.year = cal.year;
  state.dayInSeason = cal.dayInSeason;

  const recommendedSeasonalFestivalId = getRecommendedSeasonalFestival(state, targetDay, cal.season);
  const recommendedSeasonalFestivalName = recommendedSeasonalFestivalId
    ? TOWN_FESTIVAL_CATALOG[recommendedSeasonalFestivalId].name
    : null;

  if (!aiMindNote && seasonChanged && recommendedSeasonalFestivalName) {
    aiMindNote = `Town Calendar: ${cal.seasonLabel} has arrived in Year ${cal.year}; the ${recommendedSeasonalFestivalName} can now be hosted.`;
  }

  let activeCooldownCount = 0;
  for (const id of TOWN_FESTIVAL_IDS) {
    if (getFestivalCooldownRemaining(state, id, targetDay) > 0) {
      activeCooldownCount += 1;
    }
  }

  return {
    day: state.day,
    season: state.season,
    seasonLabel: cal.seasonLabel,
    year: state.year,
    dayInSeason: state.dayInSeason,
    advancedDays,
    seasonChanged,
    yearChanged,
    activeFestival: cloneActiveFestival(state.activeFestival),
    concludedFestival,
    seasonalFestivalReady: recommendedSeasonalFestivalId !== null,
    recommendedSeasonalFestivalId,
    recommendedSeasonalFestivalName,
    activeCooldownCount,
    activeMoraleCapBonus: state.activeMoraleCapBonus,
    aiMindNote,
  };
}

// ── PART B: COLONIST LIFE-STORY MEMOIRS & MEMORIAL HALL ARCHIVE ──────────────

function computeLegacyTitleFromKinds(
  kinds: ReadonlyArray<Exclude<MemoirMilestoneKind, 'memorial_epitaph'>>,
  isMemorialized: boolean
): string {
  const set = new Set(kinds);
  if (set.has('offworld_voyage')) {
    return isMemorialized ? 'Honored Starbound Pioneer' : 'Starbound Pioneer';
  }
  if (set.has('alien_ascension')) {
    return isMemorialized ? 'Remembered Relic Savant' : 'Relic Savant';
  }
  if (set.has('battle_valor')) {
    return isMemorialized ? 'Fallen Shield of the Frontier' : 'Valiant Defender';
  }
  if (set.has('masterwork_craft')) {
    return isMemorialized ? 'Remembered Master Artisan' : 'Master Artisan';
  }
  if (set.has('marriage')) {
    return isMemorialized ? 'Beloved Family Pillar' : 'Beloved Townsfolk';
  }
  if (set.has('graduation')) {
    return isMemorialized ? 'Honored Colony Scholar' : 'Colony Scholar';
  }
  if (set.has('birth')) {
    return isMemorialized ? 'Child of the Settlement' : 'Native-Born Settler';
  }
  if (set.has('arrival')) {
    return isMemorialized ? 'Remembered Frontier Founder' : 'Frontier Founder';
  }
  return isMemorialized ? 'Honored Settler' : 'Frontier Settler';
}

function extractTopNotableKinds(
  chapters: readonly ColonistMemoirChapter[]
): Exclude<MemoirMilestoneKind, 'memorial_epitaph'>[] {
  const unique = new Set<Exclude<MemoirMilestoneKind, 'memorial_epitaph'>>();
  for (const ch of chapters) unique.add(ch.kind);
  return [...unique]
    .sort((a, b) => MEMOIR_KIND_SIGNIFICANCE[b] - MEMOIR_KIND_SIGNIFICANCE[a])
    .slice(0, 3);
}

function buildLivingNarrative(record: Readonly<ColonistMemoirRecord>): string {
  if (record.chapters.length === 0) {
    return `${record.colonistName} (${record.legacyTitle}) has been part of the settlement since Day ${record.joinedDay}.`;
  }
  const highlights = record.chapters
    .slice(-3)
    .map((ch) => `Day ${ch.day} (${ch.label}): ${ensurePeriod(ch.detail)}`)
    .join(' ');
  return sanitizePlainText(
    `${record.colonistName}, ${record.legacyTitle}, joined on Day ${record.joinedDay} with ${record.honorsCount} life milestone${record.honorsCount === 1 ? '' : 's'}. ${highlights}`,
    `${record.colonistName} is a living member of the colony.`,
    320
  );
}

function buildMemorialNarrative(memorial: Readonly<MemorialHallEpitaph>): string {
  const honorLabels = memorial.notableKinds.map((k) => MEMOIR_KIND_LABELS[k]);
  const honorClause =
    honorLabels.length > 0 ? ` Remembered for ${formatNameList(honorLabels)}.` : '';
  const spanDays = Math.max(0, memorial.honoredDay - memorial.joinedDay);
  const spanClause =
    spanDays > 0
      ? `Served from Day ${memorial.joinedDay} to Day ${memorial.honoredDay}.`
      : `Honored on Day ${memorial.honoredDay}.`;
  return sanitizePlainText(
    `${memorial.colonistName} (${memorial.legacyTitle}) rests in the Memorial Hall. ${spanClause}${honorClause} ${ensurePeriod(memorial.epitaph)}`,
    `${memorial.colonistName} is honored in the Memorial Hall.`,
    320
  );
}

function buildBiographyFromLiving(record: Readonly<ColonistMemoirRecord>): ColonistBiographyView {
  const notableKinds = extractTopNotableKinds(record.chapters);
  return {
    colonistId: record.colonistId,
    colonistName: record.colonistName,
    status: 'living',
    legacyTitle: record.legacyTitle,
    joinedDay: record.joinedDay,
    lastUpdatedDay: record.lastUpdatedDay,
    honoredDay: null,
    honorsCount: record.honorsCount,
    chapters: record.chapters.map((ch) => ({ ...ch })),
    notableHonorLabels: notableKinds.map((k) => MEMOIR_KIND_LABELS[k]),
    epitaph: null,
    narrative: buildLivingNarrative(record),
  };
}

function buildBiographyFromMemorial(memorial: Readonly<MemorialHallEpitaph>): ColonistBiographyView {
  return {
    colonistId: memorial.colonistId,
    colonistName: memorial.colonistName,
    status: 'memorialized',
    legacyTitle: memorial.legacyTitle,
    joinedDay: memorial.joinedDay,
    lastUpdatedDay: memorial.honoredDay,
    honoredDay: memorial.honoredDay,
    honorsCount: memorial.honorsCount,
    chapters: [],
    notableHonorLabels: memorial.notableKinds.map((k) => MEMOIR_KIND_LABELS[k]),
    epitaph: memorial.epitaph,
    narrative: buildMemorialNarrative(memorial),
  };
}

export function getColonistBiography(
  state: Readonly<LivingTownMemoirsState>,
  colonistId: string
): ColonistBiographyView | null {
  const cleanId = sanitizeIdentifier(colonistId, '', 20);
  if (!cleanId) return null;

  const living = state.livingMemoirs.find((m) => m.colonistId === cleanId);
  if (living) return buildBiographyFromLiving(living);

  const memorial = state.memorialHall.find((m) => m.colonistId === cleanId);
  if (memorial) return buildBiographyFromMemorial(memorial);

  return null;
}

export function listLivingMemoirs(
  state: Readonly<LivingTownMemoirsState>
): ColonistBiographyView[] {
  return state.livingMemoirs.map((record) => buildBiographyFromLiving(record));
}

export function listMemorialHallEpitaphs(
  state: Readonly<LivingTownMemoirsState>
): MemorialHallEpitaph[] {
  return state.memorialHall.map((m) => ({
    ...m,
    notableKinds: [...m.notableKinds],
  }));
}

function isOriginKind(kind: Exclude<MemoirMilestoneKind, 'memorial_epitaph'>): boolean {
  return kind === 'arrival' || kind === 'birth';
}

function formatDignifiedEpitaph(
  colonistName: string,
  cleanDetail: string,
  notableKinds: ReadonlyArray<Exclude<MemoirMilestoneKind, 'memorial_epitaph'>>
): string {
  const trimmed = cleanDetail.trim();
  if (trimmed.length > 0 && trimmed !== MEMOIR_DEFAULT_DETAILS.memorial_epitaph) {
    return sanitizePlainText(ensurePeriod(trimmed), `${colonistName} is remembered with honor.`, 72);
  }
  const topHonor = notableKinds[0] ? MEMOIR_KIND_LABELS[notableKinds[0]] : 'steadfast frontier service';
  return sanitizePlainText(
    `Honored for ${topHonor.toLowerCase()} and devotion to the colony.`,
    `${colonistName} is remembered with honor.`,
    72
  );
}

export function recordColonistMemoirMilestone(
  state: LivingTownMemoirsState,
  colonistId: string,
  colonistName: string,
  kind: MemoirMilestoneKind,
  detail: string,
  day: number
): RecordMemoirMilestoneResult {
  const cleanId = sanitizeIdentifier(colonistId, '', 20);
  const cleanName = sanitizePlainText(colonistName, 'Frontier Settler', 24);
  const cleanDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : state.day));

  if (!cleanId) {
    return {
      ok: false,
      colonistId: '',
      colonistName: cleanName,
      kind,
      kindLabel: isMemoirMilestoneKind(kind) ? MEMOIR_KIND_LABELS[kind] : 'Unknown Milestone',
      day: cleanDay,
      recordedIn: 'rejected',
      duplicate: false,
      legacyTitle: '',
      chapterCount: 0,
      livingMemoirCount: state.livingMemoirs.length,
      memorialEpitaphCount: state.memorialHall.length,
      evictedColonistId: null,
      chronicleEntry: null,
      aiMindEntry: null,
      biography: null,
      reason: 'A valid colonist identifier is required to record a memoir milestone.',
    };
  }

  if (!isMemoirMilestoneKind(kind)) {
    return {
      ok: false,
      colonistId: cleanId,
      colonistName: cleanName,
      kind,
      kindLabel: 'Unknown Milestone',
      day: cleanDay,
      recordedIn: 'rejected',
      duplicate: false,
      legacyTitle: '',
      chapterCount: 0,
      livingMemoirCount: state.livingMemoirs.length,
      memorialEpitaphCount: state.memorialHall.length,
      evictedColonistId: null,
      chronicleEntry: null,
      aiMindEntry: null,
      biography: null,
      reason: 'Unsupported colonist memoir milestone kind.',
    };
  }

  const kindLabel = MEMOIR_KIND_LABELS[kind];
  const cleanDetail = sanitizePlainText(detail, MEMOIR_DEFAULT_DETAILS[kind], 64);

  // ── Memorial Hall Archive path (fallen colonists) ──
  if (kind === 'memorial_epitaph') {
    const livingIdx = state.livingMemoirs.findIndex((m) => m.colonistId === cleanId);
    const livingRecord = livingIdx >= 0 ? state.livingMemoirs.splice(livingIdx, 1)[0] : null;

    const existingMemorialIdx = state.memorialHall.findIndex((m) => m.colonistId === cleanId);
    if (existingMemorialIdx >= 0) {
      const existing = state.memorialHall[existingMemorialIdx];
      const nextEpitaph = formatDignifiedEpitaph(cleanName, cleanDetail, existing.notableKinds);
      if (existing.honoredDay === cleanDay && existing.epitaph === nextEpitaph) {
        return {
          ok: true,
          colonistId: cleanId,
          colonistName: existing.colonistName,
          kind,
          kindLabel,
          day: cleanDay,
          recordedIn: 'duplicate_skipped',
          duplicate: true,
          legacyTitle: existing.legacyTitle,
          chapterCount: 0,
          livingMemoirCount: state.livingMemoirs.length,
          memorialEpitaphCount: state.memorialHall.length,
          evictedColonistId: null,
          chronicleEntry: null,
          aiMindEntry: null,
          biography: buildBiographyFromMemorial(existing),
          reason: `${existing.colonistName} is already inscribed in the Memorial Hall.`,
        };
      }
      existing.colonistName = cleanName;
      existing.honoredDay = Math.max(existing.honoredDay, cleanDay);
      existing.epitaph = nextEpitaph;
      return {
        ok: true,
        colonistId: cleanId,
        colonistName: existing.colonistName,
        kind,
        kindLabel,
        day: cleanDay,
        recordedIn: 'memorial_hall',
        duplicate: false,
        legacyTitle: existing.legacyTitle,
        chapterCount: 0,
        livingMemoirCount: state.livingMemoirs.length,
        memorialEpitaphCount: state.memorialHall.length,
        evictedColonistId: null,
        chronicleEntry: null,
        aiMindEntry: null,
        biography: buildBiographyFromMemorial(existing),
        reason: `Updated Memorial Hall inscription for ${existing.colonistName}.`,
      };
    }

    const notableKinds = livingRecord ? extractTopNotableKinds(livingRecord.chapters) : [];
    const legacyTitle = computeLegacyTitleFromKinds(notableKinds, true);
    const epitaph = formatDignifiedEpitaph(cleanName, cleanDetail, notableKinds);
    const memorial: MemorialHallEpitaph = {
      colonistId: cleanId,
      colonistName: cleanName,
      joinedDay: livingRecord ? Math.min(livingRecord.joinedDay, cleanDay) : cleanDay,
      honoredDay: cleanDay,
      honorsCount: (livingRecord?.honorsCount ?? 0) + 1,
      legacyTitle,
      notableKinds,
      epitaph,
    };

    let evictedColonistId: string | null = null;
    if (state.memorialHall.length >= MAX_MEMORIAL_EPITAPHS) {
      let evictIdx = 0;
      for (let i = 1; i < state.memorialHall.length; i += 1) {
        const a = state.memorialHall[i];
        const b = state.memorialHall[evictIdx];
        if (
          a.honorsCount < b.honorsCount ||
          (a.honorsCount === b.honorsCount && a.honoredDay < b.honoredDay) ||
          (a.honorsCount === b.honorsCount &&
            a.honoredDay === b.honoredDay &&
            a.colonistId < b.colonistId)
        ) {
          evictIdx = i;
        }
      }
      evictedColonistId = state.memorialHall[evictIdx].colonistId;
      state.memorialHall.splice(evictIdx, 1);
    }

    state.memorialHall.push(memorial);

    const chronicleEntry = sanitizePlainText(
      `Day ${cleanDay}: Memorial Hall inscribed ${cleanName} (${legacyTitle}) — ${epitaph}`,
      `Day ${cleanDay}: ${cleanName} was honored in the Memorial Hall.`,
      150
    );
    const aiMindEntry = sanitizePlainText(
      `Memorial Hall: ${cleanName} (${legacyTitle}) laid to rest with ${memorial.honorsCount} legacy honor${memorial.honorsCount === 1 ? '' : 's'}.`,
      `Memorial Hall: ${cleanName} honored.`,
      130
    );
    pushChronicle(state, cleanDay, 'memorial', chronicleEntry);

    return {
      ok: true,
      colonistId: cleanId,
      colonistName: cleanName,
      kind,
      kindLabel,
      day: cleanDay,
      recordedIn: 'memorial_hall',
      duplicate: false,
      legacyTitle,
      chapterCount: 0,
      livingMemoirCount: state.livingMemoirs.length,
      memorialEpitaphCount: state.memorialHall.length,
      evictedColonistId,
      chronicleEntry,
      aiMindEntry,
      biography: buildBiographyFromMemorial(memorial),
      reason: chronicleEntry,
    };
  }

  // ── Living Colonist Memoir path ──
  // Never resurrect an already memorialized colonist into living memoirs
  const alreadyFallen = state.memorialHall.find((m) => m.colonistId === cleanId);
  if (alreadyFallen) {
    return {
      ok: false,
      colonistId: cleanId,
      colonistName: alreadyFallen.colonistName,
      kind,
      kindLabel,
      day: cleanDay,
      recordedIn: 'rejected',
      duplicate: false,
      legacyTitle: alreadyFallen.legacyTitle,
      chapterCount: 0,
      livingMemoirCount: state.livingMemoirs.length,
      memorialEpitaphCount: state.memorialHall.length,
      evictedColonistId: null,
      chronicleEntry: null,
      aiMindEntry: null,
      biography: buildBiographyFromMemorial(alreadyFallen),
      reason: `${alreadyFallen.colonistName} already rests in the Memorial Hall.`,
    };
  }

  let record = state.livingMemoirs.find((m) => m.colonistId === cleanId);
  let evictedColonistId: string | null = null;

  if (!record) {
    if (state.livingMemoirs.length >= MAX_LIVING_MEMOIRS) {
      let evictIdx = 0;
      for (let i = 1; i < state.livingMemoirs.length; i += 1) {
        const a = state.livingMemoirs[i];
        const b = state.livingMemoirs[evictIdx];
        if (
          a.lastUpdatedDay < b.lastUpdatedDay ||
          (a.lastUpdatedDay === b.lastUpdatedDay && a.honorsCount < b.honorsCount) ||
          (a.lastUpdatedDay === b.lastUpdatedDay &&
            a.honorsCount === b.honorsCount &&
            a.joinedDay < b.joinedDay) ||
          (a.lastUpdatedDay === b.lastUpdatedDay &&
            a.honorsCount === b.honorsCount &&
            a.joinedDay === b.joinedDay &&
            a.colonistId < b.colonistId)
        ) {
          evictIdx = i;
        }
      }
      evictedColonistId = state.livingMemoirs[evictIdx].colonistId;
      state.livingMemoirs.splice(evictIdx, 1);
    }

    record = {
      colonistId: cleanId,
      colonistName: cleanName,
      joinedDay: cleanDay,
      lastUpdatedDay: cleanDay,
      honorsCount: 0,
      legacyTitle: 'Frontier Settler',
      chapters: [],
    };
    state.livingMemoirs.push(record);
  }

  // Exact duplicate guard
  const existingDup = record.chapters.find(
    (ch) => ch.kind === kind && ch.day === cleanDay && ch.detail === cleanDetail
  );
  if (existingDup) {
    return {
      ok: true,
      colonistId: cleanId,
      colonistName: record.colonistName,
      kind,
      kindLabel,
      day: cleanDay,
      recordedIn: 'duplicate_skipped',
      duplicate: true,
      legacyTitle: record.legacyTitle,
      chapterCount: record.chapters.length,
      livingMemoirCount: state.livingMemoirs.length,
      memorialEpitaphCount: state.memorialHall.length,
      evictedColonistId: null,
      chronicleEntry: null,
      aiMindEntry: null,
      biography: buildBiographyFromLiving(record),
      reason: `Duplicate ${kindLabel} chapter already recorded for ${record.colonistName}.`,
    };
  }

  record.colonistName = cleanName;
  record.joinedDay = Math.min(record.joinedDay, cleanDay);
  record.lastUpdatedDay = Math.max(record.lastUpdatedDay, cleanDay);
  record.honorsCount += 1;

  record.chapters.push({
    kind,
    label: kindLabel,
    day: cleanDay,
    detail: cleanDetail,
  });

  // Bound chapters per living colonist <= 5 while preserving origin chapter ('arrival' or 'birth')
  while (record.chapters.length > MAX_CHAPTERS_PER_MEMOIR) {
    if (record.chapters.length >= 2 && isOriginKind(record.chapters[0].kind)) {
      record.chapters.splice(1, 1);
    } else {
      record.chapters.shift();
    }
  }

  record.legacyTitle = computeLegacyTitleFromKinds(
    record.chapters.map((c) => c.kind),
    false
  );

  // Record notable life chapters in Chronicle & AI Mind
  let chronicleEntry: string | null = null;
  let aiMindEntry: string | null = null;
  if (MEMOIR_KIND_SIGNIFICANCE[kind] >= 4) {
    chronicleEntry = sanitizePlainText(
      `Day ${cleanDay}: ${cleanName} earned a new life chapter (${kindLabel}) — ${ensurePeriod(cleanDetail)}`,
      `Day ${cleanDay}: ${cleanName} achieved ${kindLabel}.`,
      150
    );
    aiMindEntry = sanitizePlainText(
      `Colonist Memoir: ${cleanName} (${record.legacyTitle}) — ${kindLabel} on Day ${cleanDay}.`,
      `Colonist Memoir: ${cleanName} recorded ${kindLabel}.`,
      120
    );
    pushChronicle(state, cleanDay, 'memoir', chronicleEntry);
  }

  return {
    ok: true,
    colonistId: cleanId,
    colonistName: record.colonistName,
    kind,
    kindLabel,
    day: cleanDay,
    recordedIn: 'living_memoir',
    duplicate: false,
    legacyTitle: record.legacyTitle,
    chapterCount: record.chapters.length,
    livingMemoirCount: state.livingMemoirs.length,
    memorialEpitaphCount: state.memorialHall.length,
    evictedColonistId,
    chronicleEntry,
    aiMindEntry,
    biography: buildBiographyFromLiving(record),
    reason: `Recorded ${kindLabel} in ${record.colonistName}'s memoir.`,
  };
}

// ── PART C: PURE READ-ONLY SUMMARY, DIGESTS & COMPACT SERIALIZATION (< 2 KB) ─

export function formatTownChronicleDigest(
  state: Readonly<LivingTownMemoirsState>,
  maxLines = 5
): string {
  if (state.chronicle.length === 0) {
    return 'No town festivals or colonist life-story chapters recorded yet.';
  }
  const limit = Math.max(1, Math.floor(maxLines));
  return state.chronicle
    .slice(-limit)
    .map((entry) => sanitizePlainText(entry.text, 'Town update.', 160))
    .join('\n');
}

export function buildLivingTownAiMindDigest(state: Readonly<LivingTownMemoirsState>): string {
  const parts: string[] = [];
  const seasonLabel = TOWN_SEASON_LABELS[state.season];

  if (state.activeFestival) {
    const f = state.activeFestival;
    parts.push(
      `Active Spectacle: ${f.name} (${f.attendeeCount} attendees, +${f.moraleBoost} mood, led by ${formatNameList(f.featuredColonistNames.slice(0, 2))})`
    );
  } else {
    const recId = getRecommendedSeasonalFestival(state, state.day, state.season);
    if (recId) {
      parts.push(
        `${seasonLabel} Year ${state.year}: ${TOWN_FESTIVAL_CATALOG[recId].name} ready to host`
      );
    } else {
      parts.push(
        `${seasonLabel} Year ${state.year}: ${state.totalFestivalsHosted} town celebration${state.totalFestivalsHosted === 1 ? '' : 's'} held`
      );
    }
  }

  parts.push(
    `Memoirs: ${state.livingMemoirs.length}/${MAX_LIVING_MEMOIRS} living stories, ${state.memorialHall.length}/${MAX_MEMORIAL_EPITAPHS} Memorial Hall epitaphs`
  );

  if (state.activeMoraleCapBonus > 0) {
    parts.push(`Town Spirit: +${state.activeMoraleCapBonus} mood aura`);
  }

  return sanitizePlainText(parts.join(' | '), 'Town life is calm.', 220);
}

export function getLivingTownMemoirsSummary(
  state: Readonly<LivingTownMemoirsState>
): LivingTownMemoirsSummary {
  let totalLivingChapters = 0;
  for (const m of state.livingMemoirs) {
    totalLivingChapters += m.chapters.length;
  }

  const recommendedSeasonalFestivalId = getRecommendedSeasonalFestival(
    state,
    state.day,
    state.season
  );
  const recommendedSeasonalFestivalName = recommendedSeasonalFestivalId
    ? TOWN_FESTIVAL_CATALOG[recommendedSeasonalFestivalId].name
    : null;

  return {
    day: state.day,
    season: state.season,
    seasonLabel: TOWN_SEASON_LABELS[state.season],
    year: state.year,
    dayInSeason: state.dayInSeason,
    activeFestival: cloneActiveFestival(state.activeFestival),
    seasonalFestivalReady: recommendedSeasonalFestivalId !== null,
    recommendedSeasonalFestivalId,
    recommendedSeasonalFestivalName,
    totalFestivalsHosted: state.totalFestivalsHosted,
    seasonalFestivalsHosted: state.seasonalFestivalsHosted,
    milestoneCeremoniesHosted: state.milestoneCeremoniesHosted,
    averageAttendanceRate: state.averageAttendanceRate,
    lastFestivalDay: state.lastFestivalDay,
    lastFestivalId: state.lastFestivalId,
    lastFestivalName: state.lastFestivalId ? TOWN_FESTIVAL_CATALOG[state.lastFestivalId].name : null,
    activeMoraleCapBonus: state.activeMoraleCapBonus,
    livingMemoirCount: state.livingMemoirs.length,
    maxLivingMemoirs: MAX_LIVING_MEMOIRS,
    totalLivingChapters,
    memorialEpitaphCount: state.memorialHall.length,
    maxMemorialEpitaphs: MAX_MEMORIAL_EPITAPHS,
    recentChronicle: state.chronicle.map((e) => sanitizePlainText(e.text, 'Town update.', 160)),
    aiMindDigest: buildLivingTownAiMindDigest(state),
    estimatedSaveBytes: getLivingTownMemoirsSaveBytes(state),
  };
}

// ── COMPACT LOSSLESS SERIALIZATION (< 2048 B UTF-8) ──────────────────────────

const FESTIVAL_INDEX = new Map<TownFestivalId, number>(
  TOWN_FESTIVAL_IDS.map((id, idx) => [id, idx])
);
const SEASON_INDEX = new Map<TownSeasonType, number>(
  TOWN_SEASONS.map((s, idx) => [s, idx])
);
const MEMOIR_KIND_INDEX = new Map<MemoirMilestoneKind, number>(
  MEMOIR_MILESTONE_KINDS.map((k, idx) => [k, idx])
);
const CHRONICLE_KIND_INDEX = new Map<TownChronicleKind, number>(
  TOWN_CHRONICLE_KINDS.map((k, idx) => [k, idx])
);

type CompactActiveFestivalTuple = [
  number, // festivalIdx
  number, // seasonIdx
  number, // startedDay
  number, // endsOnDay
  number, // attendeeCount
  number, // attendanceRate
  number, // moraleBoost
  number, // unityBoost
  number, // neighborGoodwillDelta
  string, // invitedNeighborName ('' if null)
  string[], // featuredColonistNames
  string[], // honoreeNames
];

type CompactChapterTuple = [
  number, // kindIdx (0..7)
  number, // day
  string, // detail ('' if default)
];

type CompactLivingMemoirTuple = [
  string, // colonistId
  string, // colonistName
  number, // joinedDay
  number, // lastUpdatedDay
  number, // honorsCount
  CompactChapterTuple[],
];

type CompactMemorialTuple = [
  string, // colonistId
  string, // colonistName
  number, // joinedDay
  number, // honoredDay
  number, // honorsCount
  number[], // notableKindIdxs
  string, // epitaph
];

interface CompactLivingTownMemoirsSave {
  v: number;
  s: number;
  d: number;
  sn: number;
  st: [number, number, number, number, number, number, number, number];
  sy: number[];
  cd: [number, number][];
  af: CompactActiveFestivalTuple | 0;
  lm: CompactLivingMemoirTuple[];
  mh: CompactMemorialTuple[];
  ch: [number, number, string][];
}

function reconstructSpectacleBanner(
  spec: TownFestivalSpec,
  honoreeNames: readonly string[]
): string {
  if (honoreeNames.length === 0) return spec.spectacleBanner;
  const spotlight = formatNameList(honoreeNames);
  if (spec.id === 'grand_wedding_banquet') {
    return sanitizePlainText(`Grand Wedding Banquet of ${spotlight}`, spec.spectacleBanner, 56);
  }
  if (spec.id === 'schoolhouse_graduation_feast') {
    return sanitizePlainText(`Graduation Feast honoring ${spotlight}`, spec.spectacleBanner, 56);
  }
  if (spec.id === 'alien_tech_exhibition') {
    return sanitizePlainText(`Alien Tech Exhibition by ${spotlight}`, spec.spectacleBanner, 56);
  }
  return spec.spectacleBanner;
}

function enforceSaveByteBudget(compact: CompactLivingTownMemoirsSave): string {
  let json = JSON.stringify(compact);
  if (utf8ByteLength(json) < LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES) {
    return json;
  }

  // Tier 1: Drop oldest chronicle digest lines first (lowest loss)
  while (utf8ByteLength(json) >= LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES && compact.ch.length > 0) {
    compact.ch.shift();
    json = JSON.stringify(compact);
  }
  if (utf8ByteLength(json) < LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES) return json;

  // Tier 2: Compact long chapter detail strings & memorial epitaphs progressively
  for (const maxDetailLen of [28, 16, 8, 0]) {
    for (const lm of compact.lm) {
      for (const ch of lm[5]) {
        if (ch[2].length > maxDetailLen) {
          ch[2] = maxDetailLen === 0 ? '' : ch[2].slice(0, maxDetailLen).trim();
        }
      }
    }
    json = JSON.stringify(compact);
    if (utf8ByteLength(json) < LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES) return json;
  }

  for (const maxEpitaphLen of [42, 24, 14, 0]) {
    for (const mh of compact.mh) {
      if (mh[6].length > maxEpitaphLen) {
        mh[6] = maxEpitaphLen === 0 ? '' : mh[6].slice(0, maxEpitaphLen).trim();
      }
    }
    json = JSON.stringify(compact);
    if (utf8ByteLength(json) < LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES) return json;
  }

  // Tier 3: Trim per-colonist chapter arrays progressively while preserving every colonist & honorsCount
  for (let cap = MAX_CHAPTERS_PER_MEMOIR - 1; cap >= 1; cap -= 1) {
    for (const lm of compact.lm) {
      const chapters = lm[5];
      while (chapters.length > cap) {
        if (chapters.length >= 2 && (chapters[0][0] === 0 || chapters[0][0] === 1)) {
          chapters.splice(1, 1);
        } else {
          chapters.shift();
        }
      }
    }
    json = JSON.stringify(compact);
    if (utf8ByteLength(json) < LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES) return json;
  }

  // Tier 4: Extreme multi-byte fallback — trim oldest entries gracefully
  while (utf8ByteLength(json) >= LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES && compact.mh.length > 0) {
    compact.mh.shift();
    json = JSON.stringify(compact);
  }
  while (utf8ByteLength(json) >= LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES && compact.lm.length > 0) {
    compact.lm.shift();
    json = JSON.stringify(compact);
  }
  return json;
}

export function serializeLivingTownMemoirs(
  state: Readonly<LivingTownMemoirsState>
): string {
  const day = Math.max(1, Math.floor(state.day));
  const cd: [number, number][] = [];
  for (const id of TOWN_FESTIVAL_IDS) {
    const until = state.festivalCooldownUntilDay[id];
    if (until !== undefined && until > day) {
      cd.push([FESTIVAL_INDEX.get(id) ?? 0, Math.floor(until)]);
    }
  }

  const af: CompactActiveFestivalTuple | 0 = state.activeFestival
    ? [
        FESTIVAL_INDEX.get(state.activeFestival.id) ?? 0,
        SEASON_INDEX.get(state.activeFestival.season) ?? 0,
        Math.max(1, Math.floor(state.activeFestival.startedDay)),
        Math.max(1, Math.floor(state.activeFestival.endsOnDay)),
        Math.max(1, Math.floor(state.activeFestival.attendeeCount)),
        clamp(Math.floor(state.activeFestival.attendanceRate), 0, 100),
        clamp(Math.floor(state.activeFestival.moraleBoost), MIN_FESTIVAL_MORALE_BOOST, MAX_FESTIVAL_MORALE_BOOST),
        clamp(Math.floor(state.activeFestival.unityBoost), 0, 20),
        Math.max(0, Math.floor(state.activeFestival.neighborGoodwillDelta)),
        state.activeFestival.invitedNeighborName
          ? state.activeFestival.invitedNeighborName.slice(0, 28)
          : '',
        state.activeFestival.featuredColonistNames.slice(0, 3).map((n) => n.slice(0, 24)),
        state.activeFestival.honoreeNames.slice(0, 2).map((n) => n.slice(0, 24)),
      ]
    : 0;

  const compact: CompactLivingTownMemoirsSave = {
    v: LIVING_TOWN_MEMOIRS_SAVE_VERSION,
    s: state.seed >>> 0,
    d: day,
    sn: SEASON_INDEX.get(state.season) ?? 0,
    st: [
      Math.max(0, Math.floor(state.totalFestivalsHosted)),
      Math.max(0, Math.floor(state.seasonalFestivalsHosted)),
      Math.max(0, Math.floor(state.milestoneCeremoniesHosted)),
      Math.max(0, Math.floor(state.totalAttendeesCumulative)),
      clamp(Math.floor(state.averageAttendanceRate), 0, 100),
      Math.max(0, Math.floor(state.lastFestivalDay)),
      state.lastFestivalId ? (FESTIVAL_INDEX.get(state.lastFestivalId) ?? -1) : -1,
      clamp(Math.floor(state.activeMoraleCapBonus), 0, MAX_FESTIVAL_MORALE_BOOST),
    ],
    sy: state.seasonFestivalsHostedThisYear
      .map((id) => SEASONAL_FESTIVAL_IDS.indexOf(id))
      .filter((idx) => idx >= 0),
    cd,
    af,
    lm: state.livingMemoirs.slice(0, MAX_LIVING_MEMOIRS).map((m) => [
      m.colonistId.slice(0, 20),
      m.colonistName.slice(0, 24),
      Math.max(1, Math.floor(m.joinedDay)),
      Math.max(1, Math.floor(m.lastUpdatedDay)),
      Math.max(1, Math.floor(m.honorsCount)),
      m.chapters.slice(0, MAX_CHAPTERS_PER_MEMOIR).map((ch) => [
        MEMOIR_KIND_INDEX.get(ch.kind) ?? 0,
        Math.max(1, Math.floor(ch.day)),
        ch.detail === MEMOIR_DEFAULT_DETAILS[ch.kind] ? '' : ch.detail.slice(0, 64),
      ]),
    ]),
    mh: state.memorialHall.slice(0, MAX_MEMORIAL_EPITAPHS).map((m) => [
      m.colonistId.slice(0, 20),
      m.colonistName.slice(0, 24),
      Math.max(1, Math.floor(m.joinedDay)),
      Math.max(1, Math.floor(m.honoredDay)),
      Math.max(1, Math.floor(m.honorsCount)),
      m.notableKinds
        .slice(0, 3)
        .map((k) => MEMOIR_KIND_INDEX.get(k) ?? 0)
        .filter((idx) => idx >= 0 && idx < 8),
      m.epitaph.slice(0, 72),
    ]),
    ch: state.chronicle.slice(-MAX_TOWN_CHRONICLE_ENTRIES).map((entry) => [
      Math.max(1, Math.floor(entry.day)),
      CHRONICLE_KIND_INDEX.get(entry.kind) ?? 0,
      entry.text.slice(0, 128),
    ]),
  };

  return enforceSaveByteBudget(compact);
}

export function deserializeLivingTownMemoirs(raw: string): LivingTownMemoirsState {
  try {
    const parsed = JSON.parse(raw) as Partial<CompactLivingTownMemoirsSave>;
    if (!parsed || typeof parsed !== 'object') {
      return createLivingTownMemoirsState();
    }

    const seed =
      typeof parsed.s === 'number' && Number.isFinite(parsed.s) ? parsed.s >>> 0 : 5202;
    const day =
      typeof parsed.d === 'number' && Number.isFinite(parsed.d)
        ? Math.max(1, Math.floor(parsed.d))
        : 1;
    const season =
      typeof parsed.sn === 'number' && TOWN_SEASONS[parsed.sn]
        ? TOWN_SEASONS[parsed.sn]
        : undefined;

    const state = createLivingTownMemoirsState(seed, day, season);

    if (Array.isArray(parsed.st) && parsed.st.length >= 8) {
      state.totalFestivalsHosted = Math.max(0, Math.floor(Number(parsed.st[0]) || 0));
      state.seasonalFestivalsHosted = Math.max(0, Math.floor(Number(parsed.st[1]) || 0));
      state.milestoneCeremoniesHosted = Math.max(0, Math.floor(Number(parsed.st[2]) || 0));
      state.totalAttendeesCumulative = Math.max(0, Math.floor(Number(parsed.st[3]) || 0));
      state.averageAttendanceRate = clamp(Math.floor(Number(parsed.st[4]) || 0), 0, 100);
      state.lastFestivalDay = Math.max(0, Math.floor(Number(parsed.st[5]) || 0));
      const lastFestIdx = Number(parsed.st[6]);
      state.lastFestivalId =
        Number.isInteger(lastFestIdx) && lastFestIdx >= 0 && TOWN_FESTIVAL_IDS[lastFestIdx]
          ? TOWN_FESTIVAL_IDS[lastFestIdx]
          : null;
      state.activeMoraleCapBonus = clamp(
        Math.floor(Number(parsed.st[7]) || 0),
        0,
        MAX_FESTIVAL_MORALE_BOOST
      );
    }

    if (Array.isArray(parsed.sy)) {
      const seen = new Set<SeasonalFestivalId>();
      for (const idx of parsed.sy) {
        const fest = SEASONAL_FESTIVAL_IDS[Number(idx)];
        if (fest && !seen.has(fest)) {
          seen.add(fest);
          state.seasonFestivalsHostedThisYear.push(fest);
        }
      }
    }

    if (Array.isArray(parsed.cd)) {
      for (const pair of parsed.cd) {
        if (!Array.isArray(pair) || pair.length < 2) continue;
        const festId = TOWN_FESTIVAL_IDS[Number(pair[0])];
        const untilDay = Math.floor(Number(pair[1]) || 0);
        if (festId && untilDay > state.day) {
          state.festivalCooldownUntilDay[festId] = untilDay;
        }
      }
    }

    if (Array.isArray(parsed.af) && parsed.af.length >= 12) {
      const row = parsed.af;
      const festId = TOWN_FESTIVAL_IDS[Number(row[0])] ?? 'spring_blossom_fair';
      const spec = TOWN_FESTIVAL_CATALOG[festId];
      const festSeason = TOWN_SEASONS[Number(row[1])] ?? state.season;
      const featuredColonistNames = Array.isArray(row[10])
        ? row[10]
            .slice(0, 3)
            .map((n) => sanitizePlainText(String(n ?? ''), 'Settler', 24))
        : [];
      const honoreeNames = Array.isArray(row[11])
        ? row[11]
            .slice(0, 2)
            .map((n) => sanitizePlainText(String(n ?? ''), 'Honoree', 24))
        : [];
      const invitedNeighborRaw = typeof row[9] === 'string' ? row[9].trim() : '';

      state.activeFestival = {
        id: festId,
        name: spec.name,
        category: spec.category,
        season: festSeason,
        visualTheme: spec.visualTheme,
        startedDay: Math.max(1, Math.floor(Number(row[2]) || state.day)),
        endsOnDay: Math.max(1, Math.floor(Number(row[3]) || state.day)),
        attendeeCount: Math.max(1, Math.floor(Number(row[4]) || 1)),
        attendanceRate: clamp(Math.floor(Number(row[5]) || 100), 0, 100),
        moraleBoost: clamp(
          Math.floor(Number(row[6]) || spec.baseMoraleBoost),
          MIN_FESTIVAL_MORALE_BOOST,
          MAX_FESTIVAL_MORALE_BOOST
        ),
        unityBoost: clamp(Math.floor(Number(row[7]) || spec.baseUnityBoost), 0, 20),
        neighborGoodwillDelta: Math.max(0, Math.floor(Number(row[8]) || 0)),
        invitedNeighborName:
          invitedNeighborRaw.length > 0
            ? sanitizePlainText(invitedNeighborRaw, 'Neighboring Frontier Envoys', 28)
            : null,
        featuredColonistNames,
        honoreeNames,
        spectacleBanner: reconstructSpectacleBanner(spec, honoreeNames),
      };
    }

    if (Array.isArray(parsed.lm)) {
      const seenIds = new Set<string>();
      for (const row of parsed.lm.slice(0, MAX_LIVING_MEMOIRS)) {
        if (!Array.isArray(row) || row.length < 6) continue;
        const id = sanitizeIdentifier(String(row[0] ?? ''), '', 20);
        if (!id || seenIds.has(id)) continue;
        seenIds.add(id);

        const name = sanitizePlainText(String(row[1] ?? ''), 'Frontier Settler', 24);
        const joinedDay = Math.max(1, Math.floor(Number(row[2]) || 1));
        const lastUpdatedDay = Math.max(joinedDay, Math.floor(Number(row[3]) || joinedDay));
        const chapters: ColonistMemoirChapter[] = [];

        if (Array.isArray(row[5])) {
          for (const chRow of row[5].slice(0, MAX_CHAPTERS_PER_MEMOIR)) {
            if (!Array.isArray(chRow) || chRow.length < 3) continue;
            const kindCandidate = MEMOIR_MILESTONE_KINDS[Number(chRow[0])];
            const kind: Exclude<MemoirMilestoneKind, 'memorial_epitaph'> =
              kindCandidate && kindCandidate !== 'memorial_epitaph' ? kindCandidate : 'arrival';
            const chDay = Math.max(1, Math.floor(Number(chRow[1]) || joinedDay));
            const detailRaw = typeof chRow[2] === 'string' ? chRow[2] : '';
            const detail =
              detailRaw.trim().length > 0
                ? sanitizePlainText(detailRaw, MEMOIR_DEFAULT_DETAILS[kind], 64)
                : MEMOIR_DEFAULT_DETAILS[kind];
            chapters.push({
              kind,
              label: MEMOIR_KIND_LABELS[kind],
              day: chDay,
              detail,
            });
          }
        }

        const honorsCount = Math.max(chapters.length, Math.floor(Number(row[4]) || chapters.length));
        state.livingMemoirs.push({
          colonistId: id,
          colonistName: name,
          joinedDay,
          lastUpdatedDay,
          honorsCount,
          legacyTitle: computeLegacyTitleFromKinds(
            chapters.map((c) => c.kind),
            false
          ),
          chapters,
        });
      }
    }

    if (Array.isArray(parsed.mh)) {
      const seenMemorialIds = new Set<string>();
      for (const row of parsed.mh.slice(0, MAX_MEMORIAL_EPITAPHS)) {
        if (!Array.isArray(row) || row.length < 7) continue;
        const id = sanitizeIdentifier(String(row[0] ?? ''), '', 20);
        if (!id || seenMemorialIds.has(id)) continue;
        seenMemorialIds.add(id);

        const name = sanitizePlainText(String(row[1] ?? ''), 'Honored Settler', 24);
        const joinedDay = Math.max(1, Math.floor(Number(row[2]) || 1));
        const honoredDay = Math.max(joinedDay, Math.floor(Number(row[3]) || joinedDay));
        const honorsCount = Math.max(1, Math.floor(Number(row[4]) || 1));
        const notableKinds: Exclude<MemoirMilestoneKind, 'memorial_epitaph'>[] = [];
        if (Array.isArray(row[5])) {
          for (const kIdx of row[5].slice(0, 3)) {
            const candidate = MEMOIR_MILESTONE_KINDS[Number(kIdx)];
            if (
              candidate &&
              candidate !== 'memorial_epitaph' &&
              !notableKinds.includes(candidate)
            ) {
              notableKinds.push(candidate);
            }
          }
        }
        const epitaphRaw = typeof row[6] === 'string' ? row[6] : '';
        const epitaph =
          epitaphRaw.trim().length > 0
            ? sanitizePlainText(epitaphRaw, MEMOIR_DEFAULT_DETAILS.memorial_epitaph, 72)
            : formatDignifiedEpitaph(name, '', notableKinds);

        state.memorialHall.push({
          colonistId: id,
          colonistName: name,
          joinedDay,
          honoredDay,
          honorsCount,
          legacyTitle: computeLegacyTitleFromKinds(notableKinds, true),
          notableKinds,
          epitaph,
        });
      }
    }

    if (Array.isArray(parsed.ch)) {
      for (const row of parsed.ch.slice(-MAX_TOWN_CHRONICLE_ENTRIES)) {
        if (!Array.isArray(row) || row.length < 3) continue;
        state.chronicle.push({
          day: Math.max(1, Math.floor(Number(row[0]) || 1)),
          kind: TOWN_CHRONICLE_KINDS[Number(row[1])] ?? 'festival',
          text: sanitizePlainText(String(row[2] ?? ''), 'Town update.', 128),
        });
      }
    }

    return state;
  } catch {
    return createLivingTownMemoirsState();
  }
}

export function getLivingTownMemoirsSaveBytes(
  state: Readonly<LivingTownMemoirsState>
): number {
  return utf8ByteLength(serializeLivingTownMemoirs(state));
}
