import { isAtCamp } from '../character/journey';
import { gatherIngredient, recipes, settleKitchen, type Dish } from '../recipes';
import { addPawnMemory, adjustRelation, getRelation, setSpeechBubble } from '../social/social';
import type { FactionId, GameState, Pawn, WeatherState } from '../types';

// ============================================================================
// Persistent State Types (1.6.0 P1 — RF-052, RF-053, RF-054, RF-055)
// ============================================================================

export type WeatherKind = WeatherState['type'];

// --- RF-052: Stopped Watch ---------------------------------------------------

export interface WeatherHistoryEntry {
  day: number;
  hour: number; // 0..23
  weather: WeatherKind;
  recordedAt: number;
  source: 'observed' | 'chronicle';
}

export interface StoppedWatchSiteCandidate {
  id: 'siteA' | 'siteB';
  nodeId?: string;
  name: string;
  x: number;
  y: number;
  expectedWeatherAtImpact: WeatherKind;
  terrainNote: string;
  clueDetail: string;
}

export type WatchLeadConfidence = 'high' | 'moderate' | 'uncertain';

export interface StoppedWatchEvaluation {
  confidence: WatchLeadConfidence;
  recommendedSiteId: 'siteA' | 'siteB' | null;
  matchedHistoryEntry?: WeatherHistoryEntry;
  hourOffset?: number;
  witnessAgreedWithHistory: boolean | null;
  siteAScore: number;
  siteBScore: number;
  missingEvidence: string[];
  explanation: string;
  reasons: string[];
}

export interface StoppedWatchCase {
  id: string;
  watchItemLabel: string;
  foundAt: { x: number; y: number };
  foundDay: number;
  finderId: string;
  finderName: string;
  stoppedDay: number;
  stoppedHour: number; // 0..23
  engraving?: string;
  witnessId?: string;
  witnessName?: string;
  witnessRecalledWeather?: WeatherKind;
  witnessNote?: string;
  siteA: StoppedWatchSiteCandidate;
  siteB: StoppedWatchSiteCandidate;
  evaluation?: StoppedWatchEvaluation;
  chosenSiteId?: 'siteA' | 'siteB';
  resolvedDay?: number;
  outcome?: string;
}

// --- RF-053: Soup from the Same Bush ----------------------------------------

export interface BushSightingRecord {
  x: number;
  y: number;
  seenById: string;
  seenDay: number;
}

export interface DeerTrailBerryLot {
  id: string;
  bushX: number;
  bushY: number;
  deerId?: string;
  petId?: string;
  harvesterId: string;
  harvesterName: string;
  harvestedDay: number;
  harvestedAt: number;
  deerTrailOrigin: true;
  amountHarvested: number;
  amountRemaining: number;
}

export interface ProvenanceCookedBatch {
  id: string;
  lotIds: string[];
  bushX: number;
  bushY: number;
  dish: Dish;
  cookId: string;
  cookName: string;
  cookedDay: number;
  cookedAt: number;
  deerTrailOrigin: true;
  servingsTotal: number;
  servingsRemaining: number;
  eatenByIds: string[];
  sharedMealDay?: number;
  namedRecipeId?: string;
}

export interface SharedRecipeReunionEntry {
  day: number;
  at: number;
  participantIds: string[];
  moodDelta: number;
  opinionDelta: number;
  line: string;
}

export interface SharedNamedRecipe {
  id: string;
  name: string;
  baseDish: Dish;
  deerTrailOrigin: true;
  bushX: number;
  bushY: number;
  cookId: string;
  cookName: string;
  coEaterIds: string[];
  coEaterNames: string[];
  createdDay: number;
  createdAt: number;
  recallCount: number;
  lastRecalledDay?: number;
  lastRecalledAt?: number;
  reunionLog: SharedRecipeReunionEntry[];
}

export interface BerryProvenanceState {
  seenBushTiles: BushSightingRecord[];
  lots: DeerTrailBerryLot[];
  cookedBatches: ProvenanceCookedBatch[];
  namedRecipes: SharedNamedRecipe[];
}

// --- RF-054: House That Turned Us Away --------------------------------------

export type RejectionPartialAid =
  | 'none'
  | 'bandage'
  | 'directions'
  | 'rations'
  | 'bandage_and_directions';

export type TravelerFateStatus = 'alive' | 'dead' | 'joined_settlement';

export interface RejectedTravelerRecord {
  id: string;
  pawnId?: string;
  name: string;
  originFactionId?: FactionId;
  trait: string;
  backstory?: string;
  rejectedDay: number;
  rejectedAt: number;
  rejectionReason: string;
  partialAid: RejectionPartialAid;
  aidDetail: string;
  aidResourceCost: Partial<Record<'medicine' | 'meal' | 'silver', number>>;
  status: TravelerFateStatus;
  diedDay?: number;
  causeOfDeath?: string;
  settledAtName?: string;
  settledFactionId?: FactionId;
  encounterCount: number;
  lastEncounterDay?: number;
}

export interface ReturningTravelerEncounter {
  travelerId: string;
  travelerName: string;
  role: 'settlement_representative' | 'caravan_trader';
  settlementName: string;
  factionId?: FactionId;
  priorPartialAid: RejectionPartialAid;
  relationDelta: number;
  /** Buy price multiplier (< 1 = discount, > 1 = surcharge). */
  buyPriceMultiplier: number;
  /** Sell price multiplier (> 1 = better payout, < 1 = worse payout). */
  sellPriceMultiplier: number;
  dialogueLine: string;
  memoryReference: string;
}

// --- RF-055: Rex Waits for the Wrong Person ---------------------------------

export type RexCareAction =
  | 'feed'
  | 'play'
  | 'brush'
  | 'shelter_together'
  | 'tend_paw'
  | 'walk_watch';

export interface RexCaregiverRecord {
  caregiverId: string;
  caregiverName: string;
  carePoints: number;
  actionsCount: number;
  lastAction: RexCareAction;
  lastCareDay: number;
  lastCareAt: number;
  secondaryBondWeight: number; // 0..100
}

export interface RexHomecomingDecision {
  day: number;
  at: number;
  returningOwnerId: string;
  returningOwnerName: string;
  ownerDaysAway: number;
  approachedFirstId: string;
  approachedFirstName: string;
  approachedRole: 'original_owner' | 'secondary_caregiver';
  originalOwnerWeight: number;
  secondaryCaregiverId: string | null;
  secondaryCaregiverName: string | null;
  secondaryCaregiverWeight: number;
  originalBondPreserved: true;
  explanation: string;
  profileReasons: string[];
}

export interface RexAttachmentState {
  petId: string;
  petName: string;
  originalOwnerId: string;
  originalOwnerName: string;
  originalOwnerBondWeight: number; // 0..100, never erased
  ownerAwaySinceDay: number | null;
  ownerAwayDaysAccumulated: number;
  secondaryAttachmentId: string | null;
  secondaryAttachmentName: string | null;
  caregivers: Record<string, RexCaregiverRecord>;
  lastHomecoming?: RexHomecomingDecision;
  profileReasons: string[];
}

export interface RexProfileExplanation {
  petId: string;
  petName: string;
  originalOwner: {
    id: string;
    name: string;
    bondWeight: number;
    preserved: true;
    currentlyAway: boolean;
    daysAwayAccumulated: number;
  };
  secondaryCaregiver: {
    id: string;
    name: string;
    carePoints: number;
    actionsCount: number;
    bondWeight: number;
  } | null;
  predictedFirstApproachId: string;
  predictedFirstApproachName: string;
  predictedRole: 'original_owner' | 'secondary_caregiver';
  lastHomecoming?: RexHomecomingDecision;
  reasons: string[];
}

// --- Top-Level Container -----------------------------------------------------

export interface SignatureStories16State {
  version: 1;
  serial: number;
  weatherHistory: WeatherHistoryEntry[];
  stoppedWatch: StoppedWatchCase | null;
  berryProvenance: BerryProvenanceState;
  rejectedTravelers: RejectedTravelerRecord[];
  rexAttachment: RexAttachmentState | null;
}

type GameStateWithSignatureStories16 = GameState & {
  signatureStories16?: SignatureStories16State;
};

// ============================================================================
// Constants & Internal Helpers
// ============================================================================

const MAX_WEATHER_HISTORY = 240;
const WEATHER_KINDS = new Set<WeatherKind>([
  'clear',
  'rain',
  'eclipse',
  'heatwave',
  'cold_snap',
  'solar_flare',
]);

const REX_CARE_POINTS: Record<RexCareAction, number> = {
  feed: 8,
  play: 7,
  brush: 5,
  shelter_together: 9,
  tend_paw: 12,
  walk_watch: 6,
};

const REX_SECONDARY_CARE_THRESHOLD = 20;
const REX_SECONDARY_MIN_DAYS_AWAY = 2;

const TRAVELER_AID_MODIFIERS: Record<
  RejectionPartialAid,
  {
    relationDelta: number;
    buyPriceMultiplier: number;
    sellPriceMultiplier: number;
    aidDetail: string;
  }
> = {
  none: {
    relationDelta: -14,
    buyPriceMultiplier: 1.25,
    sellPriceMultiplier: 0.85,
    aidDetail: 'Turned away empty-handed at the gate.',
  },
  directions: {
    relationDelta: -4,
    buyPriceMultiplier: 1.05,
    sellPriceMultiplier: 0.98,
    aidDetail: 'Given safe road directions before being turned away.',
  },
  rations: {
    relationDelta: 4,
    buyPriceMultiplier: 0.93,
    sellPriceMultiplier: 1.05,
    aidDetail: 'Handed trail rations at the gate despite no room inside.',
  },
  bandage: {
    relationDelta: 6,
    buyPriceMultiplier: 0.9,
    sellPriceMultiplier: 1.08,
    aidDetail: 'Wounds bandaged with colony medicine before departing.',
  },
  bandage_and_directions: {
    relationDelta: 12,
    buyPriceMultiplier: 0.82,
    sellPriceMultiplier: 1.14,
    aidDetail: 'Bandaged and given safe directions to the nearest shelter.',
  },
};

function emptySignatureStories16State(): SignatureStories16State {
  return {
    version: 1,
    serial: 0,
    weatherHistory: [],
    stoppedWatch: null,
    berryProvenance: {
      seenBushTiles: [],
      lots: [],
      cookedBatches: [],
      namedRecipes: [],
    },
    rejectedTravelers: [],
    rexAttachment: null,
  };
}

function nextId(stories: SignatureStories16State, prefix: string): string {
  stories.serial += 1;
  return `${prefix}_${stories.serial}`;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function normalizeHour(hour: number): number {
  if (!Number.isFinite(hour)) return 0;
  return ((Math.floor(hour) % 24) + 24) % 24;
}

function formatHour(hour: number): string {
  return `${String(normalizeHour(hour)).padStart(2, '0')}:00`;
}

function formatWeatherLabel(weather: WeatherKind): string {
  switch (weather) {
    case 'clear':
      return 'clear skies';
    case 'rain':
      return 'rain';
    case 'eclipse':
      return 'an eclipse';
    case 'heatwave':
      return 'a heatwave';
    case 'cold_snap':
      return 'a cold snap';
    case 'solar_flare':
      return 'a solar flare';
  }
}

function findPawn(state: GameState, id?: string | null): Pawn | undefined {
  return id ? state.pawns.find((p) => p.id === id) : undefined;
}

function isLivingAtCamp(pawn: Pawn | undefined): pawn is Pawn {
  return Boolean(pawn && !pawn.dead && isAtCamp(pawn));
}

function upsertThought(
  pawn: Pawn,
  id: string,
  label: string,
  moodDelta: number,
  durationSec: number,
  now: number
): void {
  const existing = pawn.thoughts.find((t) => t.id === id);
  if (existing) {
    existing.label = label;
    existing.moodDelta = moodDelta;
    existing.expiresAt = now + durationSec;
  } else {
    pawn.thoughts.push({ id, label, moodDelta, expiresAt: now + durationSec });
  }
}

function isValidWeather(w: unknown): w is WeatherKind {
  return typeof w === 'string' && WEATHER_KINDS.has(w as WeatherKind);
}

function isValidSignatureStories16State(candidate: unknown): candidate is SignatureStories16State {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return false;
  const c = candidate as Partial<SignatureStories16State>;
  if (c.version !== 1) return false;
  if (!Number.isSafeInteger(c.serial) || (c.serial ?? -1) < 0) return false;
  if (!Array.isArray(c.weatherHistory)) return false;
  if (!Array.isArray(c.rejectedTravelers)) return false;
  if (!c.berryProvenance || typeof c.berryProvenance !== 'object' || Array.isArray(c.berryProvenance)) {
    return false;
  }
  const bp = c.berryProvenance as Partial<BerryProvenanceState>;
  if (
    !Array.isArray(bp.seenBushTiles) ||
    !Array.isArray(bp.lots) ||
    !Array.isArray(bp.cookedBatches) ||
    !Array.isArray(bp.namedRecipes)
  ) {
    return false;
  }
  for (const w of c.weatherHistory) {
    if (
      !w ||
      typeof w !== 'object' ||
      !Number.isFinite(w.day) ||
      !Number.isFinite(w.hour) ||
      !isValidWeather(w.weather)
    ) {
      return false;
    }
  }
  if (c.stoppedWatch !== null && c.stoppedWatch !== undefined) {
    const sw = c.stoppedWatch as Partial<StoppedWatchCase>;
    if (
      typeof sw !== 'object' ||
      typeof sw.id !== 'string' ||
      !Number.isFinite(sw.stoppedDay) ||
      !Number.isFinite(sw.stoppedHour) ||
      !sw.siteA ||
      !sw.siteB
    ) {
      return false;
    }
  }
  for (const t of c.rejectedTravelers) {
    if (
      !t ||
      typeof t !== 'object' ||
      typeof t.id !== 'string' ||
      typeof t.name !== 'string' ||
      !Number.isFinite(t.rejectedDay) ||
      (t.status !== 'alive' && t.status !== 'dead' && t.status !== 'joined_settlement')
    ) {
      return false;
    }
  }
  if (c.rexAttachment !== null && c.rexAttachment !== undefined) {
    const ra = c.rexAttachment as Partial<RexAttachmentState>;
    if (
      typeof ra !== 'object' ||
      typeof ra.petId !== 'string' ||
      typeof ra.originalOwnerId !== 'string' ||
      !Number.isFinite(ra.originalOwnerBondWeight) ||
      !ra.caregivers ||
      typeof ra.caregivers !== 'object' ||
      Array.isArray(ra.caregivers) ||
      !Array.isArray(ra.profileReasons)
    ) {
      return false;
    }
  }
  return true;
}

// ============================================================================
// State Access & Save/Reload Serialization Helpers
// ============================================================================

/**
 * Returns the persistent SignatureStories16State attached to `state`.
 * Top-level keys on GameState are preserved across storage.ts save/export/import/load.
 */
export function getSignatureStories16State(state: GameState): SignatureStories16State {
  const s = state as GameStateWithSignatureStories16;
  if (isValidSignatureStories16State(s.signatureStories16)) {
    return s.signatureStories16;
  }
  const created = emptySignatureStories16State();
  s.signatureStories16 = created;
  return created;
}

export function serializeSignatureStories16State(stories: SignatureStories16State): string {
  return JSON.stringify(stories);
}

export function deserializeSignatureStories16State(raw: string): SignatureStories16State | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isValidSignatureStories16State(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function restoreSignatureStories16State(state: GameState, raw: string): boolean {
  const parsed = deserializeSignatureStories16State(raw);
  if (!parsed) return false;
  (state as GameStateWithSignatureStories16).signatureStories16 = parsed;
  return true;
}

// ============================================================================
// 1. RF-052 — Stopped Watch (Crash-Site Watch + Witness + Colony Weather Log)
// ============================================================================

export function recordWeatherObservation(
  state: GameState,
  override?: {
    day?: number;
    hour?: number;
    weather?: WeatherKind;
    source?: 'observed' | 'chronicle';
  }
): WeatherHistoryEntry {
  const stories = getSignatureStories16State(state);
  const day = Math.max(1, Math.floor(override?.day ?? state.day));
  const hour = normalizeHour(override?.hour ?? state.hour);
  const weather = override?.weather ?? state.weather.type;
  const source = override?.source ?? 'observed';

  const existing = stories.weatherHistory.find((e) => e.day === day && e.hour === hour);
  if (existing) {
    existing.weather = weather;
    existing.recordedAt = state.gameTime;
    existing.source = source;
    return existing;
  }

  const entry: WeatherHistoryEntry = {
    day,
    hour,
    weather,
    recordedAt: state.gameTime,
    source,
  };
  stories.weatherHistory.push(entry);
  stories.weatherHistory.sort((a, b) => (a.day !== b.day ? a.day - b.day : a.hour - b.hour));
  if (stories.weatherHistory.length > MAX_WEATHER_HISTORY) {
    stories.weatherHistory.splice(0, stories.weatherHistory.length - MAX_WEATHER_HISTORY);
  }
  return entry;
}

export function lookupWeatherHistory(
  state: GameState,
  day: number,
  hour: number,
  hourTolerance = 1
): { entry: WeatherHistoryEntry; hourOffset: number } | null {
  const stories = getSignatureStories16State(state);
  const targetDay = Math.max(1, Math.floor(day));
  const targetHour = normalizeHour(hour);
  const exact = stories.weatherHistory.find((e) => e.day === targetDay && e.hour === targetHour);
  if (exact) return { entry: exact, hourOffset: 0 };

  if (hourTolerance <= 0) return null;
  let best: { entry: WeatherHistoryEntry; hourOffset: number } | null = null;
  for (const e of stories.weatherHistory) {
    if (e.day !== targetDay) continue;
    const diff = Math.abs(e.hour - targetHour);
    if (diff <= hourTolerance && (!best || diff < best.hourOffset)) {
      best = { entry: e, hourOffset: diff };
    }
  }
  return best;
}

export function discoverStoppedWatch(
  state: GameState,
  params: {
    finderId: string;
    stoppedDay: number;
    stoppedHour: number;
    foundAt: { x: number; y: number };
    siteA: Omit<StoppedWatchSiteCandidate, 'id'>;
    siteB: Omit<StoppedWatchSiteCandidate, 'id'>;
    watchItemLabel?: string;
    engraving?: string;
  }
): StoppedWatchCase | null {
  const finder = findPawn(state, params.finderId);
  if (!finder || finder.dead) return null;

  const stories = getSignatureStories16State(state);
  const stoppedDay = Math.max(1, Math.floor(params.stoppedDay));
  const stoppedHour = normalizeHour(params.stoppedHour);

  const watchCase: StoppedWatchCase = {
    id: nextId(stories, 'watch'),
    watchItemLabel: params.watchItemLabel?.trim() || 'Cracked Crash-Site Wristwatch',
    foundAt: { x: Math.floor(params.foundAt.x), y: Math.floor(params.foundAt.y) },
    foundDay: state.day,
    finderId: finder.id,
    finderName: finder.name,
    stoppedDay,
    stoppedHour,
    ...(params.engraving ? { engraving: params.engraving } : {}),
    siteA: { ...params.siteA, id: 'siteA' },
    siteB: { ...params.siteB, id: 'siteB' },
  };
  stories.stoppedWatch = watchCase;
  watchCase.evaluation = evaluateStoppedWatchLeads(state) ?? undefined;

  addPawnMemory(state, finder, {
    kind: 'expedition',
    eventId: `${watchCase.id}_found`,
    place: 'Crash site',
    moodDelta: 1,
    summary: `Found a stopped watch frozen at Day ${stoppedDay}, ${formatHour(stoppedHour)}.`,
  });

  return watchCase;
}

export function recordWatchWitnessMemory(
  state: GameState,
  witnessId: string,
  recalledWeather: WeatherKind,
  note?: string
): StoppedWatchCase | null {
  const stories = getSignatureStories16State(state);
  const watchCase = stories.stoppedWatch;
  if (!watchCase) return null;

  const witness = findPawn(state, witnessId);
  if (!witness || witness.dead) return null;

  watchCase.witnessId = witness.id;
  watchCase.witnessName = witness.name;
  watchCase.witnessRecalledWeather = recalledWeather;
  watchCase.witnessNote =
    note?.trim() ||
    `${witness.name} remembers ${formatWeatherLabel(recalledWeather)} around Day ${watchCase.stoppedDay}, ${formatHour(watchCase.stoppedHour)}.`;

  watchCase.evaluation = evaluateStoppedWatchLeads(state) ?? undefined;

  addPawnMemory(state, witness, {
    kind: 'chat',
    eventId: `${watchCase.id}_witness_${witness.id}`,
    otherId: watchCase.finderId,
    otherName: watchCase.finderName,
    moodDelta: 1,
    summary: `Shared what the weather was like when the crash-site watch stopped (${formatWeatherLabel(recalledWeather)}).`,
  });

  return watchCase;
}

export function evaluateStoppedWatchLeads(
  state: GameState,
  options?: { hourTolerance?: number }
): StoppedWatchEvaluation | null {
  const stories = getSignatureStories16State(state);
  const watchCase = stories.stoppedWatch;
  if (!watchCase) return null;

  const tolerance = options?.hourTolerance ?? 1;
  const historyMatch = lookupWeatherHistory(
    state,
    watchCase.stoppedDay,
    watchCase.stoppedHour,
    tolerance
  );

  const missingEvidence: string[] = [];
  const reasons: string[] = [];

  if (!historyMatch) {
    missingEvidence.push(
      `Colony weather log has no record for Day ${watchCase.stoppedDay}, ${formatHour(watchCase.stoppedHour)}.`
    );
  } else if (historyMatch.hourOffset === 0) {
    reasons.push(
      `Colony weather log recorded ${formatWeatherLabel(historyMatch.entry.weather)} on Day ${historyMatch.entry.day} at ${formatHour(historyMatch.entry.hour)}.`
    );
  } else {
    reasons.push(
      `Closest colony weather entry is Day ${historyMatch.entry.day} at ${formatHour(historyMatch.entry.hour)} (${historyMatch.hourOffset}h offset): ${formatWeatherLabel(historyMatch.entry.weather)}.`
    );
  }

  if (!watchCase.witnessId || !watchCase.witnessRecalledWeather) {
    missingEvidence.push('No camp witness has recalled the weather at the watch stop time yet.');
  } else {
    reasons.push(
      `${watchCase.witnessName ?? 'A witness'} recalled ${formatWeatherLabel(watchCase.witnessRecalledWeather)} at that hour.`
    );
  }

  // Strict honesty: missing/incomplete weather history ALWAYS stays uncertain (never fake certainty).
  if (!historyMatch) {
    const evalResult: StoppedWatchEvaluation = {
      confidence: 'uncertain',
      recommendedSiteId: null,
      witnessAgreedWithHistory: null,
      siteAScore: 0,
      siteBScore: 0,
      missingEvidence,
      explanation:
        'Weather history for the stopped hour is missing, so neither search site can be confirmed with certainty.',
      reasons: [
        ...reasons,
        'Without a colony weather record for that hour, both candidate sites remain unverified.',
      ],
    };
    watchCase.evaluation = evalResult;
    return evalResult;
  }

  // Missing witness recollection also preserves uncertainty rather than overstating confidence.
  if (!watchCase.witnessRecalledWeather) {
    const siteAMatch = watchCase.siteA.expectedWeatherAtImpact === historyMatch.entry.weather ? 1 : 0;
    const siteBMatch = watchCase.siteB.expectedWeatherAtImpact === historyMatch.entry.weather ? 1 : 0;
    const evalResult: StoppedWatchEvaluation = {
      confidence: 'uncertain',
      recommendedSiteId: null,
      matchedHistoryEntry: historyMatch.entry,
      hourOffset: historyMatch.hourOffset,
      witnessAgreedWithHistory: null,
      siteAScore: siteAMatch,
      siteBScore: siteBMatch,
      missingEvidence,
      explanation:
        'A weather log entry exists, but no camp witness has corroborated it yet; certainty remains incomplete.',
      reasons,
    };
    watchCase.evaluation = evalResult;
    return evalResult;
  }

  // Both weather history and witness testimony exist: check corroboration.
  const witnessAgreed = watchCase.witnessRecalledWeather === historyMatch.entry.weather;
  if (!witnessAgreed) {
    const evalResult: StoppedWatchEvaluation = {
      confidence: 'uncertain',
      recommendedSiteId: null,
      matchedHistoryEntry: historyMatch.entry,
      hourOffset: historyMatch.hourOffset,
      witnessAgreedWithHistory: false,
      siteAScore: watchCase.siteA.expectedWeatherAtImpact === historyMatch.entry.weather ? 1 : 0,
      siteBScore: watchCase.siteB.expectedWeatherAtImpact === historyMatch.entry.weather ? 1 : 0,
      missingEvidence: [
        `Witness memory (${formatWeatherLabel(watchCase.witnessRecalledWeather)}) conflicts with colony weather log (${formatWeatherLabel(historyMatch.entry.weather)}).`,
      ],
      explanation:
        'Witness memory contradicts the colony weather record, leaving both search sites uncertain.',
      reasons: [
        ...reasons,
        'Contradictory testimony prevents ruling out either search site safely.',
      ],
    };
    watchCase.evaluation = evalResult;
    return evalResult;
  }

  // Corroborated weather: score siteA vs siteB.
  const corroborated = historyMatch.entry.weather;
  const siteAScore = watchCase.siteA.expectedWeatherAtImpact === corroborated ? 2 : 0;
  const siteBScore = watchCase.siteB.expectedWeatherAtImpact === corroborated ? 2 : 0;

  if (siteAScore === siteBScore) {
    const note =
      siteAScore === 0
        ? `Neither ${watchCase.siteA.name} nor ${watchCase.siteB.name} matches the corroborated weather (${formatWeatherLabel(corroborated)}).`
        : `Both ${watchCase.siteA.name} and ${watchCase.siteB.name} match ${formatWeatherLabel(corroborated)}, so the watch alone cannot separate them.`;
    const evalResult: StoppedWatchEvaluation = {
      confidence: 'uncertain',
      recommendedSiteId: null,
      matchedHistoryEntry: historyMatch.entry,
      hourOffset: historyMatch.hourOffset,
      witnessAgreedWithHistory: true,
      siteAScore,
      siteBScore,
      missingEvidence: [note],
      explanation: note,
      reasons: [...reasons, note],
    };
    watchCase.evaluation = evalResult;
    return evalResult;
  }

  const recommendedSiteId: 'siteA' | 'siteB' = siteAScore > siteBScore ? 'siteA' : 'siteB';
  const chosenSite = recommendedSiteId === 'siteA' ? watchCase.siteA : watchCase.siteB;
  const otherSite = recommendedSiteId === 'siteA' ? watchCase.siteB : watchCase.siteA;
  const confidence: WatchLeadConfidence = historyMatch.hourOffset === 0 ? 'high' : 'moderate';

  const evalResult: StoppedWatchEvaluation = {
    confidence,
    recommendedSiteId,
    matchedHistoryEntry: historyMatch.entry,
    hourOffset: historyMatch.hourOffset,
    witnessAgreedWithHistory: true,
    siteAScore,
    siteBScore,
    missingEvidence: [],
    explanation: `${chosenSite.name} matches the corroborated ${formatWeatherLabel(corroborated)} at Day ${watchCase.stoppedDay}, ${formatHour(watchCase.stoppedHour)}, ruling out ${otherSite.name}.`,
    reasons: [
      ...reasons,
      `${chosenSite.name} expects ${formatWeatherLabel(chosenSite.expectedWeatherAtImpact)} (match).`,
      `${otherSite.name} expects ${formatWeatherLabel(otherSite.expectedWeatherAtImpact)} (mismatch).`,
    ],
  };
  watchCase.evaluation = evalResult;
  return evalResult;
}

export function chooseStoppedWatchSite(
  state: GameState,
  siteId: 'siteA' | 'siteB'
): {
  ok: boolean;
  matchedRecommendation: boolean;
  confidenceAtChoice: WatchLeadConfidence;
  summary: string;
} {
  const stories = getSignatureStories16State(state);
  const watchCase = stories.stoppedWatch;
  if (!watchCase) {
    return {
      ok: false,
      matchedRecommendation: false,
      confidenceAtChoice: 'uncertain',
      summary: 'No stopped-watch lead is active.',
    };
  }

  const evaluation = evaluateStoppedWatchLeads(state)!;
  const site = siteId === 'siteA' ? watchCase.siteA : watchCase.siteB;
  const matched = evaluation.recommendedSiteId !== null && evaluation.recommendedSiteId === siteId;

  watchCase.chosenSiteId = siteId;
  watchCase.resolvedDay = state.day;
  watchCase.outcome =
    evaluation.confidence === 'uncertain'
      ? `Searched ${site.name} under uncertain weather records.`
      : matched
        ? `Followed corroborated watch clue to ${site.name} (${evaluation.confidence} confidence).`
        : `Searched ${site.name} despite evidence favoring ${evaluation.recommendedSiteId === 'siteA' ? watchCase.siteA.name : watchCase.siteB.name}.`;

  const finder = findPawn(state, watchCase.finderId);
  if (finder && !finder.dead) {
    addPawnMemory(state, finder, {
      kind: 'expedition',
      eventId: `${watchCase.id}_choice_${siteId}`,
      place: site.name,
      moodDelta: matched ? 3 : 0,
      summary: watchCase.outcome,
    });
  }

  return {
    ok: true,
    matchedRecommendation: matched,
    confidenceAtChoice: evaluation.confidence,
    summary: watchCase.outcome,
  };
}

// ============================================================================
// 2. RF-053 — Soup from the Same Bush (Deer-Shelter Berry Provenance -> Recipe)
// ============================================================================

/**
 * Merely seeing the deer-shelter berry bush grants ZERO provenance lot,
 * ZERO mood/bond bonus, and ZERO free berries.
 */
export function observeDeerShelterBush(
  state: GameState,
  observerId: string,
  x: number,
  y: number
): { trackedLotCreated: false; bonusGranted: 0; note: string } {
  const stories = getSignatureStories16State(state);
  const bx = Math.floor(x);
  const by = Math.floor(y);
  const already = stories.berryProvenance.seenBushTiles.some(
    (s) => s.x === bx && s.y === by && s.seenById === observerId
  );
  if (!already) {
    stories.berryProvenance.seenBushTiles.push({
      x: bx,
      y: by,
      seenById: observerId,
      seenDay: state.day,
    });
  }
  return {
    trackedLotCreated: false,
    bonusGranted: 0,
    note: 'Spotted the berry bush only. Berries must be genuinely harvested before provenance is tracked.',
  };
}

export function isDeerShelterBushTile(state: GameState, x: number, y: number): boolean {
  const ds = state.deerShelter;
  return Boolean(
    ds &&
      ds.stage === 'found' &&
      Math.floor(ds.targetX) === Math.floor(x) &&
      Math.floor(ds.targetY) === Math.floor(y)
  );
}

/**
 * Harvests berries from a real `berry_bush` tile. Only tags `deerTrailOrigin: true`
 * when harvested from the verified deer-shelter bush (`deerShelter.stage === 'found'`).
 */
export function harvestDeerTrailBerries(
  state: GameState,
  harvesterId: string,
  x: number,
  y: number,
  amount = 4
): {
  ok: boolean;
  deerTrailOrigin: boolean;
  lot?: DeerTrailBerryLot;
  reason: string;
} {
  const harvester = findPawn(state, harvesterId);
  if (!isLivingAtCamp(harvester) || harvester.faction !== 'colony') {
    return {
      ok: false,
      deerTrailOrigin: false,
      reason: 'Harvester must be a living colonist at camp.',
    };
  }
  const bx = Math.floor(x);
  const by = Math.floor(y);
  const tile = state.tiles[by]?.[bx];
  if (!tile || tile.natural !== 'berry_bush') {
    return {
      ok: false,
      deerTrailOrigin: false,
      reason: 'Target tile does not contain a berry bush.',
    };
  }
  const qty = Math.max(1, Math.floor(amount));
  tile.cropGrowth = 0;
  gatherIngredient(state, 'berries', qty);
  if (harvester.lifeStats) {
    harvester.lifeStats.cropsHarvested += 1;
  }

  if (!isDeerShelterBushTile(state, bx, by)) {
    return {
      ok: true,
      deerTrailOrigin: false,
      reason: 'Harvested ordinary wild berries without deer-trail provenance.',
    };
  }

  const stories = getSignatureStories16State(state);
  const ds = state.deerShelter!;
  const lot: DeerTrailBerryLot = {
    id: nextId(stories, 'berry_lot'),
    bushX: bx,
    bushY: by,
    deerId: ds.deerId,
    petId: ds.petId,
    harvesterId: harvester.id,
    harvesterName: harvester.name,
    harvestedDay: state.day,
    harvestedAt: state.gameTime,
    deerTrailOrigin: true,
    amountHarvested: qty,
    amountRemaining: qty,
  };
  stories.berryProvenance.lots.push(lot);

  return {
    ok: true,
    deerTrailOrigin: true,
    lot,
    reason: `${harvester.name} harvested ${qty} deer-trail berries from (${bx}, ${by}).`,
  };
}

export function getRemainingDeerTrailBerries(state: GameState): number {
  const stories = getSignatureStories16State(state);
  return stories.berryProvenance.lots.reduce(
    (sum, lot) => sum + Math.max(0, lot.amountRemaining),
    0
  );
}

/**
 * Cooks a dish using strictly harvested `deerTrailOrigin` berries.
 * Refuses to forge provenance when no tracked berries remain.
 */
export function cookWithTrackedBerries(
  state: GameState,
  cookId: string,
  dish: Dish = 'soup',
  berriesToUse = 2
): {
  ok: boolean;
  usedDeerTrailOrigin: boolean;
  batch?: ProvenanceCookedBatch;
  reason: string;
} {
  const cook = findPawn(state, cookId);
  if (!isLivingAtCamp(cook) || cook.faction !== 'colony') {
    return {
      ok: false,
      usedDeerTrailOrigin: false,
      reason: 'Cook must be a living colonist at camp.',
    };
  }
  const needed = Math.max(1, Math.floor(berriesToUse));
  const stories = getSignatureStories16State(state);
  const availableTracked = getRemainingDeerTrailBerries(state);
  if (availableTracked < needed) {
    return {
      ok: false,
      usedDeerTrailOrigin: false,
      reason: 'Not enough harvested deer-trail berries in storage.',
    };
  }
  if (state.resources.raw_food < needed) {
    return {
      ok: false,
      usedDeerTrailOrigin: false,
      reason: 'Colony raw food stock is insufficient to cook the tracked berries.',
    };
  }

  let remainingToTake = needed;
  const usedLotIds: string[] = [];
  let bushX = 0;
  let bushY = 0;

  for (const lot of stories.berryProvenance.lots) {
    if (lot.amountRemaining <= 0) continue;
    const take = Math.min(lot.amountRemaining, remainingToTake);
    lot.amountRemaining -= take;
    remainingToTake -= take;
    usedLotIds.push(lot.id);
    if (usedLotIds.length === 1) {
      bushX = lot.bushX;
      bushY = lot.bushY;
    }
    if (remainingToTake <= 0) break;
  }

  state.resources.raw_food = Math.max(0, state.resources.raw_food - needed);
  settleKitchen(state, needed, 0);

  const servingsTotal = Math.max(2, needed);
  state.resources.meal += servingsTotal;
  if (state.kitchen?.version === 1) {
    state.kitchen.meals = Math.max(0, Math.floor(state.resources.meal));
  }
  if (cook.lifeStats) {
    cook.lifeStats.mealsCooked += 1;
  }
  state.stats.mealsCooked += 1;

  const batch: ProvenanceCookedBatch = {
    id: nextId(stories, 'berry_batch'),
    lotIds: usedLotIds,
    bushX,
    bushY,
    dish,
    cookId: cook.id,
    cookName: cook.name,
    cookedDay: state.day,
    cookedAt: state.gameTime,
    deerTrailOrigin: true,
    servingsTotal,
    servingsRemaining: servingsTotal,
    eatenByIds: [],
  };
  stories.berryProvenance.cookedBatches.push(batch);

  return {
    ok: true,
    usedDeerTrailOrigin: true,
    batch,
    reason: `${cook.name} cooked ${recipes[dish].name} (${servingsTotal} servings) using harvested deer-trail berries.`,
  };
}

function sanitizeRecipeName(raw?: string, fallbackDish: Dish = 'soup'): string {
  const cleaned = raw?.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (cleaned && cleaned.length >= 2) return cleaned;
  return fallbackDish === 'soup'
    ? 'Deer-Trail Berry Soup'
    : `Deer-Trail ${recipes[fallbackDish].name}`;
}

/**
 * Colonists eat from a `deerTrailOrigin` cooked batch. Once at least 2 distinct
 * colonists share the batch, they name and persistently store the shared recipe.
 */
export function eatSharedProvenanceMeal(
  state: GameState,
  batchId: string,
  eaterIds: string[],
  customRecipeName?: string
): {
  ok: boolean;
  shared: boolean;
  namedRecipe?: SharedNamedRecipe;
  moodDelta: number;
  opinionDelta: number;
  reason: string;
} {
  const stories = getSignatureStories16State(state);
  const batch = stories.berryProvenance.cookedBatches.find((b) => b.id === batchId);
  if (!batch || !batch.deerTrailOrigin) {
    return {
      ok: false,
      shared: false,
      moodDelta: 0,
      opinionDelta: 0,
      reason: 'Tracked deer-trail dish batch not found.',
    };
  }
  if (batch.servingsRemaining <= 0) {
    return {
      ok: false,
      shared: false,
      moodDelta: 0,
      opinionDelta: 0,
      reason: 'This cooked batch has no servings left.',
    };
  }

  const uniqueEaters: Pawn[] = [];
  const seen = new Set<string>();
  for (const id of eaterIds) {
    if (seen.has(id)) continue;
    const p = findPawn(state, id);
    if (isLivingAtCamp(p) && p.faction === 'colony') {
      seen.add(id);
      uniqueEaters.push(p);
    }
  }
  if (uniqueEaters.length === 0) {
    return {
      ok: false,
      shared: false,
      moodDelta: 0,
      opinionDelta: 0,
      reason: 'No living at-camp colonists provided to eat the meal.',
    };
  }

  const servingCount = Math.min(uniqueEaters.length, batch.servingsRemaining);
  const diners = uniqueEaters.slice(0, servingCount);

  batch.servingsRemaining -= servingCount;
  state.resources.meal = Math.max(0, state.resources.meal - servingCount);
  settleKitchen(state, 0, servingCount);

  for (const diner of diners) {
    diner.food = clamp(diner.food + 35, 0, 100);
    if (!batch.eatenByIds.includes(diner.id)) {
      batch.eatenByIds.push(diner.id);
    }
  }

  // Only becomes a shared named recipe when at least 2 distinct colonists have eaten it.
  if (batch.eatenByIds.length < 2) {
    return {
      ok: true,
      shared: false,
      moodDelta: 1,
      opinionDelta: 0,
      reason: `${diners[0].name} ate a serving; share another serving to name the recipe together.`,
    };
  }

  let recipe = batch.namedRecipeId
    ? stories.berryProvenance.namedRecipes.find((r) => r.id === batch.namedRecipeId)
    : undefined;

  const moodDelta = 4;
  const opinionDelta = 6;

  if (!recipe) {
    const coEaters = batch.eatenByIds
      .map((id) => findPawn(state, id))
      .filter((p): p is Pawn => Boolean(p));
    const recipeName = sanitizeRecipeName(customRecipeName, batch.dish);
    recipe = {
      id: nextId(stories, 'shared_recipe'),
      name: recipeName,
      baseDish: batch.dish,
      deerTrailOrigin: true,
      bushX: batch.bushX,
      bushY: batch.bushY,
      cookId: batch.cookId,
      cookName: batch.cookName,
      coEaterIds: coEaters.map((p) => p.id),
      coEaterNames: coEaters.map((p) => p.name),
      createdDay: state.day,
      createdAt: state.gameTime,
      recallCount: 0,
      reunionLog: [],
    };
    stories.berryProvenance.namedRecipes.push(recipe);
    batch.namedRecipeId = recipe.id;
    batch.sharedMealDay = state.day;

    for (let i = 0; i < coEaters.length; i++) {
      const a = coEaters[i];
      upsertThought(
        a,
        `shared_recipe_${recipe.id}`,
        `Shared "${recipe.name}"`,
        moodDelta,
        360,
        state.gameTime
      );
      for (let j = i + 1; j < coEaters.length; j++) {
        const b = coEaters[j];
        adjustRelation(state, a.id, b.id, opinionDelta, true);
        addPawnMemory(state, a, {
          kind: 'feast',
          eventId: `${recipe.id}_shared`,
          otherId: b.id,
          otherName: b.name,
          place: 'Hearth',
          moodDelta,
          summary: `Shared "${recipe.name}" cooked from the deer-trail berries with ${b.name}.`,
        });
        addPawnMemory(state, b, {
          kind: 'feast',
          eventId: `${recipe.id}_shared`,
          otherId: a.id,
          otherName: a.name,
          place: 'Hearth',
          moodDelta,
          summary: `Shared "${recipe.name}" cooked from the deer-trail berries with ${a.name}.`,
        });
      }
    }
  } else {
    // Additional diner joining the already-named shared batch.
    for (const d of diners) {
      if (!recipe.coEaterIds.includes(d.id)) {
        recipe.coEaterIds.push(d.id);
        recipe.coEaterNames.push(d.name);
      }
      upsertThought(
        d,
        `shared_recipe_${recipe.id}`,
        `Shared "${recipe.name}"`,
        moodDelta,
        360,
        state.gameTime
      );
    }
  }

  return {
    ok: true,
    shared: true,
    namedRecipe: recipe,
    moodDelta,
    opinionDelta,
    reason: `Colonists shared the deer-trail dish and named it "${recipe.name}".`,
  };
}

export function renameSharedRecipe(
  state: GameState,
  recipeId: string,
  newName: string
): boolean {
  const cleaned = newName.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (cleaned.length < 2) return false;
  const stories = getSignatureStories16State(state);
  const recipe = stories.berryProvenance.namedRecipes.find((r) => r.id === recipeId);
  if (!recipe) return false;
  recipe.name = cleaned;
  return true;
}

/**
 * Triggers a warm reunion recall beat when at least two original co-eaters
 * reunite on a later day, recalling their persistently stored shared recipe.
 */
export function triggerSharedRecipeReunion(
  state: GameState,
  recipeId: string,
  participantIds: string[],
  options?: { minDaysSinceShared?: number }
): {
  ok: boolean;
  recalled: boolean;
  moodDelta: number;
  opinionDelta: number;
  line: string;
  reason?: string;
} {
  const stories = getSignatureStories16State(state);
  const recipe = stories.berryProvenance.namedRecipes.find((r) => r.id === recipeId);
  if (!recipe) {
    return {
      ok: false,
      recalled: false,
      moodDelta: 0,
      opinionDelta: 0,
      line: '',
      reason: 'Named shared recipe not found.',
    };
  }

  const minDays = options?.minDaysSinceShared ?? 1;
  if (state.day - recipe.createdDay < minDays) {
    return {
      ok: false,
      recalled: false,
      moodDelta: 0,
      opinionDelta: 0,
      line: '',
      reason: 'Too soon for a reunion recall of this recipe.',
    };
  }
  if (recipe.lastRecalledDay === state.day) {
    return {
      ok: false,
      recalled: false,
      moodDelta: 0,
      opinionDelta: 0,
      line: '',
      reason: 'This recipe was already recalled today.',
    };
  }

  const reunited: Pawn[] = [];
  const seen = new Set<string>();
  for (const id of participantIds) {
    if (seen.has(id) || !recipe.coEaterIds.includes(id)) continue;
    const p = findPawn(state, id);
    if (isLivingAtCamp(p) && p.faction === 'colony') {
      seen.add(id);
      reunited.push(p);
    }
  }
  if (reunited.length < 2) {
    return {
      ok: false,
      recalled: false,
      moodDelta: 0,
      opinionDelta: 0,
      line: '',
      reason: 'At least two living original co-eaters must be reunited at camp.',
    };
  }

  const moodDelta = 5;
  const opinionDelta = 7;
  const names = reunited.map((p) => p.name).join(' and ');
  const line = `${names} remembered "${recipe.name}" from the deer-trail berry bush on Day ${recipe.createdDay}.`;

  recipe.recallCount += 1;
  recipe.lastRecalledDay = state.day;
  recipe.lastRecalledAt = state.gameTime;
  recipe.reunionLog.push({
    day: state.day,
    at: state.gameTime,
    participantIds: reunited.map((p) => p.id),
    moodDelta,
    opinionDelta,
    line,
  });

  for (let i = 0; i < reunited.length; i++) {
    const a = reunited[i];
    upsertThought(
      a,
      `reunion_recipe_${recipe.id}_${state.day}`,
      `Remembered "${recipe.name}"`,
      moodDelta,
      420,
      state.gameTime
    );
    setSpeechBubble(a, '🍲', state.gameTime, 4.5, recipe.name);
    for (let j = i + 1; j < reunited.length; j++) {
      const b = reunited[j];
      adjustRelation(state, a.id, b.id, opinionDelta, true);
      addPawnMemory(state, a, {
        kind: 'feast',
        eventId: `${recipe.id}_reunion_${recipe.recallCount}`,
        otherId: b.id,
        otherName: b.name,
        moodDelta,
        summary: `Reunited with ${b.name} and laughed over "${recipe.name}" from the deer-trail bush.`,
      });
      addPawnMemory(state, b, {
        kind: 'feast',
        eventId: `${recipe.id}_reunion_${recipe.recallCount}`,
        otherId: a.id,
        otherName: a.name,
        moodDelta,
        summary: `Reunited with ${a.name} and laughed over "${recipe.name}" from the deer-trail bush.`,
      });
    }
  }

  return {
    ok: true,
    recalled: true,
    moodDelta,
    opinionDelta,
    line,
  };
}

// ============================================================================
// 3. RF-054 — House That Turned Us Away (Rejected Travelers & Living Returns)
// ============================================================================

function syncTravelerVitalStatus(state: GameState, record: RejectedTravelerRecord): TravelerFateStatus {
  if (record.status === 'dead') return 'dead';
  if (record.pawnId) {
    const pawn = findPawn(state, record.pawnId);
    if (pawn?.dead) {
      record.status = 'dead';
      record.diedDay ??= state.day;
      record.causeOfDeath ??= 'Died in the frontier';
      return 'dead';
    }
    const memorial = state.memorials?.find((m) => m.id === record.pawnId);
    if (memorial) {
      record.status = 'dead';
      record.diedDay ??= memorial.diedDay;
      record.causeOfDeath ??= memorial.causeOfDeath;
      return 'dead';
    }
  }
  return record.status;
}

export function isTravelerLivingForEncounter(
  state: GameState,
  record: RejectedTravelerRecord
): boolean {
  return syncTravelerVitalStatus(state, record) !== 'dead';
}

export function recordRejectedTraveler(
  state: GameState,
  params: {
    name: string;
    pawnId?: string;
    originFactionId?: FactionId;
    trait?: string;
    backstory?: string;
    rejectionReason: string;
    partialAid: RejectionPartialAid;
    responderId?: string;
  }
): { ok: boolean; record?: RejectedTravelerRecord; reason: string } {
  const aidCost: Partial<Record<'medicine' | 'meal' | 'silver', number>> = {};

  if (params.partialAid === 'bandage' || params.partialAid === 'bandage_and_directions') {
    if (state.resources.medicine < 1) {
      return {
        ok: false,
        reason: 'Insufficient medicine to bandage the turned-away traveler.',
      };
    }
    state.resources.medicine -= 1;
    aidCost.medicine = 1;
  } else if (params.partialAid === 'rations') {
    if (state.resources.meal < 1) {
      return {
        ok: false,
        reason: 'Insufficient meals to hand rations to the turned-away traveler.',
      };
    }
    state.resources.meal -= 1;
    settleKitchen(state, 0, 1);
    aidCost.meal = 1;
  }

  const stories = getSignatureStories16State(state);
  const meta = TRAVELER_AID_MODIFIERS[params.partialAid];
  const record: RejectedTravelerRecord = {
    id: nextId(stories, 'rejected_traveler'),
    ...(params.pawnId ? { pawnId: params.pawnId } : {}),
    name: params.name.trim() || 'Unnamed Traveler',
    ...(params.originFactionId ? { originFactionId: params.originFactionId } : {}),
    trait: params.trait?.trim() || 'Guarded',
    ...(params.backstory ? { backstory: params.backstory } : {}),
    rejectedDay: state.day,
    rejectedAt: state.gameTime,
    rejectionReason: params.rejectionReason.trim() || 'No spare bed or shelter.',
    partialAid: params.partialAid,
    aidDetail: meta.aidDetail,
    aidResourceCost: aidCost,
    status: 'alive',
    encounterCount: 0,
  };

  // Immediately enforce dead-traveler invariant if pawnId is already dead/memorialized.
  syncTravelerVitalStatus(state, record);
  stories.rejectedTravelers.push(record);

  const responder = findPawn(state, params.responderId);
  if (responder && !responder.dead) {
    addPawnMemory(state, responder, {
      kind: 'chat',
      eventId: `${record.id}_rejected`,
      otherName: record.name,
      moodDelta: params.partialAid === 'none' ? -2 : 0,
      summary: `Turned ${record.name} away (${meta.aidDetail})`,
    });
  }

  return {
    ok: true,
    record,
    reason: `Recorded rejected traveler ${record.name} (${params.partialAid}).`,
  };
}

/**
 * Permanently marks a rejected traveler dead. One-way invariant: a dead traveler
 * can NEVER be resurrected or spawned as a returning trader or settlement rep.
 */
export function markRejectedTravelerDead(
  state: GameState,
  travelerIdOrPawnId: string,
  causeOfDeath = 'Perished on the frontier road',
  diedDay?: number
): boolean {
  const stories = getSignatureStories16State(state);
  const record = stories.rejectedTravelers.find(
    (t) => t.id === travelerIdOrPawnId || (t.pawnId && t.pawnId === travelerIdOrPawnId)
  );
  if (!record) return false;
  record.status = 'dead';
  record.diedDay = diedDay ?? state.day;
  record.causeOfDeath = causeOfDeath;
  return true;
}

export function getLivingRejectedTravelers(state: GameState): RejectedTravelerRecord[] {
  const stories = getSignatureStories16State(state);
  return stories.rejectedTravelers.filter((rec) => isTravelerLivingForEncounter(state, rec));
}

/**
 * Resolves a later settlement representative or caravan trader encounter featuring
 * a strictly LIVING previously rejected traveler. Never spawns or resurrects dead travelers.
 */
export function resolveReturningTravelerEncounter(
  state: GameState,
  options: {
    role: 'settlement_representative' | 'caravan_trader';
    settlementName: string;
    factionId?: FactionId;
    preferredTravelerId?: string;
    minDaysSinceRejection?: number;
  }
): ReturningTravelerEncounter | null {
  const stories = getSignatureStories16State(state);
  const minDays = options.minDaysSinceRejection ?? 1;

  let chosen: RejectedTravelerRecord | undefined;
  if (options.preferredTravelerId) {
    const candidate = stories.rejectedTravelers.find(
      (t) => t.id === options.preferredTravelerId || t.pawnId === options.preferredTravelerId
    );
    if (!candidate) return null;
    if (!isTravelerLivingForEncounter(state, candidate)) return null;
    if (state.day - candidate.rejectedDay < minDays) return null;
    chosen = candidate;
  } else {
    chosen = stories.rejectedTravelers.find(
      (t) => isTravelerLivingForEncounter(state, t) && state.day - t.rejectedDay >= minDays
    );
  }

  if (!chosen) return null;

  const mods = TRAVELER_AID_MODIFIERS[chosen.partialAid];
  const factionId = options.factionId ?? chosen.originFactionId;
  const firstMeeting = chosen.encounterCount === 0;

  chosen.status = 'joined_settlement';
  chosen.settledAtName = options.settlementName;
  if (factionId) chosen.settledFactionId = factionId;
  chosen.encounterCount += 1;
  chosen.lastEncounterDay = state.day;

  if (factionId && state.factions) {
    const faction = state.factions.find((f) => f.id === factionId);
    if (faction) {
      const appliedDelta = firstMeeting
        ? mods.relationDelta
        : Math.round(mods.relationDelta * 0.25);
      faction.goodwill = clamp(Math.round(faction.goodwill + appliedDelta), -100, 100);
    }
  }

  const dialogueLine =
    chosen.partialAid === 'none'
      ? `${chosen.name} recognized your banner at ${options.settlementName}: "I still remember the locked gate on Day ${chosen.rejectedDay}. My prices reflect it."`
      : chosen.partialAid === 'directions'
        ? `${chosen.name} nodded coolly at ${options.settlementName}: "You had no room on Day ${chosen.rejectedDay}, but your directions kept me off the bad road."`
        : `${chosen.name} greeted your party warmly at ${options.settlementName}: "You couldn't take me in on Day ${chosen.rejectedDay}, yet you still shared what you had. I haven't forgotten."`;

  return {
    travelerId: chosen.id,
    travelerName: chosen.name,
    role: options.role,
    settlementName: options.settlementName,
    ...(factionId ? { factionId } : {}),
    priorPartialAid: chosen.partialAid,
    relationDelta: mods.relationDelta,
    buyPriceMultiplier: mods.buyPriceMultiplier,
    sellPriceMultiplier: mods.sellPriceMultiplier,
    dialogueLine,
    memoryReference: `Day ${chosen.rejectedDay}: ${chosen.aidDetail}`,
  };
}

export function computeTravelerTradePrice(
  basePrice: number,
  encounter: ReturningTravelerEncounter,
  side: 'buy' | 'sell'
): number {
  const safeBase = Math.max(1, Number.isFinite(basePrice) ? basePrice : 1);
  const mult = side === 'buy' ? encounter.buyPriceMultiplier : encounter.sellPriceMultiplier;
  return Math.max(1, Math.round(safeBase * mult));
}

// ============================================================================
// 4. RF-055 — Rex Waits for the Wrong Person (Dual-Bond Caregiver Tracking)
// ============================================================================

function findRexPawn(state: GameState, petId?: string): Pawn | undefined {
  if (petId) return findPawn(state, petId);
  return (
    state.pawns.find((p) => p.faction === 'pet' && p.name.toLowerCase() === 'rex') ??
    state.pawns.find((p) => p.faction === 'pet')
  );
}

function findOriginalOwner(state: GameState, pet: Pawn, explicitOwnerId?: string): Pawn | undefined {
  if (explicitOwnerId) return findPawn(state, explicitOwnerId);
  if (pet.bondedPetId) {
    const bonded = findPawn(state, pet.bondedPetId);
    if (bonded && bonded.faction === 'colony') return bonded;
  }
  const bondedColonist = state.pawns.find(
    (p) => p.faction === 'colony' && p.bondedPetId === pet.id
  );
  if (bondedColonist) return bondedColonist;
  return state.pawns.find((p) => p.faction === 'colony' && !p.dead);
}

function pickTopLivingCaregiver(
  state: GameState,
  attachment: RexAttachmentState
): RexCaregiverRecord | null {
  const candidates = Object.values(attachment.caregivers).filter((cg) => {
    const pawn = findPawn(state, cg.caregiverId);
    return isLivingAtCamp(pawn) && pawn.faction === 'colony' && cg.caregiverId !== attachment.originalOwnerId;
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    if (b.secondaryBondWeight !== a.secondaryBondWeight) {
      return b.secondaryBondWeight - a.secondaryBondWeight;
    }
    if (b.carePoints !== a.carePoints) return b.carePoints - a.carePoints;
    if (b.actionsCount !== a.actionsCount) return b.actionsCount - a.actionsCount;
    return a.caregiverId.localeCompare(b.caregiverId);
  });
  return candidates[0];
}

function rebuildRexProfileReasons(state: GameState, attachment: RexAttachmentState): string[] {
  const reasons: string[] = [];
  const owner = findPawn(state, attachment.originalOwnerId);
  const ownerAway = Boolean(
    (owner && !isAtCamp(owner)) || attachment.ownerAwaySinceDay !== null
  );

  reasons.push(
    `Original owner bond with ${attachment.originalOwnerName} is preserved (${attachment.originalOwnerBondWeight}/100).`
  );

  if (ownerAway || attachment.ownerAwayDaysAccumulated > 0) {
    reasons.push(
      ownerAway
        ? `${attachment.originalOwnerName} has been away on expedition/scouting (${attachment.ownerAwayDaysAccumulated} day(s) accumulated).`
        : `${attachment.originalOwnerName} was away for ${attachment.ownerAwayDaysAccumulated} day(s) before returning.`
    );
  }

  const secondary = attachment.secondaryAttachmentId
    ? attachment.caregivers[attachment.secondaryAttachmentId]
    : pickTopLivingCaregiver(state, attachment);

  if (secondary) {
    const statusLabel =
      attachment.secondaryAttachmentId === secondary.caregiverId
        ? 'Secondary attachment formed'
        : 'Caregiver familiarity growing';
    reasons.push(
      `${statusLabel} with ${secondary.caregiverName}: ${secondary.carePoints} care points across ${secondary.actionsCount} care act(s) (secondary bond weight ${secondary.secondaryBondWeight}/100).`
    );
  } else {
    reasons.push(`No secondary caregiver has built significant care history with ${attachment.petName} yet.`);
  }

  if (attachment.lastHomecoming) {
    reasons.push(attachment.lastHomecoming.explanation);
  }

  attachment.profileReasons = reasons;
  return reasons;
}

export function initRexAttachment(
  state: GameState,
  options?: {
    petId?: string;
    originalOwnerId?: string;
    initialOwnerBond?: number;
  }
): RexAttachmentState | null {
  const pet = findRexPawn(state, options?.petId);
  if (!pet || pet.dead) return null;
  const owner = findOriginalOwner(state, pet, options?.originalOwnerId);
  if (!owner) return null;

  const stories = getSignatureStories16State(state);
  if (stories.rexAttachment && stories.rexAttachment.petId === pet.id) {
    rebuildRexProfileReasons(state, stories.rexAttachment);
    return stories.rexAttachment;
  }

  const relOpinion = getRelation(state, pet.id, owner.id).opinion;
  const derivedBond =
    options?.initialOwnerBond !== undefined
      ? clamp(Math.round(options.initialOwnerBond), 40, 100)
      : clamp(Math.round(55 + relOpinion * 0.25), 40, 85);

  pet.bondedPetId = owner.id;
  owner.bondedPetId = pet.id;

  const attachment: RexAttachmentState = {
    petId: pet.id,
    petName: pet.name,
    originalOwnerId: owner.id,
    originalOwnerName: owner.name,
    originalOwnerBondWeight: derivedBond,
    ownerAwaySinceDay: !isAtCamp(owner) ? state.day : null,
    ownerAwayDaysAccumulated: 0,
    secondaryAttachmentId: null,
    secondaryAttachmentName: null,
    caregivers: {},
    profileReasons: [],
  };
  stories.rexAttachment = attachment;
  rebuildRexProfileReasons(state, attachment);
  return attachment;
}

export function recordOwnerDepartureForRex(
  state: GameState,
  ownerId: string
): RexAttachmentState | null {
  const attachment = initRexAttachment(state, { originalOwnerId: ownerId });
  if (!attachment || attachment.originalOwnerId !== ownerId) return null;
  if (attachment.ownerAwaySinceDay === null) {
    attachment.ownerAwaySinceDay = state.day;
  }
  rebuildRexProfileReasons(state, attachment);
  return attachment;
}

/**
 * Tracks caregiver care points for Rex. While the original owner is away long-term,
 * the primary caregiver develops a secondary attachment WITHOUT ever erasing the
 * original owner's bond.
 */
export function recordRexCareAction(
  state: GameState,
  caregiverId: string,
  action: RexCareAction,
  options?: { daysAwayElapsed?: number }
): {
  ok: boolean;
  attachment?: RexAttachmentState;
  secondaryFormed: boolean;
  reason: string;
} {
  const attachment = initRexAttachment(state);
  if (!attachment) {
    return { ok: false, secondaryFormed: false, reason: 'No living pet found for attachment tracking.' };
  }

  const pet = findPawn(state, attachment.petId);
  const caregiver = findPawn(state, caregiverId);
  const owner = findPawn(state, attachment.originalOwnerId);
  if (!isLivingAtCamp(pet) || !isLivingAtCamp(caregiver) || caregiver.faction !== 'colony') {
    return {
      ok: false,
      attachment,
      secondaryFormed: Boolean(attachment.secondaryAttachmentId),
      reason: 'Both Rex and the caregiver must be living and at camp.',
    };
  }

  const pts = REX_CARE_POINTS[action];

  // If the original owner cares for Rex at camp, gently reinforce original bond without erasing caregiver history.
  if (caregiver.id === attachment.originalOwnerId) {
    attachment.originalOwnerBondWeight = clamp(
      attachment.originalOwnerBondWeight + Math.round(pts * 0.5),
      40,
      100
    );
    adjustRelation(state, pet.id, caregiver.id, 3, true);
    rebuildRexProfileReasons(state, attachment);
    return {
      ok: true,
      attachment,
      secondaryFormed: Boolean(attachment.secondaryAttachmentId),
      reason: `${caregiver.name} reinforced their original bond with ${pet.name}.`,
    };
  }

  const ownerIsAway = Boolean(
    (owner && !isAtCamp(owner)) || attachment.ownerAwaySinceDay !== null
  );
  if (!ownerIsAway) {
    return {
      ok: true,
      attachment,
      secondaryFormed: Boolean(attachment.secondaryAttachmentId),
      reason: `${caregiver.name} cared for ${pet.name}, while original owner ${attachment.originalOwnerName} is still at camp.`,
    };
  }

  if (attachment.ownerAwaySinceDay === null) {
    attachment.ownerAwaySinceDay = state.day;
  }
  const computedDaysAway =
    options?.daysAwayElapsed !== undefined
      ? Math.max(0, Math.floor(options.daysAwayElapsed))
      : Math.max(0, state.day - attachment.ownerAwaySinceDay);
  attachment.ownerAwayDaysAccumulated = Math.max(
    attachment.ownerAwayDaysAccumulated,
    computedDaysAway
  );

  const existing = attachment.caregivers[caregiver.id];
  const nextCarePoints = (existing?.carePoints ?? 0) + pts;
  const nextActionsCount = (existing?.actionsCount ?? 0) + 1;
  const secondaryWeight = clamp(
    Math.round(nextCarePoints * 1.15 + Math.min(20, attachment.ownerAwayDaysAccumulated * 3)),
    0,
    95
  );

  attachment.caregivers[caregiver.id] = {
    caregiverId: caregiver.id,
    caregiverName: caregiver.name,
    carePoints: nextCarePoints,
    actionsCount: nextActionsCount,
    lastAction: action,
    lastCareDay: state.day,
    lastCareAt: state.gameTime,
    secondaryBondWeight: secondaryWeight,
  };

  // Preserve original owner bond strictly (NEVER erase bondedPetId or zero out originalOwnerBondWeight).
  if (owner) {
    pet.bondedPetId = owner.id;
    owner.bondedPetId = pet.id;
  }

  adjustRelation(state, pet.id, caregiver.id, 4, true);

  const topCaregiver = pickTopLivingCaregiver(state, attachment);
  if (
    topCaregiver &&
    topCaregiver.carePoints >= REX_SECONDARY_CARE_THRESHOLD &&
    attachment.ownerAwayDaysAccumulated >= REX_SECONDARY_MIN_DAYS_AWAY
  ) {
    attachment.secondaryAttachmentId = topCaregiver.caregiverId;
    attachment.secondaryAttachmentName = topCaregiver.caregiverName;
  }

  rebuildRexProfileReasons(state, attachment);
  return {
    ok: true,
    attachment,
    secondaryFormed: Boolean(attachment.secondaryAttachmentId),
    reason: `${caregiver.name} gained +${pts} care points (${nextCarePoints} total, weight ${secondaryWeight}/100) while ${attachment.originalOwnerName} is away.`,
  };
}

/**
 * Deterministically decides who Rex approaches first when the original owner returns,
 * preserving the original owner bond and recording transparent profile reasons.
 */
export function resolveRexOwnerHomecoming(
  state: GameState,
  returningOwnerId: string
): RexHomecomingDecision | null {
  const attachment = initRexAttachment(state, { originalOwnerId: returningOwnerId });
  if (!attachment || attachment.originalOwnerId !== returningOwnerId) return null;

  const pet = findPawn(state, attachment.petId);
  const owner = findPawn(state, returningOwnerId);
  if (!isLivingAtCamp(pet) || !owner || owner.dead) return null;

  if (attachment.ownerAwaySinceDay !== null) {
    const elapsed = Math.max(0, state.day - attachment.ownerAwaySinceDay);
    attachment.ownerAwayDaysAccumulated = Math.max(attachment.ownerAwayDaysAccumulated, elapsed);
  }
  const ownerDaysAway = attachment.ownerAwayDaysAccumulated;
  attachment.ownerAwaySinceDay = null;

  // Strictly preserve original owner bond on both pawns.
  pet.bondedPetId = owner.id;
  owner.bondedPetId = pet.id;

  const secondaryRecord = attachment.secondaryAttachmentId
    ? attachment.caregivers[attachment.secondaryAttachmentId]
    : null;
  const secondaryPawn = secondaryRecord ? findPawn(state, secondaryRecord.caregiverId) : undefined;
  const secondaryActiveAtCamp = Boolean(
    secondaryRecord && isLivingAtCamp(secondaryPawn) && secondaryPawn.faction === 'colony'
  );

  const originalWeight = attachment.originalOwnerBondWeight;
  const secondaryWeight = secondaryActiveAtCamp ? secondaryRecord!.secondaryBondWeight : 0;

  const approachesSecondary = Boolean(secondaryActiveAtCamp && secondaryWeight > originalWeight);
  const approachedRole: 'original_owner' | 'secondary_caregiver' = approachesSecondary
    ? 'secondary_caregiver'
    : 'original_owner';
  const approachedFirstId = approachesSecondary ? secondaryRecord!.caregiverId : owner.id;
  const approachedFirstName = approachesSecondary ? secondaryRecord!.caregiverName : owner.name;

  const explanation = approachesSecondary
    ? `When ${owner.name} returned after ${ownerDaysAway} day(s) away, ${pet.name} trotted to caregiver ${secondaryRecord!.caregiverName} first (caregiver weight ${secondaryWeight} > original bond ${originalWeight}) before turning back to ${owner.name}; the original bond remains intact.`
    : `When ${owner.name} returned after ${ownerDaysAway} day(s) away, ${pet.name} ran straight to ${owner.name} first (original bond ${originalWeight} >= secondary weight ${secondaryWeight}).`;

  const decision: RexHomecomingDecision = {
    day: state.day,
    at: state.gameTime,
    returningOwnerId: owner.id,
    returningOwnerName: owner.name,
    ownerDaysAway,
    approachedFirstId,
    approachedFirstName,
    approachedRole,
    originalOwnerWeight: originalWeight,
    secondaryCaregiverId: secondaryActiveAtCamp ? secondaryRecord!.caregiverId : null,
    secondaryCaregiverName: secondaryActiveAtCamp ? secondaryRecord!.caregiverName : null,
    secondaryCaregiverWeight: secondaryWeight,
    originalBondPreserved: true,
    explanation,
    profileReasons: [],
  };

  attachment.lastHomecoming = decision;
  decision.profileReasons = [...rebuildRexProfileReasons(state, attachment)];

  setSpeechBubble(
    pet,
    '🐾',
    state.gameTime,
    5,
    approachesSecondary ? `${secondaryRecord!.caregiverName}?` : owner.name
  );

  addPawnMemory(state, owner, {
    kind: 'chat',
    eventId: `rex_homecoming_${state.day}_${owner.id}`,
    otherId: approachedFirstId,
    otherName: approachedFirstName,
    moodDelta: approachesSecondary ? -1 : 4,
    summary: explanation,
  });

  if (approachesSecondary && secondaryPawn) {
    addPawnMemory(state, secondaryPawn, {
      kind: 'chat',
      eventId: `rex_homecoming_${state.day}_${secondaryPawn.id}`,
      otherId: owner.id,
      otherName: owner.name,
      moodDelta: 2,
      summary: `${pet.name} came to me first when ${owner.name} got back, though ${pet.name} still knows ${owner.name} is home.`,
    });
  }

  return decision;
}

export function getRexProfileExplanation(state: GameState): RexProfileExplanation | null {
  const stories = getSignatureStories16State(state);
  const attachment = stories.rexAttachment;
  if (!attachment) return null;

  const owner = findPawn(state, attachment.originalOwnerId);
  const ownerAway = Boolean((owner && !isAtCamp(owner)) || attachment.ownerAwaySinceDay !== null);

  const secondaryRecord = attachment.secondaryAttachmentId
    ? attachment.caregivers[attachment.secondaryAttachmentId]
    : pickTopLivingCaregiver(state, attachment);
  const secondaryPawn = secondaryRecord ? findPawn(state, secondaryRecord.caregiverId) : undefined;
  const secondaryPresent = Boolean(secondaryRecord && isLivingAtCamp(secondaryPawn));

  const secondaryWeight =
    secondaryPresent && attachment.secondaryAttachmentId === secondaryRecord!.caregiverId
      ? secondaryRecord!.secondaryBondWeight
      : 0;
  const approachesSecondary = Boolean(
    secondaryPresent &&
      attachment.secondaryAttachmentId === secondaryRecord!.caregiverId &&
      secondaryWeight > attachment.originalOwnerBondWeight
  );

  const reasons = [...rebuildRexProfileReasons(state, attachment)];

  return {
    petId: attachment.petId,
    petName: attachment.petName,
    originalOwner: {
      id: attachment.originalOwnerId,
      name: attachment.originalOwnerName,
      bondWeight: attachment.originalOwnerBondWeight,
      preserved: true,
      currentlyAway: ownerAway,
      daysAwayAccumulated: attachment.ownerAwayDaysAccumulated,
    },
    secondaryCaregiver: secondaryRecord
      ? {
          id: secondaryRecord.caregiverId,
          name: secondaryRecord.caregiverName,
          carePoints: secondaryRecord.carePoints,
          actionsCount: secondaryRecord.actionsCount,
          bondWeight: secondaryRecord.secondaryBondWeight,
        }
      : null,
    predictedFirstApproachId: approachesSecondary
      ? secondaryRecord!.caregiverId
      : attachment.originalOwnerId,
    predictedFirstApproachName: approachesSecondary
      ? secondaryRecord!.caregiverName
      : attachment.originalOwnerName,
    predictedRole: approachesSecondary ? 'secondary_caregiver' : 'original_owner',
    ...(attachment.lastHomecoming ? { lastHomecoming: attachment.lastHomecoming } : {}),
    reasons,
  };
}

// ============================================================================
// Combined Colony Summary Inspector
// ============================================================================

export function summarizeSignatureStories16(state: GameState) {
  const stories = getSignatureStories16State(state);
  const livingRejected = getLivingRejectedTravelers(state);
  const deadRejected = stories.rejectedTravelers.filter(
    (t) => !isTravelerLivingForEncounter(state, t)
  );
  return {
    weatherObservations: stories.weatherHistory.length,
    stoppedWatchConfidence: stories.stoppedWatch?.evaluation?.confidence ?? null,
    stoppedWatchRecommendedSite: stories.stoppedWatch?.evaluation?.recommendedSiteId ?? null,
    trackedDeerBerryRemaining: getRemainingDeerTrailBerries(state),
    namedSharedRecipes: stories.berryProvenance.namedRecipes.length,
    livingRejectedTravelers: livingRejected.length,
    deadRejectedTravelers: deadRejected.length,
    rexProfile: getRexProfileExplanation(state),
  };
}
