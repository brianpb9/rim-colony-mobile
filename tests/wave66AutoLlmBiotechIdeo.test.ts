import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_LEADER_VOTE_KEYS,
  LEADER_ATOMIZE_WASTEPACKS_MIN_DAY,
  LEADER_GESTATE_COMBAT_MECH_MIN_DAY,
  LEADER_HOST_IDEOLOGY_RITUAL_MIN_DAY,
  LEADER_IDEO_RITUAL_TEA_BREW_MEAL_COST,
  LEADER_IDEO_RITUAL_TEA_BREW_SILVER_COST,
  WAVE66_COMPACT_MAX_BYTES,
  adviserContext,
  applyCivDirectives,
  attachWave31AdviserState,
  attachWave33EmergentState,
  attachWave35FederationState,
  attachWave38AnomalyOdysseyState,
  attachWave38OrbitalState,
  attachWave40HelperMechs,
  attachWave41StrategicSiegeState,
  briefFor,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCivDirectives,
  parseLeaderDirectives,
  requestCouncilAdvice,
} from '../src/game/ai/adviser';
import { activateAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { queueWeapon } from '../src/game/ai/weaponOrders';
import {
  AUTO_ATOMIZER_MIN_SURPLUS_W,
  AUTO_BIOTECH_IDEO_MIN_DAY,
  AUTO_BIOTECH_MECH_MIN_DAY,
  AUTO_COMBAT_MECH_MIN_COMPONENTS,
  AUTO_COMBAT_MECH_MIN_STEEL,
  AUTO_IDEO_CARE_MIN_DAY,
  AUTO_IDEO_MOOD_TRIGGER,
  AUTO_IDEO_RELIC_MIN_SILVER,
  AUTO_IDEO_RELIC_MIN_SQUAD,
  AUTO_IDEO_RITUAL_MIN_MEALS,
  AUTO_IDEO_RITUAL_MIN_SILVER,
  AUTO_IDEO_RITUAL_MIN_WOOD,
  AUTO_IDEO_RITUAL_TEA_BREW_MEAL_COST,
  AUTO_IDEO_RITUAL_TEA_BREW_SILVER_COST,
  AUTO_POLLUTION_TRIGGER_PCT,
  AUTO_WASTEPACK_UNFROZEN_TRIGGER,
  AUTO_WAVE66_COMPACT_MAX_BYTES,
  releaseIndustry,
  setIndustryPaused,
  stepAutoIndustry,
  stepAutopilotBiotechAndIdeologyCare,
} from '../src/game/autoIndustry';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  awakenVoidMonolith,
  buildContainmentCell,
  captureAnomalyEntity,
  createInitialAnomalyOdysseyState,
  installOrUpgradeGravshipModule,
  refuelGravship,
} from '../src/game/systems/anomalyOdysseyFrontier';
import {
  buildCommsStructure,
  createInitialCommsOrbitalPodsState,
  generateOrbitalTradeShip,
} from '../src/game/systems/commsOrbitalPods';
import {
  buildForbiddenInvention,
  createInitialEmergentSandboxState,
  registerExiledLeader,
  stepExiledNemeses,
} from '../src/game/systems/emergentSandboxEvents';
import { spawnWildHorses } from '../src/game/systems/frontierTransport';
import { createInitialGovernmentState } from '../src/game/systems/governmentCivilWar';
import {
  LIVING_TOWN_MEMOIRS_SAVE_VERSION,
  createLivingTownMemoirsState,
  createTownFestivalSupplyPool,
  hostTownFestival,
  serializeLivingTownMemoirs,
} from '../src/game/systems/livingTownMemoirs';
import { adoptCompanionPet, createMayorPetsCivState } from '../src/game/systems/mayorPetsAndCivDrive';
import { addFederationMember, createInitialFederationState } from '../src/game/systems/multiColonyFederation';
import { createInitialNorlandCourtCombatState, issueStewardMandate } from '../src/game/systems/norlandCourtCombat';
import {
  OFFWORLD_MIGRATION_SAVE_VERSION,
  createColonySupplyPool,
  createOffworldMigrationState,
  foundDaughterColony,
  serializeOffworldMigration,
} from '../src/game/systems/offworldMigration';
import {
  createAgriTamingCaravanState,
  registerCropPlot,
  serializeAgriTamingForSave,
  triggerClimateHazard,
  triggerCropBlight,
} from '../src/game/systems/rimworldAgriTamingCaravans';
import {
  ATOMIZER_POWER_W,
  BIOTECH_XENOGENETICS_SAVE_VERSION,
  COMBAT_MECH_CATALOG,
  SUBCORE_TIER_CATALOG,
  assembleXenogerm,
  assignMechanitor,
  computeMechanitorBandwidth,
  configureWastepackFreezer,
  createBiotechXenogeneticsState,
  deserializeBiotechXenogeneticsFromSave,
  extractColonistGene,
  gestateCombatMech,
  installBandNode,
  registerBiotechColonist,
  serializeBiotechXenogeneticsForSave,
  stepBiotechXenogeneticsDaily,
  type RimworldBiotechXenogeneticsState,
} from '../src/game/systems/rimworldBiotechXenogenetics';
import {
  IDEOLOGY_SAVE_VERSION,
  RITUAL_CATALOG,
  SACRED_RELIC_CATALOG,
  advanceRelicInvestigation,
  assignMoralGuide,
  configureAltarSanctuary,
  createIdeologyPreceptsState,
  deserializeIdeologyPreceptsFromSave,
  enshrineSacredRelic,
  getRitualCooldownRemainingDays,
  recoverSacredRelic,
  registerIdeologyColonist,
  serializeIdeologyPreceptsForSave,
  type IdeologyRitualId,
  type RimworldIdeologyPreceptsState,
  type SacredRelicId,
} from '../src/game/systems/rimworldIdeologyPrecepts';
import {
  createMechanoidClustersState,
  serializeMechanoidClustersForSave,
  spawnMechanoidCluster,
} from '../src/game/systems/rimworldMechanoidClusters';
import {
  createRimworldMedicalQualityState,
  serializeMedicalQualityForSave,
  triggerDiseaseOutbreak,
} from '../src/game/systems/rimworldMedicalQuality';
import {
  createRimworldMoodMentalState,
  registerColonyRoom,
  serializeMoodMentalForSave,
} from '../src/game/systems/rimworldMoodMental';
import {
  createRimworldRoyaltyPsycastsState,
  registerRoyaltyColonist,
  serializeRoyaltyPsycastsForSave,
} from '../src/game/systems/rimworldRoyaltyPsycasts';
import {
  RIVAL_GEOPOLITICS_SAVE_VERSION,
  createRivalGeopoliticsState,
  serializeRivalGeopolitics,
} from '../src/game/systems/rivalGeopolitics';
import {
  createInitialStrategicSiegeState,
  launchStrategicRaid,
} from '../src/game/systems/strategicSiegeAi';
import type { GameState, Pawn, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import { awardFrontierRelic, generateArtisanContract, stepRegionalMarketCycle } from '../src/game/world/livingWorld';

type Wave66ExpandedState = GameState & {
  livingExpansion?: Record<string, unknown>;
};

const RAW_SNAKE_CASE_RE = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;

function utf8Bytes(obj: unknown): number {
  return new TextEncoder().encode(typeof obj === 'string' ? obj : JSON.stringify(obj)).length;
}

function make32CharColId(tag: string, index: number): string {
  const raw = `col-${tag}-${String(index).padStart(2, '0')}-abcdef0123456789abcdef`;
  return raw.slice(0, 32);
}

function placeStructure(s: GameState, x: number, y: number, type: Structure['type']): void {
  const row = s.tiles[y];
  if (!row || !row[x]) return;
  const spec = STRUCTURES[type];
  row[x].terrain = 'soil';
  row[x].natural = 'none';
  row[x].naturalHp = 0;
  row[x].blueprint = null;
  row[x].designation = 'none';
  row[x].fire = 0;
  row[x].structure = {
    type,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    ...(type === 'wood_generator' || type === 'chemfuel_generator' ? { fuelLevel: 1 } : {}),
  };
}

function clearArea(s: GameState, cx: number, cy: number, radius = 14): void {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const tx = cx + dx;
      const ty = cy + dy;
      const t = s.tiles[ty]?.[tx];
      if (!t || tx < 2 || ty < 2 || tx >= s.width - 2 || ty >= s.height - 2) continue;
      if (t.terrain === 'water' || t.terrain === 'rich_soil') {
        t.terrain = 'soil';
      }
      t.natural = 'none';
      t.naturalHp = 0;
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.zone = 'none';
      t.zonePolicy = undefined;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.fire = 0;
    }
  }
}

function seedBiotechOnState(
  s: Wave66ExpandedState,
  bio: RimworldBiotechXenogeneticsState,
  format: 'compact_obj' | 'wrapped_obj' | 'string' | 'full_obj' = 'compact_obj',
  bridgeMeta?: { ld?: number; hd?: number },
): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  const serialized = serializeBiotechXenogeneticsForSave(bio);
  if (format === 'string') {
    s.livingExpansion.biotechXeno = serialized;
  } else if (format === 'wrapped_obj') {
    const wrapped: Record<string, unknown> = {
      v: BIOTECH_XENOGENETICS_SAVE_VERSION,
      d: Math.max(1, Math.floor(bio.day)),
      p: JSON.parse(serialized),
    };
    if (bridgeMeta?.ld !== undefined) wrapped.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) wrapped.hd = bridgeMeta.hd;
    s.livingExpansion.biotechXeno = wrapped;
  } else if (format === 'full_obj') {
    s.livingExpansion.biotechXeno = bio;
  } else {
    const compact = JSON.parse(serialized) as Record<string, unknown>;
    if (bridgeMeta?.ld !== undefined) compact.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) compact.hd = bridgeMeta.hd;
    s.livingExpansion.biotechXeno = compact;
  }
}

function readBiotechFromState(s: Wave66ExpandedState): RimworldBiotechXenogeneticsState {
  const raw = s.livingExpansion?.biotechXeno;
  if (!raw) return createBiotechXenogeneticsState({ seed: 6601, day: s.day });
  if (typeof raw === 'object' && !Array.isArray(raw) && 'p' in (raw as Record<string, unknown>)) {
    return deserializeBiotechXenogeneticsFromSave((raw as Record<string, unknown>).p);
  }
  return deserializeBiotechXenogeneticsFromSave(raw);
}

function seedIdeoOnState(
  s: Wave66ExpandedState,
  ideo: RimworldIdeologyPreceptsState,
  format: 'compact_obj' | 'wrapped_obj' | 'string' | 'full_obj' = 'compact_obj',
  bridgeMeta?: { ld?: number; hd?: number },
): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  const serialized = serializeIdeologyPreceptsForSave(ideo);
  if (format === 'string') {
    s.livingExpansion.ideologyPrecepts = serialized;
  } else if (format === 'wrapped_obj') {
    const wrapped: Record<string, unknown> = {
      v: IDEOLOGY_SAVE_VERSION,
      d: Math.max(1, Math.floor(ideo.day)),
      p: JSON.parse(serialized),
    };
    if (bridgeMeta?.ld !== undefined) wrapped.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) wrapped.hd = bridgeMeta.hd;
    s.livingExpansion.ideologyPrecepts = wrapped;
  } else if (format === 'full_obj') {
    s.livingExpansion.ideologyPrecepts = ideo;
  } else {
    const compact = JSON.parse(serialized) as Record<string, unknown>;
    if (bridgeMeta?.ld !== undefined) compact.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) compact.hd = bridgeMeta.hd;
    s.livingExpansion.ideologyPrecepts = compact;
  }
}

function readIdeoFromState(s: Wave66ExpandedState): RimworldIdeologyPreceptsState {
  const raw = s.livingExpansion?.ideologyPrecepts;
  if (!raw) return createIdeologyPreceptsState({ seed: 6602, day: s.day });
  if (typeof raw === 'object' && !Array.isArray(raw) && 'p' in (raw as Record<string, unknown>)) {
    return deserializeIdeologyPreceptsFromSave((raw as Record<string, unknown>).p);
  }
  return deserializeIdeologyPreceptsFromSave(raw);
}

function makeWave66Colony(
  seed: number,
  opts?: {
    day?: number;
    adults?: number;
    steel?: number;
    component?: number;
    silver?: number;
    meal?: number;
    wood?: number;
    mood?: number;
    powered?: boolean;
    highPower?: boolean;
    armed?: boolean;
    autopilot?: boolean;
    workTargets?: boolean;
  },
): Wave66ExpandedState {
  const s = runWithClock({ rng: seed, sequence: 166000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave66 Bastion ${seed}`,
      'temperate',
      'classic',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed,
    ),
  ) as Wave66ExpandedState;
  const lx = s.landing?.x ?? Math.floor(s.width / 2);
  const ly = s.landing?.y ?? Math.floor(s.height / 2);
  clearArea(s, lx, ly, 12);

  s.day = opts?.day ?? 14;
  s.timeOfDay = 0.48;
  s.gameTime = 900 + s.day * 40;
  s.weather = { type: 'clear', label: 'Clear', until: s.gameTime + 600, intensity: 0 };
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.defense = null;

  s.resources.wood = opts?.wood ?? 120;
  s.resources.steel = opts?.steel ?? 240;
  s.resources.stone = 100;
  s.resources.raw_food = 50;
  s.resources.meal = opts?.meal ?? 36;
  s.resources.medicine = 10;
  s.resources.silver = opts?.silver ?? 280;
  s.resources.component = opts?.component ?? 12;
  s.resources.chemfuel = 20;

  if (opts?.powered !== false) {
    placeStructure(s, lx + 4, ly, opts?.highPower ? 'geothermal_generator' : 'wood_generator');
    if (opts?.highPower) {
      placeStructure(s, lx + 5, ly, 'vanometric_cell');
    }
  }
  placeStructure(s, lx - 3, ly, 'campfire');
  placeStructure(s, lx - 2, ly - 2, 'bed');
  placeStructure(s, lx - 1, ly - 2, 'bed');
  placeStructure(s, lx, ly - 2, 'bed');

  if (opts?.workTargets) {
    const tChop = s.tiles[ly + 4]?.[lx - 4];
    if (tChop) {
      tChop.natural = 'tree';
      tChop.naturalHp = 50;
      tChop.designation = 'chop';
    }
    const tMine = s.tiles[ly + 4]?.[lx + 4];
    if (tMine) {
      tMine.natural = 'steel_ore';
      tMine.naturalHp = 60;
      tMine.designation = 'mine';
    }
  }

  const targetAdults = opts?.adults ?? 4;
  const crew = s.pawns.filter(p => p.faction === 'colony' && !p.dead).slice(0, targetAdults);
  while (crew.length < targetAdults) {
    const idx = crew.length;
    const used = new Set(crew.map(p => p.name));
    crew.push(
      runWithClock({ rng: seed + idx * 17, sequence: 166500 + idx, remainder: 0 }, () =>
        createColonist(
          lx + ((idx % 3) - 1),
          ly + 2 + Math.floor(idx / 3),
          idx,
          opts?.armed === false ? 'fists' : idx % 2 === 0 ? 'rifle' : 'smg',
          used,
        ),
      ),
    );
  }
  s.pawns = crew;

  const desiredMood = opts?.mood ?? 72;
  s.pawns.forEach((p, idx) => {
    p.id = make32CharColId(`w66s${seed % 97}`, idx + 1);
    p.name = ['Aurelia', 'Bramwell', 'Caelia', 'Dorian', 'Evelina', 'Fenris', 'Gideon', 'Helena', 'Ivor', 'Juno'][idx] ?? `Settler ${idx + 1}`;
    p.faction = 'colony';
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.isYouth = false;
    p.age = 26 + idx;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 85;
    p.rest = 88;
    p.joy = 78;
    p.mood = desiredMood;
    p.thoughts = [];
    p.mentalBreakUntil = 0;
    p.gearLocked = false;
    p.job = { type: 'idle', label: 'Idle' };
    p.weapon = opts?.armed === false ? 'fists' : idx % 2 === 0 ? 'rifle' : 'smg';
    p.hasArmor = opts?.armed !== false;
    p.skills.shooting = 8 + (idx % 3);
    p.skills.melee = 7 + (idx % 2);
    p.skills.intellectual = 9 + (idx === 0 ? 4 : idx % 3);
    p.skills.construction = 8 + (idx % 2);
    p.skills.mining = 8;
    p.skills.growing = 8;
    p.skills.medical = 8;
    p.origin = {
      version: 1,
      profession: 'Frontier Engineer',
      ambition: 'Build a thriving colony',
      limitation: 'Cautious around mechanoids',
      reason: 'Sworn settler',
      socialSkill: idx === 0 ? 14 : 9 + (idx % 3),
    };
    p.roles = {
      builder: true,
      cook: true,
      grower: true,
      hauler: true,
      miner: true,
      doctor: idx === 0,
      researcher: true,
    };
    p.priorities = {
      builder: 1,
      cook: 2,
      grower: 2,
      miner: 2,
      researcher: 2,
      doctor: idx === 0 ? 1 : 2,
      hauler: 2,
    };
    p.x = lx + (idx % 4) - 1;
    p.y = ly + 1 + Math.floor(idx / 4);
  });

  markGridDirty(s);

  if (opts?.autopilot !== false) {
    startHandsFree(s);
    activateAutopilot(s);
    if (s.autonomy) {
      s.autonomy.policy.overrides.table = 'delegate';
      s.autonomy.policy.radius = 16;
      s.autonomy.policy.reserve = 20;
    }
    setIndustryPaused(s, false);
    releaseIndustry(s);
  }

  return s;
}

function makeRichRelicCluesState(
  s: Wave66ExpandedState,
  opts?: {
    day?: number;
    relicId?: SacredRelicId;
    clues?: number;
    withAltar?: boolean;
    withDissenter?: boolean;
    dissenterCertainty?: number;
    teaBrew?: number;
    enshrined?: boolean;
  },
): RimworldIdeologyPreceptsState {
  const day = opts?.day ?? s.day;
  const targetRelic = opts?.relicId ?? 'solar_chalice';
  const colonists = s.pawns.map((p, idx) => ({
    id: p.id,
    name: p.name,
    ...(opts?.withDissenter && idx === s.pawns.length - 1
      ? {
          creedId: 'creed_outsider_nomads',
          creedName: 'Nomad Way',
          certaintyPct: opts.dissenterCertainty ?? 28,
        }
      : { certaintyPct: 82 }),
  }));
  let ideo = createIdeologyPreceptsState({
    seed: 6604,
    day,
    creedId: 'creed_frontier_dawn',
    creedName: 'Frontier Dawn',
    memes: ['collectivist', 'high_life'],
    altar: {
      hasAltar: opts?.withAltar !== false,
      hasIdeogram: false,
      roomTier: 'very_impressive',
      reliquarySlots: 3,
    },
    festivalStockpile: {
      meals: 0,
      wood: 0,
      silver: 0,
      teaBrew: opts?.teaBrew ?? 0,
    },
    colonists,
    moralGuideId: s.pawns[0].id,
  });

  const cluesCount = opts?.clues ?? 0;
  const sources = ['completed_quest', 'ancient_vault', 'raid_intel'] as const;
  for (let i = 0; i < cluesCount; i++) {
    ideo = advanceRelicInvestigation(ideo, {
      relicId: targetRelic,
      source: sources[i % sources.length],
      sourceRefId: `clue-ref-${targetRelic}-${i + 1}`,
      evidenceVerified: true,
    }).state;
  }

  if (opts?.enshrined && cluesCount >= 3) {
    ideo = recoverSacredRelic(ideo, {
      relicId: targetRelic,
      expeditionPower: 95,
      availableResources: { silver: 200, meals: 20 },
      autoEnshrine: true,
    }).state;
  }

  return ideo;
}

export async function runWave66AutoLlmBiotechIdeoTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const assert = (cond: unknown, msg: string): void => {
    if (!cond) {
      throw new Error(`Wave 66 Auto/LLM Biotech & Ideology assertion failed: ${msg}`);
    }
    assertions += 1;
  };

  // =========================================================================
  // 1. Static Source Invariants (0 bridge imports, 0 non-seeded RNG, Leader keys)
  // =========================================================================
  const repoRoot = process.cwd();
  const autoSrc = fs.readFileSync(path.join(repoRoot, 'src/game/autoIndustry.ts'), 'utf8');
  const advSrc = fs.readFileSync(path.join(repoRoot, 'src/game/ai/adviser.ts'), 'utf8');
  const testSrc = fs.readFileSync(path.join(repoRoot, 'tests/wave66AutoLlmBiotechIdeo.test.ts'), 'utf8');

  assert(!/from\s+['"][^'"]*liveRuntimeBridge['"]/.test(autoSrc), 'autoIndustry.ts has ZERO liveRuntimeBridge imports');
  assert(!/from\s+['"][^'"]*liveRuntimeBridge['"]/.test(advSrc), 'adviser.ts has ZERO liveRuntimeBridge imports');
  assert(!/from\s+['"][^'"]*liveRuntimeBridge['"]/.test(testSrc), 'wave66AutoLlmBiotechIdeo.test.ts has ZERO liveRuntimeBridge imports');

  const autoW66Slice = autoSrc.slice(autoSrc.indexOf('WAVE 66 TRACK 3'));
  const advW66HelperSlice = advSrc.slice(
    advSrc.indexOf('function isValidCombatMechTypeId'),
    advSrc.indexOf('function buildWave41TacticalSnapshotReadOnly'),
  );
  const advW66DirSlice = advSrc.slice(
    advSrc.indexOf('// Wave 66A: Leader-only gestate_combat_mech'),
    advSrc.indexOf('function weighCivDirectives'),
  );
  const randPattern = new RegExp('Math\\.' + 'random');
  assert(!randPattern.test(autoW66Slice), 'autoIndustry.ts Wave 66 section has ZERO non-seeded RNG');
  assert(!randPattern.test(advW66HelperSlice), 'adviser.ts Wave 66 helper/telemetry section has ZERO non-seeded RNG');
  assert(!randPattern.test(advW66DirSlice), 'adviser.ts Wave 66 directives section has ZERO non-seeded RNG');
  assert(!randPattern.test(testSrc), 'wave66AutoLlmBiotechIdeo.test.ts has ZERO non-seeded RNG');

  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('gestate_combat_mech') &&
      ALLOWED_LEADER_VOTE_KEYS.has('atomize_toxic_wastepacks') &&
      ALLOWED_LEADER_VOTE_KEYS.has('host_ideology_ritual'),
    'ALLOWED_LEADER_VOTE_KEYS includes all 3 Wave 66 Leader-only directive keys',
  );
  assert(
    AUTO_BIOTECH_IDEO_MIN_DAY === 10 &&
      AUTO_BIOTECH_MECH_MIN_DAY === 12 &&
      AUTO_IDEO_CARE_MIN_DAY === 12 &&
      AUTO_WASTEPACK_UNFROZEN_TRIGGER === 3 &&
      AUTO_POLLUTION_TRIGGER_PCT === 15 &&
      AUTO_ATOMIZER_MIN_SURPLUS_W === 800 &&
      AUTO_COMBAT_MECH_MIN_STEEL === 90 &&
      AUTO_COMBAT_MECH_MIN_COMPONENTS === 4 &&
      AUTO_IDEO_MOOD_TRIGGER === 62 &&
      AUTO_IDEO_RITUAL_MIN_MEALS === 18 &&
      AUTO_IDEO_RITUAL_MIN_WOOD === 35 &&
      AUTO_IDEO_RITUAL_MIN_SILVER === 45 &&
      AUTO_IDEO_RELIC_MIN_SQUAD === 3 &&
      AUTO_IDEO_RELIC_MIN_SILVER === 100 &&
      AUTO_WAVE66_COMPACT_MAX_BYTES === 850 &&
      WAVE66_COMPACT_MAX_BYTES === 850 &&
      LEADER_GESTATE_COMBAT_MECH_MIN_DAY === 10 &&
      LEADER_ATOMIZE_WASTEPACKS_MIN_DAY === 10 &&
      LEADER_HOST_IDEOLOGY_RITUAL_MIN_DAY === 10,
    'Exported Wave 66 thresholds and compact 850 B budgets match specification',
  );

  // parseLeaderDirectives strict validation & safe ignore of invalid / secret-leaking payloads
  const parsedValid = parseLeaderDirectives(
    {
      gestate_combat_mech: { mechType: 'scorcher', mechanitorName: 'Aurelia', mechName: 'Pyro One' },
      atomize_toxic_wastepacks: { count: 4, bagPollution: true },
      host_ideology_ritual: { ritualId: 'conversion_ceremony', targetDissenterName: 'Dorian' },
    },
    'sk-secret-token-999999',
  );
  assert(
    parsedValid &&
      typeof parsedValid.gestate_combat_mech === 'object' &&
      parsedValid.gestate_combat_mech.mechType === 'scorcher' &&
      parsedValid.gestate_combat_mech.mechName === 'Pyro One' &&
      typeof parsedValid.atomize_toxic_wastepacks === 'object' &&
      parsedValid.atomize_toxic_wastepacks.count === 4 &&
      parsedValid.atomize_toxic_wastepacks.bagPollution === true &&
      typeof parsedValid.host_ideology_ritual === 'object' &&
      parsedValid.host_ideology_ritual.ritualId === 'conversion_ceremony',
    'parseLeaderDirectives parses all 3 structured Wave 66 Leader directives cleanly',
  );
  const parsedShorthand = parseLeaderDirectives({
    gestate_combat_mech: 'tunneler',
    atomize_toxic_wastepacks: 3,
    host_ideology_ritual: 'duel_gladiator',
  });
  assert(
    parsedShorthand?.gestate_combat_mech === 'tunneler' &&
      parsedShorthand?.atomize_toxic_wastepacks === 3 &&
      parsedShorthand?.host_ideology_ritual === 'duel_gladiator',
    'parseLeaderDirectives parses shorthand Wave 66 directive variants cleanly',
  );
  const parsedInvalid = parseLeaderDirectives(
    {
      gestate_combat_mech: { mechType: 'not_a_mech', extraHack: 1 },
      atomize_toxic_wastepacks: -5,
      host_ideology_ritual: { ritualId: 'lantern_festival', targetDissenterName: 'sk-secret-token-999999' },
    },
    'sk-secret-token-999999',
  );
  assert(parsedInvalid === undefined, 'parseLeaderDirectives safely ignores invalid & secret-leaking payloads');

  // =========================================================================
  // 2. Autopilot Day 1-9 Strict Isolation & Shields
  // =========================================================================
  for (const earlyDay of [1, 5, 9]) {
    const st = makeWave66Colony(660100 + earlyDay, { day: earlyDay, mood: 45, steel: 300, component: 12, silver: 300, meal: 30, wood: 100 });
    let bio = createBiotechXenogeneticsState({
      seed: 6601,
      day: earlyDay,
      stockpile: { steel: 300, components: 12, mechlinks: 1, basicSubcores: 2 },
    });
    bio.wastepacksStored = 6;
    bio.tilePollutionPct = 24;
    seedBiotechOnState(st, bio, 'compact_obj', { ld: earlyDay });
    seedIdeoOnState(st, makeRichRelicCluesState(st, { day: earlyDay, clues: 3, withDissenter: true }), 'compact_obj', { ld: earlyDay });
    const bioSnapBefore = JSON.stringify(st.livingExpansion?.biotechXeno);
    const ideoSnapBefore = JSON.stringify(st.livingExpansion?.ideologyPrecepts);
    const steelBefore = st.resources.steel;
    const silverBefore = st.resources.silver;

    const rDirect = stepAutopilotBiotechAndIdeologyCare(st);
    assert(!rDirect.acted && rDirect.reason === 'day_gate', `Day ${earlyDay} direct call strictly gated (got ${rDirect.reason})`);
    runWithClock(st, () => stepAutoIndustry(st));
    assert(
      JSON.stringify(st.livingExpansion?.biotechXeno) === bioSnapBefore &&
        JSON.stringify(st.livingExpansion?.ideologyPrecepts) === ideoSnapBefore &&
        st.resources.steel === steelBefore &&
        st.resources.silver === silverBefore,
      `Day ${earlyDay} stepAutoIndustry leaves Biotech/Ideology & reserves 100% untouched`,
    );
  }

  // Suite 61 care.active shield, Autopilot pause, weaponQueue shield, active raid, active fire, pending modal, game ended
  const shieldSt = makeWave66Colony(660110, { day: 14, mood: 50 });
  const shieldBio = createBiotechXenogeneticsState({ seed: 6610, day: 14, stockpile: { mechlinks: 1 } });
  shieldBio.wastepacksStored = 5;
  seedBiotechOnState(shieldSt, shieldBio);

  shieldSt.care = { active: true, reason: 'Suite 61 emergency care' } as unknown as GameState['care'];
  assert(stepAutopilotBiotechAndIdeologyCare(shieldSt).reason === 'care_active', 'Suite 61 care.active shield blocks Wave 66 autopilot');
  shieldSt.care = undefined;

  setIndustryPaused(shieldSt, true);
  assert(stepAutopilotBiotechAndIdeologyCare(shieldSt).reason === 'not_permitted', 'Paused autoIndustry blocks Wave 66 autopilot');
  setIndustryPaused(shieldSt, false);

  shieldSt.pendingEvent = { id: 'ev-test', title: 'Test', text: 'Hold', options: [] } as unknown as GameState['pendingEvent'];
  assert(stepAutopilotBiotechAndIdeologyCare(shieldSt).reason === 'pending_modal', 'Pending modal blocks Wave 66 autopilot');
  shieldSt.pendingEvent = null;

  shieldSt.defense = { active: true, rallyX: 10, rallyY: 10, startedAt: shieldSt.gameTime } as unknown as GameState['defense'];
  assert(stepAutopilotBiotechAndIdeologyCare(shieldSt).reason === 'active_raid', 'Active raid shield blocks Wave 66 autopilot');
  shieldSt.defense = null;

  const lxShield = shieldSt.landing?.x ?? 20;
  const lyShield = shieldSt.landing?.y ?? 20;
  shieldSt.tiles[lyShield][lxShield + 2].fire = 1.0;
  markGridDirty(shieldSt);
  assert(stepAutopilotBiotechAndIdeologyCare(shieldSt).reason === 'active_fire', 'Active fire shield blocks Wave 66 autopilot');
  shieldSt.tiles[lyShield][lxShield + 2].fire = 0;
  markGridDirty(shieldSt);

  placeStructure(shieldSt, lxShield - 1, lyShield + 2, 'table');
  markGridDirty(shieldSt);
  const queuedBow = queueWeapon(shieldSt, 'bow');
  assert(Boolean(queuedBow), 'Real bow order queued onto weaponQueue');
  assert(stepAutopilotBiotechAndIdeologyCare(shieldSt).reason === 'weapon_queue_shield', 'Suite 106/110 weaponQueue shield blocks Wave 66 autopilot');
  shieldSt.weaponOrders = undefined;

  shieldSt.gameOver = true;
  assert(stepAutopilotBiotechAndIdeologyCare(shieldSt).reason === 'game_ended', 'Ended game blocks Wave 66 autopilot');
  shieldSt.gameOver = false;

  const emptySt = makeWave66Colony(660111, { day: 14 });
  assert(stepAutopilotBiotechAndIdeologyCare(emptySt).reason === 'no_biotech_ideo_state', 'No Biotech/Ideology state is a clean no-op');

  // =========================================================================
  // 3. Autopilot Priority 1 (Day 10+): Wastepack Atomization (Zero Freebies)
  // =========================================================================
  // 3A. Frozen wastepacks & <3 unfrozen do NOT trigger atomizer
  const frozenSt = makeWave66Colony(660120, { day: 10, powered: true });
  let frozenBio = createBiotechXenogeneticsState({ seed: 6620, day: 10 });
  frozenBio.wastepacksStored = 6;
  frozenBio = configureWastepackFreezer(frozenBio, { freezerPowered: true, freezerTempC: -10, freezerCapacity: 10 });
  seedBiotechOnState(frozenSt, frozenBio);
  assert(!stepAutopilotBiotechAndIdeologyCare(frozenSt).acted, 'Frozen wastepacks (0 unfrozen, 0% pollution) do NOT trigger Atomizer');

  let twoUnfrozenBio = createBiotechXenogeneticsState({ seed: 6621, day: 10 });
  twoUnfrozenBio.wastepacksStored = 2;
  seedBiotechOnState(frozenSt, twoUnfrozenBio);
  assert(!stepAutopilotBiotechAndIdeologyCare(frozenSt).acted, 'Only 2 unfrozen wastepacks (<3 threshold) do NOT trigger Atomizer');

  // 3B. Unpowered (< 800W surplus) strictly blocks Atomizer (zero freebies!)
  const unpowSt = makeWave66Colony(660121, { day: 10, powered: false });
  const unpowBio = createBiotechXenogeneticsState({ seed: 6622, day: 10 });
  unpowBio.wastepacksStored = 5;
  seedBiotechOnState(unpowSt, unpowBio);
  const rUnpow = stepAutopilotBiotechAndIdeologyCare(unpowSt);
  assert(
    !rUnpow.acted && rUnpow.reason === 'insufficient_power' && readBiotechFromState(unpowSt).wastepacksStored === 5,
    'Unpowered colony (<800W surplus) blocks Atomizer with zero freebies',
  );

  // 3C. Powered (>= 800W surplus) on Day 10 atomizes unfrozen wastepacks cleanly!
  const atomSt = makeWave66Colony(660122, { day: 10, powered: true });
  const atomBio = createBiotechXenogeneticsState({ seed: 6623, day: 10 });
  atomBio.wastepacksStored = 5;
  seedBiotechOnState(atomSt, atomBio, 'wrapped_obj', { ld: 10, hd: 9 });
  const rAtom = stepAutopilotBiotechAndIdeologyCare(atomSt);
  assert(
    rAtom.acted &&
      rAtom.kind === 'biotech_atomize' &&
      (rAtom.atomizedCount ?? 0) === 4 &&
      rAtom.wastepacksRemaining === 1 &&
      (rAtom.surplusPowerW ?? 0) >= ATOMIZER_POWER_W,
    `Day 10 powered Atomizer destroyed 4/5 unfrozen wastepacks cleanly (got ${rAtom.atomizedCount})`,
  );
  assert(Boolean(rAtom.note) && !RAW_SNAKE_CASE_RE.test(rAtom.note!), `Atomizer note is 100% plain English (${rAtom.note})`);
  const atomSaved = atomSt.livingExpansion?.biotechXeno as Record<string, unknown>;
  assert(utf8Bytes(atomSaved) <= 850 && atomSaved.ld === 10 && atomSaved.hd === 9, 'Atomizer persisted <= 850 B with ld/hd preserved');

  // Cooldown blocks immediate re-atomization; releaseIndustry clears cooldown!
  const atomBioReload = readBiotechFromState(atomSt);
  atomBioReload.wastepacksStored = 5;
  seedBiotechOnState(atomSt, atomBioReload, 'string');
  assert(stepAutopilotBiotechAndIdeologyCare(atomSt).reason === 'cooldown', 'Atomizer cooldown WeakMap throttles rapid repeat runs');
  releaseIndustry(atomSt);
  const rAtomAgain = stepAutopilotBiotechAndIdeologyCare(atomSt);
  assert(rAtomAgain.acted && rAtomAgain.kind === 'biotech_atomize', 'releaseIndustry clears Atomizer cooldown WeakMap & handles JSON string wire format');

  // 3D. Tile pollution >= 15% with 0 stored wastepacks bags & atomizes polluted terrain cleanly!
  const pollSt = makeWave66Colony(660123, { day: 10, powered: true });
  const pollBio = createBiotechXenogeneticsState({ seed: 6624, day: 10 });
  pollBio.wastepacksStored = 0;
  pollBio.tilePollutionPct = 21;
  pollBio.pollutedTileCount = 36;
  seedBiotechOnState(pollSt, pollBio, 'full_obj');
  const rPoll = stepAutopilotBiotechAndIdeologyCare(pollSt);
  assert(
    rPoll.acted &&
      rPoll.kind === 'biotech_atomize' &&
      (rPoll.baggedCount ?? 0) >= 1 &&
      (rPoll.atomizedCount ?? 0) >= 1 &&
      readBiotechFromState(pollSt).tilePollutionPct < 21,
    `Tile pollution >= 15% bagged (${rPoll.baggedCount}) and atomized (${rPoll.atomizedCount}) packs from full_obj wire format`,
  );

  // =========================================================================
  // 4. Autopilot Priority 2 (Day 12+): Mechanitor Assignment & Combat Mech Ladder
  // =========================================================================
  // Day 11 blocked for Mech care even with mechlink & resources
  const day11MechSt = makeWave66Colony(660130, { day: 11, powered: true, steel: 200, component: 10 });
  const day11Bio = createBiotechXenogeneticsState({ seed: 6630, day: 11, stockpile: { mechlinks: 1, basicSubcores: 1 } });
  seedBiotechOnState(day11MechSt, day11Bio);
  assert(!stepAutopilotBiotechAndIdeologyCare(day11MechSt).acted, 'Priority 2 Mechanitor/Combat Mech care waits until Day 12+');

  // Day 12 with mechlinks === 0 -> zero freebies (does NOT create Mechanitor)
  const noLinkSt = makeWave66Colony(660131, { day: 12, powered: true, steel: 200, component: 10 });
  seedBiotechOnState(noLinkSt, createBiotechXenogeneticsState({ seed: 6631, day: 12, stockpile: { mechlinks: 0 } }));
  assert(!stepAutopilotBiotechAndIdeologyCare(noLinkSt).acted, 'Zero mechlinks produces zero freebie Mechanitors');

  // Day 12 with mechlinks === 1 -> assigns best adult colonist, preserving full 32-char ID
  const mechSt = makeWave66Colony(660132, { day: 12, powered: true, highPower: true, steel: 320, component: 16 });
  seedBiotechOnState(
    mechSt,
    createBiotechXenogeneticsState({
      seed: 6632,
      day: 12,
      stockpile: { mechlinks: 1, basicSubcores: 0, standardSubcores: 2 },
      freezerPowered: true,
      freezerTempC: -12,
      freezerCapacity: 30,
    }),
    'compact_obj',
    { ld: 12, hd: 11 },
  );
  const rAssign = stepAutopilotBiotechAndIdeologyCare(mechSt);
  assert(
    rAssign.acted &&
      rAssign.kind === 'biotech_assign_mechanitor' &&
      rAssign.colonistId?.length === 32 &&
      rAssign.totalBandwidth === 6,
    `Day 12 assigned best eligible adult Mechanitor with 32-char ID & 6 BW (${rAssign.colonistId})`,
  );
  assert(!RAW_SNAKE_CASE_RE.test(rAssign.note ?? ''), `Mechanitor assignment note is plain English (${rAssign.note})`);
  const afterAssignBio = readBiotechFromState(mechSt);
  assert(
    afterAssignBio.stockpile.mechlinks === 0 &&
      afterAssignBio.colonists.some(c => c.id === rAssign.colonistId && c.isMechanitor),
    'Assigning Mechanitor consumed 1 real Mechlink & persisted 32-char colonist ID',
  );

  // Reserve shield blocks gestation when steel < 90 or component < 4
  releaseIndustry(mechSt);
  mechSt.resources.steel = 70;
  assert(
    stepAutopilotBiotechAndIdeologyCare(mechSt).reason === 'insufficient_reserves',
    'Combat Mech gestation blocked when steel < 90 reserve floor',
  );
  mechSt.resources.steel = 320;
  mechSt.resources.component = 3;
  assert(
    stepAutopilotBiotechAndIdeologyCare(mechSt).reason === 'insufficient_reserves',
    'Combat Mech gestation blocked when component < 4 reserve floor',
  );
  mechSt.resources.component = 16;

  // Step 1: militor (1 BW) — crafts Basic Subcore (40 Steel, 1 Comp) + Militor (50 Steel, 1 Comp) = 90 Steel, 2 Comp!
  const steelBeforeMil = mechSt.resources.steel;
  const compBeforeMil = mechSt.resources.component!;
  const rMil = stepAutopilotBiotechAndIdeologyCare(mechSt);
  assert(
    rMil.acted &&
      rMil.kind === 'biotech_gestate_mech' &&
      rMil.mechType === 'militor' &&
      rMil.subcoreCrafted === 'basic' &&
      rMil.steelSpent === 90 &&
      rMil.componentsSpent === 2 &&
      rMil.usedBandwidth === 1 &&
      rMil.totalBandwidth === 6,
    `Progression Step 1 gestated Militor (crafted Basic Subcore, -90 Steel, -2 Comp, 1/6 BW)`,
  );
  assert(
    mechSt.resources.steel === steelBeforeMil - 90 &&
      mechSt.resources.component === compBeforeMil - 2,
    'Militor gestation deducted exact real Steel & Components from s.resources',
  );
  assert(!RAW_SNAKE_CASE_RE.test(rMil.note ?? ''), `Militor note is plain English (${rMil.note})`);

  // Step 2: scorcher (2 BW) — consumes stocked Standard Subcore + 100 Steel + 3 Comp -> 3/6 BW
  releaseIndustry(mechSt);
  const steelBeforeSco = mechSt.resources.steel;
  const compBeforeSco = mechSt.resources.component!;
  const rSco = stepAutopilotBiotechAndIdeologyCare(mechSt);
  assert(
    rSco.acted &&
      rSco.kind === 'biotech_gestate_mech' &&
      rSco.mechType === 'scorcher' &&
      rSco.subcoreCrafted === null &&
      rSco.subcoreSpent === 'standard' &&
      rSco.steelSpent === COMBAT_MECH_CATALOG.scorcher.steelCost &&
      rSco.componentsSpent === COMBAT_MECH_CATALOG.scorcher.componentCost &&
      rSco.usedBandwidth === 3,
    'Progression Step 2 gestated Scorcher using stocked Standard Subcore (3/6 BW)',
  );
  assert(
    mechSt.resources.steel === steelBeforeSco - 100 &&
      mechSt.resources.component === compBeforeSco - 3,
    'Scorcher gestation deducted exact real Steel & Components',
  );

  // Step 3: tunneler (3 BW) — consumes stocked Standard Subcore + 160 Steel + 4 Comp -> 6/6 BW!
  releaseIndustry(mechSt);
  mechSt.resources.steel = 220;
  mechSt.resources.component = 10;
  const rTun = stepAutopilotBiotechAndIdeologyCare(mechSt);
  assert(
    rTun.acted &&
      rTun.kind === 'biotech_gestate_mech' &&
      rTun.mechType === 'tunneler' &&
      rTun.steelSpent === COMBAT_MECH_CATALOG.tunneler.steelCost &&
      rTun.componentsSpent === COMBAT_MECH_CATALOG.tunneler.componentCost &&
      rTun.usedBandwidth === 6 &&
      rTun.totalBandwidth === 6,
    'Progression Step 3 gestated Tunneler completing militor -> scorcher -> tunneler (6/6 BW)',
  );
  assert(
    mechSt.resources.steel === 60 && mechSt.resources.component === 6,
    'Tunneler gestation deducted exact 160 Steel & 4 Components',
  );

  // Step 4: 6/6 BW full -> strictly blocked (no freebie Bandwidth!)
  releaseIndustry(mechSt);
  mechSt.resources.steel = 300;
  mechSt.resources.component = 15;
  const rFullBw = stepAutopilotBiotechAndIdeologyCare(mechSt);
  assert(!rFullBw.acted, 'Full 6/6 Mechanitor Bandwidth strictly blocks further combat mech gestation');
  assert(utf8Bytes(mechSt.livingExpansion?.biotechXeno) <= 850, 'Full 3-mech progression persisted strictly <= 850 B');

  // =========================================================================
  // 5. Autopilot Priority 3 (Day 12+): Lantern Festival, Moral Conversion, Relic Recovery
  // =========================================================================
  // 5A. Happy colony (mood >= 62) skips Lantern Festival; low mood + low reserves skips; low mood + safe reserves hosts paid Lantern Festival!
  const festSt = makeWave66Colony(660140, { day: 14, mood: 75, meal: 25, wood: 60, silver: 80 });
  seedIdeoOnState(festSt, makeRichRelicCluesState(festSt, { day: 14, withAltar: true, teaBrew: 0 }), 'compact_obj', { ld: 14, hd: 12 });
  assert(!stepAutopilotBiotechAndIdeologyCare(festSt).acted, 'Happy colony (avg mood >= 62) skips Lantern Festival');

  // Drop mood to 54 (< 62) but starve wood reserve (< 35) -> blocked!
  festSt.pawns.forEach(p => { p.mood = 54; });
  festSt.resources.wood = 30;
  assert(
    stepAutopilotBiotechAndIdeologyCare(festSt).reason === 'insufficient_reserves',
    'Lantern Festival blocked when wood < 35 reserve threshold',
  );
  festSt.resources.wood = 60;
  festSt.resources.meal = 15;
  assert(
    stepAutopilotBiotechAndIdeologyCare(festSt).reason === 'insufficient_reserves',
    'Lantern Festival blocked when meal < 18 reserve threshold',
  );
  festSt.resources.meal = 25;
  festSt.resources.silver = 40;
  assert(
    stepAutopilotBiotechAndIdeologyCare(festSt).reason === 'insufficient_reserves',
    'Lantern Festival blocked when silver < 45 reserve threshold',
  );
  festSt.resources.silver = 80;

  // Now with safe reserves -> hosts paid lantern_festival (6 + 2 tea = 8 meals, 40 wood, 30 + 6 tea = 36 silver)!
  const rFest = stepAutopilotBiotechAndIdeologyCare(festSt);
  const expectedFestMeals = RITUAL_CATALOG.lantern_festival.resourceCost.meals + 2 * AUTO_IDEO_RITUAL_TEA_BREW_MEAL_COST;
  const expectedFestWood = RITUAL_CATALOG.lantern_festival.resourceCost.wood;
  const expectedFestSilver = RITUAL_CATALOG.lantern_festival.resourceCost.silver + 2 * AUTO_IDEO_RITUAL_TEA_BREW_SILVER_COST;
  assert(
    rFest.acted &&
      rFest.kind === 'ideology_ritual' &&
      rFest.ritualId === 'lantern_festival' &&
      rFest.mealsSpent === expectedFestMeals &&
      rFest.woodSpent === expectedFestWood &&
      rFest.silverSpent === expectedFestSilver,
    `Autopilot hosted paid Lantern Festival (-${expectedFestMeals} Meals, -${expectedFestWood} Wood, -${expectedFestSilver} Silver)`,
  );
  assert(
    festSt.resources.meal === 25 - expectedFestMeals &&
      festSt.resources.wood === 60 - expectedFestWood &&
      festSt.resources.silver === 80 - expectedFestSilver,
    'Lantern Festival deducted exact real Meal/Wood/Silver from s.resources',
  );
  assert(!RAW_SNAKE_CASE_RE.test(rFest.note ?? ''), `Lantern Festival note is plain English (${rFest.note})`);
  const festSaved = festSt.livingExpansion?.ideologyPrecepts as Record<string, unknown>;
  assert(utf8Bytes(festSaved) <= 850 && festSaved.ld === 14 && festSaved.hd === 12, 'Ideology ritual persisted <= 850 B preserving ld/hd');

  // Re-running after releaseIndustry still honors 6-day Altar Ritual cooldown!
  releaseIndustry(festSt);
  festSt.pawns.forEach(p => { p.mood = 50; });
  festSt.resources.meal = 30;
  festSt.resources.wood = 80;
  festSt.resources.silver = 100;
  assert(!stepAutopilotBiotechAndIdeologyCare(festSt).acted, '6-day Altar Ritual cooldown prevents repeat Lantern Festival spam');

  // 5B. Moral Guide Conversion on low-certainty dissenter (and skip high-certainty dissenter)
  const convSt = makeWave66Colony(660141, { day: 15, mood: 74 });
  seedIdeoOnState(
    convSt,
    makeRichRelicCluesState(convSt, { day: 15, withDissenter: true, dissenterCertainty: 88 }),
  );
  assert(!stepAutopilotBiotechAndIdeologyCare(convSt).acted, 'High-certainty dissenter (88%) is skipped by autopilot conversion');

  seedIdeoOnState(
    convSt,
    makeRichRelicCluesState(convSt, { day: 15, withDissenter: true, dissenterCertainty: 25 }),
    'compact_obj',
    { ld: 15 },
  );
  const rConv = stepAutopilotBiotechAndIdeologyCare(convSt);
  assert(
    rConv.acted &&
      rConv.kind === 'ideology_conversion' &&
      rConv.colonistId === convSt.pawns[0].id &&
      rConv.targetColonistId === convSt.pawns[convSt.pawns.length - 1].id &&
      rConv.targetColonistId.length === 32,
    `Autopilot ran Moral Guide conversion on low-certainty dissenter preserving 32-char IDs (${rConv.note})`,
  );
  assert(!RAW_SNAKE_CASE_RE.test(rConv.note ?? ''), `Moral conversion note is plain English (${rConv.note})`);
  // 3-day Moral Guide cooldown blocks Day 16 repeat even after releaseIndustry
  releaseIndustry(convSt);
  convSt.day = 16;
  assert(!stepAutopilotBiotechAndIdeologyCare(convSt).acted, '3-day Moral Guide cooldown prevents back-to-back conversion sermons');

  // 5C. Sacred Relic Recovery (3/3 clues + >= 3 healthy armed adults + silver >= 100)
  const relicSt = makeWave66Colony(660142, { day: 16, mood: 76, adults: 4, armed: true, silver: 160, meal: 24 });
  // Only 2/3 clues -> NOT launched
  seedIdeoOnState(relicSt, makeRichRelicCluesState(relicSt, { day: 16, relicId: 'solar_chalice', clues: 2 }));
  assert(!stepAutopilotBiotechAndIdeologyCare(relicSt).acted, 'Relic with only 2/3 clues does NOT launch recovery');

  // 3/3 clues but silver < 100 -> blocked!
  seedIdeoOnState(relicSt, makeRichRelicCluesState(relicSt, { day: 16, relicId: 'solar_chalice', clues: 3 }));
  relicSt.resources.silver = 90;
  assert(
    stepAutopilotBiotechAndIdeologyCare(relicSt).reason === 'insufficient_reserves',
    'Relic recovery blocked when silver < 100 reserve threshold',
  );
  relicSt.resources.silver = 160;

  // 3/3 clues but only 2 healthy armed adults -> blocked!
  relicSt.pawns[2].weapon = 'fists';
  relicSt.pawns[3].weapon = 'fists';
  assert(
    stepAutopilotBiotechAndIdeologyCare(relicSt).reason === 'insufficient_squad',
    'Relic recovery blocked with fewer than 3 healthy armed adults',
  );
  relicSt.pawns[2].weapon = 'rifle';
  relicSt.pawns[3].weapon = 'smg';

  // Full 3/3 clues + 4 healthy armed adults + silver >= 100 -> recovers & enshrines Solar Chalice!
  const rRelic = stepAutopilotBiotechAndIdeologyCare(relicSt);
  assert(
    rRelic.acted &&
      rRelic.kind === 'ideology_relic_recovery' &&
      rRelic.relicId === 'solar_chalice' &&
      rRelic.recovered === true &&
      rRelic.enshrined === true &&
      rRelic.silverSpent === SACRED_RELIC_CATALOG.solar_chalice.recoveryCostSilver &&
      rRelic.mealsSpent === SACRED_RELIC_CATALOG.solar_chalice.recoveryCostMeals &&
      (rRelic.squadIds?.length ?? 0) >= 3 &&
      rRelic.squadIds!.every(id => id.length === 32),
    `Autopilot launched paid Sacred Relic recovery & enshrined Solar Chalice (${rRelic.note})`,
  );
  assert(
    relicSt.resources.silver === 160 - SACRED_RELIC_CATALOG.solar_chalice.recoveryCostSilver &&
      relicSt.resources.meal === 24 - SACRED_RELIC_CATALOG.solar_chalice.recoveryCostMeals,
    `Sacred Relic recovery deducted exact 60 Silver & 6 Meals (got silver=${relicSt.resources.silver}, meal=${relicSt.resources.meal})`,
  );
  assert(!RAW_SNAKE_CASE_RE.test(rRelic.note ?? ''), `Sacred Relic note is plain English (${rRelic.note})`);
  assert(readIdeoFromState(relicSt).relics.solar_chalice.status === 'enshrined', 'Enshrined relic persisted cleanly');

  // Unnerfed guardians genuinely repel weak 3-club squad (still spending real Silver & Meals — zero enemy nerfs!)
  const weakRelicSt = makeWave66Colony(660143, { day: 16, mood: 76, adults: 3, armed: false, silver: 150, meal: 20 });
  weakRelicSt.pawns.forEach(p => {
    p.weapon = 'club';
    p.hasArmor = false;
    p.skills.shooting = 1;
    p.skills.melee = 1;
  });
  seedIdeoOnState(weakRelicSt, makeRichRelicCluesState(weakRelicSt, { day: 16, relicId: 'hearthstone_crown', clues: 3 }));
  const rWeakRelic = stepAutopilotBiotechAndIdeologyCare(weakRelicSt);
  assert(
    rWeakRelic.acted &&
      rWeakRelic.kind === 'ideology_relic_recovery' &&
      rWeakRelic.recovered === false &&
      rWeakRelic.repelledByGuardians === true &&
      weakRelicSt.resources.silver === 150 - SACRED_RELIC_CATALOG.hearthstone_crown.recoveryCostSilver &&
      weakRelicSt.resources.meal === 20 - SACRED_RELIC_CATALOG.hearthstone_crown.recoveryCostMeals,
    'Unnerfed Sacred Relic guardians genuinely repel under-strength expedition while consuming real expedition supplies',
  );

  // End-to-end wiring via stepAutoIndustry(s) on Day 14
  const wiredSt = makeWave66Colony(660144, { day: 14, powered: true });
  const wiredBio = createBiotechXenogeneticsState({ seed: 6644, day: 14 });
  wiredBio.wastepacksStored = 4;
  seedBiotechOnState(wiredSt, wiredBio);
  runWithClock(wiredSt, () => stepAutoIndustry(wiredSt));
  assert(
    readBiotechFromState(wiredSt).wastepacksStored < 4,
    'stepAutoIndustry(s) triggers wired stepAutopilotBiotechAndIdeologyCare on Day 14+',
  );

  // Autopilot atomic rollback traps (Combat Mech gestation, Lantern Festival, Sacred Relic recovery)
  const autoMechTrap = makeWave66Colony(660145, { day: 14, powered: true, steel: 200, component: 10 });
  let amtBio = createBiotechXenogeneticsState({ seed: 6645, day: 14, stockpile: { mechlinks: 1, basicSubcores: 1 } });
  amtBio = registerBiotechColonist(amtBio, { id: autoMechTrap.pawns[0].id, name: autoMechTrap.pawns[0].name }).state;
  amtBio = assignMechanitor(amtBio, { colonistId: autoMechTrap.pawns[0].id, consumeMechlinkItem: true }).state;
  const amtInit = JSON.parse(serializeBiotechXenogeneticsForSave(amtBio));
  const amtBox: Record<string, unknown> = {};
  Object.defineProperty(amtBox, 'biotechXeno', {
    configurable: true,
    enumerable: true,
    get: () => amtInit,
    set: () => {
      throw new Error('simulated_auto_mech_persist_fail');
    },
  });
  autoMechTrap.livingExpansion = amtBox;
  const rAmtTrap = stepAutopilotBiotechAndIdeologyCare(autoMechTrap);
  assert(
    !rAmtTrap.acted &&
      rAmtTrap.reason === 'persist_failed_rollback' &&
      autoMechTrap.resources.steel === 200 &&
      autoMechTrap.resources.component === 10,
    'Autopilot combat mech gestation atomically rolls back Steel & Components on persistence failure',
  );

  const autoFestTrap = makeWave66Colony(660146, { day: 14, mood: 52, meal: 30, wood: 80, silver: 100 });
  const aftIdeo = makeRichRelicCluesState(autoFestTrap, { day: 14, withAltar: true, teaBrew: 2 });
  const aftInit = JSON.parse(serializeIdeologyPreceptsForSave(aftIdeo));
  const aftBox: Record<string, unknown> = {};
  Object.defineProperty(aftBox, 'ideologyPrecepts', {
    configurable: true,
    enumerable: true,
    get: () => aftInit,
    set: () => {
      throw new Error('simulated_auto_fest_persist_fail');
    },
  });
  autoFestTrap.livingExpansion = aftBox;
  const rAftTrap = stepAutopilotBiotechAndIdeologyCare(autoFestTrap);
  assert(
    !rAftTrap.acted &&
      rAftTrap.reason === 'persist_failed_rollback' &&
      autoFestTrap.resources.meal === 30 &&
      autoFestTrap.resources.wood === 80 &&
      autoFestTrap.resources.silver === 100 &&
      autoFestTrap.pawns.every(p => p.mood === 52),
    'Autopilot Lantern Festival atomically rolls back meals, wood, silver & mood on persistence failure',
  );

  const autoRelicTrap = makeWave66Colony(660147, { day: 16, mood: 76, adults: 4, armed: true, silver: 160, meal: 24 });
  const artIdeo = makeRichRelicCluesState(autoRelicTrap, { day: 16, relicId: 'solar_chalice', clues: 3 });
  const artInit = JSON.parse(serializeIdeologyPreceptsForSave(artIdeo));
  const artBox: Record<string, unknown> = {};
  Object.defineProperty(artBox, 'ideologyPrecepts', {
    configurable: true,
    enumerable: true,
    get: () => artInit,
    set: () => {
      throw new Error('simulated_auto_relic_persist_fail');
    },
  });
  autoRelicTrap.livingExpansion = artBox;
  const rArtTrap = stepAutopilotBiotechAndIdeologyCare(autoRelicTrap);
  assert(
    !rArtTrap.acted &&
      rArtTrap.reason === 'persist_failed_rollback' &&
      autoRelicTrap.resources.silver === 160 &&
      autoRelicTrap.resources.meal === 24 &&
      autoRelicTrap.pawns.every(p => p.rest === 88),
    'Autopilot Sacred Relic recovery atomically rolls back silver, meals & squad rest on persistence failure',
  );

  // =========================================================================
  // 6. Read-Only Telemetry civ.biotechIdeo & Brief Budget (<=1600 / <=1650, Suite 108)
  // =========================================================================
  // Day 1-9 strictly omits civ.biotechIdeo
  const earlyTelSt = makeWave66Colony(660150, { day: 9, workTargets: true });
  const earlyTelBio = createBiotechXenogeneticsState({ seed: 6650, day: 9 });
  earlyTelBio.wastepacksStored = 8;
  earlyTelBio.tilePollutionPct = 30;
  seedBiotechOnState(earlyTelSt, earlyTelBio);
  seedIdeoOnState(earlyTelSt, makeRichRelicCluesState(earlyTelSt, { day: 9, clues: 3, enshrined: true, withDissenter: true }));
  assert(adviserContext(earlyTelSt).biotechIdeo === undefined, 'civ.biotechIdeo is strictly omitted on Day 1-9');
  const earlyBrief = buildColonyBrief(earlyTelSt);
  const earlyBriefLen = JSON.stringify(earlyBrief).length;
  assert(earlyBriefLen <= 1600, `Early Day 9 brief strictly <= 1600 chars (got ${earlyBriefLen})`);

  // Day 10+ with all-zero empty biotech & ideology states omits civ.biotechIdeo
  const zeroTelSt = makeWave66Colony(660151, { day: 12, workTargets: true });
  seedBiotechOnState(zeroTelSt, createBiotechXenogeneticsState({ seed: 6651, day: 12 }));
  seedIdeoOnState(zeroTelSt, createIdeologyPreceptsState({ seed: 6651, day: 12, altar: { hasAltar: false, hasIdeogram: false } }));
  assert(adviserContext(zeroTelSt).biotechIdeo === undefined, 'civ.biotechIdeo strictly omitted when all counts/threats are zero');

  // Day 10+ rich colony telemetry: accurate counts, zero PII/secrets, zero mutation (Suite 108)!
  const telSt = makeWave66Colony(660152, { day: 15, workTargets: true });
  telSt.pawns[0].name = 'SecretNameAlpha';
  let telBio = createBiotechXenogeneticsState({
    seed: 6652,
    day: 15,
    stockpile: { steel: 300, components: 15, mechlinks: 1, basicSubcores: 2 },
  });
  telBio = registerBiotechColonist(telBio, {
    id: telSt.pawns[0].id,
    name: telSt.pawns[0].name,
    endogenes: ['robust', 'darkvision'],
  }).state;
  telBio = extractColonistGene(telBio, { colonistId: telSt.pawns[0].id, extractorPowered: true, availablePowerW: 500 }).state;
  telBio = assignMechanitor(telBio, { colonistId: telSt.pawns[0].id, consumeMechlinkItem: true }).state;
  telBio = gestateCombatMech(telBio, { mechanitorId: telSt.pawns[0].id, mechType: 'militor', gestatorPowered: true, availablePowerW: 400 }).state;
  telBio.wastepacksStored = 6;
  telBio.tilePollutionPct = 18;
  seedBiotechOnState(telSt, telBio, 'compact_obj', { ld: 15 });
  seedIdeoOnState(
    telSt,
    makeRichRelicCluesState(telSt, { day: 15, clues: 3, enshrined: true, withDissenter: true, withAltar: true }),
    'wrapped_obj',
    { ld: 15 },
  );

  const beforeTelSnapshot = JSON.stringify(telSt);
  const telCtx = adviserContext(telSt);
  const telBrief = buildColonyBrief(telSt);
  const afterTelSnapshot = JSON.stringify(telSt);
  assert(beforeTelSnapshot === afterTelSnapshot, 'Suite 108: adviserContext & buildColonyBrief cause ZERO state mutation');
  assert(
    telCtx.biotechIdeo !== undefined &&
      telCtx.biotechIdeo.mechs === 1 &&
      telCtx.biotechIdeo.freeBw === 5 &&
      telCtx.biotechIdeo.unfrozenWaste === 6 &&
      telCtx.biotechIdeo.pollution === 18 &&
      telCtx.biotechIdeo.genes === 1 &&
      telCtx.biotechIdeo.dissenters === 1 &&
      telCtx.biotechIdeo.ritualsReady === 5 &&
      telCtx.biotechIdeo.relics === 1,
    `civ.biotechIdeo reports exact read-only counts (${JSON.stringify(telCtx.biotechIdeo)})`,
  );
  const telBriefJson = JSON.stringify(telBrief);
  assert(
    !telBriefJson.includes('SecretNameAlpha') &&
      !telBriefJson.includes(telSt.pawns[0].id) &&
      !telBriefJson.includes('sk-'),
    'civ.biotechIdeo & ColonyBrief contain ZERO colonist names, IDs, PII, or secrets',
  );

  // Max-stress brief with EVERY expansion simultaneously active -> strictly <= 1650 chars!
  const stressSt = makeWave66Colony(660153, { day: 28, adults: 6, workTargets: true, highPower: true });
  const slx = stressSt.landing?.x ?? 20;
  const sly = stressSt.landing?.y ?? 20;
  placeStructure(stressSt, slx + 3, sly + 1, 'school_desk');
  markGridDirty(stressSt);

  registerAutonomousCity(stressSt, {
    cityId: 'echo_w66_city_1',
    cityName: 'Dawnwatch',
    factionId: 'traders',
    leader: { id: 'off_w66_1', name: 'Mayor Lin', title: 'mayor', trait: 'mercantile', approval: 86, tenureDays: 14 },
    council: [],
    policy: 'open_trade',
    isEchoOrigin: true,
    population: 18,
    reserves: { meals: 90, steel: 160, wood: 180, silver: 290 },
    officialRelations: { colony_home: 55 },
    treaties: ['mutual_trade_pact'],
  });
  stepRegionalMarketCycle(stressSt);
  generateArtisanContract(stressSt, { force: true });
  awardFrontierRelic(stressSt, 'archon_solar_lens');

  const w31Court = createInitialNorlandCourtCombatState();
  w31Court.mandates.push(issueStewardMandate(stressSt.pawns[0].id, 3, 20));
  const w31Horses = spawnWildHorses([], 28, 6653, 2);
  const w31Gov = { ...createInitialGovernmentState({ lastStepDay: 28 }), dictatorshipDrift: 38 };
  const w31Pets = createMayorPetsCivState();
  w31Pets.pets = adoptCompanionPet(w31Pets.pets, {
    species: 'tracker_dog',
    name: 'Scout',
    bondedMasterId: stressSt.pawns[0].id,
    bondedMasterName: stressSt.pawns[0].name,
    day: 28,
    seed: 6653,
  }).pets;
  attachWave31AdviserState(stressSt, { horses: w31Horses, norland: w31Court, government: w31Gov, mayorPets: w31Pets });

  const em = createInitialEmergentSandboxState(6653);
  em.aiSchism.stage = 'civic_proposal';
  em.blackMarket.smugglingHeat = 24;
  buildForbiddenInvention(em, 'self_heating_moss_lantern', { wood: 200, steel: 200, silver: 200, component: 10 }, 100, 15);
  const nem = registerExiledLeader(em, {
    id: 'nem-w66',
    name: 'Exile Vane',
    formerRole: 'Captain',
    cause: 'coup_ousted',
    exileDay: 3,
    preferredArc: 'vendetta',
  });
  stepExiledNemeses(em, nem.returnDay);
  attachWave33EmergentState(stressSt, em);

  let fed = createInitialFederationState({
    seed: 6653,
    day: 28,
    charterName: 'Frontier Union',
    homeName: 'Home',
    homePopulation: 6,
    homeGarrisonPower: 80,
    homeStockpile: { steel: 200, meal: 50, silver: 200 },
  });
  fed = addFederationMember(fed, { id: 'east_haven', name: 'East Haven', population: 8, garrisonPower: 60, loyalty: 40 }).state;
  attachWave35FederationState(stressSt, fed);

  let orb = createInitialCommsOrbitalPodsState({ seed: 6653, day: 28 });
  const orbPool = { steel: 500, component: 30, chemfuel: 200, silver: 500 };
  orb = buildCommsStructure(orb, {
    id: 'pod_launcher',
    x: 10,
    y: 10,
    resources: orbPool,
    unlockedTechs: ['electricity', 'transport_pods'],
  }).state;
  orb = generateOrbitalTradeShip(orb, 28).state;
  attachWave38OrbitalState(stressSt, orb);

  let anom = createInitialAnomalyOdysseyState({ seed: 6653, day: 28 });
  const anomPool = { wood: 400, stone: 400, steel: 800, component: 40, chemfuel: 300, silver: 500 };
  anom = awakenVoidMonolith(anom, { day: 28, resources: anomPool }).state;
  anom = buildContainmentCell(anom, { x: 12, y: 12, resources: anomPool }).state;
  anom = captureAnomalyEntity(anom, { entityId: 'sightstealer', cellId: anom.cells[0].id, day: 28, resources: anomPool }).state;
  anom = installOrUpgradeGravshipModule(anom, { moduleId: 'gravcore', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  anom = installOrUpgradeGravshipModule(anom, { moduleId: 'thrusters', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  anom = refuelGravship(anom, { amount: 120, resources: anomPool }).state;
  attachWave38AnomalyOdysseyState(stressSt, anom);
  attachWave40HelperMechs(stressSt, [{ id: 'm1', kind: 'lifter', active: true, builtDay: 20 }]);

  const siege = createInitialStrategicSiegeState(6653, 28);
  launchStrategicRaid(siege, {
    colonyDay: 28,
    colonyWealth: 20000,
    factionName: 'Iron Reavers',
    forceArchetype: 'mortar_siege',
    snapshot: { width: stressSt.width, height: stressSt.height, colonyCenter: { x: 24, y: 24 }, walls: [], turrets: [], interiorTargets: [] },
  });
  attachWave41StrategicSiegeState(stressSt, siege);

  // Wave 50/53/62/63/65/66 payloads simultaneously active!
  const off = createOffworldMigrationState(6653, 28);
  foundDaughterColony(off, {
    day: 20,
    specialization: 'mining_outpost',
    founders: [{ id: 'p_f1', name: 'Rowan Vance', isAdult: true }],
    supplies: createColonySupplyPool({ wood: 500, steel: 300, meal: 100, silver: 500 }),
  });
  const geo = createRivalGeopoliticsState(6653, 28);
  const town = createLivingTownMemoirsState(6653, 28, 'summer');
  hostTownFestival(town, 'summer_solstice_games', createTownFestivalSupplyPool({ meal: 40, wood: 80, silver: 120 }), {
    day: 28,
    season: 'summer',
    participants: stressSt.pawns.map(p => ({ id: p.id, name: p.name })),
    colonyPopulation: stressSt.pawns.length,
    colonyName: stressSt.colonyName,
  });
  const sMed = createRimworldMedicalQualityState(6653, 28, stressSt.colonyName);
  triggerDiseaseOutbreak(sMed, { colonistId: stressSt.pawns[0].id, colonistName: stressSt.pawns[0].name, diseaseId: 'plague', day: 28 });
  let sMood = createRimworldMoodMentalState({ seed: 6653, day: 28, colonists: stressSt.pawns.map(p => ({ id: p.id, name: p.name })) });
  sMood = registerColonyRoom(sMood, { id: 'r1', name: 'Hall', role: 'dining_room', area: 32, wealth: 4000, beauty: 8, cleanliness: 0.4 }).state;
  let sAgri = createAgriTamingCaravanState({ seed: 6653, day: 28 });
  sAgri = registerCropPlot(sAgri, { id: 'p-s1', name: 'Hydro Rice', cropId: 'rice', soilType: 'hydroponics_basin', totalTiles: 16, roofed: true, powered: true, sunLampActive: true }).state;
  sAgri = triggerCropBlight(sAgri, { plotId: 'p-s1', initialBlightedPct: 18, force: true }).state;
  sAgri = triggerClimateHazard(sAgri, { hazardId: 'volcanic_winter', durationDays: 6 }).state;
  const mechCl = spawnMechanoidCluster(createMechanoidClustersState({ seed: 6653, day: 28 }), {
    id: 'mc-stress',
    name: 'Siege Cluster',
    status: 'awakened',
    buildings: ['high_shield', 'auto_mortar'],
    units: ['lancer', 'pikeman'],
  }).state;
  const roySt = registerRoyaltyColonist(createRimworldRoyaltyPsycastsState({ seed: 6653, day: 28 }), {
    id: stressSt.pawns[0].id,
    name: stressSt.pawns[0].name,
    title: 'baron',
    honor: 20,
    psylinkLevel: 5,
    psyfocus: 72,
  }).state;

  stressSt.livingExpansion = {
    ...(stressSt.livingExpansion ?? {}),
    offworld: { v: OFFWORLD_MIGRATION_SAVE_VERSION, d: 28, p: JSON.parse(serializeOffworldMigration(off)) },
    rivalGeopolitics: { v: RIVAL_GEOPOLITICS_SAVE_VERSION, d: 28, p: JSON.parse(serializeRivalGeopolitics(geo)) },
    townMemoirs: { v: LIVING_TOWN_MEMOIRS_SAVE_VERSION, d: 28, p: JSON.parse(serializeLivingTownMemoirs(town)) },
    rimworldMedQual: JSON.parse(serializeMedicalQualityForSave(sMed)),
    rimworldMoodMental: JSON.parse(serializeMoodMentalForSave(sMood)),
    rimworldAgri: JSON.parse(serializeAgriTamingForSave(sAgri)),
    mechClusters: JSON.parse(serializeMechanoidClustersForSave(mechCl)),
    royaltyPsycasts: JSON.parse(serializeRoyaltyPsycastsForSave(roySt)),
  };
  seedBiotechOnState(stressSt, telBio);
  seedIdeoOnState(stressSt, makeRichRelicCluesState(stressSt, { day: 28, clues: 3, enshrined: true, withDissenter: true }));

  const stressBefore = JSON.stringify(stressSt);
  const stressBrief = buildColonyBrief(stressSt);
  const stressJson = JSON.stringify(stressBrief);
  assert(stressJson.length <= 1650, `Max-stress ColonyBrief with ALL expansions strictly <= 1650 chars (got ${stressJson.length})`);
  assert(stressBefore === JSON.stringify(stressSt), 'Suite 108: max-stress brief causes ZERO state mutation');
  for (const p of stressSt.pawns) {
    assert(!stressJson.includes(p.name) && !stressJson.includes(p.id), `Zero PII: max-stress brief never leaks "${p.name}" or 32-char ID`);
  }

  // =========================================================================
  // 7. All 3 Paid Atomic-Rollback Leader-Only Directives (applyCivDirectives)
  // =========================================================================
  // --- 7A. gestate_combat_mech ---
  const mechDirDay9 = makeWave66Colony(660200, { day: 9, powered: true, highPower: true, steel: 400, component: 20 });
  const rMechDay9 = applyCivDirectives(mechDirDay9, { gestate_combat_mech: 'militor' });
  assert(!rMechDay9.combatMechGestated && rMechDay9.rejected.some(m => m.includes('Day 10+')), 'gestate_combat_mech rejected before Day 10');

  const mechDir = makeWave66Colony(660201, { day: 14, powered: true, highPower: true, steel: 420, component: 20 });
  // No Mechanitor -> rejected!
  seedBiotechOnState(mechDir, createBiotechXenogeneticsState({ seed: 6670, day: 14, stockpile: { basicSubcores: 1 } }));
  const rNoMaster = applyCivDirectives(mechDir, { gestate_combat_mech: 'militor' });
  assert(!rNoMaster.combatMechGestated && mechDir.resources.steel === 420, 'gestate_combat_mech rejected without linked Mechanitor (0 mutation)');

  // Link Mechanitor + Band Nodes so Diabolus (4 BW) fits too (6 + 3 = 9 BW)
  let dirBio = createBiotechXenogeneticsState({
    seed: 6671,
    day: 14,
    stockpile: { steel: 420, components: 20, mechlinks: 1, basicSubcores: 1, highSubcores: 1 },
  });
  dirBio = registerBiotechColonist(dirBio, { id: mechDir.pawns[0].id, name: mechDir.pawns[0].name }).state;
  dirBio = assignMechanitor(dirBio, { colonistId: mechDir.pawns[0].id, consumeMechlinkItem: true }).state;
  dirBio = installBandNode(dirBio, { mechanitorId: mechDir.pawns[0].id, count: 1, availablePowerW: 500 }).state;
  seedBiotechOnState(mechDir, dirBio, 'compact_obj', { ld: 14, hd: 12 });

  // Unpowered solar flare rejected with ZERO resource loss
  mechDir.weather = { type: 'solar_flare', label: 'Solar Flare', until: mechDir.gameTime + 200, intensity: 1 };
  const rFlare = applyCivDirectives(mechDir, { gestate_combat_mech: 'militor' });
  assert(!rFlare.combatMechGestated && mechDir.resources.steel === 420 && mechDir.resources.component === 20, 'gestate_combat_mech rejected during solar flare with ZERO debit');
  mechDir.weather = { type: 'clear', label: 'Clear', until: mechDir.gameTime + 600, intensity: 0 };

  // Insufficient Steel rejected with ZERO debit
  mechDir.resources.steel = 30;
  const rLowSteel = applyCivDirectives(mechDir, { gestate_combat_mech: 'militor' });
  assert(!rLowSteel.combatMechGestated && mechDir.resources.steel === 30 && mechDir.resources.component === 20, 'gestate_combat_mech rejected on Steel shortfall with ZERO debit');
  mechDir.resources.steel = 420;

  // Valid Diabolus gestation using real Steel (260), Components (6), High Subcore (1), 4/9 BW!
  const rDiab = applyCivDirectives(mechDir, {
    gestate_combat_mech: { mechType: 'diabolus', mechanitorId: mechDir.pawns[0].id, mechName: 'Hellfire One' },
  });
  assert(
    Boolean(rDiab.combatMechGestated) && !RAW_SNAKE_CASE_RE.test(rDiab.combatMechGestated!),
    `Leader gestate_combat_mech Diabolus succeeded in plain English (${rDiab.combatMechGestated})`,
  );
  assert(
    mechDir.resources.steel === 420 - COMBAT_MECH_CATALOG.diabolus.steelCost &&
      mechDir.resources.component === 20 - COMBAT_MECH_CATALOG.diabolus.componentCost,
    'Leader Diabolus gestation debited exact 260 Steel & 6 Components',
  );
  const afterDiabBio = readBiotechFromState(mechDir);
  assert(
    afterDiabBio.mechs.length === 1 &&
      afterDiabBio.mechs[0].mechType === 'diabolus' &&
      afterDiabBio.mechs[0].mechanitorId === mechDir.pawns[0].id &&
      afterDiabBio.stockpile.highSubcores === 0 &&
      afterDiabBio.wastepacksStored === COMBAT_MECH_CATALOG.diabolus.gestationWastepacks,
    'Leader Diabolus persisted with 32-char mechanitorId, consumed High Subcore & vented real Toxic Wastepacks',
  );
  assert(Boolean(getCivDirectives(mechDir)?.lastCombatMechOutcome), 'getCivDirectives exposes lastCombatMechOutcome');
  const diabSaved = mechDir.livingExpansion?.biotechXeno as Record<string, unknown>;
  assert(utf8Bytes(diabSaved) <= 850 && diabSaved.ld === 14 && diabSaved.hd === 12, 'gestate_combat_mech persisted <= 850 B preserving ld/hd');

  // Bandwidth overflow rejection: 4/9 BW used -> 5 BW free; try two more (tunneler 3 BW -> 7/9, then tunneler 3 BW -> rejected!)
  mechDir.resources.steel = 500;
  mechDir.resources.component = 20;
  const rTunDir = applyCivDirectives(mechDir, { gestate_combat_mech: 'tunneler' }); // Crafts Standard Subcore (60+160=220 Steel, 2+4=6 Comp)
  assert(
    Boolean(rTunDir.combatMechGestated) &&
      mechDir.resources.steel === 500 - (COMBAT_MECH_CATALOG.tunneler.steelCost + SUBCORE_TIER_CATALOG.standard.steelCost) &&
      mechDir.resources.component === 20 - (COMBAT_MECH_CATALOG.tunneler.componentCost + SUBCORE_TIER_CATALOG.standard.componentCost),
    'Leader gestate_combat_mech live-crafted Standard Subcore + gestated Tunneler for exact combined Steel/Comp',
  );
  const steelBeforeBwFail = mechDir.resources.steel;
  const compBeforeBwFail = mechDir.resources.component!;
  const rBwFail = applyCivDirectives(mechDir, { gestate_combat_mech: 'tunneler' }); // Only 2 BW free, needs 3 BW!
  assert(
    !rBwFail.combatMechGestated &&
      rBwFail.rejected.some(m => m.includes('Bandwidth')) &&
      mechDir.resources.steel === steelBeforeBwFail &&
      mechDir.resources.component === compBeforeBwFail,
    'gestate_combat_mech enforces Mechanitor Bandwidth limit with ZERO resource debit',
  );

  // Atomic rollback trap for gestate_combat_mech!
  const mechTrap = makeWave66Colony(660202, { day: 14, powered: true, steel: 200, component: 10 });
  let trapBio = createBiotechXenogeneticsState({ seed: 6672, day: 14, stockpile: { mechlinks: 1, basicSubcores: 1 } });
  trapBio = registerBiotechColonist(trapBio, { id: mechTrap.pawns[0].id, name: mechTrap.pawns[0].name }).state;
  trapBio = assignMechanitor(trapBio, { colonistId: mechTrap.pawns[0].id, consumeMechlinkItem: true }).state;
  const trapBioInit = JSON.parse(serializeBiotechXenogeneticsForSave(trapBio));
  const trapBioBox: Record<string, unknown> = {};
  Object.defineProperty(trapBioBox, 'biotechXeno', {
    configurable: true,
    enumerable: true,
    get: () => trapBioInit,
    set: () => {
      throw new Error('simulated_biotech_persist_fail');
    },
  });
  mechTrap.livingExpansion = trapBioBox;
  const rMechTrap = applyCivDirectives(mechTrap, { gestate_combat_mech: 'militor' });
  assert(
    !rMechTrap.combatMechGestated &&
      mechTrap.resources.steel === 200 &&
      mechTrap.resources.component === 10 &&
      rMechTrap.rejected.some(m => m.includes('rolled back')),
    'gestate_combat_mech atomically rolls back Steel & Components on persistence failure',
  );

  // --- 7B. atomize_toxic_wastepacks ---
  const atomDirDay9 = makeWave66Colony(660210, { day: 9, powered: true });
  const rAtomDay9 = applyCivDirectives(atomDirDay9, { atomize_toxic_wastepacks: true });
  assert(!rAtomDay9.wastepacksAtomized && rAtomDay9.rejected.some(m => m.includes('Day 10+')), 'atomize_toxic_wastepacks rejected before Day 10');

  const atomDir = makeWave66Colony(660211, { day: 13, powered: false });
  const atomDirBio = createBiotechXenogeneticsState({ seed: 6673, day: 13 });
  atomDirBio.wastepacksStored = 6;
  seedBiotechOnState(atomDir, atomDirBio, 'compact_obj', { ld: 13, hd: 12 });
  // Unpowered (< 800W) rejected!
  const rAtomNoPow = applyCivDirectives(atomDir, { atomize_toxic_wastepacks: 3 });
  assert(
    !rAtomNoPow.wastepacksAtomized &&
      rAtomNoPow.rejected.some(m => m.includes('800W')) &&
      readBiotechFromState(atomDir).wastepacksStored === 6,
    'atomize_toxic_wastepacks rejects <800W power with ZERO mutation',
  );

  // Add real 1000W generator -> succeeds!
  const alx = atomDir.landing?.x ?? 20;
  const aly = atomDir.landing?.y ?? 20;
  placeStructure(atomDir, alx + 4, aly, 'wood_generator');
  markGridDirty(atomDir);
  const rAtomDirOk = applyCivDirectives(atomDir, { atomize_toxic_wastepacks: 4 });
  assert(
    Boolean(rAtomDirOk.wastepacksAtomized) &&
      !RAW_SNAKE_CASE_RE.test(rAtomDirOk.wastepacksAtomized!) &&
      readBiotechFromState(atomDir).wastepacksStored === 2,
    `Leader atomize_toxic_wastepacks destroyed 4/6 wastepacks cleanly (${rAtomDirOk.wastepacksAtomized})`,
  );
  assert(Boolean(getCivDirectives(atomDir)?.lastWastepackAtomizeOutcome), 'getCivDirectives exposes lastWastepackAtomizeOutcome');
  const atomDirSaved = atomDir.livingExpansion?.biotechXeno as Record<string, unknown>;
  assert(utf8Bytes(atomDirSaved) <= 850 && atomDirSaved.ld === 13 && atomDirSaved.hd === 12, 'atomize_toxic_wastepacks persisted <= 850 B preserving ld/hd');

  // Empty wastepacks rejected!
  const emptyAtomBio = createBiotechXenogeneticsState({ seed: 6674, day: 13 });
  emptyAtomBio.wastepacksStored = 0;
  seedBiotechOnState(atomDir, emptyAtomBio);
  assert(!applyCivDirectives(atomDir, { atomize_toxic_wastepacks: true }).wastepacksAtomized, 'atomize_toxic_wastepacks rejected when wastepacksStored === 0');

  // Atomic rollback trap for atomize_toxic_wastepacks!
  const atomTrap = makeWave66Colony(660212, { day: 13, powered: true });
  const restBeforeAtomTrap = atomTrap.pawns[0].rest;
  const atomTrapBio = createBiotechXenogeneticsState({ seed: 6675, day: 13 });
  atomTrapBio.wastepacksStored = 4;
  const atomTrapInit = JSON.parse(serializeBiotechXenogeneticsForSave(atomTrapBio));
  const atomTrapBox: Record<string, unknown> = {};
  Object.defineProperty(atomTrapBox, 'biotechXeno', {
    configurable: true,
    enumerable: true,
    get: () => atomTrapInit,
    set: () => {
      throw new Error('simulated_atomize_persist_fail');
    },
  });
  atomTrap.livingExpansion = atomTrapBox;
  const rAtomTrap = applyCivDirectives(atomTrap, { atomize_toxic_wastepacks: 2 });
  assert(
    !rAtomTrap.wastepacksAtomized &&
      atomTrap.pawns[0].rest === restBeforeAtomTrap &&
      rAtomTrap.rejected.some(m => m.includes('rolled back')),
    'atomize_toxic_wastepacks atomically rolls back operator rest on persistence failure',
  );

  // --- 7C. host_ideology_ritual (all 5 Altar Rituals + 6d cooldown + atomic rollback!) ---
  const ritDirDay9 = makeWave66Colony(660220, { day: 9, meal: 30, wood: 100, silver: 200 });
  const rRitDay9 = applyCivDirectives(ritDirDay9, { host_ideology_ritual: 'lantern_festival' });
  assert(!rRitDay9.ideologyRitualHosted && rRitDay9.rejected.some(m => m.includes('Day 10+')), 'host_ideology_ritual rejected before Day 10');

  const ritDir = makeWave66Colony(660221, { day: 15, meal: 60, wood: 240, silver: 400, mood: 60 });
  seedIdeoOnState(
    ritDir,
    makeRichRelicCluesState(ritDir, { day: 15, withAltar: true, withDissenter: false, clues: 0, teaBrew: 2 }),
    'compact_obj',
    { ld: 15, hd: 14 },
  );

  // relic_veneration without enshrined relic -> rejected with ZERO debit!
  const rNoRelic = applyCivDirectives(ritDir, { host_ideology_ritual: 'relic_veneration' });
  assert(
    !rNoRelic.ideologyRitualHosted &&
      ritDir.resources.meal === 60 &&
      ritDir.resources.wood === 240 &&
      ritDir.resources.silver === 400,
    'relic_veneration rejected without an enshrined Sacred Relic (0 debit)',
  );

  // conversion_ceremony without dissenter -> rejected with ZERO debit!
  const rNoDiss = applyCivDirectives(ritDir, { host_ideology_ritual: 'conversion_ceremony' });
  assert(!rNoDiss.ideologyRitualHosted && ritDir.resources.silver === 400, 'conversion_ceremony rejected without dissenter (0 debit)');

  // Supply shortfall -> rejected with ZERO debit!
  ritDir.resources.wood = 10;
  const rNoWood = applyCivDirectives(ritDir, { host_ideology_ritual: 'lantern_festival' });
  assert(!rNoWood.ideologyRitualHosted && ritDir.resources.wood === 10 && ritDir.resources.meal === 60, 'host_ideology_ritual rejected on Wood shortfall (0 debit)');
  ritDir.resources.wood = 240;

  // Test all 5 Altar Rituals with real debits and 6-day cooldown verification!
  const ritAllSt = makeWave66Colony(660222, { day: 15, meal: 80, wood: 300, silver: 500, mood: 58 });
  seedIdeoOnState(
    ritAllSt,
    makeRichRelicCluesState(ritAllSt, {
      day: 15,
      withAltar: true,
      withDissenter: true,
      dissenterCertainty: 35,
      clues: 3,
      enshrined: true,
      teaBrew: 3, // Stocked teaBrew for lantern_festival (2) + relic_veneration (1)
    }),
    'compact_obj',
    { ld: 15, hd: 14 },
  );

  const allFiveRituals: IdeologyRitualId[] = [
    'lantern_festival',
    'duel_gladiator',
    'conversion_ceremony',
    'funeral_remembrance',
    'relic_veneration',
  ];
  for (const rid of allFiveRituals) {
    const mBefore = ritAllSt.resources.meal;
    const wBefore = ritAllSt.resources.wood;
    const sBefore = ritAllSt.resources.silver;
    const spec = RITUAL_CATALOG[rid];
    const rOut = applyCivDirectives(ritAllSt, { host_ideology_ritual: rid });
    assert(
      Boolean(rOut.ideologyRitualHosted) && !RAW_SNAKE_CASE_RE.test(rOut.ideologyRitualHosted!),
      `Leader host_ideology_ritual "${rid}" succeeded in plain English (${rOut.ideologyRitualHosted})`,
    );
    assert(
      ritAllSt.resources.meal === mBefore - spec.resourceCost.meals &&
        ritAllSt.resources.wood === wBefore - spec.resourceCost.wood &&
        ritAllSt.resources.silver === sBefore - spec.resourceCost.silver,
      `Leader ritual "${rid}" deducted exact real meal/wood/silver (${spec.resourceCost.meals}/${spec.resourceCost.wood}/${spec.resourceCost.silver})`,
    );
    assert(
      getRitualCooldownRemainingDays(readIdeoFromState(ritAllSt), rid) === 6,
      `Leader ritual "${rid}" recorded 6-day cooldown`,
    );
  }
  assert(Boolean(getCivDirectives(ritAllSt)?.lastIdeologyRitualOutcome), 'getCivDirectives exposes lastIdeologyRitualOutcome');
  const ritSaved = ritAllSt.livingExpansion?.ideologyPrecepts as Record<string, unknown>;
  assert(utf8Bytes(ritSaved) <= 850 && ritSaved.ld === 15 && ritSaved.hd === 14, 'host_ideology_ritual persisted <= 850 B preserving ld/hd');

  // Verify 6-day cooldown blocks Day 18 retry and unlocks on Day 21!
  ritAllSt.day = 18;
  const rCdBlock = applyCivDirectives(ritAllSt, { host_ideology_ritual: 'lantern_festival' });
  assert(!rCdBlock.ideologyRitualHosted && rCdBlock.rejected.some(m => m.includes('cooldown')), 'Day 18 retry strictly blocked by 6-day Altar Ritual cooldown');
  ritAllSt.day = 21;
  const mDay21Before = ritAllSt.resources.meal;
  const sDay21Before = ritAllSt.resources.silver;
  const rCdClear = applyCivDirectives(ritAllSt, { host_ideology_ritual: 'lantern_festival' });
  // Stocked teaBrew was 0 now, so paid tea brew ingredients apply cleanly!
  assert(
    Boolean(rCdClear.ideologyRitualHosted) &&
      ritAllSt.resources.meal ===
        mDay21Before - (RITUAL_CATALOG.lantern_festival.resourceCost.meals + 2 * LEADER_IDEO_RITUAL_TEA_BREW_MEAL_COST) &&
      ritAllSt.resources.silver ===
        sDay21Before - (RITUAL_CATALOG.lantern_festival.resourceCost.silver + 2 * LEADER_IDEO_RITUAL_TEA_BREW_SILVER_COST),
    'Day 21 (+6d) unlocks Lantern Festival and debits real paid brew ingredients when teaBrew stock is 0',
  );

  // Atomic rollback trap for host_ideology_ritual!
  const ritTrap = makeWave66Colony(660223, { day: 15, meal: 40, wood: 100, silver: 200, mood: 60 });
  const ritTrapIdeo = makeRichRelicCluesState(ritTrap, { day: 15, withAltar: true, teaBrew: 2 });
  const ritTrapInit = JSON.parse(serializeIdeologyPreceptsForSave(ritTrapIdeo));
  const ritTrapBox: Record<string, unknown> = {};
  Object.defineProperty(ritTrapBox, 'ideologyPrecepts', {
    configurable: true,
    enumerable: true,
    get: () => ritTrapInit,
    set: () => {
      throw new Error('simulated_ideology_persist_fail');
    },
  });
  ritTrap.livingExpansion = ritTrapBox;
  const rRitTrap = applyCivDirectives(ritTrap, { host_ideology_ritual: 'lantern_festival' });
  assert(
    !rRitTrap.ideologyRitualHosted &&
      ritTrap.resources.meal === 40 &&
      ritTrap.resources.wood === 100 &&
      ritTrap.resources.silver === 200 &&
      ritTrap.pawns.every(p => p.mood === 60) &&
      rRitTrap.rejected.some(m => m.includes('rolled back')),
    `host_ideology_ritual atomically rolls back meals, wood, silver & pawn mood on persistence failure (rejected=${JSON.stringify(rRitTrap.rejected)}, hosted=${rRitTrap.ideologyRitualHosted}, meal=${ritTrap.resources.meal}, wood=${ritTrap.resources.wood}, silver=${ritTrap.resources.silver}, moods=${JSON.stringify(ritTrap.pawns.map(p => p.mood))})`,
  );

  // =========================================================================
  // 8. Hybrid Council (Suite 137), Prompt Docs & Strict Crew Isolation (Suite 149)
  // =========================================================================
  const councilSt = makeWave66Colony(660230, { day: 16, workTargets: true, powered: true, highPower: true });
  seedBiotechOnState(councilSt, telBio);
  seedIdeoOnState(
    councilSt,
    makeRichRelicCluesState(councilSt, { day: 16, clues: 3, enshrined: true, withDissenter: true }),
  );
  clearAdvice(councilSt);
  clearCouncilFeed(councilSt);

  const workBrief = briefFor(councilSt);
  const workCrew = crewFor(councilSt, workBrief);
  const civCtx = adviserContext(councilSt);
  assert(workBrief.options.length >= 2, `Council colony has >= 2 work options (got ${workBrief.options.length})`);
  assert((workCrew[0]?.length ?? 0) >= 2, `Council choice 0 has >= 2 eligible crew candidates (got ${workCrew[0]?.length ?? 0})`);
  assert(
    civCtx.biotechIdeo?.mechs === 1 &&
      civCtx.biotechIdeo?.unfrozenWaste === 6 &&
      civCtx.biotechIdeo?.relics === 1,
    'Council civContext carries live civ.biotechIdeo telemetry',
  );

  let capturedLeaderPrompt = '';
  let capturedLeaderInstructions = '';
  const leaderVote = await requestCouncilAdvice(
    {
      provider: 'openai',
      leaderModel: 'gpt-4o-mini',
      crewModel: 'gpt-4o-mini',
      civContext: civCtx,
    },
    workBrief,
    workCrew,
    async req => {
      if (req.role === 'leader') {
        capturedLeaderPrompt = req.prompt;
        capturedLeaderInstructions = req.instructions;
        return JSON.stringify({
          choice: 0,
          reason: 'Gestate a Scorcher, atomize wastepacks, and host the Sky Lantern Festival.',
          gestate_combat_mech: 'scorcher',
          atomize_toxic_wastepacks: 4,
          host_ideology_ritual: 'lantern_festival',
        });
      }
      return JSON.stringify({
        choice: 0,
        reason: 'Assign top technician to priority shift.',
        crew_speech: 'Heading to the bench now!',
      });
    },
  );
  assert(capturedLeaderPrompt.includes('"biotechIdeo"'), 'Leader prompt receives sanitized civ.biotechIdeo');
  assert(
    capturedLeaderInstructions.includes('"gestate_combat_mech"') &&
      capturedLeaderInstructions.includes('"atomize_toxic_wastepacks"') &&
      capturedLeaderInstructions.includes('"host_ideology_ritual"'),
    'leaderInstructions documents all 3 Wave 66 Leader directives',
  );
  assert(
    leaderVote.directives?.gestate_combat_mech === 'scorcher' &&
      leaderVote.directives?.atomize_toxic_wastepacks === 4 &&
      leaderVote.directives?.host_ideology_ritual === 'lantern_festival' &&
      leaderVote.used === 2,
    'Hybrid Council Leader+Crew vote parsed all 3 Wave 66 directives cleanly (used=2)',
  );

  // Suite 149: Crew attempting ANY of the 3 Wave 66 Leader directives MUST be strictly rejected!
  for (const forbiddenKey of [
    'gestate_combat_mech',
    'atomize_toxic_wastepacks',
    'host_ideology_ritual',
  ] as const) {
    let crewInvoked = false;
    const crewAttempt = await requestCouncilAdvice(
      {
        provider: 'openai',
        leaderModel: 'gpt-4o-mini',
        crewModel: 'gpt-4o-mini',
        civContext: civCtx,
      },
      workBrief,
      workCrew,
      async req => {
        if (req.role === 'leader') {
          return JSON.stringify({ choice: 0, reason: 'Steady frontier shift.' });
        }
        crewInvoked = true;
        return JSON.stringify({
          choice: 0,
          reason: 'Crew attempting forbidden Wave 66 Leader directive.',
          [forbiddenKey]: true,
        });
      },
    );
    assert(
      crewInvoked && crewAttempt.memberFailed === true && crewAttempt.worker === undefined,
      `Suite 149: Crew model genuinely invoked and strictly rejected when emitting "${forbiddenKey}"`,
    );
  }

  // =========================================================================
  // 9. Ultra-Dense <= 850 B Compact Persistence Stress (32-Char IDs Intact!)
  // =========================================================================
  const denseSt = makeWave66Colony(660240, { day: 24, adults: 8, powered: true, highPower: true, steel: 500, component: 30, meal: 80, wood: 250, silver: 500 });
  let denseBio = createBiotechXenogeneticsState({
    seed: 6680,
    day: 24,
    stockpile: { steel: 800, components: 40, medicine: 10, mechlinks: 2, basicSubcores: 6, standardSubcores: 4, highSubcores: 2 },
  });
  for (let i = 0; i < 8; i++) {
    denseBio = registerBiotechColonist(denseBio, {
      id: denseSt.pawns[i].id,
      name: denseSt.pawns[i].name,
      xenotypeName: i === 0 ? 'Sanguophage Vanguard' : 'Frontier Hussar',
      endogenes: i % 2 === 0 ? ['robust', 'great_shooting', 'slow_study'] : ['super_immune', 'darkvision'],
    }).state;
  }
  for (let i = 0; i < 5; i++) {
    denseBio = extractColonistGene(denseBio, { colonistId: denseSt.pawns[i].id, extractorPowered: true, availablePowerW: 600 }).state;
  }
  if (denseBio.genepacks.length >= 2) {
    denseBio = assembleXenogerm(denseBio, {
      name: 'Frontier Vanguard Xeno',
      genepackIds: [denseBio.genepacks[0].id, denseBio.genepacks[1].id],
      assemblerPowered: true,
      availablePowerW: 600,
      geneProcessors: 2,
      workPointsProvided: 500,
    }).state;
  }
  denseBio = assignMechanitor(denseBio, { colonistId: denseSt.pawns[0].id, consumeMechlinkItem: true }).state;
  denseBio = installBandNode(denseBio, { mechanitorId: denseSt.pawns[0].id, count: 4, availablePowerW: 1500 }).state;
  for (const mt of ['militor', 'militor', 'scorcher', 'tunneler'] as const) {
    denseBio = gestateCombatMech(denseBio, { mechanitorId: denseSt.pawns[0].id, mechType: mt, gestatorPowered: true, availablePowerW: 700 }).state;
  }
  denseBio = stepBiotechXenogeneticsDaily(denseBio, { days: 1, freezerPowered: false }).state;
  seedBiotechOnState(denseSt, denseBio, 'compact_obj', { ld: 24, hd: 22 });

  const rDenseMech = applyCivDirectives(denseSt, { gestate_combat_mech: { mechType: 'militor', mechanitorId: denseSt.pawns[0].id } });
  assert(Boolean(rDenseMech.combatMechGestated), 'Ultra-dense biotechXeno executes gestate_combat_mech cleanly');
  const denseBioBytes = utf8Bytes(denseSt.livingExpansion?.biotechXeno);
  const denseBioSaved = denseSt.livingExpansion?.biotechXeno as Record<string, unknown>;
  assert(denseBioBytes <= 850, `Ultra-dense persisted biotechXeno strictly <= 850 B (got ${denseBioBytes} B)`);
  assert(denseBioSaved.ld === 24 && denseBioSaved.hd === 22, 'Ultra-dense biotechXeno preserves ld/hd bridge metadata');
  const denseBioReload = readBiotechFromState(denseSt);
  assert(
    denseBioReload.colonists.length >= 1 &&
      denseBioReload.colonists.every(c => c.id.length === 32 && denseSt.pawns.some(p => p.id === c.id)) &&
      denseBioReload.mechs.length >= 1 &&
      denseBioReload.mechs.every(m => m.mechanitorId === denseSt.pawns[0].id && m.mechanitorId.length === 32),
    'Ultra-dense biotechXeno compaction NEVER truncates 32-char colonist IDs & preserves all mech mechanitor links',
  );

  // Ultra-dense Ideology state (8 colonists w/ 32-char IDs, Moral Guide, 2 dissenters, 3 relics with clue hashes, chronicle -> <= 850 B, 0 truncated IDs!)
  let denseIdeo = createIdeologyPreceptsState({
    seed: 6681,
    day: 24,
    creedId: 'creed_iron_frontier_guild',
    creedName: 'Iron Frontier Brotherhood',
    memes: ['transhumanist', 'collectivist', 'high_life'],
    altar: { hasAltar: true, hasIdeogram: false, roomTier: 'unbelievably_impressive', reliquarySlots: 3 },
    festivalStockpile: { meals: 0, wood: 0, silver: 0, teaBrew: 3 },
    colonists: denseSt.pawns.map((p, i) => ({
      id: p.id,
      name: p.name,
      ...(i >= 6
        ? { creedId: `creed_rival_${i}`, creedName: `Rival Sect ${i}`, certaintyPct: 40 + i }
        : { certaintyPct: 84 }),
    })),
    moralGuideId: denseSt.pawns[0].id,
  });
  for (const rid of ['solar_chalice', 'archon_codex', 'hearthstone_crown'] as const) {
    for (let c = 1; c <= 3; c++) {
      denseIdeo = advanceRelicInvestigation(denseIdeo, {
        relicId: rid,
        source: 'completed_quest',
        sourceRefId: `dense-${rid}-${c}`,
        evidenceVerified: true,
      }).state;
    }
  }
  denseIdeo = recoverSacredRelic(denseIdeo, {
    relicId: 'solar_chalice',
    expeditionPower: 95,
    availableResources: { silver: 200, meals: 20 },
    autoEnshrine: true,
  }).state;
  denseIdeo = assignMoralGuide(denseIdeo, denseSt.pawns[0].id).state;
  seedIdeoOnState(denseSt, denseIdeo, 'compact_obj', { ld: 24, hd: 21 });

  const rDenseRit = applyCivDirectives(denseSt, { host_ideology_ritual: 'relic_veneration' });
  assert(Boolean(rDenseRit.ideologyRitualHosted), 'Ultra-dense ideologyPrecepts executes host_ideology_ritual cleanly');
  const denseIdeoBytes = utf8Bytes(denseSt.livingExpansion?.ideologyPrecepts);
  const denseIdeoSaved = denseSt.livingExpansion?.ideologyPrecepts as Record<string, unknown>;
  assert(denseIdeoBytes <= 850, `Ultra-dense persisted ideologyPrecepts strictly <= 850 B (got ${denseIdeoBytes} B)`);
  assert(denseIdeoSaved.ld === 24 && denseIdeoSaved.hd === 21, 'Ultra-dense ideologyPrecepts preserves ld/hd bridge metadata');
  const denseIdeoReload = readIdeoFromState(denseSt);
  assert(
    denseIdeoReload.moralGuideId === denseSt.pawns[0].id &&
      denseIdeoReload.colonists.length >= 1 &&
      denseIdeoReload.colonists.every(c => c.id.length === 32 && denseSt.pawns.some(p => p.id === c.id)),
    'Ultra-dense ideologyPrecepts compaction preserves 32-char Moral Guide ID & NEVER truncates colonist IDs',
  );

  // Verify enshrineSacredRelic export usage integrity check
  const enshrineTestSt = makeRichRelicCluesState(denseSt, { day: 24, relicId: 'archon_codex', clues: 3, withAltar: true });
  const recOnly = recoverSacredRelic(enshrineTestSt, {
    relicId: 'archon_codex',
    expeditionPower: 95,
    availableResources: { silver: 200, meals: 20 },
    autoEnshrine: false,
  });
  const enshRes = enshrineSacredRelic(recOnly.state, 'archon_codex');
  assert(enshRes.result.ok && enshRes.result.enshrinedCount === 1, 'Recovered relic enshrines cleanly on consecrated Altar');

  // Verify computeMechanitorBandwidth stays consistent after dense reload
  const bwReload = computeMechanitorBandwidth(denseBioReload, denseSt.pawns[0].id);
  assert(bwReload.isMechanitor && bwReload.totalBandwidth >= 18 && bwReload.usedBandwidth >= 1, 'Reloaded dense Mechanitor Bandwidth remains consistent');

  assert(assertions >= 120, `Wave 66 test suite has >= 120 assertions (got ${assertions})`);

  return {
    passed: true,
    assertions,
    summary:
      `Wave 66 Track 3 Autopilot Biotech/Ideology Care & Leader LLM Directives (earlyBrief=${earlyBriefLen}<=1600, maxStressBrief=${stressJson.length}<=1650, denseBiotech=${denseBioBytes}B<=850B, denseIdeo=${denseIdeoBytes}B<=850B): stepAutopilotBiotechAndIdeologyCare wired into stepAutoIndustry (Day 1-9 untouched, Suite 61/64/106/110/295/304/358/364/374/378/386 & weaponQueue/care/raid/fire/reserve shields, Priority 1 Day 10+ >=800W Wastepack Atomizer, Priority 2 Day 12+ Mechanitor assignment & militor->scorcher->tunneler progression with real Steel/Components/Subcore debits, Priority 3 Day 12+ paid Lantern Festival / Moral Guide conversion / 3-clue Sacred Relic recovery with unnerfed guardians), compact read-only civ.biotechIdeo telemetry (Suite 108 zero-mutation & zero-PII/secret), and 3 paid atomic-rollback Leader-only directives (gestate_combat_mech, atomize_toxic_wastepacks, host_ideology_ritual) with strict Suite 149 Crew isolation, Suite 137 Hybrid Council intact, 32-char ID preservation, zero liveRuntimeBridge imports, zero non-seeded RNG & zero raw snake_case`,
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('wave66AutoLlmBiotechIdeo');

if (isCli) {
  runWave66AutoLlmBiotechIdeoTests()
    .then(res => {
      console.log(`PASS [wave66AutoLlmBiotechIdeo]: ${res.assertions} assertions — ${res.summary}`);
      process.exit(0);
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
