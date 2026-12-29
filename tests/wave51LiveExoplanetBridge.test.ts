import fs from 'node:fs';
import path from 'node:path';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  LIVE_EXOPLANET_ARCHON_DECODE_BONUS_DAYS,
  LIVE_EXOPLANET_CRIMSON_TENSION_CAP,
  LIVE_EXOPLANET_CRIMSON_TENSION_STEP,
  LIVE_EXOPLANET_CRIMSON_VALOR_PER_RAID,
  LIVE_EXOPLANET_FORGE_DRILL_BOOST,
  LIVE_EXOPLANET_FORGE_ORDER_BOOST,
  LIVE_EXOPLANET_FORGE_RESEARCH_BONUS,
  LIVE_EXOPLANET_GAIA_CROP_BOOST,
  LIVE_EXOPLANET_GAIA_MOOD_CAP,
  LIVE_EXOPLANET_GAIA_MOOD_UPLIFT,
  LIVE_EXOPLANET_MAX_SAVE_BYTES,
  LIVE_EXOPLANET_SAVE_VERSION,
  getLiveAiMindStream,
  getLiveAlienAscensionSnapshot,
  getLiveExoplanetWorldSnapshot,
  getLiveOffworldMigrationSnapshot,
  startLiveXenoDecoding,
  stepLiveAlienTechDaily,
  stepLiveExoplanetWorldDaily,
  stepLiveOffworldMigrationDaily,
  stepLiveRuntimeBridge,
  triggerLiveRaidAlienSalvageDiscovery,
  type ActiveExoplanetRecord,
  type CompactLiveExoplanetRuntimeSave,
  type LiveExoplanetId,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  deleteSaveSlot,
  deserializeGameState,
  loadGame,
  loadSaveSlot,
  saveGame,
  serializeGameState,
} from '../src/game/storage';
import { EXOPLANET_CATALOG, type ExoplanetId } from '../src/game/systems/offworldMigration';
import type { GameState, Structure, StructureType } from '../src/game/types';

const FORBIDDEN_RAW_SNAKE_PROSE =
  /\b(?:verdant_gaia|verdant_gaia_iv|crystalline_forge|crystalline_forge_ix|archon_relic_world|archon_prime|crimson_frontier|modular_starship|xeno_drive_gravship|dual_fleet|crop_rice|berry_bush|electric_smelter|deep_drill|research_bench|machining_table|fabrication_bench|xeno_forge|phase_lance_rifle|xeno_android_chassis|singularity_arc_cannon|medicine_craft|precision_turrets|raw_food|w51_exoplanet_[a-z0-9_]+)\b/i;

function ensureTestLocalStorage(): () => void {
  const g = globalThis as unknown as { localStorage?: Storage };
  if (g.localStorage) return () => {};
  const map = new Map<string, string>();
  g.localStorage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
  return () => {
    delete g.localStorage;
  };
}

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = Math.max(1, y0); y <= Math.min(s.height - 2, y1); y += 1) {
    for (let x = Math.max(1, x0); x <= Math.min(s.width - 2, x1); x += 1) {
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
  wall: 'wood_wall' | 'stone_wall',
  floor: 'wood_floor' | 'stone_floor'
): void {
  const doorDx = Math.floor((w - 1) / 2);
  for (let dy = 0; dy < h; dy += 1) {
    for (let dx = 0; dx < w; dx += 1) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const t = s.tiles[y + dy][x + dx];
      if (edge) {
        const type: Structure['type'] = dy === h - 1 && dx === doorDx ? 'door' : wall;
        const hp = STRUCTURES[type].maxHp;
        t.structure = { type, hp, maxHp: hp };
      } else {
        t.terrain = floor;
      }
    }
  }
}

function placeBuilt(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>,
  brokenDown = false
): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = brokenDown
    ? { type, hp, maxHp: hp, brokenDown: true }
    : { type, hp, maxHp: hp };
}

function makeWave51Colony(
  seed = 510101,
  day = 2,
  hour = 10,
  crewOverride?: ReturnType<typeof generateStartingCrew>,
  opts?: { withPower?: boolean; withWorkshops?: boolean; withResearchBench?: boolean }
): GameState {
  const s = runWithClock({ rng: seed, sequence: 51000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave51Exo-${seed}`,
      'temperate',
      'summer',
      'crashlanded',
      crewOverride ? structuredClone(crewOverride) : generateStartingCrew('crashlanded', false),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  );
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  clearArea(s, cx - 18, cy - 18, cx + 18, cy + 18);
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.groundItems = [];
  s.crashPods = [];
  s.projectiles = [];
  s.defense = undefined;
  s.pendingRaidNegotiation = null;
  s.pendingEvent = null;
  s.nextEventAt = 1e9;
  s.day = day;
  s.hour = hour;
  s.season = 'summer';
  s.gameTime = day * SECONDS_PER_DAY + (hour / 24) * SECONDS_PER_DAY;
  s.speed = 1;
  s.weather = { type: 'clear', endsAt: 1e9 };
  s.raidsDefeated = 0;

  while (s.pawns.length < 4) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...structuredClone(base),
      id: `w51-pawn-${idx}`,
      name: `Settler ${idx}`,
      thoughts: [],
      memories: [],
      skills: { ...base.skills, construction: 10, intellectual: 12, shooting: 9 },
      roles: { ...base.roles, builder: true, hauler: true, researcher: true },
    });
  }
  for (let i = 0; i < s.pawns.length; i += 1) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.isYouth = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 90;
    p.rest = 90;
    p.mood = 80;
    p.targetMood = 80;
    p.mentalBreakUntil = 0;
    p.job = { type: 'idle', label: 'Ready' };
    p.x = cx - 2 + i;
    p.y = cy + 2;
    p.skills.intellectual = Math.max(12, p.skills.intellectual);
    p.skills.construction = Math.max(10, p.skills.construction);
    p.skills.shooting = Math.max(8, p.skills.shooting);
  }

  buildBoxRoom(s, cx - 7, cy - 5, 5, 4, 'stone_wall', 'stone_floor');
  placeBuilt(s, cx - 6, cy - 4, 'bed');
  placeBuilt(s, cx - 5, cy - 4, 'bed');
  placeBuilt(s, cx - 4, cy - 4, 'bed');
  placeBuilt(s, cx - 6, cy - 3, 'bed');

  buildBoxRoom(s, cx + 1, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
  if (opts?.withResearchBench) {
    placeBuilt(s, cx + 2, cy - 4, 'research_bench');
  }
  if (opts?.withWorkshops) {
    placeBuilt(s, cx + 3, cy - 4, 'forge');
    placeBuilt(s, cx + 4, cy - 4, 'electric_smelter');
    placeBuilt(s, cx + 5, cy - 4, 'deep_drill');
  }
  placeBuilt(s, cx + 2, cy - 2, 'table');

  if (opts?.withPower) {
    placeBuilt(s, cx - 9, cy - 2, 'solar_panel');
    placeBuilt(s, cx - 9, cy - 1, 'geothermal_generator');
    placeBuilt(s, cx - 9, cy, 'battery');
    s.batteryCharge = 350;
  } else {
    s.batteryCharge = 0;
  }

  s.resources.wood = 400;
  s.resources.steel = 350;
  s.resources.stone = 250;
  s.resources.raw_food = 80;
  s.resources.meal = 90;
  s.resources.medicine = 20;
  s.resources.silver = 900;
  s.resources.component = 24;
  s.resources.chemfuel = 180;

  markGridDirty(s);
  return s;
}

function advanceColonyToDay(s: GameState, targetDay: number, hour = 10): void {
  s.day = targetDay;
  s.hour = hour;
  s.gameTime = targetDay * SECONDS_PER_DAY + (hour / 24) * SECONDS_PER_DAY;
}

function attachActiveExoplanet(
  s: GameState,
  exoId: LiveExoplanetId,
  overrides: Partial<ActiveExoplanetRecord> = {}
): ActiveExoplanetRecord {
  const canonical: ExoplanetId =
    exoId === 'verdant_gaia_iv'
      ? 'verdant_gaia'
      : exoId === 'crystalline_forge_ix'
        ? 'crystalline_forge'
        : exoId === 'archon_prime'
          ? 'archon_relic_world'
          : exoId;
  const spec = EXOPLANET_CATALOG[canonical];
  const record: ActiveExoplanetRecord = {
    id: exoId,
    name: spec.name,
    worldNumber: 2,
    dynastyName: 'House Vanguard',
    vesselMode: canonical === 'archon_relic_world' ? 'xeno_drive_gravship' : 'modular_starship',
    originColonyName: 'Aegis Horizon',
    modifiers: { ...spec.worldModifiers },
    booksCarried: 3,
    blueprintsCarried: canonical === 'archon_relic_world' ? 4 : 2,
    foundersCarried: 4,
    androidsCarried: 1,
    ...overrides,
  };
  const aug = s as GameState & {
    livingExpansion?: {
      version: 1;
      lastExpansionDay: number;
      activeExoplanet?: ActiveExoplanetRecord;
      exoplanetRuntime?: CompactLiveExoplanetRuntimeSave;
      alienTech?: Record<string, unknown>;
    };
  };
  if (!aug.livingExpansion) {
    aug.livingExpansion = { version: 1, lastExpansionDay: 0 };
  }
  aug.livingExpansion.activeExoplanet = record;
  return record;
}

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function runWave51LiveExoplanetBridgeTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const check = (cond: boolean, msg: string): void => {
    if (!cond) {
      throw new Error(`Wave 51 Live Exoplanet Bridge FAIL: ${msg}`);
    }
    assertions += 1;
  };

  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];

  try {
    // ── 1. STRICT HOMEWORLD ISOLATION (World #1 = ZERO work & ZERO mutation) ──
    {
      for (const testDay of [1, 15, 61, 300]) {
        const home = makeWave51Colony(5101 + testDay, testDay, 10, undefined, {
          withPower: true,
          withWorkshops: true,
          withResearchBench: true,
        });
        const cx = Math.floor(home.width / 2);
        const cy = Math.floor(home.height / 2);
        home.tiles[cy + 5][cx].natural = 'crop_rice';
        home.tiles[cy + 5][cx].cropGrowth = 0.3;
        home.research.activeTech = 'metallurgy';
        home.research.progress.metallurgy = 10;
        const beforeJson = JSON.stringify(home);

        const snap = getLiveExoplanetWorldSnapshot(home);
        check(snap === null, `Day ${testDay} World #1 snapshot must return null`);
        const stepRes = stepLiveExoplanetWorldDaily(home);
        check(stepRes === null, `Day ${testDay} World #1 daily step must return null`);
        check(
          JSON.stringify(home) === beforeJson,
          `Day ${testDay} World #1 snapshot & daily step must perform ZERO state mutation`
        );
      }

      // World #1 stepLiveRuntimeBridge must never fabricate activeExoplanet or exoplanetRuntime
      const homeBridge = makeWave51Colony(5109, 1, 10);
      stepLiveRuntimeBridge(homeBridge, 1 / 30);
      const augHome = homeBridge as GameState & {
        livingExpansion?: { activeExoplanet?: unknown; exoplanetRuntime?: unknown };
      };
      check(
        augHome.livingExpansion?.activeExoplanet === undefined &&
          augHome.livingExpansion?.exoplanetRuntime === undefined,
        'Ordinary World #1 stepLiveRuntimeBridge must create 0 activeExoplanet and 0 exoplanetRuntime fields'
      );

      // Invalid worldNumber === 1 stub must also stay isolated
      const stubW1 = makeWave51Colony(5110, 5, 10);
      attachActiveExoplanet(stubW1, 'verdant_gaia', { worldNumber: 1 });
      const stubBefore = JSON.stringify(stubW1);
      check(
        getLiveExoplanetWorldSnapshot(stubW1) === null && stepLiveExoplanetWorldDaily(stubW1) === null,
        'Active exoplanet record with worldNumber < 2 must be ignored cleanly'
      );
      check(JSON.stringify(stubW1) === stubBefore, 'Ignored worldNumber < 2 stub must cause ZERO mutation');

      // Suite 61 active care silence guard on World #2+
      const careWorld = makeWave51Colony(5111, 4, 10);
      attachActiveExoplanet(careWorld, 'verdant_gaia_iv');
      (careWorld as GameState & { care?: { active?: { kind: string } } }).care = {
        active: { kind: 'trader' },
      };
      check(
        stepLiveExoplanetWorldDaily(careWorld) === null,
        'stepLiveExoplanetWorldDaily must remain silent while s.care.active is set (Suite 61 guard)'
      );
    }

    // ── 2. Verdant Gaia-IV (Alias verdant_gaia_iv + Canonical verdant_gaia) ──
    {
      const gaia = makeWave51Colony(5102, 2, 10);
      attachActiveExoplanet(gaia, 'verdant_gaia_iv', {
        worldNumber: 2,
        dynastyName: 'House Verdant',
        booksCarried: 4,
        blueprintsCarried: 2,
        foundersCarried: 5,
        androidsCarried: 1,
      });

      const cx = Math.floor(gaia.width / 2);
      const cy = Math.floor(gaia.height / 2);

      // Real planted growing crops
      gaia.tiles[cy + 5][cx].natural = 'crop_rice';
      gaia.tiles[cy + 5][cx].cropGrowth = 0.25;
      gaia.tiles[cy + 5][cx + 1].natural = 'crop_rice';
      gaia.tiles[cy + 5][cx + 1].crop = 'wheat';
      gaia.tiles[cy + 5][cx + 1].cropGrowth = 0.4;
      gaia.tiles[cy + 5][cx + 2].natural = 'crop_rice';
      gaia.tiles[cy + 5][cx + 2].cropGrowth = 0.92; // bounded <= 1.0

      // Zero-freebie decoys: empty grow zone, wild berry bush, already-mature crop
      gaia.tiles[cy + 6][cx].zone = 'grow';
      gaia.tiles[cy + 6][cx].natural = 'none';
      gaia.tiles[cy + 6][cx].cropGrowth = 0;
      gaia.tiles[cy + 6][cx + 1].natural = 'berry_bush';
      gaia.tiles[cy + 6][cx + 1].cropGrowth = 0.35;
      gaia.tiles[cy + 6][cx + 2].natural = 'crop_rice';
      gaia.tiles[cy + 6][cx + 2].cropGrowth = 1.0;

      // Colonist mood bounds & sleeping exclusion
      gaia.pawns[0].mood = 80;
      gaia.pawns[1].mood = 82;
      gaia.pawns[2].mood = 96; // already above cap -> stays 96
      gaia.pawns[3].mood = 78;
      gaia.pawns[3].job = { type: 'sleep', label: 'Sleeping' };

      // Pure read-only snapshot before stepping
      const snapPreJson = JSON.stringify(gaia);
      const snapPre = getLiveExoplanetWorldSnapshot(gaia);
      check(JSON.stringify(gaia) === snapPreJson, 'getLiveExoplanetWorldSnapshot must mutate 0 fields');
      check(
        Boolean(
          snapPre &&
            snapPre.canonicalId === 'verdant_gaia' &&
            snapPre.name === 'Verdant Gaia-IV' &&
            snapPre.worldNumber === 2 &&
            snapPre.foundersCarried === 5 &&
            snapPre.booksCarried === 4 &&
            snapPre.androidsCarried === 1 &&
            snapPre.blueprintsCarried === 2 &&
            snapPre.lastModifierDay === 0
        ),
        'Verdant Gaia-IV snapshot must expose identity, worldNumber, and heirloom counts cleanly'
      );

      const rawFoodBefore = gaia.resources.raw_food;
      const mealBefore = gaia.resources.meal;
      const stepDay2 = stepLiveExoplanetWorldDaily(gaia);
      check(
        Boolean(
          stepDay2 &&
            stepDay2.canonicalId === 'verdant_gaia' &&
            stepDay2.cropsAccelerated === 3 &&
            stepDay2.moodUpliftedColonists === 2
        ),
        `Verdant Gaia-IV must accelerate exactly 3 planted crops and uplift 2 awake eligible colonists (got crops=${stepDay2?.cropsAccelerated}, mood=${stepDay2?.moodUpliftedColonists})`
      );
      check(
        Math.abs(gaia.tiles[cy + 5][cx].cropGrowth - 0.39) < 1e-6 &&
          Math.abs(gaia.tiles[cy + 5][cx + 1].cropGrowth - 0.54) < 1e-6 &&
          gaia.tiles[cy + 5][cx + 2].cropGrowth === 1,
        'Verdant Gaia-IV must add +0.14 growth bounded <= 1.0 on real planted crops'
      );
      check(
        gaia.tiles[cy + 6][cx].cropGrowth === 0 &&
          gaia.tiles[cy + 6][cx + 1].cropGrowth === 0.35 &&
          gaia.tiles[cy + 6][cx + 2].cropGrowth === 1,
        'Verdant Gaia-IV must NOT touch unplanted grow zones, wild berry bushes, or mature crops'
      );
      check(
        gaia.resources.raw_food === rawFoodBefore && gaia.resources.meal === mealBefore,
        'Verdant Gaia-IV must grant ZERO free food'
      );
      check(
        gaia.pawns[0].mood === 81 &&
          gaia.pawns[1].mood === 83 &&
          gaia.pawns[2].mood === 96 &&
          gaia.pawns[3].mood === 78,
        'Verdant Gaia-IV must apply gentle +1 bounded mood uplift ONLY on awake colonists below cap'
      );

      // Idempotent same-day check
      check(
        stepLiveExoplanetWorldDaily(gaia) === null,
        'Same-day repeat stepLiveExoplanetWorldDaily on Verdant Gaia-IV must return null'
      );
      check(
        Math.abs(gaia.tiles[cy + 5][cx].cropGrowth - 0.39) < 1e-6 && gaia.pawns[0].mood === 81,
        'Same-day repeat call must NOT double-boost crops or mood'
      );

      const gaiaThoughts = getLiveAiMindStream(gaia).thoughts.filter(
        (t) => t.actorName === 'Exoplanet Survey Director AI'
      );
      check(gaiaThoughts.length >= 1, 'Verdant Gaia-IV must log a plain-English AI Mind note');
      for (const t of gaiaThoughts) {
        check(
          !FORBIDDEN_RAW_SNAKE_PROSE.test(`${t.situation} ${t.decision} ${t.actionTaken} ${t.outcome}`),
          `Verdant Gaia-IV AI Mind prose must contain 0 raw snake_case leaks (got: ${t.actionTaken})`
        );
      }
    }

    // ── 3. Crystalline Forge-IX (Zero-Freebie No-Workshop Guard + Active Powered Boosts) ──
    {
      // 3A. Zero-freebie guard: bare colony with NO power & NO workshops gets ZERO boost
      const bareForge = makeWave51Colony(5103, 2, 10, undefined, {
        withPower: false,
        withWorkshops: false,
        withResearchBench: false,
      });
      attachActiveExoplanet(bareForge, 'crystalline_forge_ix', { worldNumber: 2 });
      bareForge.research.activeTech = 'metallurgy';
      bareForge.research.progress.metallurgy = 15;
      bareForge.research.unlocked.metallurgy = false;
      bareForge.deepDrillAccumulator = 0.1;
      bareForge.smelterCooldownUntil = bareForge.gameTime + 20;
      const bareResBefore = { ...bareForge.resources };

      const bareStep = stepLiveExoplanetWorldDaily(bareForge);
      check(
        Boolean(
          bareStep &&
            bareStep.canonicalId === 'crystalline_forge' &&
            bareStep.forgeResearchCredited === 0 &&
            !bareStep.forgeDrillBoosted &&
            !bareStep.forgeSmelterAccelerated &&
            bareStep.forgeOrdersAdvanced === 0
        ),
        'Crystalline Forge-IX without workshops/power must grant ZERO research/drill/smelter/order boosts'
      );
      check(
        bareForge.research.progress.metallurgy === 15 &&
          bareForge.deepDrillAccumulator === 0.1 &&
          JSON.stringify(bareForge.resources) === JSON.stringify(bareResBefore),
        'Bare Crystalline Forge-IX must leave research, deep drill, and resources 100% untouched'
      );

      // 3B. Powered colony with real workshops: boosts active metallurgy research, drill, smelter, and forge order (ZERO free steel!)
      const activeForge = makeWave51Colony(5104, 2, 10, undefined, {
        withPower: true,
        withWorkshops: true,
        withResearchBench: true,
      });
      attachActiveExoplanet(activeForge, 'crystalline_forge', { worldNumber: 3 });
      activeForge.research.activeTech = 'metallurgy';
      activeForge.research.progress.metallurgy = 20;
      activeForge.research.unlocked.metallurgy = false;
      activeForge.deepDrillAccumulator = 0.15;
      const initialCooldownEnd = activeForge.gameTime + 25;
      activeForge.smelterCooldownUntil = initialCooldownEnd;
      activeForge.productionQueue = {
        serial: 1,
        flour: 0,
        picks: 0,
        tools: 0,
        orders: [{ id: 1, product: 'tools', work: 1.0 }],
      };
      const activeResBefore = { ...activeForge.resources };

      const forgeStep = stepLiveExoplanetWorldDaily(activeForge);
      check(
        Boolean(
          forgeStep &&
            forgeStep.forgeResearchCredited === LIVE_EXOPLANET_FORGE_RESEARCH_BONUS &&
            forgeStep.forgeResearchTechId === 'metallurgy' &&
            forgeStep.forgeDrillBoosted &&
            forgeStep.forgeSmelterAccelerated &&
            forgeStep.forgeOrdersAdvanced === 1
        ),
        'Powered Crystalline Forge-IX with real workshops must boost active metallurgy research, deep drill, smelter cooldown, and forge order'
      );
      check(
        activeForge.research.progress.metallurgy === 20 + LIVE_EXOPLANET_FORGE_RESEARCH_BONUS,
        `Active metallurgy progress must advance by +${LIVE_EXOPLANET_FORGE_RESEARCH_BONUS} (got ${activeForge.research.progress.metallurgy})`
      );
      check(
        Math.abs((activeForge.deepDrillAccumulator ?? 0) - (0.15 + LIVE_EXOPLANET_FORGE_DRILL_BOOST)) < 1e-6,
        `Powered deepDrillAccumulator must advance by +${LIVE_EXOPLANET_FORGE_DRILL_BOOST}`
      );
      check(
        (activeForge.smelterCooldownUntil ?? initialCooldownEnd) < initialCooldownEnd,
        'Powered electric smelter cooldown must accelerate cleanly'
      );
      check(
        Math.abs(activeForge.productionQueue.orders[0].work - (1.0 + LIVE_EXOPLANET_FORGE_ORDER_BOOST)) < 1e-6,
        `Queued Forge order work must advance by +${LIVE_EXOPLANET_FORGE_ORDER_BOOST}`
      );
      check(
        JSON.stringify(activeForge.resources) === JSON.stringify(activeResBefore),
        'Crystalline Forge-IX must NEVER grant free steel, stone, or silver'
      );

      // Chronicle & AI Mind check
      const forgeChronicle = (activeForge.campNews?.entries ?? []).filter((e) =>
        e.plan?.startsWith('w51-exoplanet-forge-')
      );
      check(forgeChronicle.length >= 1, 'Crystalline Forge-IX must log crystalline vein resonance in Chronicle');
      for (const entry of forgeChronicle) {
        check(
          !FORBIDDEN_RAW_SNAKE_PROSE.test(`${entry.title} ${entry.text}`),
          `Crystalline Forge-IX Chronicle entry must contain 0 raw snake_case leaks (got: ${entry.text})`
        );
      }

      // Solar flare disables powered drill/smelter boosts
      advanceColonyToDay(activeForge, 3, 10);
      activeForge.weather = { type: 'solar_flare', endsAt: 1e9 };
      activeForge.research.activeTech = null; // no active research -> zero research boost!
      const drillBeforeFlare = activeForge.deepDrillAccumulator ?? 0;
      const flareStep = stepLiveExoplanetWorldDaily(activeForge);
      check(
        Boolean(
          flareStep &&
            flareStep.forgeResearchCredited === 0 &&
            !flareStep.forgeDrillBoosted &&
            !flareStep.forgeSmelterAccelerated &&
            activeForge.deepDrillAccumulator === drillBeforeFlare
        ),
        'Solar flare + null activeTech must prevent powered drill/smelter and free research boosts'
      );
    }

    // ── 4. Archon Prime (Zero-Freebie Guard + +25% Daily Xeno-Decoding Acceleration) ──
    {
      // 4A. No active decoding project -> ZERO blueprints, ZERO alienAscension mutation
      const archonIdle = makeWave51Colony(5105, 12, 10, undefined, {
        withPower: true,
        withResearchBench: true,
      });
      attachActiveExoplanet(archonIdle, 'archon_prime', { worldNumber: 3 });
      const archonIdleStep = stepLiveExoplanetWorldDaily(archonIdle);
      check(
        Boolean(
          archonIdleStep &&
            archonIdleStep.canonicalId === 'archon_relic_world' &&
            archonIdleStep.archonDecodeBonusDays === 0 &&
            !archonIdleStep.archonDecodeCompleted &&
            archonIdleStep.archonUnlockedBlueprintId === null
        ),
        'Archon Prime without active decoding project must grant ZERO decode progress and ZERO free blueprints'
      );
      check(
        getLiveAlienAscensionSnapshot(archonIdle).unlockedTechs.length === 0,
        'Archon Prime without active decoding must NOT fabricate any unlocked alien blueprints'
      );

      // 4B. Active powered Xeno-Decoding project: compare identical World #1 vs Archon Prime!
      const baseCrew = generateStartingCrew('crashlanded', false);
      const homeDecode = makeWave51Colony(5106, 12, 10, baseCrew, {
        withPower: true,
        withResearchBench: true,
      });
      const archonDecode = makeWave51Colony(5106, 12, 10, baseCrew, {
        withPower: true,
        withResearchBench: true,
      });
      attachActiveExoplanet(archonDecode, 'archon_prime', { worldNumber: 3 });

      for (const col of [homeDecode, archonDecode]) {
        triggerLiveRaidAlienSalvageDiscovery(col, {
          raidSucceeded: true,
          sourceFactionName: 'Orion Remnant',
          rivalTechTier: 'ancient',
          raidPowerScore: 280,
          forceVaultBreach: true,
          raidIndex: 1,
        });
        const aug = col as GameState & {
          livingExpansion?: { alienAscension?: { p?: { sv?: number[] } } };
        };
        if (aug.livingExpansion?.alienAscension?.p?.sv) {
          aug.livingExpansion.alienAscension.p.sv = [4, 4, 4, 4];
        }
        const started = startLiveXenoDecoding(col, 'phase_lance_rifle');
        check(started.ok, 'Both World #1 and Archon Prime must start real Phase-Lance Rifle Xeno-Decoding');
      }

      // Advance Day 12 -> Day 13 and step both identically
      advanceColonyToDay(homeDecode, 13, 10);
      advanceColonyToDay(archonDecode, 13, 10);
      stepLiveAlienTechDaily(homeDecode);
      stepLiveExoplanetWorldDaily(homeDecode);
      stepLiveAlienTechDaily(archonDecode);
      const archonStep = stepLiveExoplanetWorldDaily(archonDecode);

      const homeProg = getLiveAlienAscensionSnapshot(homeDecode).activeDecoding?.progressDays ?? 0;
      const archonProg = getLiveAlienAscensionSnapshot(archonDecode).activeDecoding?.progressDays ?? 0;
      check(
        Boolean(archonStep && archonStep.archonDecodeBonusDays === LIVE_EXOPLANET_ARCHON_DECODE_BONUS_DAYS),
        `Archon Prime must grant exact +${LIVE_EXOPLANET_ARCHON_DECODE_BONUS_DAYS} (+25%) daily decode progress (got ${archonStep?.archonDecodeBonusDays})`
      );
      check(
        Math.abs(archonProg - (homeProg + LIVE_EXOPLANET_ARCHON_DECODE_BONUS_DAYS)) < 1e-6,
        `Archon Prime active decoding (${archonProg}) must exceed identical World #1 colony (${homeProg}) by exact +0.25 days`
      );

      // Verify AI Mind monolith signal logged cleanly with 0 raw snake_case
      const archonThoughts = getLiveAiMindStream(archonDecode).thoughts.filter(
        (t) => t.actorName === 'Exoplanet Survey Director AI'
      );
      check(archonThoughts.length >= 1, 'Archon Prime must log ancient Archon monolith signal in AI Mind');
      for (const t of archonThoughts) {
        check(
          !FORBIDDEN_RAW_SNAKE_PROSE.test(`${t.situation} ${t.decision} ${t.actionTaken} ${t.outcome}`),
          `Archon Prime AI Mind prose must contain 0 raw snake_case leaks (got: ${t.actionTaken})`
        );
      }

      // Unpowered blackout guard on Archon Prime
      advanceColonyToDay(archonDecode, 14, 10);
      archonDecode.weather = { type: 'solar_flare', endsAt: 1e9 };
      archonDecode.batteryCharge = 0;
      const progBeforeBlackout =
        getLiveAlienAscensionSnapshot(archonDecode).activeDecoding?.progressDays ?? 0;
      const blackoutStep = stepLiveExoplanetWorldDaily(archonDecode);
      check(
        Boolean(
          blackoutStep &&
            blackoutStep.archonDecodeBonusDays === 0 &&
            (getLiveAlienAscensionSnapshot(archonDecode).activeDecoding?.progressDays ?? 0) ===
              progBeforeBlackout
        ),
        'Archon Prime must NOT accelerate Xeno-Decoding while research lab is offline/unpowered'
      );

      // Restore power and step near-completion project to verify Archon Prime clean blueprint unlock
      archonDecode.weather = { type: 'clear', endsAt: 1e9 };
      archonDecode.batteryCharge = 350;
      const augArchon = archonDecode as GameState & {
        livingExpansion?: { alienAscension?: { p?: { ad?: [number, number, number, number, string, number, number] } } };
      };
      if (augArchon.livingExpansion?.alienAscension?.p?.ad) {
        const dur = augArchon.livingExpansion.alienAscension.p.ad[2];
        augArchon.livingExpansion.alienAscension.p.ad[3] = Math.round((dur - 0.2) * 100);
      }
      advanceColonyToDay(archonDecode, 15, 10);
      const finishStep = stepLiveExoplanetWorldDaily(archonDecode);
      check(
        Boolean(
          finishStep &&
            finishStep.archonDecodeCompleted &&
            finishStep.archonUnlockedBlueprintId === 'phase_lance_rifle' &&
            getLiveAlienAscensionSnapshot(archonDecode).unlockedTechs.includes('phase_lance_rifle') &&
            getLiveAlienAscensionSnapshot(archonDecode).activeDecoding === null
        ),
        'Archon Prime +25% bonus must cleanly finalize a nearly-complete Xeno-Decoding project into unlockedTechs'
      );
    }

    // ── 5. Crimson Frontier (Heightened Tension, ZERO Enemy Nerfs, Raid Victory Valor Prestige) ──
    {
      const crimson = makeWave51Colony(5107, 12, 10, undefined, {
        withPower: true,
        withWorkshops: true,
      });
      attachActiveExoplanet(crimson, 'crimson_frontier', { worldNumber: 4 });
      stepLiveOffworldMigrationDaily(crimson); // initialize offworld state so prestige syncs cleanly
      const prestigeBefore = getLiveOffworldMigrationSnapshot(crimson).totalLegacyPrestige;
      const resBefore = { ...crimson.resources };

      // Spawn a real raider pawn to prove ZERO enemy nerfs!
      const raider = {
        ...structuredClone(crimson.pawns[0]),
        id: 'crimson-raider-1',
        name: 'Iron Warlord',
        faction: 'raider' as const,
        hp: 100,
        maxHp: 100,
      };
      crimson.pawns.push(raider);
      crimson.directorState = {
        directorId: 'kestrel',
        tension: 22,
        lastThreatAt: 0,
        lastGoodAt: 0,
        raidMemory: { lastFailedAtTrap: false, lastFailedAtTurret: false, raidsCount: 0 },
      };

      // Day 12: 0 raids defeated -> tension +3, valor prestige 0, raider HP untouched, 0 freebies
      const cStep1 = stepLiveExoplanetWorldDaily(crimson);
      check(
        Boolean(
          cStep1 &&
            cStep1.canonicalId === 'crimson_frontier' &&
            cStep1.crimsonTensionDelta === LIVE_EXOPLANET_CRIMSON_TENSION_STEP &&
            cStep1.crimsonNewRaidVictories === 0 &&
            cStep1.crimsonValorPrestigeAwarded === 0 &&
            cStep1.totalValorPrestigeEarned === 0
        ),
        'Crimson Frontier quiet day must elevate tension (+3) with 0 free Valor Prestige'
      );
      check(
        crimson.directorState.tension === 22 + LIVE_EXOPLANET_CRIMSON_TENSION_STEP,
        `Crimson Frontier tension must rise to ${22 + LIVE_EXOPLANET_CRIMSON_TENSION_STEP} (got ${crimson.directorState.tension})`
      );
      check(
        raider.hp === 100 && raider.maxHp === 100,
        'Crimson Frontier must NEVER nerf raiders (HP & maxHp strictly untouched)'
      );
      check(
        JSON.stringify(crimson.resources) === JSON.stringify(resBefore),
        'Crimson Frontier must grant ZERO free resources'
      );

      // Day 13: 2 real raid victories recorded -> +50 Valor Prestige tracked & synced to offworld prestige
      crimson.raidsDefeated = 2;
      advanceColonyToDay(crimson, 13, 10);
      const cStep2 = stepLiveExoplanetWorldDaily(crimson);
      check(
        Boolean(
          cStep2 &&
            cStep2.crimsonNewRaidVictories === 2 &&
            cStep2.crimsonValorPrestigeAwarded === 2 * LIVE_EXOPLANET_CRIMSON_VALOR_PER_RAID &&
            cStep2.totalValorPrestigeEarned === 2 * LIVE_EXOPLANET_CRIMSON_VALOR_PER_RAID
        ),
        'Crimson Frontier must award +25 Valor Prestige per real raid victory'
      );
      check(
        getLiveOffworldMigrationSnapshot(crimson).totalLegacyPrestige ===
          prestigeBefore + 2 * LIVE_EXOPLANET_CRIMSON_VALOR_PER_RAID,
        'Crimson Frontier raid victory Valor Prestige must accumulate into Interstellar Legacy prestige'
      );
      check(
        getLiveExoplanetWorldSnapshot(crimson)?.valorPrestigeEarned ===
          2 * LIVE_EXOPLANET_CRIMSON_VALOR_PER_RAID,
        'getLiveExoplanetWorldSnapshot must surface cumulative Crimson Frontier Valor Prestige'
      );

      // Tension cap check
      crimson.directorState.tension = LIVE_EXOPLANET_CRIMSON_TENSION_CAP;
      advanceColonyToDay(crimson, 14, 10);
      const cStep3 = stepLiveExoplanetWorldDaily(crimson);
      check(
        Boolean(
          cStep3 &&
            cStep3.crimsonTensionDelta === 0 &&
            crimson.directorState.tension === LIVE_EXOPLANET_CRIMSON_TENSION_CAP &&
            cStep3.crimsonValorPrestigeAwarded === 0
        ),
        `Crimson Frontier tension must remain bounded at <= ${LIVE_EXOPLANET_CRIMSON_TENSION_CAP} with 0 duplicate raid prestige`
      );

      const crimsonEntries = [
        ...(crimson.campNews?.entries ?? [])
          .filter((e) => e.plan?.startsWith('w51-exoplanet-crimson-'))
          .flatMap((e) => [e.title, e.text]),
        ...getLiveAiMindStream(crimson)
          .thoughts.filter((t) => t.actorName === 'Exoplanet Survey Director AI')
          .flatMap((t) => [t.situation, t.decision, t.actionTaken, t.outcome]),
      ];
      check(crimsonEntries.length >= 4, 'Crimson Frontier must emit Chronicle & AI Mind records');
      for (const line of crimsonEntries) {
        check(
          !FORBIDDEN_RAW_SNAKE_PROSE.test(line),
          `Crimson Frontier prose must contain 0 raw snake_case leaks (got: ${line})`
        );
      }
    }

    // ── 6. Storage Continuity (saveGame / loadGame / serializeGameState / deserializeGameState) + < 450 B + Day-61 < 105 KB + Day-300 < 115 KB ──
    {
      const exo61 = makeWave51Colony(5108, 61, 12, undefined, {
        withPower: true,
        withWorkshops: true,
        withResearchBench: true,
      });
      attachActiveExoplanet(exo61, 'archon_relic_world', {
        worldNumber: 3,
        dynastyName: 'House of the Eternal Starfarers Vanguard',
        originColonyName: 'Aegis Horizon Orbital Citadel Prime',
        booksCarried: 6,
        blueprintsCarried: 9,
        foundersCarried: 6,
        androidsCarried: 3,
      });
      (exo61 as GameState & { livingExpansion?: { alienTech?: Record<string, unknown> } })
        .livingExpansion!.alienTech = {
        decodedBlueprints: ['phase_lance_rifle', 'xeno_drive_gravship'],
        archonResonance: true,
      };
      stepLiveRuntimeBridge(exo61, 1 / 30);

      // 6A. serializeGameState / deserializeGameState round-trip
      const serialized = serializeGameState(exo61);
      const serializedKb = utf8Bytes(serialized) / 1024;
      check(
        serializedKb < 105,
        `Day-61 serializeGameState on World #3 Exoplanet must stay strictly < 105 KB (got ${serializedKb.toFixed(2)} KB)`
      );
      const parsedSer = JSON.parse(serialized) as {
        livingExpansion?: {
          activeExoplanet?: ActiveExoplanetRecord;
          exoplanetRuntime?: CompactLiveExoplanetRuntimeSave;
          alienTech?: Record<string, unknown>;
        };
      };
      check(Boolean(parsedSer.livingExpansion?.activeExoplanet), 'serializeGameState must preserve livingExpansion.activeExoplanet');
      const exoBytes = utf8Bytes(JSON.stringify(parsedSer.livingExpansion?.activeExoplanet ?? {}));
      check(
        exoBytes > 80 && exoBytes < LIVE_EXOPLANET_MAX_SAVE_BYTES,
        `Serialized livingExpansion.activeExoplanet must stay strictly < ${LIVE_EXOPLANET_MAX_SAVE_BYTES} B (got ${exoBytes} B)`
      );
      check(Boolean(parsedSer.livingExpansion?.exoplanetRuntime), 'serializeGameState must preserve livingExpansion.exoplanetRuntime');
      check(Boolean(parsedSer.livingExpansion?.alienTech), 'serializeGameState must preserve livingExpansion.alienTech');

      const deserialized = deserializeGameState(serialized);
      check(Boolean(deserialized), 'deserializeGameState must decode World #3 Exoplanet save cleanly');
      const snapDeser = getLiveExoplanetWorldSnapshot(deserialized!);
      check(
        Boolean(
          snapDeser &&
            snapDeser.canonicalId === 'archon_relic_world' &&
            snapDeser.worldNumber === 3 &&
            snapDeser.booksCarried === 6 &&
            snapDeser.blueprintsCarried === 9 &&
            snapDeser.foundersCarried === 6 &&
            snapDeser.androidsCarried === 3 &&
            snapDeser.lastModifierDay === 61
        ),
        'deserializeGameState must restore activeExoplanet identity, heirlooms, and modifier cursor losslessly'
      );
      check(
        stepLiveExoplanetWorldDaily(deserialized!) === null,
        'Reloaded Exoplanet colony must remain idempotent on the same Day 61'
      );

      // 6A-2. All 4 Exoplanets snapshot prose audit (0 raw snake_case) + Track 1 geo round-trip < 450 B
      for (const exoId of [
        'verdant_gaia',
        'verdant_gaia_iv',
        'crystalline_forge',
        'crystalline_forge_ix',
        'archon_relic_world',
        'archon_prime',
        'crimson_frontier',
      ] as const) {
        const probe = makeWave51Colony(5130 + exoId.length, 4, 10);
        attachActiveExoplanet(probe, exoId, {
          worldNumber: 2,
          ...(exoId === 'crystalline_forge' ? { geo: [[18, 22], [44, 31]] } : {}),
        });
        const snap = getLiveExoplanetWorldSnapshot(probe);
        check(Boolean(snap), `Snapshot must resolve cleanly for Exoplanet ID "${exoId}"`);
        const snapProse = `${snap!.name} ${snap!.tagline} ${snap!.dynastyName} ${snap!.vesselLabel} ${snap!.originColonyName} ${snap!.dailyModifierLabel} ${snap!.dailyModifierSummary}`;
        check(
          !FORBIDDEN_RAW_SNAKE_PROSE.test(snapProse),
          `Snapshot prose for "${exoId}" must contain 0 raw snake_case leaks (got: ${snapProse})`
        );
        if (exoId === 'crystalline_forge') {
          const geoSer = serializeGameState(probe);
          const geoDeser = deserializeGameState(geoSer) as (GameState & {
            livingExpansion?: { activeExoplanet?: ActiveExoplanetRecord };
          }) | null;
          check(
            Boolean(
              geoDeser?.livingExpansion?.activeExoplanet?.geo &&
                geoDeser.livingExpansion.activeExoplanet.geo.length === 2 &&
                utf8Bytes(JSON.stringify(geoDeser.livingExpansion.activeExoplanet)) <
                  LIVE_EXOPLANET_MAX_SAVE_BYTES
            ),
            'Crystalline Forge-IX optional geo sites must survive serialize/deserialize round-trip strictly < 450 B'
          );
        }
      }

      // 6B. saveGame / loadGame / loadSaveSlot round-trip
      const saveRes = saveGame(exo61);
      check(saveRes.ok && Boolean(saveRes.colonyId), `Day-61 saveGame must succeed (${saveRes.error ?? ''})`);
      createdSlotIds.push(saveRes.colonyId);
      const saveKb = (saveRes.bytes ?? 0) / 1024;
      check(saveKb < 105, `Day-61 saveGame must stay strictly < 105 KB (got ${saveKb.toFixed(2)} KB)`);

      const loadedViaLoadGame = loadGame(saveRes.colonyId);
      const loadedViaSlot = loadSaveSlot(saveRes.colonyId);
      check(
        Boolean(loadedViaLoadGame && loadedViaSlot),
        'Both loadGame(colonyId) and loadSaveSlot(colonyId) must reload World #3 Exoplanet cleanly'
      );
      check(
        JSON.stringify(getLiveExoplanetWorldSnapshot(loadedViaLoadGame!)) ===
          JSON.stringify(getLiveExoplanetWorldSnapshot(loadedViaSlot!)),
        'loadGame and loadSaveSlot must produce identical active Exoplanet snapshots'
      );

      // 6C. Day-300 stressed Exoplanet save strictly < 115 KB
      advanceColonyToDay(exo61, 300, 14);
      stepLiveRuntimeBridge(exo61, 1 / 30);
      const serialized300 = serializeGameState(exo61);
      const save300Kb = utf8Bytes(serialized300) / 1024;
      check(
        save300Kb < 115,
        `Day-300 Exoplanet save must stay strictly < 115 KB (got ${save300Kb.toFixed(2)} KB)`
      );
      const deser300 = deserializeGameState(serialized300);
      check(
        Boolean(deser300 && getLiveExoplanetWorldSnapshot(deser300)?.lastModifierDay === 300),
        'Day-300 Exoplanet save must preserve lastModifierDay === 300 across round-trip'
      );
    }

    // ── 7. Exact 30Hz === 60Hz Deterministic Multi-Day Simulation Parity ──
    {
      const baseCrew = generateStartingCrew('crashlanded', false);
      const runExoParity = (hz: 30 | 60, exoId: LiveExoplanetId) => {
        const sim = makeWave51Colony(5120, 2, 22, baseCrew, {
          withPower: true,
          withWorkshops: true,
          withResearchBench: true,
        });
        attachActiveExoplanet(sim, exoId, { worldNumber: 2 });
        const cx = Math.floor(sim.width / 2);
        const cy = Math.floor(sim.height / 2);
        sim.tiles[cy + 5][cx].natural = 'crop_rice';
        sim.tiles[cy + 5][cx].cropGrowth = 0.2;
        sim.research.activeTech = 'metallurgy';
        sim.research.progress.metallurgy = 10;
        sim.raidsDefeated = exoId === 'crimson_frontier' ? 1 : 0;

        const simSeconds = SECONDS_PER_DAY * 2 + 12;
        const clock = { rng: 512001, sequence: 51200, remainder: 0 };
        runWithClock(clock, () => {
          const steps = Math.round(simSeconds * hz);
          for (let i = 0; i < steps; i += 1) {
            stepSimulation(sim, 1 / hz);
          }
        });

        const aug = sim as GameState & {
          livingExpansion?: {
            activeExoplanet?: ActiveExoplanetRecord;
            exoplanetRuntime?: CompactLiveExoplanetRuntimeSave;
          };
        };
        return {
          snapshot: JSON.stringify(getLiveExoplanetWorldSnapshot(sim)),
          runtime: JSON.stringify(aug.livingExpansion?.exoplanetRuntime),
          cropGrowth: sim.tiles[cy + 5][cx].cropGrowth,
          tension: sim.directorState?.tension ?? 0,
          day: sim.day,
        };
      };

      const gaia30 = runExoParity(30, 'verdant_gaia_iv');
      const gaia60 = runExoParity(60, 'verdant_gaia_iv');
      check(gaia30.day >= 4 && gaia30.day === gaia60.day, '30Hz & 60Hz Verdant Gaia-IV must advance identically across days');
      check(
        gaia30.runtime === gaia60.runtime && gaia30.snapshot === gaia60.snapshot,
        `30Hz === 60Hz Verdant Gaia-IV runtime & snapshot must match byte-for-byte (30Hz=${gaia30.runtime}, 60Hz=${gaia60.runtime})`
      );

      const crim30 = runExoParity(30, 'crimson_frontier');
      const crim60 = runExoParity(60, 'crimson_frontier');
      check(
        crim30.runtime === crim60.runtime &&
          crim30.snapshot === crim60.snapshot &&
          crim30.tension === crim60.tension,
        `30Hz === 60Hz Crimson Frontier runtime, snapshot & tension must match byte-for-byte`
      );
    }

    // ── 8. Static Determinism, ESM TDZ, Storage & CLI Hygiene Audits ──
    {
      const bridgeSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
        'utf8'
      );
      const w51Start = bridgeSrc.indexOf(
        'Wave 51 Track 2 — Live Active Exoplanet World Modifiers & Legacy Continuity'
      );
      const w51End = bridgeSrc.indexOf('// Public Entry Points', w51Start);
      check(w51Start > 0 && w51End > w51Start, 'src/game/liveRuntimeBridge.ts must contain Wave 51 Track 2 section');
      const w51Slice = bridgeSrc.slice(w51Start, w51End);
      const forbiddenRng = 'Math.' + 'random';
      check(!w51Slice.includes(forbiddenRng), 'Wave 51 section in liveRuntimeBridge.ts must contain 0 Math.random mentions');
      check(
        !bridgeSrc.includes("from './mapGen'") && !bridgeSrc.includes('from "./mapGen"'),
        'src/game/liveRuntimeBridge.ts must NEVER import mapGen.ts (ESM TDZ rule)'
      );
      check(
        w51Slice.includes('export const LIVE_EXOPLANET_SAVE_VERSION = 1;') &&
          w51Slice.includes('export const LIVE_EXOPLANET_MAX_SAVE_BYTES = 450;') &&
          w51Slice.includes('export const LIVE_EXOPLANET_GAIA_CROP_BOOST = 0.14;') &&
          w51Slice.includes('export const LIVE_EXOPLANET_ARCHON_DECODE_BONUS_DAYS = 0.25;') &&
          w51Slice.includes('export const LIVE_EXOPLANET_CRIMSON_VALOR_PER_RAID = 25;'),
        'Wave 51 top-level constants in liveRuntimeBridge.ts must use literal numbers (Rollup TDZ guard)'
      );
      check(
        LIVE_EXOPLANET_SAVE_VERSION === 1 &&
          LIVE_EXOPLANET_MAX_SAVE_BYTES === 450 &&
          LIVE_EXOPLANET_GAIA_CROP_BOOST === 0.14 &&
          LIVE_EXOPLANET_GAIA_MOOD_UPLIFT === 1 &&
          LIVE_EXOPLANET_GAIA_MOOD_CAP === 94 &&
          LIVE_EXOPLANET_FORGE_RESEARCH_BONUS === 14 &&
          LIVE_EXOPLANET_FORGE_DRILL_BOOST === 0.2 &&
          LIVE_EXOPLANET_FORGE_ORDER_BOOST === 1.25 &&
          LIVE_EXOPLANET_ARCHON_DECODE_BONUS_DAYS === 0.25 &&
          LIVE_EXOPLANET_CRIMSON_TENSION_STEP === 3 &&
          LIVE_EXOPLANET_CRIMSON_TENSION_CAP === 88 &&
          LIVE_EXOPLANET_CRIMSON_VALOR_PER_RAID === 25,
        'Exported Wave 51 literal constants must match exact tuning specification'
      );

      const storageSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'src/game/storage.ts'),
        'utf8'
      );
      check(
        storageSrc.includes('compactActiveExoplanetForSave') &&
          storageSrc.includes('compactedLe.activeExoplanet') &&
          storageSrc.includes('compactedLe.exoplanetRuntime') &&
          storageSrc.includes('compactedLe.alienTech') &&
          storageSrc.includes('export function serializeGameState(') &&
          storageSrc.includes('export function deserializeGameState(') &&
          storageSrc.includes('export function loadGame('),
        'src/game/storage.ts must preserve activeExoplanet (< 450 B), exoplanetRuntime, alienTech and export serializeGameState/deserializeGameState/loadGame'
      );

      const testSrc = fs.readFileSync(
        path.resolve(process.cwd(), 'tests/wave51LiveExoplanetBridge.test.ts'),
        'utf8'
      );
      const forbiddenUrlHelper = 'fileURLTo' + 'Path(';
      check(
        !testSrc.includes(forbiddenUrlHelper),
        'tests/wave51LiveExoplanetBridge.test.ts must NEVER use fileURLToPath'
      );
    }

    const summary = `Wave 51 Track 2 Live Active Exoplanet World Modifiers & Legacy Save Continuity verified (${assertions} assertions: strict World #1 Day 1-300 zero-mutation isolation, Suite 61 care guard, Verdant Gaia-IV +0.14 planted crop growth & +1 awake mood uplift with zero free food, Crystalline Forge-IX powered research/drill/smelter/forge boosts with bare-colony zero-freebie guard, Archon Prime +25% daily Xeno-Decoding progress with zero free blueprints, Crimson Frontier +3 raid tension & +25 raid-victory Valor Prestige with zero enemy nerfs, storage.ts activeExoplanet < 450 B round-trip across saveGame/loadGame/serializeGameState/deserializeGameState, Day-61 < 105 KB & Day-300 < 115 KB, exact 30Hz === 60Hz parity, 0 Math.random(), 0 raw snake_case leaks).`;

    return {
      passed: true,
      assertions,
      summary,
    };
  } finally {
    for (const id of createdSlotIds) {
      try {
        deleteSaveSlot(id);
      } catch {
        // ignore cleanup error
      }
    }
    restoreLs();
  }
}

if (process.argv[1]?.includes('wave51LiveExoplanetBridge.test')) {
  const res = runWave51LiveExoplanetBridgeTests();
  console.log(`PASS wave51LiveExoplanetBridge (${res.assertions} assertions) — ${res.summary}`);
}
