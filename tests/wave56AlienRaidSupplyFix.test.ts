import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import {
  AUTO_ALIEN_ASCENSION_MIN_DAY,
  AUTO_ALIEN_DECODE_CRAFT_COOLDOWN_SEC,
  AUTO_ALIEN_RAID_COOLDOWN_DAYS,
  AUTO_ALIEN_RAID_COOLDOWN_SEC,
  AUTO_ALIEN_RAID_MAX_VAULT_SALVAGE,
  AUTO_ALIEN_RAID_MEAL_COST,
  AUTO_ALIEN_RAID_MEDICINE_COST,
  AUTO_ALIEN_RAID_MIN_ARMORED,
  AUTO_ALIEN_RAID_MIN_COLONISTS,
  AUTO_ALIEN_RAID_MIN_MEAL,
  AUTO_ALIEN_RAID_MIN_MEDICINE,
  AUTO_ALIEN_RAID_MIN_RANGED,
  AUTO_ALIEN_RAID_MIN_SILVER,
  AUTO_ALIEN_RAID_REST_COST,
  AUTO_ALIEN_RAID_SILVER_COST,
  AUTO_ALIEN_SAVE_MAX_BYTES,
  AUTO_CIV_MISSION_MIN_DAY,
  AUTO_COMP_FAB_CRAFT_COOLDOWN_SEC,
  AUTO_COMP_FAB_MIN_DAY,
  AUTO_COMP_FAB_MIN_STEEL,
  AUTO_COMP_FAB_MIN_WOOD,
  AUTO_COMP_FAB_STEEL_COST,
  AUTO_COMP_FAB_TARGET,
  AUTO_COMP_FAB_TRADE_COOLDOWN_SEC,
  AUTO_COMP_FAB_TRADE_MIN_DAY,
  AUTO_COMP_FAB_TRADE_MIN_SILVER,
  AUTO_COMP_FAB_TRADE_SILVER_COST,
  AUTO_COMP_FAB_TRADE_TARGET,
  AUTO_COMP_FAB_WOOD_COST,
  chooseAutopilotSurvivalTech,
  ensureAutoSupplyQuotas,
  releaseIndustry,
  stepAutoIndustry,
  stepAutonomousCivilizationMission,
  stepAutopilotAlienAscension,
  stepAutopilotComponentFabrication,
} from '../src/game/autoIndustry';
import { markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES, TECH_TREE } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  ALIEN_ASCENSION_SAVE_VERSION,
  ALIEN_BLUEPRINT_CATALOG,
  ALIEN_SALVAGE_IDS,
  createAlienTechAscensionState,
  deserializeAlienTechAscension,
  serializeAlienTechAscension,
  stepXenoDecodingDaily,
  type AlienTechAscensionState,
} from '../src/game/systems/alienTechAscension';
import { chooseNextMissionTech } from '../src/game/systems/civilizationMissionDirector';
import {
  buildCommsStructure,
  createInitialCommsOrbitalPodsState,
  serializeCommsOrbitalPodsState,
} from '../src/game/systems/commsOrbitalPods';
import type { BiomeType, DifficultyType, GameState, Structure, WeaponType } from '../src/game/types';

type Wave56AugmentedState = GameState & {
  livingExpansion?: Record<string, unknown>;
  wave46AlienAscension?: unknown;
};

const RAW_SNAKE_CASE_RE = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;

function placeStruct(s: GameState, x: number, y: number, type: Structure['type']): void {
  const row = s.tiles[y];
  if (!row || !row[x]) return;
  const spec = STRUCTURES[type];
  row[x].terrain = s.biome === 'desert' ? 'sand' : s.biome === 'tundra' ? 'dirt' : 'grass';
  row[x].natural = 'none';
  row[x].naturalHp = 0;
  row[x].blueprint = null;
  row[x].designation = 'none';
  row[x].fire = 0;
  row[x].structure = {
    type,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
  };
}

function clearArea(s: GameState, cx: number, cy: number, radius = 14): void {
  const baseTerrain = s.biome === 'desert' ? 'sand' : s.biome === 'tundra' ? 'dirt' : 'grass';
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const tx = cx + dx;
      const ty = cy + dy;
      const t = s.tiles[ty]?.[tx];
      if (!t || tx < 2 || ty < 2 || tx >= s.width - 2 || ty >= s.height - 2) continue;
      t.terrain = baseTerrain;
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

function buildShelterDorm(s: GameState, ox: number, oy: number, count = 2): void {
  const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
  for (let d = 0; d < count; d++) {
    for (const c of dorm.cells) {
      placeStruct(s, ox + d * 6 + c.dx, oy + c.dy, c.structure as Structure['type']);
    }
  }
}

function readAlienState(s: Wave56AugmentedState): AlienTechAscensionState | null {
  const raw = s.livingExpansion?.alienAscension;
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if ('p' in obj && obj.p !== undefined) {
    return deserializeAlienTechAscension(
      typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p)
    );
  }
  return deserializeAlienTechAscension(JSON.stringify(obj));
}

function seedAlienState(s: Wave56AugmentedState, alien: AlienTechAscensionState): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  s.livingExpansion.alienAscension = {
    v: ALIEN_ASCENSION_SAVE_VERSION,
    d: Math.max(1, Math.floor(alien.day)),
    p: JSON.parse(serializeAlienTechAscension(alien)),
  };
}

function makeWave56Colony(
  seed: number,
  opts: {
    biome?: BiomeType;
    difficulty?: DifficultyType;
    day?: number;
    adults?: number;
    rangedCount?: number;
    armoredCount?: number;
    weapon?: WeaponType;
    wood?: number;
    steel?: number;
    stone?: number;
    meal?: number;
    raw_food?: number;
    medicine?: number;
    silver?: number;
    component?: number;
    chemfuel?: number;
    withForge?: boolean;
    withResearchBench?: boolean;
    withXenoLab?: boolean;
    withFabBench?: boolean;
    withMachiningTable?: boolean;
    withSolarBattery?: boolean;
    withShelter?: boolean;
    withHeater?: boolean;
    unlockElectricity?: boolean;
    unlockArmory?: boolean;
    enableAutopilot?: boolean;
  } = {}
): Wave56AugmentedState {
  const biome = opts.biome ?? 'temperate';
  const difficulty = opts.difficulty ?? 'classic';
  const s = runWithClock({ rng: seed, sequence: 156000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave56-${biome}-${seed}`,
      biome,
      difficulty,
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  ) as Wave56AugmentedState;

  const targetAdults = opts.adults ?? 5;
  const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead).slice(0, targetAdults);
  while (crew.length < targetAdults) {
    const used = new Set(crew.map((p) => p.name));
    crew.push(createColonist(28 + crew.length, 21, crew.length, 'rifle', used));
  }
  const lx = s.landing?.x ?? Math.floor(s.width / 2);
  const ly = s.landing?.y ?? Math.floor(s.height / 2);
  clearArea(s, lx, ly, 16);

  const rangedQuota = opts.rangedCount ?? targetAdults;
  const armoredQuota = opts.armoredCount ?? 2;
  const defaultWeapon: WeaponType = opts.weapon ?? 'rifle';

  for (let i = 0; i < crew.length; i++) {
    const p = crew[i];
    p.x = lx - 2 + (i % 5) + 0.5;
    p.y = ly + 2 + Math.floor(i / 5) + 0.5;
    p.weapon = i < rangedQuota ? defaultWeapon : 'fists';
    p.hasArmor = i < armoredQuota;
    p.age = 24 + i;
    p.isYouth = false;
    p.hp = p.maxHp;
    p.food = 90;
    p.rest = 90;
    p.joy = 85;
    p.mood = 80;
    p.thoughts = [];
    p.downed = false;
    p.drafted = false;
    p.bleeding = 0;
    p.mentalBreakUntil = 0;
    p.gearLocked = false;
    p.storedWeapon = undefined;
    p.worn = {
      id: `w56-coat-${i}`,
      maker: p.id,
      madeFor: p.id,
      tint: '#64748b',
      condition: 95,
      pattern: biome === 'tundra' ? 'parka' : biome === 'desert' ? 'wrap' : 'coat',
    };
    p.job = { type: 'idle', label: 'Idle' };
    p.path = [];
    p.skills.shooting = 9;
    p.skills.melee = 7;
    p.skills.construction = 10;
    p.skills.growing = 8;
    p.skills.mining = 8;
    p.skills.intellectual = 10;
    p.roles = {
      builder: true,
      cook: true,
      grower: true,
      hauler: true,
      miner: true,
      doctor: true,
      researcher: true,
    };
    p.priorities = {
      builder: 1,
      cook: 2,
      grower: 2,
      miner: 2,
      researcher: 1,
      doctor: 2,
      hauler: 2,
    };
  }
  s.pawns = crew;

  for (const tech of TECH_TREE) {
    s.research.unlocked[tech.id] = false;
    s.research.progress[tech.id] = 0;
  }
  s.research.activeTech = null;
  if (opts.unlockElectricity) s.research.unlocked.electricity = true;
  if (opts.unlockArmory) {
    s.research.unlocked.electricity = true;
    s.research.unlocked.armory = true;
  }

  s.day = opts.day ?? 14;
  s.hour = 12;
  s.gameTime = s.day * 600;
  s.season = biome === 'tundra' ? 'winter' : biome === 'desert' ? 'summer' : 'spring';
  s.weather = { type: 'clear', endsAt: s.gameTime + 10000 };
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.defense = undefined;
  s.shipLaunch = { active: false, progress: 0, nextWaveAt: 0, wavesSpawned: 0 };
  s.weaponStash = {};
  s.weaponOrders = undefined;
  s.stockDelivery = undefined;
  s.wardrobe = { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [], tools: [], orders: [] };

  s.resources.wood = opts.wood ?? 180;
  s.resources.steel = opts.steel ?? 200;
  s.resources.stone = opts.stone ?? 90;
  s.resources.raw_food = opts.raw_food ?? 40;
  s.resources.meal = opts.meal ?? 40;
  s.resources.medicine = opts.medicine ?? 10;
  s.resources.silver = opts.silver ?? 300;
  s.resources.component = opts.component ?? 10;
  s.resources.chemfuel = opts.chemfuel ?? 20;

  if (opts.withShelter !== false) {
    buildShelterDorm(s, lx - 10, ly - 7, Math.max(2, Math.ceil(targetAdults / 3)));
    placeStruct(s, lx, ly, 'campfire');
    if (biome === 'tundra' || opts.withHeater) {
      placeStruct(s, lx - 8, ly - 5, 'heater');
    }
  }
  if (opts.withForge) placeStruct(s, lx + 2, ly, 'forge');
  if (opts.withResearchBench) placeStruct(s, lx + 4, ly, 'research_bench');
  if (opts.withXenoLab) placeStruct(s, lx + 6, ly, 'xeno_lab');
  if (opts.withFabBench) placeStruct(s, lx + 2, ly - 2, 'fabrication_bench');
  if (opts.withMachiningTable) placeStruct(s, lx + 4, ly - 2, 'machining_table');
  if (opts.withSolarBattery) {
    placeStruct(s, lx - 4, ly - 2, 'solar_panel');
    placeStruct(s, lx - 5, ly - 2, 'battery');
    s.batteryCharge = 600;
  }

  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      s.tiles[y][x].blueprint = null;
      s.tiles[y][x].fire = 0;
    }
  }
  markGridDirty(s);

  if (opts.enableAutopilot !== false) {
    activateAutopilot(s, 'balanced');
    startHandsFree(s);
  }
  return s;
}

export async function runWave56AlienRaidSupplyFixTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];
  const check = (cond: unknown, msg: string) => {
    assertions++;
    if (!cond) failures.push(String(msg));
  };

  // =========================================================================
  // 1. ALIEN ASCENSION GUARDS (Day 1-13, Suite 61, Care, Unsafe, Suite 110, Readiness/Supply)
  // =========================================================================
  {
    check(AUTO_ALIEN_ASCENSION_MIN_DAY === 14, 'Alien Ascension autopilot strictly gated to Day 14+');
    check(
      AUTO_ALIEN_RAID_COOLDOWN_DAYS === 4 && AUTO_ALIEN_RAID_COOLDOWN_SEC === 480,
      'Alien Vault Raid cooldown is exactly 4 game days (480s)'
    );

    // 1A. Day 1, 7, 13 strictly untouched (ZERO state/resource mutations)
    for (const earlyDay of [1, 7, AUTO_ALIEN_ASCENSION_MIN_DAY - 1]) {
      const s = makeWave56Colony(560100 + earlyDay, {
        day: earlyDay,
        adults: 6,
        rangedCount: 6,
        armoredCount: 4,
        silver: 500,
        meal: 60,
        medicine: 16,
        withResearchBench: true,
      });
      const snap = JSON.stringify({ res: s.resources, le: s.livingExpansion });
      const r = stepAutopilotAlienAscension(s);
      check(
        !r.acted &&
          r.reason === 'day_gate' &&
          JSON.stringify({ res: s.resources, le: s.livingExpansion }) === snap,
        `Day ${earlyDay} strictly untouched by stepAutopilotAlienAscension`
      );
    }

    // 1B. Suite 61 silence: Hands-Free without autopilot.enabled NEVER acts
    const hfOnly = makeWave56Colony(560110, {
      day: 16,
      adults: 5,
      rangedCount: 5,
      armoredCount: 3,
      silver: 300,
      enableAutopilot: false,
    });
    startHandsFree(hfOnly);
    const rHf = stepAutopilotAlienAscension(hfOnly);
    check(
      !rHf.acted && rHf.reason === 'not_permitted' && hfOnly.resources.silver === 300,
      'Suite 61: Hands-Free without autopilot.enabled blocks Alien Ascension'
    );

    // 1C. Active care & unsafe camp & Suite 110 weaponQueue steel shield
    const careCol = makeWave56Colony(560111, { day: 16, adults: 5, rangedCount: 5, armoredCount: 3, silver: 300 });
    careCol.care = {
      active: { kind: 'trader', startedAt: careCol.gameTime, note: 'Trader' },
    } as unknown as GameState['care'];
    check(
      stepAutopilotAlienAscension(careCol).reason === 'care_active' && careCol.resources.silver === 300,
      'Active care strictly blocks Alien Ascension'
    );

    const unsafeCol = makeWave56Colony(560112, { day: 16, adults: 5, rangedCount: 5, armoredCount: 3, silver: 300 });
    unsafeCol.defense = { active: true } as unknown as GameState['defense'];
    check(
      stepAutopilotAlienAscension(unsafeCol).reason === 'unsafe' && unsafeCol.resources.silver === 300,
      'Active home raid (unsafe) strictly blocks Alien Ascension'
    );

    const wqCol = makeWave56Colony(560113, {
      day: 16,
      adults: 5,
      rangedCount: 5,
      armoredCount: 3,
      silver: 300,
      withForge: true,
    });
    const queued = queueWeapon(wqCol, 'bow');
    check(
      queued &&
        weaponQueue(wqCol).length > 0 &&
        stepAutopilotAlienAscension(wqCol).reason === 'weapon_queue_shield' &&
        wqCol.resources.silver === 300,
      'Suite 110 weaponQueue steel shield strictly blocks Alien Ascension'
    );

    // 1D. Combat readiness & supply shortfalls (protects Suite 339/351 unarmored colonies!)
    const unarmoredCol = makeWave56Colony(560114, {
      day: 16,
      adults: 5,
      rangedCount: 5,
      armoredCount: AUTO_ALIEN_RAID_MIN_ARMORED - 1,
      silver: 300,
      meal: 40,
      medicine: 10,
    });
    check(
      stepAutopilotAlienAscension(unarmoredCol).reason === 'combat_readiness_shortfall' &&
        unarmoredCol.resources.silver === 300 &&
        !unarmoredCol.livingExpansion?.alienAscension,
      `Requires >= ${AUTO_ALIEN_RAID_MIN_ARMORED} armored colonists for paid Alien Vault Raid (0 deduction)`
    );

    const lowRanged = makeWave56Colony(560115, {
      day: 16,
      adults: 5,
      rangedCount: AUTO_ALIEN_RAID_MIN_RANGED - 1,
      armoredCount: 3,
      silver: 300,
    });
    check(
      stepAutopilotAlienAscension(lowRanged).reason === 'combat_readiness_shortfall',
      `Requires >= ${AUTO_ALIEN_RAID_MIN_RANGED} ranged-armed colonists for paid Alien Vault Raid`
    );

    const smallPop = makeWave56Colony(560116, {
      day: 16,
      adults: AUTO_ALIEN_RAID_MIN_COLONISTS - 1,
      rangedCount: 4,
      armoredCount: 3,
      silver: 300,
    });
    check(
      stepAutopilotAlienAscension(smallPop).reason === 'insufficient_colonists',
      `Requires >= ${AUTO_ALIEN_RAID_MIN_COLONISTS} living colonists for paid Alien Vault Raid`
    );

    for (const sf of [
      { label: 'meal', meal: AUTO_ALIEN_RAID_MIN_MEAL - 1, medicine: 10, silver: 240 },
      { label: 'medicine', meal: 35, medicine: AUTO_ALIEN_RAID_MIN_MEDICINE - 1, silver: 240 },
      { label: 'silver', meal: 35, medicine: 10, silver: AUTO_ALIEN_RAID_MIN_SILVER - 1 },
    ]) {
      const st = makeWave56Colony(560120, {
        day: 16,
        adults: 5,
        rangedCount: 5,
        armoredCount: 3,
        meal: sf.meal,
        medicine: sf.medicine,
        silver: sf.silver,
      });
      const r = stepAutopilotAlienAscension(st);
      check(
        !r.acted &&
          r.reason === 'raid_supply_shortfall' &&
          st.resources.silver === sf.silver &&
          st.resources.meal === sf.meal &&
          st.resources.medicine === sf.medicine,
        `Raid dispatch enforces ${sf.label} minimum threshold with 0 deduction`
      );
    }
  }

  // =========================================================================
  // 2. PAID RIVAL ALIEN-VAULT RAID DISPATCH, DETERMINISTIC RISK & COOLDOWN
  // =========================================================================
  {
    // 2A. Exact real cost deduction (-60 silver, -8 meal, -2 medicine, -10 rest on 2 raiders) & compact {v:1,d,p}
    const raidCol = makeWave56Colony(560201, {
      day: 15,
      adults: 5,
      rangedCount: 5,
      armoredCount: 3,
      meal: 36,
      medicine: 10,
      silver: 240,
      component: 8,
    });
    const restBefore = raidCol.pawns.map((p) => p.rest);
    const res = stepAutopilotAlienAscension(raidCol);
    const env = raidCol.livingExpansion?.alienAscension as
      | { v: number; d: number; p: Record<string, unknown> }
      | undefined;
    const envBytes = env ? new TextEncoder().encode(JSON.stringify(env)).length : 9999;

    check(
      res.acted &&
        res.kind === 'alien_vault_raid' &&
        res.silverSpent === AUTO_ALIEN_RAID_SILVER_COST &&
        res.mealSpent === AUTO_ALIEN_RAID_MEAL_COST &&
        res.medicineSpent === AUTO_ALIEN_RAID_MEDICINE_COST &&
        res.restCostPerRaider === AUTO_ALIEN_RAID_REST_COST &&
        res.raiderIds?.length === 2,
      `Dispatched paid Rival Alien-Vault Raid with exact cost metadata (${JSON.stringify(res)})`
    );
    check(
      raidCol.resources.silver === 240 - AUTO_ALIEN_RAID_SILVER_COST &&
        raidCol.resources.meal === 36 - AUTO_ALIEN_RAID_MEAL_COST &&
        raidCol.resources.medicine === 10 - AUTO_ALIEN_RAID_MEDICINE_COST,
      `Exact real raid resource debits applied (silver=${raidCol.resources.silver}, meal=${raidCol.resources.meal}, med=${raidCol.resources.medicine})`
    );
    const restedCount = raidCol.pawns.filter(
      (p, idx) => Math.abs(restBefore[idx] - p.rest - AUTO_ALIEN_RAID_REST_COST) < 0.01
    ).length;
    check(
      restedCount === 2,
      `Exactly 2 raiders deducted -${AUTO_ALIEN_RAID_REST_COST} rest (matched=${restedCount})`
    );
    check(
      Boolean(env && env.v === 1 && env.d === 15 && env.p && Array.isArray(env.p.sv)) &&
        envBytes <= AUTO_ALIEN_SAVE_MAX_BYTES,
      `Persisted compact { v: 1, d, p } under livingExpansion.alienAscension (${envBytes} B <= ${AUTO_ALIEN_SAVE_MAX_BYTES} B)`
    );
    check(
      Boolean(res.note) && !RAW_SNAKE_CASE_RE.test(res.note!),
      `Alien vault raid emits 100% plain-English note (got "${res.note}")`
    );

    // 2B. 4-game-day cooldown enforcement & releaseIndustry reset
    raidCol.resources.silver = 300;
    raidCol.resources.meal = 40;
    raidCol.resources.medicine = 12;
    const cdBlock = stepAutopilotAlienAscension(raidCol);
    check(
      !cdBlock.acted && cdBlock.reason === 'cooldown' && raidCol.resources.silver === 300,
      `4-game-day cooldown blocks immediate repeat Alien-Vault Raid (got ${cdBlock.reason})`
    );
    raidCol.gameTime += AUTO_ALIEN_RAID_COOLDOWN_SEC - 10;
    raidCol.day = 18; // only 3 days elapsed (15 -> 18)
    check(
      stepAutopilotAlienAscension(raidCol).reason === 'cooldown',
      'Cooldown still holds at Day 18 (< 4 game days)'
    );
    releaseIndustry(raidCol);
    const afterRelease = stepAutopilotAlienAscension(raidCol);
    check(
      afterRelease.acted && afterRelease.kind === 'alien_vault_raid',
      'releaseIndustry clears 4-day Alien-Vault Raid cooldown cleanly'
    );

    // 2C. Determinism & real seeded risk (both discoveries and non-free failures across seeds)
    let discoveredCount = 0;
    let nonDiscoveredCount = 0;
    const foundTypes = new Set<string>();
    for (let k = 0; k < 28; k++) {
      const seed = 560300 + k * 7;
      const a = makeWave56Colony(seed, {
        day: 16 + (k % 24),
        adults: 5,
        rangedCount: 5,
        armoredCount: 3,
        silver: 260,
        meal: 36,
        medicine: 10,
      });
      const b = makeWave56Colony(seed, {
        day: 16 + (k % 24),
        adults: 5,
        rangedCount: 5,
        armoredCount: 3,
        silver: 260,
        meal: 36,
        medicine: 10,
      });
      const ra = stepAutopilotAlienAscension(a);
      const rb = stepAutopilotAlienAscension(b);
      if (k < 4) {
        check(
          ra.raidSucceeded === rb.raidSucceeded &&
            ra.discovered === rb.discovered &&
            JSON.stringify(ra.artifactsAwarded) === JSON.stringify(rb.artifactsAwarded),
          `Seed ${seed}: Alien-Vault Raid outcome is 100% deterministic`
        );
      }
      if (ra.discovered && ra.artifactsAwarded && ra.artifactsAwarded.length > 0) {
        discoveredCount++;
        for (const art of ra.artifactsAwarded) foundTypes.add(art);
      } else {
        nonDiscoveredCount++;
      }
    }
    check(
      discoveredCount >= 8 && nonDiscoveredCount >= 2 && foundTypes.size >= 3,
      `Deterministic seeded raid risk yields authentic salvage discoveries (${discoveredCount}/28) AND non-free dry/failed raids (${nonDiscoveredCount}/28) across ${foundTypes.size} artifact kinds`
    );

    // 2D. Caps raids once total vault salvage >= 4
    const stocked = makeWave56Colony(560290, {
      day: 18,
      adults: 5,
      rangedCount: 5,
      armoredCount: 3,
      silver: 300,
    });
    const fullVault = createAlienTechAscensionState(560290, 18);
    fullVault.salvage.xeno_core = 2;
    fullVault.salvage.phase_alloy = 2;
    seedAlienState(stocked, fullVault);
    const rStocked = stepAutopilotAlienAscension(stocked);
    check(
      !rStocked.acted &&
        rStocked.reason === 'vault_salvage_stocked' &&
        stocked.resources.silver === 300,
      `Stops dispatching Alien-Vault Raids when total vault salvage >= ${AUTO_ALIEN_RAID_MAX_VAULT_SALVAGE}`
    );
  }

  // =========================================================================
  // 3. AUTONOMOUS XENO-DECODING & ALIEN GEAR FORGING + CROSS-BIOME PIPELINE
  // =========================================================================
  {
    // 3A. Autonomous startXenoDecoding with real steel/silver/component/salvage debit
    const decCol = makeWave56Colony(560401, {
      day: 16,
      adults: 5,
      rangedCount: 5,
      armoredCount: 3,
      steel: 220,
      silver: 320,
      component: 10,
      withResearchBench: true,
    });
    const seeded = createAlienTechAscensionState(560401, 16);
    seeded.salvage.phase_alloy = 1;
    seeded.salvage.xeno_core = 1;
    seedAlienState(decCol, seeded);

    const decCost = ALIEN_BLUEPRINT_CATALOG.phase_lance_rifle.decodeMaterials;
    const decRes = stepAutopilotAlienAscension(decCol);
    const afterDec = readAlienState(decCol)!;
    check(
      decRes.acted &&
        decRes.kind === 'xeno_decoding_start' &&
        decRes.blueprintId === 'phase_lance_rifle' &&
        afterDec.activeDecoding?.blueprintId === 'phase_lance_rifle' &&
        afterDec.salvage.phase_alloy === 0 &&
        decCol.resources.steel === 220 - (decCost.steel ?? 0) &&
        decCol.resources.silver === 320 - (decCost.silver ?? 0) &&
        decCol.resources.component === 10 - (decCost.component ?? 0),
      `Autopilot starts Xeno-Decoding Phase-Lance Rifle with exact real debits (${JSON.stringify(decRes)})`
    );
    check(
      Boolean(decRes.note) && !RAW_SNAKE_CASE_RE.test(decRes.note!),
      `Xeno-Decoding start note is plain English (got "${decRes.note}")`
    );

    // 3B. Complete multi-day decoding via real stepXenoDecodingDaily -> autonomous Alien Gear Forging
    for (let d = 17; d <= 21 && afterDec.activeDecoding !== null; d++) {
      stepXenoDecodingDaily(afterDec, {
        day: d,
        hasResearchLab: true,
        labPowered: true,
        scientistIntellectual: 10,
      });
    }
    check(
      afterDec.unlockedTechs.includes('phase_lance_rifle'),
      'Multi-day Xeno-Decoding unlocks phase_lance_rifle cleanly'
    );
    afterDec.salvage.phase_alloy = 2;
    afterDec.salvage.xeno_core = 2;
    afterDec.unlockedTechs.push('adaptive_phase_exo_armor');
    seedAlienState(decCol, afterDec);
    decCol.day = 22;
    decCol.gameTime += AUTO_ALIEN_DECODE_CRAFT_COOLDOWN_SEC + 5;
    decCol.resources.steel = 360;
    decCol.resources.silver = 520;
    decCol.resources.component = 24;

    const rifleBuild = ALIEN_BLUEPRINT_CATALOG.phase_lance_rifle.buildMaterials;
    const forge1 = stepAutopilotAlienAscension(decCol);
    const afterForge1 = readAlienState(decCol)!;
    check(
      forge1.acted &&
        forge1.kind === 'craft_alien_equipment' &&
        forge1.equipmentId === 'phase_lance_rifle' &&
        afterForge1.craftedEquipment.phase_lance_rifle === 1 &&
        afterForge1.salvage.phase_alloy === 1 &&
        afterForge1.salvage.xeno_core === 1 &&
        decCol.resources.steel === 360 - (rifleBuild.steel ?? 0) &&
        decCol.resources.silver === 520 - (rifleBuild.silver ?? 0) &&
        decCol.resources.component === 24 - (rifleBuild.component ?? 0),
      `Autopilot forges Phase-Lance Rifle with exact real steel/silver/component/salvage debits (${JSON.stringify(forge1)})`
    );

    // Forge Adaptive Phase Exo-Armor after cooldown when phase_lance_rifle is at cap
    afterForge1.craftedEquipment.phase_lance_rifle = 3;
    seedAlienState(decCol, afterForge1);
    decCol.gameTime += AUTO_ALIEN_DECODE_CRAFT_COOLDOWN_SEC + 5;
    decCol.resources.steel = 360;
    decCol.resources.silver = 520;
    decCol.resources.component = 24;
    const exoBuild = ALIEN_BLUEPRINT_CATALOG.adaptive_phase_exo_armor.buildMaterials;
    const forge2 = stepAutopilotAlienAscension(decCol);
    const afterForge2 = readAlienState(decCol)!;
    check(
      forge2.acted &&
        forge2.kind === 'craft_alien_equipment' &&
        forge2.equipmentId === 'adaptive_phase_exo_armor' &&
        afterForge2.craftedEquipment.adaptive_phase_exo_armor === 1 &&
        decCol.resources.steel === 360 - (exoBuild.steel ?? 0) &&
        decCol.resources.silver === 520 - (exoBuild.silver ?? 0) &&
        decCol.resources.component === 24 - (exoBuild.component ?? 0),
      `Autopilot forges Adaptive Phase Exo-Armor with exact real debits (${JSON.stringify(forge2)})`
    );

    // 3C. End-to-end stepAutoIndustry wiring on Temperate, Tundra (winter cold_snap) & Desert (summer heatwave)!
    for (const biome of ['temperate', 'tundra', 'desert'] as const) {
      const col = makeWave56Colony(560450 + biome.length, {
        biome,
        day: 16,
        adults: 5,
        rangedCount: 5,
        armoredCount: 3,
        wood: 220,
        steel: 240,
        meal: 42,
        medicine: 12,
        silver: 340,
        component: 8,
        withXenoLab: true,
        withHeater: biome === 'tundra',
        unlockElectricity: true,
        unlockArmory: true,
      });
      if (biome === 'tundra') {
        col.season = 'winter';
        col.weather = { type: 'cold_snap', endsAt: col.gameTime + 5000 };
      } else if (biome === 'desert') {
        col.season = 'summer';
        col.weather = { type: 'heatwave', endsAt: col.gameTime + 5000 };
      }
      // Run up to 3 raid cycles via stepAutoIndustry until salvage recovered, then trigger Xeno-Decoding via stepAutoIndustry
      let gotSalvage = false;
      for (let cycle = 0; cycle < 4 && !gotSalvage; cycle++) {
        col.resources.silver = 340;
        col.resources.meal = 42;
        col.resources.medicine = 12;
        for (const p of col.pawns) {
          p.rest = 90;
          p.hp = p.maxHp;
        }
        stepAutoIndustry(col);
        const stNow = readAlienState(col);
        if (stNow && ALIEN_SALVAGE_IDS.some((id) => stNow.salvage[id] > 0)) {
          gotSalvage = true;
          break;
        }
        col.day += AUTO_ALIEN_RAID_COOLDOWN_DAYS;
        col.gameTime += AUTO_ALIEN_RAID_COOLDOWN_SEC + 5;
      }
      check(
        gotSalvage,
        `[${biome}] stepAutoIndustry proactively recovers real Alien Salvage (sv non-zero!)`
      );
      // Advance 2s past review interval so stepAutoIndustry starts Xeno-Decoding automatically!
      col.gameTime += 5;
      col.resources.steel = 260;
      col.resources.silver = 360;
      col.resources.component = 10;
      stepAutoIndustry(col);
      const decodedSt = readAlienState(col);
      check(
        Boolean(decodedSt?.activeDecoding),
        `[${biome}] stepAutoIndustry automatically starts Xeno-Decoding from recovered salvage (ad=${decodedSt?.activeDecoding?.blueprintId ?? 'none'})`
      );
      stopAutopilot(col);
      endHandsFree(col);
    }
  }

  // =========================================================================
  // 4. AUTOPILOT COMPONENT SELF-SUFFICIENCY (Day 8+ Bench Craft & Fallback Silver Trade)
  // =========================================================================
  {
    check(AUTO_COMP_FAB_MIN_DAY === 8, 'Component self-sufficiency strictly gated to Day 8+');

    // 4A. Day 1-7 strictly untouched!
    for (const earlyDay of [1, 5, AUTO_COMP_FAB_MIN_DAY - 1]) {
      const s = makeWave56Colony(560500 + earlyDay, {
        day: earlyDay,
        wood: 200,
        steel: 200,
        silver: 500,
        component: 0,
        withFabBench: true,
        withForge: true,
        unlockElectricity: true,
      });
      const r = stepAutopilotComponentFabrication(s);
      check(
        !r.acted &&
          r.reason === 'day_gate' &&
          (s.resources.component ?? 0) === 0 &&
          s.resources.steel === 200 &&
          s.resources.silver === 500,
        `Day ${earlyDay} strictly untouched by stepAutopilotComponentFabrication`
      );
    }

    // 4B. Suite 61, care, unsafe, and Suite 110 weaponQueue (wqSteelShield) shields
    const quietComp = makeWave56Colony(560510, {
      day: 10,
      wood: 120,
      steel: 120,
      component: 0,
      withFabBench: true,
      enableAutopilot: false,
    });
    startHandsFree(quietComp);
    check(
      stepAutopilotComponentFabrication(quietComp).reason === 'not_permitted' &&
        (quietComp.resources.component ?? 0) === 0,
      'Suite 61 silence blocks component fabrication'
    );

    const wqComp = makeWave56Colony(560511, {
      day: 10,
      wood: 120,
      steel: 120,
      component: 0,
      withForge: true,
      withMachiningTable: true,
      unlockElectricity: true,
    });
    queueWeapon(wqComp, 'bow');
    check(
      stepAutopilotComponentFabrication(wqComp).reason === 'weapon_queue_shield' &&
        (wqComp.resources.component ?? 0) === 0,
      'Suite 110 weaponQueue steel shield blocks component fabrication'
    );

    // 4C. Forge WITHOUT electricity does NOT craft components; WITH electricity crafts +1 for -18 steel, -4 wood!
    const forgeNoElec = makeWave56Colony(560512, {
      day: 9,
      wood: 90,
      steel: 90,
      silver: 100,
      component: 0,
      withForge: true,
      unlockElectricity: false,
    });
    check(
      !stepAutopilotComponentFabrication(forgeNoElec).acted &&
        (forgeNoElec.resources.component ?? 0) === 0,
      'Forge without electricity unlocked cannot fabricate components'
    );

    forgeNoElec.research.unlocked.electricity = true;
    // Reserve shields: steel < 65 or wood < 45 blocked
    forgeNoElec.resources.steel = AUTO_COMP_FAB_MIN_STEEL - 1;
    check(
      !stepAutopilotComponentFabrication(forgeNoElec).acted &&
        (forgeNoElec.resources.component ?? 0) === 0,
      `Component craft respects steel >= ${AUTO_COMP_FAB_MIN_STEEL} floor`
    );
    forgeNoElec.resources.steel = 90;
    forgeNoElec.resources.wood = AUTO_COMP_FAB_MIN_WOOD - 1;
    check(
      !stepAutopilotComponentFabrication(forgeNoElec).acted &&
        (forgeNoElec.resources.component ?? 0) === 0,
      `Component craft respects wood >= ${AUTO_COMP_FAB_MIN_WOOD} floor`
    );

    // Exact craft debit (-18 steel, -4 wood -> +1 component) + 120s cooldown cleared in releaseIndustry
    forgeNoElec.resources.wood = 90;
    const craft1 = stepAutopilotComponentFabrication(forgeNoElec);
    check(
      craft1.acted &&
        craft1.kind === 'craft_component' &&
        craft1.station === 'forge' &&
        craft1.componentsGained === 1 &&
        craft1.steelSpent === AUTO_COMP_FAB_STEEL_COST &&
        craft1.woodSpent === AUTO_COMP_FAB_WOOD_COST &&
        forgeNoElec.resources.component === 1 &&
        forgeNoElec.resources.steel === 90 - AUTO_COMP_FAB_STEEL_COST &&
        forgeNoElec.resources.wood === 90 - AUTO_COMP_FAB_WOOD_COST,
      `Electrified Forge fabricates +1 component for exact -18 steel, -4 wood (${JSON.stringify(craft1)})`
    );
    check(
      stepAutopilotComponentFabrication(forgeNoElec).reason === 'cooldown',
      `Component fabrication enforces ${AUTO_COMP_FAB_CRAFT_COOLDOWN_SEC}s cooldown`
    );
    releaseIndustry(forgeNoElec);
    forgeNoElec.resources.steel = 90;
    forgeNoElec.resources.wood = 90;
    check(
      stepAutopilotComponentFabrication(forgeNoElec).acted &&
        forgeNoElec.resources.component === 2,
      'releaseIndustry clears 120s component craft cooldown cleanly'
    );

    // Stops at component === 4 for standard colony
    forgeNoElec.resources.component = AUTO_COMP_FAB_TARGET;
    releaseIndustry(forgeNoElec);
    check(
      stepAutopilotComponentFabrication(forgeNoElec).reason === 'components_sufficient' &&
        forgeNoElec.resources.component === AUTO_COMP_FAB_TARGET,
      `Standard colony stops component fabrication once component reaches ${AUTO_COMP_FAB_TARGET}`
    );

    // Works on machining_table & fabrication_bench via stepAutoIndustry end-to-end!
    const machCol = makeWave56Colony(560515, {
      day: 8,
      wood: 80,
      steel: 85,
      silver: 100,
      component: 0,
      withMachiningTable: true,
    });
    stepAutoIndustry(machCol);
    check(
      machCol.resources.component === 1 &&
        machCol.resources.steel === 85 - AUTO_COMP_FAB_STEEL_COST &&
        machCol.resources.wood === 80 - AUTO_COMP_FAB_WOOD_COST,
      `stepAutoIndustry on Day 8 fabricates +1 component at machining_table (comp=${machCol.resources.component})`
    );

    // 4D. Fallback silver trade purchase: silver >= 380, component < 3, comms_console OR day >= 12, -45 silver, 180s CD
    const tradeEarlyNoComms = makeWave56Colony(560520, {
      day: 10,
      wood: 30,
      steel: 30,
      silver: 450,
      component: 0,
    });
    check(
      !stepAutopilotComponentFabrication(tradeEarlyNoComms).acted &&
        tradeEarlyNoComms.resources.silver === 450,
      `Day 10 without comms_console does NOT trigger fallback component purchase (requires comms_console or Day >= ${AUTO_COMP_FAB_TRADE_MIN_DAY})`
    );

    // Attach operational comms_console in livingExpansion.commsOrbital -> works on Day 10!
    const commsSt = createInitialCommsOrbitalPodsState(560520, 10);
    const builtComms = buildCommsStructure(commsSt, {
      id: 'comms_console',
      x: 10,
      y: 10,
      resources: { wood: 200, steel: 200, component: 10, chemfuel: 20 },
      unlockedTechs: { electricity: true },
    });
    check(builtComms.ok, 'Built operational comms_console for Day 10 fallback trade check');
    tradeEarlyNoComms.livingExpansion = {
      commsOrbital: serializeCommsOrbitalPodsState(builtComms.state),
    };
    const buyWithComms = stepAutopilotComponentFabrication(tradeEarlyNoComms);
    check(
      buyWithComms.acted &&
        buyWithComms.kind === 'buy_component' &&
        buyWithComms.silverSpent === AUTO_COMP_FAB_TRADE_SILVER_COST &&
        tradeEarlyNoComms.resources.component === 1 &&
        tradeEarlyNoComms.resources.silver === 450 - AUTO_COMP_FAB_TRADE_SILVER_COST,
      `Operational comms_console on Day 10 buys +1 component for exact -${AUTO_COMP_FAB_TRADE_SILVER_COST} silver`
    );
    check(
      stepAutopilotComponentFabrication(tradeEarlyNoComms).reason === 'cooldown',
      `Fallback component trade enforces ${AUTO_COMP_FAB_TRADE_COOLDOWN_SEC}s cooldown`
    );

    // Day >= 12 without comms_console buys +1 component when silver >= 380 & component < 3
    const tradeDay12 = makeWave56Colony(560521, {
      day: AUTO_COMP_FAB_TRADE_MIN_DAY,
      wood: 30,
      steel: 30,
      silver: AUTO_COMP_FAB_TRADE_MIN_SILVER - 1,
      component: 0,
    });
    check(
      !stepAutopilotComponentFabrication(tradeDay12).acted,
      `Fallback trade blocks when silver < ${AUTO_COMP_FAB_TRADE_MIN_SILVER}`
    );
    tradeDay12.resources.silver = 400;
    tradeDay12.resources.component = AUTO_COMP_FAB_TRADE_TARGET;
    check(
      !stepAutopilotComponentFabrication(tradeDay12).acted,
      `Fallback trade stops once component >= ${AUTO_COMP_FAB_TRADE_TARGET}`
    );
    tradeDay12.resources.component = 2;
    const buyDay12 = stepAutopilotComponentFabrication(tradeDay12);
    check(
      buyDay12.acted &&
        buyDay12.kind === 'buy_component' &&
        tradeDay12.resources.component === 3 &&
        tradeDay12.resources.silver === 400 - AUTO_COMP_FAB_TRADE_SILVER_COST,
      'Day 12+ fallback trade buys +1 component for exact -45 silver without comms_console'
    );
  }

  // =========================================================================
  // 5. EARLY CLASSIC & DESERT SURVIVAL ARMING + VAULT STOCKPILING + RESEARCH PRIORITY
  // =========================================================================
  {
    // 5A. Classic Day 7 with forge & steel = 42, 6 colonists (recruits #4-#6 unarmed/melee)
    const classicArm = makeWave56Colony(560601, {
      biome: 'temperate',
      difficulty: 'classic',
      day: 7,
      adults: 6,
      rangedCount: 3,
      armoredCount: 0,
      wood: 35,
      steel: 42,
      withForge: true,
      withSolarBattery: true,
      unlockElectricity: true,
      unlockArmory: false,
    });
    classicArm.pawns[3].weapon = 'club';
    classicArm.pawns[4].weapon = 'knife';
    classicArm.pawns[5].weapon = 'fists';
    const resArm = ensureAutoSupplyQuotas(classicArm);
    check(
      resArm.queued.includes('weapon:rifle') && weaponQueue(classicArm)[0]?.weapon === 'rifle',
      `Classic Day 7 with forge & steel=42 queues real Bolt Rifle for unarmed/melee recruits (${resArm.queued.join(',')})`
    );

    // 5B. Classic Day 8 with forge, armory unlocked, steel = 130 -> equips Flak Armor on EVERY living adult (including recruits #4-#6!)
    const classicFlak = makeWave56Colony(560602, {
      biome: 'temperate',
      difficulty: 'classic',
      day: 8,
      adults: 6,
      rangedCount: 6,
      armoredCount: 0,
      wood: 60,
      steel: 130,
      withForge: true,
      withSolarBattery: true,
      unlockArmory: true,
    });
    const steelStart = classicFlak.resources.steel;
    const flakRes = ensureAutoSupplyQuotas(classicFlak);
    const flakBuilt = flakRes.queued.filter((q) => q === 'armor:flak_vest').length;
    const armoredAfter = classicFlak.pawns.filter((p) => p.hasArmor).length;
    check(
      flakBuilt === 6 &&
        armoredAfter === 6 &&
        classicFlak.resources.steel === steelStart - 6 * 15,
      `Forge + armory + steel>=40 equips real Composite Vest flak armor on all 6 living colonists with exact -15 steel each (built=${flakBuilt}, armored=${armoredAfter}, steel=${classicFlak.resources.steel})`
    );

    // 5C. Chill Desert Day 20 zero-ranged recovery (`withRanged: 0`, scarce desert wood=24, steel=45, forge built)
    const desertZeroRanged = makeWave56Colony(560603, {
      biome: 'desert',
      difficulty: 'chill',
      day: 20,
      adults: 5,
      rangedCount: 0,
      armoredCount: 0,
      wood: 24,
      steel: 45,
      withForge: true,
      withSolarBattery: false,
      unlockElectricity: true,
      unlockArmory: false,
    });
    for (const p of desertZeroRanged.pawns) p.weapon = 'club'; // literally withRanged: 0!
    // Even with a blueprint pending on map, stepAutoIndustry triggers armoryPriority!
    desertZeroRanged.tiles[desertZeroRanged.landing!.y + 4][desertZeroRanged.landing!.x + 4].blueprint = {
      structure: 'wood_wall',
      progress: 0,
      workRequired: 2,
    };
    markGridDirty(desertZeroRanged);
    stepAutoIndustry(desertZeroRanged);
    check(
      weaponQueue(desertZeroRanged).some((o) => o.weapon === 'rifle'),
      `Chill Desert Day 20 with withRanged=0 & forge & steel=45 queues real Bolt Rifle even while blueprints are pending (wq=${weaponQueue(desertZeroRanged).map((o) => o.weapon).join(',')})`
    );

    // 5D. Strong Surplus Vault Stockpiling (all armed/armored + steel >= 110, wood >= 80 -> +1 spare rifle & +1 spare garment!)
    const vaultCol = makeWave56Colony(560604, {
      biome: 'desert',
      difficulty: 'classic',
      day: 12,
      adults: 4,
      rangedCount: 4,
      armoredCount: 4,
      weapon: 'rifle',
      wood: 120,
      steel: 160,
      withForge: true,
      withSolarBattery: true,
      unlockElectricity: true,
      unlockArmory: false,
    });
    const woodBeforeVault = vaultCol.resources.wood;
    const steelBeforeVault = vaultCol.resources.steel;
    const vaultRes = ensureAutoSupplyQuotas(vaultCol);
    check(
      vaultRes.queued.includes('weapon:rifle') && weaponQueue(vaultCol).some((o) => o.weapon === 'rifle'),
      `Strong surplus (steel>=110, wood>=80) with all colonists armed/armored queues +1 spare Armory rifle (${vaultRes.queued.join(',')})`
    );
    check(
      vaultRes.queued.some((q) => q.startsWith('wardrobe_vault:')) &&
        (vaultCol.wardrobe?.shelf?.length ?? 0) === 1 &&
        vaultCol.wardrobe!.shelf[0].pattern === 'wrap' &&
        vaultCol.resources.wood === woodBeforeVault - 12 &&
        vaultCol.resources.steel === steelBeforeVault - 10,
      `Strong surplus stocks +1 spare Desert Sun Wrap in Wardrobe Vault with exact -12 wood, -10 steel debit (shelf=${vaultCol.wardrobe?.shelf?.length})`
    );
    // Second call does NOT over-stock beyond +1 spare rifle & +1 spare coat!
    const vaultRes2 = ensureAutoSupplyQuotas(vaultCol);
    check(
      !vaultRes2.queued.some((q) => q.startsWith('weapon:') || q.startsWith('wardrobe_vault:')) &&
        (vaultCol.wardrobe?.shelf?.length ?? 0) === 1,
      'Armory/Wardrobe vault stockpiling stops cleanly once +1 spare rifle and +1 spare coat are stocked'
    );

    // 5E. Autopilot Research Priority on classic / desert / tundra: electricity -> armory -> precision_turrets!
    check(AUTO_CIV_MISSION_MIN_DAY === 10, 'AUTO_CIV_MISSION_MIN_DAY remains 10 for Suite 304 compatibility');
    for (const cfg of [
      { label: 'classic-temperate', biome: 'temperate' as const, difficulty: 'classic' as const },
      { label: 'chill-desert', biome: 'desert' as const, difficulty: 'chill' as const },
      { label: 'chill-tundra', biome: 'tundra' as const, difficulty: 'chill' as const },
    ]) {
      const col = makeWave56Colony(560650 + cfg.label.length, {
        biome: cfg.biome,
        difficulty: cfg.difficulty,
        day: 11,
        withResearchBench: true,
        withHeater: cfg.biome === 'tundra',
        unlockElectricity: true,
        unlockArmory: false,
      });
      // Immediately after electricity -> MUST select armory!
      const recArmory = chooseAutopilotSurvivalTech(col, chooseNextMissionTech(col));
      const rArmory = stepAutonomousCivilizationMission(col);
      check(
        recArmory.techId === 'armory' && rArmory.acted && col.research.activeTech === 'armory',
        `[${cfg.label}] selects armory immediately after electricity (got ${col.research.activeTech})`
      );

      // Immediately after armory -> MUST select precision_turrets!
      col.research.unlocked.armory = true;
      col.research.activeTech = null;
      releaseIndustry(col);
      const recTurret = chooseAutopilotSurvivalTech(col, chooseNextMissionTech(col));
      const rTurret = stepAutonomousCivilizationMission(col);
      check(
        recTurret.techId === 'precision_turrets' &&
          rTurret.acted &&
          col.research.activeTech === 'precision_turrets',
        `[${cfg.label}] selects precision_turrets immediately after armory (got ${col.research.activeTech})`
      );
    }

    // Early Day 5 classic colony with electricity unlocked -> stepAutoIndustry picks armory immediately,
    // even pivoting a freshly auto-picked discretionary study, while NEVER overriding player selection (Suite 106)!
    const earlyClassic = makeWave56Colony(560660, {
      biome: 'temperate',
      difficulty: 'classic',
      day: 5,
      withResearchBench: true,
      unlockElectricity: true,
    });
    // Player-selected tech (no s.research.study) is strictly protected!
    earlyClassic.research.activeTech = 'horticulture';
    stepAutoIndustry(earlyClassic);
    check(
      earlyClassic.research.activeTech === 'horticulture',
      'Suite 106: Early defense research NEVER overwrites player-selected activeTech'
    );
    // Fresh AI discretionary study (s.research.study.tech === activeTech, progress 0) pivots cleanly to armory!
    earlyClassic.research.activeTech = 'stonecutting';
    earlyClassic.research.progress.stonecutting = 0;
    earlyClassic.research.study = { tech: 'stonecutting', decision: 'd-test' };
    earlyClassic.gameTime += 5;
    stepAutoIndustry(earlyClassic);
    check(
      earlyClassic.research.activeTech === 'armory',
      `Day 5 classic Autopilot pivots fresh discretionary stonecutting study directly to armory (got ${earlyClassic.research.activeTech})`
    );
  }

  // =========================================================================
  // 6. STATIC HYGIENE (Direct Imports Only, Zero Bridge, Zero Math.random)
  // =========================================================================
  {
    const autoIndSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/autoIndustry.ts'),
      'utf8'
    );
    const forbiddenBridge = 'live' + 'RuntimeBridge';
    check(
      !autoIndSrc.includes(forbiddenBridge),
      'src/game/autoIndustry.ts has ZERO runtime-bridge imports or references'
    );
    check(
      autoIndSrc.includes('./systems/alienTechAscension'),
      'src/game/autoIndustry.ts imports directly from ./systems/alienTechAscension'
    );
    check(
      !/Math\.random\s*\(/.test(autoIndSrc),
      'Zero Math.random() calls in src/game/autoIndustry.ts'
    );
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `Wave 56 Track 2 Autopilot Alien Raid/Xeno-Decoding, Component Self-Sufficiency & Classic/Desert Survival Arming: ${assertions} assertions passed (Day 14+ paid Rival Alien-Vault Raids with 4d cooldown & deterministic seeded risk, autonomous Xeno-Decoding & Alien Gear Forging in compact {v:1,d,p}, Day 8+ component bench fabrication & silver fallback trade, Classic/Desert survival rifle & flak armor arming, Armory/Wardrobe +1 spare vault stockpiling, electricity->armory->precision_turrets research priority, 0 bridge imports, 0 Math.random).`
    : `Wave 56 Track 2 FAILED (${failures.length} failure(s)): ${failures.slice(0, 6).join(' | ')}`;

  return { passed, assertions, summary };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith('wave56AlienRaidSupplyFix.test.ts');

if (isCli) {
  runWave56AlienRaidSupplyFixTests()
    .then((r) => {
      console.log(r.passed ? `PASS: ${r.summary}` : `FAIL: ${r.summary}`);
      process.exit(r.passed ? 0 : 1);
    })
    .catch((err) => {
      console.error('FATAL:', err);
      process.exit(1);
    });
}
