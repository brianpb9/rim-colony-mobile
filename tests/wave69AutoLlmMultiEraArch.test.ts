import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_LEADER_VOTE_KEYS,
  LEADER_COMMISSION_WING_MIN_DAY,
  LEADER_INSULATE_BIOME_ROOMS_MIN_DAY,
  LEADER_UPGRADE_ARCH_TIER_MIN_DAY,
  WAVE69_COMPACT_MAX_BYTES,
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
  AUTO_MULTI_ERA_ARCH_COMPACT_MAX_BYTES,
  AUTO_MULTI_ERA_ARCH_FREEZING_TEMP_C,
  AUTO_MULTI_ERA_ARCH_MIN_DAY,
  AUTO_MULTI_ERA_ARCH_MIN_MEALS,
  AUTO_MULTI_ERA_ARCH_RESERVE_FLOORS,
  releaseIndustry,
  setIndustryPaused,
  stepAutoIndustry,
  stepAutopilotMultiEraArchitecture,
} from '../src/game/autoIndustry';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  createAlienTechAscensionState,
  serializeAlienTechAscension,
} from '../src/game/systems/alienTechAscension';
import {
  awakenVoidMonolith,
  buildContainmentCell,
  captureAnomalyEntity,
  createInitialAnomalyOdysseyState,
  installOrUpgradeGravshipModule,
  refuelGravship,
  serializeAnomalyOdysseyState,
} from '../src/game/systems/anomalyOdysseyFrontier';
import {
  CIVILIZATION_WING_CATALOG,
  CIVILIZATION_WING_IDS,
  MULTI_ERA_ARCHITECTURE_SAVE_VERSION,
  MULTI_ERA_BIOME_PROFILES,
  MULTI_ERA_MATERIAL_TIERS,
  commissionWingConstruction,
  createMultiEraArchitectureState,
  deserializeMultiEraArchitectureFromSave,
  evaluateArchitecturalUpgradeCost,
  serializeMultiEraArchitectureForSave,
  stepMultiEraArchitectureDaily,
  type CivilizationWingId,
  type MultiEraArchitectureState,
  type MultiEraBiome,
} from '../src/game/systems/architecturalEvolution';
import {
  buildCommsStructure,
  createInitialCommsOrbitalPodsState,
  generateOrbitalTradeShip,
  serializeCommsOrbitalPodsState,
} from '../src/game/systems/commsOrbitalPods';
import {
  buildForbiddenInvention,
  createInitialEmergentSandboxState,
  registerExiledLeader,
  stepExiledNemeses,
} from '../src/game/systems/emergentSandboxEvents';
import {
  assignOrEvolveColonistLifeGoal,
  createFreeThinkingSimMindsState,
  generateAutonomousSimProposal,
  serializeFreeThinkingSimMindsForSave,
} from '../src/game/systems/freeThinkingSimMinds';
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
  assignMechanitor,
  createBiotechXenogeneticsState,
  gestateCombatMech,
  registerBiotechColonist,
  serializeBiotechXenogeneticsForSave,
} from '../src/game/systems/rimworldBiotechXenogenetics';
import {
  createCrossDlcSynergyState,
  serializeCrossDlcSynergyForSave,
  summonMechanoidBoss,
} from '../src/game/systems/rimworldCrossDlcSynergy';
import {
  advanceRelicInvestigation,
  assignMoralGuide,
  createIdeologyPreceptsState,
  recoverSacredRelic,
  serializeIdeologyPreceptsForSave,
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
import type { GameState, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import { awardFrontierRelic, generateArtisanContract, stepRegionalMarketCycle } from '../src/game/world/livingWorld';

type Wave69ExpandedState = GameState & {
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

function buildEnclosedShelterWithHeat(s: GameState, ox: number, oy: number): void {
  // 5x5 enclosed cabin with door, beds, and heater so shelteredBeds >= 2 & hasIndoorHeat === true
  for (let dy = 0; dy < 5; dy++) {
    for (let dx = 0; dx < 5; dx++) {
      const tx = ox + dx;
      const ty = oy + dy;
      const isEdge = dx === 0 || dy === 0 || dx === 4 || dy === 4;
      if (isEdge) {
        placeStructure(s, tx, ty, dx === 2 && dy === 4 ? 'door' : 'wood_wall');
      } else {
        const tile = s.tiles[ty]?.[tx];
        if (tile) {
          tile.floor = 'wood_floor';
          tile.structure = null;
        }
      }
    }
  }
  placeStructure(s, ox + 1, oy + 1, 'bed');
  placeStructure(s, ox + 2, oy + 1, 'bed');
  placeStructure(s, ox + 3, oy + 1, 'bed');
  placeStructure(s, ox + 1, oy + 2, 'heater');
  placeStructure(s, ox + 3, oy + 2, 'campfire');
}

function makeWave69Colony(
  seed: number,
  opts?: {
    day?: number;
    biome?: MultiEraBiome;
    season?: GameState['season'];
    hour?: number;
    adults?: number;
    wood?: number;
    stone?: number;
    steel?: number;
    component?: number;
    silver?: number;
    meal?: number;
    raw_food?: number;
    medicine?: number;
    wearParkas?: boolean;
    withPowerW?: 'none' | 'low' | 'high';
    withShelter?: boolean;
    workTargets?: boolean;
    extraTechs?: readonly string[];
  },
): Wave69ExpandedState {
  const biome = opts?.biome ?? 'temperate';
  const s = runWithClock({ rng: seed, sequence: 169000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave69 Citadel ${seed}`,
      biome,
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
  ) as Wave69ExpandedState;

  const lx = s.landing?.x ?? Math.floor(s.width / 2);
  const ly = s.landing?.y ?? Math.floor(s.height / 2);
  clearArea(s, lx, ly, 14);

  const desiredAdults = Math.max(3, opts?.adults ?? 4);
  const crew = s.pawns.filter(p => p.faction === 'colony' && !p.dead).slice(0, desiredAdults);
  while (crew.length < desiredAdults) {
    const idx = crew.length;
    const used = new Set(crew.map(p => p.name));
    crew.push(
      runWithClock({ rng: seed + idx * 19, sequence: 169500 + idx, remainder: 0 }, () =>
        createColonist(lx + ((idx % 4) - 2), ly + 2 + Math.floor(idx / 4), idx, 'rifle', used),
      ),
    );
  }
  s.pawns = crew;

  const cleanNames = ['Mira', 'Bram', 'Dax', 'Lina', 'Soren', 'Kira'];
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.id = make32CharColId(`w69${seed % 997}`, i + 1);
    p.name = cleanNames[i % cleanNames.length] + (i >= cleanNames.length ? ` ${i}` : '');
    p.faction = 'colony';
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.isYouth = false;
    p.age = 25 + i;
    p.hp = 100;
    p.maxHp = 100;
    p.bleeding = 0;
    p.food = 90;
    p.rest = 90;
    p.mood = 75;
    p.mentalBreakUntil = 0;
    p.x = lx - 2 + (i % 4);
    p.y = ly + 2 + Math.floor(i / 4);
    p.job = { type: 'idle', label: 'Idle' };
    p.weapon = 'rifle';
    p.hasArmor = true;
    p.skills.construction = 12 + (i % 4);
    p.skills.intellectual = 11 + (i % 4);
    p.skills.shooting = 10 + (i % 3);
    p.roles = {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: true,
    };
    p.priorities = {
      builder: 2,
      miner: 2,
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 2,
      researcher: 2,
    };
    if (opts?.wearParkas) {
      p.worn = {
        id: `parka-${i}`,
        maker: p.id,
        madeFor: p.id,
        tint: '#94a3b8',
        condition: 95,
        pattern: 'parka',
      };
    } else {
      p.worn = undefined;
    }
    p.isMayor = i === 0;
  }
  s.mayorId = s.pawns[0].id;

  if (opts?.withShelter) {
    buildEnclosedShelterWithHeat(s, lx - 6, ly - 6);
  } else {
    placeStructure(s, lx - 4, ly - 2, 'campfire');
    placeStructure(s, lx - 3, ly - 2, 'bed');
    placeStructure(s, lx - 2, ly - 2, 'bed');
    placeStructure(s, lx - 1, ly - 2, 'bed');
    placeStructure(s, lx, ly - 2, 'bed');
  }
  placeStructure(s, lx + 2, ly - 2, 'research_bench');

  if (opts?.withPowerW === 'low') {
    // 1 solar_panel -> ~420W daytime; add 2 heaters/lamps to drop net below 220W
    placeStructure(s, lx + 4, ly - 4, 'solar_panel');
    placeStructure(s, lx + 5, ly - 4, 'cooler');
    placeStructure(s, lx + 6, ly - 4, 'heater');
  } else if (opts?.withPowerW === 'high') {
    // 2 chemfuel generators (~2000W) + 2 solar panels (~840W) -> plenty of surplus for any wing (up to 520W)
    placeStructure(s, lx + 4, ly - 4, 'chemfuel_generator');
    placeStructure(s, lx + 5, ly - 4, 'chemfuel_generator');
    placeStructure(s, lx + 6, ly - 4, 'solar_panel');
    placeStructure(s, lx + 7, ly - 4, 'solar_panel');
  }

  if (opts?.workTargets) {
    const tTree1 = s.tiles[ly + 4]?.[lx + 4];
    const tTree2 = s.tiles[ly + 4]?.[lx + 5];
    if (tTree1) {
      tTree1.natural = 'tree';
      tTree1.naturalHp = 35;
      tTree1.designation = 'chop';
    }
    if (tTree2) {
      tTree2.natural = 'tree';
      tTree2.naturalHp = 35;
      tTree2.designation = 'chop';
    }
    const tRock1 = s.tiles[ly + 5]?.[lx + 4];
    const tRock2 = s.tiles[ly + 5]?.[lx + 5];
    if (tRock1) {
      tRock1.natural = 'rock';
      tRock1.naturalHp = 40;
      tRock1.designation = 'mine';
    }
    if (tRock2) {
      tRock2.natural = 'steel_ore';
      tRock2.naturalHp = 40;
      tRock2.designation = 'mine';
    }
  }

  s.day = opts?.day ?? 14;
  s.season = opts?.season ?? 'spring';
  s.hour = opts?.hour ?? 13;
  s.timeOfDay = 0.5;
  s.gameTime = 900 + s.day * 40;
  s.resources.wood = opts?.wood ?? 320;
  s.resources.stone = opts?.stone ?? 320;
  s.resources.steel = opts?.steel ?? 450;
  s.resources.component = opts?.component ?? 30;
  s.resources.silver = opts?.silver ?? 900;
  s.resources.meal = opts?.meal ?? 45;
  s.resources.raw_food = opts?.raw_food ?? 40;
  s.resources.medicine = opts?.medicine ?? 10;

  if (opts?.extraTechs) {
    const unlockedRec = s.research.unlocked as Record<string, boolean>;
    for (const tech of opts.extraTechs) {
      unlockedRec[tech] = true;
    }
  }

  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.defense = null;
  s.care = { active: false, triageIds: [] } as unknown as GameState['care'];
  s.weather = { type: 'clear', label: 'Clear', until: s.gameTime + 600, intensity: 0 };

  activateAutopilot(s);
  startHandsFree(s);
  setIndustryPaused(s, false);
  releaseIndustry(s);
  markGridDirty(s);
  return s;
}

function seedMultiEraArchOnState(
  s: Wave69ExpandedState,
  arch: MultiEraArchitectureState,
  format: 'compact_obj' | 'rich_obj' | 'wrapped_obj' | 'string' | 'full_obj' = 'compact_obj',
  bridgeMeta?: { ld?: number; hd?: number },
): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  const compactStr = serializeMultiEraArchitectureForSave(arch, { compact: true });
  const richStr = serializeMultiEraArchitectureForSave(arch, { compact: false });
  if (format === 'string') {
    s.livingExpansion.multiEraArch = compactStr;
  } else if (format === 'wrapped_obj') {
    const wrapped: Record<string, unknown> = {
      v: MULTI_ERA_ARCHITECTURE_SAVE_VERSION,
      d: Math.max(1, Math.floor(arch.day)),
      p: JSON.parse(compactStr),
    };
    if (bridgeMeta?.ld !== undefined) wrapped.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) wrapped.hd = bridgeMeta.hd;
    s.livingExpansion.multiEraArch = wrapped;
  } else if (format === 'rich_obj') {
    const obj = JSON.parse(richStr) as Record<string, unknown>;
    if (bridgeMeta?.ld !== undefined) obj.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) obj.hd = bridgeMeta.hd;
    s.livingExpansion.multiEraArch = obj;
  } else if (format === 'full_obj') {
    s.livingExpansion.multiEraArch = arch;
  } else {
    const obj = JSON.parse(compactStr) as Record<string, unknown>;
    if (bridgeMeta?.ld !== undefined) obj.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) obj.hd = bridgeMeta.hd;
    s.livingExpansion.multiEraArch = obj;
  }
}

function readMultiEraArchFromState(s: Wave69ExpandedState): MultiEraArchitectureState {
  const raw = s.livingExpansion?.multiEraArch;
  if (!raw) return createMultiEraArchitectureState();
  if (typeof raw === 'string') return deserializeMultiEraArchitectureFromSave(raw);
  if (typeof raw === 'object' && 'p' in (raw as Record<string, unknown>)) {
    return deserializeMultiEraArchitectureFromSave((raw as Record<string, unknown>).p);
  }
  return deserializeMultiEraArchitectureFromSave(raw);
}

export async function runWave69AutoLlmMultiEraArchTests(): Promise<{
  passed: number;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const assert = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 69 Track 3 test failed (#${assertions}): ${msg}`);
    }
  };

  // =========================================================================
  // 1. Source Hygiene & Architectural Invariants (0 Bridge Imports, 0 Math.random)
  // =========================================================================
  const rootDir = path.resolve(process.cwd());
  const autoSrc = fs.readFileSync(path.join(rootDir, 'src/game/autoIndustry.ts'), 'utf8');
  const adviserSrc = fs.readFileSync(path.join(rootDir, 'src/game/ai/adviser.ts'), 'utf8');
  const testSrc = fs.readFileSync(path.join(rootDir, 'tests/wave69AutoLlmMultiEraArch.test.ts'), 'utf8');

  const nonSeededRngRe = new RegExp('\\bMath\\.' + 'random\\s*\\(');
  const bridgeRefToken = ['live', 'Runtime', 'Bridge'].join('');
  assert(!autoSrc.includes(bridgeRefToken), 'autoIndustry.ts has ZERO runtime bridge imports/references');
  assert(!adviserSrc.includes(bridgeRefToken), 'adviser.ts has ZERO runtime bridge imports/references');
  assert(!nonSeededRngRe.test(autoSrc), 'autoIndustry.ts has 0 non-seeded RNG calls');
  assert(!nonSeededRngRe.test(adviserSrc), 'adviser.ts has 0 non-seeded RNG calls');
  assert(!nonSeededRngRe.test(testSrc), 'tests/wave69AutoLlmMultiEraArch.test.ts has 0 non-seeded RNG calls');

  assert(
    AUTO_MULTI_ERA_ARCH_MIN_DAY === 10 &&
      AUTO_MULTI_ERA_ARCH_MIN_MEALS === 12 &&
      AUTO_MULTI_ERA_ARCH_FREEZING_TEMP_C === 2 &&
      AUTO_MULTI_ERA_ARCH_COMPACT_MAX_BYTES === 850 &&
      WAVE69_COMPACT_MAX_BYTES === 850,
    'Wave 69 Autopilot/Adviser gates and <= 850 B compact byte caps exported accurately',
  );
  assert(
    AUTO_MULTI_ERA_ARCH_RESERVE_FLOORS.wood === 30 &&
      AUTO_MULTI_ERA_ARCH_RESERVE_FLOORS.stone === 25 &&
      AUTO_MULTI_ERA_ARCH_RESERVE_FLOORS.steel === 25 &&
      AUTO_MULTI_ERA_ARCH_RESERVE_FLOORS.component === 2 &&
      AUTO_MULTI_ERA_ARCH_RESERVE_FLOORS.silver === 40,
    'Autopilot reserve floors strictly enforce Wood>=30, Stone>=25, Steel>=25, Component>=2, Silver>=40',
  );
  assert(
    LEADER_UPGRADE_ARCH_TIER_MIN_DAY === 10 &&
      LEADER_COMMISSION_WING_MIN_DAY === 10 &&
      LEADER_INSULATE_BIOME_ROOMS_MIN_DAY === 10,
    'All 3 Wave 69 Leader directive day gates are Day 10+',
  );
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('upgrade_architectural_tier') &&
      ALLOWED_LEADER_VOTE_KEYS.has('commission_megastructure_wing') &&
      ALLOWED_LEADER_VOTE_KEYS.has('insulate_biome_rooms'),
    'ALLOWED_LEADER_VOTE_KEYS exposes all 3 Wave 69 Leader-only directives',
  );

  // =========================================================================
  // 2. Day 1-9 Zero-Touch & Strict Safety Shields
  // =========================================================================
  for (const earlyDay of [1, 5, 9]) {
    const earlySt = makeWave69Colony(69001 + earlyDay, {
      day: earlyDay,
      biome: 'tundra',
      wearParkas: true,
      extraTechs: ['stonecutting'],
    });
    seedMultiEraArchOnState(
      earlySt,
      createMultiEraArchitectureState({ seed: 6901, day: earlyDay, biome: 'tundra', totalRoomCount: 4 }),
    );
    const snapBefore = JSON.stringify(earlySt);
    const rEarly = stepAutopilotMultiEraArchitecture(earlySt);
    assert(
      !rEarly.acted && rEarly.reason === 'day_gate' && JSON.stringify(earlySt) === snapBefore,
      `Day ${earlyDay} strictly untouched by stepAutopilotMultiEraArchitecture (zero mutation)`,
    );
    const rEarlyExplicit = stepAutopilotMultiEraArchitecture(earlySt, earlyDay);
    assert(
      !rEarlyExplicit.acted && rEarlyExplicit.reason === 'day_gate' && JSON.stringify(earlySt) === snapBefore,
      `Explicit day=${earlyDay} strictly blocked with zero mutation`,
    );
  }

  // Day 14 without livingExpansion.multiEraArch -> strictly zero-touch!
  const noArchSt = makeWave69Colony(69010, { day: 14, extraTechs: ['stonecutting'] });
  const snapNoArch = JSON.stringify(noArchSt);
  const rNoArch = stepAutopilotMultiEraArchitecture(noArchSt);
  assert(
    !rNoArch.acted && rNoArch.reason === 'no_multi_era_arch_state' && JSON.stringify(noArchSt) === snapNoArch,
    'Day 14+ colony without livingExpansion.multiEraArch is strictly untouched',
  );

  // Safety Shields: care.active, disabled Autopilot, pendingEvent, active raid, active fire,
  // severe food shortage (<12 meals), active weaponQueue, missing winter coats in freezing temps, injured crew, gameOver
  const shSt = makeWave69Colony(69011, {
    day: 14,
    biome: 'temperate',
    wood: 400,
    stone: 400,
    steel: 400,
    component: 20,
    silver: 600,
    meal: 30,
    extraTechs: ['stonecutting'],
  });
  seedMultiEraArchOnState(shSt, createMultiEraArchitectureState({ seed: 6911, day: 14, biome: 'temperate' }));

  shSt.care = { active: true, triageIds: [shSt.pawns[0].id] } as unknown as GameState['care'];
  assert(stepAutopilotMultiEraArchitecture(shSt).reason === 'care_active', 'Suite 61 s.care.active blocks Multi-Era Autopilot');
  shSt.care = { active: false, triageIds: [] } as unknown as GameState['care'];

  shSt.autopilot = { enabled: false };
  assert(stepAutopilotMultiEraArchitecture(shSt).reason === 'not_permitted', 'Disabled Autopilot blocks Multi-Era Autopilot');
  activateAutopilot(shSt);

  shSt.pendingEvent = { id: 'ev_w69' } as unknown as GameState['pendingEvent'];
  assert(stepAutopilotMultiEraArchitecture(shSt).reason === 'pending_modal', 'Pending modal blocks Multi-Era Autopilot');
  shSt.pendingEvent = null;

  shSt.defense = { active: true } as unknown as GameState['defense'];
  assert(stepAutopilotMultiEraArchitecture(shSt).reason === 'active_raid', 'Active defense raid blocks Multi-Era Autopilot');
  shSt.defense = null;

  const fireTile = shSt.tiles[shSt.landing!.y + 2][shSt.landing!.x + 2];
  fireTile.fire = 0.85;
  markGridDirty(shSt);
  assert(stepAutopilotMultiEraArchitecture(shSt).reason === 'active_fire', 'Active fire blocks Multi-Era Autopilot');
  fireTile.fire = 0;
  markGridDirty(shSt);

  shSt.resources.meal = 11;
  assert(stepAutopilotMultiEraArchitecture(shSt).reason === 'food_shortage', 'Severe food shortage (meals=11 < 12) blocks Multi-Era Autopilot');
  shSt.resources.meal = 12;

  placeStructure(shSt, shSt.landing!.x - 1, shSt.landing!.y + 2, 'table');
  markGridDirty(shSt);
  const qBow = queueWeapon(shSt, 'bow');
  assert(Boolean(qBow), 'Queued real bow onto weaponQueue');
  assert(stepAutopilotMultiEraArchitecture(shSt).reason === 'weapon_queue_shield', 'Active weaponQueue blocks Multi-Era Autopilot');
  shSt.weaponOrders = undefined;

  // Freezing temps without winter coats -> blocked by winter_coat_shield!
  shSt.season = 'winter';
  shSt.hour = 2; // temperate winter midnight = 19 - 14 - 6 = -1 C (<= 2 C!)
  shSt.pawns[0].worn = undefined;
  assert(stepAutopilotMultiEraArchitecture(shSt).reason === 'winter_coat_shield', 'Missing winter coats in freezing temps (-1 C) blocks Multi-Era Autopilot');
  // Equipping winter coats clears the shield!
  for (const p of shSt.pawns) {
    p.worn = { id: `c-${p.id}`, maker: p.id, madeFor: p.id, tint: '#64748b', condition: 92, pattern: 'parka' };
  }
  shSt.season = 'spring';
  shSt.hour = 13;

  // Injured/downed colonist -> blocked by unsafe!
  shSt.pawns[1].downed = true;
  assert(stepAutopilotMultiEraArchitecture(shSt).reason === 'unsafe', 'Downed colonist blocks Multi-Era Autopilot');
  shSt.pawns[1].downed = false;

  shSt.gameOver = true;
  assert(stepAutopilotMultiEraArchitecture(shSt).reason === 'game_ended', 'gameOver blocks Multi-Era Autopilot');
  shSt.gameOver = false;

  // =========================================================================
  // 3. Strict Reserve Shields (Wood>=30, Stone>=25, Steel>=25, Comp>=2, Silver>=40)
  // =========================================================================
  // 3A. Wood reserve shield (Tundra insulation needs 12 Wood/room -> 41 Wood leaves 29 < 30 -> blocked!)
  const resWoodSt = makeWave69Colony(69012, {
    day: 14,
    biome: 'tundra',
    wearParkas: true,
    wood: 41,
    stone: 200,
    steel: 200,
    component: 10,
    silver: 200,
  });
  seedMultiEraArchOnState(resWoodSt, createMultiEraArchitectureState({ seed: 6912, day: 14, biome: 'tundra', totalRoomCount: 1 }));
  const rResWoodFail = stepAutopilotMultiEraArchitecture(resWoodSt);
  assert(
    !rResWoodFail.acted && rResWoodFail.reason === 'insufficient_reserves' && resWoodSt.resources.wood === 41,
    'Wood reserve shield blocks spend that would leave Wood=29 (< 30) with 0 debit',
  );
  resWoodSt.resources.wood = 42; // 42 - 12 = 30 exact!
  const rResWoodOk = stepAutopilotMultiEraArchitecture(resWoodSt);
  assert(
    rResWoodOk.acted && rResWoodOk.kind === 'insulate_biome_rooms' && resWoodSt.resources.wood === 30,
    'Exact Wood reserve floor (42 - 12 = 30) permits Tundra insulation cleanly',
  );

  // 3B. Stone reserve shield (Wood->Stone for 10 tiles = 60 Stone, 20 Silver -> 84 Stone leaves 24 < 25 -> blocked!)
  const resStoneSt = makeWave69Colony(69013, {
    day: 14,
    wood: 100,
    stone: 84,
    steel: 100,
    component: 10,
    silver: 200,
    extraTechs: ['stonecutting'],
  });
  seedMultiEraArchOnState(resStoneSt, createMultiEraArchitectureState({ seed: 6913, day: 14, upgradedTileCount: 10 }));
  const rResStoneFail = stepAutopilotMultiEraArchitecture(resStoneSt);
  assert(
    !rResStoneFail.acted && rResStoneFail.reason === 'insufficient_reserves' && resStoneSt.resources.stone === 84,
    'Stone reserve shield blocks spend leaving Stone=24 (< 25) with 0 debit',
  );
  resStoneSt.resources.stone = 85; // 85 - 60 = 25 exact!
  const rResStoneOk = stepAutopilotMultiEraArchitecture(resStoneSt);
  assert(
    rResStoneOk.acted && rResStoneOk.kind === 'upgrade_material_tier' && resStoneSt.resources.stone === 25,
    'Exact Stone reserve floor (85 - 60 = 25) permits Stone upgrade cleanly',
  );

  // 3C. Steel, Component & Silver reserve shields (Stone->Steel for 4 tiles = 40 Steel, 4 Comp, 24 Silver)
  const resMidSt = makeWave69Colony(69014, {
    day: 20,
    wood: 100,
    stone: 100,
    steel: 64, // 64 - 40 = 24 < 25!
    component: 10,
    silver: 200,
    extraTechs: ['stonecutting', 'electricity', 'metallurgy'],
  });
  seedMultiEraArchOnState(
    resMidSt,
    createMultiEraArchitectureState({ seed: 6914, day: 20, currentMaterialTier: 'stone', upgradedTileCount: 4 }),
  );
  assert(
    stepAutopilotMultiEraArchitecture(resMidSt).reason === 'insufficient_reserves' && resMidSt.resources.steel === 64,
    'Steel reserve shield blocks spend leaving Steel=24 (< 25) with 0 debit',
  );
  resMidSt.resources.steel = 65; // exact 25 remaining
  resMidSt.resources.component = 5; // 5 - 4 = 1 < 2!
  assert(
    stepAutopilotMultiEraArchitecture(resMidSt).reason === 'insufficient_reserves' && (resMidSt.resources.component ?? 0) === 5,
    'Component reserve shield blocks spend leaving Component=1 (< 2) with 0 debit',
  );
  resMidSt.resources.component = 6; // exact 2 remaining
  resMidSt.resources.silver = 63; // 63 - 24 = 39 < 40!
  assert(
    stepAutopilotMultiEraArchitecture(resMidSt).reason === 'insufficient_reserves' && resMidSt.resources.silver === 63,
    'Silver reserve shield blocks spend leaving Silver=39 (< 40) with 0 debit',
  );
  resMidSt.resources.silver = 64; // exact 40 remaining
  const rResMidOk = stepAutopilotMultiEraArchitecture(resMidSt);
  assert(
    rResMidOk.acted &&
      rResMidOk.kind === 'upgrade_material_tier' &&
      rResMidOk.toTier === 'steel' &&
      resMidSt.resources.steel === 25 &&
      (resMidSt.resources.component ?? 0) === 2 &&
      resMidSt.resources.silver === 40,
    'Exact Steel=25, Component=2, Silver=40 reserve floors permit Stone->Steel cleanly',
  );

  // =========================================================================
  // 4. Priority 1: Harsh Biome (Tundra & Desert) Thermal Insulation Priority + Cooldown
  // =========================================================================
  // 4A. Tundra: Priority 1 preempts Priority 2 (Stone upgrade) & Priority 3 (Wing), spends exact real Tundra cost, 1 action/day cooldown!
  const tundraSt = makeWave69Colony(69020, {
    day: 14,
    biome: 'tundra',
    wearParkas: true,
    withPowerW: 'high',
    wood: 200,
    stone: 350,
    steel: 300,
    component: 20,
    silver: 600,
    extraTechs: ['stonecutting', 'electricity', 'medicine_craft'],
  });
  seedMultiEraArchOnState(
    tundraSt,
    createMultiEraArchitectureState({
      seed: 6920,
      day: 14,
      biome: 'tundra',
      totalRoomCount: 4,
      insulatedRoomCount: 0,
      upgradedTileCount: 12,
    }),
    'compact_obj',
    { ld: 14, hd: 13 },
  );
  const tCostPerRoom = MULTI_ERA_BIOME_PROFILES.tundra.perRoomInsulationCost;
  const rTun1 = stepAutopilotMultiEraArchitecture(tundraSt);
  assert(
    rTun1.acted &&
      rTun1.kind === 'insulate_biome_rooms' &&
      rTun1.biome === 'tundra' &&
      rTun1.roomsInsulated === 4 &&
      tundraSt.resources.wood === 200 - tCostPerRoom.wood * 4 &&
      tundraSt.resources.stone === 350 - tCostPerRoom.stone * 4 &&
      tundraSt.resources.steel === 300 - tCostPerRoom.steel * 4 &&
      tundraSt.resources.silver === 600 - tCostPerRoom.silver * 4,
    `Tundra Priority 1 preempted tier upgrade and insulated 4 rooms (${rTun1.note})`,
  );
  assert(!RAW_SNAKE_CASE_RE.test(rTun1.note ?? ''), `Tundra insulation note is 100% plain English (${rTun1.note})`);
  const tunSavedObj = tundraSt.livingExpansion?.multiEraArch as Record<string, unknown>;
  assert(
    utf8Bytes(tunSavedObj) <= 850 && tunSavedObj.ld === 14 && tunSavedObj.hd === 13,
    `Tundra persisted multiEraArch <= 850 B (${utf8Bytes(tunSavedObj)} B) preserving ld/hd`,
  );
  assert(
    readMultiEraArchFromState(tundraSt).insulatedRoomCount === 4,
    'Persisted Tundra state reflects 4/4 insulated rooms',
  );

  // Same colony day cooldown blocks immediate Priority 2!
  const rTunCd = stepAutopilotMultiEraArchitecture(tundraSt, 14);
  assert(!rTunCd.acted && rTunCd.reason === 'cooldown', '1 action per colony day cooldown blocks second action on Day 14');

  // Next day (Day 15): rooms are now insulated -> Priority 2 upgrades Wood -> Stone!
  tundraSt.day = 15;
  const rTun2 = stepAutopilotMultiEraArchitecture(tundraSt, 15);
  assert(
    rTun2.acted && rTun2.kind === 'upgrade_material_tier' && rTun2.fromTier === 'wood' && rTun2.toTier === 'stone',
    `Day 15 Tundra advances to Priority 2 Stone upgrade once rooms insulated (${rTun2.note})`,
  );

  // 4B. Desert: zero scarce wood spent (`wood: 5` stays 5!) & partial batching above Stone floor
  const desertSt = makeWave69Colony(69021, {
    day: 14,
    biome: 'desert',
    wood: 5, // scarce desert wood; desert insulation uses 0 wood!
    stone: 55, // spendable stone = 55 - 25 = 30 -> affords floor(30 / 12) = 2 rooms out of 4!
    steel: 120,
    component: 0, // 0 components needed for insulation!
    silver: 140,
  });
  seedMultiEraArchOnState(
    desertSt,
    createMultiEraArchitectureState({ seed: 6921, day: 14, biome: 'desert', totalRoomCount: 4, insulatedRoomCount: 0 }),
  );
  const dCostPerRoom = MULTI_ERA_BIOME_PROFILES.desert.perRoomInsulationCost;
  const rDes1 = stepAutopilotMultiEraArchitecture(desertSt);
  assert(
    rDes1.acted &&
      rDes1.kind === 'insulate_biome_rooms' &&
      rDes1.biome === 'desert' &&
      rDes1.roomsInsulated === 2 &&
      desertSt.resources.wood === 5 &&
      desertSt.resources.stone === 55 - dCostPerRoom.stone * 2 &&
      desertSt.resources.stone >= AUTO_MULTI_ERA_ARCH_RESERVE_FLOORS.stone &&
      desertSt.resources.steel === 120 - dCostPerRoom.steel * 2 &&
      desertSt.resources.silver === 140 - dCostPerRoom.silver * 2,
    `Desert Priority 1 insulated 2/4 rooms above Stone floor with 0 scarce Wood spent (${rDes1.note})`,
  );
  assert(!RAW_SNAKE_CASE_RE.test(rDes1.note ?? ''), 'Desert insulation note has 0 raw snake_case');

  // =========================================================================
  // 5. Priority 2: Full 5-Tier Sequential Progression (Wood -> Stone -> Steel -> Bio-Alloy -> Crystal-Alloy)
  // =========================================================================
  const progSt = makeWave69Colony(69030, {
    day: 12,
    wood: 200,
    stone: 500,
    steel: 1200,
    component: 160,
    silver: 3000,
    extraTechs: ['stonecutting', 'electricity', 'metallurgy'],
  });
  seedMultiEraArchOnState(
    progSt,
    createMultiEraArchitectureState({ seed: 6930, day: 12, currentMaterialTier: 'wood', upgradedTileCount: 10 }),
  );

  // Step 1: wood -> stone (Day 12)
  const costStone = evaluateArchitecturalUpgradeCost('wood', 'stone', 10).totalCost;
  const stonePre1 = progSt.resources.stone;
  const silverPre1 = progSt.resources.silver;
  const rProg1 = stepAutopilotMultiEraArchitecture(progSt, 12);
  assert(
    rProg1.acted &&
      rProg1.kind === 'upgrade_material_tier' &&
      rProg1.fromTier === 'wood' &&
      rProg1.toTier === 'stone' &&
      progSt.resources.stone === stonePre1 - costStone.stone &&
      progSt.resources.silver === silverPre1 - costStone.silver &&
      readMultiEraArchFromState(progSt).currentMaterialTier === 'stone',
    `Tier 1->2 Wood->Stone succeeded with exact real debits (${rProg1.note})`,
  );

  // Step 2: stone -> steel (Day 13)
  progSt.day = 13;
  const costSteel = evaluateArchitecturalUpgradeCost('stone', 'steel', 10).totalCost;
  const steelPre2 = progSt.resources.steel;
  const compPre2 = progSt.resources.component ?? 0;
  const silverPre2 = progSt.resources.silver;
  const rProg2 = stepAutopilotMultiEraArchitecture(progSt, 13);
  assert(
    rProg2.acted &&
      rProg2.kind === 'upgrade_material_tier' &&
      rProg2.fromTier === 'stone' &&
      rProg2.toTier === 'steel' &&
      progSt.resources.steel === steelPre2 - costSteel.steel &&
      (progSt.resources.component ?? 0) === compPre2 - costSteel.component &&
      progSt.resources.silver === silverPre2 - costSteel.silver &&
      readMultiEraArchFromState(progSt).currentMaterialTier === 'steel',
    `Tier 2->3 Stone->Steel succeeded with exact real debits (${rProg2.note})`,
  );

  // Step 3 blocked without Alien Xeno-Decoding!
  progSt.day = 14;
  const rBioLocked = stepAutopilotMultiEraArchitecture(progSt, 14);
  assert(
    !rBioLocked.acted && rBioLocked.reason === 'missing_prerequisites',
    'Tier 3->4 Steel->Bio-Alloy blocked without Alien Xeno-Decoding',
  );

  // Unlock bio_alloy_wall via livingExpansion.alienAscension -> Step 3 succeeds!
  const alienBio = createAlienTechAscensionState(6930, 14);
  alienBio.unlockedTechs.push('bio_alloy_wall');
  progSt.livingExpansion!.alienAscension = JSON.parse(serializeAlienTechAscension(alienBio));
  const costBio = evaluateArchitecturalUpgradeCost('steel', 'bio_alloy', 10).totalCost;
  const steelPre3 = progSt.resources.steel;
  const compPre3 = progSt.resources.component ?? 0;
  const silverPre3 = progSt.resources.silver;
  const rProg3 = stepAutopilotMultiEraArchitecture(progSt, 14);
  assert(
    rProg3.acted &&
      rProg3.kind === 'upgrade_material_tier' &&
      rProg3.fromTier === 'steel' &&
      rProg3.toTier === 'bio_alloy' &&
      progSt.resources.steel === steelPre3 - costBio.steel &&
      (progSt.resources.component ?? 0) === compPre3 - costBio.component &&
      progSt.resources.silver === silverPre3 - costBio.silver &&
      readMultiEraArchFromState(progSt).currentMaterialTier === 'bio_alloy',
    `Tier 3->4 Steel->Bio-Alloy unlocked via alienAscension.bio_alloy_wall (${rProg3.note})`,
  );

  // Step 4 blocked without Zero-Point & Boss Chip!
  progSt.day = 15;
  alienBio.unlockedTechs.push('zero_point_generator');
  progSt.livingExpansion!.alienAscension = JSON.parse(serializeAlienTechAscension(alienBio));
  const rCryNoChip = stepAutopilotMultiEraArchitecture(progSt, 15);
  assert(
    !rCryNoChip.acted && rCryNoChip.reason === 'missing_prerequisites',
    'Tier 4->5 Bio-Alloy->Crystal-Alloy blocked without Mechanoid Boss Chip even with Zero-Point unlocked',
  );

  // Grant Nano Structuring Chip via livingExpansion.crossDlcSynergy -> Step 4 succeeds!
  const synChip = createCrossDlcSynergyState({ seed: 6930, day: 15, chips: { nano_structuring_chip: 1 } });
  progSt.livingExpansion!.crossDlcSynergy = JSON.parse(serializeCrossDlcSynergyForSave(synChip, { compact: true }));
  const costCry = evaluateArchitecturalUpgradeCost('bio_alloy', 'crystal_alloy', 10).totalCost;
  const steelPre4 = progSt.resources.steel;
  const compPre4 = progSt.resources.component ?? 0;
  const silverPre4 = progSt.resources.silver;
  const rProg4 = stepAutopilotMultiEraArchitecture(progSt, 15);
  assert(
    rProg4.acted &&
      rProg4.kind === 'upgrade_material_tier' &&
      rProg4.fromTier === 'bio_alloy' &&
      rProg4.toTier === 'crystal_alloy' &&
      progSt.resources.steel === steelPre4 - costCry.steel &&
      (progSt.resources.component ?? 0) === compPre4 - costCry.component &&
      progSt.resources.silver === silverPre4 - costCry.silver &&
      readMultiEraArchFromState(progSt).currentMaterialTier === 'crystal_alloy' &&
      readMultiEraArchFromState(progSt).activeBonuses.wallHp === 740,
    `Tier 4->5 Bio-Alloy->Crystal-Alloy succeeded with Zero-Point + Boss Chip (${rProg4.note})`,
  );
  for (const n of [rProg1.note, rProg2.note, rProg3.note, rProg4.note]) {
    assert(Boolean(n) && !RAW_SNAKE_CASE_RE.test(n!), `Tier progression note has 0 raw snake_case: "${n}"`);
  }

  // =========================================================================
  // 6. Priority 3: All 5 Megastructure Wings, Grid Power Gate, Active Lock, stepAutoIndustry & Rollback Traps
  // =========================================================================
  // 6A. Power surplus check blocks Hospital Wing (220W) when grid has 0 generators
  const noPwrSt = makeWave69Colony(69040, {
    day: 20,
    withPowerW: 'none',
    wood: 400,
    stone: 400,
    steel: 600,
    component: 40,
    silver: 1200,
    extraTechs: ['stonecutting', 'electricity', 'medicine_craft'],
  });
  seedMultiEraArchOnState(
    noPwrSt,
    createMultiEraArchitectureState({ seed: 6940, day: 20, currentMaterialTier: 'stone' }),
  );
  const rNoPwr = stepAutopilotMultiEraArchitecture(noPwrSt);
  assert(
    !rNoPwr.acted && rNoPwr.reason === 'insufficient_power' && noPwrSt.resources.steel === 600,
    'Autopilot blocks Hospital Wing (220W) when grid power surplus < 220W (0 debit)',
  );

  // 6B. Commission ALL 5 Megastructure Wings sequentially in canonical order with powered grid!
  const allWingsSt = makeWave69Colony(69041, {
    day: 30,
    withPowerW: 'high',
    wood: 600,
    stone: 1200,
    steel: 3000,
    component: 150,
    silver: 5000,
    extraTechs: [
      'stonecutting',
      'electricity',
      'metallurgy',
      'medicine_craft',
      'sacred_doctrines',
      'grand_architecture',
      'biotech_gestation',
      'transport_pods',
      'starship',
    ],
  });
  seedMultiEraArchOnState(
    allWingsSt,
    createMultiEraArchitectureState({ seed: 6941, day: 30, currentMaterialTier: 'crystal_alloy' }),
  );

  let wingDay = 30;
  for (const expectedWingId of CIVILIZATION_WING_IDS) {
    const spec = CIVILIZATION_WING_CATALOG[expectedWingId];
    const wPre = allWingsSt.resources.wood;
    const stPre = allWingsSt.resources.stone;
    const stlPre = allWingsSt.resources.steel;
    const cpPre = allWingsSt.resources.component ?? 0;
    const slvPre = allWingsSt.resources.silver;

    allWingsSt.day = wingDay;
    const rWing = stepAutopilotMultiEraArchitecture(allWingsSt, wingDay);
    assert(
      rWing.acted &&
        rWing.kind === 'commission_wing' &&
        rWing.wingId === expectedWingId &&
        rWing.powerDrawW === spec.powerDrawW &&
        allWingsSt.resources.wood === wPre - spec.cost.wood &&
        allWingsSt.resources.stone === stPre - spec.cost.stone &&
        allWingsSt.resources.steel === stlPre - spec.cost.steel &&
        (allWingsSt.resources.component ?? 0) === cpPre - spec.cost.component &&
        allWingsSt.resources.silver === slvPre - spec.cost.silver,
      `Autopilot commissioned ${spec.label} (${expectedWingId}, ${spec.powerDrawW}W) with exact real debits`,
    );
    assert(!RAW_SNAKE_CASE_RE.test(rWing.note ?? ''), `Wing note has 0 raw snake_case: "${rWing.note}"`);
    assert(
      utf8Bytes(allWingsSt.livingExpansion?.multiEraArch) <= 850,
      `Persisted multiEraArch after ${expectedWingId} strictly <= 850 B (${utf8Bytes(allWingsSt.livingExpansion?.multiEraArch)} B)`,
    );

    // While under construction on next day, Autopilot MUST NOT commission another wing!
    wingDay += 1;
    allWingsSt.day = wingDay;
    const rBusy = stepAutopilotMultiEraArchitecture(allWingsSt, wingDay);
    assert(
      !rBusy.acted && rBusy.reason === 'wing_under_construction',
      `Active wing construction (${expectedWingId}) prevents commissioning a second wing concurrently`,
    );

    // Advance construction to operational so next loop iteration commissions the next wing in sequence
    const curArch = readMultiEraArchFromState(allWingsSt);
    const stepped = stepMultiEraArchitectureDaily(curArch, { days: spec.constructionSteps, powered: true }).state;
    seedMultiEraArchOnState(allWingsSt, stepped);
    wingDay += spec.constructionSteps;
  }
  const finalAllWings = readMultiEraArchFromState(allWingsSt);
  assert(
    CIVILIZATION_WING_IDS.every(wid => finalAllWings.wings[wid].status === 'operational' && finalAllWings.wings[wid].completedCount === 1),
    'All 5 Megastructure Wings reached operational status cleanly through Autopilot sequence',
  );

  // 6C. stepAutoIndustry(s) triggers stepAutopilotMultiEraArchitecture on Day 14+ (including idle `{ v: 1 }` marker!)
  const wiredSt = makeWave69Colony(69042, {
    day: 14,
    withShelter: true,
    wood: 300,
    stone: 350,
    steel: 300,
    component: 20,
    silver: 500,
    extraTechs: ['stonecutting'],
  });
  wiredSt.livingExpansion = { multiEraArch: { v: 1 } };
  stepAutoIndustry(wiredSt);
  assert(
    readMultiEraArchFromState(wiredSt).currentMaterialTier === 'stone',
    'stepAutoIndustry(s) wired stepAutopilotMultiEraArchitecture upgraded idle {v:1} colony to Stone tier',
  );

  // 6D. Autopilot atomic rollback traps (Insulation, Tier Upgrade, Wing Commission)
  const trapCases: Array<{
    label: string;
    setup: () => Wave69ExpandedState;
  }> = [
    {
      label: 'Insulation',
      setup: () => {
        const s = makeWave69Colony(69043, { day: 14, biome: 'tundra', wearParkas: true, wood: 200, stone: 200, steel: 200, silver: 300 });
        const init = JSON.parse(
          serializeMultiEraArchitectureForSave(
            createMultiEraArchitectureState({ seed: 6943, day: 14, biome: 'tundra', totalRoomCount: 2 }),
            { compact: true },
          ),
        );
        const box: Record<string, unknown> = {};
        Object.defineProperty(box, 'multiEraArch', {
          configurable: true,
          enumerable: true,
          get: () => init,
          set: () => {
            throw new Error('simulated_auto_insul_persist_fail');
          },
        });
        s.livingExpansion = box;
        return s;
      },
    },
    {
      label: 'Tier Upgrade',
      setup: () => {
        const s = makeWave69Colony(69044, { day: 14, wood: 200, stone: 300, steel: 200, silver: 300, extraTechs: ['stonecutting'] });
        const init = JSON.parse(
          serializeMultiEraArchitectureForSave(
            createMultiEraArchitectureState({ seed: 6944, day: 14, upgradedTileCount: 10 }),
            { compact: true },
          ),
        );
        const box: Record<string, unknown> = {};
        Object.defineProperty(box, 'multiEraArch', {
          configurable: true,
          enumerable: true,
          get: () => init,
          set: () => {
            throw new Error('simulated_auto_tier_persist_fail');
          },
        });
        s.livingExpansion = box;
        return s;
      },
    },
    {
      label: 'Wing Commission',
      setup: () => {
        const s = makeWave69Colony(69045, {
          day: 20,
          withPowerW: 'high',
          wood: 200,
          stone: 300,
          steel: 400,
          component: 20,
          silver: 500,
          extraTechs: ['stonecutting', 'electricity', 'medicine_craft'],
        });
        const init = JSON.parse(
          serializeMultiEraArchitectureForSave(
            createMultiEraArchitectureState({ seed: 6945, day: 20, currentMaterialTier: 'stone' }),
            { compact: true },
          ),
        );
        const box: Record<string, unknown> = {};
        Object.defineProperty(box, 'multiEraArch', {
          configurable: true,
          enumerable: true,
          get: () => init,
          set: () => {
            throw new Error('simulated_auto_wing_persist_fail');
          },
        });
        s.livingExpansion = box;
        return s;
      },
    },
  ];
  for (const tc of trapCases) {
    const ts = tc.setup();
    const w0 = ts.resources.wood;
    const st0 = ts.resources.stone;
    const stl0 = ts.resources.steel;
    const cp0 = ts.resources.component ?? 0;
    const slv0 = ts.resources.silver;
    const rTrap = stepAutopilotMultiEraArchitecture(ts);
    assert(
      !rTrap.acted &&
        rTrap.reason === 'persist_failed_rollback' &&
        ts.resources.wood === w0 &&
        ts.resources.stone === st0 &&
        ts.resources.steel === stl0 &&
        (ts.resources.component ?? 0) === cp0 &&
        ts.resources.silver === slv0,
      `Autopilot ${tc.label} atomically rolls back all 5 resources on persistence failure`,
    );
  }

  // =========================================================================
  // 7. Read-Only Telemetry civ.multiEraArch & Brief Budgets (earlyBrief <= 1600, maxStressBrief <= 1650)
  // =========================================================================
  // 7A. Day 1-9 strictly omits civ.multiEraArch and earlyBrief <= 1600
  const earlyTelSt = makeWave69Colony(69050, { day: 9, biome: 'tundra', wearParkas: true, workTargets: true });
  seedMultiEraArchOnState(
    earlyTelSt,
    createMultiEraArchitectureState({ seed: 6950, day: 9, biome: 'tundra', currentMaterialTier: 'stone' }),
  );
  assert(adviserContext(earlyTelSt).multiEraArch === undefined, 'civ.multiEraArch is strictly omitted on Day 1-9');
  const earlyBrief = buildColonyBrief(earlyTelSt);
  const earlyBriefLen = JSON.stringify(earlyBrief).length;
  assert(earlyBriefLen <= 1600, `Early Day 9 brief strictly <= 1600 chars (got ${earlyBriefLen})`);

  // 7B. Day 10+ absent or pristine idle `{ v: 1 }` temperate state strictly omits civ.multiEraArch
  const idleTelSt = makeWave69Colony(69051, { day: 12, workTargets: true });
  assert(adviserContext(idleTelSt).multiEraArch === undefined, 'civ.multiEraArch omitted when livingExpansion.multiEraArch absent');
  idleTelSt.livingExpansion = { multiEraArch: { v: 1 } };
  assert(adviserContext(idleTelSt).multiEraArch === undefined, 'civ.multiEraArch omitted when livingExpansion.multiEraArch is pristine idle {v:1} on Day 12 temperate');

  // 7C. Active Day 16+ telemetry across ALL 5 wire formats, zero mutation (Suite 108) & zero PII
  const telBaseArch = commissionWingConstruction(
    createMultiEraArchitectureState({
      seed: 6952,
      day: 24,
      biome: 'tundra',
      currentMaterialTier: 'steel',
      totalRoomCount: 4,
      insulatedRoomCount: 1,
      resources: { wood: 500, stone: 500, steel: 900, component: 40, silver: 1200 },
      unlockedTech: ['stonecutting', 'electricity', 'metallurgy', 'medicine_craft'],
    }),
    'hospital_wing',
    { day: 24 },
  ).state;

  const wireFormats = ['compact_obj', 'rich_obj', 'wrapped_obj', 'string', 'full_obj'] as const;
  for (const fmt of wireFormats) {
    const wfSt = makeWave69Colony(69052, { day: 24, biome: 'tundra', wearParkas: true, withPowerW: 'high', workTargets: true });
    wfSt.pawns[0].name = 'SecretArchArchitect';
    seedMultiEraArchOnState(wfSt, telBaseArch, fmt, { ld: 24, hd: 23 });
    const snapBefore = JSON.stringify(wfSt);
    const ctx = adviserContext(wfSt);
    const br = buildColonyBrief(wfSt);
    assert(JSON.stringify(wfSt) === snapBefore, `Suite 108: wire format "${fmt}" causes ZERO state mutation in adviserContext/buildColonyBrief`);
    assert(
      ctx.multiEraArch !== undefined &&
        ctx.multiEraArch.tier === 'steel' &&
        ctx.multiEraArch.wings === 0 &&
        ctx.multiEraArch.building === 'hospital_wing' &&
        ctx.multiEraArch.next === 'insulate_biome_rooms' &&
        ctx.multiEraArch.unins === 3 &&
        ctx.multiEraArch.stall === 1,
      `Wire format "${fmt}" decodes exact civ.multiEraArch telemetry (${JSON.stringify(ctx.multiEraArch)})`,
    );
    const brJson = JSON.stringify(br);
    assert(
      !brJson.includes('SecretArchArchitect') && !brJson.includes(wfSt.pawns[0].id),
      `Zero PII: wire format "${fmt}" brief never leaks colonist name or 32-char ID`,
    );
  }

  // 7D. Max-Stress Brief with EVERY expansion (Wave 17..68 + Bosses + Sim Minds + Wave 69 Multi-Era active) <= 1650 chars!
  const stressSt = makeWave69Colony(69053, {
    day: 28,
    biome: 'tundra',
    wearParkas: true,
    adults: 6,
    withPowerW: 'high',
    workTargets: true,
    extraTechs: ['stonecutting', 'electricity', 'metallurgy', 'medicine_craft', 'armory'],
  });
  const slx = stressSt.landing?.x ?? 20;
  const sly = stressSt.landing?.y ?? 20;
  placeStructure(stressSt, slx + 3, sly + 1, 'school_desk');
  placeStructure(stressSt, slx + 4, sly - 2, 'xeno_lab');
  markGridDirty(stressSt);

  registerAutonomousCity(stressSt, {
    cityId: 'echo_w69_city_1',
    cityName: 'Dawnwatch',
    factionId: 'traders',
    leader: { id: 'off_w69_1', name: 'Mayor Lin', title: 'mayor', trait: 'mercantile', approval: 86, tenureDays: 14 },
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
  const w31Horses = spawnWildHorses([], 28, 6953, 2);
  const w31Gov = { ...createInitialGovernmentState({ lastStepDay: 28 }), dictatorshipDrift: 38 };
  const w31Pets = createMayorPetsCivState();
  w31Pets.pets = adoptCompanionPet(w31Pets.pets, {
    species: 'tracker_dog',
    name: 'Scout',
    bondedMasterId: stressSt.pawns[0].id,
    bondedMasterName: stressSt.pawns[0].name,
    day: 28,
    seed: 6953,
  }).pets;
  attachWave31AdviserState(stressSt, { horses: w31Horses, norland: w31Court, government: w31Gov, mayorPets: w31Pets });

  const em = createInitialEmergentSandboxState(6953);
  em.aiSchism.stage = 'civic_proposal';
  em.blackMarket.smugglingHeat = 24;
  buildForbiddenInvention(em, 'self_heating_moss_lantern', { wood: 200, steel: 200, silver: 200, component: 10 }, 100, 15);
  const nem = registerExiledLeader(em, {
    id: 'nem-w69',
    name: 'Exile Vane',
    formerRole: 'Captain',
    cause: 'coup_ousted',
    exileDay: 3,
    preferredArc: 'vendetta',
  });
  stepExiledNemeses(em, nem.returnDay);
  attachWave33EmergentState(stressSt, em);

  let fed = createInitialFederationState({
    seed: 6953,
    day: 28,
    charterName: 'Frontier Union',
    homeName: 'Home',
    homePopulation: 6,
    homeGarrisonPower: 80,
    homeStockpile: { steel: 200, meal: 50, silver: 200 },
  });
  fed = addFederationMember(fed, { id: 'east_haven', name: 'East Haven', population: 8, garrisonPower: 60, loyalty: 40 }).state;
  attachWave35FederationState(stressSt, fed);

  let orb = createInitialCommsOrbitalPodsState({ seed: 6953, day: 28 });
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

  let anom = createInitialAnomalyOdysseyState({ seed: 6953, day: 28 });
  const anomPool = { wood: 400, stone: 400, steel: 800, component: 40, chemfuel: 300, silver: 500, bioferrite: 80 };
  anom = awakenVoidMonolith(anom, { day: 28, resources: anomPool }).state;
  anom = buildContainmentCell(anom, { x: 12, y: 12, resources: anomPool }).state;
  anom = captureAnomalyEntity(anom, { entityId: 'sightstealer', cellId: anom.cells[0].id, day: 28, resources: anomPool }).state;
  anom.monolith.darkResearch = 90;
  anom.monolith.totalStudiesCompleted = 5;
  anom = awakenVoidMonolith(anom, { day: 28, resources: anomPool }).state;
  anom = installOrUpgradeGravshipModule(anom, { moduleId: 'gravcore', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  anom = installOrUpgradeGravshipModule(anom, { moduleId: 'thrusters', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  anom = refuelGravship(anom, { amount: 120, resources: anomPool }).state;
  attachWave38AnomalyOdysseyState(stressSt, anom);
  attachWave40HelperMechs(stressSt, [{ id: 'm1', kind: 'lifter', active: true, builtDay: 20 }]);

  const siege = createInitialStrategicSiegeState(6953, 28);
  launchStrategicRaid(siege, {
    colonyDay: 28,
    colonyWealth: 20000,
    factionName: 'Iron Reavers',
    forceArchetype: 'mortar_siege',
    snapshot: { width: stressSt.width, height: stressSt.height, colonyCenter: { x: 24, y: 24 }, walls: [], turrets: [], interiorTargets: [] },
  });
  attachWave41StrategicSiegeState(stressSt, siege);

  const off = createOffworldMigrationState(6953, 28);
  foundDaughterColony(off, {
    day: 20,
    specialization: 'mining_outpost',
    founders: [{ id: 'p_f1', name: 'Rowan Vance', isAdult: true }],
    supplies: createColonySupplyPool({ wood: 500, steel: 300, meal: 100, silver: 500 }),
  });
  const geo = createRivalGeopoliticsState(6953, 28);
  const town = createLivingTownMemoirsState(6953, 28);
  hostTownFestival(town, {
    festivalId: 'spring_planting',
    day: 28,
    season: 'summer',
    participants: stressSt.pawns.map(p => ({ id: p.id, name: p.name })),
    colonyPopulation: stressSt.pawns.length,
    colonyName: stressSt.colonyName,
    supplies: createTownFestivalSupplyPool({ meal: 80, wood: 100, silver: 120 }),
  });
  const med = createRimworldMedicalQualityState(6953, 28, stressSt.colonyName);
  triggerDiseaseOutbreak(med, { colonistId: stressSt.pawns[0].id, colonistName: stressSt.pawns[0].name, diseaseId: 'plague', day: 28 });
  let mood = createRimworldMoodMentalState({ seed: 6953, day: 28, colonists: stressSt.pawns.map(p => ({ id: p.id, name: p.name })) });
  mood = registerColonyRoom(mood, { id: 'r1', name: 'Hall', role: 'dining_room', area: 32, wealth: 4000, beauty: 8, cleanliness: 0.4 }).state;
  let agri = createAgriTamingCaravanState({ seed: 6953, day: 28 });
  agri = registerCropPlot(agri, { id: 'p-s1', name: 'Hydro Rice', cropId: 'rice', soilType: 'hydroponics_basin', totalTiles: 16, roofed: true, powered: true, sunLampActive: true }).state;
  agri = triggerCropBlight(agri, { plotId: 'p-s1', initialBlightedPct: 18, force: true }).state;
  agri = triggerClimateHazard(agri, { hazardId: 'volcanic_winter', durationDays: 6 }).state;
  const mechC = spawnMechanoidCluster(createMechanoidClustersState({ seed: 6953, day: 28 }), {
    id: 'mc-stress',
    name: 'Siege Cluster',
    status: 'awakened',
    buildings: ['high_shield', 'auto_mortar'],
    units: ['lancer', 'pikeman'],
  }).state;
  let roy = createRimworldRoyaltyPsycastsState({ seed: 6953, day: 28 });
  roy = registerRoyaltyColonist(roy, {
    id: stressSt.pawns[0].id,
    name: stressSt.pawns[0].name,
    title: 'acolyte',
    psylinkLevel: 2,
    unlockedPsycasts: ['waterskip'],
    psyfocus: 80,
    neuralHeat: 5,
    honor: 8,
  }).state;
  let bio = createBiotechXenogeneticsState({
    seed: 6953,
    day: 28,
    stockpile: { steel: 500, components: 20, mechlinks: 1, basicSubcores: 3 },
  });
  bio = registerBiotechColonist(bio, { id: stressSt.pawns[0].id, name: stressSt.pawns[0].name, endogenes: ['robust'] }).state;
  bio = assignMechanitor(bio, { colonistId: stressSt.pawns[0].id, consumeMechlinkItem: true }).state;
  bio = gestateCombatMech(bio, { mechanitorId: stressSt.pawns[0].id, mechType: 'militor', gestatorPowered: true, availablePowerW: 500 }).state;
  let ideo = createIdeologyPreceptsState({
    seed: 6953,
    day: 28,
    creedId: 'creed_w69',
    creedName: 'Citadel Creed',
    memes: ['flesh_purity', 'collectivist'],
    altar: { hasAltar: true, hasIdeogram: false, roomTier: 'impressive', reliquarySlots: 3 },
    colonists: stressSt.pawns.map(p => ({ id: p.id, name: p.name, certaintyPct: 86 })),
  });
  ideo = assignMoralGuide(ideo, stressSt.pawns[0].id).state;
  for (let c = 1; c <= 3; c++) {
    ideo = advanceRelicInvestigation(ideo, { relicId: 'solar_chalice', source: 'completed_quest', sourceRefId: `w69-r-${c}`, evidenceVerified: true }).state;
  }
  ideo = recoverSacredRelic(ideo, { relicId: 'solar_chalice', expeditionPower: 95, availableResources: { silver: 250, meals: 20 }, autoEnshrine: true }).state;

  let synS = createCrossDlcSynergyState({ seed: 6953, day: 28, resources: { steel: 400, component: 20, silver: 500, bioferrite: 30 }, chips: { signal_chip: 1 } });
  synS = summonMechanoidBoss(synS, { bossId: 'warqueen_boss', hasXenoLab: true }).state;
  let mindsS = createFreeThinkingSimMindsState({ seed: 6953, day: 28, factionTension: 24 });
  for (const p of stressSt.pawns) {
    mindsS = assignOrEvolveColonistLifeGoal(mindsS, { id: p.id, name: p.name }).state;
  }
  mindsS = generateAutonomousSimProposal(mindsS, { day: 28, era: 'industrial' }).state;

  stressSt.livingExpansion = {
    ...(stressSt.livingExpansion ?? {}),
    offworld: { v: OFFWORLD_MIGRATION_SAVE_VERSION, d: 28, p: JSON.parse(serializeOffworldMigration(off)) },
    rivalGeopolitics: { v: RIVAL_GEOPOLITICS_SAVE_VERSION, d: 28, p: JSON.parse(serializeRivalGeopolitics(geo)) },
    townMemoirs: { v: LIVING_TOWN_MEMOIRS_SAVE_VERSION, d: 28, p: JSON.parse(serializeLivingTownMemoirs(town)) },
    rimworldMedQual: JSON.parse(serializeMedicalQualityForSave(med)),
    rimworldMoodMental: JSON.parse(serializeMoodMentalForSave(mood)),
    rimworldAgri: JSON.parse(serializeAgriTamingForSave(agri)),
    mechClusters: JSON.parse(serializeMechanoidClustersForSave(mechC)),
    royaltyPsycasts: JSON.parse(serializeRoyaltyPsycastsForSave(roy)),
    biotechXeno: JSON.parse(serializeBiotechXenogeneticsForSave(bio)),
    ideologyPrecepts: JSON.parse(serializeIdeologyPreceptsForSave(ideo)),
    crossDlcSynergy: JSON.parse(serializeCrossDlcSynergyForSave(synS, { compact: true })),
    freeSimMinds: JSON.parse(serializeFreeThinkingSimMindsForSave(mindsS, { compact: true })),
  };
  seedMultiEraArchOnState(stressSt, telBaseArch);

  const stressBefore = JSON.stringify(stressSt);
  const stressBrief = buildColonyBrief(stressSt);
  const stressBriefJson = JSON.stringify(stressBrief);
  assert(JSON.stringify(stressSt) === stressBefore, 'Suite 108: max-stress buildColonyBrief causes ZERO state mutation');
  assert(
    stressBriefJson.length <= 1650,
    `Max-stress ColonyBrief with ALL Wave 17..69 systems strictly <= 1650 chars (got ${stressBriefJson.length})`,
  );
  for (const p of stressSt.pawns) {
    assert(
      !stressBriefJson.includes(p.name) && !stressBriefJson.includes(p.id),
      `Zero PII: max-stress brief never leaks "${p.name}" or 32-char ID`,
    );
  }

  // =========================================================================
  // 8. All 3 Paid Leader-Only Directives (Parse, Execute, Aliases, Shortfall & Prereq Rollback, Traps)
  // =========================================================================
  // 8A. parseLeaderDirectives validation (valid forms + shorthand wing aliases + injection/secret rejection)
  const pGood1 = parseLeaderDirectives({
    upgrade_architectural_tier: 'steel',
    commission_megastructure_wing: 'hospital_wing',
    insulate_biome_rooms: 3,
  });
  assert(
    pGood1?.upgrade_architectural_tier === 'steel' &&
      pGood1?.commission_megastructure_wing === 'hospital_wing' &&
      pGood1?.insulate_biome_rooms === 3,
    'parseLeaderDirectives accepts canonical string/number payloads for all 3 Wave 69 directives',
  );
  const pGoodObj = parseLeaderDirectives({
    upgrade_architectural_tier: { targetTier: 'bio_alloy', tileCount: 16 },
    commission_megastructure_wing: { wingId: 'throne_wing' },
    insulate_biome_rooms: { roomCount: 2 },
  });
  assert(
    typeof pGoodObj?.upgrade_architectural_tier === 'object' &&
      pGoodObj.upgrade_architectural_tier.targetTier === 'bio_alloy' &&
      pGoodObj.upgrade_architectural_tier.tileCount === 16 &&
      typeof pGoodObj?.commission_megastructure_wing === 'object' &&
      pGoodObj.commission_megastructure_wing.wingId === 'throne_sanctuary' &&
      typeof pGoodObj?.insulate_biome_rooms === 'object' &&
      pGoodObj.insulate_biome_rooms.roomCount === 2,
    'parseLeaderDirectives accepts valid object payloads and normalizes shorthand wing alias throne_wing -> throne_sanctuary',
  );
  assert(
    parseLeaderDirectives({ commission_megastructure_wing: 'university_wing' })?.commission_megastructure_wing === 'academy_university' &&
      parseLeaderDirectives({ commission_megastructure_wing: 'gene_lab_wing' })?.commission_megastructure_wing === 'biotech_gene_lab' &&
      parseLeaderDirectives({ commission_megastructure_wing: 'spaceport_wing' })?.commission_megastructure_wing === 'orbital_spaceport',
    'parseLeaderDirectives normalizes all shorthand wing aliases cleanly to canonical CivilizationWingId',
  );
  assert(
    parseLeaderDirectives(
      {
        upgrade_architectural_tier: { targetTier: 'mythril', evil: 1 },
        commission_megastructure_wing: 'death_star_wing',
        insulate_biome_rooms: { roomCount: 999 },
      },
      'sk-proj-secret99999999',
    ) === undefined,
    'parseLeaderDirectives safely ignores invalid enums, extra keys & out-of-range counts without throwing',
  );
  assert(
    parseLeaderDirectives({ upgrade_architectural_tier: '<script>alert(1)</script>' }) === undefined &&
      parseLeaderDirectives({ commission_megastructure_wing: 'https://evil.example' }) === undefined &&
      parseLeaderDirectives({ insulate_biome_rooms: -5 }) === undefined,
    'parseLeaderDirectives rejects XSS, URLs, and negative counts safely',
  );

  // 8B. Day 1-9 strictly rejects ALL 3 Wave 69 Leader directives with 0 debit!
  const earlyDirSt = makeWave69Colony(69060, {
    day: 9,
    biome: 'tundra',
    wearParkas: true,
    withPowerW: 'high',
    wood: 400,
    stone: 400,
    steel: 500,
    component: 30,
    silver: 1000,
    extraTechs: ['stonecutting', 'electricity', 'medicine_craft'],
  });
  seedMultiEraArchOnState(
    earlyDirSt,
    createMultiEraArchitectureState({ seed: 6960, day: 9, biome: 'tundra', currentMaterialTier: 'stone', totalRoomCount: 4 }),
  );
  const rEarlyDir = applyCivDirectives(earlyDirSt, {
    upgrade_architectural_tier: true,
    commission_megastructure_wing: 'hospital_wing',
    insulate_biome_rooms: true,
  });
  assert(
    !rEarlyDir.archTierUpgraded &&
      !rEarlyDir.megastructureWingCommissioned &&
      !rEarlyDir.biomeRoomsInsulated &&
      earlyDirSt.resources.wood === 400 &&
      earlyDirSt.resources.stone === 400 &&
      earlyDirSt.resources.steel === 500 &&
      (earlyDirSt.resources.component ?? 0) === 30 &&
      earlyDirSt.resources.silver === 1000,
    'Day 9 strictly rejects all 3 Wave 69 Leader directives with 0 resource debit',
  );

  // 8C. Directive 1: upgrade_architectural_tier (non-sequential block, missing prereq block, shortfall block, sequential success, persistence trap)
  const tierDirSt = makeWave69Colony(69061, {
    day: 16,
    wood: 200,
    stone: 300,
    steel: 800,
    component: 80,
    silver: 2000,
    extraTechs: ['stonecutting', 'electricity', 'metallurgy'],
  });
  seedMultiEraArchOnState(
    tierDirSt,
    createMultiEraArchitectureState({ seed: 6961, day: 16, currentMaterialTier: 'wood', upgradedTileCount: 10 }),
    'compact_obj',
    { ld: 16, hd: 15 },
  );

  // Non-sequential skip wood -> steel strictly rejected (0 debit)!
  const rSkipTier = applyCivDirectives(tierDirSt, { upgrade_architectural_tier: 'steel' });
  assert(
    !rSkipTier.archTierUpgraded && tierDirSt.resources.stone === 300 && tierDirSt.resources.steel === 800,
    'Leader upgrade_architectural_tier rejects non-sequential wood->steel skip with 0 debit',
  );

  // Shortfall strictly rejected (0 debit)!
  tierDirSt.resources.stone = 10;
  const rShortTier = applyCivDirectives(tierDirSt, { upgrade_architectural_tier: 'stone' });
  assert(
    !rShortTier.archTierUpgraded && tierDirSt.resources.stone === 10 && tierDirSt.resources.silver === 2000,
    'Leader upgrade_architectural_tier rejects Stone shortfall with 0 debit',
  );
  tierDirSt.resources.stone = 300;

  // Auto-next via `true`: wood -> stone (10 tiles: 60 Stone, 20 Silver)
  const rDirStone = applyCivDirectives(tierDirSt, { upgrade_architectural_tier: true });
  assert(
    Boolean(rDirStone.archTierUpgraded) &&
      !RAW_SNAKE_CASE_RE.test(rDirStone.archTierUpgraded!) &&
      tierDirSt.resources.stone === 240 &&
      tierDirSt.resources.silver === 1980 &&
      readMultiEraArchFromState(tierDirSt).currentMaterialTier === 'stone',
    `Leader upgrade_architectural_tier(true) upgraded Wood->Stone (${rDirStone.archTierUpgraded})`,
  );
  assert(Boolean(getCivDirectives(tierDirSt)?.lastArchTierUpgradeOutcome), 'getCivDirectives exposes lastArchTierUpgradeOutcome');

  // Custom `{ targetTier: 'steel', tileCount: 8 }` (8 tiles: 80 Steel, 8 Comp, 48 Silver)
  const rDirSteel = applyCivDirectives(tierDirSt, { upgrade_architectural_tier: { targetTier: 'steel', tileCount: 8 } });
  assert(
    Boolean(rDirSteel.archTierUpgraded) &&
      !RAW_SNAKE_CASE_RE.test(rDirSteel.archTierUpgraded!) &&
      tierDirSt.resources.steel === 720 &&
      (tierDirSt.resources.component ?? 0) === 72 &&
      tierDirSt.resources.silver === 1932 &&
      readMultiEraArchFromState(tierDirSt).currentMaterialTier === 'steel',
    `Leader upgrade_architectural_tier({targetTier:'steel',tileCount:8}) succeeded (${rDirSteel.archTierUpgraded})`,
  );
  const tierSaved = tierDirSt.livingExpansion?.multiEraArch as Record<string, unknown>;
  assert(utf8Bytes(tierSaved) <= 850 && tierSaved.ld === 16 && tierSaved.hd === 15, 'Leader tier upgrade persisted <= 850 B preserving ld/hd');

  // Missing prerequisite (bio_alloy without xeno_decoding) rejected (0 debit)!
  const rDirBioLocked = applyCivDirectives(tierDirSt, { upgrade_architectural_tier: 'bio_alloy' });
  assert(
    !rDirBioLocked.archTierUpgraded && tierDirSt.resources.steel === 720 && (tierDirSt.resources.component ?? 0) === 72,
    'Leader upgrade_architectural_tier rejects bio_alloy without Alien Xeno-Decoding (0 debit)',
  );

  // Atomic rollback trap for upgrade_architectural_tier
  const tierTrap = makeWave69Colony(69062, { day: 16, stone: 300, silver: 500, extraTechs: ['stonecutting'] });
  const ttInit = JSON.parse(
    serializeMultiEraArchitectureForSave(createMultiEraArchitectureState({ seed: 6962, day: 16, upgradedTileCount: 10 }), { compact: true }),
  );
  const ttBox: Record<string, unknown> = {};
  Object.defineProperty(ttBox, 'multiEraArch', {
    configurable: true,
    enumerable: true,
    get: () => ttInit,
    set: () => {
      throw new Error('simulated_leader_tier_persist_fail');
    },
  });
  tierTrap.livingExpansion = ttBox;
  const rTt = applyCivDirectives(tierTrap, { upgrade_architectural_tier: 'stone' });
  assert(
    !rTt.archTierUpgraded &&
      tierTrap.resources.stone === 300 &&
      tierTrap.resources.silver === 500 &&
      rTt.rejected.some(m => m.includes('rolled back')),
    'Leader upgrade_architectural_tier atomically rolls back all resources on persistence failure',
  );

  // 8D. Directive 2: commission_megastructure_wing (power gate, prereq/tier gate, shortfall rollback, planner auto-select, explicit wingId + alias, trap)
  const wingDirSt = makeWave69Colony(69063, {
    day: 24,
    withPowerW: 'none',
    wood: 400,
    stone: 600,
    steel: 1000,
    component: 50,
    silver: 2000,
    extraTechs: ['stonecutting', 'electricity', 'metallurgy', 'medicine_craft', 'sacred_doctrines', 'grand_architecture'],
  });
  seedMultiEraArchOnState(
    wingDirSt,
    createMultiEraArchitectureState({ seed: 6963, day: 24, currentMaterialTier: 'stone' }),
    'compact_obj',
    { ld: 24, hd: 22 },
  );

  // Power shortfall rejected (0 debit)!
  const rWingNoPwr = applyCivDirectives(wingDirSt, { commission_megastructure_wing: 'hospital_wing' });
  assert(
    !rWingNoPwr.megastructureWingCommissioned && wingDirSt.resources.steel === 1000 && wingDirSt.resources.silver === 2000,
    'Leader commission_megastructure_wing rejects Hospital Wing when grid power surplus < 220W (0 debit)',
  );

  // Add generators for high power surplus
  placeStructure(wingDirSt, wingDirSt.landing!.x + 4, wingDirSt.landing!.y - 4, 'chemfuel_generator');
  placeStructure(wingDirSt, wingDirSt.landing!.x + 5, wingDirSt.landing!.y - 4, 'chemfuel_generator');
  markGridDirty(wingDirSt);

  // Tier too low (academy_university requires steel, currently stone) -> rejected (0 debit)!
  const rWingLowTier = applyCivDirectives(wingDirSt, { commission_megastructure_wing: 'academy_university' });
  assert(
    !rWingLowTier.megastructureWingCommissioned && wingDirSt.resources.steel === 1000,
    'Leader commission_megastructure_wing rejects academy_university at Stone tier (0 debit)',
  );

  // Material shortfall -> rejected (0 debit)!
  wingDirSt.resources.silver = 50;
  const rWingShort = applyCivDirectives(wingDirSt, { commission_megastructure_wing: 'hospital_wing' });
  assert(
    !rWingShort.megastructureWingCommissioned && wingDirSt.resources.silver === 50 && wingDirSt.resources.steel === 1000,
    'Leader commission_megastructure_wing rejects Silver shortfall (0 debit)',
  );
  wingDirSt.resources.silver = 2000;

  // Planner auto-select (`true`) -> commissions Hospital Wing!
  const hospSpec = CIVILIZATION_WING_CATALOG.hospital_wing;
  const rWingAuto = applyCivDirectives(wingDirSt, { commission_megastructure_wing: true });
  assert(
    Boolean(rWingAuto.megastructureWingCommissioned) &&
      !RAW_SNAKE_CASE_RE.test(rWingAuto.megastructureWingCommissioned!) &&
      wingDirSt.resources.stone === 600 - hospSpec.cost.stone &&
      wingDirSt.resources.steel === 1000 - hospSpec.cost.steel &&
      (wingDirSt.resources.component ?? 0) === 50 - hospSpec.cost.component &&
      wingDirSt.resources.silver === 2000 - hospSpec.cost.silver &&
      readMultiEraArchFromState(wingDirSt).wings.hospital_wing.status === 'under_construction',
    `Leader commission_megastructure_wing(true) commissioned Hospital Wing (${rWingAuto.megastructureWingCommissioned})`,
  );
  assert(Boolean(getCivDirectives(wingDirSt)?.lastMegastructureWingOutcome), 'getCivDirectives exposes lastMegastructureWingOutcome');

  // Duplicate hospital_wing while under construction -> rejected (0 debit)!
  const steelPostHosp = wingDirSt.resources.steel;
  const rWingDup = applyCivDirectives(wingDirSt, { commission_megastructure_wing: 'hospital_wing' });
  assert(
    !rWingDup.megastructureWingCommissioned && wingDirSt.resources.steel === steelPostHosp,
    'Leader commission_megastructure_wing blocks duplicate hospital_wing commission (0 debit)',
  );

  // Explicit shorthand alias `'throne_wing'` -> commissions canonical `throne_sanctuary`!
  const throneSpec = CIVILIZATION_WING_CATALOG.throne_sanctuary;
  const wPreTh = wingDirSt.resources.wood;
  const stPreTh = wingDirSt.resources.stone;
  const stlPreTh = wingDirSt.resources.steel;
  const cpPreTh = wingDirSt.resources.component ?? 0;
  const slvPreTh = wingDirSt.resources.silver;
  const rWingAlias = applyCivDirectives(wingDirSt, { commission_megastructure_wing: 'throne_wing' as CivilizationWingId });
  assert(
    Boolean(rWingAlias.megastructureWingCommissioned) &&
      !RAW_SNAKE_CASE_RE.test(rWingAlias.megastructureWingCommissioned!) &&
      wingDirSt.resources.wood === wPreTh - throneSpec.cost.wood &&
      wingDirSt.resources.stone === stPreTh - throneSpec.cost.stone &&
      wingDirSt.resources.steel === stlPreTh - throneSpec.cost.steel &&
      (wingDirSt.resources.component ?? 0) === cpPreTh - throneSpec.cost.component &&
      wingDirSt.resources.silver === slvPreTh - throneSpec.cost.silver &&
      readMultiEraArchFromState(wingDirSt).wings.throne_sanctuary.status === 'under_construction',
    `Leader commission_megastructure_wing('throne_wing') commissioned Imperial Throne Sanctuary (${rWingAlias.megastructureWingCommissioned})`,
  );

  // Atomic rollback trap for commission_megastructure_wing
  const wingTrap = makeWave69Colony(69064, {
    day: 24,
    withPowerW: 'high',
    stone: 300,
    steel: 400,
    component: 20,
    silver: 500,
    extraTechs: ['stonecutting', 'electricity', 'medicine_craft'],
  });
  const wtInit = JSON.parse(
    serializeMultiEraArchitectureForSave(createMultiEraArchitectureState({ seed: 6964, day: 24, currentMaterialTier: 'stone' }), { compact: true }),
  );
  const wtBox: Record<string, unknown> = {};
  Object.defineProperty(wtBox, 'multiEraArch', {
    configurable: true,
    enumerable: true,
    get: () => wtInit,
    set: () => {
      throw new Error('simulated_leader_wing_persist_fail');
    },
  });
  wingTrap.livingExpansion = wtBox;
  const rWt = applyCivDirectives(wingTrap, { commission_megastructure_wing: 'hospital_wing' });
  assert(
    !rWt.megastructureWingCommissioned &&
      wingTrap.resources.stone === 300 &&
      wingTrap.resources.steel === 400 &&
      (wingTrap.resources.component ?? 0) === 20 &&
      wingTrap.resources.silver === 500 &&
      rWt.rejected.some(m => m.includes('rolled back')),
    'Leader commission_megastructure_wing atomically rolls back all resources on persistence failure',
  );

  // 8E. Directive 3: insulate_biome_rooms (temperate block, shortfall block, Tundra & Desert execution, duplicate block, trap)
  const tempInsulSt = makeWave69Colony(69065, { day: 16, biome: 'temperate', wood: 200, stone: 200, silver: 200 });
  const rTempInsul = applyCivDirectives(tempInsulSt, { insulate_biome_rooms: true });
  assert(
    !rTempInsul.biomeRoomsInsulated && tempInsulSt.resources.wood === 200 && tempInsulSt.resources.stone === 200,
    'Leader insulate_biome_rooms rejects Temperate Forest biome with 0 debit',
  );

  const tunDirSt = makeWave69Colony(69066, { day: 16, biome: 'tundra', wearParkas: true, wood: 200, stone: 200, steel: 100, silver: 200 });
  seedMultiEraArchOnState(
    tunDirSt,
    createMultiEraArchitectureState({ seed: 6966, day: 16, biome: 'tundra', totalRoomCount: 4, insulatedRoomCount: 0 }),
  );
  // Shortfall rejected (0 debit)!
  tunDirSt.resources.wood = 10;
  const rInsulShort = applyCivDirectives(tunDirSt, { insulate_biome_rooms: 2 });
  assert(
    !rInsulShort.biomeRoomsInsulated && tunDirSt.resources.wood === 10 && tunDirSt.resources.stone === 200,
    'Leader insulate_biome_rooms rejects Wood shortfall with 0 debit',
  );
  tunDirSt.resources.wood = 200;

  // Insulate 2 rooms in Tundra -> exact real debit
  const rInsulTun1 = applyCivDirectives(tunDirSt, { insulate_biome_rooms: { roomCount: 2 } });
  assert(
    Boolean(rInsulTun1.biomeRoomsInsulated) &&
      !RAW_SNAKE_CASE_RE.test(rInsulTun1.biomeRoomsInsulated!) &&
      tunDirSt.resources.wood === 200 - tCostPerRoom.wood * 2 &&
      tunDirSt.resources.stone === 200 - tCostPerRoom.stone * 2 &&
      tunDirSt.resources.steel === 100 - tCostPerRoom.steel * 2 &&
      tunDirSt.resources.silver === 200 - tCostPerRoom.silver * 2 &&
      readMultiEraArchFromState(tunDirSt).insulatedRoomCount === 2,
    `Leader insulate_biome_rooms({roomCount:2}) insulated 2 Tundra rooms (${rInsulTun1.biomeRoomsInsulated})`,
  );
  assert(Boolean(getCivDirectives(tunDirSt)?.lastBiomeInsulationOutcome), 'getCivDirectives exposes lastBiomeInsulationOutcome');

  // Insulate remaining 2 rooms via `true`
  const rInsulTun2 = applyCivDirectives(tunDirSt, { insulate_biome_rooms: true });
  assert(
    Boolean(rInsulTun2.biomeRoomsInsulated) && readMultiEraArchFromState(tunDirSt).insulatedRoomCount === 4,
    'Leader insulate_biome_rooms(true) insulated remaining 2 Tundra rooms (4/4)',
  );
  // Already all insulated -> rejected with 0 debit!
  const woodAfterAllInsul = tunDirSt.resources.wood;
  const rInsulNone = applyCivDirectives(tunDirSt, { insulate_biome_rooms: true });
  assert(
    !rInsulNone.biomeRoomsInsulated && tunDirSt.resources.wood === woodAfterAllInsul,
    'Leader insulate_biome_rooms rejects when all rooms are already insulated (0 debit)',
  );

  // Desert insulation via Leader directive (0 scarce wood!)
  const desDirSt = makeWave69Colony(69067, { day: 16, biome: 'desert', wood: 0, stone: 200, steel: 100, silver: 200 });
  seedMultiEraArchOnState(
    desDirSt,
    createMultiEraArchitectureState({ seed: 6967, day: 16, biome: 'desert', totalRoomCount: 3, insulatedRoomCount: 0 }),
  );
  const rInsulDes = applyCivDirectives(desDirSt, { insulate_biome_rooms: 3 });
  assert(
    Boolean(rInsulDes.biomeRoomsInsulated) &&
      !RAW_SNAKE_CASE_RE.test(rInsulDes.biomeRoomsInsulated!) &&
      desDirSt.resources.wood === 0 &&
      desDirSt.resources.stone === 200 - dCostPerRoom.stone * 3 &&
      desDirSt.resources.steel === 100 - dCostPerRoom.steel * 3 &&
      desDirSt.resources.silver === 200 - dCostPerRoom.silver * 3 &&
      readMultiEraArchFromState(desDirSt).insulatedRoomCount === 3,
    `Leader insulate_biome_rooms(3) insulated 3 Desert rooms with 0 Wood (${rInsulDes.biomeRoomsInsulated})`,
  );

  // Atomic rollback trap for insulate_biome_rooms
  const insulTrap = makeWave69Colony(69068, { day: 16, biome: 'tundra', wearParkas: true, wood: 200, stone: 200, steel: 100, silver: 200 });
  const itInit = JSON.parse(
    serializeMultiEraArchitectureForSave(
      createMultiEraArchitectureState({ seed: 6968, day: 16, biome: 'tundra', totalRoomCount: 2 }),
      { compact: true },
    ),
  );
  const itBox: Record<string, unknown> = {};
  Object.defineProperty(itBox, 'multiEraArch', {
    configurable: true,
    enumerable: true,
    get: () => itInit,
    set: () => {
      throw new Error('simulated_leader_insul_persist_fail');
    },
  });
  insulTrap.livingExpansion = itBox;
  const rIt = applyCivDirectives(insulTrap, { insulate_biome_rooms: true });
  assert(
    !rIt.biomeRoomsInsulated &&
      insulTrap.resources.wood === 200 &&
      insulTrap.resources.stone === 200 &&
      insulTrap.resources.steel === 100 &&
      insulTrap.resources.silver === 200 &&
      rIt.rejected.some(m => m.includes('rolled back')),
    'Leader insulate_biome_rooms atomically rolls back all resources on persistence failure',
  );

  // =========================================================================
  // 9. Hybrid Council (Suite 137), Strict Crew Isolation (Suite 149) & Determinism
  // =========================================================================
  const councilSt = makeWave69Colony(69070, {
    day: 24,
    biome: 'tundra',
    wearParkas: true,
    withPowerW: 'high',
    workTargets: true,
    extraTechs: ['stonecutting', 'electricity', 'metallurgy', 'medicine_craft'],
  });
  seedMultiEraArchOnState(councilSt, telBaseArch);
  clearAdvice(councilSt);
  clearCouncilFeed(councilSt);

  const workBrief = briefFor(councilSt);
  const workCrew = crewFor(councilSt, workBrief);
  const civCtx = adviserContext(councilSt);
  assert(workBrief.options.length >= 2, `Council colony has >= 2 work options (got ${workBrief.options.length})`);
  assert((workCrew[0]?.length ?? 0) >= 2, 'Council choice 0 has >= 2 eligible crew candidates');
  assert(civCtx.multiEraArch?.tier === 'steel' && civCtx.multiEraArch?.building === 'hospital_wing', 'Council civContext carries live civ.multiEraArch telemetry');

  let capturedLeaderPrompt = '';
  let capturedLeaderInstructions = '';
  let capturedCrewPrompt = '';
  let capturedCrewInstructions = '';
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
          reason: 'Insulate tundra rooms, upgrade walls, and commission the next wing.',
          upgrade_architectural_tier: 'bio_alloy',
          commission_megastructure_wing: 'throne_sanctuary',
          insulate_biome_rooms: 2,
        });
      }
      capturedCrewPrompt = req.prompt;
      capturedCrewInstructions = req.instructions;
      return JSON.stringify({
        choice: 0,
        reason: 'Assign top builder to priority shift.',
        crew_speech: 'Heading to the workshop immediately!',
      });
    },
  );
  assert(capturedLeaderPrompt.includes('"multiEraArch"'), 'Leader prompt receives sanitized civ.multiEraArch');
  assert(
    capturedLeaderInstructions.includes('"upgrade_architectural_tier"') &&
      capturedLeaderInstructions.includes('"commission_megastructure_wing"') &&
      capturedLeaderInstructions.includes('"insulate_biome_rooms"'),
    'leaderInstructions documents all 3 Wave 69 Leader directives',
  );
  assert(
    !capturedCrewPrompt.includes('multiEraArch') &&
      !capturedCrewInstructions.includes('upgrade_architectural_tier') &&
      !capturedCrewInstructions.includes('commission_megastructure_wing') &&
      !capturedCrewInstructions.includes('insulate_biome_rooms'),
    'Suite 149: Crew prompt & instructions NEVER expose Wave 69 multiEraArch telemetry or Leader directives',
  );
  assert(
    leaderVote.directives?.upgrade_architectural_tier === 'bio_alloy' &&
      leaderVote.directives?.commission_megastructure_wing === 'throne_sanctuary' &&
      leaderVote.directives?.insulate_biome_rooms === 2 &&
      leaderVote.used === 2,
    'Suite 137: Hybrid Council Leader+Crew vote parsed all 3 Wave 69 directives cleanly (used=2)',
  );

  // Suite 149: Crew emitting ANY of the 3 Wave 69 Leader directives MUST be strictly rejected!
  for (const forbiddenKey of [
    'upgrade_architectural_tier',
    'commission_megastructure_wing',
    'insulate_biome_rooms',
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
          reason: 'Crew attempting forbidden Wave 69 Leader directive.',
          [forbiddenKey]: true,
        });
      },
    );
    assert(
      crewInvoked && crewAttempt.memberFailed === true && crewAttempt.worker === undefined,
      `Suite 149: Crew model genuinely invoked and strictly rejected when emitting "${forbiddenKey}"`,
    );
  }

  // Deterministic repeatability check (two identical seeded runs match bit-for-bit!)
  const detA = makeWave69Colony(69099, { day: 15, biome: 'tundra', wearParkas: true, wood: 250, stone: 300, steel: 250, silver: 400 });
  const detB = makeWave69Colony(69099, { day: 15, biome: 'tundra', wearParkas: true, wood: 250, stone: 300, steel: 250, silver: 400 });
  seedMultiEraArchOnState(detA, createMultiEraArchitectureState({ seed: 6999, day: 15, biome: 'tundra', totalRoomCount: 4 }));
  seedMultiEraArchOnState(detB, createMultiEraArchitectureState({ seed: 6999, day: 15, biome: 'tundra', totalRoomCount: 4 }));
  const rDetA = stepAutopilotMultiEraArchitecture(detA);
  const rDetB = stepAutopilotMultiEraArchitecture(detB);
  assert(
    rDetA.acted &&
      rDetA.acted === rDetB.acted &&
      rDetA.kind === rDetB.kind &&
      rDetA.roomsInsulated === rDetB.roomsInsulated &&
      rDetA.note === rDetB.note &&
      JSON.stringify(detA.livingExpansion?.multiEraArch) === JSON.stringify(detB.livingExpansion?.multiEraArch),
    'Deterministic repeatability: identical seeded colonies produce bit-exact Multi-Era Autopilot results',
  );

  // releaseIndustry(s) resets daily cooldown cleanly
  const rDetCd = stepAutopilotMultiEraArchitecture(detA, 15);
  assert(!rDetCd.acted && rDetCd.reason === 'cooldown', 'Daily cooldown active before releaseIndustry');
  releaseIndustry(detA);
  detA.research.unlocked.stonecutting = true;
  detA.resources.stone = 400;
  detA.resources.silver = 400;
  const rDetReset = stepAutopilotMultiEraArchitecture(detA, 15);
  assert(
    rDetReset.acted && rDetReset.kind === 'upgrade_material_tier' && rDetReset.toTier === 'stone',
    'releaseIndustry(s) cleanly resets Wave 69 daily cooldown',
  );

  assert(assertions >= 130, `Wave 69 Track 3 test suite has >= 130 assertions (got ${assertions})`);

  return {
    passed: assertions,
    assertions,
    summary:
      `Wave 69 Track 3 Biome-Aware Multi-Era Architectural Autopilot & Leader LLM Directives (earlyBrief=${earlyBriefLen}<=1600, maxStressBrief=${stressBriefJson.length}<=1650): stepAutopilotMultiEraArchitecture wired into stepAutoIndustry (Day 1-9 untouched, 1 action/day cooldown, raid/fire/food<12/weaponQueue/winter-coat/care shields, Wood>=30/Stone>=25/Steel>=25/Comp>=2/Silver>=40 reserve floors, Priority 1 Tundra/Desert insulation, Priority 2 Wood->Stone->Steel->Bio-Alloy->Crystal-Alloy progression with Alien & Boss Chip gates, Priority 3 all 5 Megastructure Wings with grid power surplus & active-build lock, compact <=850 B persistence), compact read-only civ.multiEraArch telemetry (Suite 108 zero-mutation & zero-PII), and 3 paid atomic-rollback Leader-only directives (upgrade_architectural_tier, commission_megastructure_wing, insulate_biome_rooms) with strict Suite 149 Crew isolation, Suite 137 Hybrid Council intact, 0 raw snake_case, 0 Math.random & 0 bridge imports`,
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('wave69AutoLlmMultiEraArch');

if (isCli) {
  runWave69AutoLlmMultiEraArchTests()
    .then(res => {
      console.log(`PASS [wave69AutoLlmMultiEraArch]: ${res.passed} assertions — ${res.summary}`);
      process.exit(0);
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
