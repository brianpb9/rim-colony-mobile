import { isAtCamp } from '../character/journey';
import { getColonyIndex } from '../colonyIndex';
import { SECONDS_PER_DAY } from '../constants';
import { addThought, getAmbientTemperature } from '../engine';
import '../social/livingStories16';
import {
  addPawnMemory,
  adjustRelation,
  computePairCompatibility,
  evaluateBondArchetype,
  getRelation,
  getStressLevel,
  stepSocialDepthTick,
} from '../social/social';
import type { GameState, Pawn, ResourceType } from '../types';
import { announce } from '../world/campNews';
import { computeCellarShelfLife } from '../world/pantryCare';

// ============================================================================
// Wave 8 Track W8-F — Deterministic Score-Function Storylet Director
// Grounded in live state (weather, shortage, rivalry, secrets, heirlooms,
// guests, scars) · 1–2 per season · strict cooldowns · real-cost tradeoffs.
// ============================================================================

export type StoryletCategory =
  | 'weather'
  | 'shortage'
  | 'rivalry'
  | 'secret'
  | 'heirloom'
  | 'guest'
  | 'scar';

export type StoryletTemplateId =
  | 'cold_hearth_ration'
  | 'cellar_heat_alarm'
  | 'lean_pantry_ledger'
  | 'workshop_rivalry_spark'
  | 'whispered_camp_secret'
  | 'heirloom_makers_oath'
  | 'frontier_guest_reckoning'
  | 'scarred_veteran_counsel'
  | 'frontier_weather_shift'
  | 'hearth_bond_spark'
  | 'camp_workload_tension';

export type StoryletSpendResource = Extract<
  ResourceType,
  'wood' | 'steel' | 'stone' | 'raw_food' | 'meal' | 'medicine' | 'silver'
>;

export interface StoryletChoiceCost {
  resources?: Partial<Record<StoryletSpendResource, number>>;
  stressDelta: number;
  trustDelta: number;
  moodDelta: number;
  restDelta?: number;
}

export interface StoryletChoice {
  id: string;
  label: string;
  tradeoff: string;
  cost: StoryletChoiceCost;
}

export interface StoryletRecord {
  id: string;
  templateId: StoryletTemplateId;
  category: StoryletCategory;
  seasonKey: string;
  firedDay: number;
  firedAt: number;
  score: number;
  title: string;
  summary: string;
  groundingFact: string;
  actorId: string;
  actorName: string;
  secondaryActorId?: string;
  secondaryActorName?: string;
  choices: StoryletChoice[];
  status: 'pending' | 'resolved' | 'expired';
  chosenOptionId?: string;
  resolvedDay?: number;
  outcomeSummary?: string;
}

export interface CompactStoryletHistoryEntry {
  id: string;
  templateId: StoryletTemplateId;
  category: StoryletCategory;
  seasonKey: string;
  firedDay: number;
  score: number;
  title: string;
  actorId: string;
  status: 'resolved' | 'expired';
  chosenOptionId?: string;
  resolvedDay?: number;
  outcomeSummary?: string;
}

export interface StoryletCandidate {
  templateId: StoryletTemplateId;
  category: StoryletCategory;
  score: number;
  title: string;
  summary: string;
  groundingFact: string;
  actor: Pawn;
  secondaryActor?: Pawn;
  choices: StoryletChoice[];
}

export interface StoryletDirectorState {
  version: 1;
  serial: number;
  seasonCount: Record<string, number>;
  lastFiredDayByTemplate: Record<string, number>;
  lastGlobalFiredDay: number;
  activeStorylet: StoryletRecord | null;
  history: CompactStoryletHistoryEntry[];
}

export interface StoryletResolutionResult {
  ok: boolean;
  reason?: string;
  storylet?: StoryletRecord;
  chosen?: StoryletChoice;
  stressApplied?: number;
  trustApplied?: number;
  resourcesSpent?: Partial<Record<StoryletSpendResource, number>>;
}

export interface StoryletDirectorSummary {
  activeStorylet: StoryletRecord | null;
  seasonKey: string;
  seasonFiredCount: number;
  seasonCap: number;
  resolvedCount: number;
  lastOutcome: string | null;
}

declare module '../types' {
  interface GameState {
    storyletDirector18?: StoryletDirectorState;
  }
}

export const MAX_STORYLETS_PER_SEASON = 2;
export const GLOBAL_COOLDOWN_DAYS = 4;
export const TEMPLATE_COOLDOWN_DAYS = 12;
export const STORYLET_SCORE_THRESHOLD = 48;
export const STORYLET_EXPIRY_DAYS = 4;
const MAX_HISTORY_ENTRIES = 6;
const MAX_SEASON_KEYS = 6;

const HOUR_SEC = SECONDS_PER_DAY / 24;

// Optional read-only probes into other Wave 2–8 modules (zero hard coupling)
interface OptionalExternalStates {
  signatureStories16?: {
    rejectedTravelers?: Array<{ id: string; name: string; rejectedDay: number; status: string }>;
  };
  geopoliticsLegacy17?: {
    lodgingGuests?: Array<{ id: string; name: string; status: string; factionId?: string }>;
  };
  societyLegacy16?: {
    secrets?: Array<{
      id: string;
      subjectId: string;
      kind?: string;
      summary?: string;
      holderIds?: string[];
      revealed?: boolean;
      revealedPublicly?: boolean;
    }>;
  };
  itemLineage?: {
    items?: Array<{ id: string; name?: string; makerName?: string; ownerId?: string }>;
  };
}

function getSeasonKey(s: GameState): string {
  const year = Math.max(1, Math.floor(s.year || 1));
  return `Y${year}:${s.season}`;
}

export function peekStoryletDirectorState(s: GameState): StoryletDirectorState | null {
  const d = s.storyletDirector18;
  if (!d || d.version !== 1 || !Number.isInteger(d.serial)) return null;
  return d;
}

export function getStoryletDirectorState(s: GameState): StoryletDirectorState {
  const existing = peekStoryletDirectorState(s);
  if (existing) return existing;
  const fresh: StoryletDirectorState = {
    version: 1,
    serial: 0,
    seasonCount: {},
    lastFiredDayByTemplate: {},
    lastGlobalFiredDay: -999,
    activeStorylet: null,
    history: [],
  };
  s.storyletDirector18 = fresh;
  return fresh;
}

function getLivingCampColonists(s: GameState): Pawn[] {
  return s.pawns
    .filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p))
    .sort((a, b) => a.id.localeCompare(b.id));
}

function hasActiveCombatEmergency(s: GameState): boolean {
  if (s.pendingRaidNegotiation || s.defense) return true;
  if (getColonyIndex(s).fireTiles.length > 0) return true;
  return s.pawns.some(
    (p) =>
      !p.dead &&
      !p.downed &&
      !p.fleeing &&
      isAtCamp(p) &&
      (p.faction === 'raider' || p.faction === 'animal')
  );
}

function formatTradeoff(cost: StoryletChoiceCost): string {
  const parts: string[] = [];
  if (cost.resources) {
    for (const [k, v] of Object.entries(cost.resources)) {
      if (typeof v === 'number' && v > 0) {
        parts.push(`-${v} ${k.replace('_', ' ')}`);
      }
    }
  }
  if (cost.restDelta && cost.restDelta !== 0) {
    parts.push(`${cost.restDelta > 0 ? '+' : ''}${cost.restDelta} Rest`);
  }
  if (cost.stressDelta !== 0) {
    parts.push(`${cost.stressDelta > 0 ? '+' : ''}${cost.stressDelta} Stress`);
  }
  if (cost.trustDelta !== 0) {
    parts.push(`${cost.trustDelta > 0 ? '+' : ''}${cost.trustDelta} Trust`);
  }
  if (cost.moodDelta !== 0 && parts.length < 3) {
    parts.push(`${cost.moodDelta > 0 ? '+' : ''}${cost.moodDelta} Mood`);
  }
  return parts.join(' · ') || 'No immediate cost';
}

function makeChoice(id: string, label: string, cost: StoryletChoiceCost): StoryletChoice {
  return {
    id,
    label,
    tradeoff: formatTradeoff(cost),
    cost,
  };
}

function templateCooldownOk(
  dir: StoryletDirectorState | null,
  templateId: StoryletTemplateId,
  day: number
): boolean {
  if (!dir) return true;
  const last = dir.lastFiredDayByTemplate[templateId];
  if (typeof last !== 'number') return true;
  return day - last >= TEMPLATE_COOLDOWN_DAYS;
}

function freshnessBonus(
  dir: StoryletDirectorState | null,
  templateId: StoryletTemplateId,
  day: number
): number {
  if (!dir) return 6;
  const last = dir.lastFiredDayByTemplate[templateId];
  if (typeof last !== 'number') return 6;
  const age = day - last;
  if (age < TEMPLATE_COOLDOWN_DAYS) return -100;
  return Math.min(8, Math.floor((age - TEMPLATE_COOLDOWN_DAYS) / 3));
}

function findSecondaryFor(crew: Pawn[], primary: Pawn): Pawn | undefined {
  return crew.find((p) => p.id !== primary.id);
}

/**
 * Pure, deterministic score function ranking eligible emergent storylets from live state.
 * Never mutates `s` and never consumes RNG.
 */
export function scoreStoryletCandidates(s: GameState): StoryletCandidate[] {
  const crew = getLivingCampColonists(s);
  if (crew.length === 0) return [];

  const dir = peekStoryletDirectorState(s);
  const ext = s as GameState & OptionalExternalStates;
  const ambientTemp = getAmbientTemperature(s);
  const candidates: StoryletCandidate[] = [];

  // 1. WEATHER — Cold Hearth Ration (cold snap / winter / freezing tundra)
  if (
    templateCooldownOk(dir, 'cold_hearth_ration', s.day) &&
    (s.weather.type === 'cold_snap' || ambientTemp <= 2 || (s.season === 'winter' && ambientTemp <= 6))
  ) {
    const coldest = crew.slice().sort((a, b) => a.mood - b.mood || a.rest - b.rest)[0];
    const partner = findSecondaryFor(crew, coldest);
    const coldSeverity = Math.max(0, Math.min(28, (6 - ambientTemp) * 1.4));
    const snapBonus = s.weather.type === 'cold_snap' ? 16 : 0;
    const fuelPressure = s.resources.wood < 45 ? 10 : 4;
    const score = Math.round(42 + coldSeverity + snapBonus + fuelPressure + freshnessBonus(dir, 'cold_hearth_ration', s.day));
    const woodCost = Math.min(14, Math.max(6, Math.floor(s.resources.wood * 0.25)));
    candidates.push({
      templateId: 'cold_hearth_ration',
      category: 'weather',
      score,
      title: 'Cold Hearth Vigil',
      summary: `${coldest.name} reports frost creeping past the door jambs as outside air holds at ${ambientTemp}°C.`,
      groundingFact: `${s.biome} ${s.season} · ${ambientTemp}°C (${s.weather.type.replace('_', ' ')}) · ${Math.floor(s.resources.wood)} wood`,
      actor: coldest,
      secondaryActor: partner,
      choices: [
        makeChoice('stoke_hearth', 'Burn extra timber to keep the hearth blazing', {
          resources: { wood: woodCost },
          stressDelta: -12,
          trustDelta: 8,
          moodDelta: 6,
        }),
        makeChoice('rotate_watch', 'Split a double watch to bank the coals', {
          stressDelta: 12,
          trustDelta: 4,
          moodDelta: -3,
          restDelta: -10,
        }),
        makeChoice('share_layers', 'Pool spare blankets for the coldest bunk', {
          stressDelta: -6,
          trustDelta: 10,
          moodDelta: -4,
        }),
      ],
    });
  }

  // 2. WEATHER / STORAGE — Cellar Heat Alarm (heatwave threatening warm pantry)
  if (
    templateCooldownOk(dir, 'cellar_heat_alarm', s.day) &&
    (s.weather.type === 'heatwave' || ambientTemp >= 30) &&
    (s.resources.meal >= 3 || s.resources.raw_food >= 4)
  ) {
    const cellar = computeCellarShelfLife(s);
    if (!cellar.isColdCellar && cellar.roomTemp >= 22) {
      const cook = crew.slice().sort((a, b) => b.skills.cooking - a.skills.cooking)[0];
      const partner = findSecondaryFor(crew, cook);
      const heatBonus = s.weather.type === 'heatwave' ? 18 : 8;
      const tempSeverity = Math.min(20, Math.max(0, cellar.roomTemp - 20));
      const score = Math.round(44 + heatBonus + tempSeverity + freshnessBonus(dir, 'cellar_heat_alarm', s.day));
      const woodCost = Math.min(12, Math.max(6, Math.floor(s.resources.wood * 0.2)));
      candidates.push({
        templateId: 'cellar_heat_alarm',
        category: 'weather',
        score,
        title: 'Warm Pantry Warning',
        summary: `${cook.name} warns that provisions stored at ${Math.round(cellar.roomTemp)}°C are sweating fast without a cold cellar.`,
        groundingFact: `Storage at ${cellar.roomTemp.toFixed(1)}°C (${cellar.label}) · ambient ${ambientTemp}°C`,
        actor: cook,
        secondaryActor: partner,
        choices: [
          makeChoice('shade_awning', 'Spend timber on emergency shade baffles', {
            resources: { wood: woodCost },
            stressDelta: -8,
            trustDelta: 8,
            moodDelta: 4,
          }),
          makeChoice('repack_stone', 'Haul crates into the coolest shaded corner', {
            stressDelta: -4,
            trustDelta: 6,
            moodDelta: 2,
            restDelta: -9,
          }),
          makeChoice('tighten_cook_cycle', 'Hold timber and cook smaller hot batches', {
            stressDelta: 10,
            trustDelta: -4,
            moodDelta: -3,
          }),
        ],
      });
    }
  }

  // 3. SHORTAGE — Lean Pantry Ledger (tight food days or recent spoilage)
  const effectiveFood = s.resources.meal + s.resources.raw_food * 0.5;
  const foodDays = effectiveFood / Math.max(1, crew.length * 1.4);
  const spoiledMeals = s.foodWatch?.spoiled ?? 0;
  if (
    templateCooldownOk(dir, 'lean_pantry_ledger', s.day) &&
    (foodDays < 2.2 || spoiledMeals >= 2)
  ) {
    const steward = crew.slice().sort((a, b) => b.skills.cooking - a.skills.cooking || a.food - b.food)[0];
    const partner = findSecondaryFor(crew, steward);
    const shortageScore = foodDays < 1.0 ? 28 : foodDays < 1.8 ? 18 : 10;
    const spoilBonus = Math.min(14, spoiledMeals * 4);
    const score = Math.round(40 + shortageScore + spoilBonus + freshnessBonus(dir, 'lean_pantry_ledger', s.day));
    candidates.push({
      templateId: 'lean_pantry_ledger',
      category: 'shortage',
      score,
      title: 'Lean Pantry Ledger',
      summary: `${steward.name} tallied the larder: roughly ${foodDays.toFixed(1)} days of food remain${spoiledMeals > 0 ? ` after ${spoiledMeals} spoiled serving${spoiledMeals > 1 ? 's' : ''}` : ''}.`,
      groundingFact: `${Math.floor(s.resources.meal)} meals + ${Math.floor(s.resources.raw_food)} raw food for ${crew.length} colonists`,
      actor: steward,
      secondaryActor: partner,
      choices: [
        makeChoice('open_rations', 'Post honest half-rations for everyone equally', {
          stressDelta: -6,
          trustDelta: 10,
          moodDelta: -6,
        }),
        makeChoice('favor_workers', 'Quietly slip full bowls to heavy laborers', {
          stressDelta: 14,
          trustDelta: -10,
          moodDelta: 5,
        }),
        makeChoice('extended_forage', 'Push an extra dusk foraging shift', {
          stressDelta: 8,
          trustDelta: 6,
          moodDelta: -2,
          restDelta: -12,
        }),
      ],
    });
  }

  // 4. RIVALRY — Workshop Rivalry Spark (genuine negative opinion / rival bond / volatile clash)
  if (templateCooldownOk(dir, 'workshop_rivalry_spark', s.day) && crew.length >= 2) {
    let worstPair: { a: Pawn; b: Pawn; opinion: number; volatile: boolean } | null = null;
    for (let i = 0; i < crew.length; i++) {
      for (let j = i + 1; j < crew.length; j++) {
        const rel = getRelation(s, crew[i].id, crew[j].id);
        const compat = computePairCompatibility(crew[i], crew[j]);
        const isVolatile = s.day >= 5 && compat.compatibility <= -1.4 && rel.opinion <= 6;
        if (rel.opinion <= -8 || rel.status === 'rival' || isVolatile) {
          if (!worstPair || rel.opinion < worstPair.opinion) {
            worstPair = { a: crew[i], b: crew[j], opinion: rel.opinion, volatile: isVolatile };
          }
        }
      }
    }
    if (worstPair) {
      const rivalryDepth = Math.min(30, Math.max(8, Math.abs(worstPair.opinion) * 0.9));
      const score = Math.round(46 + rivalryDepth + freshnessBonus(dir, 'workshop_rivalry_spark', s.day));
      const woodCost = Math.min(10, Math.max(5, Math.floor(s.resources.wood * 0.15)));
      candidates.push({
        templateId: 'workshop_rivalry_spark',
        category: 'rivalry',
        score,
        title: 'Friction at the Bench',
        summary: `Tension between ${worstPair.a.name} and ${worstPair.b.name} (opinion ${worstPair.opinion}) flared over shared tools and credit.`,
        groundingFact: `Rivalry between ${worstPair.a.name} & ${worstPair.b.name} (opinion ${worstPair.opinion})`,
        actor: worstPair.a,
        secondaryActor: worstPair.b,
        choices: [
          makeChoice('joint_shift', 'Assign them one supervised joint task to clear the air', {
            stressDelta: 12,
            trustDelta: 14,
            moodDelta: -2,
            restDelta: -6,
          }),
          makeChoice('build_partition', 'Spend timber to give each a separate work corner', {
            resources: { wood: woodCost },
            stressDelta: -10,
            trustDelta: -4,
            moodDelta: 4,
          }),
          makeChoice('back_lead', `Back ${worstPair.a.name}'s call publicly`, {
            stressDelta: 14,
            trustDelta: -12,
            moodDelta: 6,
          }),
        ],
      });
    }
  }

  // 5. SECRET — Whispered Camp Secret (broken promise, rejected traveler, or unrevealed secret)
  if (templateCooldownOk(dir, 'whispered_camp_secret', s.day)) {
    const brokenPawn = crew.find(
      (p) =>
        p.promiseBrokenAtDay !== undefined ||
        (p.memories ?? []).some((m) => m.kind === 'broken_promise')
    );
    const rejected = ext.signatureStories16?.rejectedTravelers ?? [];
    const activeSecrets = (ext.societyLegacy16?.secrets ?? []).filter(
      (sec) => !sec.revealedPublicly && !sec.revealed
    );
    const exiledCount = (s.exiledNames?.length ?? 0) + rejected.length;

    if (brokenPawn || activeSecrets.length > 0 || exiledCount > 0) {
      const topSecret = activeSecrets[0];
      const secretSubject = topSecret ? crew.find((p) => p.id === topSecret.subjectId) : undefined;
      const secretWitness = topSecret?.holderIds
        ? crew.find((p) => p.id !== topSecret.subjectId && topSecret.holderIds!.includes(p.id))
        : undefined;
      const actor = secretSubject ?? brokenPawn ?? crew[0];
      const partner = secretWitness ?? findSecondaryFor(crew, actor);
      const fact = topSecret
        ? `Unrevealed camp secret (${(topSecret.kind ?? 'whisper').replace(/_/g, ' ')})`
        : brokenPawn
          ? `${brokenPawn.name} still remembers a broken promise`
          : `${exiledCount} traveler${exiledCount > 1 ? 's' : ''} turned away at the gate`;
      const severity = (brokenPawn ? 16 : 0) + (activeSecrets.length > 0 ? 18 : 0) + Math.min(12, exiledCount * 6);
      const score = Math.round(44 + severity + freshnessBonus(dir, 'whispered_camp_secret', s.day));
      const silverCost = s.resources.silver >= 15 ? 15 : 0;
      candidates.push({
        templateId: 'whispered_camp_secret',
        category: 'secret',
        score,
        title: 'Whispered Camp Secret',
        summary: `Quiet talk is circulating around the hearth after ${fact.toLowerCase()}, putting ${actor.name} on edge.`,
        groundingFact: fact,
        actor,
        secondaryActor: partner,
        choices: [
          makeChoice('open_council', 'Air the full record before the hearth council', {
            stressDelta: 12,
            trustDelta: 12,
            moodDelta: -3,
          }),
          makeChoice('keep_quiet', 'Keep the record sealed between witnesses', {
            stressDelta: -8,
            trustDelta: -10,
            moodDelta: 2,
          }),
          makeChoice(
            'quiet_restitution',
            silverCost > 0 ? 'Set aside silver for quiet restitution' : 'Take an extra chore shift in atonement',
            silverCost > 0
              ? {
                  resources: { silver: silverCost },
                  stressDelta: -6,
                  trustDelta: 10,
                  moodDelta: 3,
                }
              : {
                  stressDelta: -4,
                  trustDelta: 8,
                  moodDelta: 2,
                  restDelta: -10,
                }
          ),
        ],
      });
    }
  }

  // 6. HEIRLOOM — Maker's Oath (forged weapon, tracked lineage item, or crafted work milestone)
  if (templateCooldownOk(dir, 'heirloom_makers_oath', s.day)) {
    const lineageItems = ext.itemLineage?.items ?? [];
    const hasForge = (getColonyIndex(s).structureCounts.forge ?? 0) > 0;
    const armedVeteran = crew
      .filter(
        (p) =>
          Boolean(p.workGear) ||
          (p.weapon !== 'club' &&
            (hasForge || s.raidsDefeated > 0 || (p.lifeStats?.raidersDowned ?? 0) > 0)) ||
          (s.day >= 4 &&
            ((p.lifeStats?.structuresBuilt ?? 0) >= 4 ||
              (p.lifeStats?.mealsCooked ?? 0) >= 4 ||
              (p.lifeStats?.cropsHarvested ?? 0) >= 6))
      )
      .sort(
        (a, b) =>
          (b.lifeStats?.raidersDowned ?? 0) - (a.lifeStats?.raidersDowned ?? 0) ||
          (b.lifeStats?.structuresBuilt ?? 0) - (a.lifeStats?.structuresBuilt ?? 0) ||
          b.skills.construction - a.skills.construction
      )[0];
    if (lineageItems.length > 0 || armedVeteran) {
      const actor = armedVeteran ?? crew[0];
      const apprentice = findSecondaryFor(crew, actor);
      const itemLabel =
        lineageItems[0]?.name ??
        (actor.weapon !== 'club'
          ? actor.weapon.replace('_', ' ')
          : (actor.lifeStats?.mealsCooked ?? 0) >= 4
            ? 'hearth iron kettle'
            : 'fitted frontier tool kit');
      const lineageBonus = lineageItems.length > 0 ? 16 : 8;
      const steelBonus = s.resources.steel >= 8 ? 6 : 0;
      const score = Math.round(44 + lineageBonus + steelBonus + freshnessBonus(dir, 'heirloom_makers_oath', s.day));
      const steelCost = s.resources.steel >= 6 ? 6 : 0;
      candidates.push({
        templateId: 'heirloom_makers_oath',
        category: 'heirloom',
        score,
        title: "Maker's Mark & Oath",
        summary: `${actor.name}'s ${itemLabel} has become a point of pride in the camp; ${apprentice ? apprentice.name : 'the crew'} asks to preserve its craft mark.`,
        groundingFact: `Named gear: ${actor.name}'s ${itemLabel} (${Math.floor(s.resources.steel)} steel in stock)`,
        actor,
        secondaryActor: apprentice,
        choices: [
          makeChoice(
            'inscribe_mark',
            steelCost > 0 ? 'Temper and stamp a formal colony maker mark' : 'Record the craft lineage in the ledger',
            steelCost > 0
              ? {
                  resources: { steel: steelCost },
                  stressDelta: -10,
                  trustDelta: 10,
                  moodDelta: 8,
                }
              : {
                  stressDelta: -6,
                  trustDelta: 6,
                  moodDelta: 5,
                  restDelta: -6,
                }
          ),
          makeChoice('lend_apprentice', 'Entrust the piece to an apprentice for a shift', {
            stressDelta: 8,
            trustDelta: 12,
            moodDelta: 4,
          }),
          makeChoice('pure_utility', 'Treat it strictly as expendable camp hardware', {
            stressDelta: -4,
            trustDelta: -4,
            moodDelta: -3,
          }),
        ],
      });
    }
  }

  // 7. GUEST — Frontier Guest Reckoning (lodging guest, active visitor, or trader)
  if (templateCooldownOk(dir, 'frontier_guest_reckoning', s.day)) {
    const stayingGuest = (ext.geopoliticsLegacy17?.lodgingGuests ?? []).find((g) => g.status === 'staying');
    const visitor = s.pawns.find((p) => p.faction === 'visitor' && !p.dead && isAtCamp(p));
    const traderHere = Boolean(s.trader?.available);
    if (stayingGuest || visitor || traderHere) {
      const host = crew.slice().sort((a, b) => b.skills.cooking - a.skills.cooking)[0];
      const partner = findSecondaryFor(crew, host);
      const guestName = stayingGuest?.name ?? visitor?.name ?? (s.trader?.name || 'the visiting caravan');
      const guestWeight = stayingGuest ? 18 : visitor ? 16 : 12;
      const score = Math.round(46 + guestWeight + freshnessBonus(dir, 'frontier_guest_reckoning', s.day));
      const mealCost = s.resources.meal >= 4 ? 2 : 0;
      candidates.push({
        templateId: 'frontier_guest_reckoning',
        category: 'guest',
        score,
        title: 'Hearth Hospitality',
        summary: `${guestName} is watching how ${s.colonyName} treats outsiders; ${host.name} asks how generously to set the table.`,
        groundingFact: `Visitor present: ${guestName} · ${Math.floor(s.resources.meal)} meals in stock`,
        actor: host,
        secondaryActor: partner,
        choices: [
          makeChoice(
            'formal_feast',
            mealCost > 0 ? 'Set warm guest plates at the hearth table' : 'Spend timber to keep the guest fire bright',
            mealCost > 0
              ? {
                  resources: { meal: mealCost },
                  stressDelta: -8,
                  trustDelta: 12,
                  moodDelta: 6,
                }
              : {
                  resources: { wood: Math.min(8, Math.max(4, Math.floor(s.resources.wood * 0.1))) },
                  stressDelta: -6,
                  trustDelta: 10,
                  moodDelta: 4,
                }
          ),
          makeChoice('trade_stories', 'Share news and trail maps into the evening', {
            stressDelta: -4,
            trustDelta: 6,
            moodDelta: 3,
            restDelta: -7,
          }),
          makeChoice('strict_dues', 'Keep the guest at arm’s length to guard stores', {
            stressDelta: 10,
            trustDelta: -10,
            moodDelta: -2,
          }),
        ],
      });
    }
  }

  // 8. SCAR — Scarred Veteran Counsel (scars, injured body parts, or post-raid recovery)
  if (templateCooldownOk(dir, 'scarred_veteran_counsel', s.day)) {
    const scarred = crew.find(
      (p) =>
        (p.scars && p.scars.length > 0) ||
        p.hp < p.maxHp * 0.85 ||
        Object.values(p.bodyParts ?? {}).some((bp) => bp && bp.status !== 'healthy') ||
        (s.raidsDefeated > 0 && (p.lifeStats?.raidersDowned ?? 0) > 0)
    );
    if (scarred) {
      const partner = findSecondaryFor(crew, scarred);
      const scarCount = scarred.scars?.length ?? 0;
      const woundSeverity = scarred.hp < scarred.maxHp * 0.7 ? 18 : scarCount > 0 ? 16 : 10;
      const score = Math.round(44 + woundSeverity + freshnessBonus(dir, 'scarred_veteran_counsel', s.day));
      const medCost = s.resources.medicine >= 1 ? 1 : 0;
      const scarDesc =
        scarCount > 0
          ? `${scarCount} battle scar${scarCount > 1 ? 's' : ''}`
          : `wounds (${Math.round(scarred.hp)}/${scarred.maxHp} HP)`;
      candidates.push({
        templateId: 'scarred_veteran_counsel',
        category: 'scar',
        score,
        title: 'Scars of the Frontier',
        summary: `${scarred.name} is still feeling ${scarDesc}; the camp looks to see whether recovery or watch duty comes first.`,
        groundingFact: `${scarred.name}: ${scarDesc} · raids survived ${s.raidsDefeated}`,
        actor: scarred,
        secondaryActor: partner,
        choices: [
          makeChoice(
            'grant_convalescence',
            medCost > 0 ? 'Issue medicine for proper recovery shifts' : 'Relieve them from heavy haul duty',
            medCost > 0
              ? {
                  resources: { medicine: medCost },
                  stressDelta: -14,
                  trustDelta: 8,
                  moodDelta: 8,
                }
              : {
                  stressDelta: -10,
                  trustDelta: 6,
                  moodDelta: 5,
                }
          ),
          makeChoice('drill_talk', 'Hold a short evening scar-and-watch drill', {
            stressDelta: -6,
            trustDelta: 10,
            moodDelta: 4,
            restDelta: -8,
          }),
          makeChoice('press_watch', 'Keep them on full perimeter rotation', {
            stressDelta: 16,
            trustDelta: -8,
            moodDelta: -5,
          }),
        ],
      });
    }
  }

  // 9. BOND / TAVERN NIGHT — Hearth Bond Spark (real Wildermyth bond or rapport near camp hearth/shelter)
  if (templateCooldownOk(dir, 'hearth_bond_spark', s.day) && s.day >= 3 && crew.length >= 2) {
    const idx = getColonyIndex(s);
    const hasTavern =
      (idx.structureCounts.tavern_bar ?? 0) > 0 ||
      (idx.structureCounts.hearth_cafe ?? 0) > 0 ||
      (idx.structureCounts.game_hall ?? 0) > 0;
    const hasCampfire = (idx.structureCounts.campfire ?? 0) > 0;
    const hasTable = (idx.structureCounts.table ?? 0) > 0 || (idx.structureCounts.stove ?? 0) > 0;
    const hasShelter = idx.rooms.size > 0;
    if (hasTavern || hasCampfire || hasTable || hasShelter) {
      let bestPair: { a: Pawn; b: Pawn; opinion: number; label: string; hasBond: boolean } | null = null;
      for (let i = 0; i < crew.length; i++) {
        for (let j = i + 1; j < crew.length; j++) {
          const bond = evaluateBondArchetype(s, crew[i], crew[j]);
          const rel = getRelation(s, crew[i].id, crew[j].id);
          const hasPositiveBond =
            bond.archetype !== 'none' && bond.archetype !== 'sworn_rivals' && bond.level >= 1;
          if (!hasPositiveBond && rel.opinion < 12 && rel.sharedEvents < 2) continue;
          if (!bestPair || rel.opinion > bestPair.opinion) {
            bestPair = {
              a: crew[i],
              b: crew[j],
              opinion: rel.opinion,
              label: hasPositiveBond ? bond.label : 'Camp Companions',
              hasBond: hasPositiveBond,
            };
          }
        }
      }
      if (bestPair) {
        const hearthLabel = hasTavern
          ? 'tavern bench'
          : hasTable
            ? 'hearth table'
            : hasCampfire
              ? 'campfire embers'
              : 'shelter doorway';
        const score = Math.round(
          45 +
            (bestPair.hasBond ? 7 : 3) +
            Math.min(8, Math.max(0, Math.floor(bestPair.opinion / 5))) +
            freshnessBonus(dir, 'hearth_bond_spark', s.day)
        );
        const mealCost = s.resources.meal >= 3 ? 1 : 0;
        const woodCost = mealCost === 0 && s.resources.wood >= 6 ? 5 : 0;
        candidates.push({
          templateId: 'hearth_bond_spark',
          category: 'heirloom',
          score,
          title: hasTavern ? 'Tavern Evening Round' : 'Hearthside Bond Spark',
          summary: `${bestPair.a.name} and ${bestPair.b.name} (${bestPair.label}) lingered by the ${hearthLabel} on Day ${s.day}, drawing the crew into late-evening stories.`,
          groundingFact: `${bestPair.label}: ${bestPair.a.name} & ${bestPair.b.name} (opinion ${bestPair.opinion}) at ${hearthLabel}`,
          actor: bestPair.a,
          secondaryActor: bestPair.b,
          choices: [
            makeChoice(
              'generous_rations',
              mealCost > 0
                ? 'Pour a shared hearth round from the larder'
                : woodCost > 0
                  ? 'Throw extra logs on the fire for the night'
                  : 'Keep the evening lantern burning together',
              mealCost > 0
                ? {
                    resources: { meal: mealCost },
                    stressDelta: -12,
                    trustDelta: 12,
                    moodDelta: 7,
                  }
                : woodCost > 0
                  ? {
                      resources: { wood: woodCost },
                      stressDelta: -10,
                      trustDelta: 10,
                      moodDelta: 6,
                    }
                  : {
                      stressDelta: -8,
                      trustDelta: 8,
                      moodDelta: 5,
                    }
            ),
            makeChoice('keep_promise', 'Swap frontier craft notes and plan tomorrow’s shift', {
              stressDelta: -6,
              trustDelta: 8,
              moodDelta: 4,
              restDelta: -5,
            }),
            makeChoice('overtime_edict', 'Send everyone straight to bunks to guard supplies', {
              stressDelta: 10,
              trustDelta: -6,
              moodDelta: -3,
            }),
          ],
        });
      }
    }
  }

  // 10. WEATHER SHIFT — Frontier Weather Turn (rain/eclipse/solar_flare or dusk chill shift on Day 3+)
  if (
    templateCooldownOk(dir, 'frontier_weather_shift', s.day) &&
    s.day >= 3 &&
    (s.weather.type === 'rain' ||
      s.weather.type === 'eclipse' ||
      s.weather.type === 'solar_flare' ||
      (s.day >= 4 && (s.hour >= 17 || s.hour <= 6)))
  ) {
    const scout = crew.slice().sort((a, b) => a.mood - b.mood || a.rest - b.rest)[0];
    const partner = findSecondaryFor(crew, scout);
    const activeTurn = s.weather.type !== 'clear';
    const weatherWord = activeTurn ? s.weather.type.replace(/_/g, ' ') : `${s.season} dusk chill`;
    const score = Math.round(
      45 + (activeTurn ? 10 : 5) + freshnessBonus(dir, 'frontier_weather_shift', s.day)
    );
    const woodCost = s.resources.wood >= 8 ? 6 : 0;
    candidates.push({
      templateId: 'frontier_weather_shift',
      category: 'weather',
      score,
      title: 'Changing Frontier Skies',
      summary: `${scout.name} watched the ${weatherWord} roll across ${s.colonyName} (${ambientTemp}°C) and asked whether to huddle indoors or press the outdoor shift.`,
      groundingFact: `${s.biome} ${s.season} · ${weatherWord} · ${ambientTemp}°C`,
      actor: scout,
      secondaryActor: partner,
      choices: [
        makeChoice(
          'generous_rations',
          woodCost > 0 ? 'Bank a bright shelter fire and brew warm mugs' : 'Bring everyone indoors for dry socks and tea',
          woodCost > 0
            ? {
                resources: { wood: woodCost },
                stressDelta: -10,
                trustDelta: 10,
                moodDelta: 6,
              }
            : {
                stressDelta: -8,
                trustDelta: 8,
                moodDelta: 4,
              }
        ),
        makeChoice('shared_hardship', 'Rotate short watch shifts under the eaves', {
          stressDelta: -4,
          trustDelta: 8,
          moodDelta: 2,
          restDelta: -5,
        }),
        makeChoice('overtime_edict', 'Push through the squall to finish hauling', {
          stressDelta: 12,
          trustDelta: -4,
          moodDelta: -3,
          restDelta: -8,
        }),
      ],
    });
  }

  // 11. WORK / SUPPLY TENSION — Camp Shift Ledger (grounded in fatigue, overtime, or early stock balance)
  if (templateCooldownOk(dir, 'camp_workload_tension', s.day) && s.day >= 4) {
    const strainedPawn = crew
      .slice()
      .sort((a, b) => a.rest - b.rest || a.mood - b.mood)[0];
    const hasTension =
      s.activeEdict === 'overtime' ||
      strainedPawn.rest < 62 ||
      strainedPawn.mood < 66 ||
      s.resources.wood < 60 ||
      s.resources.meal < 10 ||
      crew.some((p) => (p.lifeStats?.structuresBuilt ?? 0) >= 3);
    if (hasTension) {
      const partner = findSecondaryFor(crew, strainedPawn);
      const score = Math.round(
        44 +
          (s.activeEdict === 'overtime' || strainedPawn.rest < 50 ? 11 : 7) +
          freshnessBonus(dir, 'camp_workload_tension', s.day)
      );
      const mealCost = s.resources.meal >= 3 ? 1 : 0;
      candidates.push({
        templateId: 'camp_workload_tension',
        category: 'shortage',
        score,
        title: 'Camp Shift Ledger',
        summary: `${strainedPawn.name} tallied the week's toil (${Math.round(strainedPawn.rest)}% rest, ${Math.floor(s.resources.wood)} wood, ${Math.floor(s.resources.meal)} meals) and asked how hard to push the next stretch.`,
        groundingFact: `Shift pace on Day ${s.day} · ${Math.round(strainedPawn.rest)}% rest · ${Math.floor(s.resources.wood)} wood`,
        actor: strainedPawn,
        secondaryActor: partner,
        choices: [
          makeChoice('shared_hardship', 'Ease evening chores so everyone catches breath', {
            stressDelta: -10,
            trustDelta: 10,
            moodDelta: 6,
          }),
          makeChoice(
            'generous_rations',
            mealCost > 0 ? 'Set out an extra warm supper plate for the crew' : 'Hold a brief morale toast before dusk',
            mealCost > 0
              ? {
                  resources: { meal: mealCost },
                  stressDelta: -8,
                  trustDelta: 8,
                  moodDelta: 7,
                }
              : {
                  stressDelta: -6,
                  trustDelta: 6,
                  moodDelta: 4,
                }
          ),
          makeChoice('overtime_edict', 'Keep the brisk pace to build ahead of winter', {
            stressDelta: 12,
            trustDelta: -6,
            moodDelta: -3,
            restDelta: -8,
          }),
        ],
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.templateId.localeCompare(b.templateId));
  return candidates;
}

function archiveStorylet(dir: StoryletDirectorState, rec: StoryletRecord): void {
  const compact: CompactStoryletHistoryEntry = {
    id: rec.id,
    templateId: rec.templateId,
    category: rec.category,
    seasonKey: rec.seasonKey,
    firedDay: rec.firedDay,
    score: rec.score,
    title: rec.title,
    actorId: rec.actorId,
    status: rec.status === 'resolved' ? 'resolved' : 'expired',
    chosenOptionId: rec.chosenOptionId,
    resolvedDay: rec.resolvedDay,
    outcomeSummary: rec.outcomeSummary,
  };
  dir.history.push(compact);
  if (dir.history.length > MAX_HISTORY_ENTRIES) {
    dir.history.splice(0, dir.history.length - MAX_HISTORY_ENTRIES);
  }
  // Prune old season keys to keep save footprint strictly bounded
  const keys = Object.keys(dir.seasonCount);
  if (keys.length > MAX_SEASON_KEYS) {
    for (const oldKey of keys.slice(0, keys.length - MAX_SEASON_KEYS)) {
      delete dir.seasonCount[oldKey];
    }
  }
}

const lastDaytimeSocialDepthAt = new WeakMap<GameState, number>();

/**
 * Deterministic step called by `stepLiveRuntimeBridge` (coarse cadence).
 * Fires at most 1–2 grounded high-drama storylets per season with strict cooldowns.
 */
export function stepStoryletDirector18(
  s: GameState,
  opts?: { forceEvaluate?: boolean }
): StoryletRecord | null {
  if (!s || s.gameOver || s.victory) return null;
  if (!opts?.forceEvaluate && (s.speed === 0 || hasActiveCombatEmergency(s))) {
    return null;
  }

  // Run a throttled daytime social-depth sweep (max ~2x/day while awake & unpaused)
  // so Core Memories, Wildermyth Bonds, and eyewitness-only Norland secrets/gossip
  // evolve organically during normal play without adding save bloat or frame overhead.
  if (!opts?.forceEvaluate && s.day >= 3) {
    const lastAt = lastDaytimeSocialDepthAt.get(s) ?? -Infinity;
    if (s.gameTime < lastAt || s.gameTime - lastAt >= SECONDS_PER_DAY * 0.35) {
      lastDaytimeSocialDepthAt.set(s, s.gameTime);
      stepSocialDepthTick(s, { dtHours: 1, evaluateStorylets: false });
    }
  }

  const existingDir = peekStoryletDirectorState(s);

  // Expire stale pending storylet so watch/autopilot colonies never wedge forever
  if (existingDir?.activeStorylet && existingDir.activeStorylet.status === 'pending') {
    if (s.day - existingDir.activeStorylet.firedDay >= STORYLET_EXPIRY_DAYS) {
      existingDir.activeStorylet.status = 'expired';
      existingDir.activeStorylet.resolvedDay = s.day;
      existingDir.activeStorylet.outcomeSummary = 'Passed without a formal decision.';
      archiveStorylet(existingDir, existingDir.activeStorylet);
      existingDir.activeStorylet = null;
    } else {
      return null;
    }
  }

  // Enforce strict season cap (1–2 per season) & global cooldown (>= 4 days)
  const seasonKey = getSeasonKey(s);
  const seasonFired = existingDir?.seasonCount[seasonKey] ?? 0;
  if (seasonFired >= MAX_STORYLETS_PER_SEASON) return null;
  if (existingDir && s.day - existingDir.lastGlobalFiredDay < GLOBAL_COOLDOWN_DAYS) return null;

  // Give early landing days (Days 1-2) breathing room unless a weather crisis or forceEvaluate triggers
  if (!opts?.forceEvaluate && s.day < 3 && s.weather.type !== 'cold_snap' && s.weather.type !== 'heatwave') {
    return null;
  }

  const ranked = scoreStoryletCandidates(s);
  const top = ranked[0];
  if (!top || top.score < STORYLET_SCORE_THRESHOLD) return null;

  const dir = existingDir ?? getStoryletDirectorState(s);

  dir.serial += 1;
  const rec: StoryletRecord = {
    id: `storylet_${dir.serial}`,
    templateId: top.templateId,
    category: top.category,
    seasonKey,
    firedDay: s.day,
    firedAt: Math.round(s.gameTime * 10) / 10,
    score: top.score,
    title: top.title,
    summary: top.summary,
    groundingFact: top.groundingFact,
    actorId: top.actor.id,
    actorName: top.actor.name,
    secondaryActorId: top.secondaryActor?.id,
    secondaryActorName: top.secondaryActor?.name,
    choices: top.choices,
    status: 'pending',
  };

  dir.activeStorylet = rec;
  dir.seasonCount[seasonKey] = seasonFired + 1;
  dir.lastFiredDayByTemplate[top.templateId] = s.day;
  dir.lastGlobalFiredDay = s.day;

  announce(s, {
    actor: top.actor,
    other: top.secondaryActor,
    category: 'house',
    title: top.title,
    text: top.summary,
    plan: `storylet_${rec.id}`,
  });

  return rec;
}

/**
 * Resolves a pending storylet choice with real resource, stress, trust, rest, and mood consequences.
 */
export function resolveStoryletChoice(
  s: GameState,
  storyletId: string,
  choiceId: string
): StoryletResolutionResult {
  const dir = peekStoryletDirectorState(s);
  const active = dir?.activeStorylet;
  if (!dir || !active || active.id !== storyletId || active.status !== 'pending') {
    return { ok: false, reason: 'No matching pending storylet.' };
  }

  const choice = active.choices.find((c) => c.id === choiceId);
  if (!choice) {
    return { ok: false, reason: `Unknown choice "${choiceId}".` };
  }

  // Validate affordability before mutating anything (zero negative resources)
  const spent: Partial<Record<StoryletSpendResource, number>> = {};
  if (choice.cost.resources) {
    for (const [k, amt] of Object.entries(choice.cost.resources) as Array<[StoryletSpendResource, number]>) {
      if (amt > 0 && (s.resources[k] ?? 0) < amt) {
        return {
          ok: false,
          reason: `Insufficient ${k.replace('_', ' ')} (need ${amt}, have ${Math.floor(s.resources[k] ?? 0)}).`,
        };
      }
    }
    for (const [k, amt] of Object.entries(choice.cost.resources) as Array<[StoryletSpendResource, number]>) {
      if (amt > 0) {
        s.resources[k] = Math.max(0, (s.resources[k] ?? 0) - amt);
        spent[k] = amt;
      }
    }
  }

  const actor = s.pawns.find((p) => p.id === active.actorId && !p.dead);
  const secondary = active.secondaryActorId
    ? s.pawns.find((p) => p.id === active.secondaryActorId && !p.dead)
    : s.pawns.find((p) => p.faction === 'colony' && !p.dead && p.id !== active.actorId);

  if (actor) {
    if (choice.cost.restDelta) {
      actor.rest = Math.max(0, Math.min(100, actor.rest + choice.cost.restDelta));
    }
    // Honest stress-to-mood & memory consequence (syncs CK3 actor.psych.stress + legacy field)
    if (actor.psych) {
      actor.psych.stress = Math.max(0, Math.min(400, Math.round(actor.psych.stress + choice.cost.stressDelta)));
      actor.psych.stressLevel = getStressLevel(actor.psych.stress);
    }
    const pawnExt = actor as Pawn & { stress?: number };
    if (typeof pawnExt.stress === 'number') {
      pawnExt.stress = Math.max(0, Math.min(400, pawnExt.stress + choice.cost.stressDelta));
    }
    const netMood = choice.cost.moodDelta + (choice.cost.stressDelta >= 12 ? -3 : choice.cost.stressDelta <= -10 ? 2 : 0);
    if (netMood !== 0) {
      addThought(
        actor,
        `storylet_${active.templateId}`,
        `${active.title}: ${choice.label}`,
        Math.max(-10, Math.min(10, netMood)),
        HOUR_SEC * 18,
        s.gameTime
      );
    }
    addPawnMemory(s, actor, {
      kind: choice.cost.trustDelta >= 0 ? 'feast' : 'betrayal',
      eventId: `${active.id}_${choice.id}`,
      otherId: secondary?.id,
      otherName: secondary?.name,
      place: s.colonyName,
      moodDelta: netMood,
      summary: `${active.title}: ${choice.label} (${choice.tradeoff}).`,
    });
  }

  if (actor && secondary && choice.cost.trustDelta !== 0) {
    adjustRelation(s, actor.id, secondary.id, choice.cost.trustDelta, true);
  }

  active.status = 'resolved';
  active.chosenOptionId = choice.id;
  active.resolvedDay = s.day;
  active.outcomeSummary = `${choice.label} (${choice.tradeoff})`;
  archiveStorylet(dir, active);
  dir.activeStorylet = null;

  if (actor) {
    announce(s, {
      actor,
      other: secondary,
      category: 'house',
      title: `${active.title} Resolved`,
      text: `${actor.name}: ${choice.label} (${choice.tradeoff}).`,
      plan: `storylet_res_${active.id}`,
    });
  }

  return {
    ok: true,
    storylet: active,
    chosen: choice,
    stressApplied: choice.cost.stressDelta,
    trustApplied: choice.cost.trustDelta,
    resourcesSpent: spent,
  };
}

/** Pure read-only summary for liveRuntimeBridge snapshot / UI. */
export function getStoryletDirectorSummary(s: GameState): StoryletDirectorSummary {
  const dir = peekStoryletDirectorState(s);
  const seasonKey = getSeasonKey(s);
  const last = dir?.history.length ? dir.history[dir.history.length - 1] : null;
  return {
    activeStorylet: dir?.activeStorylet ?? null,
    seasonKey,
    seasonFiredCount: dir?.seasonCount[seasonKey] ?? 0,
    seasonCap: MAX_STORYLETS_PER_SEASON,
    resolvedCount: dir?.history.filter((h) => h.status === 'resolved').length ?? 0,
    lastOutcome: last?.outcomeSummary ?? null,
  };
}
