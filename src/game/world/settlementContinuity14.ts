import { getColonyIndex } from '../colonyIndex';
import { DIRECTORS, SCENARIOS, STRUCTURES } from '../constants';
import { getAmbientTemperature, getColonyPower } from '../engine';
import type {
  BiomeType,
  DifficultyType,
  DirectorId,
  EdictId,
  GameState,
  Pawn,
  ResourceType,
  RoleType,
  ScenarioType,
  SeasonType,
  SkillKey,
  StructureType,
  WeaponType,
} from '../types';
import { pantryReport } from './pantryCare';
import { getWorldDay, getWorldSeasonAndYear, syncWorldDay } from './worldCalendar';
import { registerWorldStateSettlementFlipHook } from './geopoliticsLegacy17';
import { registerLivingWorldDailyHook } from './livingWorld';

// ============================================================================
// v1.4.0 Settlement Continuity & World Planning Systems
// - RF-094: Distant City Simulation LOD & Shared Calendar
// - RF-132: Pre-Cooler Grid Audit, Outage Pivot & Fuel Comparison
// - RF-266: Experience-Driven Idea & Prerequisite Loop
// - RF-310: Replayable Start Constraint Matrix & Portable Challenge Code
// ============================================================================

const ALL_RESOURCE_KEYS: readonly ResourceType[] = [
  'wood',
  'steel',
  'stone',
  'raw_food',
  'meal',
  'medicine',
  'silver',
] as const;

const ALL_SKILL_KEYS: readonly SkillKey[] = [
  'shooting',
  'melee',
  'construction',
  'mining',
  'growing',
  'cooking',
  'medical',
  'intellectual',
] as const;

const ALL_BIOMES: readonly BiomeType[] = ['temperate', 'desert', 'tundra'] as const;
const ALL_SCENARIOS: readonly ScenarioType[] = [
  'crashlanded',
  'lost_tribe',
  'rich_explorer',
  'naked_brutality',
] as const;
const ALL_DIRECTORS: readonly DirectorId[] = ['vera', 'kestrel', 'zero_signal'] as const;
const ALL_EDICTS: readonly EdictId[] = [
  'balanced',
  'generous_rations',
  'overtime',
  'open_hospitality',
  'martial_law',
] as const;

// ----------------------------------------------------------------------------
// Deterministic Hash & Clamping Helpers
// ----------------------------------------------------------------------------

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0').toUpperCase();
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function clampNonNegInt(n: unknown, fallback = 0): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.max(0, Math.floor(n));
}

function emptyStockpile(): SettlementStockpile {
  return {
    wood: 0,
    steel: 0,
    stone: 0,
    raw_food: 0,
    meal: 0,
    medicine: 0,
    silver: 0,
  };
}

function cloneStockpile(raw?: Partial<Record<ResourceType, number>>): SettlementStockpile {
  const out = emptyStockpile();
  if (!raw) return out;
  for (const k of ALL_RESOURCE_KEYS) {
    out[k] = clampNonNegInt(raw[k], 0);
  }
  return out;
}

function nextId(cont: SettlementContinuity14State, prefix: string): string {
  cont.serial += 1;
  return `${prefix}_${cont.serial}`;
}

// ============================================================================
// RF-094: Distant City Simulation LOD & Shared Calendar
// ============================================================================

export type SettlementLodMode = 'active_detailed' | 'distant_summarized';

export type SettlementStockpile = Record<ResourceType, number>;

export interface SettlementResidentRecord {
  id: string;
  name: string;
  role: RoleType | 'settler';
  age: number;
  skills: Partial<Record<SkillKey, number>>;
  hp: number;
  maxHp: number;
  mood: number;
  isLeader: boolean;
  trait: string;
  dead: boolean;
  originSettlementId: string;
}

export interface SettlementStructureSnapshot {
  type: StructureType;
  count: number;
  totalHp: number;
}

export type SettlementEventKind =
  | 'harvest'
  | 'craft'
  | 'storm'
  | 'trade'
  | 'envoy'
  | 'promise'
  | 'visit'
  | 'leadership';

export interface SettlementEventLogEntry {
  id: string;
  worldDay: number;
  season: SeasonType;
  kind: SettlementEventKind;
  summary: string;
}

export interface SettlementPromiseRecord {
  id: string;
  fromSettlementId: string;
  toSettlementId: string;
  kind: 'aid' | 'trade' | 'envoy' | 'defense';
  description: string;
  createdWorldDay: number;
  dueWorldDay: number;
  status: 'active' | 'kept' | 'broken';
}

export interface DistantSettlementSummary {
  settlementId: string;
  name: string;
  biome: BiomeType;
  lodMode: SettlementLodMode;
  population: number;
  activeLeaderId: string | null;
  activeLeaderName: string | null;
  policy: EdictId;
  stockpile: SettlementStockpile;
  dailyNetFood: number;
  dailyNetWood: number;
  morale: number;
  defenseRating: number;
  lastSimulatedWorldDay: number;
  lastVisitedWorldDay: number;
  recentEvents: SettlementEventLogEntry[];
  activePromisesCount: number;
}

export interface FullSettlementDetail {
  settlementId: string;
  name: string;
  biome: BiomeType;
  mapSeed: number;
  policy: EdictId;
  residents: SettlementResidentRecord[];
  structures: SettlementStructureSnapshot[];
  stockpile: SettlementStockpile;
  activeLeaderId: string | null;
  activeLeaderName: string | null;
  morale: number;
  capturedWorldDay: number;
  checksum: string;
}

export interface ManagedSettlementRecord {
  summary: DistantSettlementSummary;
  detail: FullSettlementDetail;
}

export type SettlementExchangeKind =
  | 'trade'
  | 'news'
  | 'envoy'
  | 'resident_transfer'
  | 'promise';

export interface SettlementExchangeLedgerEntry {
  id: string;
  worldDay: number;
  season: SeasonType;
  kind: SettlementExchangeKind;
  fromSettlementId: string;
  toSettlementId: string;
  goods?: Partial<SettlementStockpile>;
  residentId?: string;
  residentName?: string;
  newsHeadline?: string;
  promiseId?: string;
  status: 'settled' | 'rejected';
  reason?: string;
}

export interface DistantSettlementRegistrationSpec {
  settlementId: string;
  name: string;
  biome: BiomeType;
  mapSeed: number;
  policy?: EdictId;
  residents: Array<{
    id: string;
    name: string;
    role?: RoleType | 'settler';
    age?: number;
    skills?: Partial<Record<SkillKey, number>>;
    hp?: number;
    maxHp?: number;
    mood?: number;
    isLeader?: boolean;
    trait?: string;
    dead?: boolean;
  }>;
  structures?: SettlementStructureSnapshot[];
  stockpile?: Partial<SettlementStockpile>;
  morale?: number;
}

export interface SettlementVisitRestoreResult {
  ok: boolean;
  reason?: string;
  worldDay: number;
  restored: FullSettlementDetail | null;
  previousSummarized: DistantSettlementSummary | null;
  driftDetected: boolean;
  duplicateResidentIds: string[];
}

export interface SettlementExchangeInput {
  kind: SettlementExchangeKind;
  fromSettlementId: string;
  toSettlementId: string;
  goods?: Partial<SettlementStockpile>;
  residentId?: string;
  newsHeadline?: string;
  promiseKind?: SettlementPromiseRecord['kind'];
  promiseDescription?: string;
  promiseDueInDays?: number;
}

export interface SettlementExchangeResult {
  ok: boolean;
  reason?: string;
  entry: SettlementExchangeLedgerEntry;
  promise?: SettlementPromiseRecord;
}

export interface DistantCityOverview {
  worldDay: number;
  season: SeasonType;
  year: number;
  activeSettlementId: string | null;
  summaries: DistantSettlementSummary[];
  ledger: SettlementExchangeLedgerEntry[];
  promises: SettlementPromiseRecord[];
}

function computeDetailChecksum(detail: Omit<FullSettlementDetail, 'checksum'>): string {
  const residentSig = [...detail.residents]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((r) => `${r.id}:${r.name}:${r.dead ? 0 : 1}:${r.isLeader ? 'L' : 'M'}:${Math.round(r.hp)}`)
    .join('|');
  const structSig = [...detail.structures]
    .sort((a, b) => a.type.localeCompare(b.type))
    .map((s) => `${s.type}:${s.count}:${Math.round(s.totalHp)}`)
    .join('|');
  const stockSig = ALL_RESOURCE_KEYS.map((k) => `${k}=${detail.stockpile[k]}`).join(',');
  return fnv1aHex(
    `${detail.settlementId}|${detail.name}|${detail.biome}|${detail.mapSeed}|${detail.policy}|${detail.activeLeaderId ?? ''}|${residentSig}|${structSig}|${stockSig}`
  );
}

function inferPrimaryRole(pawn: Pawn): RoleType | 'settler' {
  const roleOrder: RoleType[] = ['doctor', 'cook', 'builder', 'grower', 'miner', 'researcher', 'hauler'];
  for (const r of roleOrder) {
    if (pawn.roles[r]) return r;
  }
  return 'settler';
}

function pickActiveLeader(residents: SettlementResidentRecord[]): SettlementResidentRecord | null {
  const living = residents.filter((r) => !r.dead);
  if (living.length === 0) return null;
  const flagged = living.find((r) => r.isLeader);
  if (flagged) return flagged;
  const sorted = [...living].sort((a, b) => {
    const scoreA = (a.skills.intellectual ?? 0) + (a.skills.construction ?? 0) + (a.skills.medical ?? 0);
    const scoreB = (b.skills.intellectual ?? 0) + (b.skills.construction ?? 0) + (b.skills.medical ?? 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.id.localeCompare(b.id);
  });
  return sorted[0];
}

function computeDefenseRating(structures: SettlementStructureSnapshot[], livingCount: number): number {
  let score = livingCount * 8;
  for (const st of structures) {
    if (st.type === 'turret') score += st.count * 25;
    else if (st.type === 'mortar') score += st.count * 35;
    else if (st.type === 'stone_wall') score += st.count * 2;
    else if (st.type === 'wood_wall') score += st.count * 1;
    else if (st.type === 'spike_trap') score += st.count * 6;
    else if (st.type === 'sandbag') score += st.count * 3;
  }
  return Math.round(score);
}

function computeDailyRates(
  biome: BiomeType,
  season: SeasonType,
  policy: EdictId,
  livingCount: number
): { dailyNetFood: number; dailyNetWood: number } {
  const seasonFoodMult =
    season === 'summer' ? 1.2 : season === 'winter' ? 0.55 : season === 'autumn' ? 1.05 : 1.0;
  const biomeFoodMult = biome === 'temperate' ? 1.15 : biome === 'desert' ? 0.85 : 0.75;
  const policyFoodBonus = policy === 'generous_rations' ? -0.35 : policy === 'overtime' ? 0.25 : 0;
  const grossFood = livingCount * 1.45 * seasonFoodMult * biomeFoodMult;
  const foodConsumed = livingCount * (policy === 'generous_rations' ? 1.35 : 1.0);
  const dailyNetFood = Math.round((grossFood - foodConsumed + policyFoodBonus * livingCount) * 10) / 10;

  const biomeWoodMult = biome === 'temperate' ? 1.2 : biome === 'tundra' ? 0.8 : 0.45;
  const policyWoodMult = policy === 'overtime' ? 1.25 : 1.0;
  const dailyNetWood = Math.round(livingCount * 3.5 * biomeWoodMult * policyWoodMult);
  return { dailyNetFood, dailyNetWood };
}

function rebuildSummaryFromDetail(
  detail: FullSettlementDetail,
  lodMode: SettlementLodMode,
  worldDay: number,
  lastVisitedWorldDay: number,
  recentEvents: SettlementEventLogEntry[],
  promises: SettlementPromiseRecord[]
): DistantSettlementSummary {
  const living = detail.residents.filter((r) => !r.dead);
  const leader = pickActiveLeader(detail.residents);
  for (const r of detail.residents) {
    r.isLeader = leader !== null && r.id === leader.id;
  }
  detail.activeLeaderId = leader?.id ?? null;
  detail.activeLeaderName = leader?.name ?? null;
  const { season } = getWorldSeasonAndYear(worldDay);
  const { dailyNetFood, dailyNetWood } = computeDailyRates(detail.biome, season, detail.policy, living.length);
  const activePromisesCount = promises.filter(
    (p) =>
      p.status === 'active' &&
      (p.fromSettlementId === detail.settlementId || p.toSettlementId === detail.settlementId)
  ).length;
  detail.checksum = computeDetailChecksum({
    settlementId: detail.settlementId,
    name: detail.name,
    biome: detail.biome,
    mapSeed: detail.mapSeed,
    policy: detail.policy,
    residents: detail.residents,
    structures: detail.structures,
    stockpile: detail.stockpile,
    activeLeaderId: detail.activeLeaderId,
    activeLeaderName: detail.activeLeaderName,
    morale: detail.morale,
    capturedWorldDay: detail.capturedWorldDay,
  });

  return {
    settlementId: detail.settlementId,
    name: detail.name,
    biome: detail.biome,
    lodMode,
    population: living.length,
    activeLeaderId: detail.activeLeaderId,
    activeLeaderName: detail.activeLeaderName,
    policy: detail.policy,
    stockpile: cloneStockpile(detail.stockpile),
    dailyNetFood,
    dailyNetWood,
    morale: Math.round(clamp(detail.morale, 0, 100)),
    defenseRating: computeDefenseRating(detail.structures, living.length),
    lastSimulatedWorldDay: worldDay,
    lastVisitedWorldDay,
    recentEvents: recentEvents.slice(-12).map((e) => ({ ...e })),
    activePromisesCount,
  };
}

function captureStructuresFromState(state: GameState): SettlementStructureSnapshot[] {
  const map = new Map<StructureType, { count: number; totalHp: number }>();
  for (let y = 0; y < state.tiles.length; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x++) {
      const st = row[x]?.structure;
      if (!st) continue;
      const cur = map.get(st.type) ?? { count: 0, totalHp: 0 };
      cur.count += 1;
      cur.totalHp += Math.max(0, Math.round(st.hp));
      map.set(st.type, cur);
    }
  }
  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([type, info]) => ({ type, count: info.count, totalHp: info.totalHp }));
}

export function registerSettlementFromActiveState(
  state: GameState,
  settlementId: string
): { ok: boolean; reason?: string; record?: ManagedSettlementRecord } {
  const cleanId = settlementId.trim();
  if (!cleanId) {
    return { ok: false, reason: 'settlementId must be non-empty' };
  }
  const cont = getSettlementContinuity14State(state);
  const worldDay = syncWorldDay(state);
  const colonists = state.pawns.filter((p) => p.faction === 'colony');
  const seenIds = new Set<string>();
  const residents: SettlementResidentRecord[] = [];
  for (const p of colonists) {
    if (seenIds.has(p.id)) continue;
    seenIds.add(p.id);
    residents.push({
      id: p.id,
      name: p.name,
      role: inferPrimaryRole(p),
      age: clampNonNegInt(p.age ?? 28, 28),
      skills: { ...p.skills },
      hp: Math.max(0, Math.round(p.hp)),
      maxHp: Math.max(1, Math.round(p.maxHp)),
      mood: Math.round(clamp(p.mood, 0, 100)),
      isLeader: Boolean(p.isMayor || state.mayorId === p.id),
      trait: p.trait || 'Steady',
      dead: Boolean(p.dead),
      originSettlementId: cleanId,
    });
  }
  const living = residents.filter((r) => !r.dead);
  const avgMorale =
    living.length > 0 ? Math.round(living.reduce((sum, r) => sum + r.mood, 0) / living.length) : 50;
  const policy: EdictId = ALL_EDICTS.includes(state.activeEdict ?? 'balanced')
    ? (state.activeEdict ?? 'balanced')
    : 'balanced';
  const structures = captureStructuresFromState(state);
  const stockpile = cloneStockpile(state.resources);
  const leader = pickActiveLeader(residents);

  const detailBase: Omit<FullSettlementDetail, 'checksum'> = {
    settlementId: cleanId,
    name: state.colonyName || cleanId,
    biome: state.biome,
    mapSeed: clampNonNegInt(state.mapSeed ?? 1001, 1001),
    policy,
    residents,
    structures,
    stockpile,
    activeLeaderId: leader?.id ?? null,
    activeLeaderName: leader?.name ?? null,
    morale: avgMorale,
    capturedWorldDay: worldDay,
  };
  const detail: FullSettlementDetail = {
    ...detailBase,
    checksum: computeDetailChecksum(detailBase),
  };

  // Mark any previously active settlement as summarized if different
  if (cont.activeSettlementId && cont.activeSettlementId !== cleanId) {
    const prev = cont.settlements[cont.activeSettlementId];
    if (prev) {
      prev.summary.lodMode = 'distant_summarized';
    }
  }

  const prevEvents = cont.settlements[cleanId]?.summary.recentEvents ?? [];
  const summary = rebuildSummaryFromDetail(
    detail,
    'active_detailed',
    worldDay,
    worldDay,
    prevEvents,
    cont.promises
  );
  const record: ManagedSettlementRecord = { summary, detail };
  cont.settlements[cleanId] = record;
  cont.activeSettlementId = cleanId;
  return { ok: true, record };
}

export function registerDistantSettlement(
  state: GameState,
  spec: DistantSettlementRegistrationSpec
): { ok: boolean; reason?: string; record?: ManagedSettlementRecord } {
  const cleanId = spec.settlementId?.trim();
  if (!cleanId) return { ok: false, reason: 'settlementId must be non-empty' };
  if (!spec.name?.trim()) return { ok: false, reason: 'settlement name must be non-empty' };
  if (!ALL_BIOMES.includes(spec.biome)) {
    return { ok: false, reason: `invalid biome: ${String(spec.biome)}` };
  }
  const cont = getSettlementContinuity14State(state);
  if (cont.settlements[cleanId]) {
    return { ok: false, reason: `settlement ${cleanId} already registered` };
  }
  if (!Array.isArray(spec.residents) || spec.residents.length === 0) {
    return { ok: false, reason: 'distant settlement must have at least one resident' };
  }

  const seenIds = new Set<string>();
  const residents: SettlementResidentRecord[] = [];
  for (const r of spec.residents) {
    const rid = r.id?.trim();
    if (!rid) return { ok: false, reason: 'resident id must be non-empty' };
    if (seenIds.has(rid)) {
      return { ok: false, reason: `duplicate resident id ${rid} in settlement ${cleanId}` };
    }
    seenIds.add(rid);
    const maxHp = Math.max(1, Math.round(r.maxHp ?? 100));
    const hp = clamp(Math.round(r.hp ?? maxHp), 0, maxHp);
    residents.push({
      id: rid,
      name: r.name?.trim() || rid,
      role: r.role ?? 'settler',
      age: clampNonNegInt(r.age ?? 27, 27),
      skills: { ...(r.skills ?? {}) },
      hp,
      maxHp,
      mood: Math.round(clamp(r.mood ?? 72, 0, 100)),
      isLeader: Boolean(r.isLeader),
      trait: r.trait?.trim() || 'Steady',
      dead: Boolean(r.dead) || hp <= 0,
      originSettlementId: cleanId,
    });
  }

  const worldDay = syncWorldDay(state);
  const policy: EdictId = spec.policy && ALL_EDICTS.includes(spec.policy) ? spec.policy : 'balanced';
  const structures: SettlementStructureSnapshot[] = (spec.structures ?? []).map((st) => ({
    type: st.type,
    count: clampNonNegInt(st.count, 0),
    totalHp: clampNonNegInt(st.totalHp, 0),
  }));
  const stockpile = cloneStockpile(spec.stockpile);
  const living = residents.filter((r) => !r.dead);
  const morale =
    spec.morale !== undefined
      ? Math.round(clamp(spec.morale, 0, 100))
      : living.length > 0
        ? Math.round(living.reduce((s, r) => s + r.mood, 0) / living.length)
        : 50;
  const leader = pickActiveLeader(residents);

  const detailBase: Omit<FullSettlementDetail, 'checksum'> = {
    settlementId: cleanId,
    name: spec.name.trim(),
    biome: spec.biome,
    mapSeed: clampNonNegInt(spec.mapSeed, 2001),
    policy,
    residents,
    structures,
    stockpile,
    activeLeaderId: leader?.id ?? null,
    activeLeaderName: leader?.name ?? null,
    morale,
    capturedWorldDay: worldDay,
  };
  const detail: FullSettlementDetail = {
    ...detailBase,
    checksum: computeDetailChecksum(detailBase),
  };

  const summary = rebuildSummaryFromDetail(
    detail,
    'distant_summarized',
    worldDay,
    worldDay,
    [],
    cont.promises
  );
  const record: ManagedSettlementRecord = { summary, detail };
  cont.settlements[cleanId] = record;
  return { ok: true, record };
}

export function summarizeSettlementToLod(
  state: GameState,
  settlementId: string
): { ok: boolean; reason?: string; summary?: DistantSettlementSummary } {
  const cont = getSettlementContinuity14State(state);
  const rec = cont.settlements[settlementId];
  if (!rec) {
    return { ok: false, reason: `unknown settlement ${settlementId}` };
  }
  const worldDay = syncWorldDay(state);
  // If summarizing the currently active colony, capture latest active GameState fields first
  if (cont.activeSettlementId === settlementId) {
    const refreshed = registerSettlementFromActiveState(state, settlementId);
    if (!refreshed.ok || !refreshed.record) {
      return { ok: false, reason: refreshed.reason ?? 'failed to capture active state' };
    }
  }
  const current = cont.settlements[settlementId];
  current.detail.capturedWorldDay = worldDay;
  current.summary = rebuildSummaryFromDetail(
    current.detail,
    'distant_summarized',
    worldDay,
    current.summary.lastVisitedWorldDay,
    current.summary.recentEvents,
    cont.promises
  );
  if (cont.activeSettlementId === settlementId) {
    cont.activeSettlementId = null;
  }
  return { ok: true, summary: { ...current.summary, stockpile: cloneStockpile(current.summary.stockpile) } };
}

export function stepDistantSettlementsOnSharedCalendar(
  state: GameState,
  targetWorldDay?: number
): { worldDay: number; simulatedSettlementIds: string[]; eventsGenerated: number; overduePromisesBroken: number } {
  const cont = getSettlementContinuity14State(state);
  const syncedDay = syncWorldDay(state);
  const worldDay =
    typeof targetWorldDay === 'number' && Number.isFinite(targetWorldDay)
      ? Math.max(syncedDay, Math.floor(targetWorldDay))
      : syncedDay;

  let eventsGenerated = 0;
  let overduePromisesBroken = 0;
  const simulatedSettlementIds: string[] = [];

  // 1. Check overdue promises on shared world calendar
  for (const promise of cont.promises) {
    if (promise.status === 'active' && worldDay > promise.dueWorldDay) {
      promise.status = 'broken';
      overduePromisesBroken += 1;
      const { season } = getWorldSeasonAndYear(worldDay);
      const fromRec = cont.settlements[promise.fromSettlementId];
      const toRec = cont.settlements[promise.toSettlementId];
      if (fromRec) {
        fromRec.detail.morale = clamp(fromRec.detail.morale - 6, 0, 100);
        fromRec.summary.recentEvents.push({
          id: nextId(cont, 'ev'),
          worldDay,
          season,
          kind: 'promise',
          summary: `World Day ${worldDay}: Missed ${promise.kind} promise to ${toRec?.detail.name ?? promise.toSettlementId} (${promise.description}).`,
        });
        eventsGenerated += 1;
      }
      if (toRec) {
        toRec.detail.morale = clamp(toRec.detail.morale - 4, 0, 100);
        toRec.summary.recentEvents.push({
          id: nextId(cont, 'ev'),
          worldDay,
          season,
          kind: 'promise',
          summary: `World Day ${worldDay}: ${fromRec?.detail.name ?? promise.fromSettlementId} failed to fulfill ${promise.kind} promise.`,
        });
        eventsGenerated += 1;
      }
    }
  }

  // 2. Step each distant_summarized settlement deterministically day-by-day
  for (const settlementId of Object.keys(cont.settlements).sort()) {
    const rec = cont.settlements[settlementId];
    if (rec.summary.lodMode !== 'distant_summarized') {
      rec.summary.lastSimulatedWorldDay = Math.max(rec.summary.lastSimulatedWorldDay, worldDay);
      continue;
    }
    const startDay = rec.summary.lastSimulatedWorldDay;
    if (worldDay <= startDay) continue;

    simulatedSettlementIds.push(settlementId);
    const living = rec.detail.residents.filter((r) => !r.dead);
    const livingCount = living.length;

    for (let d = startDay + 1; d <= worldDay; d++) {
      const { season } = getWorldSeasonAndYear(d);

      // Ensure active leader continuity
      const prevLeaderId = rec.detail.activeLeaderId;
      const currentLeader = pickActiveLeader(rec.detail.residents);
      if (currentLeader && currentLeader.id !== prevLeaderId) {
        rec.summary.recentEvents.push({
          id: nextId(cont, 'ev'),
          worldDay: d,
          season,
          kind: 'leadership',
          summary: `World Day ${d}: ${currentLeader.name} assumed leadership of ${rec.detail.name}.`,
        });
        eventsGenerated += 1;
      }

      if (livingCount > 0) {
        const rates = computeDailyRates(rec.detail.biome, season, rec.detail.policy, livingCount);
        // Apply food balance cleanly to stockpile (both detail and summary stay strictly identical!)
        const foodDelta = Math.round(rates.dailyNetFood);
        if (foodDelta >= 0) {
          rec.detail.stockpile.meal += foodDelta;
        } else {
          let deficit = Math.abs(foodDelta);
          const mealUsed = Math.min(rec.detail.stockpile.meal, deficit);
          rec.detail.stockpile.meal -= mealUsed;
          deficit -= mealUsed;
          if (deficit > 0) {
            const rawUsed = Math.min(rec.detail.stockpile.raw_food, deficit);
            rec.detail.stockpile.raw_food -= rawUsed;
            deficit -= rawUsed;
          }
          if (deficit > 0) {
            rec.detail.morale = clamp(rec.detail.morale - 4, 0, 100);
          }
        }
        rec.detail.stockpile.wood += Math.max(0, rates.dailyNetWood);
        if (rec.detail.policy === 'overtime') {
          rec.detail.stockpile.stone += Math.max(1, Math.floor(livingCount * 1.5));
          rec.detail.morale = clamp(rec.detail.morale - 1, 0, 100);
        } else if (rec.detail.policy === 'generous_rations') {
          rec.detail.morale = clamp(rec.detail.morale + 2, 0, 100);
        } else {
          // Gentle drift toward baseline 70
          if (rec.detail.morale < 70) rec.detail.morale = clamp(rec.detail.morale + 1, 0, 100);
        }

        // Deterministic off-screen chronicle beat every 2 days using FNV hash of (id, seed, day)
        const rollVal = parseInt(fnv1aHex(`${settlementId}:${rec.detail.mapSeed}:${d}`).slice(0, 4), 16) % 100;
        if (d % 2 === 0) {
          if (rollVal < 35) {
            const harvestYield = Math.max(2, livingCount * 2);
            rec.detail.stockpile.raw_food += harvestYield;
            rec.summary.recentEvents.push({
              id: nextId(cont, 'ev'),
              worldDay: d,
              season,
              kind: 'harvest',
              summary: `World Day ${d} (${season}): ${rec.detail.name} stored +${harvestYield} raw food.`,
            });
            eventsGenerated += 1;
          } else if (rollVal < 70) {
            const craftYield = Math.max(2, livingCount);
            rec.detail.stockpile.steel += craftYield;
            rec.summary.recentEvents.push({
              id: nextId(cont, 'ev'),
              worldDay: d,
              season,
              kind: 'craft',
              summary: `World Day ${d} (${season}): ${rec.detail.name} salvaged/smelted +${craftYield} steel.`,
            });
            eventsGenerated += 1;
          } else {
            const woodBurn = Math.min(rec.detail.stockpile.wood, Math.max(3, livingCount * 2));
            rec.detail.stockpile.wood -= woodBurn;
            rec.summary.recentEvents.push({
              id: nextId(cont, 'ev'),
              worldDay: d,
              season,
              kind: 'storm',
              summary: `World Day ${d} (${season}): Rough weather at ${rec.detail.name} consumed ${woodBurn} wood for shelter fires.`,
            });
            eventsGenerated += 1;
          }
        }
      }
    }

    // Sync resident moods gently toward settlement morale without losing individual identities
    for (const r of rec.detail.residents) {
      if (!r.dead) {
        r.mood = Math.round(clamp((r.mood + rec.detail.morale) / 2, 0, 100));
      }
    }
    rec.detail.capturedWorldDay = worldDay;
    rec.summary = rebuildSummaryFromDetail(
      rec.detail,
      'distant_summarized',
      worldDay,
      rec.summary.lastVisitedWorldDay,
      rec.summary.recentEvents,
      cont.promises
    );
  }

  return { worldDay, simulatedSettlementIds, eventsGenerated, overduePromisesBroken };
}

export function visitSettlementAndRestoreDetail(
  state: GameState,
  targetSettlementId: string
): SettlementVisitRestoreResult {
  const cont = getSettlementContinuity14State(state);
  const worldDay = syncWorldDay(state);
  const target = cont.settlements[targetSettlementId];
  if (!target) {
    return {
      ok: false,
      reason: `unknown settlement ${targetSettlementId}`,
      worldDay,
      restored: null,
      previousSummarized: null,
      driftDetected: false,
      duplicateResidentIds: [],
    };
  }
  if (cont.activeSettlementId === targetSettlementId && target.summary.lodMode === 'active_detailed') {
    return {
      ok: false,
      reason: `settlement ${targetSettlementId} is already active`,
      worldDay,
      restored: null,
      previousSummarized: null,
      driftDetected: false,
      duplicateResidentIds: [],
    };
  }

  // Step all distant settlements up to the exact shared world day before visiting
  stepDistantSettlementsOnSharedCalendar(state, worldDay);

  let previousSummarized: DistantSettlementSummary | null = null;
  if (cont.activeSettlementId && cont.activeSettlementId !== targetSettlementId) {
    const sumRes = summarizeSettlementToLod(state, cont.activeSettlementId);
    if (sumRes.ok && sumRes.summary) {
      previousSummarized = sumRes.summary;
    }
  }

  // Verify checksum integrity and duplicate-free residents before activating
  const preChecksum = target.detail.checksum;
  const recomputed = computeDetailChecksum({
    settlementId: target.detail.settlementId,
    name: target.detail.name,
    biome: target.detail.biome,
    mapSeed: target.detail.mapSeed,
    policy: target.detail.policy,
    residents: target.detail.residents,
    structures: target.detail.structures,
    stockpile: target.detail.stockpile,
    activeLeaderId: target.detail.activeLeaderId,
    activeLeaderName: target.detail.activeLeaderName,
    morale: target.detail.morale,
    capturedWorldDay: target.detail.capturedWorldDay,
  });
  const driftDetected = preChecksum !== recomputed;

  const seen = new Set<string>();
  const duplicateResidentIds: string[] = [];
  for (const r of target.detail.residents) {
    if (seen.has(r.id)) duplicateResidentIds.push(r.id);
    seen.add(r.id);
  }

  // Restore full interactive detail into active state metadata
  const { season } = getWorldSeasonAndYear(worldDay);
  target.summary.recentEvents.push({
    id: nextId(cont, 'ev'),
    worldDay,
    season,
    kind: 'visit',
    summary: `World Day ${worldDay}: Restored full interactive detail for ${target.detail.name} (${target.detail.residents.filter((r) => !r.dead).length} residents).`,
  });
  target.summary = rebuildSummaryFromDetail(
    target.detail,
    'active_detailed',
    worldDay,
    worldDay,
    target.summary.recentEvents,
    cont.promises
  );
  cont.activeSettlementId = targetSettlementId;

  // Apply restored colony identity & stockpile onto active GameState cleanly
  state.colonyName = target.detail.name;
  state.biome = target.detail.biome;
  state.mapSeed = target.detail.mapSeed;
  state.activeEdict = target.detail.policy;
  state.mayorId = target.detail.activeLeaderId;
  for (const k of ALL_RESOURCE_KEYS) {
    state.resources[k] = target.detail.stockpile[k];
  }

  // Synchronize living colony pawns cleanly with restored resident roster (no duplicates!)
  const templatePawn = state.pawns.find((p) => p.faction === 'colony');
  const nonColonyPawns = state.pawns.filter((p) => p.faction !== 'colony');
  const existingById = new Map(state.pawns.filter((p) => p.faction === 'colony').map((p) => [p.id, p]));
  const restoredColonyPawns: Pawn[] = [];

  for (let i = 0; i < target.detail.residents.length; i++) {
    const r = target.detail.residents[i];
    const existing = existingById.get(r.id);
    if (existing) {
      existing.name = r.name;
      existing.hp = r.hp;
      existing.maxHp = r.maxHp;
      existing.mood = r.mood;
      existing.dead = r.dead;
      existing.isMayor = r.isLeader;
      existing.trait = r.trait;
      for (const sk of ALL_SKILL_KEYS) {
        if (typeof r.skills[sk] === 'number') existing.skills[sk] = r.skills[sk]!;
      }
      restoredColonyPawns.push(existing);
    } else if (templatePawn) {
      const cloned: Pawn = structuredClone(templatePawn);
      cloned.id = r.id;
      cloned.name = r.name;
      cloned.age = r.age;
      cloned.hp = r.hp;
      cloned.maxHp = r.maxHp;
      cloned.mood = r.mood;
      cloned.dead = r.dead;
      cloned.downed = false;
      cloned.bleeding = 0;
      cloned.isMayor = r.isLeader;
      cloned.trait = r.trait;
      cloned.x = Math.min(state.width - 2, Math.max(1, 20 + (i % 5)));
      cloned.y = Math.min(state.height - 2, Math.max(1, 20 + Math.floor(i / 5)));
      cloned.awayOnExpeditionId = null;
      for (const sk of ALL_SKILL_KEYS) {
        if (typeof r.skills[sk] === 'number') cloned.skills[sk] = r.skills[sk]!;
      }
      restoredColonyPawns.push(cloned);
    }
  }
  state.pawns = [...restoredColonyPawns, ...nonColonyPawns];

  return {
    ok: !driftDetected && duplicateResidentIds.length === 0,
    reason: driftDetected
      ? 'settlement detail checksum drift detected'
      : duplicateResidentIds.length > 0
        ? `duplicate resident IDs: ${duplicateResidentIds.join(', ')}`
        : undefined,
    worldDay,
    restored: structuredClone(target.detail),
    previousSummarized,
    driftDetected,
    duplicateResidentIds,
  };
}

export function recordSettlementExchange(
  state: GameState,
  input: SettlementExchangeInput
): SettlementExchangeResult {
  const cont = getSettlementContinuity14State(state);
  const worldDay = syncWorldDay(state);
  const { season } = getWorldSeasonAndYear(worldDay);

  const reject = (reason: string): SettlementExchangeResult => {
    const entry: SettlementExchangeLedgerEntry = {
      id: nextId(cont, 'ex'),
      worldDay,
      season,
      kind: input.kind,
      fromSettlementId: input.fromSettlementId,
      toSettlementId: input.toSettlementId,
      goods: input.goods ? { ...input.goods } : undefined,
      residentId: input.residentId,
      newsHeadline: input.newsHeadline,
      status: 'rejected',
      reason,
    };
    cont.exchangeLedger.push(entry);
    return { ok: false, reason, entry };
  };

  if (input.fromSettlementId === input.toSettlementId) {
    return reject('cannot exchange with the same settlement');
  }
  const fromRec = cont.settlements[input.fromSettlementId];
  const toRec = cont.settlements[input.toSettlementId];
  if (!fromRec) return reject(`unknown sender settlement ${input.fromSettlementId}`);
  if (!toRec) return reject(`unknown receiver settlement ${input.toSettlementId}`);

  // Keep active settlement synced with GameState before validating balances
  if (cont.activeSettlementId === input.fromSettlementId) {
    registerSettlementFromActiveState(state, input.fromSettlementId);
  }
  if (cont.activeSettlementId === input.toSettlementId) {
    registerSettlementFromActiveState(state, input.toSettlementId);
  }
  const sender = cont.settlements[input.fromSettlementId];
  const receiver = cont.settlements[input.toSettlementId];

  if (input.kind === 'trade') {
    const goods = input.goods ?? {};
    let totalMoved = 0;
    for (const k of ALL_RESOURCE_KEYS) {
      const qty = goods[k] ?? 0;
      if (!Number.isFinite(qty) || qty < 0) {
        return reject(`invalid trade quantity for ${k}`);
      }
      const intQty = Math.floor(qty);
      if (intQty > sender.detail.stockpile[k]) {
        return reject(`insufficient ${k} in ${sender.detail.name} (have ${sender.detail.stockpile[k]}, need ${intQty})`);
      }
      totalMoved += intQty;
    }
    if (totalMoved <= 0) {
      return reject('trade exchange requires positive resource quantity');
    }
    const cleanGoods: Partial<SettlementStockpile> = {};
    for (const k of ALL_RESOURCE_KEYS) {
      const intQty = Math.floor(goods[k] ?? 0);
      if (intQty > 0) {
        sender.detail.stockpile[k] -= intQty;
        receiver.detail.stockpile[k] += intQty;
        cleanGoods[k] = intQty;
        if (cont.activeSettlementId === sender.detail.settlementId) state.resources[k] = sender.detail.stockpile[k];
        if (cont.activeSettlementId === receiver.detail.settlementId) state.resources[k] = receiver.detail.stockpile[k];
      }
    }
    const entry: SettlementExchangeLedgerEntry = {
      id: nextId(cont, 'ex'),
      worldDay,
      season,
      kind: 'trade',
      fromSettlementId: sender.detail.settlementId,
      toSettlementId: receiver.detail.settlementId,
      goods: cleanGoods,
      status: 'settled',
    };
    cont.exchangeLedger.push(entry);
    const desc = Object.entries(cleanGoods)
      .map(([k, v]) => `${v} ${k}`)
      .join(', ');
    sender.summary.recentEvents.push({
      id: nextId(cont, 'ev'),
      worldDay,
      season,
      kind: 'trade',
      summary: `World Day ${worldDay}: Dispatched ${desc} to ${receiver.detail.name}.`,
    });
    receiver.summary.recentEvents.push({
      id: nextId(cont, 'ev'),
      worldDay,
      season,
      kind: 'trade',
      summary: `World Day ${worldDay}: Received ${desc} from ${sender.detail.name}.`,
    });
    sender.summary = rebuildSummaryFromDetail(
      sender.detail,
      sender.summary.lodMode,
      worldDay,
      sender.summary.lastVisitedWorldDay,
      sender.summary.recentEvents,
      cont.promises
    );
    receiver.summary = rebuildSummaryFromDetail(
      receiver.detail,
      receiver.summary.lodMode,
      worldDay,
      receiver.summary.lastVisitedWorldDay,
      receiver.summary.recentEvents,
      cont.promises
    );
    return { ok: true, entry };
  }

  if (input.kind === 'resident_transfer') {
    const rid = input.residentId?.trim();
    if (!rid) return reject('residentId required for resident_transfer');
    const idx = sender.detail.residents.findIndex((r) => r.id === rid);
    if (idx < 0) return reject(`resident ${rid} not found in ${sender.detail.name}`);
    const resident = sender.detail.residents[idx];
    if (resident.dead) return reject(`cannot transfer deceased resident ${resident.name}`);
    if (receiver.detail.residents.some((r) => r.id === rid)) {
      return reject(`resident ${rid} already exists in ${receiver.detail.name}`);
    }
    sender.detail.residents.splice(idx, 1);
    resident.isLeader = false;
    receiver.detail.residents.push(resident);

    // Keep active GameState pawns synchronized if either settlement is active
    if (cont.activeSettlementId === sender.detail.settlementId) {
      state.pawns = state.pawns.filter((p) => p.id !== rid);
    }
    const entry: SettlementExchangeLedgerEntry = {
      id: nextId(cont, 'ex'),
      worldDay,
      season,
      kind: 'resident_transfer',
      fromSettlementId: sender.detail.settlementId,
      toSettlementId: receiver.detail.settlementId,
      residentId: resident.id,
      residentName: resident.name,
      status: 'settled',
    };
    cont.exchangeLedger.push(entry);
    sender.summary.recentEvents.push({
      id: nextId(cont, 'ev'),
      worldDay,
      season,
      kind: 'envoy',
      summary: `World Day ${worldDay}: ${resident.name} relocated to ${receiver.detail.name}.`,
    });
    receiver.summary.recentEvents.push({
      id: nextId(cont, 'ev'),
      worldDay,
      season,
      kind: 'envoy',
      summary: `World Day ${worldDay}: Welcomed ${resident.name} from ${sender.detail.name}.`,
    });
    sender.summary = rebuildSummaryFromDetail(
      sender.detail,
      sender.summary.lodMode,
      worldDay,
      sender.summary.lastVisitedWorldDay,
      sender.summary.recentEvents,
      cont.promises
    );
    receiver.summary = rebuildSummaryFromDetail(
      receiver.detail,
      receiver.summary.lodMode,
      worldDay,
      receiver.summary.lastVisitedWorldDay,
      receiver.summary.recentEvents,
      cont.promises
    );
    return { ok: true, entry };
  }

  if (input.kind === 'news' || input.kind === 'envoy') {
    const headline = input.newsHeadline?.trim();
    if (!headline) return reject(`non-empty newsHeadline required for ${input.kind}`);
    const entry: SettlementExchangeLedgerEntry = {
      id: nextId(cont, 'ex'),
      worldDay,
      season,
      kind: input.kind,
      fromSettlementId: sender.detail.settlementId,
      toSettlementId: receiver.detail.settlementId,
      newsHeadline: headline,
      status: 'settled',
    };
    cont.exchangeLedger.push(entry);
    if (input.kind === 'envoy') {
      receiver.detail.morale = clamp(receiver.detail.morale + 3, 0, 100);
    }
    receiver.summary.recentEvents.push({
      id: nextId(cont, 'ev'),
      worldDay,
      season,
      kind: 'envoy',
      summary: `World Day ${worldDay} (${input.kind} from ${sender.detail.name}): ${headline}`,
    });
    receiver.summary = rebuildSummaryFromDetail(
      receiver.detail,
      receiver.summary.lodMode,
      worldDay,
      receiver.summary.lastVisitedWorldDay,
      receiver.summary.recentEvents,
      cont.promises
    );
    return { ok: true, entry };
  }

  if (input.kind === 'promise') {
    const desc = input.promiseDescription?.trim();
    const dueIn = Math.floor(input.promiseDueInDays ?? 0);
    if (!desc) return reject('promiseDescription is required');
    if (!Number.isFinite(dueIn) || dueIn < 1) return reject('promiseDueInDays must be >= 1');
    const promise: SettlementPromiseRecord = {
      id: nextId(cont, 'prm'),
      fromSettlementId: sender.detail.settlementId,
      toSettlementId: receiver.detail.settlementId,
      kind: input.promiseKind ?? 'aid',
      description: desc,
      createdWorldDay: worldDay,
      dueWorldDay: worldDay + dueIn,
      status: 'active',
    };
    cont.promises.push(promise);
    const entry: SettlementExchangeLedgerEntry = {
      id: nextId(cont, 'ex'),
      worldDay,
      season,
      kind: 'promise',
      fromSettlementId: sender.detail.settlementId,
      toSettlementId: receiver.detail.settlementId,
      promiseId: promise.id,
      newsHeadline: desc,
      status: 'settled',
    };
    cont.exchangeLedger.push(entry);
    sender.summary.recentEvents.push({
      id: nextId(cont, 'ev'),
      worldDay,
      season,
      kind: 'promise',
      summary: `World Day ${worldDay}: Pledged ${promise.kind} to ${receiver.detail.name} by World Day ${promise.dueWorldDay}.`,
    });
    receiver.summary.recentEvents.push({
      id: nextId(cont, 'ev'),
      worldDay,
      season,
      kind: 'promise',
      summary: `World Day ${worldDay}: Received ${promise.kind} pledge from ${sender.detail.name} due World Day ${promise.dueWorldDay}.`,
    });
    sender.summary = rebuildSummaryFromDetail(
      sender.detail,
      sender.summary.lodMode,
      worldDay,
      sender.summary.lastVisitedWorldDay,
      sender.summary.recentEvents,
      cont.promises
    );
    receiver.summary = rebuildSummaryFromDetail(
      receiver.detail,
      receiver.summary.lodMode,
      worldDay,
      receiver.summary.lastVisitedWorldDay,
      receiver.summary.recentEvents,
      cont.promises
    );
    return { ok: true, entry, promise };
  }

  return reject(`unsupported exchange kind: ${String(input.kind)}`);
}

export function resolveSettlementPromise(
  state: GameState,
  promiseId: string,
  outcome: 'kept' | 'broken'
): { ok: boolean; reason?: string; promise?: SettlementPromiseRecord } {
  const cont = getSettlementContinuity14State(state);
  const promise = cont.promises.find((p) => p.id === promiseId);
  if (!promise) return { ok: false, reason: `unknown promise ${promiseId}` };
  if (promise.status !== 'active') {
    return { ok: false, reason: `promise ${promiseId} is already ${promise.status}` };
  }
  const worldDay = syncWorldDay(state);
  const { season } = getWorldSeasonAndYear(worldDay);
  promise.status = outcome;
  const fromRec = cont.settlements[promise.fromSettlementId];
  const toRec = cont.settlements[promise.toSettlementId];
  const delta = outcome === 'kept' ? 5 : -6;
  if (fromRec) {
    fromRec.detail.morale = clamp(fromRec.detail.morale + delta, 0, 100);
    fromRec.summary.recentEvents.push({
      id: nextId(cont, 'ev'),
      worldDay,
      season,
      kind: 'promise',
      summary: `World Day ${worldDay}: Promise ${promise.id} marked ${outcome}.`,
    });
    fromRec.summary = rebuildSummaryFromDetail(
      fromRec.detail,
      fromRec.summary.lodMode,
      worldDay,
      fromRec.summary.lastVisitedWorldDay,
      fromRec.summary.recentEvents,
      cont.promises
    );
  }
  if (toRec) {
    toRec.detail.morale = clamp(toRec.detail.morale + (outcome === 'kept' ? 4 : -5), 0, 100);
    toRec.summary.recentEvents.push({
      id: nextId(cont, 'ev'),
      worldDay,
      season,
      kind: 'promise',
      summary: `World Day ${worldDay}: Promise ${promise.id} from ${fromRec?.detail.name ?? promise.fromSettlementId} was ${outcome}.`,
    });
    toRec.summary = rebuildSummaryFromDetail(
      toRec.detail,
      toRec.summary.lodMode,
      worldDay,
      toRec.summary.lastVisitedWorldDay,
      toRec.summary.recentEvents,
      cont.promises
    );
  }
  return { ok: true, promise: { ...promise } };
}

export function getDistantCityOverview(state: GameState): DistantCityOverview {
  const cont = getSettlementContinuity14State(state);
  const worldDay = syncWorldDay(state);
  const { season, year } = getWorldSeasonAndYear(worldDay);
  const summaries = Object.keys(cont.settlements)
    .sort()
    .map((id) => {
      const s = cont.settlements[id].summary;
      return {
        ...s,
        stockpile: cloneStockpile(s.stockpile),
        recentEvents: s.recentEvents.map((e) => ({ ...e })),
      };
    });
  return {
    worldDay,
    season,
    year,
    activeSettlementId: cont.activeSettlementId,
    summaries,
    ledger: cont.exchangeLedger.map((e) => ({ ...e, goods: e.goods ? { ...e.goods } : undefined })),
    promises: cont.promises.map((p) => ({ ...p })),
  };
}

// ============================================================================
// RF-132: Pre-Cooler Grid Audit, Outage Pivot & Fuel Comparison
// ============================================================================

export type ClimateAuditVerdict =
  | 'approved'
  | 'expand_grid_first'
  | 'use_passive_or_fuel_first'
  | 'blocked_missing_tech';

export interface ClimateGridProposal {
  targetStructure: 'cooler' | 'heater';
  count?: number;
  protectedMeals?: number;
  enclosedRoom?: boolean;
  roomWalls?: 'wood_wall' | 'stone_wall' | 'none';
}

export interface ClimateGridAuditReport {
  id: string;
  worldDay: number;
  targetStructure: 'cooler' | 'heater';
  count: number;
  ambientTempC: number;
  weatherType: GameState['weather']['type'];
  electricityUnlocked: boolean;
  solarPanels: number;
  batteries: number;
  daytimeGenerationW: number;
  batteryDischargeCapW: number;
  storedWh: number;
  maxWh: number;
  currentDemandW: number;
  proposedAddedW: number;
  projectedDemandW: number;
  daytimeSurplusW: number;
  nightNeedWh: number;
  daytimeRechargeWh: number;
  daytimeSurplusOk: boolean;
  nightDischargeOk: boolean;
  nightStorageOk: boolean;
  flareExposed: boolean;
  deficitW: number;
  nightShortfallWh: number;
  recommendedAdditionalSolar: number;
  recommendedAdditionalBatteries: number;
  projectedMealsSavedPerDay: number;
  verdict: ClimateAuditVerdict;
  prerequisites: string[];
  revisedByOutagePivotId?: string;
}

export type OutageCause = 'solar_flare' | 'night_depletion' | 'overload' | 'grid_damage';

export interface GridLoadEntry {
  key: string;
  structureType: StructureType;
  x: number;
  y: number;
  watts: number;
  priority: 1 | 2 | 3 | 4 | 5;
  priorityLabel: string;
}

export interface OutagePivotPlan {
  id: string;
  worldDay: number;
  cause: OutageCause;
  ambientTempC: number;
  availableSupplyW: number;
  totalDemandBeforeW: number;
  remainingDemandW: number;
  linkedAuditId: string | null;
  shedLoads: GridLoadEntry[];
  keptLoads: GridLoadEntry[];
  fallbackActions: string[];
  estimatedMealsSaved: number;
  estimatedWoodNeeded: number;
  status: 'active' | 'restored';
  restoredWorldDay?: number;
}

export type ClimateStrategyId = 'wood_fuel' | 'battery_solar' | 'passive_insulation';

export interface ClimateStrategyComparisonRow {
  strategy: ClimateStrategyId;
  label: string;
  buildCost: Partial<SettlementStockpile>;
  dailyWoodBurn: number;
  totalWoodOverHorizon: number;
  requiresElectricity: boolean;
  flareImmune: boolean;
  nightCoveragePct: number;
  spoilagePreventionPct: number;
  mealsSaved: number;
  silverEquivalentCost: number;
  viableNow: boolean;
  blockingReasons: string[];
}

export interface ClimateStrategyComparisonReport {
  worldDay: number;
  horizonDays: number;
  ambientTempC: number;
  mealsAtRisk: number;
  unmitigatedSpoilageMeals: number;
  strategies: ClimateStrategyComparisonRow[];
  recommendedStrategy: ClimateStrategyId;
  materialsSavedVsElectric: {
    steelSavedByWoodFuel: number;
    steelSavedByPassive: number;
    woodSavedByPassiveVsFuel: number;
    mealsPreservedByRecommended: number;
  };
  tradeoffSummary: string;
}

const SOLAR_W_PER_PANEL = 420;
const DAYLIGHT_HOURS = 13;
const NIGHT_HOURS = 11;
const BATTERY_WH_EACH = 600;
const BATTERY_DISCHARGE_W_EACH = 320;

export function auditClimateGridReadiness(
  state: GameState,
  proposal: ClimateGridProposal
): ClimateGridAuditReport {
  const cont = getSettlementContinuity14State(state);
  const worldDay = syncWorldDay(state);
  const count = Math.max(1, Math.floor(proposal.count ?? 1));
  const unitWatts = STRUCTURES[proposal.targetStructure].powerUse ?? (proposal.targetStructure === 'cooler' ? 110 : 90);
  const proposedAddedW = unitWatts * count;

  const idx = getColonyIndex(state);
  const counts = idx.structureCounts;
  const solarPanels = counts.solar_panel ?? 0;
  const batteries = counts.battery ?? 0;
  const power = getColonyPower(state);
  const ambientTempC = getAmbientTemperature(state);
  const electricityUnlocked = Boolean(state.research.unlocked.electricity);
  const flareExposed = state.weather.type === 'solar_flare';

  const daytimeGenerationW = solarPanels * SOLAR_W_PER_PANEL;
  const batteryDischargeCapW = batteries * BATTERY_DISCHARGE_W_EACH;
  const maxWh = batteries * BATTERY_WH_EACH;
  const storedWh = power.storedWh;
  const currentDemandW = power.demand;
  const projectedDemandW = currentDemandW + proposedAddedW;
  const daytimeSurplusW = daytimeGenerationW - projectedDemandW;
  const nightNeedWh = projectedDemandW * NIGHT_HOURS;
  const daytimeRechargeWh = Math.max(0, daytimeSurplusW) * DAYLIGHT_HOURS;

  const daytimeSurplusOk = daytimeGenerationW >= projectedDemandW && daytimeRechargeWh >= Math.min(maxWh, nightNeedWh);
  const nightDischargeOk = batteryDischargeCapW >= projectedDemandW;
  const nightStorageOk = maxWh >= nightNeedWh && daytimeRechargeWh >= nightNeedWh;

  const deficitW = Math.max(0, projectedDemandW - daytimeGenerationW);
  const nightShortfallWh = Math.max(0, nightNeedWh - Math.min(maxWh, daytimeRechargeWh));

  // Compute concrete additional hardware needed to sustain 24h cycle
  const minTotalSolarFor24h = Math.ceil((projectedDemandW * 24) / (SOLAR_W_PER_PANEL * DAYLIGHT_HOURS));
  const recommendedAdditionalSolar = Math.max(0, minTotalSolarFor24h - solarPanels);
  const minTotalBatteriesByWh = Math.ceil(nightNeedWh / BATTERY_WH_EACH);
  const minTotalBatteriesByDischarge = Math.ceil(projectedDemandW / BATTERY_DISCHARGE_W_EACH);
  const recommendedAdditionalBatteries = Math.max(
    0,
    Math.max(minTotalBatteriesByWh, minTotalBatteriesByDischarge) - batteries
  );

  const reportPantry = pantryReport(state);
  const mealsAtRisk = Math.max(0, Math.floor(proposal.protectedMeals ?? Math.max(state.resources.meal, reportPantry.tracked)));
  const dailySpoilageRate = ambientTempC >= 32 ? 0.35 : ambientTempC >= 18 ? 0.2 : ambientTempC > 0 ? 0.1 : 0;
  const projectedMealsSavedPerDay =
    proposal.targetStructure === 'cooler'
      ? Math.round(mealsAtRisk * dailySpoilageRate * 10) / 10
      : 0;

  const prerequisites: string[] = [];
  if (!electricityUnlocked) {
    prerequisites.push('Research Electricity before placing powered climate appliances.');
  }
  if (recommendedAdditionalSolar > 0) {
    prerequisites.push(`Build +${recommendedAdditionalSolar} Solar Panel(s) to cover ${projectedDemandW}W load and recharge.`);
  }
  if (recommendedAdditionalBatteries > 0) {
    prerequisites.push(`Build +${recommendedAdditionalBatteries} Power Battery(s) to cover ${nightNeedWh} Wh overnight.`);
  }
  if (proposal.enclosedRoom === false || proposal.roomWalls === 'none') {
    prerequisites.push('Enclose the target room with walls and a door so thermal conditioning is not wasted.');
  }
  if (flareExposed) {
    prerequisites.push('Solar flare active: delay reliance on electric climate control and prepare campfire/passive insulation.');
  }

  let verdict: ClimateAuditVerdict;
  if (!electricityUnlocked) {
    verdict = 'blocked_missing_tech';
  } else if (flareExposed) {
    verdict = 'use_passive_or_fuel_first';
  } else if (!daytimeSurplusOk || !nightDischargeOk || !nightStorageOk) {
    const steelNeeded =
      recommendedAdditionalSolar * (STRUCTURES.solar_panel.cost.steel ?? 25) +
      recommendedAdditionalBatteries * (STRUCTURES.battery.cost.steel ?? 18) +
      count * (STRUCTURES[proposal.targetStructure].cost.steel ?? 18);
    verdict = state.resources.steel < steelNeeded ? 'use_passive_or_fuel_first' : 'expand_grid_first';
  } else {
    verdict = 'approved';
  }

  const audit: ClimateGridAuditReport = {
    id: nextId(cont, 'aud'),
    worldDay,
    targetStructure: proposal.targetStructure,
    count,
    ambientTempC,
    weatherType: state.weather.type,
    electricityUnlocked,
    solarPanels,
    batteries,
    daytimeGenerationW,
    batteryDischargeCapW,
    storedWh,
    maxWh,
    currentDemandW,
    proposedAddedW,
    projectedDemandW,
    daytimeSurplusW,
    nightNeedWh,
    daytimeRechargeWh,
    daytimeSurplusOk,
    nightDischargeOk,
    nightStorageOk,
    flareExposed,
    deficitW,
    nightShortfallWh,
    recommendedAdditionalSolar,
    recommendedAdditionalBatteries,
    projectedMealsSavedPerDay,
    verdict,
    prerequisites,
  };
  cont.gridAudits.push(audit);
  if (cont.gridAudits.length > 30) cont.gridAudits.shift();
  return { ...audit, prerequisites: [...audit.prerequisites] };
}

function classifyLoadPriority(
  structureType: StructureType,
  ambientTempC: number,
  shipLaunchActive: boolean
): { priority: 1 | 2 | 3 | 4 | 5; label: string } {
  if (structureType === 'ship_reactor' && shipLaunchActive) {
    return { priority: 1, label: 'Critical Launch Reactor' };
  }
  if (structureType === 'heater' && ambientTempC <= 5) {
    return { priority: 1, label: 'Life-Support Heating' };
  }
  if (structureType === 'cooler' && ambientTempC >= 28) {
    return { priority: 1, label: 'Critical Cold Storage' };
  }
  if (structureType === 'turret') {
    return { priority: 2, label: 'Perimeter Defense' };
  }
  if (structureType === 'cooler' || structureType === 'heater') {
    return { priority: 3, label: 'Climate Control' };
  }
  if (structureType === 'stove') {
    return { priority: 3, label: 'Electric Kitchen' };
  }
  if (structureType === 'lamp') {
    return { priority: 4, label: 'Lighting' };
  }
  return { priority: 5, label: 'Non-Urgent Research' };
}

function enumeratePoweredLoads(state: GameState, ambientTempC: number): GridLoadEntry[] {
  const loads: GridLoadEntry[] = [];
  for (let y = 0; y < state.tiles.length; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x++) {
      const st = row[x]?.structure;
      if (!st || st.hp <= 0) continue;
      const watts =
        st.type === 'ship_reactor'
          ? state.shipLaunch.active
            ? 200
            : 0
          : STRUCTURES[st.type].powerUse ?? 0;
      if (watts <= 0) continue;
      const { priority, label } = classifyLoadPriority(st.type, ambientTempC, state.shipLaunch.active);
      loads.push({
        key: `${st.type}@${x},${y}`,
        structureType: st.type,
        x,
        y,
        watts,
        priority,
        priorityLabel: label,
      });
    }
  }
  return loads;
}

export function executeOutagePivot(
  state: GameState,
  explicitCause?: OutageCause
): { ok: boolean; outageDetected: boolean; reason?: string; plan?: OutagePivotPlan } {
  const cont = getSettlementContinuity14State(state);
  const worldDay = syncWorldDay(state);
  const power = getColonyPower(state);
  const ambientTempC = getAmbientTemperature(state);
  const idx = getColonyIndex(state);
  const isDay = state.hour >= 6 && state.hour <= 19;

  const availableSupplyW =
    state.weather.type === 'solar_flare' || explicitCause === 'solar_flare'
      ? 0
      : (isDay ? (idx.structureCounts.solar_panel ?? 0) * SOLAR_W_PER_PANEL : 0) +
        (power.storedWh > 2 ? (idx.structureCounts.battery ?? 0) * BATTERY_DISCHARGE_W_EACH : 0);

  const loads = enumeratePoweredLoads(state, ambientTempC);
  const totalDemandBeforeW = loads.reduce((sum, l) => sum + l.watts, 0);

  const detected =
    Boolean(explicitCause) ||
    state.weather.type === 'solar_flare' ||
    (totalDemandBeforeW > 0 && (!power.powered || availableSupplyW < totalDemandBeforeW));

  if (!detected) {
    return {
      ok: true,
      outageDetected: false,
      reason: 'grid is healthy and powered; no outage pivot needed',
    };
  }

  const cause: OutageCause =
    explicitCause ??
    (state.weather.type === 'solar_flare'
      ? 'solar_flare'
      : !isDay && power.storedWh <= 2
        ? 'night_depletion'
        : totalDemandBeforeW > availableSupplyW
          ? 'overload'
          : 'grid_damage');

  // Deterministic shedding order: lowest priority (highest priority number 5->1), then largest wattage, then type, then y, then x
  const shedOrder = [...loads].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (b.watts !== a.watts) return b.watts - a.watts;
    if (a.structureType !== b.structureType) return a.structureType.localeCompare(b.structureType);
    if (a.y !== b.y) return a.y - b.y;
    return a.x - b.x;
  });

  let remainingDemandW = totalDemandBeforeW;
  const shedLoads: GridLoadEntry[] = [];
  const keptLoads: GridLoadEntry[] = [];

  for (const load of shedOrder) {
    if (remainingDemandW > availableSupplyW || availableSupplyW === 0) {
      shedLoads.push(load);
      remainingDemandW -= load.watts;
    } else {
      keptLoads.push(load);
    }
  }

  const fallbackActions: string[] = [];
  const shedTypes = new Set(shedLoads.map((l) => l.structureType));
  if (shedTypes.has('stove') || availableSupplyW === 0) {
    fallbackActions.push('switch_cooking_to_campfire');
  }
  if (shedTypes.has('cooler')) {
    fallbackActions.push('move_meals_to_insulated_cellar');
    fallbackActions.push('cook_smaller_batches');
  }
  if (shedTypes.has('heater') || ambientTempC <= 8) {
    fallbackActions.push('light_wood_braziers_or_campfires');
  }
  if (cause === 'night_depletion' || cause === 'overload') {
    fallbackActions.push('queue_additional_battery_or_solar');
  }
  if (cause === 'solar_flare') {
    fallbackActions.push('hold_electrical_expansion_until_flare_clears');
  }
  if (fallbackActions.length === 0) {
    fallbackActions.push('conserve_battery_until_dawn');
  }

  // Link back to most recent pre-cooler/pre-heater grid audit proposal if one exists
  const latestAudit = cont.gridAudits.length > 0 ? cont.gridAudits[cont.gridAudits.length - 1] : null;
  const mealsOnHand = Math.max(0, Math.floor(state.resources.meal));
  const spoilageRiskFactor = ambientTempC >= 30 ? 0.45 : ambientTempC >= 18 ? 0.25 : 0.1;
  const estimatedMealsSaved = shedTypes.has('cooler')
    ? Math.max(0, Math.round(mealsOnHand * spoilageRiskFactor * 0.65))
    : Math.max(0, Math.round(mealsOnHand * spoilageRiskFactor * 0.25));
  const estimatedWoodNeeded =
    (fallbackActions.includes('switch_cooking_to_campfire') ? 10 : 0) +
    (fallbackActions.includes('light_wood_braziers_or_campfires') ? 14 : 0);

  const plan: OutagePivotPlan = {
    id: nextId(cont, 'piv'),
    worldDay,
    cause,
    ambientTempC,
    availableSupplyW,
    totalDemandBeforeW,
    remainingDemandW: Math.max(0, remainingDemandW),
    linkedAuditId: latestAudit?.id ?? null,
    shedLoads,
    keptLoads,
    fallbackActions,
    estimatedMealsSaved,
    estimatedWoodNeeded,
    status: 'active',
  };

  if (latestAudit) {
    latestAudit.revisedByOutagePivotId = plan.id;
  }
  cont.outagePivots.push(plan);
  if (cont.outagePivots.length > 30) cont.outagePivots.shift();

  return {
    ok: true,
    outageDetected: true,
    plan: structuredClone(plan),
  };
}

export function restoreGridAfterOutage(
  state: GameState,
  pivotId: string
): { ok: boolean; reason?: string; plan?: OutagePivotPlan } {
  const cont = getSettlementContinuity14State(state);
  const plan = cont.outagePivots.find((p) => p.id === pivotId);
  if (!plan) return { ok: false, reason: `unknown outage pivot ${pivotId}` };
  if (plan.status === 'restored') {
    return { ok: false, reason: `outage pivot ${pivotId} is already restored` };
  }
  if (state.weather.type === 'solar_flare') {
    return { ok: false, reason: 'cannot restore electric loads while solar flare is still active' };
  }
  const power = getColonyPower(state);
  if (!power.powered && power.demand > 0) {
    return { ok: false, reason: 'colony grid is still unpowered' };
  }
  plan.status = 'restored';
  plan.restoredWorldDay = syncWorldDay(state);
  return { ok: true, plan: structuredClone(plan) };
}

export function compareClimatePreservationStrategies(
  state: GameState,
  options?: { horizonDays?: number; mealsAtRisk?: number; ambientTempC?: number; flareExpected?: boolean }
): ClimateStrategyComparisonReport {
  const worldDay = syncWorldDay(state);
  const horizonDays = clamp(Math.floor(options?.horizonDays ?? 3), 1, 30);
  const ambientTempC = options?.ambientTempC ?? getAmbientTemperature(state);
  const mealsAtRisk = clampNonNegInt(options?.mealsAtRisk ?? Math.max(state.resources.meal, 12), 12);
  const flareExpected = Boolean(options?.flareExpected || state.weather.type === 'solar_flare');

  const unmitigatedRate =
    ambientTempC >= 32 ? 0.55 : ambientTempC >= 20 ? 0.32 : ambientTempC > 4 ? 0.14 : 0.04;
  const unmitigatedSpoilageMeals = Math.min(
    mealsAtRisk,
    Math.round(mealsAtRisk * Math.min(1, unmitigatedRate * (horizonDays / 2)))
  );

  const silverValue = (cost: Partial<SettlementStockpile>, extraWood = 0): number => {
    const wood = (cost.wood ?? 0) + extraWood;
    const steel = cost.steel ?? 0;
    const stone = cost.stone ?? 0;
    return Math.round(wood * 1.2 + steel * 3.5 + stone * 1.6);
  };

  // Strategy 1: Wood-Fuel (Campfire / hearth + small-batch cooking / braziers)
  const woodFuelBuild: Partial<SettlementStockpile> = { wood: STRUCTURES.campfire.cost.wood ?? 12 };
  const dailyWoodBurn = ambientTempC <= 5 ? 14 : 8;
  const totalWoodOverHorizon = dailyWoodBurn * horizonDays;
  const woodFuelSpoilagePct = ambientTempC >= 30 ? 45 : 65;
  const woodFuelMealsSaved = Math.round(unmitigatedSpoilageMeals * (woodFuelSpoilagePct / 100));
  const woodNeededNow = (woodFuelBuild.wood ?? 12) + dailyWoodBurn;
  const woodFuelBlocking: string[] = [];
  if (state.resources.wood < woodNeededNow) {
    woodFuelBlocking.push(`Need ${woodNeededNow} wood (have ${state.resources.wood})`);
  }

  const woodFuelRow: ClimateStrategyComparisonRow = {
    strategy: 'wood_fuel',
    label: 'Wood-Fuel Hearth & Small-Batch Rotation',
    buildCost: woodFuelBuild,
    dailyWoodBurn,
    totalWoodOverHorizon,
    requiresElectricity: false,
    flareImmune: true,
    nightCoveragePct: 100,
    spoilagePreventionPct: woodFuelSpoilagePct,
    mealsSaved: woodFuelMealsSaved,
    silverEquivalentCost: silverValue(woodFuelBuild, totalWoodOverHorizon),
    viableNow: woodFuelBlocking.length === 0,
    blockingReasons: woodFuelBlocking,
  };

  // Strategy 2: Battery-Solar Electric Cooler/Heater
  const targetClimate: 'cooler' | 'heater' = ambientTempC <= 8 ? 'heater' : 'cooler';
  const electricBuild: Partial<SettlementStockpile> = {
    steel:
      (STRUCTURES.solar_panel.cost.steel ?? 25) +
      (STRUCTURES.battery.cost.steel ?? 18) +
      (STRUCTURES[targetClimate].cost.steel ?? 18),
    wood: STRUCTURES.solar_panel.cost.wood ?? 10,
  };
  const electricBlocking: string[] = [];
  if (!state.research.unlocked.electricity) {
    electricBlocking.push('Electricity research not unlocked');
  }
  if (state.resources.steel < (electricBuild.steel ?? 0)) {
    electricBlocking.push(`Need ${electricBuild.steel} steel (have ${state.resources.steel})`);
  }
  if (state.resources.wood < (electricBuild.wood ?? 0)) {
    electricBlocking.push(`Need ${electricBuild.wood} wood (have ${state.resources.wood})`);
  }
  if (flareExpected) {
    electricBlocking.push('Active or imminent solar flare disrupts electric grid');
  }
  const electricSpoilagePct = flareExpected ? 20 : 100;
  const electricMealsSaved = Math.round(unmitigatedSpoilageMeals * (electricSpoilagePct / 100));
  const batterySolarRow: ClimateStrategyComparisonRow = {
    strategy: 'battery_solar',
    label: `Battery-Solar + Electric ${targetClimate === 'cooler' ? 'Cooler' : 'Heater'}`,
    buildCost: electricBuild,
    dailyWoodBurn: 0,
    totalWoodOverHorizon: 0,
    requiresElectricity: true,
    flareImmune: false,
    nightCoveragePct: flareExpected ? 0 : 100,
    spoilagePreventionPct: electricSpoilagePct,
    mealsSaved: electricMealsSaved,
    silverEquivalentCost: silverValue(electricBuild, 0),
    viableNow: electricBlocking.length === 0,
    blockingReasons: electricBlocking,
  };

  // Strategy 3: Passive Stone-Insulated Cellar / Thermal Shell
  const passiveBuild: Partial<SettlementStockpile> = {
    stone: (STRUCTURES.stone_wall.cost.stone ?? 5) * 12, // 4x4 enclosed stone cellar
    wood: STRUCTURES.door.cost.wood ?? 12,
  };
  const passiveBlocking: string[] = [];
  if (state.resources.stone < (passiveBuild.stone ?? 0)) {
    passiveBlocking.push(`Need ${passiveBuild.stone} stone (have ${state.resources.stone})`);
  }
  if (state.resources.wood < (passiveBuild.wood ?? 0)) {
    passiveBlocking.push(`Need ${passiveBuild.wood} wood (have ${state.resources.wood})`);
  }
  const passiveSpoilagePct = ambientTempC >= 34 ? 58 : 72;
  const passiveMealsSaved = Math.round(unmitigatedSpoilageMeals * (passiveSpoilagePct / 100));
  const passiveRow: ClimateStrategyComparisonRow = {
    strategy: 'passive_insulation',
    label: 'Passive Stone-Walled Insulated Cellar',
    buildCost: passiveBuild,
    dailyWoodBurn: 0,
    totalWoodOverHorizon: 0,
    requiresElectricity: false,
    flareImmune: true,
    nightCoveragePct: 100,
    spoilagePreventionPct: passiveSpoilagePct,
    mealsSaved: passiveMealsSaved,
    silverEquivalentCost: silverValue(passiveBuild, 0),
    viableNow: passiveBlocking.length === 0,
    blockingReasons: passiveBlocking,
  };

  const strategies: ClimateStrategyComparisonRow[] = [woodFuelRow, batterySolarRow, passiveRow];

  // Deterministic ranking: viable strategies first, then mealsSaved / cost efficiency, flare immunity tie-break
  const ranked = [...strategies].sort((a, b) => {
    if (a.viableNow !== b.viableNow) return a.viableNow ? -1 : 1;
    const scoreA = a.mealsSaved * 20 - a.silverEquivalentCost * 0.25 + (flareExpected && a.flareImmune ? 45 : 0);
    const scoreB = b.mealsSaved * 20 - b.silverEquivalentCost * 0.25 + (flareExpected && b.flareImmune ? 45 : 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return a.strategy.localeCompare(b.strategy);
  });

  const recommended = ranked[0];
  const steelSavedByWoodFuel = (electricBuild.steel ?? 0) - (woodFuelBuild.steel ?? 0);
  const steelSavedByPassive = (electricBuild.steel ?? 0) - (passiveBuild.steel ?? 0);
  const woodSavedByPassiveVsFuel = Math.max(
    0,
    (woodFuelBuild.wood ?? 0) + totalWoodOverHorizon - (passiveBuild.wood ?? 0)
  );

  const tradeoffSummary =
    `Recommended: ${recommended.label} (saves ${recommended.mealsSaved}/${unmitigatedSpoilageMeals} at-risk meals over ${horizonDays}d at ${recommended.silverEquivalentCost} silver-equiv). ` +
    `Passive cellar saves ${steelSavedByPassive} steel vs battery-solar and ${woodSavedByPassiveVsFuel} wood vs wood-fuel over ${horizonDays}d; ` +
    `battery-solar gives ${batterySolarRow.spoilagePreventionPct}% spoilage control when Electricity is unlocked and skies are flare-free.`;

  return {
    worldDay,
    horizonDays,
    ambientTempC,
    mealsAtRisk,
    unmitigatedSpoilageMeals,
    strategies,
    recommendedStrategy: recommended.strategy,
    materialsSavedVsElectric: {
      steelSavedByWoodFuel,
      steelSavedByPassive,
      woodSavedByPassiveVsFuel,
      mealsPreservedByRecommended: recommended.mealsSaved,
    },
    tradeoffSummary,
  };
}

// ============================================================================
// RF-266: Experience-Driven Idea & Prerequisite Loop
// ============================================================================

export type PracticeDomain =
  | 'build'
  | 'expedition'
  | 'cooking'
  | 'power'
  | 'farming'
  | 'defense'
  | 'medical'
  | 'mining';

export type PracticeOutcome = 'failure' | 'partial' | 'success';

export type FailureCauseCode =
  | 'lack_of_stone'
  | 'lack_of_wood'
  | 'lack_of_steel'
  | 'spoiled_food'
  | 'power_shortage'
  | 'cold_exposure'
  | 'route_hazard'
  | 'injury_unprepared'
  | 'skill_bottleneck'
  | 'none';

export type PrerequisiteSubJobKind =
  | 'quarry_prep'
  | 'timber_felling'
  | 'ore_smelt_prep'
  | 'cellar_cooling_prep'
  | 'grid_expansion_prep'
  | 'cold_gear_prep'
  | 'route_recon_prep'
  | 'med_supply_prep'
  | 'practice_drill';

export interface PracticeExperienceRecord {
  id: string;
  worldDay: number;
  actorId: string;
  actorName: string;
  domain: PracticeDomain;
  taskLabel: string;
  outcome: PracticeOutcome;
  cause: FailureCauseCode;
  contextMetrics: Record<string, number>;
}

export interface PrerequisiteSubJob {
  id: string;
  kind: PrerequisiteSubJobKind;
  label: string;
  requiredResource?: ResourceType;
  requiredAmount: number;
  workRequired: number;
  workCompleted: number;
  status: 'pending' | 'in_progress' | 'completed' | 'blocked';
}

export type PracticeIdeaStatus =
  | 'surfaced'
  | 'prerequisites_pending'
  | 'ready_to_execute'
  | 'executed'
  | 'reviewed'
  | 'rejected';

export interface PracticeIdea {
  id: string;
  sourceExperienceIds: string[];
  proposerId: string;
  proposerName: string;
  domain: PracticeDomain;
  cause: FailureCauseCode;
  title: string;
  rationale: string;
  targetAction: string;
  prerequisites: PrerequisiteSubJob[];
  status: PracticeIdeaStatus;
  createdWorldDay: number;
  executedWorldDay?: number;
  reviewedWorldDay?: number;
  planningWeightDelta: number;
}

export interface PostAttemptReviewLog {
  id: string;
  ideaId: string;
  worldDay: number;
  reviewerId: string;
  reviewerName: string;
  attemptOutcome: PracticeOutcome;
  beforeMetric: number;
  afterMetric: number;
  improvementDelta: number;
  verdict: 'adopted_into_plan' | 'needs_revision' | 'discarded';
  lessonSummary: string;
  planningAdjustmentApplied: {
    domain: PracticeDomain;
    cause: FailureCauseCode;
    priorityBoost: number;
    prerequisiteGuardKind: PrerequisiteSubJobKind;
    requiredResource?: ResourceType;
    requiredThreshold: number;
  } | null;
}

export interface PlanningAdaptation {
  reviewId: string;
  ideaId: string;
  domain: PracticeDomain;
  cause: FailureCauseCode;
  priorityBoost: number;
  prerequisiteGuardKind: PrerequisiteSubJobKind;
  requiredResource?: ResourceType;
  requiredThreshold: number;
  lessonSummary: string;
}

export interface CandidatePlanTask {
  id: string;
  domain: PracticeDomain;
  label: string;
  baseScore: number;
  causeTag?: FailureCauseCode;
  requiredResource?: ResourceType;
  requiredAmount?: number;
}

export interface PlannedTaskRecommendation {
  id: string;
  domain: PracticeDomain;
  label: string;
  baseScore: number;
  adjustedScore: number;
  injectedPrerequisite: boolean;
  blockedUntilPrerequisiteId?: string;
  appliedReviewIds: string[];
  reasons: string[];
}

interface IdeaTemplate {
  title: string;
  rationale: string;
  targetAction: string;
  planningWeightDelta: number;
  prerequisites: Array<{
    kind: PrerequisiteSubJobKind;
    label: string;
    requiredResource?: ResourceType;
    requiredAmount: number;
    workRequired: number;
  }>;
}

const FAILURE_IDEA_TEMPLATES: Record<Exclude<FailureCauseCode, 'none'>, IdeaTemplate> = {
  lack_of_stone: {
    title: 'Quarry & Stone-Reserve Prep',
    rationale: 'Masonry stalled due to missing stone; clear and quarry a stone reserve before starting walls.',
    targetAction: 'quarry_stone_before_masonry',
    planningWeightDelta: 18,
    prerequisites: [
      {
        kind: 'quarry_prep',
        label: 'Quarry and haul stone reserve (30 stone)',
        requiredResource: 'stone',
        requiredAmount: 30,
        workRequired: 10,
      },
    ],
  },
  lack_of_wood: {
    title: 'Forward Timber Reserve Prep',
    rationale: 'Timber ran dry mid-project; fell and stage a lumber cushion before framing.',
    targetAction: 'stage_timber_before_framing',
    planningWeightDelta: 15,
    prerequisites: [
      {
        kind: 'timber_felling',
        label: 'Fell and haul timber reserve (40 wood)',
        requiredResource: 'wood',
        requiredAmount: 40,
        workRequired: 8,
      },
    ],
  },
  lack_of_steel: {
    title: 'Ore Vein & Salvage Prep',
    rationale: 'Insufficient steel halted fabrication; mine ore or salvage scrap before queuing metal builds.',
    targetAction: 'mine_steel_before_fabrication',
    planningWeightDelta: 16,
    prerequisites: [
      {
        kind: 'ore_smelt_prep',
        label: 'Mine steel ore reserve (25 steel)',
        requiredResource: 'steel',
        requiredAmount: 25,
        workRequired: 12,
      },
    ],
  },
  spoiled_food: {
    title: 'Cellar & Cooling Preservation Prep',
    rationale: 'Meals spoiled in warm ambient storage; prepare an insulated stone cellar and smaller cook batches.',
    targetAction: 'build_insulated_cellar_and_audit_cooler',
    planningWeightDelta: 22,
    prerequisites: [
      {
        kind: 'cellar_cooling_prep',
        label: 'Prepare insulated cellar masonry & cooling plan (20 stone)',
        requiredResource: 'stone',
        requiredAmount: 20,
        workRequired: 10,
      },
    ],
  },
  power_shortage: {
    title: 'Grid Audit & Battery Buffer Prep',
    rationale: 'Appliances browned out under peak demand; expand solar/battery margin before adding loads.',
    targetAction: 'stage_battery_before_night_load',
    planningWeightDelta: 20,
    prerequisites: [
      {
        kind: 'grid_expansion_prep',
        label: 'Stage steel and wire battery buffer (18 steel)',
        requiredResource: 'steel',
        requiredAmount: 18,
        workRequired: 10,
      },
    ],
  },
  cold_exposure: {
    title: 'Cold-Weather Kit & Hearth Staging',
    rationale: 'Exposure interrupted outdoor work; prepare warm coats and hearth wood before winter shifts.',
    targetAction: 'pack_cold_coats_before_winter_work',
    planningWeightDelta: 17,
    prerequisites: [
      {
        kind: 'cold_gear_prep',
        label: 'Stage hearth fuel and winter layers (24 wood)',
        requiredResource: 'wood',
        requiredAmount: 24,
        workRequired: 8,
      },
    ],
  },
  route_hazard: {
    title: 'Advance Route Recon & Waypoint Prep',
    rationale: 'Expedition hit an unmapped hazard; scout and mark safe waypoints before dispatching haulers.',
    targetAction: 'scout_route_before_caravan',
    planningWeightDelta: 16,
    prerequisites: [
      {
        kind: 'route_recon_prep',
        label: 'Conduct light scout survey and pack 4 travel meals',
        requiredResource: 'meal',
        requiredAmount: 4,
        workRequired: 10,
      },
    ],
  },
  injury_unprepared: {
    title: 'Field Medkit & Triage Station Prep',
    rationale: 'Treatment was delayed without stocked medicine; secure medkits before risky operations.',
    targetAction: 'stock_medkits_before_risky_ops',
    planningWeightDelta: 19,
    prerequisites: [
      {
        kind: 'med_supply_prep',
        label: 'Stock field medicine reserve (4 medicine)',
        requiredResource: 'medicine',
        requiredAmount: 4,
        workRequired: 8,
      },
    ],
  },
  skill_bottleneck: {
    title: 'Guided Practice & Tooling Drill',
    rationale: 'Task stalled from low hands-on proficiency; complete a supervised drill before scaling.',
    targetAction: 'run_supervised_practice_drill',
    planningWeightDelta: 12,
    prerequisites: [
      {
        kind: 'practice_drill',
        label: 'Complete supervised skill drill (12 work units)',
        requiredAmount: 0,
        workRequired: 12,
      },
    ],
  },
};

export function recordPracticeExperience(
  state: GameState,
  input: {
    actorId: string;
    domain: PracticeDomain;
    taskLabel: string;
    outcome: PracticeOutcome;
    cause?: FailureCauseCode;
    contextMetrics?: Record<string, number>;
  }
): {
  ok: boolean;
  reason?: string;
  experience?: PracticeExperienceRecord;
  surfacedIdea?: PracticeIdea | null;
} {
  const actor = state.pawns.find((p) => p.id === input.actorId && p.faction === 'colony' && !p.dead);
  if (!actor) {
    return { ok: false, reason: `living colony actor ${input.actorId} not found` };
  }
  const taskLabel = input.taskLabel?.trim();
  if (!taskLabel) {
    return { ok: false, reason: 'taskLabel must be non-empty' };
  }
  const cause: FailureCauseCode = input.cause ?? 'none';
  if (input.outcome === 'failure' && cause === 'none') {
    return { ok: false, reason: 'failure experience must specify a concrete failure cause' };
  }

  const cont = getSettlementContinuity14State(state);
  const worldDay = syncWorldDay(state);
  const cleanMetrics: Record<string, number> = {};
  if (input.contextMetrics) {
    for (const [k, v] of Object.entries(input.contextMetrics)) {
      if (typeof v === 'number' && Number.isFinite(v)) cleanMetrics[k] = v;
    }
  }

  const experience: PracticeExperienceRecord = {
    id: nextId(cont, 'exp'),
    worldDay,
    actorId: actor.id,
    actorName: actor.name,
    domain: input.domain,
    taskLabel,
    outcome: input.outcome,
    cause,
    contextMetrics: cleanMetrics,
  };
  cont.experiences.push(experience);
  if (cont.experiences.length > 80) cont.experiences.shift();

  let surfacedIdea: PracticeIdea | null = null;

  if ((input.outcome === 'failure' || input.outcome === 'partial') && cause !== 'none') {
    const existing = cont.practiceIdeas.find(
      (idea) =>
        idea.domain === input.domain &&
        idea.cause === cause &&
        idea.status !== 'reviewed' &&
        idea.status !== 'rejected'
    );
    if (existing) {
      if (!existing.sourceExperienceIds.includes(experience.id)) {
        existing.sourceExperienceIds.push(experience.id);
      }
      surfacedIdea = structuredClone(existing);
    } else {
      const tpl = FAILURE_IDEA_TEMPLATES[cause];
      const prereqs: PrerequisiteSubJob[] = tpl.prerequisites.map((p) => ({
        id: nextId(cont, 'sub'),
        kind: p.kind,
        label: p.label,
        requiredResource: p.requiredResource,
        requiredAmount: p.requiredAmount,
        workRequired: p.workRequired,
        workCompleted: 0,
        status: 'pending',
      }));
      const idea: PracticeIdea = {
        id: nextId(cont, 'idea'),
        sourceExperienceIds: [experience.id],
        proposerId: actor.id,
        proposerName: actor.name,
        domain: input.domain,
        cause,
        title: tpl.title,
        rationale: `${actor.name} observed "${taskLabel}" fail (${cause}): ${tpl.rationale}`,
        targetAction: tpl.targetAction,
        prerequisites: prereqs,
        status: prereqs.length > 0 ? 'prerequisites_pending' : 'surfaced',
        createdWorldDay: worldDay,
        planningWeightDelta: tpl.planningWeightDelta,
      };
      cont.practiceIdeas.push(idea);
      surfacedIdea = structuredClone(idea);
    }
  } else if (input.outcome === 'success') {
    // Repeated real successes (>= 2 in same domain) surface a workflow codification idea with real drill prerequisite
    const domainSuccesses = cont.experiences.filter(
      (e) => e.domain === input.domain && e.outcome === 'success'
    );
    if (domainSuccesses.length >= 2) {
      const existing = cont.practiceIdeas.find(
        (idea) =>
          idea.domain === input.domain &&
          idea.cause === 'none' &&
          idea.status !== 'reviewed' &&
          idea.status !== 'rejected'
      );
      if (existing) {
        if (!existing.sourceExperienceIds.includes(experience.id)) {
          existing.sourceExperienceIds.push(experience.id);
        }
        surfacedIdea = structuredClone(existing);
      } else {
        const prereq: PrerequisiteSubJob = {
          id: nextId(cont, 'sub'),
          kind: 'practice_drill',
          label: `Document and rehearse ${input.domain} workflow (8 work units)`,
          requiredAmount: 0,
          workRequired: 8,
          workCompleted: 0,
          status: 'pending',
        };
        const idea: PracticeIdea = {
          id: nextId(cont, 'idea'),
          sourceExperienceIds: domainSuccesses.slice(-2).map((e) => e.id),
          proposerId: actor.id,
          proposerName: actor.name,
          domain: input.domain,
          cause: 'none',
          title: `Standardize Proven ${input.domain.toUpperCase()} Workflow`,
          rationale: `${actor.name} completed ${domainSuccesses.length} successful ${input.domain} runs and proposes codifying the sequence.`,
          targetAction: `standardize_${input.domain}_workflow`,
          prerequisites: [prereq],
          status: 'prerequisites_pending',
          createdWorldDay: worldDay,
          planningWeightDelta: 14,
        };
        cont.practiceIdeas.push(idea);
        surfacedIdea = structuredClone(idea);
      }
    }
  }

  return { ok: true, experience: structuredClone(experience), surfacedIdea };
}

export function advancePrerequisiteSubJob(
  state: GameState,
  ideaId: string,
  subJobId: string,
  workDelta: number,
  options?: { consumeRequiredResources?: boolean }
): { ok: boolean; reason?: string; idea?: PracticeIdea; subJob?: PrerequisiteSubJob } {
  const cont = getSettlementContinuity14State(state);
  const idea = cont.practiceIdeas.find((i) => i.id === ideaId);
  if (!idea) return { ok: false, reason: `unknown idea ${ideaId}` };
  if (idea.status === 'executed' || idea.status === 'reviewed' || idea.status === 'rejected') {
    return { ok: false, reason: `idea ${ideaId} is already ${idea.status}` };
  }
  const sub = idea.prerequisites.find((s) => s.id === subJobId);
  if (!sub) return { ok: false, reason: `unknown prerequisite sub-job ${subJobId}` };
  if (!Number.isFinite(workDelta) || workDelta <= 0) {
    return { ok: false, reason: 'workDelta must be positive (no free shortcuts)' };
  }

  // Advance physical work progress
  sub.workCompleted = Math.min(sub.workRequired, sub.workCompleted + workDelta);

  // Verify real colony resource requirement before completing (NEVER conjure free resources!)
  if (sub.workCompleted >= sub.workRequired) {
    if (sub.requiredResource && sub.requiredAmount > 0) {
      const available = state.resources[sub.requiredResource] ?? 0;
      if (available < sub.requiredAmount) {
        sub.status = 'blocked';
        return {
          ok: false,
          reason: `insufficient_resources: need ${sub.requiredAmount} ${sub.requiredResource} (have ${available})`,
          idea: structuredClone(idea),
          subJob: structuredClone(sub),
        };
      }
      if (options?.consumeRequiredResources) {
        state.resources[sub.requiredResource] -= sub.requiredAmount;
      }
    }
    sub.status = 'completed';
  } else {
    sub.status = 'in_progress';
  }

  if (idea.prerequisites.every((p) => p.status === 'completed')) {
    idea.status = 'ready_to_execute';
  } else {
    idea.status = 'prerequisites_pending';
  }

  return { ok: true, idea: structuredClone(idea), subJob: structuredClone(sub) };
}

export function executePracticeIdea(
  state: GameState,
  ideaId: string
): { ok: boolean; reason?: string; idea?: PracticeIdea } {
  const cont = getSettlementContinuity14State(state);
  const idea = cont.practiceIdeas.find((i) => i.id === ideaId);
  if (!idea) return { ok: false, reason: `unknown idea ${ideaId}` };
  if (idea.status === 'executed' || idea.status === 'reviewed') {
    return { ok: false, reason: `idea ${ideaId} already ${idea.status}` };
  }
  if (idea.status === 'rejected') {
    return { ok: false, reason: `idea ${ideaId} was rejected` };
  }
  const incomplete = idea.prerequisites.filter((p) => p.status !== 'completed');
  if (incomplete.length > 0) {
    return {
      ok: false,
      reason: `prerequisites_incomplete: ${incomplete.map((p) => p.kind).join(', ')} must be completed first`,
      idea: structuredClone(idea),
    };
  }
  idea.status = 'executed';
  idea.executedWorldDay = syncWorldDay(state);
  return { ok: true, idea: structuredClone(idea) };
}

export function recordPostAttemptReview(
  state: GameState,
  input: {
    ideaId: string;
    reviewerId: string;
    attemptOutcome: PracticeOutcome;
    beforeMetric: number;
    afterMetric: number;
    lessonSummary: string;
  }
): {
  ok: boolean;
  reason?: string;
  review?: PostAttemptReviewLog;
  idea?: PracticeIdea;
} {
  const cont = getSettlementContinuity14State(state);
  const idea = cont.practiceIdeas.find((i) => i.id === input.ideaId);
  if (!idea) return { ok: false, reason: `unknown idea ${input.ideaId}` };
  if (idea.status !== 'executed') {
    return {
      ok: false,
      reason: `cannot review idea ${input.ideaId} before execution (status=${idea.status})`,
    };
  }
  const reviewer = state.pawns.find((p) => p.id === input.reviewerId && p.faction === 'colony' && !p.dead);
  if (!reviewer) {
    return { ok: false, reason: `living colony reviewer ${input.reviewerId} not found` };
  }
  if (!Number.isFinite(input.beforeMetric) || !Number.isFinite(input.afterMetric)) {
    return { ok: false, reason: 'beforeMetric and afterMetric must be finite numbers' };
  }
  const lesson = input.lessonSummary?.trim();
  if (!lesson) {
    return { ok: false, reason: 'lessonSummary must be non-empty' };
  }

  const worldDay = syncWorldDay(state);
  const improvementDelta = Math.round((input.afterMetric - input.beforeMetric) * 100) / 100;
  const primaryPrereq = idea.prerequisites[0];

  let verdict: PostAttemptReviewLog['verdict'];
  let adjustment: PostAttemptReviewLog['planningAdjustmentApplied'] = null;

  if (input.attemptOutcome === 'success' && improvementDelta >= 0) {
    verdict = 'adopted_into_plan';
    idea.status = 'reviewed';
    idea.reviewedWorldDay = worldDay;
    adjustment = {
      domain: idea.domain,
      cause: idea.cause,
      priorityBoost: idea.planningWeightDelta,
      prerequisiteGuardKind: primaryPrereq?.kind ?? 'practice_drill',
      requiredResource: primaryPrereq?.requiredResource,
      requiredThreshold: primaryPrereq?.requiredAmount ?? 0,
    };
    const reviewId = nextId(cont, 'rev');
    const review: PostAttemptReviewLog = {
      id: reviewId,
      ideaId: idea.id,
      worldDay,
      reviewerId: reviewer.id,
      reviewerName: reviewer.name,
      attemptOutcome: input.attemptOutcome,
      beforeMetric: input.beforeMetric,
      afterMetric: input.afterMetric,
      improvementDelta,
      verdict,
      lessonSummary: lesson,
      planningAdjustmentApplied: adjustment,
    };
    cont.reviewLogs.push(review);
    cont.planningAdaptations.push({
      reviewId,
      ideaId: idea.id,
      domain: adjustment.domain,
      cause: adjustment.cause,
      priorityBoost: adjustment.priorityBoost,
      prerequisiteGuardKind: adjustment.prerequisiteGuardKind,
      requiredResource: adjustment.requiredResource,
      requiredThreshold: adjustment.requiredThreshold,
      lessonSummary: lesson,
    });
    return { ok: true, review: structuredClone(review), idea: structuredClone(idea) };
  }

  if (input.attemptOutcome === 'partial' || input.attemptOutcome === 'failure') {
    verdict = 'needs_revision';
    // Re-open with a genuine follow-up corrective sub-job (no free adoption!)
    idea.prerequisites.push({
      id: nextId(cont, 'sub'),
      kind: 'practice_drill',
      label: `Post-review corrective prep for ${idea.title} (6 work units)`,
      requiredAmount: 0,
      workRequired: 6,
      workCompleted: 0,
      status: 'pending',
    });
    idea.status = 'prerequisites_pending';
    idea.reviewedWorldDay = worldDay;
  } else {
    verdict = 'discarded';
    idea.status = 'rejected';
    idea.reviewedWorldDay = worldDay;
  }

  const review: PostAttemptReviewLog = {
    id: nextId(cont, 'rev'),
    ideaId: idea.id,
    worldDay,
    reviewerId: reviewer.id,
    reviewerName: reviewer.name,
    attemptOutcome: input.attemptOutcome,
    beforeMetric: input.beforeMetric,
    afterMetric: input.afterMetric,
    improvementDelta,
    verdict,
    lessonSummary: lesson,
    planningAdjustmentApplied: null,
  };
  cont.reviewLogs.push(review);
  return { ok: true, review: structuredClone(review), idea: structuredClone(idea) };
}

export function evaluateSubsequentPlanWithExperience(
  state: GameState,
  candidateTasks: CandidatePlanTask[]
): PlannedTaskRecommendation[] {
  const cont = getSettlementContinuity14State(state);
  const results: PlannedTaskRecommendation[] = [];
  const injectedKeys = new Set<string>();

  for (const task of candidateTasks) {
    let adjustedScore = task.baseScore;
    const appliedReviewIds: string[] = [];
    const reasons: string[] = [];
    let blockedUntilPrerequisiteId: string | undefined;

    const matchingAdaptations = cont.planningAdaptations.filter(
      (a) => a.domain === task.domain && (!task.causeTag || a.cause === task.causeTag || a.cause === 'none')
    );

    for (const adapt of matchingAdaptations) {
      appliedReviewIds.push(adapt.reviewId);
      // Check if an adopted resource prerequisite guard is currently unsatisfied
      if (adapt.requiredResource && adapt.requiredThreshold > 0) {
        const have = state.resources[adapt.requiredResource] ?? 0;
        if (have < adapt.requiredThreshold) {
          const prepId = `prep_${adapt.prerequisiteGuardKind}_${adapt.requiredResource}`;
          blockedUntilPrerequisiteId = prepId;
          adjustedScore -= 25;
          reasons.push(
            `Deferred by review ${adapt.reviewId}: need ${adapt.requiredThreshold} ${adapt.requiredResource} (have ${have}) before ${task.label}`
          );
          if (!injectedKeys.has(prepId)) {
            injectedKeys.add(prepId);
            results.push({
              id: prepId,
              domain: task.domain,
              label: `Prerequisite: ${adapt.prerequisiteGuardKind} (${adapt.requiredThreshold} ${adapt.requiredResource})`,
              baseScore: task.baseScore,
              adjustedScore: task.baseScore + adapt.priorityBoost + 15,
              injectedPrerequisite: true,
              appliedReviewIds: [adapt.reviewId],
              reasons: [`Injected by adopted review ${adapt.reviewId}: ${adapt.lessonSummary}`],
            });
          }
          continue;
        }
      }
      adjustedScore += adapt.priorityBoost;
      reasons.push(`Boosted +${adapt.priorityBoost} from review ${adapt.reviewId}: ${adapt.lessonSummary}`);
    }

    results.push({
      id: task.id,
      domain: task.domain,
      label: task.label,
      baseScore: task.baseScore,
      adjustedScore,
      injectedPrerequisite: false,
      blockedUntilPrerequisiteId,
      appliedReviewIds,
      reasons,
    });
  }

  return results.sort((a, b) => {
    if (b.adjustedScore !== a.adjustedScore) return b.adjustedScore - a.adjustedScore;
    if (a.injectedPrerequisite !== b.injectedPrerequisite) return a.injectedPrerequisite ? -1 : 1;
    return a.id.localeCompare(b.id);
  });
}

// ============================================================================
// RF-310: Replayable Start Constraint Matrix & Portable Challenge Code
// ============================================================================

export type CrewArchetypeId =
  | 'balanced_pioneers'
  | 'master_builders'
  | 'field_medics'
  | 'frontier_scouts'
  | 'scholars_guild';

export type StartConstraintId =
  | 'harsh_winter_start'
  | 'sparse_steel'
  | 'no_starting_electricity'
  | 'iron_ration_cap'
  | 'nomad_light_pack'
  | 'silent_comms'
  | 'fragile_grid'
  | 'strict_morale_oath';

export const CREW_ARCHETYPES: readonly CrewArchetypeId[] = [
  'balanced_pioneers',
  'master_builders',
  'field_medics',
  'frontier_scouts',
  'scholars_guild',
] as const;

export const START_CONSTRAINTS: readonly StartConstraintId[] = [
  'harsh_winter_start',
  'sparse_steel',
  'no_starting_electricity',
  'iron_ration_cap',
  'nomad_light_pack',
  'silent_comms',
  'fragile_grid',
  'strict_morale_oath',
] as const;

export interface StartMatrixInput {
  biome: BiomeType;
  mapSeed: number;
  crewArchetype: CrewArchetypeId;
  scenario: ScenarioType;
  directorId: DirectorId;
  constraints: StartConstraintId[];
}

export type StartMatrixValidationErrorCode =
  | 'INVALID_BIOME'
  | 'INVALID_SEED'
  | 'INVALID_SCENARIO'
  | 'INVALID_DIRECTOR'
  | 'INVALID_CREW_ARCHETYPE'
  | 'INVALID_CONSTRAINT'
  | 'DUPLICATE_CONSTRAINT'
  | 'INCOMPATIBLE_BIOME_CONSTRAINT'
  | 'VACUOUS_SCENARIO_CONSTRAINT'
  | 'INVALID_CODE_FORMAT'
  | 'INVALID_CODE_CHECKSUM';

export interface StartMatrixValidationError {
  code: StartMatrixValidationErrorCode;
  field: string;
  detail: string;
}

export interface StartTradeoffEntry {
  source: string;
  penalty: string;
  benefit: string;
  metricKey: string;
  delta: number;
}

export interface CampaignSetupDescriptor {
  version: 1;
  biome: BiomeType;
  mapSeed: number;
  scenario: ScenarioType;
  directorId: DirectorId;
  crewArchetype: CrewArchetypeId;
  constraints: StartConstraintId[];
  startingSeason: SeasonType;
  startingResources: SettlementStockpile;
  crewSpec: {
    count: number;
    weapons: WeaponType[];
    hasPet: boolean;
    startArmor: boolean;
    skillModifiers: Partial<Record<SkillKey, number>>;
  };
  directorProfile: {
    id: DirectorId;
    name: string;
    difficulty: DifficultyType;
    eventCadenceMult: number;
    threatScaleMult: number;
  };
  rules: {
    electricityLockedAtStart: boolean;
    traderBlockedUntilWorldDay: number;
    gridEfficiencyMultiplier: number;
    passiveInsulationBonus: number;
    cropGrowthMultiplier: number;
    expeditionSpeedMultiplier: number;
    learningRateMultiplier: number;
    startingMoodOffset: number;
    miningYieldMultiplier: number;
    localCraftValueMultiplier: number;
  };
  earlyGameTradeoffs: StartTradeoffEntry[];
  difficultyIndex: number;
  tierLabel: 'Standard' | 'Demanding' | 'Severe' | 'Extreme';
  deterministicHash: string;
  challengeCode: string;
}

const ARCHETYPE_SPECS: Record<
  CrewArchetypeId,
  {
    code: string;
    label: string;
    skillModifiers: Partial<Record<SkillKey, number>>;
    resourceDelta: Partial<SettlementStockpile>;
    tradeoff: StartTradeoffEntry;
  }
> = {
  balanced_pioneers: {
    code: 'BP',
    label: 'Balanced Pioneers',
    skillModifiers: { construction: 1, growing: 1, cooking: 1 },
    resourceDelta: {},
    tradeoff: {
      source: 'archetype:balanced_pioneers',
      penalty: 'No specialized peak skill at landing',
      benefit: '+1 Construction, Growing, and Cooking across crew',
      metricKey: 'crew_versatility',
      delta: 3,
    },
  },
  master_builders: {
    code: 'MB',
    label: 'Master Builders',
    skillModifiers: { construction: 3, mining: 2, growing: -1 },
    resourceDelta: { stone: 25 },
    tradeoff: {
      source: 'archetype:master_builders',
      penalty: '-1 Growing slows early harvests',
      benefit: '+3 Construction, +2 Mining, and +25 Stone at landing',
      metricKey: 'construction_skill',
      delta: 3,
    },
  },
  field_medics: {
    code: 'FM',
    label: 'Field Medics',
    skillModifiers: { medical: 3, intellectual: 1, melee: -1 },
    resourceDelta: { medicine: 4 },
    tradeoff: {
      source: 'archetype:field_medics',
      penalty: '-1 Melee combat readiness',
      benefit: '+3 Medical, +1 Intellectual, and +4 Medicine kits',
      metricKey: 'medical_skill',
      delta: 3,
    },
  },
  frontier_scouts: {
    code: 'FS',
    label: 'Frontier Scouts',
    skillModifiers: { shooting: 2, growing: 1, construction: -1 },
    resourceDelta: { meal: 3 },
    tradeoff: {
      source: 'archetype:frontier_scouts',
      penalty: '-1 Construction slows shelter framing',
      benefit: '+2 Shooting, +1 Growing, and +3 Trail Meals',
      metricKey: 'shooting_skill',
      delta: 2,
    },
  },
  scholars_guild: {
    code: 'SG',
    label: 'Scholars Guild',
    skillModifiers: { intellectual: 4, cooking: -1, mining: -1 },
    resourceDelta: { silver: 60 },
    tradeoff: {
      source: 'archetype:scholars_guild',
      penalty: '-1 Cooking and -1 Mining early labor output',
      benefit: '+4 Intellectual research speed and +60 Silver',
      metricKey: 'intellectual_skill',
      delta: 4,
    },
  },
};

const BIOME_CODES: Record<BiomeType, string> = {
  temperate: 'TM',
  desert: 'DS',
  tundra: 'TN',
};
const SCENARIO_CODES: Record<ScenarioType, string> = {
  crashlanded: 'CR',
  lost_tribe: 'LT',
  rich_explorer: 'RE',
  naked_brutality: 'NB',
};
const DIRECTOR_CODES: Record<DirectorId, string> = {
  vera: 'VR',
  kestrel: 'KS',
  zero_signal: 'ZS',
};

const CONSTRAINT_BIT_INDEX: Record<StartConstraintId, number> = {
  harsh_winter_start: 0,
  sparse_steel: 1,
  no_starting_electricity: 2,
  iron_ration_cap: 3,
  nomad_light_pack: 4,
  silent_comms: 5,
  fragile_grid: 6,
  strict_morale_oath: 7,
};

const VACUOUS_ON_NAKED_BRUTALITY = new Set<StartConstraintId>([
  'sparse_steel',
  'iron_ration_cap',
  'nomad_light_pack',
]);

export function validateStartMatrixInput(raw: unknown): {
  ok: boolean;
  errors: StartMatrixValidationError[];
  normalized?: StartMatrixInput;
} {
  const errors: StartMatrixValidationError[] = [];
  if (!raw || typeof raw !== 'object') {
    return {
      ok: false,
      errors: [{ code: 'INVALID_CODE_FORMAT', field: 'input', detail: 'StartMatrixInput must be an object' }],
    };
  }
  const obj = raw as Partial<StartMatrixInput>;

  if (!ALL_BIOMES.includes(obj.biome as BiomeType)) {
    errors.push({
      code: 'INVALID_BIOME',
      field: 'biome',
      detail: `Unsupported biome "${String(obj.biome)}"; expected one of ${ALL_BIOMES.join(', ')}`,
    });
  }
  if (
    typeof obj.mapSeed !== 'number' ||
    !Number.isInteger(obj.mapSeed) ||
    obj.mapSeed < 1 ||
    obj.mapSeed > 2147483647
  ) {
    errors.push({
      code: 'INVALID_SEED',
      field: 'mapSeed',
      detail: `mapSeed must be an integer in [1, 2147483647], got ${String(obj.mapSeed)}`,
    });
  }
  if (!ALL_SCENARIOS.includes(obj.scenario as ScenarioType)) {
    errors.push({
      code: 'INVALID_SCENARIO',
      field: 'scenario',
      detail: `Unsupported scenario "${String(obj.scenario)}"; expected one of ${ALL_SCENARIOS.join(', ')}`,
    });
  }
  if (!ALL_DIRECTORS.includes(obj.directorId as DirectorId)) {
    errors.push({
      code: 'INVALID_DIRECTOR',
      field: 'directorId',
      detail: `Unsupported directorId "${String(obj.directorId)}"; expected one of ${ALL_DIRECTORS.join(', ')}`,
    });
  }
  if (!CREW_ARCHETYPES.includes(obj.crewArchetype as CrewArchetypeId)) {
    errors.push({
      code: 'INVALID_CREW_ARCHETYPE',
      field: 'crewArchetype',
      detail: `Unsupported crewArchetype "${String(obj.crewArchetype)}"; expected one of ${CREW_ARCHETYPES.join(', ')}`,
    });
  }

  if (!Array.isArray(obj.constraints)) {
    errors.push({
      code: 'INVALID_CONSTRAINT',
      field: 'constraints',
      detail: 'constraints must be an array (may be empty)',
    });
  } else {
    const seen = new Set<string>();
    for (const c of obj.constraints) {
      if (!START_CONSTRAINTS.includes(c as StartConstraintId)) {
        errors.push({
          code: 'INVALID_CONSTRAINT',
          field: 'constraints',
          detail: `Unknown constraint "${String(c)}"`,
        });
        continue;
      }
      if (seen.has(c)) {
        errors.push({
          code: 'DUPLICATE_CONSTRAINT',
          field: 'constraints',
          detail: `Duplicate constraint "${c}" is not allowed`,
        });
      }
      seen.add(c);
    }

    // Cross-dimension coherence validation (zero silent no-op constraints!)
    if (obj.biome === 'desert' && seen.has('harsh_winter_start')) {
      errors.push({
        code: 'INCOMPATIBLE_BIOME_CONSTRAINT',
        field: 'constraints',
        detail: 'harsh_winter_start requires temperate or tundra biome (desert winter stays warm)',
      });
    }
    if (obj.scenario === 'naked_brutality') {
      for (const c of seen) {
        if (VACUOUS_ON_NAKED_BRUTALITY.has(c as StartConstraintId)) {
          errors.push({
            code: 'VACUOUS_SCENARIO_CONSTRAINT',
            field: 'constraints',
            detail: `Constraint "${c}" is vacuous on naked_brutality (starting cargo is already zero)`,
          });
        }
      }
    }
    if (obj.scenario === 'lost_tribe' && seen.has('sparse_steel')) {
      errors.push({
        code: 'VACUOUS_SCENARIO_CONSTRAINT',
        field: 'constraints',
        detail: 'sparse_steel is vacuous on lost_tribe (starting steel is already 0)',
      });
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const canonicalConstraints = [...(obj.constraints as StartConstraintId[])].sort(
    (a, b) => CONSTRAINT_BIT_INDEX[a] - CONSTRAINT_BIT_INDEX[b]
  );

  return {
    ok: true,
    errors: [],
    normalized: {
      biome: obj.biome as BiomeType,
      mapSeed: obj.mapSeed as number,
      crewArchetype: obj.crewArchetype as CrewArchetypeId,
      scenario: obj.scenario as ScenarioType,
      directorId: obj.directorId as DirectorId,
      constraints: canonicalConstraints,
    },
  };
}

export function encodeChallengeCode(
  input: Pick<StartMatrixInput, 'biome' | 'mapSeed' | 'crewArchetype' | 'scenario' | 'directorId' | 'constraints'>
): { ok: true; code: string } | { ok: false; errors: StartMatrixValidationError[] } {
  const val = validateStartMatrixInput(input);
  if (!val.ok || !val.normalized) {
    return { ok: false, errors: val.errors };
  }
  const n = val.normalized;
  let mask = 0;
  for (const c of n.constraints) {
    mask |= 1 << CONSTRAINT_BIT_INDEX[c];
  }
  const maskHex = mask.toString(16).padStart(2, '0').toUpperCase();
  const payload = `RF14-${BIOME_CODES[n.biome]}-${SCENARIO_CODES[n.scenario]}-${DIRECTOR_CODES[n.directorId]}-${ARCHETYPE_SPECS[n.crewArchetype].code}-${n.mapSeed.toString(36).toUpperCase()}-${maskHex}`;
  const check = fnv1aHex(payload).slice(0, 4);
  return { ok: true, code: `${payload}-${check}` };
}

export function buildStartConstraintMatrix(
  input: StartMatrixInput
): { ok: true; descriptor: CampaignSetupDescriptor } | { ok: false; errors: StartMatrixValidationError[] } {
  const val = validateStartMatrixInput(input);
  if (!val.ok || !val.normalized) {
    return { ok: false, errors: val.errors };
  }
  const n = val.normalized;
  const scenarioDef = SCENARIOS.find((s) => s.id === n.scenario)!;
  const directorDef = DIRECTORS.find((d) => d.id === n.directorId)!;
  const archSpec = ARCHETYPE_SPECS[n.crewArchetype];

  const startingResources = cloneStockpile(scenarioDef.startResources);
  // Apply archetype resource adjustments (only if scenario isn't zero-cargo naked_brutality)
  if (n.scenario !== 'naked_brutality') {
    for (const k of ALL_RESOURCE_KEYS) {
      startingResources[k] = Math.max(0, startingResources[k] + (archSpec.resourceDelta[k] ?? 0));
    }
  }

  let startingSeason: SeasonType = 'spring';
  const rules: CampaignSetupDescriptor['rules'] = {
    electricityLockedAtStart: false,
    traderBlockedUntilWorldDay: 1,
    gridEfficiencyMultiplier: 1.0,
    passiveInsulationBonus: 0,
    cropGrowthMultiplier: 1.0,
    expeditionSpeedMultiplier: 1.0,
    learningRateMultiplier: 1.0,
    startingMoodOffset: 0,
    miningYieldMultiplier: 1.0,
    localCraftValueMultiplier: 1.0,
  };

  const tradeoffs: StartTradeoffEntry[] = [archSpec.tradeoff];
  let difficultyIndex = 20;

  if (n.biome === 'tundra') difficultyIndex += 14;
  else if (n.biome === 'desert') difficultyIndex += 10;

  if (n.scenario === 'lost_tribe') difficultyIndex += 8;
  else if (n.scenario === 'naked_brutality') difficultyIndex += 24;
  else if (n.scenario === 'rich_explorer') difficultyIndex -= 4;

  if (n.directorId === 'vera') difficultyIndex -= 6;
  else if (n.directorId === 'zero_signal') difficultyIndex += 14;

  for (const c of n.constraints) {
    switch (c) {
      case 'harsh_winter_start':
        startingSeason = 'winter';
        startingResources.wood += 25;
        difficultyIndex += 12;
        tradeoffs.push({
          source: c,
          penalty: 'Campaign opens directly in Winter freezing temperatures',
          benefit: '+25 emergency firewood staged at landing',
          metricKey: 'starting_wood',
          delta: 25,
        });
        break;
      case 'sparse_steel': {
        const lost = Math.floor(startingResources.steel * 0.6);
        startingResources.steel = Math.max(0, startingResources.steel - lost);
        startingResources.stone += 30;
        rules.miningYieldMultiplier = Math.round((rules.miningYieldMultiplier + 0.1) * 100) / 100;
        difficultyIndex += 8;
        tradeoffs.push({
          source: c,
          penalty: `-${lost} starting steel (-60%) delays electric & turret builds`,
          benefit: '+30 stone and +10% mining yield',
          metricKey: 'starting_steel',
          delta: -lost,
        });
        break;
      }
      case 'no_starting_electricity':
        rules.electricityLockedAtStart = true;
        startingResources.wood += 25;
        difficultyIndex += 7;
        tradeoffs.push({
          source: c,
          penalty: 'Electricity locked at start until researched manually',
          benefit: '+25 starting wood for hearth/passive infrastructure',
          metricKey: 'starting_wood',
          delta: 25,
        });
        break;
      case 'iron_ration_cap': {
        const mealBefore = startingResources.meal;
        const rawBefore = startingResources.raw_food;
        startingResources.meal = Math.min(6, startingResources.meal);
        startingResources.raw_food = Math.min(6, startingResources.raw_food);
        rules.cropGrowthMultiplier = Math.round((rules.cropGrowthMultiplier + 0.15) * 100) / 100;
        difficultyIndex += 9;
        tradeoffs.push({
          source: c,
          penalty: `Rations capped at 6 meals / 6 raw food (trimmed ${(mealBefore - startingResources.meal) + (rawBefore - startingResources.raw_food)})`,
          benefit: '+15% crop growth rate once fields are sown',
          metricKey: 'crop_growth_mult',
          delta: 0.15,
        });
        break;
      }
      case 'nomad_light_pack': {
        const cutWood = Math.floor(startingResources.wood * 0.35);
        const cutStone = Math.floor(startingResources.stone * 0.35);
        const cutSilver = Math.floor(startingResources.silver * 0.35);
        startingResources.wood -= cutWood;
        startingResources.stone -= cutStone;
        startingResources.silver -= cutSilver;
        startingResources.medicine += 1;
        rules.expeditionSpeedMultiplier = Math.round((rules.expeditionSpeedMultiplier + 0.15) * 100) / 100;
        difficultyIndex += 7;
        tradeoffs.push({
          source: c,
          penalty: `Lighter cargo (-${cutWood} wood, -${cutStone} stone, -${cutSilver} silver)`,
          benefit: '+15% expedition speed and +1 field medicine',
          metricKey: 'expedition_speed_mult',
          delta: 0.15,
        });
        break;
      }
      case 'silent_comms':
        rules.traderBlockedUntilWorldDay = 7;
        rules.localCraftValueMultiplier = Math.round((rules.localCraftValueMultiplier + 0.2) * 100) / 100;
        difficultyIndex += 6;
        tradeoffs.push({
          source: c,
          penalty: 'Orbital traders unavailable until World Day 7',
          benefit: '+20% local workshop craft value',
          metricKey: 'local_craft_value_mult',
          delta: 0.2,
        });
        break;
      case 'fragile_grid':
        rules.gridEfficiencyMultiplier = 0.85;
        rules.passiveInsulationBonus = 0.1;
        difficultyIndex += 7;
        tradeoffs.push({
          source: c,
          penalty: '-15% solar/battery output under frontier grid interference',
          benefit: '+10% passive wall insulation efficiency',
          metricKey: 'grid_efficiency_mult',
          delta: -0.15,
        });
        break;
      case 'strict_morale_oath':
        rules.startingMoodOffset = -4;
        rules.learningRateMultiplier = Math.round((rules.learningRateMultiplier + 0.15) * 100) / 100;
        difficultyIndex += 8;
        tradeoffs.push({
          source: c,
          penalty: '-4 initial mood margin under strict frontier discipline',
          benefit: '+15% skill learning rate across all duties',
          metricKey: 'learning_rate_mult',
          delta: 0.15,
        });
        break;
    }
  }

  difficultyIndex = Math.round(clamp(difficultyIndex, 10, 100));
  const tierLabel: CampaignSetupDescriptor['tierLabel'] =
    difficultyIndex >= 72
      ? 'Extreme'
      : difficultyIndex >= 52
        ? 'Severe'
        : difficultyIndex >= 34
          ? 'Demanding'
          : 'Standard';

  const codeRes = encodeChallengeCode(n);
  if (!codeRes.ok) return codeRes;

  const deterministicHash = fnv1aHex(
    JSON.stringify({
      v: 1,
      n,
      startingSeason,
      startingResources,
      rules,
      difficultyIndex,
    })
  );

  const descriptor: CampaignSetupDescriptor = {
    version: 1,
    biome: n.biome,
    mapSeed: n.mapSeed,
    scenario: n.scenario,
    directorId: n.directorId,
    crewArchetype: n.crewArchetype,
    constraints: [...n.constraints],
    startingSeason,
    startingResources,
    crewSpec: {
      count: scenarioDef.pawnsCount,
      weapons: [...scenarioDef.weapons],
      hasPet: scenarioDef.hasPet,
      startArmor: Boolean(scenarioDef.startArmor),
      skillModifiers: { ...archSpec.skillModifiers },
    },
    directorProfile: {
      id: directorDef.id,
      name: directorDef.name,
      difficulty: directorDef.difficulty,
      eventCadenceMult: directorDef.eventCadenceMult,
      threatScaleMult: directorDef.threatScaleMult,
    },
    rules,
    earlyGameTradeoffs: tradeoffs,
    difficultyIndex,
    tierLabel,
    deterministicHash,
    challengeCode: codeRes.code,
  };

  return { ok: true, descriptor };
}

export function decodeChallengeCode(
  code: string
): { ok: true; input: StartMatrixInput; descriptor: CampaignSetupDescriptor } | { ok: false; errors: StartMatrixValidationError[] } {
  if (typeof code !== 'string') {
    return {
      ok: false,
      errors: [{ code: 'INVALID_CODE_FORMAT', field: 'challengeCode', detail: 'Challenge code must be a string' }],
    };
  }
  const trimmed = code.trim().toUpperCase();
  const parts = trimmed.split('-');
  if (parts.length !== 8 || parts[0] !== 'RF14') {
    return {
      ok: false,
      errors: [{ code: 'INVALID_CODE_FORMAT', field: 'challengeCode', detail: `Malformed challenge code "${code}"` }],
    };
  }

  const [, biomeTok, scenTok, dirTok, archTok, seedTok, maskTok, checkTok] = parts;
  const payload = parts.slice(0, 7).join('-');
  const expectedCheck = fnv1aHex(payload).slice(0, 4);
  if (checkTok !== expectedCheck) {
    return {
      ok: false,
      errors: [
        {
          code: 'INVALID_CODE_CHECKSUM',
          field: 'challengeCode',
          detail: `Checksum mismatch (got ${checkTok}, expected ${expectedCheck})`,
        },
      ],
    };
  }

  const biome = (Object.entries(BIOME_CODES).find(([, v]) => v === biomeTok)?.[0] ?? '') as BiomeType;
  const scenario = (Object.entries(SCENARIO_CODES).find(([, v]) => v === scenTok)?.[0] ?? '') as ScenarioType;
  const directorId = (Object.entries(DIRECTOR_CODES).find(([, v]) => v === dirTok)?.[0] ?? '') as DirectorId;
  const crewArchetype = (Object.entries(ARCHETYPE_SPECS).find(([, v]) => v.code === archTok)?.[0] ??
    '') as CrewArchetypeId;

  const mapSeed = /^[0-9A-Z]+$/.test(seedTok) ? parseInt(seedTok, 36) : NaN;
  if (!/^[0-9A-F]{2}$/.test(maskTok)) {
    return {
      ok: false,
      errors: [{ code: 'INVALID_CONSTRAINT', field: 'constraints', detail: `Invalid constraint mask "${maskTok}"` }],
    };
  }
  const mask = parseInt(maskTok, 16);
  const maxValidMask = (1 << START_CONSTRAINTS.length) - 1;
  if ((mask & ~maxValidMask) !== 0) {
    return {
      ok: false,
      errors: [{ code: 'INVALID_CONSTRAINT', field: 'constraints', detail: `Unknown constraint bits in mask "${maskTok}"` }],
    };
  }

  const constraints: StartConstraintId[] = [];
  for (const c of START_CONSTRAINTS) {
    if ((mask & (1 << CONSTRAINT_BIT_INDEX[c])) !== 0) {
      constraints.push(c);
    }
  }

  const input: StartMatrixInput = {
    biome,
    mapSeed,
    crewArchetype,
    scenario,
    directorId,
    constraints,
  };
  const built = buildStartConstraintMatrix(input);
  if (!built.ok) return built;
  return { ok: true, input, descriptor: built.descriptor };
}

export function applyStartConstraintMatrixToState(
  state: GameState,
  descriptor: CampaignSetupDescriptor
): { ok: boolean; errors: StartMatrixValidationError[]; descriptor?: CampaignSetupDescriptor } {
  // Re-validate descriptor through strict matrix builder (zero silent fallbacks on tampered descriptors!)
  const built = buildStartConstraintMatrix({
    biome: descriptor.biome,
    mapSeed: descriptor.mapSeed,
    crewArchetype: descriptor.crewArchetype,
    scenario: descriptor.scenario,
    directorId: descriptor.directorId,
    constraints: descriptor.constraints,
  });
  if (!built.ok) {
    return { ok: false, errors: built.errors };
  }
  const verified = built.descriptor;
  if (verified.deterministicHash !== descriptor.deterministicHash) {
    return {
      ok: false,
      errors: [
        {
          code: 'INVALID_CODE_CHECKSUM',
          field: 'deterministicHash',
          detail: 'Descriptor hash does not match canonical computed setup',
        },
      ],
    };
  }

  state.biome = verified.biome;
  state.mapSeed = verified.mapSeed;
  state.scenario = verified.scenario;
  state.directorId = verified.directorId;
  state.difficulty = verified.directorProfile.difficulty;
  state.season = verified.startingSeason;

  for (const k of ALL_RESOURCE_KEYS) {
    state.resources[k] = verified.startingResources[k];
  }

  if (verified.rules.electricityLockedAtStart) {
    state.research.unlocked.electricity = false;
  }
  if (verified.rules.traderBlockedUntilWorldDay > getWorldDay(state)) {
    state.trader.available = false;
  }

  // Apply archetype skill modifiers & mood offset to living colony pawns
  for (const p of state.pawns) {
    if (p.faction !== 'colony' || p.dead) continue;
    for (const sk of ALL_SKILL_KEYS) {
      const delta = verified.crewSpec.skillModifiers[sk] ?? 0;
      if (delta !== 0) {
        p.skills[sk] = Math.round(clamp(p.skills[sk] + delta, 0, 20));
      }
    }
    if (verified.rules.startingMoodOffset !== 0) {
      p.mood = Math.round(clamp(p.mood + verified.rules.startingMoodOffset, 0, 100));
    }
  }

  const cont = getSettlementContinuity14State(state);
  cont.campaignSetup = structuredClone(verified);
  return { ok: true, errors: [], descriptor: structuredClone(verified) };
}

// ============================================================================
// WeakMap State Store & Deterministic Save/Reload Serialization
// ============================================================================

export interface SettlementContinuity14State {
  version: 1;
  serial: number;
  activeSettlementId: string | null;
  settlements: Record<string, ManagedSettlementRecord>;
  exchangeLedger: SettlementExchangeLedgerEntry[];
  promises: SettlementPromiseRecord[];
  gridAudits: ClimateGridAuditReport[];
  outagePivots: OutagePivotPlan[];
  experiences: PracticeExperienceRecord[];
  practiceIdeas: PracticeIdea[];
  reviewLogs: PostAttemptReviewLog[];
  planningAdaptations: PlanningAdaptation[];
  campaignSetup: CampaignSetupDescriptor | null;
}

const stateStore = new WeakMap<GameState, SettlementContinuity14State>();

export function createSettlementContinuity14State(): SettlementContinuity14State {
  return {
    version: 1,
    serial: 0,
    activeSettlementId: null,
    settlements: {},
    exchangeLedger: [],
    promises: [],
    gridAudits: [],
    outagePivots: [],
    experiences: [],
    practiceIdeas: [],
    reviewLogs: [],
    planningAdaptations: [],
    campaignSetup: null,
  };
}

export function getSettlementContinuity14State(state: GameState): SettlementContinuity14State {
  let existing = stateStore.get(state);
  if (!existing) {
    existing = createSettlementContinuity14State();
    stateStore.set(state, existing);
  }
  return existing;
}

export function resetSettlementContinuity14State(state: GameState): void {
  stateStore.set(state, createSettlementContinuity14State());
}

export function serializeSettlementContinuity14(state: GameState): string {
  const cont = getSettlementContinuity14State(state);
  // Canonical sorted settlement keys for deterministic output
  const sortedSettlements: Record<string, ManagedSettlementRecord> = {};
  for (const id of Object.keys(cont.settlements).sort()) {
    sortedSettlements[id] = cont.settlements[id];
  }
  const payload: SettlementContinuity14State = {
    version: 1,
    serial: cont.serial,
    activeSettlementId: cont.activeSettlementId,
    settlements: sortedSettlements,
    exchangeLedger: cont.exchangeLedger,
    promises: cont.promises,
    gridAudits: cont.gridAudits,
    outagePivots: cont.outagePivots,
    experiences: cont.experiences,
    practiceIdeas: cont.practiceIdeas,
    reviewLogs: cont.reviewLogs,
    planningAdaptations: cont.planningAdaptations,
    campaignSetup: cont.campaignSetup,
  };
  return JSON.stringify(payload);
}

export function deserializeSettlementContinuity14(raw: unknown): SettlementContinuity14State {
  if (typeof raw === 'string') {
    try {
      return deserializeSettlementContinuity14(JSON.parse(raw));
    } catch {
      return createSettlementContinuity14State();
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createSettlementContinuity14State();
  }
  const obj = raw as Partial<SettlementContinuity14State>;
  const out = createSettlementContinuity14State();

  out.serial = clampNonNegInt(obj.serial, 0);

  // Restore settlements safely
  if (obj.settlements && typeof obj.settlements === 'object' && !Array.isArray(obj.settlements)) {
    for (const [id, rec] of Object.entries(obj.settlements)) {
      if (!rec || typeof rec !== 'object' || !rec.detail || !rec.summary) continue;
      const d = rec.detail;
      const s = rec.summary;
      if (typeof d.settlementId !== 'string' || typeof d.name !== 'string') continue;
      if (!ALL_BIOMES.includes(d.biome)) continue;
      const residents: SettlementResidentRecord[] = Array.isArray(d.residents)
        ? d.residents
            .filter((r): r is SettlementResidentRecord => !!r && typeof r === 'object' && typeof r.id === 'string')
            .map((r) => ({
              id: r.id,
              name: typeof r.name === 'string' ? r.name : r.id,
              role: r.role ?? 'settler',
              age: clampNonNegInt(r.age, 26),
              skills: r.skills && typeof r.skills === 'object' ? { ...r.skills } : {},
              hp: clampNonNegInt(r.hp, 100),
              maxHp: Math.max(1, clampNonNegInt(r.maxHp, 100)),
              mood: Math.round(clamp(r.mood ?? 70, 0, 100)),
              isLeader: Boolean(r.isLeader),
              trait: typeof r.trait === 'string' ? r.trait : 'Steady',
              dead: Boolean(r.dead),
              originSettlementId: typeof r.originSettlementId === 'string' ? r.originSettlementId : d.settlementId,
            }))
        : [];
      const structures: SettlementStructureSnapshot[] = Array.isArray(d.structures)
        ? d.structures
            .filter((st): st is SettlementStructureSnapshot => !!st && typeof st === 'object' && typeof st.type === 'string')
            .map((st) => ({
              type: st.type,
              count: clampNonNegInt(st.count, 0),
              totalHp: clampNonNegInt(st.totalHp, 0),
            }))
        : [];
      const policy: EdictId = ALL_EDICTS.includes(d.policy) ? d.policy : 'balanced';
      const detailBase: Omit<FullSettlementDetail, 'checksum'> = {
        settlementId: d.settlementId,
        name: d.name,
        biome: d.biome,
        mapSeed: clampNonNegInt(d.mapSeed, 1001),
        policy,
        residents,
        structures,
        stockpile: cloneStockpile(d.stockpile),
        activeLeaderId: typeof d.activeLeaderId === 'string' ? d.activeLeaderId : null,
        activeLeaderName: typeof d.activeLeaderName === 'string' ? d.activeLeaderName : null,
        morale: Math.round(clamp(d.morale ?? 70, 0, 100)),
        capturedWorldDay: Math.max(1, clampNonNegInt(d.capturedWorldDay, 1)),
      };
      const detail: FullSettlementDetail = {
        ...detailBase,
        checksum: typeof d.checksum === 'string' && d.checksum.length > 0 ? d.checksum : computeDetailChecksum(detailBase),
      };
      const lodMode: SettlementLodMode = s.lodMode === 'active_detailed' ? 'active_detailed' : 'distant_summarized';
      const recentEvents: SettlementEventLogEntry[] = Array.isArray(s.recentEvents)
        ? s.recentEvents
            .filter((ev): ev is SettlementEventLogEntry => !!ev && typeof ev === 'object' && typeof ev.id === 'string')
            .slice(-12)
            .map((ev) => ({ ...ev }))
        : [];
      const simDay = Math.max(1, clampNonNegInt(s.lastSimulatedWorldDay, detail.capturedWorldDay));
      const visitDay = Math.max(1, clampNonNegInt(s.lastVisitedWorldDay, detail.capturedWorldDay));
      const summary = rebuildSummaryFromDetail(detail, lodMode, simDay, visitDay, recentEvents, []);
      out.settlements[id] = { summary, detail };
    }
  }

  out.activeSettlementId =
    typeof obj.activeSettlementId === 'string' && out.settlements[obj.activeSettlementId]
      ? obj.activeSettlementId
      : null;

  if (Array.isArray(obj.promises)) {
    out.promises = obj.promises
      .filter(
        (p): p is SettlementPromiseRecord =>
          !!p &&
          typeof p === 'object' &&
          typeof p.id === 'string' &&
          typeof p.fromSettlementId === 'string' &&
          typeof p.toSettlementId === 'string'
      )
      .map((p) => ({
        ...p,
        createdWorldDay: Math.max(1, clampNonNegInt(p.createdWorldDay, 1)),
        dueWorldDay: Math.max(1, clampNonNegInt(p.dueWorldDay, 1)),
        status: p.status === 'kept' || p.status === 'broken' ? p.status : 'active',
      }));
  }

  // Recompute active promise counts in restored summaries
  for (const rec of Object.values(out.settlements)) {
    rec.summary.activePromisesCount = out.promises.filter(
      (p) =>
        p.status === 'active' &&
        (p.fromSettlementId === rec.detail.settlementId || p.toSettlementId === rec.detail.settlementId)
    ).length;
  }

  if (Array.isArray(obj.exchangeLedger)) {
    out.exchangeLedger = obj.exchangeLedger
      .filter(
        (e): e is SettlementExchangeLedgerEntry =>
          !!e &&
          typeof e === 'object' &&
          typeof e.id === 'string' &&
          typeof e.fromSettlementId === 'string' &&
          typeof e.toSettlementId === 'string'
      )
      .slice(-100)
      .map((e) => ({
        ...e,
        worldDay: Math.max(1, clampNonNegInt(e.worldDay, 1)),
        goods: e.goods ? { ...e.goods } : undefined,
      }));
  }

  if (Array.isArray(obj.gridAudits)) {
    out.gridAudits = obj.gridAudits
      .filter((a): a is ClimateGridAuditReport => !!a && typeof a === 'object' && typeof a.id === 'string')
      .slice(-30)
      .map((a) => ({
        ...a,
        prerequisites: Array.isArray(a.prerequisites) ? [...a.prerequisites] : [],
      }));
  }

  if (Array.isArray(obj.outagePivots)) {
    out.outagePivots = obj.outagePivots
      .filter((p): p is OutagePivotPlan => !!p && typeof p === 'object' && typeof p.id === 'string')
      .slice(-30)
      .map((p) => ({
        ...p,
        shedLoads: Array.isArray(p.shedLoads) ? p.shedLoads.map((l) => ({ ...l })) : [],
        keptLoads: Array.isArray(p.keptLoads) ? p.keptLoads.map((l) => ({ ...l })) : [],
        fallbackActions: Array.isArray(p.fallbackActions) ? [...p.fallbackActions] : [],
      }));
  }

  if (Array.isArray(obj.experiences)) {
    out.experiences = obj.experiences
      .filter(
        (e): e is PracticeExperienceRecord =>
          !!e && typeof e === 'object' && typeof e.id === 'string' && typeof e.actorId === 'string'
      )
      .slice(-80)
      .map((e) => ({ ...e, contextMetrics: e.contextMetrics ? { ...e.contextMetrics } : {} }));
  }

  if (Array.isArray(obj.practiceIdeas)) {
    out.practiceIdeas = obj.practiceIdeas
      .filter((i): i is PracticeIdea => !!i && typeof i === 'object' && typeof i.id === 'string')
      .slice(-60)
      .map((i) => ({
        ...i,
        sourceExperienceIds: Array.isArray(i.sourceExperienceIds) ? [...i.sourceExperienceIds] : [],
        prerequisites: Array.isArray(i.prerequisites) ? i.prerequisites.map((p) => ({ ...p })) : [],
      }));
  }

  if (Array.isArray(obj.reviewLogs)) {
    out.reviewLogs = obj.reviewLogs
      .filter((r): r is PostAttemptReviewLog => !!r && typeof r === 'object' && typeof r.id === 'string')
      .slice(-60)
      .map((r) => ({
        ...r,
        planningAdjustmentApplied: r.planningAdjustmentApplied ? { ...r.planningAdjustmentApplied } : null,
      }));
  }

  if (Array.isArray(obj.planningAdaptations)) {
    out.planningAdaptations = obj.planningAdaptations
      .filter(
        (a): a is PlanningAdaptation =>
          !!a && typeof a === 'object' && typeof a.reviewId === 'string' && typeof a.ideaId === 'string'
      )
      .slice(-60)
      .map((a) => ({ ...a }));
  }

  // Strictly re-validate campaignSetup through buildStartConstraintMatrix so corrupted setups never silently load
  if (obj.campaignSetup && typeof obj.campaignSetup === 'object') {
    const cs = obj.campaignSetup as Partial<CampaignSetupDescriptor>;
    const rebuilt = buildStartConstraintMatrix({
      biome: cs.biome as BiomeType,
      mapSeed: cs.mapSeed as number,
      crewArchetype: cs.crewArchetype as CrewArchetypeId,
      scenario: cs.scenario as ScenarioType,
      directorId: cs.directorId as DirectorId,
      constraints: Array.isArray(cs.constraints) ? (cs.constraints as StartConstraintId[]) : [],
    });
    if (rebuilt.ok && rebuilt.descriptor.deterministicHash === cs.deterministicHash) {
      out.campaignSetup = rebuilt.descriptor;
    } else {
      out.campaignSetup = null;
    }
  }

  return out;
}

export function restoreSettlementContinuity14(state: GameState, raw: unknown): SettlementContinuity14State {
  const restored = deserializeSettlementContinuity14(raw);
  stateStore.set(state, restored);
  return restored;
}

// ============================================================================
// Wave 8 (W8-E): Kenshi Dynamic World-State Settlement Continuity Bridge
// ============================================================================

export interface SettlementWorldStateFlipInput {
  flagId: string;
  headline: string;
  newPolicy?: EdictId;
  newLeaderName?: string;
  moraleDelta?: number;
  stockpileDelta?: Partial<Record<ResourceType, number>>;
}

export interface SettlementWorldStateFlipResult {
  ok: boolean;
  settlementId: string;
  reason?: string;
  summary?: DistantSettlementSummary;
}

/**
 * Applies a cascading Kenshi world-state shift (e.g., regional warlord defeated,
 * civic leader overthrown, or alliance treaty ratified) to a registered distant
 * settlement while strictly preserving detail/summary checksum continuity.
 */
export function applyWorldStateFlipToSettlement(
  state: GameState,
  settlementId: string,
  flip: SettlementWorldStateFlipInput
): SettlementWorldStateFlipResult {
  const cont = getSettlementContinuity14State(state);
  const rec = cont.settlements[settlementId];
  if (!rec) {
    return { ok: false, settlementId, reason: 'settlement_not_found' };
  }

  const worldDay = syncWorldDay(state);
  const { season } = getWorldSeasonAndYear(worldDay);

  if (flip.newPolicy) {
    rec.detail.policy = flip.newPolicy;
  }

  if (typeof flip.moraleDelta === 'number' && Number.isFinite(flip.moraleDelta)) {
    rec.detail.morale = clamp(Math.round(rec.detail.morale + flip.moraleDelta), 0, 100);
    for (const r of rec.detail.residents) {
      if (!r.dead) {
        r.mood = clamp(Math.round(r.mood + flip.moraleDelta * 0.5), 0, 100);
      }
    }
  }

  if (flip.stockpileDelta) {
    for (const key of Object.keys(flip.stockpileDelta) as ResourceType[]) {
      const delta = flip.stockpileDelta[key];
      if (typeof delta === 'number' && Number.isFinite(delta)) {
        rec.detail.stockpile[key] = Math.max(0, Math.round((rec.detail.stockpile[key] ?? 0) + delta));
      }
    }
  }

  if (flip.newLeaderName && flip.newLeaderName.trim()) {
    const cleanName = flip.newLeaderName.trim();
    const existingLeader = rec.detail.residents.find((r) => !r.dead && r.isLeader);
    if (existingLeader) {
      existingLeader.name = cleanName;
      rec.detail.activeLeaderId = existingLeader.id;
      rec.detail.activeLeaderName = cleanName;
    } else {
      const firstLiving = rec.detail.residents.find((r) => !r.dead);
      if (firstLiving) {
        firstLiving.isLeader = true;
        firstLiving.name = cleanName;
        rec.detail.activeLeaderId = firstLiving.id;
        rec.detail.activeLeaderName = cleanName;
      } else {
        rec.detail.activeLeaderName = cleanName;
      }
    }
  }

  rec.summary.recentEvents.push({
    id: nextId(cont, 'ev'),
    worldDay,
    season,
    kind: 'leadership',
    summary: `World Day ${worldDay} [${flip.flagId}]: ${flip.headline}`,
  });

  rec.detail.capturedWorldDay = Math.max(rec.detail.capturedWorldDay, worldDay);
  rec.summary = rebuildSummaryFromDetail(
    rec.detail,
    rec.summary.lodMode,
    Math.max(rec.summary.lastSimulatedWorldDay, worldDay),
    rec.summary.lastVisitedWorldDay,
    rec.summary.recentEvents,
    cont.promises
  );

  return {
    ok: true,
    settlementId,
    summary: { ...rec.summary, stockpile: cloneStockpile(rec.summary.stockpile) },
  };
}

/**
 * Guarded daily stepper wired into `stepLivingWorldDay`.
 * Runs `stepDistantSettlementsOnSharedCalendar` ONLY when at least one distant
 * settlement is registered for `state`, avoiding side effects on empty maps.
 */
export function stepRegisteredDistantSettlementsIfPresent(
  state: GameState
): { worldDay: number; simulatedSettlementIds: string[]; eventsGenerated: number; overduePromisesBroken: number } | null {
  const cont = stateStore.get(state);
  if (!cont) return null;
  const hasDistant = Object.values(cont.settlements).some(
    (rec) => rec.summary.lodMode === 'distant_summarized'
  );
  if (!hasDistant) return null;
  return stepDistantSettlementsOnSharedCalendar(state);
}

registerWorldStateSettlementFlipHook(applyWorldStateFlipToSettlement);
registerLivingWorldDailyHook('settlementContinuity14', (state) => {
  stepRegisteredDistantSettlementsIfPresent(state);
});


