import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  AUTO_BIOTECH_MECH_CAP,
  AUTO_BIOTECH_MECH_COMPONENT_COST,
  AUTO_BIOTECH_MECH_COOLDOWN_SEC,
  AUTO_BIOTECH_MECH_STEEL_COST,
  AUTO_COLD_MECHS_COMPONENT_RESERVE,
  AUTO_COLD_MECHS_MIN_DAY,
  AUTO_COLD_MECHS_STEEL_RESERVE,
  AUTO_COLD_MECHS_WOOD_RESERVE,
  AUTO_MAX_AUTODOORS,
  AUTO_STRUCTURES_COOLDOWN_SEC,
  getAutoBiotechHelperMechs,
  getAutoStructuresTempState,
  releaseIndustry,
  setAutoStructuresTempState,
  stepAutoIndustry,
  stepAutonomousBiotechMechs,
  stepAutonomousStructuresColdChain,
} from '../src/game/autoIndustry';
import {
  buildStructure,
  createInitialStructuresTempState,
  evaluateBedComfortAndLinks,
  PASSIVE_COOLER_FUEL_WOOD,
  registerRoom,
} from '../src/game/systems/rimworldStructuresTemp';
import type { GameState } from '../src/game/types';

function makeWave39Colony(
  seed: number,
  opts: {
    day?: number;
    powered?: boolean;
    withElectricity?: boolean;
    withBiotech?: boolean;
    wood?: number;
    steel?: number;
    component?: number;
  } = {}
): GameState {
  const s = runWithClock({ rng: seed, sequence: 139000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 39 Colony ${seed}`,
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
  );
  s.day = opts.day ?? 12;
  s.hour = 12;
  s.gameTime = s.day * 600;
  s.weather = { type: 'clear', endsAt: s.gameTime + 10000 };
  s.resources.wood = opts.wood ?? 240;
  s.resources.steel = opts.steel ?? 360;
  s.resources.stone = 180;
  s.resources.component = opts.component ?? 28;
  s.resources.meal = 40;
  s.resources.raw_food = 40;
  s.resources.medicine = 10;

  if (opts.withElectricity !== false) {
    s.research.unlocked.electricity = true;
  }
  if (opts.withBiotech) {
    s.research.unlocked.electricity = true;
    s.research.unlocked.fabrication = true;
    s.research.unlocked.mechanized_farming = true;
    s.research.unlocked.medicine_craft = true;
    s.research.unlocked.biotech_gestation = true;
  }

  for (const p of s.pawns) {
    if (p.faction === 'colony') {
      p.hp = p.maxHp;
      p.food = 90;
      p.rest = 90;
      p.bleeding = 0;
      p.downed = false;
      p.drafted = false;
      p.mentalBreakUntil = 0;
      p.weapon = 'bow';
    }
  }

  if (opts.powered !== false && s.landing) {
    const { x, y } = s.landing;
    const t1 = s.tiles[y]?.[x + 2];
    if (t1) {
      t1.structure = {
        type: 'solar_panel',
        hp: STRUCTURES.solar_panel.maxHp,
        maxHp: STRUCTURES.solar_panel.maxHp,
      };
    }
    const t2 = s.tiles[y]?.[x + 3];
    if (t2) {
      t2.structure = {
        type: 'battery',
        hp: STRUCTURES.battery.maxHp,
        maxHp: STRUCTURES.battery.maxHp,
        charge: 600,
      };
    }
    markGridDirty(s);
  }

  return s;
}

function seedStructuresTempState(
  s: GameState,
  opts: {
    withLowCooler?: boolean;
    coolerFuel?: number;
    withBed?: boolean;
  } = {}
): { bedUid: string | null; coolerUid: string | null } {
  let st = createInitialStructuresTempState(s.day, 12);
  st = registerRoom(st, {
    id: 'barracks',
    name: 'Colony Quarters',
    areaTiles: 24,
    currentTempC: 24,
    ambientTempC: 28,
    isRoofed: true,
    insulation: 0.75,
  });
  st = registerRoom(st, {
    id: 'freezer',
    name: 'Cold Storage',
    areaTiles: 16,
    currentTempC: -5,
    ambientTempC: 28,
    electricTargetTempC: -6,
    electricCapacityC: 6,
    isRoofed: true,
    insulation: 0.9,
  });

  let bedUid: string | null = null;
  let coolerUid: string | null = null;

  if (opts.withBed) {
    const bedRes = buildStructure(
      st,
      { wood: 200 },
      { id: 'double_bed', x: 5, y: 5, roomId: 'barracks' }
    );
    if (bedRes.ok && bedRes.placed) {
      st = bedRes.state;
      bedUid = bedRes.placed.uid;
    }
  }

  if (opts.withLowCooler) {
    const coolRes = buildStructure(
      st,
      { wood: 200 },
      { id: 'passive_cooler', x: 2, y: 2, roomId: 'barracks' }
    );
    if (coolRes.ok && coolRes.placed) {
      coolerUid = coolRes.placed.uid;
      const lowFuel = opts.coolerFuel ?? 8;
      st = {
        ...coolRes.state,
        placements: coolRes.state.placements.map((p) =>
          p.uid === coolerUid ? { ...p, fuelWood: lowFuel } : p
        ),
      };
    }
  }

  setAutoStructuresTempState(s, st);
  return { bedUid, coolerUid };
}

export async function runWave39AutoColdMechsTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`Wave 39 Track 4 Test FAILED: ${msg}`);
  };

  const enableAutopilot = (st: GameState) => {
    activateAutopilot(st, 'balanced');
    startHandsFree(st);
  };

  // ==========================================================================
  // 1. Day 1-9 Gate, Suite 61 Silence, Trader Care & Suite 110 weaponQueue Shield
  // ==========================================================================
  {
    // 1A. Day 9 strictly gated out (Day 1-9, Suite 61, Suite 64 100% untouched)
    const day9 = makeWave39Colony(390401, {
      day: AUTO_COLD_MECHS_MIN_DAY - 1,
      withElectricity: true,
      withBiotech: true,
    });
    seedStructuresTempState(day9, { withLowCooler: true, withBed: true });
    enableAutopilot(day9);
    const woodBefore = day9.resources.wood;
    const steelBefore = day9.resources.steel;
    const compBefore = day9.resources.component ?? 0;

    const rStruct9 = stepAutonomousStructuresColdChain(day9);
    const rMech9 = stepAutonomousBiotechMechs(day9);
    check(
      !rStruct9.acted && rStruct9.reason === 'day_gate',
      `Day 9 strictly gated out of Autopilot Structures/Cold-Chain (${String(rStruct9.reason)})`
    );
    check(
      !rMech9.acted && rMech9.reason === 'day_gate',
      `Day 9 strictly gated out of Autopilot Biotech Mechs (${String(rMech9.reason)})`
    );
    check(
      day9.resources.wood === woodBefore &&
        day9.resources.steel === steelBefore &&
        (day9.resources.component ?? 0) === compBefore,
      'Day 1-9 wood, steel, and components remain 100% untouched'
    );

    // 1B. Suite 61 silence: Hands-Free without autopilot.enabled NEVER acts
    const quiet = makeWave39Colony(390402, { day: 12, withBiotech: true });
    seedStructuresTempState(quiet, { withLowCooler: true, withBed: true });
    startHandsFree(quiet);
    quiet.autopilot = { enabled: false, preset: 'balanced' };
    const rQuietS = stepAutonomousStructuresColdChain(quiet);
    const rQuietM = stepAutonomousBiotechMechs(quiet);
    check(
      !rQuietS.acted && rQuietS.reason === 'not_permitted_or_unsafe',
      `Suite 61 silence blocks Structures/Cold-Chain (${String(rQuietS.reason)})`
    );
    check(
      !rQuietM.acted && rQuietM.reason === 'not_permitted_or_unsafe',
      `Suite 61 silence blocks Biotech Mechs (${String(rQuietM.reason)})`
    );

    // 1C. Suite 110 weaponQueue shield strictly blocks both systems
    const wqState = makeWave39Colony(390403, { day: 12, withBiotech: true });
    if (wqState.landing) {
      const { x, y } = wqState.landing;
      const forgeTile = wqState.tiles[y]?.[x + 4];
      if (forgeTile) {
        forgeTile.structure = {
          type: 'forge',
          hp: STRUCTURES.forge.maxHp,
          maxHp: STRUCTURES.forge.maxHp,
        };
        markGridDirty(wqState);
      }
    }
    seedStructuresTempState(wqState, { withLowCooler: true, withBed: true });
    enableAutopilot(wqState);
    const queued = queueWeapon(wqState, 'bow', false, { autoQuota: true });
    check(queued && weaponQueue(wqState).length > 0, 'Queued bow for Suite 110 weaponQueue shield test');
    const wqWood = wqState.resources.wood;
    const wqSteel = wqState.resources.steel;
    const wqComp = wqState.resources.component ?? 0;

    const rWqS = stepAutonomousStructuresColdChain(wqState);
    const rWqM = stepAutonomousBiotechMechs(wqState);
    check(
      !rWqS.acted && rWqS.reason === 'weapon_queue_shield',
      `Suite 110 weaponQueue shield blocks Structures/Cold-Chain (${String(rWqS.reason)})`
    );
    check(
      !rWqM.acted && rWqM.reason === 'weapon_queue_shield',
      `Suite 110 weaponQueue shield blocks Biotech Mechs (${String(rWqM.reason)})`
    );
    check(
      wqState.resources.wood === wqWood &&
        wqState.resources.steel === wqSteel &&
        (wqState.resources.component ?? 0) === wqComp,
      'Suite 110 weaponQueue shield preserves 100% of wood, steel, and components'
    );
  }

  // ==========================================================================
  // 2. Autopilot Structures & Cold-Chain: Passive Cooler Refuel, Comfort & Autodoors
  // ==========================================================================
  {
    const s = makeWave39Colony(390404, {
      day: 12,
      withElectricity: true,
      withBiotech: false,
      wood: AUTO_COLD_MECHS_WOOD_RESERVE - 1, // 59 wood: below 60 wood shield
      steel: 220,
      component: 14,
    });
    const { bedUid, coolerUid } = seedStructuresTempState(s, {
      withLowCooler: true,
      coolerFuel: 8,
      withBed: true,
    });
    enableAutopilot(s);
    check(Boolean(bedUid && coolerUid), 'Seeded barracks double_bed and low-fuel passive_cooler');

    // 2A. Wood < 60 shield blocks passive_cooler refuel and comfort furniture
    const lowWoodRes = stepAutonomousStructuresColdChain(s);
    check(
      !lowWoodRes.acted && s.resources.wood === AUTO_COLD_MECHS_WOOD_RESERVE - 1,
      `Wood < 60 shield blocks passive_cooler refuel & comfort builds (${String(lowWoodRes.reason)})`
    );

    // 2B. Wood >= 60 refuels low passive_cooler with exact real wood debit (50 - 8 = 42 wood)
    s.resources.wood = 110;
    const refuelRes = stepAutonomousStructuresColdChain(s);
    check(
      refuelRes.acted &&
        refuelRes.kind === 'refuel_passive_cooler' &&
        refuelRes.uid === coolerUid &&
        refuelRes.woodSpent === 42,
      `Auto-refueled low passive_cooler spending exact 42 wood (${JSON.stringify(refuelRes)})`
    );
    check(
      s.resources.wood === 68,
      `Exact real wood debit on passive_cooler refuel (expected 68, got ${s.resources.wood})`
    );
    const afterRefuelSt = getAutoStructuresTempState(s)!;
    const refueledCooler = afterRefuelSt.placements.find((p) => p.uid === coolerUid);
    check(
      refueledCooler?.fuelWood === PASSIVE_COOLER_FUEL_WOOD,
      `Persisted passive_cooler fuel restored to ${PASSIVE_COOLER_FUEL_WOOD} (got ${refueledCooler?.fuelWood})`
    );

    // 2C. Cooldown blocks immediate next structures action
    s.resources.wood = 220;
    const cdRes = stepAutonomousStructuresColdChain(s);
    check(!cdRes.acted && cdRes.reason === 'cooldown', 'Bounded structures cooldown blocks immediate repeat');

    // 2D. Comfort wood shield: wood = 89 cannot build end_table (cost 30 -> would leave 59 < 60)
    s.gameTime += AUTO_STRUCTURES_COOLDOWN_SEC + 1;
    s.resources.wood = AUTO_COLD_MECHS_WOOD_RESERVE + 29; // 89
    s.resources.steel = AUTO_COLD_MECHS_STEEL_RESERVE + 30; // 75 (not enough for autodoor 40+45)
    const tightComfort = stepAutonomousStructuresColdChain(s);
    check(
      !tightComfort.acted && s.resources.wood === AUTO_COLD_MECHS_WOOD_RESERVE + 29,
      'Wood reserve (>= 60 post-debit) protects colony timber from comfort furniture drain'
    );

    // 2E. Surplus wood builds end_table (-30 wood), then after cooldown builds dresser (-50 wood), raising bed comfort!
    const comfortBefore = evaluateBedComfortAndLinks(bedUid!, getAutoStructuresTempState(s)!, {
      gridPowered: true,
    })!;
    check(
      !comfortBefore.linkedEndTableUid && !comfortBefore.linkedDresserUid,
      'Bed starts without linked end_table or dresser'
    );

    s.resources.wood = 200;
    const endTableRes = stepAutonomousStructuresColdChain(s);
    check(
      endTableRes.acted &&
        endTableRes.kind === 'build_comfort_furniture' &&
        endTableRes.structureId === 'end_table' &&
        endTableRes.woodSpent === 30 &&
        s.resources.wood === 170,
      `Auto-built linked End Table for exact 30 wood (${JSON.stringify(endTableRes)}, wood=${s.resources.wood})`
    );

    s.gameTime += AUTO_STRUCTURES_COOLDOWN_SEC + 1;
    const dresserRes = stepAutonomousStructuresColdChain(s);
    check(
      dresserRes.acted &&
        dresserRes.kind === 'build_comfort_furniture' &&
        dresserRes.structureId === 'dresser' &&
        dresserRes.woodSpent === 50 &&
        s.resources.wood === 120,
      `Auto-built linked Dresser for exact 50 wood (${JSON.stringify(dresserRes)}, wood=${s.resources.wood})`
    );

    const comfortAfter = evaluateBedComfortAndLinks(bedUid!, getAutoStructuresTempState(s)!, {
      gridPowered: true,
    })!;
    check(
      Boolean(comfortAfter.linkedEndTableUid && comfortAfter.linkedDresserUid) &&
        comfortAfter.totalComfort > comfortBefore.totalComfort,
      `Bed comfort improved via real linked End Table + Dresser (${comfortBefore.totalComfort} -> ${comfortAfter.totalComfort})`
    );

    // 2F. Autodoor upgrade respects Steel (>=45 post-debit) & Component (>=4 post-debit) shields, capped at 2
    s.gameTime += AUTO_STRUCTURES_COOLDOWN_SEC + 1;
    s.resources.steel = AUTO_COLD_MECHS_STEEL_RESERVE + 39; // 84: 84 - 40 = 44 < 45
    s.resources.component = 12;
    const tightDoorSteel = stepAutonomousStructuresColdChain(s);
    check(
      !tightDoorSteel.acted && s.resources.steel === AUTO_COLD_MECHS_STEEL_RESERVE + 39,
      'Autodoor strictly respects >= 45 Steel post-debit reserve'
    );

    s.resources.steel = 200;
    s.resources.component = AUTO_COLD_MECHS_COMPONENT_RESERVE + 1; // 5: 5 - 2 = 3 < 4
    const tightDoorComp = stepAutonomousStructuresColdChain(s);
    check(
      !tightDoorComp.acted && s.resources.component === AUTO_COLD_MECHS_COMPONENT_RESERVE + 1,
      'Autodoor strictly respects >= 4 Component post-debit reserve'
    );

    s.resources.steel = 200;
    s.resources.component = 12;
    const door1 = stepAutonomousStructuresColdChain(s);
    check(
      door1.acted &&
        door1.kind === 'build_autodoor' &&
        door1.structureId === 'autodoor' &&
        door1.steelSpent === 40 &&
        door1.componentSpent === 2 &&
        s.resources.steel === 160 &&
        s.resources.component === 10,
      `Auto-built powered Autodoor #1 for exact 40 Steel + 2 Components (${JSON.stringify(door1)})`
    );

    s.gameTime += AUTO_STRUCTURES_COOLDOWN_SEC + 1;
    const door2 = stepAutonomousStructuresColdChain(s);
    check(
      door2.acted &&
        door2.kind === 'build_autodoor' &&
        s.resources.steel === 120 &&
        s.resources.component === 8,
      `Auto-built powered Autodoor #2 for exact 40 Steel + 2 Components (${JSON.stringify(door2)})`
    );

    s.gameTime += AUTO_STRUCTURES_COOLDOWN_SEC + 1;
    const doorCap = stepAutonomousStructuresColdChain(s);
    const doorCount = getAutoStructuresTempState(s)!.placements.filter(
      (p) => p.id === 'autodoor'
    ).length;
    check(
      !doorCap.acted && doorCount === AUTO_MAX_AUTODOORS,
      `Autodoor upgrades capped at ${AUTO_MAX_AUTODOORS} (count=${doorCount})`
    );
  }

  // ==========================================================================
  // 3. Autopilot Biotech Helper Mech Gestation (agrihand -> lifter -> constructoid, cap 3)
  // ==========================================================================
  {
    // 3A. Missing biotech_gestation tech strictly blocks gestation
    const noTech = makeWave39Colony(390405, { day: 14, withElectricity: true, withBiotech: false });
    enableAutopilot(noTech);
    const noTechRes = stepAutonomousBiotechMechs(noTech);
    check(
      !noTechRes.acted && noTechRes.reason === 'missing_tech',
      `Missing biotech_gestation tech strictly blocks mech gestation (${String(noTechRes.reason)})`
    );

    // 3B. Unpowered grid strictly blocks gestation
    const unpowered = makeWave39Colony(390406, {
      day: 14,
      powered: false,
      withBiotech: true,
    });
    enableAutopilot(unpowered);
    const unpowRes = stepAutonomousBiotechMechs(unpowered);
    check(
      !unpowRes.acted && unpowRes.reason === 'unpowered',
      `Unpowered colony strictly blocks mech gestation (${String(unpowRes.reason)})`
    );

    // 3C. Resource shields (steel >= 45, component >= 4, wood >= 60 post-debit)
    const mState = makeWave39Colony(390407, {
      day: 15,
      powered: true,
      withBiotech: true,
      wood: 200,
      steel: AUTO_COLD_MECHS_STEEL_RESERVE + AUTO_BIOTECH_MECH_STEEL_COST - 1, // 99
      component: 20,
    });
    enableAutopilot(mState);
    const lowSteelM = stepAutonomousBiotechMechs(mState);
    check(
      !lowSteelM.acted &&
        lowSteelM.reason === 'resource_shield' &&
        mState.resources.steel === 99,
      'Steel reserve (>= 45 post-debit) blocks mech gestation with zero debit'
    );

    mState.resources.steel = 300;
    mState.resources.component = AUTO_COLD_MECHS_COMPONENT_RESERVE + AUTO_BIOTECH_MECH_COMPONENT_COST - 1; // 7
    const lowCompM = stepAutonomousBiotechMechs(mState);
    check(
      !lowCompM.acted &&
        lowCompM.reason === 'resource_shield' &&
        mState.resources.component === 7,
      'Component reserve (>= 4 post-debit) blocks mech gestation with zero debit'
    );

    mState.resources.component = 24;
    mState.resources.wood = AUTO_COLD_MECHS_WOOD_RESERVE - 1; // 59
    const lowWoodM = stepAutonomousBiotechMechs(mState);
    check(
      !lowWoodM.acted && lowWoodM.reason === 'resource_shield',
      'Wood reserve (>= 60) blocks mech gestation with zero debit'
    );

    // 3D. Strict progression agrihand -> lifter -> constructoid with exact real debits (-55 Steel, -4 Comp)
    mState.resources.wood = 200;
    mState.resources.steel = 300;
    mState.resources.component = 24;

    const g1 = stepAutonomousBiotechMechs(mState);
    check(
      g1.acted &&
        g1.kind === 'gestate_helper_mech' &&
        g1.mechKind === 'agrihand' &&
        g1.steelSpent === AUTO_BIOTECH_MECH_STEEL_COST &&
        g1.componentSpent === AUTO_BIOTECH_MECH_COMPONENT_COST &&
        mState.resources.steel === 245 &&
        mState.resources.component === 20,
      `Gestation #1 spawns Agrihand Helper Mech with exact -55 Steel & -4 Components (${JSON.stringify(g1)})`
    );

    // Cooldown blocks immediate 2nd gestation
    const gCd = stepAutonomousBiotechMechs(mState);
    check(!gCd.acted && gCd.reason === 'cooldown', 'Bounded biotech mech cooldown blocks immediate repeat');

    // Gestation #2: Lifter
    mState.gameTime += AUTO_BIOTECH_MECH_COOLDOWN_SEC + 1;
    const g2 = stepAutonomousBiotechMechs(mState);
    check(
      g2.acted &&
        g2.mechKind === 'lifter' &&
        mState.resources.steel === 190 &&
        mState.resources.component === 16,
      `Gestation #2 spawns Lifter Helper Mech with exact -55 Steel & -4 Components (${JSON.stringify(g2)})`
    );

    // Gestation #3: Constructoid
    mState.gameTime += AUTO_BIOTECH_MECH_COOLDOWN_SEC + 1;
    const g3 = stepAutonomousBiotechMechs(mState);
    check(
      g3.acted &&
        g3.mechKind === 'constructoid' &&
        mState.resources.steel === 135 &&
        mState.resources.component === 12,
      `Gestation #3 spawns Constructoid Helper Mech with exact -55 Steel & -4 Components (${JSON.stringify(g3)})`
    );

    // Cap of 3 enforced strictly
    mState.gameTime += AUTO_BIOTECH_MECH_COOLDOWN_SEC + 1;
    const g4 = stepAutonomousBiotechMechs(mState);
    const mechs = getAutoBiotechHelperMechs(mState);
    check(
      !g4.acted &&
        g4.reason === 'mech_cap_reached' &&
        mechs.length === AUTO_BIOTECH_MECH_CAP &&
        mechs.map((m) => m.kind).join(',') === 'agrihand,lifter,constructoid' &&
        mState.resources.steel === 135 &&
        mState.resources.component === 12,
      `Helper Mech cap strictly enforced at ${AUTO_BIOTECH_MECH_CAP} (${mechs.map((m) => m.kind).join(',')})`
    );
  }

  // ==========================================================================
  // 4. End-to-End stepAutoIndustry Integration & releaseIndustry Cooldown Reset
  // ==========================================================================
  {
    const e2e = makeWave39Colony(390408, {
      day: 14,
      powered: true,
      withBiotech: true,
      wood: 260,
      steel: 320,
      component: 24,
    });
    const { coolerUid } = seedStructuresTempState(e2e, { withLowCooler: true, coolerFuel: 10 });
    enableAutopilot(e2e);
    releaseIndustry(e2e);

    stepAutoIndustry(e2e);

    const updatedCooler = getAutoStructuresTempState(e2e)?.placements.find(
      (p) => p.uid === coolerUid
    );
    check(
      updatedCooler?.fuelWood === PASSIVE_COOLER_FUEL_WOOD,
      'stepAutoIndustry end-to-end wiring refuels low passive_cooler on Day 14'
    );
    check(
      getAutoBiotechHelperMechs(e2e).length === 1 &&
        getAutoBiotechHelperMechs(e2e)[0].kind === 'agrihand',
      'stepAutoIndustry end-to-end wiring gestates Agrihand Helper Mech on Day 14'
    );
  }

  // ==========================================================================
  // 5. Static Hygiene: Direct Imports Only (Zero liveRuntimeBridge, Zero Math.random)
  // ==========================================================================
  {
    const autoIndSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/autoIndustry.ts'),
      'utf8'
    );
    check(
      !autoIndSrc.includes('liveRuntimeBridge'),
      'src/game/autoIndustry.ts has ZERO liveRuntimeBridge imports'
    );
    check(
      autoIndSrc.includes("./systems/rimworldStructuresTemp") &&
        autoIndSrc.includes("./systems/deepTechTree"),
      'src/game/autoIndustry.ts imports directly from ./systems/rimworldStructuresTemp and ./systems/deepTechTree'
    );
    check(
      !/Math\.random\s*\(/.test(autoIndSrc),
      'Zero Math.random() calls in src/game/autoIndustry.ts'
    );
  }

  return {
    passed: true,
    assertions,
    summary:
      'Wave 39 Track 4 Autopilot Structures/Cold-Chain & Biotech Helper Mechs: Day 10+ gated with >=45 Steel / >=60 Wood / >=4 Component / weaponQueue shields (Day 1-9, Suite 61, Suite 110 clean), real-debit passive_cooler refueling, linked end_table/dresser bedroom comfort & powered autodoor upgrades (cap 2), and agrihand->lifter->constructoid Biotech Helper Mech gestation (cap 3, -55 Steel / -4 Components each, zero freebies, zero liveRuntimeBridge imports)',
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave39AutoColdMechs')) {
  runWave39AutoColdMechsTests().then((res) => {
    console.log(`PASS [wave39AutoColdMechs]: ${res.assertions} assertions — ${res.summary}`);
  });
}
