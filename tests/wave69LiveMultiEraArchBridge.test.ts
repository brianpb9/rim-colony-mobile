import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import {
  LIVE_MULTI_ERA_ARCH_IDLE_MAX_SAVE_BYTES,
  LIVE_MULTI_ERA_ARCH_MAX_SAVE_BYTES,
  LIVE_MULTI_ERA_ARCH_START_DAY,
  LIVE_MULTI_ERA_ARCH_TARGET_SAVE_BYTES,
  commissionLiveCivilizationWing,
  compactLivingExpansionMetadata,
  evaluateLiveMultiEraCityPlan,
  getLiveAiMindStream,
  getLiveMultiEraArchitecture,
  getLiveMultiEraArchitectureDigest,
  getLiveMultiEraArchitectureSnapshot,
  resolveCanonicalLiveCivilizationWingId,
  retrofitLiveBiomeThermalInsulation,
  stepLiveMultiEraArchitectureDaily,
  stepLiveRuntimeBridge,
  upgradeLiveColonyMaterialTier,
  type LivingExpansionStorage,
} from '../src/game/liveRuntimeBridge';
import {
  createExoplanetNewWorldState,
  createInitialGameState,
  generateStartingCrew,
} from '../src/game/mapGen';
import {
  deleteSaveSlot,
  deserializeGameState,
  loadSaveSlot,
  saveGame,
  serializeGameState,
} from '../src/game/storage';
import {
  CIVILIZATION_WING_CATALOG,
  CIVILIZATION_WING_IDS,
  MULTI_ERA_BIOME_PROFILES,
  MULTI_ERA_MATERIAL_TIERS,
  commissionWingConstruction,
  createMultiEraArchitectureState,
  serializeMultiEraArchitectureForSave,
  upgradeColonyArchitecturalTier,
  type MultiEraBiome,
} from '../src/game/systems/architecturalEvolution';
import {
  createCrossDlcSynergyState,
  serializeCrossDlcSynergyForSave,
} from '../src/game/systems/rimworldCrossDlcSynergy';
import type { GameState, Structure, StructureType } from '../src/game/types';

export interface Wave69LiveMultiEraArchBridgeReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

const RAW_SNAKE_PROSE_RE =
  /\b(?:bio_alloy|crystal_alloy|hospital_wing|throne_sanctuary|throne_wing|academy_university|university_wing|biotech_gene_lab|gene_lab_wing|orbital_spaceport|spaceport_wing|signal_chip|nano_structuring_chip|xeno_decoding|zero_point|zero_point_generator|medicine_craft|sacred_doctrines|grand_architecture|biotech_gestation|transport_pods|insulate_biome_rooms|upgrade_material_tier|commission_wing|continue_wing_construction|unlock_prerequisite|expand_power_grid|expand_citadel_district|locked_early_days|non_sequential_tier|missing_prerequisites|insufficient_resources|already_under_construction|no_uninsulated_rooms)\b/;

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
  };
}

function getLe(s: GameState): LivingExpansionStorage | undefined {
  return (s as unknown as { livingExpansion?: LivingExpansionStorage }).livingExpansion;
}

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = Math.max(1, y0); y <= Math.min(s.height - 2, y1); y++) {
    for (let x = Math.max(1, x0); x <= Math.min(s.width - 2, x1); x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.zone = 'none';
      t.fire = 0;
      t.filth = 0;
    }
  }
}

function buildBoxRoom(
  s: GameState,
  x: number,
  y: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall' | 'bio_alloy_wall',
  floor: 'wood_floor' | 'stone_floor'
): void {
  const doorDx = Math.floor((w - 1) / 2);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const t = s.tiles[y + dy][x + dx];
      if (edge) {
        const type: Structure['type'] = dy === h - 1 && dx === doorDx ? 'door' : wall;
        const hp = STRUCTURES[type].maxHp;
        t.structure = { type, hp, maxHp: hp };
      } else {
        t.terrain = floor;
        t.filth = 0;
      }
    }
  }
}

function placeBuilt(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp };
}

function makeWave69Colony(
  seed: number,
  day = 1,
  opts?: {
    biome?: MultiEraBiome;
    roomCount?: number;
    withGeothermal?: boolean;
    withResearchBench?: boolean;
    richResources?: boolean;
  }
): { state: GameState; cx: number; cy: number; wallCoords: Array<{ x: number; y: number }> } {
  const biome: MultiEraBiome = opts?.biome ?? 'temperate';
  const crew = generateStartingCrew('crashlanded', false);
  const s = createInitialGameState(
    `Wave69Arch-${seed}`,
    biome,
    'classic',
    'crashlanded',
    crew,
    [],
    false,
    false,
    true,
    false,
    seed
  );
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  clearArea(s, cx - 18, cy - 18, cx + 18, cy + 18);
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.groundItems = [];
  s.defense = undefined;
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.nextEventAt = 1e9;
  s.day = day;
  s.hour = 12;
  s.season = biome === 'tundra' ? 'winter' : biome === 'desert' ? 'summer' : 'spring';
  s.weather = { type: 'clear', endsAt: 1e9 };
  s.gameTime = Math.max(1, (day - 1) * SECONDS_PER_DAY + 12 * (SECONDS_PER_DAY / 24));
  s.speed = 3;

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.hp = 100;
    p.maxHp = 100;
    p.bleeding = 0;
    p.mood = 76;
    p.targetMood = 76;
    p.food = 90;
    p.rest = 90;
    p.x = cx - 2 + i;
    p.y = cy;
    p.age = 29;
    p.isYouth = false;
    p.illness = null;
    p.mentalBreakUntil = 0;
    p.mentalBreakType = null;
    p.thoughts = [];
    p.isMayor = i === 0;
    p.roles.builder = i < 2;
    p.skills.construction = 10 + i;
    p.skills.intellectual = 9 + i;
    p.job = { type: 'idle' };
  }

  const rooms = opts?.roomCount ?? 2;
  const roomOrigins = [
    { x: cx - 10, y: cy - 8 },
    { x: cx - 3, y: cy - 8 },
    { x: cx + 4, y: cy - 8 },
    { x: cx - 10, y: cy + 2 },
  ];
  for (let r = 0; r < Math.min(rooms, roomOrigins.length); r++) {
    const o = roomOrigins[r];
    buildBoxRoom(s, o.x, o.y, 5, 5, 'wood_wall', 'wood_floor');
  }

  const wallCoords: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const st = s.tiles[y][x].structure;
      if (st && (st.type === 'wood_wall' || st.type === 'stone_wall' || st.type === 'bio_alloy_wall')) {
        wallCoords.push({ x, y });
      }
    }
  }

  if (opts?.withGeothermal) {
    placeBuilt(s, cx + 10, cy + 8, 'geothermal_generator');
  }
  if (opts?.withResearchBench) {
    placeBuilt(s, cx - 8, cy - 6, 'research_bench');
  }

  if (opts?.richResources) {
    s.resources.wood = 2400;
    s.resources.stone = 2600;
    s.resources.steel = 4200;
    s.resources.component = 280;
    s.resources.silver = 18000;
    s.resources.meal = 200;
    s.resources.raw_food = 200;
    s.resources.medicine = 40;
  } else {
    s.resources.wood = 350;
    s.resources.stone = 350;
    s.resources.steel = 400;
    s.resources.component = 20;
    s.resources.silver = 1200;
    s.resources.meal = 120;
    s.resources.raw_food = 120;
    s.resources.medicine = 20;
  }

  markGridDirty(s);
  return { state: s, cx, cy, wallCoords };
}

function injectLiveBossChips(s: GameState, signalChip: number, nanoChip: number, day: number): void {
  const syn = createCrossDlcSynergyState({ seed: 6911, day });
  syn.chips.signal_chip = signalChip;
  syn.chips.nano_structuring_chip = nanoChip;
  syn.unlocks.warqueenTier = signalChip > 0;
  syn.unlocks.apexArchotechOverclock = nanoChip > 0;
  const compact = JSON.parse(serializeCrossDlcSynergyForSave(syn, { mode: 'compact' }));
  const exp = ((s as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion ??= {
    version: 1,
    lastExpansionDay: day,
  });
  exp.crossDlcSynergy = compact;
}

function injectLiveAlienDecodedBlueprints(s: GameState, blueprints: string[], day: number): void {
  const exp = ((s as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion ??= {
    version: 1,
    lastExpansionDay: day,
  });
  exp.alienTech = {
    decodedBlueprints: [...blueprints],
  };
}

export function runWave69LiveMultiEraArchBridgeTests(): Wave69LiveMultiEraArchBridgeReport {
  const origStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage?: Storage }).localStorage = createMemoryStorage();

  let assertions = 0;
  const failures: string[] = [];
  const check = (cond: boolean, msg: string): void => {
    assertions += 1;
    if (!cond) failures.push(msg);
  };

  let idleWireBytes = 0;
  let activePeakWireBytes = 0;
  let world1Day63LeBytes = 0;
  let exoDay63LeBytes = 0;
  let day300LeBytes = 0;
  let day300ActiveLeBytes = 0;
  let day300SaveKb = 0;

  try {
    // =========================================================================
    // 1. Strict Day 1-9 Zero-Touch Isolation, Suite 61 Care Guard & Idle <= 60 B
    // =========================================================================
    {
      const { state: s } = makeWave69Colony(69001, 1, {
        roomCount: 2,
        withGeothermal: true,
        richResources: true,
      });

      for (let d = 1; d <= 9; d++) {
        s.day = d;
        s.gameTime = d * SECONDS_PER_DAY;
        stepLiveRuntimeBridge(s, 0.1);
      }

      check(
        getLe(s)?.multiEraArch === undefined,
        'Days 1-9 MUST NOT lazily initialize livingExpansion.multiEraArch'
      );

      // Pure read-only verification on Day 9
      const snapBeforeD9 = JSON.stringify(s);
      const stateD9 = getLiveMultiEraArchitecture(s);
      const planD9 = evaluateLiveMultiEraCityPlan(s);
      const digestD9 = getLiveMultiEraArchitectureDigest(s);
      const bridgeSnapD9 = getLiveMultiEraArchitectureSnapshot(s);

      check(
        stateD9.currentMaterialTier === 'wood' &&
          stateD9.day === 9 &&
          stateD9.biome === 'temperate' &&
          stateD9.totalRoomCount === 2 &&
          stateD9.resources.stone === s.resources.stone,
        'Day 9 getLiveMultiEraArchitecture must sync day, biome, resources, and room count read-only'
      );
      check(
        !bridgeSnapD9.initialized &&
          !bridgeSnapD9.unlocked &&
          bridgeSnapD9.unlockDay === LIVE_MULTI_ERA_ARCH_START_DAY &&
          bridgeSnapD9.pristine &&
          bridgeSnapD9.saveBytes === 0,
        'Day 9 snapshot must report uninitialized, locked until Day 10, pristine, 0 bytes'
      );
      check(
        Boolean(planD9.actionLabel) && Boolean(digestD9.headline),
        'Day 9 read-only planner and digest must return plain-English telemetry'
      );
      check(
        JSON.stringify(s) === snapBeforeD9,
        'Day 9 read-only architecture queries must perform ZERO GameState mutation'
      );

      // All 3 paid mutations + daily stepper must reject/no-op cleanly on Day 9
      const resBeforeD9 = { ...s.resources };
      const upD9 = upgradeLiveColonyMaterialTier(s, 'stone');
      const wingD9 = commissionLiveCivilizationWing(s, 'hospital_wing');
      const insD9 = retrofitLiveBiomeThermalInsulation(s, 1);
      const stepD9 = stepLiveMultiEraArchitectureDaily(s);

      check(
        !upD9.ok && upD9.rolledBack && upD9.reasonCode === 'locked_early_days',
        'upgradeLiveColonyMaterialTier must reject with locked_early_days on Day 9'
      );
      check(
        !wingD9.ok && wingD9.rolledBack && wingD9.reasonCode === 'locked_early_days',
        'commissionLiveCivilizationWing must reject with locked_early_days on Day 9'
      );
      check(
        !insD9.ok && insD9.rolledBack && insD9.reasonCode === 'locked_early_days',
        'retrofitLiveBiomeThermalInsulation must reject with locked_early_days on Day 9'
      );
      check(stepD9 === null, 'stepLiveMultiEraArchitectureDaily must return null on Day 9');
      check(
        getLe(s)?.multiEraArch === undefined &&
          s.resources.wood === resBeforeD9.wood &&
          s.resources.stone === resBeforeD9.stone &&
          s.resources.steel === resBeforeD9.steel &&
          s.resources.silver === resBeforeD9.silver,
        'Rejected Day 9 calls must leave livingExpansion.multiEraArch undefined and resources untouched'
      );

      // Suite 61 active care silence on Day 10
      s.day = 10;
      s.gameTime = 10 * SECONDS_PER_DAY;
      (s as unknown as { care?: { active?: unknown } }).care = { active: { kind: 'doctor' } };
      check(
        stepLiveMultiEraArchitectureDaily(s) === null && getLe(s)?.multiEraArch === undefined,
        'stepLiveMultiEraArchitectureDaily must stay silent while Suite 61 s.care.active is set'
      );
      (s as unknown as { care?: { active?: unknown } }).care = undefined;

      // Idle Day-10 pristine step must persist ultra-compact <= 60 B marker with 0 chronicle/AI Mind spam
      const newsPreIdle = s.campNews?.entries?.length ?? 0;
      const aiPreIdle = getLiveAiMindStream(s).dialogues.length;
      const idleStep = stepLiveMultiEraArchitectureDaily(s)!;
      idleWireBytes = idleStep.saveBytes;

      check(
        Boolean(idleStep) &&
          idleStep.initializedNow &&
          idleStep.pristine &&
          idleWireBytes > 0 &&
          idleWireBytes <= LIVE_MULTI_ERA_ARCH_IDLE_MAX_SAVE_BYTES,
        `Idle pristine Day-10 multiEraArch must stay <= ${LIVE_MULTI_ERA_ARCH_IDLE_MAX_SAVE_BYTES}B (got ${idleWireBytes}B)`
      );
      check(
        (s.campNews?.entries?.length ?? 0) === newsPreIdle &&
          getLiveAiMindStream(s).dialogues.length === aiPreIdle,
        'Idle pristine Day-10 step must emit ZERO Chronicle or AI Mind spam'
      );
      check(
        stepLiveMultiEraArchitectureDaily(s) === null,
        'Second daily step on same integer Day 10 must be O(1) idempotent no-op'
      );
    }

    // =========================================================================
    // 2. All 5 Material Tiers Sequential Progression (Wood -> Stone -> Steel ->
    //    Bio-Alloy -> Crystal-Alloy) + Live Tech / Boss Chip Sync + Atomic Rollback
    // =========================================================================
    {
      const { state: s, wallCoords } = makeWave69Colony(69002, 12, {
        roomCount: 2,
        withGeothermal: true,
        richResources: true,
      });

      // Reject non-sequential jump (wood -> steel) with 100% atomic rollback
      const preSkipRes = { ...s.resources };
      const skipRes = upgradeLiveColonyMaterialTier(s, 'steel', { tileCount: 12 });
      check(
        !skipRes.ok &&
          skipRes.rolledBack &&
          skipRes.reasonCode === 'non_sequential_tier' &&
          s.resources.steel === preSkipRes.steel &&
          s.resources.silver === preSkipRes.silver &&
          getLiveMultiEraArchitecture(s).currentMaterialTier === 'wood',
        'Skipping directly from wood to steel must reject with non_sequential_tier and 100% rollback'
      );

      // Reject invalid tileCount <= 0
      const badTile = upgradeLiveColonyMaterialTier(s, 'stone', { tileCount: 0 });
      check(
        !badTile.ok && badTile.rolledBack && badTile.reasonCode === 'invalid_tile_count',
        'tileCount <= 0 must reject with invalid_tile_count and atomic rollback'
      );

      // Reject wood -> stone without Stonecutting tech
      s.research.unlocked.stonecutting = false;
      const noTechStone = upgradeLiveColonyMaterialTier(s, 'stone', { tileCount: 10 });
      check(
        !noTechStone.ok &&
          noTechStone.rolledBack &&
          noTechStone.reasonCode === 'missing_prerequisites' &&
          noTechStone.missingPrerequisiteLabels.includes('Stonecutting'),
        'wood -> stone without Stonecutting must reject with missing_prerequisites'
      );

      // Unlock Stonecutting, test resource shortfall atomic rollback
      s.research.unlocked.stonecutting = true;
      const savedStone = s.resources.stone;
      const savedSilver = s.resources.silver;
      s.resources.stone = 5;
      const poorStone = upgradeLiveColonyMaterialTier(s, 'stone', { tileCount: 10 });
      check(
        !poorStone.ok &&
          poorStone.rolledBack &&
          poorStone.reasonCode === 'insufficient_resources' &&
          poorStone.shortfall.stone > 0 &&
          s.resources.stone === 5 &&
          s.resources.silver === savedSilver,
        'wood -> stone on stone shortfall must perform 100% atomic rollback'
      );
      s.resources.stone = savedStone;

      // TIER 1 -> 2: wood -> stone (10 tiles: 60 stone, 20 silver)
      const stoneBefore = s.resources.stone;
      const silverBeforeStone = s.resources.silver;
      const upStone = upgradeLiveColonyMaterialTier(s, 'stone', { tileCount: 10 });
      check(
        upStone.ok &&
          !upStone.rolledBack &&
          upStone.fromTier === 'wood' &&
          upStone.toTier === 'stone' &&
          upStone.debited.stone === 60 &&
          upStone.debited.silver === 20 &&
          s.resources.stone === stoneBefore - 60 &&
          s.resources.silver === silverBeforeStone - 20 &&
          upStone.wallTilesReinforced === 10 &&
          getLiveMultiEraArchitecture(s).currentMaterialTier === 'stone',
        'wood -> stone upgrade must deduct exact 60 stone & 20 silver and reinforce 10 real wall tiles'
      );
      const stoneWallsOnMap = wallCoords.filter(
        ({ x, y }) => s.tiles[y][x].structure?.type === 'stone_wall' && (s.tiles[y][x].structure?.maxHp ?? 0) >= 320
      ).length;
      check(
        stoneWallsOnMap >= 10,
        `Upgrading to Stone must convert real colony wood_wall tiles into >=320 HP stone_wall tiles (found ${stoneWallsOnMap})`
      );
      check(
        upStone.saveBytes > 0 && upStone.saveBytes <= LIVE_MULTI_ERA_ARCH_TARGET_SAVE_BYTES,
        `Active stone-tier compact wire must stay <= ${LIVE_MULTI_ERA_ARCH_TARGET_SAVE_BYTES}B (got ${upStone.saveBytes}B)`
      );

      // Verify Chronicle + 2-way Architect/Steward AI Mind dialogue emitted
      const streamAfterStone = getLiveAiMindStream(s);
      check(
        streamAfterStone.thoughts.some((t) => t.actorId === 'chief-architect-ai') &&
          streamAfterStone.dialogues.some(
            (d) => d.speakerId === 'chief-architect-ai' && d.intent === 'report'
          ) &&
          streamAfterStone.dialogues.some(
            (d) => d.speakerId === 'colony-leader' && d.intent === 'approval' && d.targetName === 'Chief Architect AI'
          ) &&
          streamAfterStone.dialogues.every((d) => d.intent !== 'order'),
        'Material tier upgrade must log paired 2-way Chief Architect <-> Colony Steward AI Mind dialogue (report + approval, never order)'
      );
      check(
        (s.campNews?.entries ?? []).some((e) => e.title.includes('Masonry Keep')),
        'Material tier upgrade must log Chronicle news entry'
      );

      // TIER 2 -> 3: stone -> steel (requires electricity + metallurgy)
      s.research.unlocked.electricity = true;
      s.research.unlocked.metallurgy = false;
      const noMetaSteel = upgradeLiveColonyMaterialTier(s, 'steel', { tileCount: 10 });
      check(
        !noMetaSteel.ok && noMetaSteel.rolledBack && noMetaSteel.reasonCode === 'missing_prerequisites',
        'stone -> steel without Metallurgy must reject with atomic rollback'
      );
      s.research.unlocked.metallurgy = true;
      const steelBefore = s.resources.steel;
      const compBefore = s.resources.component ?? 0;
      const silverBeforeSteel = s.resources.silver;
      const upSteel = upgradeLiveColonyMaterialTier(s, 'steel', { tileCount: 10 });
      check(
        upSteel.ok &&
          upSteel.toTier === 'steel' &&
          upSteel.debited.steel === 100 &&
          upSteel.debited.component === 10 &&
          upSteel.debited.silver === 60 &&
          s.resources.steel === steelBefore - 100 &&
          (s.resources.component ?? 0) === compBefore - 10 &&
          s.resources.silver === silverBeforeSteel - 60 &&
          getLiveMultiEraArchitecture(s).activeBonuses.wallHp === MULTI_ERA_MATERIAL_TIERS.steel.wallHp,
        'stone -> steel upgrade must deduct exact 100 steel, 10 components, 60 silver and activate 460 HP tier'
      );

      // TIER 3 -> 4: steel -> bio_alloy (requires live Alien Xeno-Decoding!)
      const noXenoBio = upgradeLiveColonyMaterialTier(s, 'bio_alloy', { tileCount: 10 });
      check(
        !noXenoBio.ok &&
          noXenoBio.rolledBack &&
          noXenoBio.reasonCode === 'missing_prerequisites' &&
          noXenoBio.missingPrerequisiteLabels.includes('Alien Xeno-Decoding'),
        'steel -> bio_alloy must reject without decoded Alien Xeno-Decoding blueprint'
      );
      injectLiveAlienDecodedBlueprints(s, ['bio_alloy_wall'], 12);
      check(
        getLiveMultiEraArchitecture(s).unlockedTech.includes('xeno_decoding'),
        'getLiveMultiEraArchitecture must live-sync xeno_decoding from livingExpansion alienTech blueprints'
      );
      const steelPreBio = s.resources.steel;
      const compPreBio = s.resources.component ?? 0;
      const silverPreBio = s.resources.silver;
      const upBio = upgradeLiveColonyMaterialTier(s, 'bio_alloy', { tileCount: 10 });
      check(
        upBio.ok &&
          upBio.toTier === 'bio_alloy' &&
          upBio.debited.steel === 120 &&
          upBio.debited.component === 20 &&
          upBio.debited.silver === 220 &&
          s.resources.steel === steelPreBio - 120 &&
          (s.resources.component ?? 0) === compPreBio - 20 &&
          s.resources.silver === silverPreBio - 220 &&
          getLiveMultiEraArchitecture(s).activeBonuses.wallSelfRepairHpPerSec === 3,
        'steel -> bio_alloy must deduct exact resources and activate +3 HP/s self-repair Bio-Alloy walls'
      );
      const bioWallsOnMap = wallCoords.filter(
        ({ x, y }) => s.tiles[y][x].structure?.type === 'bio_alloy_wall' && (s.tiles[y][x].structure?.maxHp ?? 0) >= 580
      ).length;
      check(
        bioWallsOnMap >= 10,
        `Upgrading to Bio-Alloy must upgrade real map walls to >=580 HP bio_alloy_wall (found ${bioWallsOnMap})`
      );

      // TIER 4 -> 5: bio_alloy -> crystal_alloy (requires Zero-Point Alien Tech + Live Cross-DLC Boss Chip!)
      injectLiveAlienDecodedBlueprints(s, ['bio_alloy_wall', 'zero_point_generator'], 12);
      const noChipCrystal = upgradeLiveColonyMaterialTier(s, 'crystal_alloy', { tileCount: 10 });
      check(
        !noChipCrystal.ok &&
          noChipCrystal.rolledBack &&
          noChipCrystal.reasonCode === 'missing_prerequisites' &&
          noChipCrystal.missingPrerequisiteLabels.some((lbl) => lbl.includes('Chip')),
        'bio_alloy -> crystal_alloy must reject when live crossDlcSynergy has 0 boss chips'
      );

      injectLiveBossChips(s, 1, 0, 12);
      check(
        getLiveMultiEraArchitecture(s).bossChips.signal_chip === 1,
        'getLiveMultiEraArchitecture must live-sync Signal Chip from livingExpansion.crossDlcSynergy'
      );
      const steelPreCrys = s.resources.steel;
      const compPreCrys = s.resources.component ?? 0;
      const silverPreCrys = s.resources.silver;
      const upCrystal = upgradeLiveColonyMaterialTier(s, 'crystal_alloy', { tileCount: 10 });
      check(
        upCrystal.ok &&
          upCrystal.toTier === 'crystal_alloy' &&
          upCrystal.debited.steel === 160 &&
          upCrystal.debited.component === 30 &&
          upCrystal.debited.silver === 600 &&
          s.resources.steel === steelPreCrys - 160 &&
          (s.resources.component ?? 0) === compPreCrys - 30 &&
          s.resources.silver === silverPreCrys - 600 &&
          getLiveMultiEraArchitecture(s).activeBonuses.wallHp === 740 &&
          getLiveMultiEraArchitecture(s).activeBonuses.wallSelfRepairHpPerSec === 4 &&
          getLiveMultiEraArchitecture(s).activeBonuses.roomImpressivenessBonusPct === 8 &&
          getLiveMultiEraArchitecture(s).activeBonuses.thermalInsulationBonusPct === 12,
        'bio_alloy -> crystal_alloy must deduct exact resources and unlock 740 HP Photonic Crystal-Alloy bonuses'
      );

      // Cannot downgrade or repeat crystal_alloy
      const repeatTier = upgradeLiveColonyMaterialTier(s, 'crystal_alloy', { tileCount: 5 });
      const downgradeTier = upgradeLiveColonyMaterialTier(s, 'stone', { tileCount: 5 });
      check(
        !repeatTier.ok &&
          repeatTier.reasonCode === 'already_at_or_above_tier' &&
          !downgradeTier.ok &&
          downgradeTier.reasonCode === 'already_at_or_above_tier',
        'Repeating or downgrading material tier must reject with already_at_or_above_tier'
      );
    }

    // =========================================================================
    // 3. All 5 Specialized Megastructure Wings (Canonical + Alias IDs),
    //    Power-Paused vs Powered Multi-Day Completion & Bounded Operational Benefits
    // =========================================================================
    {
      const { state: s, cx, cy } = makeWave69Colony(69003, 15, {
        roomCount: 2,
        withGeothermal: false, // start UNPOWERED to prove power-pause!
        withResearchBench: true,
        richResources: true,
      });

      // Advance cleanly to bio_alloy so all 5 wings can be tested sequentially
      s.research.unlocked.stonecutting = true;
      s.research.unlocked.electricity = true;
      s.research.unlocked.metallurgy = true;
      injectLiveAlienDecodedBlueprints(s, ['bio_alloy_wall', 'zero_point_generator'], 15);
      injectLiveBossChips(s, 1, 1, 15);

      check(upgradeLiveColonyMaterialTier(s, 'stone', { tileCount: 8 }).ok, 'Wing suite prep: stone tier ok');
      check(upgradeLiveColonyMaterialTier(s, 'steel', { tileCount: 8 }).ok, 'Wing suite prep: steel tier ok');
      check(upgradeLiveColonyMaterialTier(s, 'bio_alloy', { tileCount: 8 }).ok, 'Wing suite prep: bio_alloy tier ok');
      check(upgradeLiveColonyMaterialTier(s, 'crystal_alloy', { tileCount: 8 }).ok, 'Wing suite prep: crystal_alloy tier ok');

      // Prerequisite rejection on hospital_wing before Field Medicine
      s.research.unlocked.medicine_craft = false;
      const steelNoMed = s.resources.steel;
      const failHosp = commissionLiveCivilizationWing(s, 'hospital_wing');
      check(
        !failHosp.ok &&
          failHosp.rolledBack &&
          failHosp.reasonCode === 'missing_prerequisites' &&
          s.resources.steel === steelNoMed,
        'Commissioning hospital_wing without Field Medicine must reject with atomic rollback'
      );

      // Unlock Field Medicine, test resource shortfall atomic rollback
      s.research.unlocked.medicine_craft = true;
      const savedSilverHosp = s.resources.silver;
      s.resources.silver = 10;
      const poorHosp = commissionLiveCivilizationWing(s, 'hospital_wing');
      check(
        !poorHosp.ok &&
          poorHosp.rolledBack &&
          poorHosp.reasonCode === 'insufficient_resources' &&
          s.resources.silver === 10,
        'Commissioning hospital_wing on silver shortfall must perform 100% atomic rollback'
      );
      s.resources.silver = savedSilverHosp;

      // Commission Wing #1: hospital_wing
      const hospSpec = CIVILIZATION_WING_CATALOG.hospital_wing;
      const steelPreHosp = s.resources.steel;
      const stonePreHosp = s.resources.stone;
      const compPreHosp = s.resources.component ?? 0;
      const commHosp = commissionLiveCivilizationWing(s, 'hospital_wing');
      check(
        commHosp.ok &&
          !commHosp.rolledBack &&
          commHosp.wingId === 'hospital_wing' &&
          s.resources.steel === steelPreHosp - hospSpec.cost.steel &&
          s.resources.stone === stonePreHosp - hospSpec.cost.stone &&
          (s.resources.component ?? 0) === compPreHosp - hospSpec.cost.component &&
          getLiveMultiEraArchitecture(s).wings.hospital_wing.status === 'under_construction' &&
          getLiveMultiEraArchitecture(s).activeBonuses.immunityGainBonusPct === 0,
        'Commissioning hospital_wing must deduct exact real resources with zero instant freebie bonus'
      );

      // Duplicate commission while under_construction must reject atomically
      const dupHosp = commissionLiveCivilizationWing(s, 'hospital_wing');
      check(
        !dupHosp.ok && dupHosp.rolledBack && dupHosp.reasonCode === 'already_under_construction',
        'Duplicate wing commission while under construction must reject atomically'
      );

      // UNPOWERED daily step -> hospital_wing MUST pause with 0 progress!
      s.day = 16;
      s.gameTime = 16 * SECONDS_PER_DAY;
      const pausedTick = stepLiveMultiEraArchitectureDaily(s)!;
      check(
        Boolean(pausedTick) &&
          !pausedTick.powered &&
          pausedTick.pausedWingIds.includes('hospital_wing') &&
          getLiveMultiEraArchitecture(s).wings.hospital_wing.stepsCompleted === 0,
        'Unpowered colony must pause hospital_wing construction with 0 step progress'
      );

      // Connect real Geothermal Generator (+3600W) -> powered multi-day completion!
      placeBuilt(s, cx + 10, cy + 8, 'geothermal_generator');
      markGridDirty(s);
      const dialogsPreComplete = getLiveAiMindStream(s).dialogues.length;
      const alertsPreComplete = s.alerts.length;
      let hospCompleted = false;
      for (let stepDay = 17; stepDay <= 24 && !hospCompleted; stepDay++) {
        s.day = stepDay;
        s.gameTime = stepDay * SECONDS_PER_DAY;
        const tick = stepLiveMultiEraArchitectureDaily(s)!;
        check(Boolean(tick) && tick.powered, `Powered day ${stepDay} must advance wing construction`);
        if (tick.completedWingIds.includes('hospital_wing')) {
          hospCompleted = true;
        }
      }
      check(
        hospCompleted &&
          getLiveMultiEraArchitecture(s).wings.hospital_wing.status === 'operational' &&
          getLiveMultiEraArchitecture(s).wings.hospital_wing.completedCount === 1 &&
          getLiveMultiEraArchitecture(s).activeBonuses.immunityGainBonusPct === 15 &&
          getLiveAiMindStream(s).dialogues.length >= dialogsPreComplete + 2 &&
          s.alerts.length > alertsPreComplete,
        'Powered daily steps must complete hospital_wing, activate +15% immunity bonus, and log Chronicle + 2-way AI Mind dialogue'
      );

      // Commission Wings #2-#5 using friendly aliases AND verifying canonical resolution + live tech sync!
      const unlockedExt = s.research.unlocked as unknown as Record<string, boolean>;
      unlockedExt.sacred_doctrines = true;
      unlockedExt.grand_architecture = true;
      unlockedExt.biotech_gestation = true;
      unlockedExt.transport_pods = true;
      s.research.unlocked.starship = true;
      // Top up resources cleanly to fund all 4 remaining megastructure wings
      s.resources.wood += 600;
      s.resources.stone += 1200;
      s.resources.steel += 2500;
      s.resources.component = (s.resources.component ?? 0) + 120;
      s.resources.silver += 6000;

      const commThrone = commissionLiveCivilizationWing(s, 'throne_wing');
      const commUni = commissionLiveCivilizationWing(s, 'university_wing');
      const commGene = commissionLiveCivilizationWing(s, 'gene_lab_wing');
      const commSpace = commissionLiveCivilizationWing(s, 'spaceport_wing');

      check(
        commThrone.ok && commThrone.wingId === 'throne_sanctuary',
        'throne_wing alias must commission canonical throne_sanctuary'
      );
      check(
        commUni.ok && commUni.wingId === 'academy_university',
        'university_wing alias must commission canonical academy_university'
      );
      check(
        commGene.ok && commGene.wingId === 'biotech_gene_lab',
        'gene_lab_wing alias must commission canonical biotech_gene_lab'
      );
      check(
        commSpace.ok && commSpace.wingId === 'orbital_spaceport',
        'spaceport_wing alias must commission canonical orbital_spaceport'
      );

      // Step powered days until all 5 megastructure wings are operational
      let curDay = s.day;
      for (let i = 0; i < 12; i++) {
        curDay += 1;
        s.day = curDay;
        s.gameTime = curDay * SECONDS_PER_DAY;
        stepLiveMultiEraArchitectureDaily(s);
        if (getLiveMultiEraArchitecture(s).counters.wingsCompleted >= 5) break;
      }

      const all5State = getLiveMultiEraArchitecture(s);
      check(
        CIVILIZATION_WING_IDS.every((wid) => all5State.wings[wid].completedCount === 1) &&
          all5State.counters.wingsCompleted === 5 &&
          all5State.activeBonuses.immunityGainBonusPct === 15 &&
          all5State.activeBonuses.majestyBonusPct === 18 &&
          all5State.activeBonuses.researchSpeedBonusPct === 22 &&
          all5State.activeBonuses.pollutionContainmentBonusPct === 15 &&
          all5State.activeBonuses.launchPrepReductionPct === 15,
        'All 5 megastructure wings must reach operational status with exact catalog bonuses'
      );

      // Verify bounded authentic live operational wing benefits on a real powered day!
      s.pawns[0].illness = {
        type: 'flu',
        severity: 45,
        immunity: 30,
        tendedUntil: 0,
        tendQuality: 0,
      };
      s.research.unlocked.precision_turrets = false;
      s.research.activeTech = 'precision_turrets';
      s.research.progress.precision_turrets = 20;
      s.tiles[cy][cx].filth = 3;
      s.tiles[cy][cx + 1].filth = 2;
      s.shipLaunch = { active: true, progress: 40, nextWaveAt: 1e9, wavesSpawned: 0 };
      markGridDirty(s);

      // Unpowered blackout day -> ZERO operational wing freebies!
      curDay += 1;
      s.day = curDay;
      s.gameTime = curDay * SECONDS_PER_DAY;
      const blackoutTick = stepLiveMultiEraArchitectureDaily(s, { powered: false })!;
      check(Boolean(blackoutTick) && !blackoutTick.powered, 'Blackout day must report powered=false');
      check(
        blackoutTick.wingOperationalEffects.length === 0,
        'Unpowered blackout must grant 0 operational wing effects (zero freebies)'
      );
      check(
        (s.pawns[0].illness?.immunity ?? 0) === 30 &&
          (s.research.progress.precision_turrets ?? 0) === 20 &&
          s.tiles[cy][cx].filth === 3 &&
          (s.shipLaunch?.progress ?? 0) === 40,
        'Unpowered blackout must leave immunity, research progress, filth, and launch progress unchanged'
      );

      // Powered day -> all 5 operational wings apply authentic bounded benefits!
      curDay += 1;
      s.day = curDay;
      s.gameTime = curDay * SECONDS_PER_DAY;
      const opsTick = stepLiveMultiEraArchitectureDaily(s)!;
      check(Boolean(opsTick) && opsTick.powered, 'Powered operational day must execute cleanly');
      check((s.pawns[0].illness?.immunity ?? 0) > 30, 'Operational Hospital Wing must boost ill colonist immunity');
      check(
        s.pawns[0].thoughts.some((t) => t.id === 'w69_arch_throne_majesty' && t.moodDelta >= 2 && t.moodDelta <= 5),
        'Operational Throne Sanctuary must grant bounded +2..+5 civic majesty thought'
      );
      check(
        (s.research.progress.precision_turrets ?? 0) > 20,
        'Operational Grand Academy must advance active research when research bench exists'
      );
      check(
        s.tiles[cy][cx].filth === 0 && s.tiles[cy][cx + 1].filth === 0,
        'Operational Biotech Gene Lab must scrub up to 2 contaminated tiles'
      );
      check(
        (s.shipLaunch?.progress ?? 0) > 40,
        'Operational Orbital Spaceport must accelerate active ship launch prep'
      );
      check(
        opsTick.wingOperationalEffects.length === 5,
        `All 5 operational wings must report active effects (got ${opsTick.wingOperationalEffects.length}/5)`
      );

      // Invalid wing ID must reject atomically
      const resPreBadWing = { ...s.resources };
      const badWing = commissionLiveCivilizationWing(
        s,
        'unknown_wing' as unknown as 'hospital_wing'
      );
      check(
        !badWing.ok &&
          badWing.rolledBack &&
          badWing.reasonCode === 'invalid_wing' &&
          s.resources.steel === resPreBadWing.steel &&
          s.resources.silver === resPreBadWing.silver,
        'Unknown megastructure wing ID must reject with invalid_wing and 100% atomic rollback'
      );

      // Wing copy cap (max 3 operational copies per wing -> 4th rejects with wing_cap_reached)
      s.resources.stone += 500;
      s.resources.steel += 1000;
      s.resources.component = (s.resources.component ?? 0) + 40;
      s.resources.silver += 1500;
      for (let copy = 2; copy <= 3; copy++) {
        const cCopy = commissionLiveCivilizationWing(s, 'hospital_wing');
        check(cCopy.ok, `Hospital Wing expansion copy #${copy} must commission cleanly`);
        for (let step = 0; step < 5; step++) {
          curDay += 1;
          s.day = curDay;
          s.gameTime = curDay * SECONDS_PER_DAY;
          stepLiveMultiEraArchitectureDaily(s);
          if (getLiveMultiEraArchitecture(s).wings.hospital_wing.completedCount >= copy) break;
        }
        check(
          getLiveMultiEraArchitecture(s).wings.hospital_wing.completedCount === copy,
          `Hospital Wing expansion copy #${copy} must reach operational status`
        );
      }
      const steelPreCap = s.resources.steel;
      const capWing = commissionLiveCivilizationWing(s, 'hospital_wing');
      check(
        !capWing.ok &&
          capWing.rolledBack &&
          capWing.reasonCode === 'wing_cap_reached' &&
          s.resources.steel === steelPreCap,
        '4th copy of Hospital Wing must reject with wing_cap_reached and atomic rollback'
      );

      // Verify wing tier_too_low & prerequisite checks on fresh stone colony
      const { state: gateCol } = makeWave69Colony(69009, 14, {
        roomCount: 2,
        withGeothermal: true,
        richResources: true,
      });
      gateCol.research.unlocked.stonecutting = true;
      gateCol.research.unlocked.electricity = true;
      upgradeLiveColonyMaterialTier(gateCol, 'stone', { tileCount: 6 });
      const lowTierUni = commissionLiveCivilizationWing(gateCol, 'university_wing');
      check(
        !lowTierUni.ok && lowTierUni.rolledBack && lowTierUni.reasonCode === 'tier_too_low',
        'Grand Academy Wing must reject with tier_too_low while colony is only at Stone tier'
      );
      const lowTierSpace = commissionLiveCivilizationWing(gateCol, 'spaceport_wing');
      check(
        !lowTierSpace.ok && lowTierSpace.rolledBack && lowTierSpace.reasonCode === 'tier_too_low',
        'Orbital Spaceport Wing must reject with tier_too_low below Bio-Alloy tier'
      );
      const noSacredThrone = commissionLiveCivilizationWing(gateCol, 'throne_wing');
      check(
        !noSacredThrone.ok &&
          noSacredThrone.rolledBack &&
          noSacredThrone.reasonCode === 'missing_prerequisites',
        'Imperial Throne Sanctuary must reject without Sacred Doctrines / Ideology / Royalty'
      );
      // Verify live Ideology creed syncs sacred_doctrines automatically!
      (gateCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion.ideoligion = {
        version: 1,
        colonyCreed: 'radiant_hearth',
        colonists: {},
      };
      check(
        getLiveMultiEraArchitecture(gateCol).unlockedTech.includes('sacred_doctrines'),
        'Live livingExpansion.ideoligion creed must automatically sync sacred_doctrines'
      );
      check(
        commissionLiveCivilizationWing(gateCol, 'throne_sanctuary').ok,
        'Synced sacred_doctrines from live ideoligion must unlock throne_sanctuary commissioning'
      );

      // Verify active peak compact wire size with Crystal-Alloy + ALL 5 wings completed + 3 Hospital copies!
      const peakBytes = utf8Bytes(JSON.stringify(getLe(s)?.multiEraArch ?? {}));
      activePeakWireBytes = Math.max(activePeakWireBytes, peakBytes);
      check(
        peakBytes > 0 && peakBytes <= LIVE_MULTI_ERA_ARCH_TARGET_SAVE_BYTES,
        `Full active Crystal-Alloy + 5-wing compact wire must stay <= ${LIVE_MULTI_ERA_ARCH_TARGET_SAVE_BYTES}B (got ${peakBytes}B)`
      );
    }

    // =========================================================================
    // 4. Bio-Alloy (+3 HP/s) & Crystal-Alloy (+4 HP/s) Daily Wall Self-Repair
    // =========================================================================
    {
      const { state: s, wallCoords } = makeWave69Colony(69004, 14, {
        roomCount: 2,
        withGeothermal: true,
        richResources: true,
      });
      s.research.unlocked.stonecutting = true;
      s.research.unlocked.electricity = true;
      s.research.unlocked.metallurgy = true;
      upgradeLiveColonyMaterialTier(s, 'stone', { tileCount: 10 });
      upgradeLiveColonyMaterialTier(s, 'steel', { tileCount: 10 });

      // At steel tier (0 HP/s self-repair), damaged walls must heal 0 HP
      const w0 = wallCoords[0];
      const w1 = wallCoords[1];
      s.tiles[w0.y][w0.x].structure!.hp = 120;
      s.tiles[w1.y][w1.x].structure!.hp = 150;
      s.day = 15;
      s.gameTime = 15 * SECONDS_PER_DAY;
      const steelTick = stepLiveMultiEraArchitectureDaily(s)!;
      check(
        steelTick.wallsRepairedCount === 0 &&
          steelTick.totalWallHpRepaired === 0 &&
          s.tiles[w0.y][w0.x].structure!.hp === 120,
        'Steel tier (0 HP/s) must repair 0 HP on damaged walls'
      );

      // Upgrade to Bio-Alloy (+3 HP/s) -> heals 180 HP/wall/day, strictly <= maxHp!
      injectLiveAlienDecodedBlueprints(s, ['bio_alloy_wall'], 15);
      check(upgradeLiveColonyMaterialTier(s, 'bio_alloy', { tileCount: 12 }).ok, 'Bio-Alloy tier ok for self-repair test');
      const bioMaxHp = s.tiles[w0.y][w0.x].structure!.maxHp;
      s.tiles[w0.y][w0.x].structure!.hp = 100;
      s.tiles[w1.y][w1.x].structure!.hp = bioMaxHp - 25; // lightly scratched -> must cap cleanly at maxHp!
      s.day = 16;
      s.gameTime = 16 * SECONDS_PER_DAY;
      const bioTick = stepLiveMultiEraArchitectureDaily(s)!;
      const bioHealOnW0 = s.tiles[w0.y][w0.x].structure!.hp - 100;
      check(
        bioTick.wallsRepairedCount === 2 &&
          bioHealOnW0 === 180 &&
          s.tiles[w1.y][w1.x].structure!.hp === bioMaxHp &&
          bioTick.totalWallHpRepaired === 205,
        `Bio-Alloy (+3 HP/s) must deterministically repair 180 HP on heavy damage & cap scratched wall at maxHp (got w0=+${bioHealOnW0}, total=${bioTick.totalWallHpRepaired})`
      );

      // Upgrade to Photonic Crystal-Alloy (+4 HP/s) -> heals strictly MORE (240 HP/wall/day > 180)!
      injectLiveAlienDecodedBlueprints(s, ['bio_alloy_wall', 'zero_point_generator'], 16);
      injectLiveBossChips(s, 0, 1, 16);
      check(upgradeLiveColonyMaterialTier(s, 'crystal_alloy', { tileCount: 12 }).ok, 'Crystal-Alloy tier ok for self-repair test');
      s.tiles[w0.y][w0.x].structure!.hp = 100;
      s.tiles[w1.y][w1.x].structure!.hp = s.tiles[w1.y][w1.x].structure!.maxHp;
      s.day = 17;
      s.gameTime = 17 * SECONDS_PER_DAY;
      const crysTick = stepLiveMultiEraArchitectureDaily(s)!;
      const crysHealOnW0 = s.tiles[w0.y][w0.x].structure!.hp - 100;
      check(
        crysTick.wallsRepairedCount === 1 &&
          crysHealOnW0 === 240 &&
          crysHealOnW0 > bioHealOnW0 &&
          s.tiles[w0.y][w0.x].structure!.hp <= s.tiles[w0.y][w0.x].structure!.maxHp,
        `Photonic Crystal-Alloy (+4 HP/s) must repair strictly more than Bio-Alloy (got +${crysHealOnW0} vs +${bioHealOnW0})`
      );
    }

    // =========================================================================
    // 5. Tundra & Desert Biome Thermal Insulation Retrofits + Planner/Digest
    // =========================================================================
    {
      // Frozen Tundra colony (4 rooms)
      const { state: tundra } = makeWave69Colony(69005, 12, {
        biome: 'tundra',
        roomCount: 4,
        withGeothermal: true,
        richResources: false,
      });
      const tundraPlanBefore = evaluateLiveMultiEraCityPlan(tundra);
      check(
        tundraPlanBefore.biome === 'tundra' &&
          tundraPlanBefore.actionKind === 'insulate_biome_rooms' &&
          Boolean(tundraPlanBefore.thermalAlert),
        'Tundra planner must prioritize thermal room insulation when uninsulated rooms exist'
      );

      // Resource shortfall rollback in Tundra
      const savedTundraWood = tundra.resources.wood;
      tundra.resources.wood = 2;
      const poorTundra = retrofitLiveBiomeThermalInsulation(tundra, 2);
      check(
        !poorTundra.ok &&
          poorTundra.rolledBack &&
          poorTundra.reasonCode === 'insufficient_resources' &&
          tundra.resources.wood === 2,
        'Tundra thermal insulation shortfall must perform 100% atomic rollback'
      );
      tundra.resources.wood = savedTundraWood;

      // Partial retrofit: 2 of 4 rooms
      const tCost = MULTI_ERA_BIOME_PROFILES.tundra.perRoomInsulationCost;
      const tWoodPre = tundra.resources.wood;
      const tStonePre = tundra.resources.stone;
      const tSteelPre = tundra.resources.steel;
      const tSilverPre = tundra.resources.silver;
      const ins2 = retrofitLiveBiomeThermalInsulation(tundra, 2);
      check(
        ins2.ok &&
          ins2.roomsInsulated === 2 &&
          tundra.resources.wood === tWoodPre - tCost.wood * 2 &&
          tundra.resources.stone === tStonePre - tCost.stone * 2 &&
          tundra.resources.steel === tSteelPre - tCost.steel * 2 &&
          tundra.resources.silver === tSilverPre - tCost.silver * 2 &&
          getLiveMultiEraArchitecture(tundra).insulatedRoomCount === 2,
        'Tundra 2-room retrofit must deduct exact real Wood/Stone/Steel/Silver and update insulatedRoomCount'
      );
      // Complete remaining rooms
      const insRest = retrofitLiveBiomeThermalInsulation(tundra);
      check(
        insRest.ok &&
          insRest.roomsInsulated === 2 &&
          getLiveMultiEraArchitecture(tundra).insulatedRoomCount === 4 &&
          evaluateLiveMultiEraCityPlan(tundra).thermalAlert === null,
        'Insulating remaining Tundra rooms must clear thermalAlert cleanly'
      );
      const insExtra = retrofitLiveBiomeThermalInsulation(tundra, 1);
      check(
        !insExtra.ok && insExtra.rolledBack && insExtra.reasonCode === 'no_uninsulated_rooms',
        'Retrofitting already-insulated colony must reject with no_uninsulated_rooms'
      );

      // Scorching Desert colony (uses ZERO timber, stone sun-shields + passive coolers)
      const { state: desert } = makeWave69Colony(69006, 12, {
        biome: 'desert',
        roomCount: 3,
        withGeothermal: true,
        richResources: false,
      });
      desert.resources.wood = 0; // Desert insulation must succeed with 0 Wood!
      const dStonePre = desert.resources.stone;
      const dSteelPre = desert.resources.steel;
      const dSilverPre = desert.resources.silver;
      const dCost = MULTI_ERA_BIOME_PROFILES.desert.perRoomInsulationCost;
      const insDesert = retrofitLiveBiomeThermalInsulation(desert);
      check(
        insDesert.ok &&
          insDesert.biome === 'desert' &&
          insDesert.roomsInsulated === 3 &&
          insDesert.debited.wood === 0 &&
          desert.resources.wood === 0 &&
          desert.resources.stone === dStonePre - dCost.stone * 3 &&
          desert.resources.steel === dSteelPre - dCost.steel * 3 &&
          desert.resources.silver === dSilverPre - dCost.silver * 3 &&
          getLiveMultiEraArchitecture(desert).insulatedRoomCount === 3,
        'Desert thermal insulation must spend 0 Wood and deduct exact Stone/Steel/Silver across all 3 rooms'
      );
    }

    // =========================================================================
    // 6. 30Hz === 60Hz Bit-Exact Parity, All 5 Wire Formats & Mirror Dedup
    // =========================================================================
    {
      const setupParityColony = (): { state: GameState; wallCoord: { x: number; y: number } } => {
        const { state: s, wallCoords } = makeWave69Colony(69007, 14, {
          roomCount: 2,
          withGeothermal: true,
          richResources: true,
        });
        s.research.unlocked.stonecutting = true;
        s.research.unlocked.electricity = true;
        s.research.unlocked.metallurgy = true;
        s.research.unlocked.medicine_craft = true;
        injectLiveAlienDecodedBlueprints(s, ['bio_alloy_wall'], 14);
        upgradeLiveColonyMaterialTier(s, 'stone', { tileCount: 10 });
        upgradeLiveColonyMaterialTier(s, 'steel', { tileCount: 10 });
        upgradeLiveColonyMaterialTier(s, 'bio_alloy', { tileCount: 10 });
        commissionLiveCivilizationWing(s, 'hospital_wing');
        s.tiles[wallCoords[0].y][wallCoords[0].x].structure!.hp = 120;
        return { state: s, wallCoord: wallCoords[0] };
      };

      const col30 = setupParityColony();
      const col60 = setupParityColony();

      const runAtHz = (s: GameState, hz: number): void => {
        const dt = 1 / hz;
        // Advance across 2 full game days (Day 15 and Day 16)
        const totalSteps = Math.round(SECONDS_PER_DAY * 2 * hz);
        const startSim = s.gameTime;
        for (let step = 1; step <= totalSteps; step++) {
          const simNow = startSim + step * dt;
          s.gameTime = simNow;
          s.day = Math.floor(simNow / SECONDS_PER_DAY) + 1;
          s.hour = ((simNow % SECONDS_PER_DAY) / SECONDS_PER_DAY) * 24;
          stepLiveRuntimeBridge(s, dt);
        }
      };

      runAtHz(col30.state, 30);
      runAtHz(col60.state, 60);

      const arch30 = JSON.stringify(getLe(col30.state)?.multiEraArch);
      const arch60 = JSON.stringify(getLe(col60.state)?.multiEraArch);
      const wallHp30 = col30.state.tiles[col30.wallCoord.y][col30.wallCoord.x].structure?.hp;
      const wallHp60 = col60.state.tiles[col60.wallCoord.y][col60.wallCoord.x].structure?.hp;
      const digest30 = JSON.stringify(getLiveMultiEraArchitectureDigest(col30.state));
      const digest60 = JSON.stringify(getLiveMultiEraArchitectureDigest(col60.state));

      check(
        arch30 === arch60 &&
          wallHp30 === wallHp60 &&
          (wallHp30 ?? 0) > 120 &&
          digest30 === digest60 &&
          getLiveMultiEraArchitecture(col30.state).wings.hospital_wing.stepsCompleted > 0,
        `30Hz === 60Hz bit-exact parity required for multiEraArch wire, wall self-repair HP (${wallHp30} vs ${wallHp60}), and wing progress`
      );

      // All 5 wire formats compatibility check
      let coreSample = createMultiEraArchitectureState({
        seed: 6908,
        day: 25,
        biome: 'tundra',
        resources: { wood: 1000, stone: 1000, steel: 1500, component: 80, silver: 5000 },
        unlockedTech: ['stonecutting', 'electricity', 'metallurgy', 'medicine_craft'],
      });
      coreSample = upgradeColonyArchitecturalTier(coreSample, 'stone', { tileCount: 10 }).state;
      coreSample = commissionWingConstruction(coreSample, 'hospital_wing').state;
      const compactStr = serializeMultiEraArchitectureForSave(coreSample, { compact: true });
      const richStr = serializeMultiEraArchitectureForSave(coreSample, { mode: 'rich' });

      // Format 1: Idle marker { v: 1 }
      const f1 = makeWave69Colony(69011, 15).state;
      (f1 as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 15,
        multiEraArch: { v: 1 },
      };
      check(
        getLiveMultiEraArchitectureSnapshot(f1).initialized &&
          getLiveMultiEraArchitectureSnapshot(f1).pristine &&
          getLiveMultiEraArchitecture(f1).currentMaterialTier === 'wood',
        'Wire format 1 ({ v: 1 } idle marker) must decode cleanly as pristine wood tier'
      );

      // Format 2: Compact JSON string
      const f2 = makeWave69Colony(69012, 25).state;
      (f2 as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 25,
        multiEraArch: compactStr,
      };
      check(
        getLiveMultiEraArchitecture(f2).currentMaterialTier === 'stone' &&
          getLiveMultiEraArchitecture(f2).wings.hospital_wing.status === 'under_construction',
        'Wire format 2 (compact JSON string) must decode tier and wing state cleanly'
      );

      // Format 3: Compact JSON object
      const f3 = makeWave69Colony(69013, 25).state;
      (f3 as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 25,
        multiEraArch: JSON.parse(compactStr),
      };
      check(
        getLiveMultiEraArchitecture(f3).currentMaterialTier === 'stone' &&
          getLiveMultiEraArchitecture(f3).wings.hospital_wing.status === 'under_construction',
        'Wire format 3 (compact JSON object) must decode tier and wing state cleanly'
      );

      // Format 4: Rich JSON object & string
      const f4 = makeWave69Colony(69014, 25).state;
      (f4 as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 25,
        multiEraArch: JSON.parse(richStr),
      };
      check(
        getLiveMultiEraArchitecture(f4).currentMaterialTier === 'stone' &&
          getLiveMultiEraArchitecture(f4).wings.hospital_wing.status === 'under_construction',
        'Wire format 4 (rich JSON object) must decode tier and wing state cleanly'
      );

      // Format 5: Malformed payload -> fail closed without throwing
      const f5 = makeWave69Colony(69015, 25).state;
      (f5 as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 25,
        multiEraArch: '{broken_arch_json',
      };
      check(
        !getLiveMultiEraArchitectureSnapshot(f5).initialized &&
          getLiveMultiEraArchitecture(f5).currentMaterialTier === 'wood',
        'Wire format 5 (malformed JSON) must fail closed safely without throwing'
      );

      // Save / reload + top-level mirror deduplication in storage.ts
      const heavy = col30.state;
      (heavy as unknown as Record<string, unknown>).wave68MultiEraArch = { stray: true };
      (heavy as unknown as Record<string, unknown>).wave69MultiEraArch = { stray: true };
      (heavy as unknown as Record<string, unknown>).multiEraArch = { stray: true };

      const serialized = serializeGameState(heavy);
      const parsedRaw = JSON.parse(serialized) as Record<string, unknown>;
      check(
        parsedRaw.wave68MultiEraArch === undefined &&
          parsedRaw.wave69MultiEraArch === undefined &&
          parsedRaw.multiEraArch === undefined,
        'storage.ts must deduplicate stray top-level multiEraArch mirrors'
      );
      const reloaded = deserializeGameState(serialized)!;
      check(
        Boolean(reloaded) &&
          getLiveMultiEraArchitecture(reloaded).currentMaterialTier === 'bio_alloy' &&
          getLiveMultiEraArchitecture(reloaded).wings.hospital_wing.stepsCompleted ===
            getLiveMultiEraArchitecture(heavy).wings.hospital_wing.stepsCompleted,
        'serializeGameState + deserializeGameState must preserve Multi-Era tier and wing progress losslessly'
      );

      const slotRes = saveGame(heavy);
      const loadedSlot = slotRes.ok ? loadSaveSlot(heavy.colonyId) : null;
      check(
        slotRes.ok &&
          Boolean(loadedSlot) &&
          getLiveMultiEraArchitecture(loadedSlot!).currentMaterialTier === 'bio_alloy',
        'saveGame + loadSaveSlot must restore Multi-Era architecture losslessly'
      );
      if (heavy.colonyId) deleteSaveSlot(heavy.colonyId);

      // Read-only zero mutation on reloaded save
      const reloadJsonBefore = JSON.stringify(reloaded);
      getLiveMultiEraArchitecture(reloaded);
      evaluateLiveMultiEraCityPlan(reloaded);
      getLiveMultiEraArchitectureDigest(reloaded);
      getLiveMultiEraArchitectureSnapshot(reloaded);
      check(
        JSON.stringify(reloaded) === reloadJsonBefore,
        'Read-only Multi-Era APIs must perform ZERO mutations on reloaded saves'
      );
    }

    // =========================================================================
    // 7. World #1 Day-63, Exoplanet Day-63 & Day-300 Strict Save Budgets
    //    (le < 9.6 KB, Day-300 Full Save < 115 KB), Plain-English & Zero-RNG Audits
    // =========================================================================
    {
      const { state: longCol } = makeWave69Colony(69017, 1, {
        roomCount: 3,
        withGeothermal: true,
        richResources: true,
      });
      activateAutopilot(longCol);
      for (let d = 1; d <= 63; d++) {
        longCol.day = d;
        longCol.gameTime = d * SECONDS_PER_DAY;
        stepLiveRuntimeBridge(longCol, 0.1);
      }
      world1Day63LeBytes = utf8Bytes(JSON.stringify(getLe(longCol) ?? {}));
      check(
        world1Day63LeBytes < 9600,
        `World #1 Day-63 livingExpansion must stay < 9.6 KB (got ${world1Day63LeBytes}B)`
      );

      const compN = compactLivingExpansionMetadata(longCol, false)!;
      const compA = compactLivingExpansionMetadata(longCol, true)!;
      check(utf8Bytes(JSON.stringify(compN)) < 9600, 'compactLivingExpansionMetadata(normal) must stay < 9.6 KB');
      check(utf8Bytes(JSON.stringify(compA)) < 9600, 'compactLivingExpansionMetadata(aggressive) must stay < 9.6 KB');

      // Day 300 idle check
      longCol.day = 300;
      longCol.gameTime = 300 * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(longCol, 0.1);
      day300LeBytes = utf8Bytes(JSON.stringify(getLe(longCol) ?? {}));
      const ser300 = serializeGameState(longCol);
      day300SaveKb = utf8Bytes(ser300) / 1024;
      const parsed300 = JSON.parse(ser300) as { livingExpansion?: Record<string, unknown> };
      const savedLe300Bytes = utf8Bytes(JSON.stringify(parsed300.livingExpansion ?? {}));
      check(day300LeBytes < 9600, `World #1 Day-300 live livingExpansion must stay < 9.6 KB (got ${day300LeBytes}B)`);
      check(savedLe300Bytes < 9600, `World #1 Day-300 saved livingExpansion must stay < 9.6 KB (got ${savedLe300Bytes}B)`);
      check(day300SaveKb < 115, `World #1 Day-300 full save must stay < 115 KB (got ${day300SaveKb.toFixed(1)}KB)`);

      // Now upgrade Day-300 colony all the way to Crystal-Alloy + commission wings and re-verify < 9.6 KB & < 115 KB!
      longCol.resources.wood += 3000;
      longCol.resources.stone += 3000;
      longCol.resources.steel += 5000;
      longCol.resources.component = (longCol.resources.component ?? 0) + 300;
      longCol.resources.silver += 25000;
      longCol.research.unlocked.stonecutting = true;
      longCol.research.unlocked.electricity = true;
      longCol.research.unlocked.metallurgy = true;
      longCol.research.unlocked.medicine_craft = true;
      longCol.research.unlocked.starship = true;
      const extUnlock = longCol.research.unlocked as unknown as Record<string, boolean>;
      extUnlock.sacred_doctrines = true;
      extUnlock.grand_architecture = true;
      extUnlock.biotech_gestation = true;
      extUnlock.transport_pods = true;
      injectLiveAlienDecodedBlueprints(longCol, ['bio_alloy_wall', 'zero_point_generator'], 300);
      injectLiveBossChips(longCol, 1, 1, 300);
      upgradeLiveColonyMaterialTier(longCol, 'stone', { tileCount: 10 });
      upgradeLiveColonyMaterialTier(longCol, 'steel', { tileCount: 10 });
      upgradeLiveColonyMaterialTier(longCol, 'bio_alloy', { tileCount: 10 });
      upgradeLiveColonyMaterialTier(longCol, 'crystal_alloy', { tileCount: 10 });
      commissionLiveCivilizationWing(longCol, 'hospital_wing');
      commissionLiveCivilizationWing(longCol, 'throne_wing');
      commissionLiveCivilizationWing(longCol, 'university_wing');
      commissionLiveCivilizationWing(longCol, 'gene_lab_wing');
      commissionLiveCivilizationWing(longCol, 'spaceport_wing');

      longCol.day = 301;
      longCol.gameTime = 301 * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(longCol, 0.1);
      day300ActiveLeBytes = utf8Bytes(JSON.stringify(getLe(longCol) ?? {}));
      const ser301 = serializeGameState(longCol);
      const savedLe301Bytes = utf8Bytes(
        JSON.stringify((JSON.parse(ser301) as { livingExpansion?: Record<string, unknown> }).livingExpansion ?? {})
      );
      const activeSaveKb = utf8Bytes(ser301) / 1024;
      const reloaded301 = deserializeGameState(ser301)!;
      check(
        day300ActiveLeBytes < 9600 && savedLe301Bytes < 9600,
        `Active Crystal-Alloy + 5-wing Day-301 livingExpansion must stay < 9.6 KB (live=${day300ActiveLeBytes}B, saved=${savedLe301Bytes}B)`
      );
      check(
        activeSaveKb < 115,
        `Active Crystal-Alloy + 5-wing Day-301 full save must stay < 115 KB (got ${activeSaveKb.toFixed(1)}KB)`
      );
      check(
        Boolean(reloaded301) &&
          getLiveMultiEraArchitecture(reloaded301).currentMaterialTier === 'crystal_alloy' &&
          getLiveMultiEraArchitecture(reloaded301).counters.wingsCommissioned === 5,
        'Active Day-301 full save must preserve Crystal-Alloy tier and all 5 wings losslessly under diet'
      );
      stopAutopilot(longCol);

      // World #2 Exoplanet Day-63 & Day-300 (< 9.6 KB)
      const exo = createExoplanetNewWorldState(
        {
          exoplanetId: 'archon_relic_world',
          seed: 69018,
          worldNumber: 2,
          originWorldNumber: 1,
          originColonyName: 'Origin Hearth',
          dynastyName: 'Starborn Architects',
          vesselMode: 'dual_fleet',
          heirloomFounders: [
            { id: 'f1', name: 'Elena Vance', dynastyRole: 'Founder', generation: 2, specialty: 'builder' },
            { id: 'f2', name: 'Marcus Cole', dynastyRole: 'Heir', generation: 2, specialty: 'researcher' },
            { id: 'f3', name: 'Sora Takahashi', dynastyRole: 'Pioneer', generation: 2, specialty: 'doctor' },
          ],
          carriedAndroids: [],
          carriedBooks: ['Frontier Masonry'],
          decodedAlienBlueprints: ['bio_alloy_wall', 'zero_point_generator'],
          legacyPrestige: 240,
        },
        { difficulty: 'classic' }
      );
      activateAutopilot(exo);
      for (let d = 1; d <= 63; d++) {
        exo.day = d;
        exo.gameTime = d * SECONDS_PER_DAY;
        stepLiveRuntimeBridge(exo, 0.1);
      }
      exoDay63LeBytes = utf8Bytes(JSON.stringify(getLe(exo) ?? {}));
      check(
        exoDay63LeBytes < 9600,
        `World #2 Exoplanet Day-63 livingExpansion must stay < 9.6 KB (got ${exoDay63LeBytes}B)`
      );
      check(
        getLiveMultiEraArchitecture(exo).unlockedTech.includes('xeno_decoding') &&
          getLiveMultiEraArchitecture(exo).unlockedTech.includes('zero_point_generator'),
        'Exoplanet World #2 must automatically inherit carried alien blueprints into Multi-Era unlockedTech'
      );
      exo.day = 300;
      exo.gameTime = 300 * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(exo, 0.1);
      const exo300LeBytes = utf8Bytes(JSON.stringify(getLe(exo) ?? {}));
      check(
        exo300LeBytes < 9600,
        `World #2 Exoplanet Day-300 livingExpansion must stay < 9.6 KB (got ${exo300LeBytes}B)`
      );
      stopAutopilot(exo);

      // Plain-English 0 raw snake_case prose audit across all Wave 69 outputs
      const digestActive = getLiveMultiEraArchitectureDigest(longCol);
      const planActive = evaluateLiveMultiEraCityPlan(longCol);
      const aiStream = getLiveAiMindStream(longCol);
      const proseStrings: string[] = [
        digestActive.headline,
        digestActive.summary,
        digestActive.biomeLabel,
        digestActive.currentTierLabel,
        digestActive.nextActionLabel,
        digestActive.nextActionRationale,
        ...digestActive.alerts,
        ...digestActive.chronicleLines,
        planActive.actionLabel,
        planActive.rationale,
        planActive.nextMilestoneLabel,
        planActive.biomeLabel,
        planActive.eraLabel,
        planActive.currentTierLabel,
        planActive.recommendedTargetTierLabel,
        ...planActive.requiredPrerequisiteLabels,
        ...planActive.missingWingLabels,
        ...planActive.secondaryActions.map((a) => a.actionLabel),
        ...(longCol.campNews?.entries ?? []).flatMap((e) => [e.title, e.text]),
        ...(longCol.alerts ?? []).flatMap((a) => [a.title, a.detail]),
        ...aiStream.thoughts.flatMap((th) => [th.situation, th.decision, th.actionTaken, th.outcome]),
        ...aiStream.dialogues.map((dl) => dl.message),
      ];
      let snakeLeaks = 0;
      for (const txt of proseStrings) {
        if (RAW_SNAKE_PROSE_RE.test(txt)) {
          snakeLeaks += 1;
          failures.push(`Raw snake_case leaked in Wave 69 prose: ${txt}`);
        }
      }
      check(proseStrings.length >= 30, `Prose audit must inspect >= 30 live strings (checked=${proseStrings.length})`);
      check(snakeLeaks === 0, `All Wave 69 prose must contain 0 raw snake_case tokens (leaks=${snakeLeaks})`);

      // Static Zero Non-Seeded RNG Audit (even in comments above // Public Entry Points!)
      const bridgeSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
        'utf8'
      );
      const w69Start = bridgeSrc.indexOf('Wave 69 Track 1 — Live Multi-Era 5-Tier Architectural Evolution');
      const pubIdx = bridgeSrc.indexOf('// Public Entry Points');
      const abovePubSlice = bridgeSrc.slice(0, pubIdx);
      const forbiddenRng = 'Math.' + 'random';
      check(
        w69Start > 0 && pubIdx > w69Start,
        'liveRuntimeBridge.ts must contain Wave 69 Track 1 section strictly above // Public Entry Points'
      );
      check(
        !abovePubSlice.includes(forbiddenRng),
        'liveRuntimeBridge.ts must contain 0 non-seeded RNG mentions anywhere above // Public Entry Points (even in comments)'
      );
      const bridgeCodeOnly = bridgeSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(
        !bridgeCodeOnly.includes(`${forbiddenRng}(`),
        'src/game/liveRuntimeBridge.ts must contain 0 non-seeded RNG calls'
      );

      // Canonical wing ID & friendly alias resolver checks
      check(resolveCanonicalLiveCivilizationWingId('hospital_wing') === 'hospital_wing', 'hospital_wing resolves canonically');
      check(resolveCanonicalLiveCivilizationWingId('throne_sanctuary') === 'throne_sanctuary', 'throne_sanctuary resolves canonically');
      check(resolveCanonicalLiveCivilizationWingId('throne_wing') === 'throne_sanctuary', 'throne_wing alias resolves to throne_sanctuary');
      check(resolveCanonicalLiveCivilizationWingId('academy_university') === 'academy_university', 'academy_university resolves canonically');
      check(resolveCanonicalLiveCivilizationWingId('university_wing') === 'academy_university', 'university_wing alias resolves to academy_university');
      check(resolveCanonicalLiveCivilizationWingId('biotech_gene_lab') === 'biotech_gene_lab', 'biotech_gene_lab resolves canonically');
      check(resolveCanonicalLiveCivilizationWingId('gene_lab_wing') === 'biotech_gene_lab', 'gene_lab_wing alias resolves to biotech_gene_lab');
      check(resolveCanonicalLiveCivilizationWingId('orbital_spaceport') === 'orbital_spaceport', 'orbital_spaceport resolves canonically');
      check(resolveCanonicalLiveCivilizationWingId('spaceport_wing') === 'orbital_spaceport', 'spaceport_wing alias resolves to orbital_spaceport');
      check(resolveCanonicalLiveCivilizationWingId('bogus_wing') === null, 'Unknown wing ID resolves to null');

      // Storage compaction check for stringified compact multiEraArch payloads (cross-track AutoIndustry compatibility!)
      const { state: strSaveCol } = makeWave69Colony(69020, 20, { roomCount: 2, withGeothermal: true, richResources: true });
      let strSample = createMultiEraArchitectureState({
        seed: 6920,
        day: 20,
        biome: 'temperate',
        resources: { wood: 1000, stone: 1000, steel: 1000, component: 40, silver: 2000 },
        unlockedTech: ['stonecutting', 'electricity', 'medicine_craft'],
      });
      strSample = upgradeColonyArchitecturalTier(strSample, 'stone', { tileCount: 8 }).state;
      (strSaveCol as unknown as { livingExpansion: Record<string, unknown> }).livingExpansion = {
        version: 1,
        lastExpansionDay: 20,
        multiEraArch: serializeMultiEraArchitectureForSave(strSample, { compact: true }),
      };
      const strSerialized = serializeGameState(strSaveCol);
      const strParsed = JSON.parse(strSerialized) as { livingExpansion?: { multiEraArch?: Record<string, unknown> } };
      check(
        Boolean(strParsed.livingExpansion?.multiEraArch) &&
          typeof strParsed.livingExpansion?.multiEraArch === 'object' &&
          utf8Bytes(JSON.stringify(strParsed.livingExpansion?.multiEraArch)) <= LIVE_MULTI_ERA_ARCH_TARGET_SAVE_BYTES,
        'storage.ts must normalize stringified compact multiEraArch wire into <=550B compact object'
      );
      const strReloaded = deserializeGameState(strSerialized)!;
      check(
        Boolean(strReloaded) && getLiveMultiEraArchitecture(strReloaded).currentMaterialTier === 'stone',
        'Stringified compact multiEraArch must round-trip losslessly through storage.ts'
      );

      // Detailed live snapshot, planner, digest & 2-way AI Mind invariants
      const finalSnap = getLiveMultiEraArchitectureSnapshot(longCol);
      check(finalSnap.initialized && finalSnap.unlocked, 'Active Day-301 snapshot must report initialized & unlocked');
      check(!finalSnap.pristine, 'Active Crystal-Alloy Day-301 snapshot must report pristine=false');
      check(finalSnap.unlockDay === LIVE_MULTI_ERA_ARCH_START_DAY, 'Snapshot unlockDay must equal 10');
      check(finalSnap.builderWorkSpeed >= 0.75 && finalSnap.builderWorkSpeed <= 2.0, `Builder work speed must be bounded 0.75..2.0 (got ${finalSnap.builderWorkSpeed})`);
      check(finalSnap.state.currentMaterialTier === 'crystal_alloy', 'Active Day-301 snapshot tier must be crystal_alloy');
      check(finalSnap.state.activeBonuses.wallHp === 740, 'Crystal-Alloy wallHp bonus must equal 740');
      check(finalSnap.state.activeBonuses.wallSelfRepairHpPerSec === 4, 'Crystal-Alloy self-repair bonus must equal 4 HP/s');
      check(finalSnap.state.activeBonuses.roomImpressivenessBonusPct === 8, 'Crystal-Alloy room impressiveness bonus must equal 8%');
      check(finalSnap.state.activeBonuses.thermalInsulationBonusPct === 12, 'Crystal-Alloy thermal insulation bonus must equal 12%');
      check(finalSnap.saveBytes > 0 && finalSnap.saveBytes <= LIVE_MULTI_ERA_ARCH_TARGET_SAVE_BYTES, `Active snapshot saveBytes must stay <=550B (got ${finalSnap.saveBytes}B)`);
      check(digestActive.tierRank === 5, 'Crystal-Alloy digest tierRank must equal 5');
      check(typeof digestActive.headline === 'string' && digestActive.headline.length > 0, 'Digest headline must be non-empty');
      check(typeof digestActive.summary === 'string' && digestActive.summary.length > 0, 'Digest summary must be non-empty');
      check(typeof planActive.actionLabel === 'string' && planActive.actionLabel.length > 0, 'Planner actionLabel must be non-empty');
      check(typeof planActive.rationale === 'string' && planActive.rationale.length > 0, 'Planner rationale must be non-empty');
      check(aiStream.thoughts.some((t) => t.actorId === 'chief-architect-ai'), 'AI Mind stream must contain Chief Architect AI thoughts');
      check(aiStream.dialogues.some((d) => d.speakerId === 'chief-architect-ai' && d.intent === 'report'), 'AI Mind stream must contain Chief Architect report dialogues');
      check(aiStream.dialogues.some((d) => d.speakerId === 'colony-leader' && d.intent === 'approval'), 'AI Mind stream must contain Colony Steward approval dialogues');
      check(aiStream.dialogues.every((d) => d.intent !== 'order'), 'AI Mind dialogues must never emit forbidden order intent');

      // Byte metric assertions summary guard
      check(
        idleWireBytes > 0 && idleWireBytes <= LIVE_MULTI_ERA_ARCH_IDLE_MAX_SAVE_BYTES,
        `Idle wire metric must stay <= 60B (got ${idleWireBytes}B)`
      );
      check(
        activePeakWireBytes > 0 &&
          activePeakWireBytes <= LIVE_MULTI_ERA_ARCH_TARGET_SAVE_BYTES &&
          activePeakWireBytes <= LIVE_MULTI_ERA_ARCH_MAX_SAVE_BYTES,
        `Active wire metric must stay <= 550B / <= 850B max (got ${activePeakWireBytes}B)`
      );
      check(assertions >= 120, `Suite must verify >= 120 assertions (got ${assertions})`);
    }

    const passed = failures.length === 0;
    const summary = passed
      ? `Wave 69 Live Multi-Era Architectural Evolution & 5 Megastructure Wings Bridge verified (${assertions} assertions: Day 1-9 zero-touch isolated, Suite 61 care guard, idle=${idleWireBytes}B <=60B, active5Wings=${activePeakWireBytes}B <=550B, sequential 5-tier Wood->Stone->Steel->Bio-Alloy->Crystal-Alloy + live crossDlcSynergy boss chips + atomic rollback, all 5 wings hospital/throne/university/gene_lab/spaceport power-paused vs powered completion + bounded operational benefits, Bio-Alloy +3 HP/s & Crystal-Alloy +4 HP/s real wall self-repair, Tundra & zero-wood Desert thermal insulation, 2-way Architect/Steward AI Mind dialogue, 30Hz===60Hz bit-exact parity, all 5 wire formats + storage mirror dedup, World1 Day63 le=${world1Day63LeBytes}B <9.6KB, Exoplanet Day63 le=${exoDay63LeBytes}B <9.6KB, Day300 idle le=${day300LeBytes}B / active le=${day300ActiveLeBytes}B <9.6KB, Day300 save=${day300SaveKb.toFixed(1)}KB <115KB, 0 raw snake_case, 0 non-seeded RNG)`
      : `Wave 69 Live Multi-Era Arch Bridge failed (${failures.length}): ${failures.slice(0, 6).join(' | ')}`;

    return { passed, assertions, summary };
  } finally {
    (globalThis as { localStorage?: Storage }).localStorage = origStorage;
  }
}

if (process.argv[1]?.includes('wave69LiveMultiEraArchBridge.test')) {
  const r = runWave69LiveMultiEraArchBridgeTests();
  if (r.passed) {
    console.log(`PASS wave69LiveMultiEraArchBridge (${r.assertions} assertions) — ${r.summary}`);
  } else {
    console.error(`FAIL wave69LiveMultiEraArchBridge (${r.assertions} assertions) — ${r.summary}`);
    process.exit(1);
  }
}
