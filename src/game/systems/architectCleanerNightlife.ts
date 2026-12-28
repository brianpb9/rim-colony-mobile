/**
 * RimFront Wave 43 — Master Architect (Road Paving & Urban Aesthetics),
 * Dedicated Post-Raid Colony Cleaner / Janitor, and Living Evening Tavern Nightlife.
 *
 * Design invariants:
 * - Zero circular dependencies: pure TypeScript imports from `../types`, `../constants`,
 *   and `./aiThoughtStream` only.
 * - 100% deterministic: zero non-seeded PRNG; pure 32-bit hash & stable tie-breaks.
 * - Real costs / zero freebies: wood boardwalks deduct real 2 Wood/tile, stone avenues
 *   deduct real 3 Stone/tile (requiring Stonecutting/Masonry), tavern revelry consumes
 *   real brewed Frontier Ale or real food provisions.
 * - Strict safety gates: road paving, cleaning shifts, and evening revelry pause during
 *   active raids; nightlife also pauses during downed emergencies and skips bed-rest pawns.
 * - Save-compact: serialized state strictly guaranteed < 4 KB (< 3900 UTF-8 bytes).
 */

import { SECONDS_PER_DAY } from '../constants';
import type { GameState, Pawn, RelationEdge, StructureType, Tile } from '../types';
import {
  recordAiThought,
  recordInterAiDialogue,
  type AiMindStreamState,
  type AiThoughtInput,
  type InterAiDialogueInput,
} from './aiThoughtStream';

// ---------------------------------------------------------------------------
// Core Constants
// ---------------------------------------------------------------------------

/** Hard upper bound for compact save serialization (strictly < 4 KB / 4000 bytes). */
export const ARCHITECT_CLEANER_NIGHTLIFE_SAVE_MAX_BYTES = 3900;

/** Real material costs per road tile (zero free paving). */
export const ROAD_WOOD_COST_PER_TILE = 2;
export const ROAD_STONE_COST_PER_TILE = 3;

/** Walk speed bonuses on paved streets (+18% timber boardwalk, +28% paved stone avenue). */
export const ROAD_TIMBER_WALK_SPEED_BONUS = 0.18;
export const ROAD_STONE_WALK_SPEED_BONUS = 0.28;

/** Default number of road tiles paved/upgraded per Architect step batch. */
export const ROAD_DEFAULT_BATCH_CAP = 6;

/** Population threshold at or below which sanitation uses a daily rotating shift. */
export const CLEANER_ROTATION_MAX_POP = 4;

/** Evening leisure revelry window: 19:00 - 23:30. */
export const NIGHTLIFE_START_HOUR = 19.0;
export const NIGHTLIFE_END_HOUR = 23.5;

/** Next-morning gentle hangover window: 06:00 - 09:00. */
export const HANGOVER_START_HOUR = 6.0;
export const HANGOVER_END_HOUR = 9.0;

/** Drinks threshold in one evening that causes a mild morning hangover next day. */
export const HANGOVER_DRINK_THRESHOLD = 3;

/** Combat accuracy penalty if raided while tipsy (-10% -> 0.90x). */
export const TIPSY_ACCURACY_PENALTY = 0.10;

/** Movement speed penalty during mild morning hangover (-10% -> 0.90x). */
export const HANGOVER_SPEED_PENALTY = 0.10;

/** Real Frontier Ale brewing inputs & cellar servings yield (zero freebies). */
export const ALE_BREW_RAW_FOOD_COST = 4;
export const ALE_BREW_WOOD_COST = 2;
export const ALE_BREW_SERVINGS_YIELD = 6;

const CARDINAL_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const HOSPITAL_STRUCTURES = new Set<StructureType>(['med_bed']);
const KITCHEN_DINING_STRUCTURES = new Set<StructureType>([
  'stove',
  'butcher_table',
  'table',
  'hearth_cafe',
  'tavern_bar',
  'brewery',
  'nutrient_paste',
]);
const WORKSHOP_STRUCTURES = new Set<StructureType>([
  'forge',
  'machining_table',
  'stonecutter',
  'loom',
  'mill',
  'sewing_table',
  'herb_bench',
  'fabrication_bench',
  'electric_smelter',
  'drug_lab',
  'art_bench',
  'research_bench',
  'biofuel_refinery',
]);
const TAVERN_VENUES = new Set<StructureType>(['tavern_bar', 'hearth_cafe', 'game_hall']);
const MARKET_STRUCTURES = new Set<StructureType>(['shelf']);
const TEMPLE_STRUCTURES = new Set<StructureType>(['grave']);
const PERIMETER_DEFENSE_STRUCTURES = new Set<StructureType>([
  'turret',
  'sandbag',
  'spike_trap',
  'mortar',
]);

// ---------------------------------------------------------------------------
// Public Types
// ---------------------------------------------------------------------------

export type BuildingDoorKind =
  | 'home'
  | 'workshop'
  | 'market'
  | 'tavern'
  | 'hospital'
  | 'temple'
  | 'perimeter_gate'
  | 'building';

export interface RoadDoorAnchor {
  doorX: number;
  doorY: number;
  apronX: number;
  apronY: number;
  buildingKind: BuildingDoorKind;
}

export type PlannedRoadStatus =
  | 'needs_wood'
  | 'needs_stone'
  | 'upgrade_to_stone'
  | 'paved_wood'
  | 'paved_stone';

export interface PlannedRoadTile {
  x: number;
  y: number;
  currentTerrain: Tile['terrain'];
  targetTerrain: 'wood_floor' | 'stone_floor';
  status: PlannedRoadStatus;
  costResource: 'wood' | 'stone' | null;
  costAmount: number;
  isMainAvenue: boolean;
  connectedEdgeCount: number;
}

export interface ColonyRoadNetworkPlan {
  doors: RoadDoorAnchor[];
  tiles: PlannedRoadTile[];
  stoneAvenueReady: boolean;
  totalTiles: number;
  alreadyPavedWood: number;
  alreadyPavedStone: number;
  pendingWoodTiles: number;
  pendingStoneTiles: number;
  upgradeToStoneTiles: number;
  connectedDoorCount: number;
  allDoorsConnected: boolean;
  estimatedWoodCost: number;
  estimatedStoneCost: number;
}

export interface PlanRoadOptions {
  /** Override whether Masonry/Stone avenues are targeted when stonecutting is unlocked. */
  preferStone?: boolean;
  /** Minimum stone stockpile needed before preferring stone avenues on bare ground (default 3). */
  minStoneForAvenue?: number;
}

export interface MasterArchitectAssignment {
  architectPawnId: string | null;
  architectName: string | null;
  constructionSkill: number;
  intellectualSkill: number;
  score: number;
  changed: boolean;
  reason: string;
}

export type ArchitecturalInnovationId =
  | 'stone_courtyard_plaza'
  | 'lantern_lit_main_street'
  | 'grand_manor_expansion'
  | 'double_gate_killbox_corridor'
  | 'covered_market_arcade'
  | 'sanctuary_clinic_wing';

export interface ArchitecturalInnovationProposal {
  id: string;
  proposalKey: ArchitecturalInnovationId;
  day: number;
  hour: number;
  architectId: string;
  architectName: string;
  title: string;
  summary: string;
  benefit: string;
  estimatedCost: { wood: number; stone: number; steel: number };
  aiThought: AiThoughtInput;
  aiDialogue: InterAiDialogueInput;
}

export interface CivicPrideReport {
  totalPlannedTiles: number;
  pavedTimberTiles: number;
  pavedStoneTiles: number;
  coverageRatio: number;
  stoneRatio: number;
  civicPrideScore: number; // 0..100
  moodBonus: number; // 0..4
  headline: string;
}

export interface ArchitectStepOptions {
  batchCap?: number;
  preferStone?: boolean;
  emitInnovation?: boolean;
  innovationCooldownDays?: number;
  aiMindStream?: AiMindStreamState;
}

export interface ArchitectStepResult {
  ran: boolean;
  skippedReason?: 'game_ended' | 'active_raid' | 'no_architect' | 'architect_unavailable';
  architect: MasterArchitectAssignment;
  plan: ColonyRoadNetworkPlan;
  pavedWoodCount: number;
  pavedStoneCount: number;
  upgradedToStoneCount: number;
  woodSpent: number;
  stoneSpent: number;
  pavedCoords: Array<{ x: number; y: number; terrain: 'wood_floor' | 'stone_floor' }>;
  shortfallReason: string | null;
  innovationProposal: ArchitecturalInnovationProposal | null;
  aiMindLinked: boolean;
  civicPride: CivicPrideReport;
  summaryLine: string;
}

// --- Part B: Cleaner / Janitor ---

export type FilthSource = 'raid_blood' | 'fire_ash' | 'rubble' | 'domestic';
export type SanitationZone = 'hospital' | 'kitchen' | 'bedroom' | 'courtyard_road';

export interface FilthHotspot {
  x: number;
  y: number;
  filth: number;
  source: FilthSource;
  zone: SanitationZone;
  priority: number;
}

export type CleanerAssignmentMode = 'dedicated_janitor' | 'rotating_shift' | 'none';

export interface ColonyCleanerAssignment {
  cleanerPawnId: string | null;
  cleanerName: string | null;
  mode: CleanerAssignmentMode;
  shiftDay: number;
  populationCount: number;
  reason: string;
}

export interface ColonySanitationReport {
  hotspotCount: number;
  hospitalHotspots: number;
  kitchenHotspots: number;
  bedroomHotspots: number;
  courtyardHotspots: number;
  hospitalAvgFilth: number;
  kitchenAvgFilth: number;
  homeAvgFilth: number;
  courtyardAvgFilth: number;
  infectionRiskPct: number; // 0..35
  foodPoisonRiskPct: number; // 0..30
  cleanlinessScore: number; // 0..100
  appliedThoughtId: 'sanitation_spotless_home' | 'sanitation_filthy_floors' | null;
  appliedMoodDelta: number;
  isSpotless: boolean;
  summaryLine: string;
}

export interface CleaningShiftResult {
  ran: boolean;
  skippedReason?:
    | 'game_ended'
    | 'active_raid'
    | 'no_cleaner'
    | 'cleaner_unavailable'
    | 'zero_dt'
    | 'already_spotless';
  cleanerPawnId: string | null;
  cleanerName: string | null;
  tilesCleaned: number;
  tilesPartiallyScrubbed: number;
  filthRemoved: number;
  cleanedHotspots: FilthHotspot[];
  remainingHotspots: number;
  infectionRiskBeforePct: number;
  infectionRiskAfterPct: number;
  foodPoisonRiskBeforePct: number;
  foodPoisonRiskAfterPct: number;
  sanitationReport: ColonySanitationReport;
  chronicleLine: string | null;
}

// --- Part C: Evening Nightlife & Tavern Revelry ---

export type NightlifeStateKind =
  | 'merry_toast'
  | 'tipsy_revelry'
  | 'tavern_games'
  | 'mild_hangover'
  | 'harmless_tavern_scuffle';

export type NightlifeVenueKind = 'tavern_bar' | 'hearth_cafe' | 'game_hall' | 'campfire';

export interface PawnNightlifeRecord {
  pawnId: string;
  activeState: NightlifeStateKind | null;
  stateExpiresAt: number;
  eveningDrinksDay: number;
  eveningDrinksCount: number;
  hangoverForDay: number | null;
  hangoverActive: boolean;
  totalRevelryNights: number;
  lastVenue: NightlifeVenueKind | null;
}

export interface PawnNightlifeModifiers {
  pawnId: string;
  activeState: NightlifeStateKind | null;
  accuracyMultiplier: number;
  moveSpeedMultiplier: number;
  moodDelta: number;
  isTipsy: boolean;
  isHungover: boolean;
  eveningDrinksCount: number;
}

export interface EveningChronicleEntry {
  id: number;
  day: number;
  hour: number;
  kind: NightlifeStateKind | 'architect' | 'sanitation';
  venue: NightlifeVenueKind | null;
  participantNames: string[];
  text: string;
}

export interface TavernBanterEntry {
  id: number;
  day: number;
  hour: number;
  speakerId: string;
  speakerName: string;
  state: NightlifeStateKind;
  line: string;
}

export interface EveningRevelryOptions {
  /** Maximum rounds to run in this step (default 1). */
  rounds?: number;
  /** Allow forcing a specific nightlife state check only when provisions & conditions hold (unused by default). */
  preferredVenue?: NightlifeVenueKind;
}

export interface EveningTavernRevelryResult {
  ran: boolean;
  skippedReason?:
    | 'game_ended'
    | 'active_raid'
    | 'downed_emergency'
    | 'outside_hours'
    | 'no_venue'
    | 'no_eligible_pawns'
    | 'insufficient_provisions';
  phase: 'evening_revelry' | 'morning_hangover' | 'hangover_recovery' | 'idle';
  venue: { kind: NightlifeVenueKind; x: number; y: number; label: string } | null;
  participants: Array<{
    pawnId: string;
    pawnName: string;
    state: NightlifeStateKind;
    moodDelta: number;
    joyGain: number;
    drinksTonight: number;
  }>;
  aleServingsConsumed: number;
  mealsConsumed: number;
  rawFoodConsumed: number;
  woodConsumed: number;
  autoBrewedCasks: number;
  socialBondsDeepened: number;
  romanceBoosts: number;
  hangoverTriggeredIds: string[];
  hangoverRecoveredIds: string[];
  scuffleOccurred: boolean;
  chronicleEntries: EveningChronicleEntry[];
  banterLines: TavernBanterEntry[];
  summaryLine: string;
}

export interface FilthSourceTag {
  x: number;
  y: number;
  source: FilthSource;
  day: number;
}

export interface ArchitectCleanerNightlifeState {
  version: 1;
  seed: number;
  architectPawnId: string | null;
  architectName: string | null;
  totalWoodRoadsPaved: number;
  totalStoneRoadsPaved: number;
  totalWoodSpentOnRoads: number;
  totalStoneSpentOnRoads: number;
  lastInnovationDay: number;
  nextProposalSeq: number;
  innovationProposals: ArchitecturalInnovationProposal[];
  cleanerPawnId: string | null;
  cleanerName: string | null;
  cleanerMode: CleanerAssignmentMode;
  cleanerShiftDay: number;
  totalTilesScrubbed: number;
  totalFilthRemoved: number;
  filthTags: FilthSourceTag[];
  tavernCellar: {
    aleServings: number;
    totalBrewedServings: number;
    totalAleConsumed: number;
    totalMealsConsumed: number;
    lastBrewDay: number;
  };
  pawnNightlife: Record<string, PawnNightlifeRecord>;
  nextChronicleId: number;
  chronicle: EveningChronicleEntry[];
  banter: TavernBanterEntry[];
}

// ---------------------------------------------------------------------------
// Deterministic Hash & Utility Helpers (0 non-seeded randomness)
// ---------------------------------------------------------------------------

/** Pure 32-bit deterministic hash mixing `(seed, day, salt)`. */
export function hashAcnSeed(seed: number, day: number, salt: number): number {
  const s0 = (Number.isFinite(seed) ? Math.trunc(seed) : 4301) >>> 0;
  const d0 = (Number.isFinite(day) ? Math.trunc(day) : 1) >>> 0;
  const k0 = (Number.isFinite(salt) ? Math.trunc(salt) : 0) >>> 0;
  let h = (s0 ^ Math.imul(d0 + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  h = (h ^ Math.imul(k0 + 0x7f4a7c15, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

// Per-GameState fallback store when callers invoke 3-arg `stepColonyCleaningShift`
const fallbackAcnByState = new WeakMap<GameState, ArchitectCleanerNightlifeState>();

function resolveAcnState(
  state: GameState,
  acnState?: ArchitectCleanerNightlifeState
): ArchitectCleanerNightlifeState {
  if (acnState) return acnState;
  let existing = fallbackAcnByState.get(state);
  if (!existing) {
    existing = createArchitectCleanerNightlifeState(state.mapSeed ?? 4301);
    fallbackAcnByState.set(state, existing);
  }
  return existing;
}

/** Creates a fresh, deterministic Wave 43 state store. */
export function createArchitectCleanerNightlifeState(
  seed = 4301
): ArchitectCleanerNightlifeState {
  return {
    version: 1,
    seed: Number.isFinite(seed) ? Math.trunc(seed) : 4301,
    architectPawnId: null,
    architectName: null,
    totalWoodRoadsPaved: 0,
    totalStoneRoadsPaved: 0,
    totalWoodSpentOnRoads: 0,
    totalStoneSpentOnRoads: 0,
    lastInnovationDay: 0,
    nextProposalSeq: 1,
    innovationProposals: [],
    cleanerPawnId: null,
    cleanerName: null,
    cleanerMode: 'none',
    cleanerShiftDay: 0,
    totalTilesScrubbed: 0,
    totalFilthRemoved: 0,
    filthTags: [],
    tavernCellar: {
      aleServings: 0,
      totalBrewedServings: 0,
      totalAleConsumed: 0,
      totalMealsConsumed: 0,
      lastBrewDay: 0,
    },
    pawnNightlife: {},
    nextChronicleId: 1,
    chronicle: [],
    banter: [],
  };
}

// ---------------------------------------------------------------------------
// Colony Safety, Pawn Eligibility, Thoughts & Relationships Helpers
// ---------------------------------------------------------------------------

export function hasActiveColonyRaid(state: GameState): boolean {
  if (state.pauseReason === 'raid') return true;
  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    if (p.faction === 'raider' && !p.dead && !p.downed && !p.fleeing) {
      return true;
    }
  }
  return false;
}

export function hasDownedColonyEmergency(state: GameState): boolean {
  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    if (p.faction !== 'colony' || p.dead || p.awayOnExpeditionId) continue;
    if (p.downed || p.bleeding > 0.35) return true;
  }
  return false;
}

function getLivingCampColonists(state: GameState): Pawn[] {
  return state.pawns
    .filter((p) => p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId)
    .sort((a, b) => a.id.localeCompare(b.id));
}

function isPawnOperationalForDuty(state: GameState, pawn: Pawn): boolean {
  if (pawn.faction !== 'colony' || pawn.dead || pawn.downed) return false;
  if (pawn.awayOnExpeditionId) return false;
  if (pawn.drafted) return false;
  if (pawn.mentalBreakUntil > state.gameTime) return false;
  return true;
}

function isPawnOnBedRest(state: GameState, pawn: Pawn): boolean {
  if (pawn.downed) return true;
  if ((pawn.medicalRecoveryUntil ?? 0) > state.gameTime) return true;
  if (pawn.illness && pawn.illness.severity > 0.25) return true;
  if (pawn.hp < pawn.maxHp * 0.7) return true;
  if (pawn.bleeding > 0.1) return true;
  if (pawn.job?.type === 'sleep' || pawn.rest < 20) return true;
  return false;
}

function upsertThoughtWithMoodSync(
  pawn: Pawn,
  id: string,
  label: string,
  moodDelta: number,
  durationSec: number,
  gameTime: number
): number {
  if (!Array.isArray(pawn.thoughts)) pawn.thoughts = [];
  const existing = pawn.thoughts.find((t) => t.id === id);
  let netDelta = 0;
  if (existing) {
    netDelta = moodDelta - existing.moodDelta;
    existing.label = label;
    existing.moodDelta = moodDelta;
    existing.expiresAt = gameTime + durationSec;
  } else {
    netDelta = moodDelta;
    pawn.thoughts.push({
      id,
      label,
      moodDelta,
      expiresAt: gameTime + durationSec,
    });
  }
  if (netDelta !== 0) {
    pawn.targetMood = clamp(Math.round(pawn.targetMood + netDelta), 0, 100);
    pawn.mood = clamp(Math.round(pawn.mood + netDelta), 0, 100);
  }
  return netDelta;
}

function removeThoughtWithMoodSync(pawn: Pawn, id: string): number {
  if (!Array.isArray(pawn.thoughts)) return 0;
  const idx = pawn.thoughts.findIndex((t) => t.id === id);
  if (idx === -1) return 0;
  const removed = pawn.thoughts[idx];
  pawn.thoughts.splice(idx, 1);
  const netDelta = -removed.moodDelta;
  if (netDelta !== 0) {
    pawn.targetMood = clamp(Math.round(pawn.targetMood + netDelta), 0, 100);
    pawn.mood = clamp(Math.round(pawn.mood + netDelta), 0, 100);
  }
  return netDelta;
}

function deriveRelationStatus(
  prev: RelationEdge['status'],
  opinion: number,
  sharedEvents: number
): RelationEdge['status'] {
  if (prev === 'ex') return 'ex';
  if (prev === 'spouse') return opinion < -35 ? 'ex' : 'spouse';
  if (prev === 'lover') return opinion < -20 ? 'ex' : 'lover';
  if (opinion <= -32) return 'rival';
  if (opinion >= 30) return 'friend';
  if (sharedEvents >= 1 || Math.abs(opinion) >= 8) return 'acquaintance';
  return 'stranger';
}

function getRelationOpinion(state: GameState, aId: string, bId: string): number {
  return state.relationships?.[aId]?.[bId]?.opinion ?? 0;
}

function adjustColonyRelation(
  state: GameState,
  aId: string,
  bId: string,
  delta: number,
  symmetric = true,
  bumpCourtship = false
): RelationEdge {
  if (aId === bId) {
    return { opinion: 0, status: 'stranger', lastInteractAt: state.gameTime, sharedEvents: 0 };
  }
  if (!state.relationships) state.relationships = {};
  if (!state.relationships[aId]) state.relationships[aId] = {};
  const edge: RelationEdge = state.relationships[aId][bId] ?? {
    opinion: 0,
    status: 'stranger',
    lastInteractAt: 0,
    sharedEvents: 0,
  };
  edge.opinion = clamp(Math.round(edge.opinion + delta), -100, 100);
  edge.lastInteractAt = state.gameTime;
  edge.sharedEvents += 1;
  edge.status = deriveRelationStatus(edge.status, edge.opinion, edge.sharedEvents);
  if (bumpCourtship && edge.opinion >= 22 && edge.status !== 'rival' && edge.status !== 'ex') {
    const prevCourt = edge.courtship;
    edge.courtship = {
      firstAt: prevCourt?.firstAt ?? state.gameTime,
      lastAt: state.gameTime,
      meetings: (prevCourt?.meetings ?? 0) + 1,
      nextAsk: prevCourt?.nextAsk ?? state.gameTime + SECONDS_PER_DAY,
      togetherSince: prevCourt?.togetherSince,
      interested: true,
    };
  }
  state.relationships[aId][bId] = edge;
  if (symmetric) {
    adjustColonyRelation(state, bId, aId, delta, false, bumpCourtship);
  }
  return edge;
}

function pushChronicle(
  acnState: ArchitectCleanerNightlifeState,
  entry: Omit<EveningChronicleEntry, 'id'>
): EveningChronicleEntry {
  const item: EveningChronicleEntry = {
    id: acnState.nextChronicleId++,
    ...entry,
  };
  acnState.chronicle.push(item);
  if (acnState.chronicle.length > 20) {
    acnState.chronicle = acnState.chronicle.slice(-20);
  }
  return item;
}

function pushBanter(
  acnState: ArchitectCleanerNightlifeState,
  entry: Omit<TavernBanterEntry, 'id'>
): TavernBanterEntry {
  const item: TavernBanterEntry = {
    id: acnState.nextChronicleId++,
    ...entry,
  };
  acnState.banter.push(item);
  if (acnState.banter.length > 16) {
    acnState.banter = acnState.banter.slice(-16);
  }
  return item;
}

// ---------------------------------------------------------------------------
// Room & Exterior Geometry Analysis (Supports Walled Perimeter Courtyards!)
// ---------------------------------------------------------------------------

interface RoomGeometryMap {
  width: number;
  height: number;
  /** `> 0`: indoor room ID; `-1`: exterior / open courtyard; `0`: wall/door/barrier */
  roomGrid: Int32Array;
  roomKindById: Map<number, BuildingDoorKind>;
  roomSizeById: Map<number, number>;
  centerX: number;
  centerY: number;
}

function isRoomBarrier(tile: Tile): boolean {
  const st = tile.structure?.type;
  if (st === 'wood_wall' || st === 'stone_wall' || st === 'door') return true;
  if (tile.natural === 'rock' || tile.natural === 'steel_ore') return true;
  return false;
}

function isBareExteriorRoadTerrain(terrain: Tile['terrain']): boolean {
  return terrain === 'grass' || terrain === 'dirt' || terrain === 'sand';
}

function isRoadPavedTerrain(terrain: Tile['terrain']): boolean {
  return terrain === 'wood_floor' || terrain === 'stone_floor';
}

function classifyRoomStructures(tiles: Tile[]): BuildingDoorKind {
  let hasMedBed = false;
  let hasTavern = false;
  let hasWorkshop = false;
  let hasKitchen = false;
  let hasBed = false;
  let hasMarket = false;
  let hasTemple = false;

  for (let i = 0; i < tiles.length; i++) {
    const st = tiles[i].structure?.type;
    if (!st) continue;
    if (HOSPITAL_STRUCTURES.has(st)) hasMedBed = true;
    else if (TAVERN_VENUES.has(st)) hasTavern = true;
    else if (WORKSHOP_STRUCTURES.has(st)) hasWorkshop = true;
    else if (KITCHEN_DINING_STRUCTURES.has(st)) hasKitchen = true;
    else if (st === 'bed') hasBed = true;
    else if (MARKET_STRUCTURES.has(st)) hasMarket = true;
    else if (TEMPLE_STRUCTURES.has(st)) hasTemple = true;
  }

  if (hasMedBed) return 'hospital';
  if (hasTavern) return 'tavern';
  if (hasWorkshop) return 'workshop';
  if (hasMarket && !hasBed && !hasKitchen) return 'market';
  if (hasTemple && !hasBed) return 'temple';
  if (hasBed) return 'home';
  if (hasKitchen) return 'tavern';
  return 'building';
}

function analyzeRoomGeometry(state: GameState): RoomGeometryMap {
  const w = state.width;
  const h = state.height;
  const total = w * h;
  const roomGrid = new Int32Array(total);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  const roomKindById = new Map<number, BuildingDoorKind>();
  const roomSizeById = new Map<number, number>();

  let nextRoomId = 1;
  let sumX = 0;
  let sumY = 0;
  let structCount = 0;

  for (let y = 0; y < h; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < w; x++) {
      const tile = row[x];
      if (!tile) continue;
      if (tile.structure) {
        sumX += x;
        sumY += y;
        structCount++;
      }
      const flat = y * w + x;
      if (visited[flat] || isRoomBarrier(tile)) continue;

      let head = 0;
      let tail = 0;
      visited[flat] = 1;
      queue[tail++] = flat;
      let touchesEdge = false;
      let indoorFurnishingCount = 0;
      const compTiles: Tile[] = [];

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = (cur / w) | 0;
        const ct = state.tiles[cy][cx];
        compTiles.push(ct);
        if (cx === 0 || cy === 0 || cx === w - 1 || cy === h - 1) {
          touchesEdge = true;
        }
        const st = ct.structure?.type;
        if (
          st &&
          (st === 'bed' ||
            st === 'med_bed' ||
            st === 'stove' ||
            st === 'table' ||
            st === 'shelf' ||
            TAVERN_VENUES.has(st) ||
            KITCHEN_DINING_STRUCTURES.has(st) ||
            TEMPLE_STRUCTURES.has(st) ||
            WORKSHOP_STRUCTURES.has(st))
        ) {
          indoorFurnishingCount++;
        }

        for (let d = 0; d < 4; d++) {
          const nx = cx + CARDINAL_DIRS[d][0];
          const ny = cy + CARDINAL_DIRS[d][1];
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const nFlat = ny * w + nx;
          if (visited[nFlat]) continue;
          const nt = state.tiles[ny][nx];
          if (!nt || isRoomBarrier(nt)) continue;
          visited[nFlat] = 1;
          queue[tail++] = nFlat;
        }
      }

      // Large enclosed spaces (> 140 tiles) are walled colony courtyards (exterior),
      // NOT single indoor rooms.
      const isExterior = touchesEdge || tail > 140;
      if (isExterior) {
        for (let i = 0; i < tail; i++) {
          roomGrid[queue[i]] = -1;
        }
      } else {
        const rid = nextRoomId++;
        for (let i = 0; i < tail; i++) {
          roomGrid[queue[i]] = rid;
        }
        roomSizeById.set(rid, tail);
        roomKindById.set(rid, indoorFurnishingCount > 0 ? classifyRoomStructures(compTiles) : 'building');
      }
    }
  }

  // Second pass: promote medium walled yards (>= 36 tiles with no indoor furnishings
  // that share a perimeter gate door with the outside world) to exterior courtyards!
  const candidateYardIds = new Set<number>();
  for (let y = 0; y < h; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < w; x++) {
      const tile = row[x];
      if (tile?.structure?.type !== 'door') continue;
      let seesExterior = false;
      const adjRooms: number[] = [];
      for (let d = 0; d < 4; d++) {
        const nx = x + CARDINAL_DIRS[d][0];
        const ny = y + CARDINAL_DIRS[d][1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const rg = roomGrid[ny * w + nx];
        if (rg === -1) seesExterior = true;
        else if (rg > 0) adjRooms.push(rg);
      }
      if (seesExterior) {
        for (const rid of adjRooms) {
          const size = roomSizeById.get(rid) ?? 0;
          const kind = roomKindById.get(rid);
          if (size >= 36 && kind === 'building') {
            candidateYardIds.add(rid);
          }
        }
      }
    }
  }
  if (candidateYardIds.size > 0) {
    for (let i = 0; i < total; i++) {
      if (candidateYardIds.has(roomGrid[i])) {
        roomGrid[i] = -1;
      }
    }
    for (const rid of candidateYardIds) {
      roomKindById.delete(rid);
      roomSizeById.delete(rid);
    }
  }

  const centerX = structCount > 0 ? sumX / structCount : (state.landing?.x ?? Math.floor(w / 2));
  const centerY = structCount > 0 ? sumY / structCount : (state.landing?.y ?? Math.floor(h / 2));

  return { width: w, height: h, roomGrid, roomKindById, roomSizeById, centerX, centerY };
}

// ---------------------------------------------------------------------------
// PART A: Master Architect & Road-Paving Engine
// ---------------------------------------------------------------------------

/**
 * Walk speed multiplier on paved streets (`+18%` timber boardwalk, `+28%` stone avenue).
 */
export function getPavedRoadWalkSpeedMultiplier(tile: Tile | null | undefined): number {
  if (!tile) return 1.0;
  if (tile.terrain === 'stone_floor') return round2(1 + ROAD_STONE_WALK_SPEED_BONUS);
  if (tile.terrain === 'wood_floor') return round2(1 + ROAD_TIMBER_WALK_SPEED_BONUS);
  return 1.0;
}

/**
 * Designates the best Construction / Intellect colonist as Master Colony Architect.
 * Deterministic scoring with mild incumbency stability so the title never flickers.
 */
export function assignMasterArchitect(
  state: GameState,
  acnState?: ArchitectCleanerNightlifeState
): MasterArchitectAssignment {
  const store = resolveAcnState(state, acnState);
  const living = getLivingCampColonists(state);
  const adults = living.filter((p) => !p.isYouth);
  const pool = adults.length > 0 ? adults : living;

  if (pool.length === 0) {
    const changed = store.architectPawnId !== null;
    store.architectPawnId = null;
    store.architectName = null;
    return {
      architectPawnId: null,
      architectName: null,
      constructionSkill: 0,
      intellectualSkill: 0,
      score: 0,
      changed,
      reason: 'No living colony members available for Master Architect.',
    };
  }

  const scorePawn = (p: Pawn): number => {
    const c = p.skills.construction ?? 0;
    const intel = p.skills.intellectual ?? 0;
    const cPassion = (p.passions?.construction ?? 0) * 2.5;
    const iPassion = (p.passions?.intellectual ?? 0) * 1.5;
    const builderBonus = p.roles?.builder ? 2.0 : 0;
    const incumbency = store.architectPawnId === p.id ? 2.2 : 0;
    const availabilityPenalty = p.downed ? -15 : p.mentalBreakUntil > state.gameTime ? -10 : 0;
    return round2(c * 2.2 + intel * 1.6 + cPassion + iPassion + builderBonus + incumbency + availabilityPenalty);
  };

  const ranked = pool.slice().sort((a, b) => {
    const diff = scorePawn(b) - scorePawn(a);
    if (Math.abs(diff) > 0.001) return diff;
    if ((b.skills.construction ?? 0) !== (a.skills.construction ?? 0)) {
      return (b.skills.construction ?? 0) - (a.skills.construction ?? 0);
    }
    if ((b.skills.intellectual ?? 0) !== (a.skills.intellectual ?? 0)) {
      return (b.skills.intellectual ?? 0) - (a.skills.intellectual ?? 0);
    }
    return a.id.localeCompare(b.id);
  });

  const best = ranked[0];
  const bestScore = scorePawn(best);
  const changed = store.architectPawnId !== best.id;
  store.architectPawnId = best.id;
  store.architectName = best.name;

  return {
    architectPawnId: best.id,
    architectName: best.name,
    constructionSkill: best.skills.construction ?? 0,
    intellectualSkill: best.skills.intellectual ?? 0,
    score: bestScore,
    changed,
    reason: `${best.name} leads urban planning (Construction ${best.skills.construction}, Intellect ${best.skills.intellectual}).`,
  };
}

function isTileEligibleForRoadPath(
  state: GameState,
  geom: RoomGeometryMap,
  x: number,
  y: number
): boolean {
  if (x < 0 || y < 0 || x >= geom.width || y >= geom.height) return false;
  const tile = state.tiles[y]?.[x];
  if (!tile) return false;
  // Must be exterior / courtyard (not an enclosed interior room!)
  if (geom.roomGrid[y * geom.width + x] > 0) return false;
  // Only pave bare exterior grass/dirt/sand or traverse already-paved exterior floors
  if (!isBareExteriorRoadTerrain(tile.terrain) && !isRoadPavedTerrain(tile.terrain)) {
    return false;
  }
  if (tile.natural !== 'none') return false;
  if (tile.zone === 'grow' || tile.zone === 'stockpile') return false;
  if ((tile.fire ?? 0) > 0) return false;
  if (tile.structure) {
    // Allow passing through open-walkable minimal structures only if none blocks a street;
    // avoid paving under furniture/walls/doors/traps/benches.
    return false;
  }
  return true;
}

function classifyDoorBuilding(
  state: GameState,
  geom: RoomGeometryMap,
  doorX: number,
  doorY: number
): { kind: BuildingDoorKind; apron: { x: number; y: number } | null } {
  const w = geom.width;
  const h = geom.height;
  const exteriorCandidates: Array<{ x: number; y: number; dist: number }> = [];
  const adjacentRoomKinds: BuildingDoorKind[] = [];
  let exteriorNeighbors = 0;

  for (let d = 0; d < 4; d++) {
    const nx = doorX + CARDINAL_DIRS[d][0];
    const ny = doorY + CARDINAL_DIRS[d][1];
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    const rg = geom.roomGrid[ny * w + nx];
    if (rg > 0) {
      const rk = geom.roomKindById.get(rg);
      if (rk) adjacentRoomKinds.push(rk);
    } else if (rg === -1) {
      exteriorNeighbors++;
      if (isTileEligibleForRoadPath(state, geom, nx, ny)) {
        const dist = Math.abs(nx - geom.centerX) + Math.abs(ny - geom.centerY);
        exteriorCandidates.push({ x: nx, y: ny, dist });
      }
    }
  }

  // Determine building kind:
  let kind: BuildingDoorKind = 'building';
  if (adjacentRoomKinds.length === 0 && exteriorNeighbors >= 2) {
    // Gate in a perimeter wall separating outer wilderness and courtyard!
    kind = 'perimeter_gate';
  } else if (adjacentRoomKinds.length > 0) {
    kind = adjacentRoomKinds[0];
  } else {
    // Inspect nearby radius-3 structures to classify unenclosed/partial buildings
    for (let dy = -3; dy <= 3 && kind === 'building'; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const st = state.tiles[doorY + dy]?.[doorX + dx]?.structure?.type;
        if (!st) continue;
        if (HOSPITAL_STRUCTURES.has(st)) {
          kind = 'hospital';
          break;
        }
        if (TAVERN_VENUES.has(st)) {
          kind = 'tavern';
          break;
        }
        if (PERIMETER_DEFENSE_STRUCTURES.has(st)) {
          kind = 'perimeter_gate';
          break;
        }
        if (WORKSHOP_STRUCTURES.has(st)) {
          kind = 'workshop';
          break;
        }
        if (MARKET_STRUCTURES.has(st)) {
          kind = 'market';
          break;
        }
        if (TEMPLE_STRUCTURES.has(st)) {
          kind = 'temple';
          break;
        }
        if (st === 'bed') {
          kind = 'home';
          break;
        }
      }
    }
  }

  // Pick the best exterior apron tile (closest to colony center so perimeter gates anchor inward!)
  exteriorCandidates.sort((a, b) => a.dist - b.dist || a.y - b.y || a.x - b.x);
  const apron = exteriorCandidates[0] ? { x: exteriorCandidates[0].x, y: exteriorCandidates[0].y } : null;
  return { kind, apron };
}

/**
 * Weighted 4-directional orthogonal A* / Dijkstra pathfinder with turn penalty and
 * shared-avenue reuse discount so roads form clean orthogonal street grids.
 */
function findOrthogonalStreetPath(
  state: GameState,
  geom: RoomGeometryMap,
  start: { x: number; y: number },
  goal: { x: number; y: number },
  existingRoadSet: Set<number>
): Array<{ x: number; y: number }> | null {
  const w = geom.width;
  const h = geom.height;
  const startFlat = start.y * w + start.x;
  const goalFlat = goal.y * w + goal.x;
  if (startFlat === goalFlat) return [{ x: start.x, y: start.y }];

  // State index: flat * 5 + dir (0..3 cardinal, 4 = start/none)
  const totalStates = w * h * 5;
  const gCost = new Float32Array(totalStates);
  gCost.fill(Number.POSITIVE_INFINITY);
  const parent = new Int32Array(totalStates);
  parent.fill(-1);
  const closed = new Uint8Array(totalStates);

  // Simple deterministic binary min-heap on (fCost, stateIdx)
  const heapState: number[] = [];
  const heapF: number[] = [];

  const pushHeap = (stIdx: number, fVal: number) => {
    let i = heapState.length;
    heapState.push(stIdx);
    heapF.push(fVal);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p] < fVal || (heapF[p] === fVal && heapState[p] < stIdx)) break;
      heapState[i] = heapState[p];
      heapF[i] = heapF[p];
      i = p;
    }
    heapState[i] = stIdx;
    heapF[i] = fVal;
  };

  const popHeap = (): number => {
    const top = heapState[0];
    const lastS = heapState.pop()!;
    const lastF = heapF.pop()!;
    if (heapState.length > 0) {
      let i = 0;
      const n = heapState.length;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let smallest = i;
        if (
          l < n &&
          (heapF[l] < lastF || (heapF[l] === lastF && heapState[l] < lastS))
        ) {
          smallest = l;
        }
        const curF = smallest === i ? lastF : heapF[smallest];
        const curS = smallest === i ? lastS : heapState[smallest];
        if (
          r < n &&
          (heapF[r] < curF || (heapF[r] === curF && heapState[r] < curS))
        ) {
          smallest = r;
        }
        if (smallest === i) break;
        heapState[i] = heapState[smallest];
        heapF[i] = heapF[smallest];
        i = smallest;
      }
      heapState[i] = lastS;
      heapF[i] = lastF;
    }
    return top;
  };

  const startState = startFlat * 5 + 4;
  gCost[startState] = 0;
  const h0 = Math.abs(start.x - goal.x) + Math.abs(start.y - goal.y);
  pushHeap(startState, h0 * 0.35);

  let foundState = -1;
  let expansions = 0;
  const maxExpansions = Math.min(25000, w * h * 4);

  while (heapState.length > 0 && expansions < maxExpansions) {
    const curState = popHeap();
    if (closed[curState]) continue;
    closed[curState] = 1;
    expansions++;

    const curFlat = (curState / 5) | 0;
    const curDir = curState % 5;
    if (curFlat === goalFlat) {
      foundState = curState;
      break;
    }

    const cx = curFlat % w;
    const cy = (curFlat / w) | 0;
    const curG = gCost[curState];

    for (let d = 0; d < 4; d++) {
      const nx = cx + CARDINAL_DIRS[d][0];
      const ny = cy + CARDINAL_DIRS[d][1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nFlat = ny * w + nx;
      if (nFlat !== goalFlat && !isTileEligibleForRoadPath(state, geom, nx, ny)) {
        continue;
      }

      const nTile = state.tiles[ny][nx];
      const isShared = existingRoadSet.has(nFlat) || isRoadPavedTerrain(nTile.terrain);
      let stepCost = isShared ? 0.35 : 1.0;
      if (nTile.designation !== 'none') stepCost += 0.4;
      if (curDir !== 4 && curDir !== d) stepCost += 0.45; // orthogonal straight-street bias

      const nextG = curG + stepCost;
      const nextState = nFlat * 5 + d;
      if (nextG < gCost[nextState]) {
        gCost[nextState] = nextG;
        parent[nextState] = curState;
        const hEst = (Math.abs(nx - goal.x) + Math.abs(ny - goal.y)) * 0.35;
        pushHeap(nextState, nextG + hEst);
      }
    }
  }

  if (foundState === -1) return null;

  const path: Array<{ x: number; y: number }> = [];
  let trace = foundState;
  while (trace !== -1) {
    const flat = (trace / 5) | 0;
    path.push({ x: flat % w, y: (flat / w) | 0 });
    trace = parent[trace];
  }
  path.reverse();
  return path;
}

/**
 * Scans doors of all built structures (Homes, Workshops, Market, Tavern, Hospital,
 * Temple, Perimeter Gates) and computes a clean orthogonal Paved Street Grid connecting
 * every entrance on bare exterior `'grass' | 'dirt' | 'sand'` tiles.
 */
export function planColonyRoadNetwork(
  state: GameState,
  _acnState?: ArchitectCleanerNightlifeState,
  options: PlanRoadOptions = {}
): ColonyRoadNetworkPlan {
  const geom = analyzeRoomGeometry(state);
  const w = geom.width;
  const h = geom.height;

  const doors: RoadDoorAnchor[] = [];
  for (let y = 0; y < h; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < w; x++) {
      const tile = row[x];
      if (tile?.structure?.type !== 'door') continue;
      const { kind, apron } = classifyDoorBuilding(state, geom, x, y);
      if (apron) {
        doors.push({
          doorX: x,
          doorY: y,
          apronX: apron.x,
          apronY: apron.y,
          buildingKind: kind,
        });
      }
    }
  }

  // Deterministic ordering of doors by (y, x)
  doors.sort((a, b) => a.doorY - b.doorY || a.doorX - b.doorX);

  const masonryUnlocked = Boolean(state.research?.unlocked?.stonecutting);
  const minStone = Math.max(ROAD_STONE_COST_PER_TILE, options.minStoneForAvenue ?? ROAD_STONE_COST_PER_TILE);
  const stoneAvail = state.resources.stone ?? 0;
  const stoneAvenueReady =
    options.preferStone !== undefined
      ? Boolean(options.preferStone && masonryUnlocked && stoneAvail >= ROAD_STONE_COST_PER_TILE)
      : masonryUnlocked && stoneAvail >= minStone;

  if (doors.length === 0) {
    return {
      doors: [],
      tiles: [],
      stoneAvenueReady,
      totalTiles: 0,
      alreadyPavedWood: 0,
      alreadyPavedStone: 0,
      pendingWoodTiles: 0,
      pendingStoneTiles: 0,
      upgradeToStoneTiles: 0,
      connectedDoorCount: 0,
      allDoorsConnected: true,
      estimatedWoodCost: 0,
      estimatedStoneCost: 0,
    };
  }

  // Build deterministic Prim's MST over door aprons so every building entrance connects
  // via clean shared orthogonal streets instead of redundant spaghetti paths.
  const n = doors.length;
  const inTree = new Uint8Array(n);
  // Start from the door apron closest to the colony center
  let rootIdx = 0;
  let rootDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < n; i++) {
    const d = Math.abs(doors[i].apronX - geom.centerX) + Math.abs(doors[i].apronY - geom.centerY);
    if (d < rootDist) {
      rootDist = d;
      rootIdx = i;
    }
  }
  inTree[rootIdx] = 1;

  const roadEdgeHits = new Map<number, number>();
  const roadSet = new Set<number>();
  const addCoord = (x: number, y: number) => {
    const flat = y * w + x;
    roadSet.add(flat);
    roadEdgeHits.set(flat, (roadEdgeHits.get(flat) ?? 0) + 1);
  };

  addCoord(doors[rootIdx].apronX, doors[rootIdx].apronY);
  let connectedDoors = 1;

  for (let step = 1; step < n; step++) {
    let bestU = -1;
    let bestV = -1;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let u = 0; u < n; u++) {
      if (!inTree[u]) continue;
      for (let v = 0; v < n; v++) {
        if (inTree[v]) continue;
        const manhattan =
          Math.abs(doors[u].apronX - doors[v].apronX) +
          Math.abs(doors[u].apronY - doors[v].apronY);
        if (
          manhattan < bestDist ||
          (manhattan === bestDist && (bestV === -1 || v < bestV || (v === bestV && u < bestU)))
        ) {
          bestDist = manhattan;
          bestU = u;
          bestV = v;
        }
      }
    }
    if (bestU === -1 || bestV === -1) break;
    inTree[bestV] = 1;

    const path = findOrthogonalStreetPath(
      state,
      geom,
      { x: doors[bestU].apronX, y: doors[bestU].apronY },
      { x: doors[bestV].apronX, y: doors[bestV].apronY },
      roadSet
    );
    if (path && path.length > 0) {
      connectedDoors++;
      for (let i = 0; i < path.length; i++) {
        addCoord(path[i].x, path[i].y);
      }
    }
  }

  const plannedTiles: PlannedRoadTile[] = [];
  let alreadyPavedWood = 0;
  let alreadyPavedStone = 0;
  let pendingWoodTiles = 0;
  let pendingStoneTiles = 0;
  let upgradeToStoneTiles = 0;

  const sortedFlats = Array.from(roadSet).sort((a, b) => {
    const ha = roadEdgeHits.get(a) ?? 1;
    const hb = roadEdgeHits.get(b) ?? 1;
    if (hb !== ha) return hb - ha; // main avenues first
    const ax = a % w;
    const ay = (a / w) | 0;
    const bx = b % w;
    const by = (b / w) | 0;
    const da = Math.abs(ax - geom.centerX) + Math.abs(ay - geom.centerY);
    const db = Math.abs(bx - geom.centerX) + Math.abs(by - geom.centerY);
    if (Math.abs(da - db) > 0.001) return da - db;
    return ay - by || ax - bx;
  });

  for (let i = 0; i < sortedFlats.length; i++) {
    const flat = sortedFlats[i];
    const x = flat % w;
    const y = (flat / w) | 0;
    const tile = state.tiles[y]?.[x];
    if (!tile) continue;
    const hits = roadEdgeHits.get(flat) ?? 1;
    const isMainAvenue = hits >= 2;

    if (tile.terrain === 'stone_floor') {
      alreadyPavedStone++;
      plannedTiles.push({
        x,
        y,
        currentTerrain: tile.terrain,
        targetTerrain: 'stone_floor',
        status: 'paved_stone',
        costResource: null,
        costAmount: 0,
        isMainAvenue,
        connectedEdgeCount: hits,
      });
    } else if (tile.terrain === 'wood_floor') {
      alreadyPavedWood++;
      if (stoneAvenueReady) {
        upgradeToStoneTiles++;
        plannedTiles.push({
          x,
          y,
          currentTerrain: tile.terrain,
          targetTerrain: 'stone_floor',
          status: 'upgrade_to_stone',
          costResource: 'stone',
          costAmount: ROAD_STONE_COST_PER_TILE,
          isMainAvenue,
          connectedEdgeCount: hits,
        });
      } else {
        plannedTiles.push({
          x,
          y,
          currentTerrain: tile.terrain,
          targetTerrain: 'wood_floor',
          status: 'paved_wood',
          costResource: null,
          costAmount: 0,
          isMainAvenue,
          connectedEdgeCount: hits,
        });
      }
    } else if (isBareExteriorRoadTerrain(tile.terrain)) {
      if (stoneAvenueReady) {
        pendingStoneTiles++;
        plannedTiles.push({
          x,
          y,
          currentTerrain: tile.terrain,
          targetTerrain: 'stone_floor',
          status: 'needs_stone',
          costResource: 'stone',
          costAmount: ROAD_STONE_COST_PER_TILE,
          isMainAvenue,
          connectedEdgeCount: hits,
        });
      } else {
        pendingWoodTiles++;
        plannedTiles.push({
          x,
          y,
          currentTerrain: tile.terrain,
          targetTerrain: 'wood_floor',
          status: 'needs_wood',
          costResource: 'wood',
          costAmount: ROAD_WOOD_COST_PER_TILE,
          isMainAvenue,
          connectedEdgeCount: hits,
        });
      }
    }
  }

  return {
    doors,
    tiles: plannedTiles,
    stoneAvenueReady,
    totalTiles: plannedTiles.length,
    alreadyPavedWood,
    alreadyPavedStone,
    pendingWoodTiles,
    pendingStoneTiles,
    upgradeToStoneTiles,
    connectedDoorCount: connectedDoors,
    allDoorsConnected: connectedDoors === doors.length,
    estimatedWoodCost: pendingWoodTiles * ROAD_WOOD_COST_PER_TILE,
    estimatedStoneCost: (pendingStoneTiles + upgradeToStoneTiles) * ROAD_STONE_COST_PER_TILE,
  };
}

/** Computes civic pride & colonist mood bonus from paved streets & stone avenues. */
export function computeColonyCivicPride(
  state: GameState,
  acnState?: ArchitectCleanerNightlifeState,
  existingPlan?: ColonyRoadNetworkPlan
): CivicPrideReport {
  const plan = existingPlan ?? planColonyRoadNetwork(state, acnState);
  const pavedTimberTiles = plan.tiles.filter((t) => t.currentTerrain === 'wood_floor').length;
  const pavedStoneTiles = plan.tiles.filter((t) => t.currentTerrain === 'stone_floor').length;
  const totalPaved = pavedTimberTiles + pavedStoneTiles;
  const totalPlanned = Math.max(plan.totalTiles, totalPaved);
  const coverageRatio = totalPlanned > 0 ? round2(totalPaved / totalPlanned) : 0;
  const stoneRatio = totalPlanned > 0 ? round2(pavedStoneTiles / totalPlanned) : 0;

  const civicPrideScore = clamp(
    Math.round(coverageRatio * 65 + stoneRatio * 35),
    0,
    100
  );

  let moodBonus = 0;
  let headline = 'Unpaved frontier mud paths';
  if (pavedStoneTiles >= 4 && stoneRatio >= 0.5) {
    moodBonus = 4;
    headline = `Grand Stone Avenues (${pavedStoneTiles} stone tiles, +28% speed)`;
  } else if (totalPaved >= 4 && coverageRatio >= 0.45) {
    moodBonus = 2;
    headline = `Paved Timber Boardwalks (${totalPaved} street tiles, +18% speed)`;
  } else if (totalPaved > 0) {
    moodBonus = 1;
    headline = `Early Colony Footpaths (${totalPaved} paved tiles)`;
  }

  return {
    totalPlannedTiles: totalPlanned,
    pavedTimberTiles,
    pavedStoneTiles,
    coverageRatio,
    stoneRatio,
    civicPrideScore,
    moodBonus,
    headline,
  };
}

interface InnovationBlueprintTemplate {
  key: ArchitecturalInnovationId;
  title: string;
  summary: string;
  benefit: string;
  cost: { wood: number; stone: number; steel: number };
  options: Array<{ label: string; score: number; chosen?: boolean; rejectedReason?: string }>;
}

const INNOVATION_CATALOG: readonly InnovationBlueprintTemplate[] = [
  {
    key: 'stone_courtyard_plaza',
    title: 'Stone Courtyard Plaza',
    summary:
      'Pave the central colony square in dressed stone slabs linking the tavern, dining hall, and homes.',
    benefit: '+28% town walk speed, lower outdoor mud tracking, and +4 civic pride mood.',
    cost: { wood: 0, stone: 36, steel: 0 },
    options: [
      { label: 'Stone Courtyard Plaza (36 Stone)', score: 91, chosen: true },
      { label: 'Leave bare dirt square', score: 34, rejectedReason: 'Tracks mud into homes and slows haulers' },
      { label: 'Timber planks only', score: 62, rejectedReason: 'Flammable during raid fires' },
    ],
  },
  {
    key: 'lantern_lit_main_street',
    title: 'Lantern-Lit Main Street',
    summary:
      'Install evenly spaced iron lanterns and torches along our paved main avenue for safe evening walks.',
    benefit: 'Illuminates tavern evening commutes, deters night gloom, and lifts evening morale.',
    cost: { wood: 20, stone: 6, steel: 12 },
    options: [
      { label: 'Lantern-Lit Main Street (20 Wood, 12 Steel)', score: 88, chosen: true },
      { label: 'Single central campfire', score: 48, rejectedReason: 'Leaves outer doors dark after 19:00' },
      { label: 'Wait for full solar grid', score: 54, rejectedReason: 'Delays immediate night safety' },
    ],
  },
  {
    key: 'grand_manor_expansion',
    title: 'Grand Manor Expansion',
    summary:
      'Replace cramped starter cabins with a spacious stone-and-timber residential manor facing the main street.',
    benefit: 'Boosts bedroom impressiveness, family privacy, and restful sleep recovery.',
    cost: { wood: 40, stone: 35, steel: 8 },
    options: [
      { label: 'Grand Manor Expansion (40 Wood, 35 Stone)', score: 89, chosen: true },
      { label: 'Pack extra cots into barracks', score: 39, rejectedReason: 'Causes disturbed sleep and low morale' },
      { label: 'Build scattered 3x3 shacks', score: 52, rejectedReason: 'Fragments road grid and heating' },
    ],
  },
  {
    key: 'double_gate_killbox_corridor',
    title: 'Double-Gate Killbox Corridor',
    summary:
      'Reinforce the main perimeter gate with a stone double-gate airlock and sandbag firing corridor.',
    benefit: 'Channels raiders into crossfire while protecting interior streets and homes from breaches.',
    cost: { wood: 0, stone: 45, steel: 24 },
    options: [
      { label: 'Double-Gate Killbox Corridor (45 Stone, 24 Steel)', score: 94, chosen: true },
      { label: 'Single wooden gate', score: 28, rejectedReason: 'Vulnerable to breachers and fire' },
      { label: 'Seal perimeter completely', score: 46, rejectedReason: 'Blocks trade caravans and woodcutters' },
    ],
  },
  {
    key: 'covered_market_arcade',
    title: 'Covered Market Arcade',
    summary:
      'Link storage shelves and crafting stalls beneath a paved timber-and-stone arcade next to the tavern.',
    benefit: 'Cuts hauling travel time and showcases colony craftsmanship to visiting caravans.',
    cost: { wood: 28, stone: 18, steel: 6 },
    options: [
      { label: 'Covered Market Arcade (28 Wood, 18 Stone)', score: 86, chosen: true },
      { label: 'Open-air ground stockpiles', score: 41, rejectedReason: 'Weathers supplies and lowers beauty' },
    ],
  },
  {
    key: 'sanctuary_clinic_wing',
    title: 'Sanctuary Clinic Wing',
    summary:
      'Separate the hospital ward onto a dedicated stone-floored corridor with an easy-clean entry vestibule.',
    benefit: 'Cuts post-raid hospital grime tracking and lowers patient infection risk.',
    cost: { wood: 14, stone: 28, steel: 16 },
    options: [
      { label: 'Sanctuary Clinic Wing (28 Stone, 16 Steel)', score: 90, chosen: true },
      { label: 'Keep med beds beside workshops', score: 36, rejectedReason: 'Dust and foot traffic raise infection risk' },
    ],
  },
];

function selectArchitecturalInnovation(
  state: GameState,
  acnState: ArchitectCleanerNightlifeState,
  plan: ColonyRoadNetworkPlan,
  architect: Pawn
): ArchitecturalInnovationProposal {
  const recentKeys = new Set(acnState.innovationProposals.slice(-3).map((p) => p.proposalKey));
  const leader =
    state.pawns.find((p) => p.id === state.mayorId && !p.dead) ??
    state.pawns.find((p) => p.isMayor && !p.dead) ??
    null;
  const targetName = leader && leader.id !== architect.id ? leader.name : 'Colony Council';

  // Contextual scoring with deterministic hash tie-break
  const hasPerimeterGate = plan.doors.some((d) => d.buildingKind === 'perimeter_gate');
  const hasHospital = plan.doors.some((d) => d.buildingKind === 'hospital');
  const hasPavedMainStreet = plan.alreadyPavedWood + plan.alreadyPavedStone >= 4;
  const pop = getLivingCampColonists(state).length;

  let bestTemplate = INNOVATION_CATALOG[0];
  let bestScore = -1;

  for (let i = 0; i < INNOVATION_CATALOG.length; i++) {
    const tpl = INNOVATION_CATALOG[i];
    let score = 50;
    if (recentKeys.has(tpl.key)) score -= 35;
    if (tpl.key === 'double_gate_killbox_corridor' && (state.raidsDefeated > 0 || hasPerimeterGate)) {
      score += 24;
    }
    if (tpl.key === 'stone_courtyard_plaza' && (plan.stoneAvenueReady || (state.resources.stone ?? 0) >= 24)) {
      score += 22;
    }
    if (tpl.key === 'lantern_lit_main_street' && hasPavedMainStreet) {
      score += 20;
    }
    if (tpl.key === 'grand_manor_expansion' && pop >= 4) {
      score += 18;
    }
    if (tpl.key === 'sanctuary_clinic_wing' && hasHospital) {
      score += 16;
    }
    if (tpl.key === 'covered_market_arcade' && plan.doors.length >= 3) {
      score += 14;
    }
    // Small deterministic jitter (0..7) so proposals vary cleanly across days/seeds
    score += hashAcnSeed(acnState.seed, state.day, i * 97 + acnState.nextProposalSeq) % 8;

    if (score > bestScore) {
      bestScore = score;
      bestTemplate = tpl;
    }
  }

  const seq = acnState.nextProposalSeq++;
  const costText = [
    bestTemplate.cost.wood > 0 ? `${bestTemplate.cost.wood} Wood` : '',
    bestTemplate.cost.stone > 0 ? `${bestTemplate.cost.stone} Stone` : '',
    bestTemplate.cost.steel > 0 ? `${bestTemplate.cost.steel} Steel` : '',
  ]
    .filter(Boolean)
    .join(', ');

  const situation = `${state.colonyName} has ${plan.doors.length} connected entrances and ${plan.alreadyPavedWood + plan.alreadyPavedStone} paved road tiles (Wood ${Math.floor(state.resources.wood)}, Stone ${Math.floor(state.resources.stone)}).`;
  const decision = `Propose ${bestTemplate.title} (${costText}).`;
  const actionTaken = `Drafted architectural blueprint for ${bestTemplate.title} and submitted proposal to ${targetName}.`;
  const outcome = bestTemplate.benefit;

  const aiThought: AiThoughtInput = {
    day: state.day,
    hour: state.hour,
    actorId: architect.id,
    actorName: architect.name,
    actorRole: 'specialist',
    brainSource: 'tactical_brain',
    situation,
    optionsConsidered: bestTemplate.options.map((o) => ({ ...o })),
    decision,
    actionTaken,
    outcome,
    category: 'innovation',
  };

  const aiDialogue: InterAiDialogueInput = {
    day: state.day,
    hour: state.hour,
    speakerId: architect.id,
    speakerName: architect.name,
    speakerRole: 'Master Architect',
    targetName,
    intent: 'proposal',
    message: `I drafted plans for a ${bestTemplate.title} (${costText}). ${bestTemplate.summary} Expected gain: ${bestTemplate.benefit}`,
  };

  return {
    id: `arch-prop-${state.day}-${seq}`,
    proposalKey: bestTemplate.key,
    day: state.day,
    hour: round2(state.hour),
    architectId: architect.id,
    architectName: architect.name,
    title: bestTemplate.title,
    summary: bestTemplate.summary,
    benefit: bestTemplate.benefit,
    estimatedCost: { ...bestTemplate.cost },
    aiThought,
    aiDialogue,
  };
}

/**
 * Emits an Architectural Innovation Proposal directly into an `AiMindStreamState`
 * so `AiMindFeedPanel` renders both the ranked innovation decision card and council bubble.
 */
export function emitProposalToAiMindStream(
  stream: AiMindStreamState,
  proposal: ArchitecturalInnovationProposal
): { stream: AiMindStreamState; thoughtId: number; dialogueId: number } {
  const afterThought = recordAiThought(stream, proposal.aiThought);
  const thoughtId =
    afterThought.thoughts[afterThought.thoughts.length - 1]?.id ?? stream.nextId;
  const afterDialogue = recordInterAiDialogue(afterThought, {
    ...proposal.aiDialogue,
    linkedDecisionId: thoughtId,
  });
  const dialogueId =
    afterDialogue.dialogues[afterDialogue.dialogues.length - 1]?.id ??
    afterThought.nextId;

  stream.thoughts = afterDialogue.thoughts;
  stream.dialogues = afterDialogue.dialogues;
  stream.nextId = afterDialogue.nextId;

  return { stream: afterDialogue, thoughtId, dialogueId };
}

/**
 * Steps the Master Architect:
 * 1. Ensures the best Construction/Intellect colonist is designated Master Architect.
 * 2. Plans an orthogonal Paved Street Grid connecting every building entrance on bare exterior
 *    `'grass' | 'dirt' | 'sand'` tiles.
 * 3. Executes a real-cost paving batch (`2 Wood/tile` for `wood_floor`, `3 Stone/tile` for
 *    `stone_floor` once Stonecutting/Masonry & Stone reserves allow — ZERO free tiles!).
 * 4. Applies civic pride mood bonuses when streets take shape.
 * 5. Emits periodic Architectural Innovation Proposals readable in `AiMindFeedPanel`.
 */
export function stepArchitectRoadAndInnovation(
  state: GameState,
  acnState: ArchitectCleanerNightlifeState,
  options: ArchitectStepOptions = {}
): ArchitectStepResult {
  const architect = assignMasterArchitect(state, acnState);
  const plan = planColonyRoadNetwork(state, acnState, { preferStone: options.preferStone });

  const makeSkipped = (
    skippedReason: NonNullable<ArchitectStepResult['skippedReason']>,
    summaryLine: string
  ): ArchitectStepResult => ({
    ran: false,
    skippedReason,
    architect,
    plan,
    pavedWoodCount: 0,
    pavedStoneCount: 0,
    upgradedToStoneCount: 0,
    woodSpent: 0,
    stoneSpent: 0,
    pavedCoords: [],
    shortfallReason: null,
    innovationProposal: null,
    aiMindLinked: false,
    civicPride: computeColonyCivicPride(state, acnState, plan),
    summaryLine,
  });

  if (state.gameOver || state.victory) {
    return makeSkipped('game_ended', 'Architect paving halted: game has ended.');
  }
  if (hasActiveColonyRaid(state)) {
    return makeSkipped('active_raid', 'Architect road paving paused during active raid.');
  }
  if (!architect.architectPawnId) {
    return makeSkipped('no_architect', 'No Master Architect assigned.');
  }

  const architectPawn = state.pawns.find((p) => p.id === architect.architectPawnId) ?? null;
  if (!architectPawn || !isPawnOperationalForDuty(state, architectPawn)) {
    return makeSkipped(
      'architect_unavailable',
      `${architect.architectName ?? 'Master Architect'} is currently unavailable for road works.`
    );
  }

  const batchCap = Math.max(1, Math.floor(options.batchCap ?? ROAD_DEFAULT_BATCH_CAP));
  let pavedWoodCount = 0;
  let pavedStoneCount = 0;
  let upgradedToStoneCount = 0;
  let woodSpent = 0;
  let stoneSpent = 0;
  const pavedCoords: Array<{ x: number; y: number; terrain: 'wood_floor' | 'stone_floor' }> = [];
  let shortfallReason: string | null = null;

  // Priority order:
  // 1. Bare unpaved street tiles first (connect every building entrance!)
  // 2. Upgrade existing wood_floor streets to stone_floor avenues once masonry allows.
  const orderedWork = plan.tiles
    .filter(
      (t) =>
        t.status === 'needs_wood' ||
        t.status === 'needs_stone' ||
        t.status === 'upgrade_to_stone'
    )
    .sort((a, b) => {
      const rank = (s: PlannedRoadStatus) =>
        s === 'needs_stone' || s === 'needs_wood' ? 0 : 1;
      const rDiff = rank(a.status) - rank(b.status);
      if (rDiff !== 0) return rDiff;
      if (a.isMainAvenue !== b.isMainAvenue) return a.isMainAvenue ? -1 : 1;
      return a.y - b.y || a.x - b.x;
    });

  for (let i = 0; i < orderedWork.length && pavedCoords.length < batchCap; i++) {
    const item = orderedWork[i];
    const tile = state.tiles[item.y]?.[item.x];
    if (!tile) continue;

    if (item.status === 'needs_stone' || item.status === 'upgrade_to_stone') {
      const availStone = state.resources.stone ?? 0;
      if (availStone >= ROAD_STONE_COST_PER_TILE) {
        state.resources.stone = Math.max(0, availStone - ROAD_STONE_COST_PER_TILE);
        const wasWood = tile.terrain === 'wood_floor';
        tile.terrain = 'stone_floor';
        stoneSpent += ROAD_STONE_COST_PER_TILE;
        if (wasWood) upgradedToStoneCount++;
        else pavedStoneCount++;
        acnState.totalStoneRoadsPaved++;
        acnState.totalStoneSpentOnRoads += ROAD_STONE_COST_PER_TILE;
        pavedCoords.push({ x: item.x, y: item.y, terrain: 'stone_floor' });
      } else if (
        item.status === 'needs_stone' &&
        isBareExteriorRoadTerrain(tile.terrain) &&
        (state.resources.wood ?? 0) >= ROAD_WOOD_COST_PER_TILE
      ) {
        // Fallback to real-cost timber boardwalk on bare ground if stone ran out mid-batch
        state.resources.wood = Math.max(0, (state.resources.wood ?? 0) - ROAD_WOOD_COST_PER_TILE);
        tile.terrain = 'wood_floor';
        woodSpent += ROAD_WOOD_COST_PER_TILE;
        pavedWoodCount++;
        acnState.totalWoodRoadsPaved++;
        acnState.totalWoodSpentOnRoads += ROAD_WOOD_COST_PER_TILE;
        pavedCoords.push({ x: item.x, y: item.y, terrain: 'wood_floor' });
      } else {
        shortfallReason = `Insufficient Stone (need ${ROAD_STONE_COST_PER_TILE} Stone/tile for stone avenues).`;
      }
    } else if (item.status === 'needs_wood') {
      const availWood = state.resources.wood ?? 0;
      if (availWood >= ROAD_WOOD_COST_PER_TILE) {
        state.resources.wood = Math.max(0, availWood - ROAD_WOOD_COST_PER_TILE);
        tile.terrain = 'wood_floor';
        woodSpent += ROAD_WOOD_COST_PER_TILE;
        pavedWoodCount++;
        acnState.totalWoodRoadsPaved++;
        acnState.totalWoodSpentOnRoads += ROAD_WOOD_COST_PER_TILE;
        pavedCoords.push({ x: item.x, y: item.y, terrain: 'wood_floor' });
      } else {
        shortfallReason = `Insufficient Wood (need ${ROAD_WOOD_COST_PER_TILE} Wood/tile for timber boardwalks).`;
      }
    }
  }

  if (pavedCoords.length > 0) {
    state.gridVersion = (state.gridVersion ?? 0) + 1;
    state.stats.structuresBuilt = (state.stats.structuresBuilt ?? 0) + pavedCoords.length;
    if (architectPawn.lifeStats) {
      architectPawn.lifeStats.structuresBuilt += pavedCoords.length;
    }
    architectPawn.skills.construction = round2(
      Math.min(20, (architectPawn.skills.construction ?? 0) + pavedCoords.length * 0.04)
    );
    const last = pavedCoords[pavedCoords.length - 1];
    architectPawn.job = {
      type: 'build',
      targetX: last.x,
      targetY: last.y,
      label:
        last.terrain === 'stone_floor'
          ? 'Paving Stone Avenue'
          : 'Laying Timber Boardwalk',
    };
    const totalStoneThisStep = pavedStoneCount + upgradedToStoneCount;
    const roadMsg =
      totalStoneThisStep > 0 && pavedWoodCount > 0
        ? `${architectPawn.name} paved ${pavedWoodCount} timber boardwalk tiles (${woodSpent} Wood) and ${totalStoneThisStep} stone avenue tiles (${stoneSpent} Stone).`
        : totalStoneThisStep > 0
          ? `${architectPawn.name} paved ${totalStoneThisStep} stone avenue tile${totalStoneThisStep === 1 ? '' : 's'} (${stoneSpent} Stone).`
          : `${architectPawn.name} laid ${pavedWoodCount} timber boardwalk tile${pavedWoodCount === 1 ? '' : 's'} (${woodSpent} Wood).`;
    pushChronicle(acnState, {
      day: state.day,
      hour: round2(state.hour),
      kind: 'architect',
      venue: null,
      participantNames: [architectPawn.name],
      text: roadMsg,
    });
  }

  // Recompute plan & civic pride after paving
  const updatedPlan = planColonyRoadNetwork(state, acnState, { preferStone: options.preferStone });
  const civicPride = computeColonyCivicPride(state, acnState, updatedPlan);

  if (civicPride.moodBonus >= 2) {
    const label = civicPride.moodBonus >= 4 ? 'Grand Stone Avenues' : 'Paved Colony Streets';
    const colonists = getLivingCampColonists(state);
    for (let i = 0; i < colonists.length; i++) {
      upsertThoughtWithMoodSync(
        colonists[i],
        'architect_paved_streets',
        label,
        civicPride.moodBonus,
        SECONDS_PER_DAY,
        state.gameTime
      );
    }
  }

  // Emit periodic Architectural Innovation Proposal readable in AiMindFeedPanel
  let innovationProposal: ArchitecturalInnovationProposal | null = null;
  let aiMindLinked = false;
  const cooldownDays = Math.max(1, options.innovationCooldownDays ?? 1);
  const shouldEmitInnovation =
    options.emitInnovation !== false &&
    (acnState.lastInnovationDay === 0 || state.day - acnState.lastInnovationDay >= cooldownDays);

  if (shouldEmitInnovation) {
    innovationProposal = selectArchitecturalInnovation(state, acnState, updatedPlan, architectPawn);
    acnState.lastInnovationDay = state.day;
    acnState.innovationProposals.push(innovationProposal);
    if (acnState.innovationProposals.length > 8) {
      acnState.innovationProposals = acnState.innovationProposals.slice(-8);
    }
    if (options.aiMindStream) {
      emitProposalToAiMindStream(options.aiMindStream, innovationProposal);
      aiMindLinked = true;
    }
  }

  const summaryLine =
    pavedCoords.length > 0
      ? `Architect ${architectPawn.name} paved ${pavedCoords.length} road tile(s) (Wood -${woodSpent}, Stone -${stoneSpent}); civic pride ${civicPride.civicPrideScore}/100.`
      : shortfallReason
        ? `Architect ${architectPawn.name} paused paving: ${shortfallReason}`
        : `Architect ${architectPawn.name} reviewed street grid (${civicPride.headline}).`;

  return {
    ran: true,
    architect,
    plan: updatedPlan,
    pavedWoodCount,
    pavedStoneCount,
    upgradedToStoneCount,
    woodSpent,
    stoneSpent,
    pavedCoords,
    shortfallReason,
    innovationProposal,
    aiMindLinked,
    civicPride,
    summaryLine,
  };
}

// ---------------------------------------------------------------------------
// PART B: Dedicated Post-Raid Colony Cleaner / Janitor
// ---------------------------------------------------------------------------

/**
 * Designates a dedicated Colony Cleaner / Steward of Sanitation,
 * or assigns a deterministic daily rotating sanitation shift when colony population <= 4.
 */
export function assignColonyCleaner(
  state: GameState,
  acnState?: ArchitectCleanerNightlifeState
): ColonyCleanerAssignment {
  const store = resolveAcnState(state, acnState);
  const living = getLivingCampColonists(state);
  const adults = living.filter((p) => !p.isYouth);
  const pool = (adults.length > 0 ? adults : living).filter((p) => !p.downed);

  if (pool.length === 0) {
    store.cleanerPawnId = null;
    store.cleanerName = null;
    store.cleanerMode = 'none';
    store.cleanerShiftDay = state.day;
    return {
      cleanerPawnId: null,
      cleanerName: null,
      mode: 'none',
      shiftDay: state.day,
      populationCount: living.length,
      reason: 'No able colonists available for sanitation shift.',
    };
  }

  // Rotating shift when colony adult population <= 4
  if (living.length <= CLEANER_ROTATION_MAX_POP) {
    const nonArchitect = pool.filter((p) => p.id !== store.architectPawnId);
    const rotationPool = nonArchitect.length > 0 ? nonArchitect : pool;
    const dayIdx = Math.max(0, Math.floor(state.day) - 1) % rotationPool.length;
    const chosen = rotationPool[dayIdx];
    store.cleanerPawnId = chosen.id;
    store.cleanerName = chosen.name;
    store.cleanerMode = 'rotating_shift';
    store.cleanerShiftDay = state.day;
    return {
      cleanerPawnId: chosen.id,
      cleanerName: chosen.name,
      mode: 'rotating_shift',
      shiftDay: state.day,
      populationCount: living.length,
      reason: `Small camp (pop ${living.length} <= ${CLEANER_ROTATION_MAX_POP}): ${chosen.name} takes Day ${state.day} rotating sanitation shift.`,
    };
  }

  // Dedicated Steward of Sanitation when pop > 4
  const scoreCleaner = (p: Pawn): number => {
    let score = 40;
    if (p.roles?.hauler) score += 16;
    if (p.id === store.architectPawnId) score -= 24;
    if (p.isMayor) score -= 12;
    // Prefer colonists who aren't the sole top doctor/researcher so specialists stay focused
    score -= (p.skills.medical ?? 0) * 1.2;
    score -= (p.skills.intellectual ?? 0) * 0.8;
    if (p.hasBionic) score += 10;
    if (p.trait === 'Steadfast' || p.trait === 'Hardworking' || p.trait === 'Kind') score += 8;
    if (store.cleanerPawnId === p.id && store.cleanerMode === 'dedicated_janitor') score += 4;
    return round2(score);
  };

  const ranked = pool.slice().sort((a, b) => {
    const diff = scoreCleaner(b) - scoreCleaner(a);
    if (Math.abs(diff) > 0.001) return diff;
    return a.id.localeCompare(b.id);
  });
  const chosen = ranked[0];
  store.cleanerPawnId = chosen.id;
  store.cleanerName = chosen.name;
  store.cleanerMode = 'dedicated_janitor';
  store.cleanerShiftDay = state.day;

  return {
    cleanerPawnId: chosen.id,
    cleanerName: chosen.name,
    mode: 'dedicated_janitor',
    shiftDay: state.day,
    populationCount: living.length,
    reason: `${chosen.name} serves as dedicated Steward of Sanitation.`,
  };
}

/**
 * Records a real filth event (raid blood splatter, fire ash/soot, breach rubble, or domestic grime)
 * onto a map tile and tags its provenance for accurate sanitation prioritization.
 */
export function registerColonyFilthEvent(
  acnState: ArchitectCleanerNightlifeState,
  state: GameState,
  x: number,
  y: number,
  amount: number,
  source: FilthSource
): number {
  const tile = state.tiles[y]?.[x];
  if (!tile || amount <= 0) return 0;
  tile.filth = round2(clamp((tile.filth ?? 0) + amount, 0, 1));

  const existingIdx = acnState.filthTags.findIndex((t) => t.x === x && t.y === y);
  const tag: FilthSourceTag = { x, y, source, day: state.day };
  if (existingIdx >= 0) {
    acnState.filthTags[existingIdx] = tag;
  } else {
    acnState.filthTags.push(tag);
    if (acnState.filthTags.length > 32) {
      acnState.filthTags = acnState.filthTags.slice(-32);
    }
  }
  return tile.filth;
}

function classifySanitationZoneForTile(
  state: GameState,
  geom: RoomGeometryMap,
  x: number,
  y: number
): SanitationZone | null {
  const tile = state.tiles[y]?.[x];
  if (!tile) return null;
  const flat = y * geom.width + x;
  const rid = geom.roomGrid[flat];

  // Check exact tile structure first
  const st = tile.structure?.type;
  if (st && HOSPITAL_STRUCTURES.has(st)) return 'hospital';
  if (st && KITCHEN_DINING_STRUCTURES.has(st)) return 'kitchen';
  if (st === 'bed') return 'bedroom';

  // If tile is inside an enclosed room, check room contents precisely
  if (rid > 0) {
    let hasMed = false;
    let hasKitchen = false;
    let hasBed = false;
    // Scan tiles belonging to the same room within bounding window around (x, y)
    const minY = Math.max(0, y - 12);
    const maxY = Math.min(geom.height - 1, y + 12);
    const minX = Math.max(0, x - 12);
    const maxX = Math.min(geom.width - 1, x + 12);
    for (let ry = minY; ry <= maxY; ry++) {
      for (let rx = minX; rx <= maxX; rx++) {
        if (geom.roomGrid[ry * geom.width + rx] !== rid) continue;
        const rst = state.tiles[ry][rx].structure?.type;
        if (!rst) continue;
        if (HOSPITAL_STRUCTURES.has(rst)) hasMed = true;
        else if (KITCHEN_DINING_STRUCTURES.has(rst)) hasKitchen = true;
        else if (rst === 'bed') hasBed = true;
      }
    }
    if (hasMed) return 'hospital';
    if (hasKitchen) return 'kitchen';
    if (hasBed) return 'bedroom';
    return 'bedroom'; // Indoor home/hall rooms still outrank exterior roads
  }

  // Open-air or doorway proximity check (radius 2) for unenclosed medical/kitchen/bed spots
  let nearMed = false;
  let nearKitchen = false;
  let nearBed = false;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const nt = state.tiles[y + dy]?.[x + dx];
      const nst = nt?.structure?.type;
      if (!nst) continue;
      // Only adopt open-air proximity when not separated by an indoor wall
      const nRid = geom.roomGrid[(y + dy) * geom.width + (x + dx)];
      if (nRid > 0 && rid !== nRid && st !== 'door') continue;
      if (HOSPITAL_STRUCTURES.has(nst)) nearMed = true;
      else if (KITCHEN_DINING_STRUCTURES.has(nst)) nearKitchen = true;
      else if (nst === 'bed') nearBed = true;
    }
  }
  if (nearMed) return 'hospital';
  if (nearKitchen) return 'kitchen';
  if (nearBed) return 'bedroom';

  // Paved roads, doors, or central colony courtyard within radius 14
  const distFromCenter = Math.hypot(x - geom.centerX, y - geom.centerY);
  if (isRoadPavedTerrain(tile.terrain) || st === 'door' || distFromCenter <= 14) {
    return 'courtyard_road';
  }
  return null;
}

function inferFilthSource(
  state: GameState,
  tagMap: Map<number, FilthSource>,
  x: number,
  y: number,
  filth: number
): FilthSource {
  const flat = y * state.width + x;
  const tagged = tagMap.get(flat);
  if (tagged) return tagged;

  const tile = state.tiles[y]?.[x];
  if (!tile) return 'domestic';

  // Fire / ash detection
  if ((tile.fire ?? 0) > 0) return 'fire_ash';
  for (let d = 0; d < 4; d++) {
    const nt = state.tiles[y + CARDINAL_DIRS[d][1]]?.[x + CARDINAL_DIRS[d][0]];
    if ((nt?.fire ?? 0) > 0) return 'fire_ash';
  }

  // Rubble / breach detection
  if (tile.structure && tile.structure.hp < tile.structure.maxHp * 0.85) return 'rubble';
  for (let d = 0; d < 4; d++) {
    const nt = state.tiles[y + CARDINAL_DIRS[d][1]]?.[x + CARDINAL_DIRS[d][0]];
    if (
      nt?.structure &&
      (nt.structure.type === 'wood_wall' || nt.structure.type === 'stone_wall' || nt.structure.type === 'door') &&
      nt.structure.hp < nt.structure.maxHp * 0.85
    ) {
      return 'rubble';
    }
  }

  // Raid blood detection (wounded/bleeding/dead pawn nearby or heavy splatter)
  for (let i = 0; i < state.pawns.length; i++) {
    const p = state.pawns[i];
    if ((p.dead || p.bleeding > 0 || p.hp < p.maxHp * 0.8) && Math.hypot(p.x - x, p.y - y) <= 2.5) {
      return 'raid_blood';
    }
  }
  if (filth >= 0.55) return 'raid_blood';

  return 'domestic';
}

const ZONE_PRIORITY_BASE: Readonly<Record<SanitationZone, number>> = {
  hospital: 400,
  kitchen: 300,
  bedroom: 200,
  courtyard_road: 100,
};

const SOURCE_PRIORITY_BONUS: Readonly<Record<FilthSource, number>> = {
  raid_blood: 8,
  rubble: 6,
  fire_ash: 4,
  domestic: 1,
};

/**
 * Scans all real `tile.filth` across Hospital, Kitchen/Dining, Bedrooms/Homes, and
 * Main Roads/Courtyard, returning prioritized `FilthHotspot`s strictly ordered:
 * 1. Hospital / Med Beds -> 2. Kitchen / Stove / Dining -> 3. Bedrooms / Homes -> 4. Roads & Courtyard.
 */
export function scanFilthyColonyZones(
  state: GameState,
  acnState?: ArchitectCleanerNightlifeState
): FilthHotspot[] {
  const store = resolveAcnState(state, acnState);
  const geom = analyzeRoomGeometry(state);

  const tagMap = new Map<number, FilthSource>();
  for (let i = 0; i < store.filthTags.length; i++) {
    const t = store.filthTags[i];
    tagMap.set(t.y * state.width + t.x, t.source);
  }

  const hotspots: FilthHotspot[] = [];
  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < state.width; x++) {
      const tile = row[x];
      const filth = clamp(tile?.filth ?? 0, 0, 1);
      if (filth <= 0.01) continue;
      if ((tile.fire ?? 0) > 0.05) continue; // Don't mop actively burning tiles
      const zone = classifySanitationZoneForTile(state, geom, x, y);
      if (!zone) continue;

      const source = inferFilthSource(state, tagMap, x, y, filth);
      // Strict non-overlapping tier bands: Hospital (400+) > Kitchen (300+) > Bedroom (200+) > Courtyard (100+)
      const priority =
        ZONE_PRIORITY_BASE[zone] +
        SOURCE_PRIORITY_BONUS[source] +
        Math.round(filth * 15);

      hotspots.push({
        x,
        y,
        filth: round2(filth),
        source,
        zone,
        priority,
      });
    }
  }

  hotspots.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (b.filth !== a.filth) return b.filth - a.filth;
    const da = Math.abs(a.x - geom.centerX) + Math.abs(a.y - geom.centerY);
    const db = Math.abs(b.x - geom.centerX) + Math.abs(b.y - geom.centerY);
    if (Math.abs(da - db) > 0.001) return da - db;
    return a.y - b.y || a.x - b.x;
  });

  return hotspots;
}

/**
 * Evaluates real hospital infection risk, kitchen food-poisoning risk, and indoor mood
 * effects directly from actual `tile.filth` values across colony zones.
 */
export function evaluateColonySanitationHealth(
  state: GameState,
  acnState?: ArchitectCleanerNightlifeState,
  applyThoughts = false
): ColonySanitationReport {
  const hotspots = scanFilthyColonyZones(state, acnState);

  let hospitalSum = 0;
  let hospitalCount = 0;
  let kitchenSum = 0;
  let kitchenCount = 0;
  let bedroomSum = 0;
  let bedroomCount = 0;
  let courtyardSum = 0;
  let courtyardCount = 0;
  let hasIndoorBloodOrHeavyFilth = false;

  for (let i = 0; i < hotspots.length; i++) {
    const h = hotspots[i];
    if (h.zone === 'hospital') {
      hospitalSum += h.filth;
      hospitalCount++;
      if (h.source === 'raid_blood' || h.filth >= 0.45) hasIndoorBloodOrHeavyFilth = true;
    } else if (h.zone === 'kitchen') {
      kitchenSum += h.filth;
      kitchenCount++;
      if (h.source === 'raid_blood' || h.filth >= 0.45) hasIndoorBloodOrHeavyFilth = true;
    } else if (h.zone === 'bedroom') {
      bedroomSum += h.filth;
      bedroomCount++;
      if (h.source === 'raid_blood' || h.filth >= 0.45) hasIndoorBloodOrHeavyFilth = true;
    } else {
      courtyardSum += h.filth;
      courtyardCount++;
    }
  }

  const hospitalAvgFilth = hospitalCount > 0 ? round2(hospitalSum / hospitalCount) : 0;
  const kitchenAvgFilth = kitchenCount > 0 ? round2(kitchenSum / kitchenCount) : 0;
  const homeAvgFilth = bedroomCount > 0 ? round2(bedroomSum / bedroomCount) : 0;
  const courtyardAvgFilth = courtyardCount > 0 ? round2(courtyardSum / courtyardCount) : 0;

  // Real risk formulas grounded in actual zone filth
  const infectionRiskPct = clamp(
    Math.round(hospitalSum * 18 + hospitalAvgFilth * 12),
    0,
    35
  );
  const foodPoisonRiskPct = clamp(
    Math.round(kitchenSum * 16 + kitchenAvgFilth * 10),
    0,
    30
  );

  const weightedFilthPenalty =
    hospitalSum * 24 + kitchenSum * 18 + bedroomSum * 14 + courtyardSum * 6;
  const cleanlinessScore = clamp(Math.round(100 - weightedFilthPenalty), 0, 100);
  const indoorHotspotCount = hospitalCount + kitchenCount + bedroomCount;
  const isSpotless = indoorHotspotCount === 0 && courtyardSum <= 0.15;

  let appliedThoughtId: 'sanitation_spotless_home' | 'sanitation_filthy_floors' | null = null;
  let appliedMoodDelta = 0;

  if (hasIndoorBloodOrHeavyFilth || homeAvgFilth >= 0.35 || hospitalAvgFilth >= 0.4 || kitchenAvgFilth >= 0.4) {
    appliedThoughtId = 'sanitation_filthy_floors';
    appliedMoodDelta = -8;
  } else if (indoorHotspotCount === 0) {
    appliedThoughtId = 'sanitation_spotless_home';
    appliedMoodDelta = 4;
  }

  if (applyThoughts) {
    const colonists = getLivingCampColonists(state);
    for (let i = 0; i < colonists.length; i++) {
      const p = colonists[i];
      if (appliedThoughtId === 'sanitation_filthy_floors') {
        removeThoughtWithMoodSync(p, 'sanitation_spotless_home');
        upsertThoughtWithMoodSync(
          p,
          'sanitation_filthy_floors',
          'Filthy Bloodstained Floors',
          -8,
          SECONDS_PER_DAY,
          state.gameTime
        );
      } else if (appliedThoughtId === 'sanitation_spotless_home') {
        removeThoughtWithMoodSync(p, 'sanitation_filthy_floors');
        upsertThoughtWithMoodSync(
          p,
          'sanitation_spotless_home',
          'Spotless Home',
          4,
          SECONDS_PER_DAY,
          state.gameTime
        );
      } else {
        removeThoughtWithMoodSync(p, 'sanitation_filthy_floors');
        removeThoughtWithMoodSync(p, 'sanitation_spotless_home');
      }
    }
  }

  const summaryLine = isSpotless
    ? 'Spotless colony floors (0% filth infection/food-poison risk, +4 Spotless Home mood).'
    : `${hotspots.length} filthy tile(s) (Hospital ${hospitalCount}, Kitchen ${kitchenCount}, Homes ${bedroomCount}, Streets ${courtyardCount}); infection +${infectionRiskPct}%, food-poison +${foodPoisonRiskPct}%.`;

  return {
    hotspotCount: hotspots.length,
    hospitalHotspots: hospitalCount,
    kitchenHotspots: kitchenCount,
    bedroomHotspots: bedroomCount,
    courtyardHotspots: courtyardCount,
    hospitalAvgFilth,
    kitchenAvgFilth,
    homeAvgFilth,
    courtyardAvgFilth,
    infectionRiskPct,
    foodPoisonRiskPct,
    cleanlinessScore,
    appliedThoughtId,
    appliedMoodDelta,
    isSpotless,
    summaryLine,
  };
}

const SOURCE_LABELS: Readonly<Record<FilthSource, string>> = {
  raid_blood: 'raid blood',
  fire_ash: 'fire ash & soot',
  rubble: 'breach rubble',
  domestic: 'grime',
};

const ZONE_LABELS: Readonly<Record<SanitationZone, string>> = {
  hospital: 'Hospital',
  kitchen: 'Kitchen & Dining',
  bedroom: 'Family Quarters',
  courtyard_road: 'Main Streets & Courtyard',
};

/**
 * Executes a real sanitation shift for `cleanerPawn` over `dtSeconds`, scrubbing real
 * `tile.filth` strictly in priority order (Hospital > Kitchen > Homes > Courtyard) down to 0,
 * lifting infection/food-poisoning risks and flipping colonist mood to "Spotless Home (+4)".
 */
export function stepColonyCleaningShift(
  state: GameState,
  cleanerPawn: Pawn | null | undefined,
  dtSeconds: number,
  acnState?: ArchitectCleanerNightlifeState
): CleaningShiftResult {
  const store = resolveAcnState(state, acnState);
  const beforeReport = evaluateColonySanitationHealth(state, store, false);

  const makeSkipped = (
    skippedReason: NonNullable<CleaningShiftResult['skippedReason']>
  ): CleaningShiftResult => {
    const afterReport = evaluateColonySanitationHealth(
      state,
      store,
      skippedReason === 'already_spotless'
    );
    return {
      ran: false,
      skippedReason,
      cleanerPawnId: cleanerPawn?.id ?? null,
      cleanerName: cleanerPawn?.name ?? null,
      tilesCleaned: 0,
      tilesPartiallyScrubbed: 0,
      filthRemoved: 0,
      cleanedHotspots: [],
      remainingHotspots: afterReport.hotspotCount,
      infectionRiskBeforePct: beforeReport.infectionRiskPct,
      infectionRiskAfterPct: afterReport.infectionRiskPct,
      foodPoisonRiskBeforePct: beforeReport.foodPoisonRiskPct,
      foodPoisonRiskAfterPct: afterReport.foodPoisonRiskPct,
      sanitationReport: afterReport,
      chronicleLine: null,
    };
  };

  if (state.gameOver || state.victory) return makeSkipped('game_ended');
  if (hasActiveColonyRaid(state)) return makeSkipped('active_raid');
  if (!cleanerPawn) return makeSkipped('no_cleaner');
  if (!isPawnOperationalForDuty(state, cleanerPawn) || cleanerPawn.rest < 15) {
    return makeSkipped('cleaner_unavailable');
  }
  if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return makeSkipped('zero_dt');

  const hotspots = scanFilthyColonyZones(state, store);
  if (hotspots.length === 0) {
    if (cleanerPawn.job?.type === 'clean') {
      cleanerPawn.job = { type: 'idle', label: 'Idle' };
    }
    return makeSkipped('already_spotless');
  }

  // Compute scrub rate per second (affected by bionics, traits, and hangover speed)
  let scrubPerSec = 0.45;
  if (cleanerPawn.hasBionic) scrubPerSec *= 1.25;
  if (cleanerPawn.trait === 'Steadfast' || cleanerPawn.trait === 'Hardworking') scrubPerSec *= 1.15;
  const nightlifeMods = getPawnNightlifeModifiers(store, cleanerPawn.id, state);
  scrubPerSec *= nightlifeMods.moveSpeedMultiplier;

  let scrubBudget = scrubPerSec * dtSeconds;
  let tilesCleaned = 0;
  let tilesPartiallyScrubbed = 0;
  let filthRemoved = 0;
  const cleanedHotspots: FilthHotspot[] = [];
  const zonesTouched = new Set<SanitationZone>();
  const sourcesTouched = new Set<FilthSource>();

  for (let i = 0; i < hotspots.length && scrubBudget > 0.001; i++) {
    const hs = hotspots[i];
    const tile = state.tiles[hs.y]?.[hs.x];
    if (!tile || (tile.filth ?? 0) <= 0.005) continue;

    const currentFilth = clamp(tile.filth ?? 0, 0, 1);
    const removed = Math.min(currentFilth, scrubBudget);
    const nextFilth = currentFilth - removed <= 0.005 ? 0 : round2(currentFilth - removed);

    tile.filth = nextFilth;
    scrubBudget = Math.max(0, scrubBudget - removed);
    filthRemoved += currentFilth - nextFilth;
    zonesTouched.add(hs.zone);
    sourcesTouched.add(hs.source);

    cleanerPawn.job = {
      type: 'clean',
      targetX: hs.x,
      targetY: hs.y,
      progress: round2(1 - nextFilth),
      progressMax: 1,
      label: `Scrubbing ${ZONE_LABELS[hs.zone]} (${SOURCE_LABELS[hs.source]})`,
    };

    if (nextFilth === 0) {
      tilesCleaned++;
      store.totalTilesScrubbed++;
      cleanedHotspots.push({ ...hs, filth: 0 });
      // Prune cleared filth source tag
      const tagIdx = store.filthTags.findIndex((t) => t.x === hs.x && t.y === hs.y);
      if (tagIdx >= 0) store.filthTags.splice(tagIdx, 1);
    } else {
      tilesPartiallyScrubbed++;
    }
  }

  filthRemoved = round2(filthRemoved);
  store.totalFilthRemoved = round2(store.totalFilthRemoved + filthRemoved);

  // Re-evaluate sanitation health and update colonist thoughts (+4 Spotless Home vs -8 Filthy)
  const afterReport = evaluateColonySanitationHealth(state, store, true);

  let chronicleLine: string | null = null;
  if (afterReport.isSpotless && tilesCleaned > 0) {
    cleanerPawn.job = { type: 'idle', label: 'Idle' };
    const sourceText = Array.from(sourcesTouched)
      .map((s) => SOURCE_LABELS[s])
      .join(', ');
    chronicleLine = `${cleanerPawn.name} finished scrubbing ${tilesCleaned} tile${tilesCleaned === 1 ? '' : 's'} of ${sourceText}; the colony shines spotless (+4 Mood).`;
    pushChronicle(store, {
      day: state.day,
      hour: round2(state.hour),
      kind: 'sanitation',
      venue: null,
      participantNames: [cleanerPawn.name],
      text: chronicleLine,
    });
  } else if (tilesCleaned > 0) {
    const topZone = Array.from(zonesTouched)[0];
    chronicleLine = `${cleanerPawn.name} scrubbed ${tilesCleaned} tile${tilesCleaned === 1 ? '' : 's'} in ${ZONE_LABELS[topZone]}.`;
  }

  return {
    ran: true,
    cleanerPawnId: cleanerPawn.id,
    cleanerName: cleanerPawn.name,
    tilesCleaned,
    tilesPartiallyScrubbed,
    filthRemoved,
    cleanedHotspots,
    remainingHotspots: afterReport.hotspotCount,
    infectionRiskBeforePct: beforeReport.infectionRiskPct,
    infectionRiskAfterPct: afterReport.infectionRiskPct,
    foodPoisonRiskBeforePct: beforeReport.foodPoisonRiskPct,
    foodPoisonRiskAfterPct: afterReport.foodPoisonRiskPct,
    sanitationReport: afterReport,
    chronicleLine,
  };
}

// ---------------------------------------------------------------------------
// PART C: Living Evening Nightlife, Drinking & Tavern Have-Fun
// ---------------------------------------------------------------------------

/** Returns true during evening leisure hours (`19:00–23:30`). */
export function isEveningLeisureHour(hour: number): boolean {
  return Number.isFinite(hour) && hour >= NIGHTLIFE_START_HOUR && hour <= NIGHTLIFE_END_HOUR;
}

/** Returns true during next-morning mild hangover window (`06:00–09:00`). */
export function isMorningHangoverHour(hour: number): boolean {
  return Number.isFinite(hour) && hour >= HANGOVER_START_HOUR && hour <= HANGOVER_END_HOUR;
}

function getOrCreatePawnNightlife(
  acnState: ArchitectCleanerNightlifeState,
  pawnId: string
): PawnNightlifeRecord {
  let rec = acnState.pawnNightlife[pawnId];
  if (!rec) {
    rec = {
      pawnId,
      activeState: null,
      stateExpiresAt: 0,
      eveningDrinksDay: 0,
      eveningDrinksCount: 0,
      hangoverForDay: null,
      hangoverActive: false,
      totalRevelryNights: 0,
      lastVenue: null,
    };
    acnState.pawnNightlife[pawnId] = rec;
  }
  return rec;
}

/**
 * Returns active combat/movement/mood modifiers for a colonist from evening nightlife
 * (e.g., `-10%` combat accuracy if raided while `'tipsy_revelry'`, or `-10%` speed
 * during `'mild_hangover'` between 06:00 and 09:00).
 */
export function getPawnNightlifeModifiers(
  acnState: ArchitectCleanerNightlifeState,
  pawnId: string,
  state?: Pick<GameState, 'hour' | 'day' | 'gameTime'>
): PawnNightlifeModifiers {
  const rec = acnState.pawnNightlife[pawnId];
  if (!rec) {
    return {
      pawnId,
      activeState: null,
      accuracyMultiplier: 1.0,
      moveSpeedMultiplier: 1.0,
      moodDelta: 0,
      isTipsy: false,
      isHungover: false,
      eveningDrinksCount: 0,
    };
  }

  const now = state?.gameTime;
  const hour = state?.hour;
  const day = state?.day;

  // Check morning mild hangover first (06:00–09:00 on target day)
  const hangoverWindow =
    rec.hangoverForDay !== null &&
    (day === undefined || day === rec.hangoverForDay) &&
    (hour === undefined ? rec.hangoverActive : isMorningHangoverHour(hour));

  if (hangoverWindow) {
    return {
      pawnId,
      activeState: 'mild_hangover',
      accuracyMultiplier: 0.96,
      moveSpeedMultiplier: round2(1 - HANGOVER_SPEED_PENALTY),
      moodDelta: -4,
      isTipsy: false,
      isHungover: true,
      eveningDrinksCount: rec.eveningDrinksCount,
    };
  }

  // Check active evening nightlife state (still persists into raid if raided while tipsy!)
  const stillActive =
    rec.activeState !== null &&
    rec.activeState !== 'mild_hangover' &&
    (now === undefined || rec.stateExpiresAt > now);

  if (!stillActive) {
    return {
      pawnId,
      activeState: null,
      accuracyMultiplier: 1.0,
      moveSpeedMultiplier: 1.0,
      moodDelta: 0,
      isTipsy: false,
      isHungover: false,
      eveningDrinksCount: day !== undefined && rec.eveningDrinksDay !== day ? 0 : rec.eveningDrinksCount,
    };
  }

  if (rec.activeState === 'tipsy_revelry') {
    return {
      pawnId,
      activeState: 'tipsy_revelry',
      accuracyMultiplier: round2(1 - TIPSY_ACCURACY_PENALTY),
      moveSpeedMultiplier: 0.96,
      moodDelta: 10,
      isTipsy: true,
      isHungover: false,
      eveningDrinksCount: rec.eveningDrinksCount,
    };
  }
  if (rec.activeState === 'merry_toast') {
    return {
      pawnId,
      activeState: 'merry_toast',
      accuracyMultiplier: 1.0,
      moveSpeedMultiplier: 1.0,
      moodDelta: 8,
      isTipsy: false,
      isHungover: false,
      eveningDrinksCount: rec.eveningDrinksCount,
    };
  }
  if (rec.activeState === 'tavern_games') {
    return {
      pawnId,
      activeState: 'tavern_games',
      accuracyMultiplier: 1.0,
      moveSpeedMultiplier: 1.0,
      moodDelta: 7,
      isTipsy: false,
      isHungover: false,
      eveningDrinksCount: rec.eveningDrinksCount,
    };
  }
  // harmless_tavern_scuffle
  return {
    pawnId,
    activeState: 'harmless_tavern_scuffle',
    accuracyMultiplier: round2(1 - TIPSY_ACCURACY_PENALTY),
    moveSpeedMultiplier: 0.98,
    moodDelta: 2,
    isTipsy: true,
    isHungover: false,
    eveningDrinksCount: rec.eveningDrinksCount,
  };
}

function findOperationalStructure(state: GameState, target: StructureType): { x: number; y: number } | null {
  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < state.width; x++) {
      const st = row[x]?.structure;
      if (st && st.type === target && !st.brokenDown && st.hp > 0) {
        return { x, y };
      }
    }
  }
  return null;
}

const VENUE_LABELS: Readonly<Record<NightlifeVenueKind, string>> = {
  tavern_bar: 'Frontier Tavern',
  hearth_cafe: 'Hearth Cafe',
  game_hall: 'Game & Music Hall',
  campfire: 'Campfire Circle',
};

function findBestOperationalNightlifeVenue(
  state: GameState,
  preferred?: NightlifeVenueKind
): { kind: NightlifeVenueKind; x: number; y: number; label: string } | null {
  const order: NightlifeVenueKind[] = preferred
    ? [
        preferred,
        ...(['tavern_bar', 'hearth_cafe', 'game_hall', 'campfire'] as NightlifeVenueKind[]).filter(
          (k) => k !== preferred
        ),
      ]
    : ['tavern_bar', 'hearth_cafe', 'game_hall', 'campfire'];

  for (let i = 0; i < order.length; i++) {
    const kind = order[i];
    const pos = findOperationalStructure(state, kind);
    if (pos) {
      return { kind, x: pos.x, y: pos.y, label: VENUE_LABELS[kind] };
    }
  }
  return null;
}

/**
 * Brews a real cask of Frontier Ale for the tavern cellar from an operational `brewery`.
 * Strictly deducts `4 Raw Food` + `2 Wood` (zero freebies!) and adds `6` real Ale servings.
 */
export function brewFrontierAleForTavern(
  state: GameState,
  acnState: ArchitectCleanerNightlifeState
): { ok: boolean; servingsAdded: number; aleServingsTotal: number; reason: string } {
  const breweryPos = findOperationalStructure(state, 'brewery');
  if (!breweryPos) {
    return {
      ok: false,
      servingsAdded: 0,
      aleServingsTotal: acnState.tavernCellar.aleServings,
      reason: 'No operational Brewery & Barrel built.',
    };
  }
  const rawFood = state.resources.raw_food ?? 0;
  const wood = state.resources.wood ?? 0;
  if (rawFood < ALE_BREW_RAW_FOOD_COST || wood < ALE_BREW_WOOD_COST) {
    return {
      ok: false,
      servingsAdded: 0,
      aleServingsTotal: acnState.tavernCellar.aleServings,
      reason: `Need ${ALE_BREW_RAW_FOOD_COST} Raw Food and ${ALE_BREW_WOOD_COST} Wood to brew Frontier Ale.`,
    };
  }

  state.resources.raw_food = Math.max(0, rawFood - ALE_BREW_RAW_FOOD_COST);
  state.resources.wood = Math.max(0, wood - ALE_BREW_WOOD_COST);
  state.lastAleBrewAt = state.gameTime;
  acnState.tavernCellar.aleServings += ALE_BREW_SERVINGS_YIELD;
  acnState.tavernCellar.totalBrewedServings += ALE_BREW_SERVINGS_YIELD;
  acnState.tavernCellar.lastBrewDay = state.day;

  return {
    ok: true,
    servingsAdded: ALE_BREW_SERVINGS_YIELD,
    aleServingsTotal: acnState.tavernCellar.aleServings,
    reason: `Brewed ${ALE_BREW_SERVINGS_YIELD} servings of Frontier Ale (${ALE_BREW_RAW_FOOD_COST} Raw Food, ${ALE_BREW_WOOD_COST} Wood).`,
  };
}

const MERRY_TOAST_BANTER: readonly string[] = [
  'Here is to warm roofs, steady hands, and surviving another frontier week!',
  'Raise your mugs to the builders and watchkeepers—we earned tonight!',
  'Nothing beats a warm hearth and good company after a long shift.',
  'Sing the old river ballad again—even the sentry outside is humming along!',
];

const TIPSY_REVELRY_BANTER: readonly string[] = [
  'Pour another Frontier Ale! I swear the stone wall was straighter an hour ago!',
  'Who moved my stool?! Hah—best batch of amber ale this side of the ridge!',
  'If raiders show up tonight, tell them to wait till I finish this mug!',
  'Three cheers for the brewer—my boots feel twice as light already!',
];

const TAVERN_GAMES_BANTER: readonly string[] = [
  'Checkmate in three moves—pay up in campfire stories, friend!',
  'Double sixes! Watch closely, that is pure frontier tactics on the board.',
  'Cards on the table—nobody beats my opening gambit tonight.',
  'A fair rematch tomorrow; my brain feels sharper already!',
];

const SCUFFLE_BANTER: readonly string[] = [
  'Hey! You bumped my elbow on the winning roll—and spilled half the pitcher!',
  'Easy now! Keep your mug off my chessboard before someone flips the table!',
];

const EVENING_NIGHTLIFE_THOUGHT_IDS: readonly string[] = [
  'nightlife_merry_toast',
  'nightlife_tipsy_revelry',
  'nightlife_tavern_games',
  'nightlife_tavern_scuffle',
];

function clearEveningNightlifeThoughts(pawn: Pawn, exceptId?: string): void {
  for (let i = 0; i < EVENING_NIGHTLIFE_THOUGHT_IDS.length; i++) {
    const tid = EVENING_NIGHTLIFE_THOUGHT_IDS[i];
    if (tid !== exceptId) {
      removeThoughtWithMoodSync(pawn, tid);
    }
  }
}

/**
 * Steps Living Evening Nightlife, Drinking & Tavern Revelry:
 * - Active `19:00–23:30` for evening revelry; also handles `06:00–09:00` morning mild
 *   hangover application and post-`09:00` recovery.
 * - Strictly paused during active raids, colony downed emergencies, or bed rest.
 * - Consumes real brewed Frontier Ale (or real meals/provisions—zero freebies!).
 * - Triggers authentic Nightlife States (`merry_toast`, `tipsy_revelry`, `tavern_games`,
 *   `mild_hangover`, `harmless_tavern_scuffle`), social bonding (+3 opinion & romance affinity),
 *   and 100% English Evening Chronicles & Tavern Banter.
 */
export function stepEveningTavernRevelry(
  state: GameState,
  acnState: ArchitectCleanerNightlifeState,
  options: EveningRevelryOptions = {}
): EveningTavernRevelryResult {
  const emptyResult = (
    phase: EveningTavernRevelryResult['phase'],
    skippedReason?: EveningTavernRevelryResult['skippedReason'],
    summaryLine = ''
  ): EveningTavernRevelryResult => ({
    ran: false,
    skippedReason,
    phase,
    venue: null,
    participants: [],
    aleServingsConsumed: 0,
    mealsConsumed: 0,
    rawFoodConsumed: 0,
    woodConsumed: 0,
    autoBrewedCasks: 0,
    socialBondsDeepened: 0,
    romanceBoosts: 0,
    hangoverTriggeredIds: [],
    hangoverRecoveredIds: [],
    scuffleOccurred: false,
    chronicleEntries: [],
    banterLines: [],
    summaryLine,
  });

  if (state.gameOver || state.victory) {
    return emptyResult('idle', 'game_ended', 'Nightlife paused: game has ended.');
  }

  // Always check morning hangover trigger (06:00-09:00) & post-09:00 recovery even outside evening hours
  const hangoverTriggeredIds: string[] = [];
  const hangoverRecoveredIds: string[] = [];
  const colonists = getLivingCampColonists(state);

  for (let i = 0; i < colonists.length; i++) {
    const p = colonists[i];
    const rec = acnState.pawnNightlife[p.id];
    if (!rec) continue;

    if (rec.hangoverForDay !== null && state.day === rec.hangoverForDay && isMorningHangoverHour(state.hour)) {
      if (!rec.hangoverActive) {
        rec.hangoverActive = true;
        rec.activeState = 'mild_hangover';
        rec.stateExpiresAt = state.gameTime + (HANGOVER_END_HOUR - state.hour) * (SECONDS_PER_DAY / 24);
        clearEveningNightlifeThoughts(p);
        upsertThoughtWithMoodSync(
          p,
          'nightlife_mild_hangover',
          'Mild Morning Hangover',
          -4,
          SECONDS_PER_DAY * 0.25,
          state.gameTime
        );
        p.speechBubble = {
          icon: '😵‍💫',
          text: 'Too much Frontier Ale last night…',
          until: state.gameTime + 4,
        };
        hangoverTriggeredIds.push(p.id);
      }
    } else if (
      rec.hangoverForDay !== null &&
      (state.day > rec.hangoverForDay ||
        (state.day === rec.hangoverForDay && state.hour > HANGOVER_END_HOUR))
    ) {
      rec.hangoverActive = false;
      rec.hangoverForDay = null;
      if (rec.activeState === 'mild_hangover') rec.activeState = null;
      removeThoughtWithMoodSync(p, 'nightlife_mild_hangover');
      hangoverRecoveredIds.push(p.id);
    }
  }

  if (hangoverTriggeredIds.length > 0 && !isEveningLeisureHour(state.hour)) {
    const names = hangoverTriggeredIds
      .map((id) => state.pawns.find((p) => p.id === id)?.name ?? 'Colonist')
      .join(', ');
    const entry = pushChronicle(acnState, {
      day: state.day,
      hour: round2(state.hour),
      kind: 'mild_hangover',
      venue: null,
      participantNames: hangoverTriggeredIds.map(
        (id) => state.pawns.find((p) => p.id === id)?.name ?? 'Colonist'
      ),
      text: `${names} nursed a mild morning hangover after over-indulging at the tavern last night (-4 Mood, -10% speed until 09:00).`,
    });
    return {
      ...emptyResult('morning_hangover', undefined, entry.text),
      ran: true,
      hangoverTriggeredIds,
      hangoverRecoveredIds,
      chronicleEntries: [entry],
    };
  }

  if (hangoverRecoveredIds.length > 0 && !isEveningLeisureHour(state.hour)) {
    const names = hangoverRecoveredIds
      .map((id) => state.pawns.find((p) => p.id === id)?.name ?? 'Colonist')
      .join(', ');
    return {
      ...emptyResult(
        'hangover_recovery',
        undefined,
        `${names} recovered cleanly from last night's hangover.`
      ),
      ran: true,
      hangoverRecoveredIds,
    };
  }

  // Strict safety pauses for evening revelry
  if (hasActiveColonyRaid(state)) {
    return emptyResult('idle', 'active_raid', 'Evening tavern revelry paused during active raid.');
  }
  if (hasDownedColonyEmergency(state)) {
    return emptyResult(
      'idle',
      'downed_emergency',
      'Evening tavern revelry paused due to downed colonist emergency.'
    );
  }
  if (!isEveningLeisureHour(state.hour)) {
    return emptyResult(
      'idle',
      'outside_hours',
      `Evening revelry runs 19:00–23:30 (currently ${state.hour.toFixed(1)}h).`
    );
  }

  const venue = findBestOperationalNightlifeVenue(state, options.preferredVenue);
  if (!venue) {
    return emptyResult(
      'idle',
      'no_venue',
      'No operational Tavern Bar, Hearth Cafe, Game Hall, or Campfire available.'
    );
  }

  // Eligible evening attendees (strictly excludes bed rest, downed, drafted, mental break, youths)
  const attendees = colonists.filter(
    (p) => !p.isYouth && isPawnOperationalForDuty(state, p) && !isPawnOnBedRest(state, p)
  );
  if (attendees.length === 0) {
    return {
      ...emptyResult(
        'idle',
        'no_eligible_pawns',
        'No rested, healthy colonists available for evening leisure.'
      ),
      venue,
    };
  }

  const rounds = Math.max(1, Math.min(4, Math.floor(options.rounds ?? 1)));
  let aleServingsConsumed = 0;
  let mealsConsumed = 0;
  let rawFoodConsumed = 0;
  let woodConsumed = 0;
  let autoBrewedCasks = 0;
  let socialBondsDeepened = 0;
  let romanceBoosts = 0;
  let scuffleOccurred = false;

  const participantMap = new Map<
    string,
    {
      pawnId: string;
      pawnName: string;
      state: NightlifeStateKind;
      moodDelta: number;
      joyGain: number;
      drinksTonight: number;
    }
  >();
  const chronicleEntries: EveningChronicleEntry[] = [];
  const banterLines: TavernBanterEntry[] = [];

  for (let round = 0; round < rounds; round++) {
    // Check / consume real provisions (ZERO FREEBIES!)
    let servedWithAle = false;
    let servedWithProvisions = false;

    // 1. Auto-tap a real Brewery batch if cellar is empty & real brew materials exist
    if (acnState.tavernCellar.aleServings <= 0) {
      const brewRes = brewFrontierAleForTavern(state, acnState);
      if (brewRes.ok) {
        autoBrewedCasks++;
        rawFoodConsumed += ALE_BREW_RAW_FOOD_COST;
        woodConsumed += ALE_BREW_WOOD_COST;
      }
    }

    // 2. Serve real Frontier Ale from cellar if stocked
    if (acnState.tavernCellar.aleServings > 0) {
      const servingsNeeded = Math.min(acnState.tavernCellar.aleServings, attendees.length);
      acnState.tavernCellar.aleServings -= servingsNeeded;
      acnState.tavernCellar.totalAleConsumed += servingsNeeded;
      aleServingsConsumed += servingsNeeded;
      servedWithAle = true;
    } else if ((state.resources.meal ?? 0) >= 1) {
      // 3. Else serve real tavern meal provisions (1 meal covers up to 2 colonists)
      const mealsNeeded = Math.min(
        Math.floor(state.resources.meal ?? 0),
        Math.max(1, Math.ceil(attendees.length / 2))
      );
      if (mealsNeeded >= 1) {
        state.resources.meal = Math.max(0, (state.resources.meal ?? 0) - mealsNeeded);
        acnState.tavernCellar.totalMealsConsumed += mealsNeeded;
        mealsConsumed += mealsNeeded;
        servedWithProvisions = true;
      }
    } else if ((state.resources.raw_food ?? 0) >= 2 && (venue.kind === 'tavern_bar' || venue.kind === 'hearth_cafe' || venue.kind === 'campfire')) {
      // 4. Else roast/ferment simple hearth provisions (2 Raw Food real deduction)
      state.resources.raw_food = Math.max(0, (state.resources.raw_food ?? 0) - 2);
      rawFoodConsumed += 2;
      servedWithProvisions = true;
    }

    if (!servedWithAle && !servedWithProvisions) {
      if (round === 0) {
        return {
          ...emptyResult(
            'idle',
            'insufficient_provisions',
            'Tavern cellar and pantry are empty—no free drinks or snacks served.'
          ),
          venue,
          hangoverTriggeredIds,
          hangoverRecoveredIds,
        };
      }
      break;
    }

    // Check for rare rival harmless tavern scuffle when drinking at tavern/campfire with >= 2 pawns
    let scufflePair: [Pawn, Pawn] | null = null;
    if (servedWithAle && attendees.length >= 2 && !scuffleOccurred) {
      for (let i = 0; i < attendees.length && !scufflePair; i++) {
        for (let j = i + 1; j < attendees.length; j++) {
          const a = attendees[i];
          const b = attendees[j];
          const opAB = getRelationOpinion(state, a.id, b.id);
          const opBA = getRelationOpinion(state, b.id, a.id);
          const minOp = Math.min(opAB, opBA);
          if (minOp <= -15) {
            const roll =
              hashAcnSeed(
                acnState.seed,
                state.day,
                hashString(`${a.id}:${b.id}:scuffle:${round}`)
              ) % 100;
            // Deterministic trigger for rival pair when drinking
            if (roll < 45 || minOp <= -30) {
              scufflePair = [a, b];
              break;
            }
          }
        }
      }
    }

    const roundParticipants: Pawn[] = [];

    for (let i = 0; i < attendees.length; i++) {
      const p = attendees[i];
      const rec = getOrCreatePawnNightlife(acnState, p.id);
      if (rec.eveningDrinksDay !== state.day) {
        rec.eveningDrinksDay = state.day;
        rec.eveningDrinksCount = 0;
        rec.totalRevelryNights += 1;
      }
      rec.lastVenue = venue.kind;

      // Determine this colonist's authentic nightlife state deterministically
      let chosenState: NightlifeStateKind;
      const isInScuffle =
        scufflePair !== null && (scufflePair[0].id === p.id || scufflePair[1].id === p.id);

      if (isInScuffle) {
        chosenState = 'harmless_tavern_scuffle';
      } else if (venue.kind === 'game_hall') {
        chosenState = 'tavern_games';
      } else if (servedWithAle && venue.kind === 'tavern_bar') {
        // With Frontier Ale at Tavern Bar: rich mix of tipsy revelry, merry toasts, and games
        const pick =
          hashAcnSeed(acnState.seed, state.day, hashString(`${p.id}:state:${round}`)) % 10;
        if (round >= 1 || rec.eveningDrinksCount >= 1 || pick < 6) {
          chosenState = 'tipsy_revelry';
        } else if (pick < 8) {
          chosenState = 'merry_toast';
        } else {
          chosenState = 'tavern_games';
        }
      } else if (servedWithAle) {
        const pick =
          hashAcnSeed(acnState.seed, state.day, hashString(`${p.id}:ale:${round}`)) % 10;
        chosenState = pick < 4 ? 'tipsy_revelry' : pick < 8 ? 'merry_toast' : 'tavern_games';
      } else {
        // Real food provisions without Ale: Merry Toast or Tavern Games
        const pick =
          hashAcnSeed(acnState.seed, state.day, hashString(`${p.id}:prov:${round}`)) % 10;
        chosenState = pick < 6 ? 'merry_toast' : 'tavern_games';
      }

      // Track drinks for tipsy & next-morning hangover (`>= 3` rounds!)
      const drankAleThisRound =
        servedWithAle &&
        (chosenState === 'tipsy_revelry' ||
          chosenState === 'harmless_tavern_scuffle' ||
          chosenState === 'merry_toast');
      if (drankAleThisRound) {
        rec.eveningDrinksCount += 1;
        if (rec.eveningDrinksCount >= HANGOVER_DRINK_THRESHOLD) {
          rec.hangoverForDay = state.day + 1;
        }
      }

      rec.activeState = chosenState;
      rec.stateExpiresAt = state.gameTime + SECONDS_PER_DAY * 0.3;

      // Apply authentic joy, mood, XP, thoughts, and speech bubbles
      let moodDelta = 8;
      let joyGain = 14;
      let thoughtId = 'nightlife_merry_toast';
      let thoughtLabel = 'Merry Tavern Toast';
      let icon = '🥂';
      let banterPool = MERRY_TOAST_BANTER;

      if (chosenState === 'tipsy_revelry') {
        moodDelta = venue.kind === 'tavern_bar' ? (attendees.length >= 3 ? 12 : 11) : 10;
        joyGain = 18;
        thoughtId = 'nightlife_tipsy_revelry';
        thoughtLabel = 'Tipsy Tavern Revelry';
        icon = '🍺';
        banterPool = TIPSY_REVELRY_BANTER;
      } else if (chosenState === 'tavern_games') {
        moodDelta = 7;
        joyGain = 15;
        thoughtId = 'nightlife_tavern_games';
        thoughtLabel = 'Tavern Games Tournament';
        icon = '♟️';
        banterPool = TAVERN_GAMES_BANTER;
        // Real Intellectual & Social XP gain!
        p.skills.intellectual = round2(Math.min(20, (p.skills.intellectual ?? 0) + 0.15));
        if (p.origin) {
          p.origin.socialSkill = round2(Math.min(20, (p.origin.socialSkill ?? 0) + 0.15));
        }
      } else if (chosenState === 'harmless_tavern_scuffle') {
        moodDelta = 6; // Let off steam, harmless laugh afterwards
        joyGain = 8;
        thoughtId = 'nightlife_tavern_scuffle';
        thoughtLabel = 'Harmless Tavern Scuffle';
        icon = '🍻';
        banterPool = SCUFFLE_BANTER;
        // Strictly non-lethal minor bruise only (NEVER kills or downs anyone!)
        const safeFloorHp = Math.max(25, Math.ceil(p.maxHp * 0.55));
        if (p.hp > safeFloorHp + 3) {
          p.hp = Math.max(safeFloorHp, p.hp - 3);
        }
      } else {
        // merry_toast (+8 mood, +9 with tavern + ale + company)
        moodDelta = servedWithAle && venue.kind === 'tavern_bar' && attendees.length >= 2 ? 9 : 8;
        joyGain = 16;
      }

      p.joy = clamp(Math.round((p.joy ?? 65) + joyGain), 0, 100);
      p.social = clamp(Math.round((p.social ?? 65) + 12), 0, 100);
      clearEveningNightlifeThoughts(p, thoughtId);
      upsertThoughtWithMoodSync(
        p,
        thoughtId,
        thoughtLabel,
        moodDelta,
        SECONDS_PER_DAY * 0.45,
        state.gameTime
      );

      const lineIdx =
        hashAcnSeed(acnState.seed, state.day, hashString(`${p.id}:banter:${round}`)) %
        banterPool.length;
      const banterLine = banterPool[lineIdx];
      p.speechBubble = { icon, text: banterLine, until: state.gameTime + 4.5 };
      p.job = {
        type: 'recreation',
        targetX: venue.x,
        targetY: venue.y,
        label:
          chosenState === 'tipsy_revelry'
            ? `Drinking at ${venue.label}`
            : chosenState === 'tavern_games'
              ? `Playing Games at ${venue.label}`
              : chosenState === 'harmless_tavern_scuffle'
                ? `Tavern Scuffle at ${venue.label}`
                : `Evening Toast at ${venue.label}`,
      };

      const banter = pushBanter(acnState, {
        day: state.day,
        hour: round2(state.hour),
        speakerId: p.id,
        speakerName: p.name,
        state: chosenState,
        line: banterLine,
      });
      banterLines.push(banter);

      participantMap.set(p.id, {
        pawnId: p.id,
        pawnName: p.name,
        state: chosenState,
        moodDelta,
        joyGain,
        drinksTonight: rec.eveningDrinksCount,
      });
      roundParticipants.push(p);
    }

    // Handle harmless tavern scuffle chronicle & minor spilled-ale filth for the Colony Cleaner
    if (scufflePair) {
      scuffleOccurred = true;
      const [a, b] = scufflePair;
      const venueTile = state.tiles[venue.y]?.[venue.x];
      if (venueTile) {
        registerColonyFilthEvent(acnState, state, venue.x, venue.y, 0.15, 'domestic');
      }
      const scuffleEntry = pushChronicle(acnState, {
        day: state.day,
        hour: round2(state.hour),
        kind: 'harmless_tavern_scuffle',
        venue: venue.kind,
        participantNames: [a.name, b.name],
        text: `${a.name} and ${b.name} sparked a harmless tavern scuffle over a disputed toast at the ${venue.label}—a table tipped and ale spilled, but both laughed it off with nothing worse than bruised pride.`,
      });
      chronicleEntries.push(scuffleEntry);
    }

    // Deepen friendships (+3 social opinion!) & romance affinity among revelry companions
    for (let i = 0; i < roundParticipants.length; i++) {
      for (let j = i + 1; j < roundParticipants.length; j++) {
        const a = roundParticipants[i];
        const b = roundParticipants[j];
        const isScuffleCouple =
          scufflePair !== null &&
          ((scufflePair[0].id === a.id && scufflePair[1].id === b.id) ||
            (scufflePair[0].id === b.id && scufflePair[1].id === a.id));

        if (isScuffleCouple) {
          // Rivals cool off slightly (-2 tension -> opinion moves by +1 or -1 safely, no fatal spiral)
          adjustColonyRelation(state, a.id, b.id, -1, true, false);
          continue;
        }

        const prevOp = getRelationOpinion(state, a.id, b.id);
        const isRelative =
          Boolean(a.familyIds?.includes(b.id)) || Boolean(b.familyIds?.includes(a.id));
        const bumpRomance = !isRelative && prevOp >= 22;
        adjustColonyRelation(state, a.id, b.id, 3, true, bumpRomance);
        socialBondsDeepened++;
        if (bumpRomance) romanceBoosts++;
      }
    }

    // Record crisp 100% English Evening Chronicle entry for this round
    const names = roundParticipants.map((p) => p.name);
    const nameList =
      names.length <= 2
        ? names.join(' and ')
        : `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
    const dominantState = participantMap.get(roundParticipants[0].id)?.state ?? 'merry_toast';
    const drinkDesc = servedWithAle
      ? 'shared freshly poured Frontier Ale'
      : 'shared warm tavern provisions';
    const chronicleText =
      dominantState === 'tavern_games'
        ? `${nameList} gathered at the ${venue.label} for an evening chess and dice tournament while they ${drinkDesc}.`
        : dominantState === 'tipsy_revelry'
          ? `${nameList} raised mugs of Frontier Ale in tipsy revelry at the ${venue.label}, trading tall tales and laughs well into the night.`
          : `${nameList} gathered at the ${venue.label} for a warm merry toast and ${drinkDesc}, strengthening colony bonds.`;

    const entry = pushChronicle(acnState, {
      day: state.day,
      hour: round2(state.hour),
      kind: dominantState,
      venue: venue.kind,
      participantNames: names,
      text: chronicleText,
    });
    chronicleEntries.push(entry);
  }

  const participants = Array.from(participantMap.values());
  const summaryLine = `Evening revelry at ${venue.label}: ${participants.length} colonist(s), ${aleServingsConsumed} Ale & ${mealsConsumed} meal(s) consumed, ${socialBondsDeepened} bond(s) deepened.`;

  return {
    ran: true,
    phase: 'evening_revelry',
    venue,
    participants,
    aleServingsConsumed,
    mealsConsumed,
    rawFoodConsumed,
    woodConsumed,
    autoBrewedCasks,
    socialBondsDeepened,
    romanceBoosts,
    hangoverTriggeredIds,
    hangoverRecoveredIds,
    scuffleOccurred,
    chronicleEntries,
    banterLines,
    summaryLine,
  };
}

// ---------------------------------------------------------------------------
// Combined Coordinator & Read-Only Summary
// ---------------------------------------------------------------------------

export interface CombinedArchitectCleanerNightlifeOptions {
  architect?: ArchitectStepOptions;
  nightlife?: EveningRevelryOptions;
}

export function stepArchitectCleanerNightlife(
  state: GameState,
  acnState: ArchitectCleanerNightlifeState,
  dtSeconds: number,
  options: CombinedArchitectCleanerNightlifeOptions = {}
): {
  architect: ArchitectStepResult;
  cleanerAssignment: ColonyCleanerAssignment;
  cleaning: CleaningShiftResult;
  nightlife: EveningTavernRevelryResult;
} {
  const architect = stepArchitectRoadAndInnovation(state, acnState, options.architect);
  const cleanerAssignment = assignColonyCleaner(state, acnState);
  const cleanerPawn = cleanerAssignment.cleanerPawnId
    ? state.pawns.find((p) => p.id === cleanerAssignment.cleanerPawnId) ?? null
    : null;
  const cleaning = stepColonyCleaningShift(state, cleanerPawn, dtSeconds, acnState);
  const nightlife = stepEveningTavernRevelry(state, acnState, options.nightlife);

  return { architect, cleanerAssignment, cleaning, nightlife };
}

export function buildArchitectCleanerNightlifeSummary(
  state: GameState,
  acnState: ArchitectCleanerNightlifeState
): {
  architectName: string | null;
  cleanerName: string | null;
  cleanerMode: CleanerAssignmentMode;
  civicPride: CivicPrideReport;
  sanitation: ColonySanitationReport;
  aleServings: number;
  activeNightlifeCount: number;
  recentProposalsCount: number;
  saveBytes: number;
} {
  const civicPride = computeColonyCivicPride(state, acnState);
  const sanitation = evaluateColonySanitationHealth(state, acnState, false);
  let activeNightlifeCount = 0;
  for (const id of Object.keys(acnState.pawnNightlife)) {
    const mod = getPawnNightlifeModifiers(acnState, id, state);
    if (mod.activeState !== null) activeNightlifeCount++;
  }
  return {
    architectName: acnState.architectName,
    cleanerName: acnState.cleanerName,
    cleanerMode: acnState.cleanerMode,
    civicPride,
    sanitation,
    aleServings: acnState.tavernCellar.aleServings,
    activeNightlifeCount,
    recentProposalsCount: acnState.innovationProposals.length,
    saveBytes: getArchitectCleanerNightlifeSaveBytes(acnState),
  };
}

// ---------------------------------------------------------------------------
// Save-Compact Serialization (Strictly < 4 KB / 3900 UTF-8 Bytes Guaranteed)
// ---------------------------------------------------------------------------

const CLEANER_MODES: readonly CleanerAssignmentMode[] = [
  'none',
  'dedicated_janitor',
  'rotating_shift',
];
const FILTH_SOURCES: readonly FilthSource[] = ['raid_blood', 'fire_ash', 'rubble', 'domestic'];
const NIGHTLIFE_STATES: readonly NightlifeStateKind[] = [
  'merry_toast',
  'tipsy_revelry',
  'tavern_games',
  'mild_hangover',
  'harmless_tavern_scuffle',
];
const NIGHTLIFE_VENUES: readonly NightlifeVenueKind[] = [
  'tavern_bar',
  'hearth_cafe',
  'game_hall',
  'campfire',
];
const CHRONICLE_KINDS: readonly EveningChronicleEntry['kind'][] = [
  'merry_toast',
  'tipsy_revelry',
  'tavern_games',
  'mild_hangover',
  'harmless_tavern_scuffle',
  'architect',
  'sanitation',
];
const INNOVATION_KEYS: readonly ArchitecturalInnovationId[] = [
  'stone_courtyard_plaza',
  'lantern_lit_main_street',
  'grand_manor_expansion',
  'double_gate_killbox_corridor',
  'covered_market_arcade',
  'sanctuary_clinic_wing',
];

interface CompactAcnPayload {
  v: 1;
  sd: number;
  a: [string | null, string | null, number, number, number, number, number, number];
  c: [string | null, string | null, number, number, number, number];
  f: Array<[number, number, number, number]>; // [x, y, srcIdx, day]
  tc: [number, number, number, number, number]; // [ale, brewed, aleUsed, mealsUsed, lastBrewDay]
  p: Array<[string, number, number, number, number, number, number, number, number]>;
  ip: Array<[string, number, number, number, string, string]>; // [id, keyIdx, day, hourMin, archId, archName]
  nc: number;
  ch: Array<[number, number, number, number, number, string[], string]>;
  bn: Array<[number, number, number, string, string, number, string]>;
}

function encodeCompactAcn(
  acnState: ArchitectCleanerNightlifeState,
  limits: {
    maxFilthTags: number;
    maxPawns: number;
    maxProposals: number;
    maxChronicles: number;
    maxBanter: number;
    maxTextLen: number;
  }
): string {
  const pawnEntries = Object.values(acnState.pawnNightlife)
    .sort((a, b) => b.eveningDrinksDay - a.eveningDrinksDay || a.pawnId.localeCompare(b.pawnId))
    .slice(0, limits.maxPawns);

  const payload: CompactAcnPayload = {
    v: 1,
    sd: acnState.seed,
    a: [
      acnState.architectPawnId,
      acnState.architectName ? truncateText(acnState.architectName, 24) : null,
      acnState.totalWoodRoadsPaved,
      acnState.totalStoneRoadsPaved,
      acnState.totalWoodSpentOnRoads,
      acnState.totalStoneSpentOnRoads,
      acnState.lastInnovationDay,
      acnState.nextProposalSeq,
    ],
    c: [
      acnState.cleanerPawnId,
      acnState.cleanerName ? truncateText(acnState.cleanerName, 24) : null,
      Math.max(0, CLEANER_MODES.indexOf(acnState.cleanerMode)),
      acnState.cleanerShiftDay,
      acnState.totalTilesScrubbed,
      Math.round(acnState.totalFilthRemoved * 100),
    ],
    f: acnState.filthTags.slice(-limits.maxFilthTags).map((t) => [
      t.x,
      t.y,
      Math.max(0, FILTH_SOURCES.indexOf(t.source)),
      t.day,
    ]),
    tc: [
      acnState.tavernCellar.aleServings,
      acnState.tavernCellar.totalBrewedServings,
      acnState.tavernCellar.totalAleConsumed,
      acnState.tavernCellar.totalMealsConsumed,
      acnState.tavernCellar.lastBrewDay,
    ],
    p: pawnEntries.map((r) => [
      r.pawnId,
      r.activeState ? NIGHTLIFE_STATES.indexOf(r.activeState) : -1,
      Math.round(r.stateExpiresAt),
      r.eveningDrinksDay,
      r.eveningDrinksCount,
      r.hangoverForDay ?? -1,
      r.hangoverActive ? 1 : 0,
      r.totalRevelryNights,
      r.lastVenue ? NIGHTLIFE_VENUES.indexOf(r.lastVenue) : -1,
    ]),
    ip: acnState.innovationProposals.slice(-limits.maxProposals).map((pr) => [
      pr.id,
      Math.max(0, INNOVATION_KEYS.indexOf(pr.proposalKey)),
      pr.day,
      Math.round(pr.hour * 60),
      pr.architectId,
      truncateText(pr.architectName, 24),
    ]),
    nc: acnState.nextChronicleId,
    ch: acnState.chronicle.slice(-limits.maxChronicles).map((e) => [
      e.id,
      e.day,
      Math.round(e.hour * 60),
      Math.max(0, CHRONICLE_KINDS.indexOf(e.kind)),
      e.venue ? NIGHTLIFE_VENUES.indexOf(e.venue) : -1,
      e.participantNames.slice(0, 4).map((nm) => truncateText(nm, 16)),
      truncateText(e.text, limits.maxTextLen),
    ]),
    bn: acnState.banter.slice(-limits.maxBanter).map((b) => [
      b.id,
      b.day,
      Math.round(b.hour * 60),
      b.speakerId,
      truncateText(b.speakerName, 18),
      Math.max(0, NIGHTLIFE_STATES.indexOf(b.state)),
      truncateText(b.line, Math.min(limits.maxTextLen, 72)),
    ]),
  };

  return JSON.stringify(payload);
}

/**
 * Serializes `ArchitectCleanerNightlifeState` into a deterministic save-compact JSON string
 * strictly guaranteed to stay under 4 KB (`ARCHITECT_CLEANER_NIGHTLIFE_SAVE_MAX_BYTES` = 3900 bytes).
 */
export function serializeArchitectCleanerNightlifeState(
  acnState: ArchitectCleanerNightlifeState
): string {
  const tiers = [
    { maxFilthTags: 28, maxPawns: 24, maxProposals: 8, maxChronicles: 14, maxBanter: 10, maxTextLen: 120 },
    { maxFilthTags: 20, maxPawns: 20, maxProposals: 6, maxChronicles: 8, maxBanter: 6, maxTextLen: 90 },
    { maxFilthTags: 14, maxPawns: 16, maxProposals: 4, maxChronicles: 5, maxBanter: 4, maxTextLen: 68 },
    { maxFilthTags: 10, maxPawns: 12, maxProposals: 3, maxChronicles: 3, maxBanter: 2, maxTextLen: 52 },
    { maxFilthTags: 6, maxPawns: 8, maxProposals: 2, maxChronicles: 1, maxBanter: 1, maxTextLen: 40 },
  ];

  let json = '';
  for (let i = 0; i < tiers.length; i++) {
    json = encodeCompactAcn(acnState, tiers[i]);
    if (utf8ByteLength(json) <= ARCHITECT_CLEANER_NIGHTLIFE_SAVE_MAX_BYTES) {
      return json;
    }
  }
  return encodeCompactAcn(acnState, {
    maxFilthTags: 4,
    maxPawns: 6,
    maxProposals: 1,
    maxChronicles: 0,
    maxBanter: 0,
    maxTextLen: 32,
  });
}

/** Returns exact UTF-8 byte length of the serialized Wave 43 save payload. */
export function getArchitectCleanerNightlifeSaveBytes(
  acnState: ArchitectCleanerNightlifeState
): number {
  return utf8ByteLength(serializeArchitectCleanerNightlifeState(acnState));
}

function hydrateProposalFromCompact(
  id: string,
  key: ArchitecturalInnovationId,
  day: number,
  hour: number,
  architectId: string,
  architectName: string
): ArchitecturalInnovationProposal {
  const tpl = INNOVATION_CATALOG.find((t) => t.key === key) ?? INNOVATION_CATALOG[0];
  const costText = [
    tpl.cost.wood > 0 ? `${tpl.cost.wood} Wood` : '',
    tpl.cost.stone > 0 ? `${tpl.cost.stone} Stone` : '',
    tpl.cost.steel > 0 ? `${tpl.cost.steel} Steel` : '',
  ]
    .filter(Boolean)
    .join(', ');
  return {
    id,
    proposalKey: tpl.key,
    day,
    hour,
    architectId,
    architectName,
    title: tpl.title,
    summary: tpl.summary,
    benefit: tpl.benefit,
    estimatedCost: { ...tpl.cost },
    aiThought: {
      day,
      hour,
      actorId: architectId,
      actorName: architectName,
      actorRole: 'specialist',
      brainSource: 'tactical_brain',
      situation: `Master Architect ${architectName} evaluated urban upgrades on Day ${day}.`,
      optionsConsidered: tpl.options.map((o) => ({ ...o })),
      decision: `Propose ${tpl.title} (${costText}).`,
      actionTaken: `Drafted architectural proposal for ${tpl.title}.`,
      outcome: tpl.benefit,
      category: 'innovation',
    },
    aiDialogue: {
      day,
      hour,
      speakerId: architectId,
      speakerName: architectName,
      speakerRole: 'Master Architect',
      targetName: 'Colony Council',
      intent: 'proposal',
      message: `I propose a ${tpl.title} (${costText}). ${tpl.summary}`,
    },
  };
}

/**
 * Safely restores `ArchitectCleanerNightlifeState` from compact JSON (or plain object),
 * with full validation and NaN protection. Never throws on malformed input.
 */
export function deserializeArchitectCleanerNightlifeState(
  raw: unknown
): ArchitectCleanerNightlifeState {
  const fresh = createArchitectCleanerNightlifeState();
  if (!raw) return fresh;

  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return fresh;
    }
  }
  if (!parsed || typeof parsed !== 'object') return fresh;

  const obj = parsed as Partial<CompactAcnPayload>;
  if (obj.v !== 1) return fresh;

  fresh.seed = typeof obj.sd === 'number' && Number.isFinite(obj.sd) ? Math.trunc(obj.sd) : 4301;

  if (Array.isArray(obj.a) && obj.a.length >= 8) {
    fresh.architectPawnId = typeof obj.a[0] === 'string' ? obj.a[0] : null;
    fresh.architectName = typeof obj.a[1] === 'string' ? obj.a[1] : null;
    fresh.totalWoodRoadsPaved = Math.max(0, Math.floor(Number(obj.a[2]) || 0));
    fresh.totalStoneRoadsPaved = Math.max(0, Math.floor(Number(obj.a[3]) || 0));
    fresh.totalWoodSpentOnRoads = Math.max(0, Math.floor(Number(obj.a[4]) || 0));
    fresh.totalStoneSpentOnRoads = Math.max(0, Math.floor(Number(obj.a[5]) || 0));
    fresh.lastInnovationDay = Math.max(0, Math.floor(Number(obj.a[6]) || 0));
    fresh.nextProposalSeq = Math.max(1, Math.floor(Number(obj.a[7]) || 1));
  }

  if (Array.isArray(obj.c) && obj.c.length >= 6) {
    fresh.cleanerPawnId = typeof obj.c[0] === 'string' ? obj.c[0] : null;
    fresh.cleanerName = typeof obj.c[1] === 'string' ? obj.c[1] : null;
    fresh.cleanerMode = CLEANER_MODES[Number(obj.c[2])] ?? 'none';
    fresh.cleanerShiftDay = Math.max(0, Math.floor(Number(obj.c[3]) || 0));
    fresh.totalTilesScrubbed = Math.max(0, Math.floor(Number(obj.c[4]) || 0));
    fresh.totalFilthRemoved = round2(Math.max(0, (Number(obj.c[5]) || 0) / 100));
  }

  if (Array.isArray(obj.f)) {
    for (const row of obj.f) {
      if (!Array.isArray(row) || row.length < 4) continue;
      fresh.filthTags.push({
        x: Math.max(0, Math.floor(Number(row[0]) || 0)),
        y: Math.max(0, Math.floor(Number(row[1]) || 0)),
        source: FILTH_SOURCES[Number(row[2])] ?? 'domestic',
        day: Math.max(1, Math.floor(Number(row[3]) || 1)),
      });
    }
  }

  if (Array.isArray(obj.tc) && obj.tc.length >= 5) {
    fresh.tavernCellar = {
      aleServings: Math.max(0, Math.floor(Number(obj.tc[0]) || 0)),
      totalBrewedServings: Math.max(0, Math.floor(Number(obj.tc[1]) || 0)),
      totalAleConsumed: Math.max(0, Math.floor(Number(obj.tc[2]) || 0)),
      totalMealsConsumed: Math.max(0, Math.floor(Number(obj.tc[3]) || 0)),
      lastBrewDay: Math.max(0, Math.floor(Number(obj.tc[4]) || 0)),
    };
  }

  if (Array.isArray(obj.p)) {
    for (const row of obj.p) {
      if (!Array.isArray(row) || row.length < 9 || typeof row[0] !== 'string') continue;
      const stIdx = Number(row[1]);
      const vnIdx = Number(row[8]);
      const hangDay = Number(row[5]);
      fresh.pawnNightlife[row[0]] = {
        pawnId: row[0],
        activeState: stIdx >= 0 ? (NIGHTLIFE_STATES[stIdx] ?? null) : null,
        stateExpiresAt: Math.max(0, Number(row[2]) || 0),
        eveningDrinksDay: Math.max(0, Math.floor(Number(row[3]) || 0)),
        eveningDrinksCount: Math.max(0, Math.floor(Number(row[4]) || 0)),
        hangoverForDay: hangDay >= 0 ? Math.floor(hangDay) : null,
        hangoverActive: row[6] === 1,
        totalRevelryNights: Math.max(0, Math.floor(Number(row[7]) || 0)),
        lastVenue: vnIdx >= 0 ? (NIGHTLIFE_VENUES[vnIdx] ?? null) : null,
      };
    }
  }

  if (Array.isArray(obj.ip)) {
    for (const row of obj.ip) {
      if (!Array.isArray(row) || row.length < 6) continue;
      const key = INNOVATION_KEYS[Number(row[1])] ?? 'stone_courtyard_plaza';
      fresh.innovationProposals.push(
        hydrateProposalFromCompact(
          String(row[0]),
          key,
          Math.max(1, Math.floor(Number(row[2]) || 1)),
          round2(clamp((Number(row[3]) || 0) / 60, 0, 24)),
          String(row[4]),
          String(row[5])
        )
      );
    }
  }

  fresh.nextChronicleId = Math.max(1, Math.floor(Number(obj.nc) || 1));

  if (Array.isArray(obj.ch)) {
    for (const row of obj.ch) {
      if (!Array.isArray(row) || row.length < 7) continue;
      const vnIdx = Number(row[4]);
      fresh.chronicle.push({
        id: Math.max(1, Math.floor(Number(row[0]) || 1)),
        day: Math.max(1, Math.floor(Number(row[1]) || 1)),
        hour: round2(clamp((Number(row[2]) || 0) / 60, 0, 24)),
        kind: CHRONICLE_KINDS[Number(row[3])] ?? 'merry_toast',
        venue: vnIdx >= 0 ? (NIGHTLIFE_VENUES[vnIdx] ?? null) : null,
        participantNames: Array.isArray(row[5]) ? row[5].map(String) : [],
        text: String(row[6]),
      });
    }
  }

  if (Array.isArray(obj.bn)) {
    for (const row of obj.bn) {
      if (!Array.isArray(row) || row.length < 7) continue;
      fresh.banter.push({
        id: Math.max(1, Math.floor(Number(row[0]) || 1)),
        day: Math.max(1, Math.floor(Number(row[1]) || 1)),
        hour: round2(clamp((Number(row[2]) || 0) / 60, 0, 24)),
        speakerId: String(row[3]),
        speakerName: String(row[4]),
        state: NIGHTLIFE_STATES[Number(row[5])] ?? 'merry_toast',
        line: String(row[6]),
      });
    }
  }

  return fresh;
}
