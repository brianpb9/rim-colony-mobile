import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  buildLiveStructureTempItem,
  getLiveAiMindStream,
  getLiveColdChainFoodFactor,
  getLiveRoomComfortSummary,
  getLiveStructuresTempState,
  refuelLivePassiveCooler,
  setLiveStructuresTempState,
  stepLiveRuntimeBridge,
  toggleLiveVent,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import {
  AUTODOOR_BLACKOUT_OPEN_SPEED,
  AUTODOOR_POWERED_OPEN_SPEED,
  PASSIVE_COOLER_FUEL_WOOD,
  PASSIVE_COOLER_WOOD_PER_DAY,
  measureStructuresTempSaveBytes,
} from '../src/game/systems/rimworldStructuresTemp';
import type { GameState } from '../src/game/types';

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

function makeWave36Colony(seed = 360101, day = 8, hour = 10): GameState {
  const s = createInitialGameState(
    `Wave36StructTemp-${seed}`,
    'temperate',
    'summer',
    'crashlanded',
    generateStartingCrew('crashlanded', false),
    [],
    false,
    false,
    true,
    false,
    seed
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.day = day;
  s.hour = hour;
  s.season = 'summer';
  s.gameTime = day * SECONDS_PER_DAY + (hour / 24) * SECONDS_PER_DAY;
  s.speed = 1;
  s.nextEventAt = 1e9;
  s.weather = { type: 'clear', endsAt: 1e9 };
  s.groundItems = [];
  s.crashPods = [];
  s.projectiles = [];
  s.defense = undefined;
  s.pendingRaidNegotiation = null;
  s.pendingEvent = null;
  if (s.autonomy) s.autonomy.nextCheck = 1e9;

  s.resources.wood = 500;
  s.resources.stone = 200;
  s.resources.steel = 300;
  s.resources.meal = 60;
  s.resources.raw_food = 75;
  s.resources.medicine = 20;
  s.resources.silver = 1000;
  s.resources.component = 20;
  s.resources.chemfuel = 30;
  const extRes = s.resources as unknown as Record<string, number>;
  extRes.cloth = 120;
  extRes.gold = 80;

  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.zone = 'none';
      t.designation = 'none';
      t.structure = null;
      t.blueprint = null;
      t.fire = 0;
      t.filth = 0;
    }
  }

  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);

  s.tiles[cy][cx].structure = {
    type: 'research_bench',
    hp: STRUCTURES.research_bench.maxHp,
    maxHp: STRUCTURES.research_bench.maxHp,
  };
  s.tiles[cy][cx + 1].structure = {
    type: 'solar_panel',
    hp: STRUCTURES.solar_panel.maxHp,
    maxHp: STRUCTURES.solar_panel.maxHp,
  };
  s.tiles[cy][cx + 2].structure = {
    type: 'battery',
    hp: STRUCTURES.battery.maxHp,
    maxHp: STRUCTURES.battery.maxHp,
    storedWh: 300,
  };
  s.tiles[cy][cx - 1].structure = {
    type: 'cooler',
    hp: STRUCTURES.cooler.maxHp,
    maxHp: STRUCTURES.cooler.maxHp,
  };

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.x = cx + 0.5 + (i - 1) * 0.6;
    p.y = cy + 1.5;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.drafted = false;
    p.food = 90;
    p.rest = 88;
    p.joy = 72;
    p.social = 70;
    p.mood = 74;
    p.mentalBreakUntil = 0;
    p.illness = null;
    p.carrying = null;
    p.path = [];
    p.job = { type: 'idle', label: 'Idle' };
  }
  if (s.pawns[0]) {
    s.mayorId = s.pawns[0].id;
    s.pawns[0].isMayor = true;
  }

  markGridDirty(s);
  return s;
}

export function runWave36LiveStructTempBridgeTests(): { assertions: number; detail: string } {
  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];
  let assertions = 0;

  const check = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 36 Live Structures & Temp Bridge failure: ${msg}`);
    }
  };

  try {
    // 1. Static source check: zero Math.random() in rimworldStructuresTemp.ts & Wave 36 bridge section
    const coreSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/systems/rimworldStructuresTemp.ts'),
      'utf8'
    );
    check(
      !coreSrc.includes('Math.random('),
      'rimworldStructuresTemp.ts must contain 0 Math.random() calls'
    );

    const bridgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
      'utf8'
    );
    const w36Idx = bridgeSrc.indexOf('Wave 36 Track 1 Live Wiring');
    const w36End = bridgeSrc.indexOf('// Public Entry Points', w36Idx);
    check(
      w36Idx > 0 && w36End > w36Idx,
      'liveRuntimeBridge.ts must contain Wave 36 Track 1 Live Wiring section'
    );
    const w36Section = bridgeSrc.slice(w36Idx, w36End);
    check(
      !w36Section.includes('Math.random('),
      'Wave 36 Live Structures & Temp bridge section must contain 0 Math.random() calls'
    );

    // 2. Day 1-7 saves & runtime completely untouched (lazy-init strictly Day 8+)
    const earlyCol = makeWave36Colony(360100, 1, 8);
    for (let d = 1; d <= 7; d++) {
      earlyCol.day = d;
      earlyCol.hour = 10;
      earlyCol.gameTime = d * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(earlyCol, 1 / 30);
    }
    const earlyAug = earlyCol as unknown as {
      livingExpansion?: { structuresTemp?: unknown };
      wave36StructuresTemp?: unknown;
    };
    check(
      earlyAug.livingExpansion?.structuresTemp === undefined &&
        earlyAug.wave36StructuresTemp === undefined,
      'Day 1-7 must NOT initialize or persist StructuresTempState'
    );

    // Pure read-only accessors on Day 7 must NOT mutate GameState
    const earlyState = getLiveStructuresTempState(earlyCol);
    const earlyCold = getLiveColdChainFoodFactor(earlyCol);
    const earlyComfort = getLiveRoomComfortSummary(earlyCol);
    check(
      earlyState.rooms.length >= 3 && earlyCold.bestRoomId !== null && earlyComfort.headline.length > 10,
      'Read-only accessors must synthesize deterministic rooms, cold-chain, and comfort summaries'
    );
    check(
      earlyAug.livingExpansion?.structuresTemp === undefined &&
        earlyAug.wave36StructuresTemp === undefined,
      'Calling read-only wrappers on Day 1-7 must NOT mutate GameState'
    );

    // 3. Day 8+ automatic lazy initialization + Chronicle & Live AI Mind digest
    const col = makeWave36Colony(360101, 8, 10);
    stepLiveRuntimeBridge(col, 1 / 30);
    const colAug = col as unknown as {
      livingExpansion?: { structuresTemp?: { v?: number } };
      wave36StructuresTemp?: { v?: number };
    };
    check(
      colAug.livingExpansion?.structuresTemp?.v === 1 && colAug.wave36StructuresTemp?.v === 1,
      'Day 8 stepLiveRuntimeBridge must lazily persist compact livingExpansion.structuresTemp and mirror'
    );
    const st8 = getLiveStructuresTempState(col);
    check(
      st8.day === 8 && st8.rooms.length >= 3,
      `Day 8 StructuresTempState must initialize with >= 3 rooms (day=${st8.day}, rooms=${st8.rooms.length})`
    );
    const aiMind8 = getLiveAiMindStream(col);
    check(
      aiMind8.thoughts.some((t) => t.actorId === 'structures_temp_steward'),
      'Day 8 initialization must emit a Live AI Mind thought'
    );

    // Cold-chain freezer check with powered cooler on map (<= -4°C -> frozen, 0 spoilage)
    const cold8 = getLiveColdChainFoodFactor(col);
    check(
      cold8.status === 'frozen' &&
        cold8.spoilageMultiplier === 0 &&
        cold8.stopsSpoilageCompletely === true,
      `Powered freezer room must report frozen cold-chain (got status=${cold8.status}, temp=${cold8.tempC}, mult=${cold8.spoilageMultiplier})`
    );

    // 4. buildLiveStructureTempItem: real resource debits, tech gating, clearance & zero freebies
    const savedWood = col.resources.wood;
    col.resources.wood = 10;
    const failCooler = buildLiveStructureTempItem(col, 'passive_cooler', 4, 4, { roomId: 'barracks' });
    check(!failCooler.ok && failCooler.placed === null, 'Insufficient wood must reject passive_cooler build');
    check(col.resources.wood === 10, 'Rejected build must NOT debit any resources');
    col.resources.wood = savedWood;

    // Tech-gated item rejected without tech
    const steelBeforeFail = col.resources.steel;
    const failAutodoor = buildLiveStructureTempItem(col, 'autodoor', 2, 2);
    check(!failAutodoor.ok, 'Autodoor must be rejected when electricity tech is not unlocked');
    check(col.resources.steel === steelBeforeFail, 'Tech-rejected build must NOT debit steel');

    // Valid builds debit exact real resources
    const woodBeforeCooler = col.resources.wood;
    const coolerRes = buildLiveStructureTempItem(col, 'passive_cooler', 4, 4, { roomId: 'barracks' });
    check(
      coolerRes.ok && coolerRes.placed !== null && coolerRes.placed.fuelWood === PASSIVE_COOLER_FUEL_WOOD,
      `Valid passive_cooler build must succeed with full ${PASSIVE_COOLER_FUEL_WOOD} wood fuel`
    );
    check(
      col.resources.wood === woodBeforeCooler - PASSIVE_COOLER_FUEL_WOOD,
      `Building passive_cooler must debit exact ${PASSIVE_COOLER_FUEL_WOOD} wood (before=${woodBeforeCooler}, after=${col.resources.wood})`
    );

    const steelBeforeVent = col.resources.steel;
    const ventRes = buildLiveStructureTempItem(col, 'vent', 5, 4, {
      roomId: 'freezer',
      linkedRoomId: 'barracks',
    });
    check(
      ventRes.ok && ventRes.placed !== null && ventRes.placed.isOpen === true,
      'Building thermal vent must succeed and default to open'
    );
    check(
      col.resources.steel === steelBeforeVent - 30,
      'Building vent must debit exact 30 steel'
    );

    // Furniture comfort links: double_bed + dresser + end_table within 3 tiles
    const woodBeforeBeds = col.resources.wood;
    const bedRes = buildLiveStructureTempItem(col, 'double_bed', 10, 10, { roomId: 'barracks' });
    const dresserRes = buildLiveStructureTempItem(col, 'dresser', 12, 10, { roomId: 'barracks' });
    const endTableRes = buildLiveStructureTempItem(col, 'end_table', 10, 12, { roomId: 'barracks' });
    check(
      bedRes.ok && dresserRes.ok && endTableRes.ok,
      'Double Bed, Dresser, and End Table must build cleanly without overlap'
    );
    check(
      col.resources.wood === woodBeforeBeds - (85 + 50 + 30),
      'Furniture builds must debit exact wood (85 + 50 + 30 = 165)'
    );

    // Recreation: chess_table + billiards_table (with stonecutting tech unlocked)
    col.research.unlocked.stonecutting = true;
    col.research.unlocked.electricity = true;
    const chessRes = buildLiveStructureTempItem(col, 'chess_table', 20, 20, { roomId: 'rec_hall' });
    const overlapBilliards = buildLiveStructureTempItem(col, 'billiards_table', 19, 20, {
      roomId: 'rec_hall',
    });
    check(!overlapBilliards.ok, 'Billiards table overlapping chess table footprint must be rejected');

    const clothBefore = (col.resources as unknown as Record<string, number>).cloth;
    const billiardsRes = buildLiveStructureTempItem(col, 'billiards_table', 24, 20, {
      roomId: 'rec_hall',
    });
    check(billiardsRes.ok && chessRes.ok, 'Chess table and cleared 3x2 billiards table must build');
    check(
      (col.resources as unknown as Record<string, number>).cloth === clothBefore - 40,
      'Billiards table must debit exact 40 cloth from extended resources'
    );

    const autodoorRes = buildLiveStructureTempItem(col, 'autodoor', 15, 15);
    check(autodoorRes.ok, 'Autodoor must build once electricity is unlocked');

    // Verify Room Comfort & Recreation Summary (pure read-only)
    const comfortSummary = getLiveRoomComfortSummary(col);
    check(
      comfortSummary.totalBeds === 1 &&
        comfortSummary.averageComfort === 0.95 &&
        comfortSummary.chessTableCount === 1 &&
        comfortSummary.billiardsTableCount === 1 &&
        comfortSummary.recreationTypes.includes('cerebral') &&
        comfortSummary.recreationTypes.includes('dexterity'),
      `Room comfort summary must reflect linked bed comfort 0.95 and both recreation types (got avg=${comfortSummary.averageComfort}, rec=${comfortSummary.recreationTypes.join(',')})`
    );
    check(
      comfortSummary.autodoorCount === 1 &&
        comfortSummary.autodoorSpeedMultiplier === AUTODOOR_POWERED_OPEN_SPEED,
      `Powered autodoor must report ${AUTODOOR_POWERED_OPEN_SPEED}x open speed`
    );

    // 5. toggleLiveVent: close and reopen vent
    const ventUid = ventRes.placed!.uid;
    const closeVent = toggleLiveVent(col, ventUid);
    check(closeVent.ok && closeVent.isOpen === false, 'toggleLiveVent must close an open vent');
    const reopenVent = toggleLiveVent(col, ventUid);
    check(reopenVent.ok && reopenVent.isOpen === true, 'toggleLiveVent must reopen a closed vent');
    const badVent = toggleLiveVent(col, 'nonexistent_vent');
    check(!badVent.ok, 'toggleLiveVent must reject unknown vent uid');

    // 6. Daily passive_cooler wood fuel draw & refuelLivePassiveCooler
    const coolerUid = coolerRes.placed!.uid;
    col.day = 9;
    col.hour = 10;
    col.gameTime = 9 * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(col, 1 / 30);

    const stDay9 = getLiveStructuresTempState(col);
    const coolerDay9 = stDay9.placements.find((p) => p.uid === coolerUid)!;
    const expectedFuelDay9 = PASSIVE_COOLER_FUEL_WOOD - PASSIVE_COOLER_WOOD_PER_DAY;
    check(
      Math.abs(coolerDay9.fuelWood - expectedFuelDay9) < 0.25,
      `1 day of passive_cooler operation must burn ~${PASSIVE_COOLER_WOOD_PER_DAY} wood (expected ~${expectedFuelDay9}, got ${coolerDay9.fuelWood})`
    );

    // Advance 4 more days (Day 10 -> 13) so passive_cooler runs completely dry
    for (let d = 10; d <= 13; d++) {
      col.day = d;
      col.hour = 10;
      col.gameTime = d * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
      stepLiveRuntimeBridge(col, 1 / 30);
    }
    const stDay13 = getLiveStructuresTempState(col);
    const dryCooler = stDay13.placements.find((p) => p.uid === coolerUid)!;
    check(
      dryCooler.fuelWood === 0,
      `Passive cooler must exhaust fuel after 5 days (got ${dryCooler.fuelWood})`
    );
    check(
      getLiveColdChainFoodFactor(col).dryPassiveCoolerCount === 1,
      'Cold-chain factor must report 1 dry passive cooler'
    );

    // Refuel with 0 wood must fail (zero freebies)
    const woodBackup = col.resources.wood;
    col.resources.wood = 0;
    const failRefuel = refuelLivePassiveCooler(col, coolerUid);
    check(!failRefuel.ok && failRefuel.woodUsed === 0, 'Refuel with 0 wood must fail cleanly');
    col.resources.wood = woodBackup;

    // Valid refuel debits exact 50 wood and restores fuel to 50
    const woodBeforeRefuel = col.resources.wood;
    const refuelRes = refuelLivePassiveCooler(col, coolerUid);
    check(
      refuelRes.ok &&
        refuelRes.woodUsed === PASSIVE_COOLER_FUEL_WOOD &&
        refuelRes.cooler?.fuelWood === PASSIVE_COOLER_FUEL_WOOD,
      `Refueling dry passive cooler must use ${PASSIVE_COOLER_FUEL_WOOD} wood and restore full fuel`
    );
    check(
      col.resources.wood === woodBeforeRefuel - PASSIVE_COOLER_FUEL_WOOD,
      'Refuel must deduct exact wood from live s.resources.wood'
    );

    // Verify refrigerated cold-chain state (0..4°C -> 0.30 spoilage multiplier) and blackout autodoor speed
    const stMod = getLiveStructuresTempState(col);
    const chilledState = {
      ...stMod,
      rooms: stMod.rooms.map((r) => (r.id === 'freezer' ? { ...r, currentTempC: 2 } : r)),
    };
    setLiveStructuresTempState(col, chilledState);
    const chilledFactor = getLiveColdChainFoodFactor(col);
    check(
      chilledFactor.status === 'refrigerated' &&
        chilledFactor.spoilageMultiplier === 0.3 &&
        chilledFactor.spoilageReductionPct === 70,
      `2°C freezer must report refrigerated 70% slowdown (got status=${chilledFactor.status}, mult=${chilledFactor.spoilageMultiplier})`
    );

    // Simulate power blackout by removing solar panel & battery
    const cx = Math.floor(col.width / 2);
    const cy = Math.floor(col.height / 2);
    col.tiles[cy][cx + 1].structure = null;
    col.tiles[cy][cx + 2].structure = null;
    markGridDirty(col);
    const blackoutSummary = getLiveRoomComfortSummary(col);
    check(
      !blackoutSummary.gridPowered &&
        blackoutSummary.autodoorSpeedMultiplier === AUTODOOR_BLACKOUT_OPEN_SPEED,
      `Blackout autodoor must fall back to ${AUTODOOR_BLACKOUT_OPEN_SPEED}x speed`
    );

    // 7. Full Day-61 Autopilot Save/Reload strictly < 116 KB (< 120 KB cap) & lossless round-trip
    const autoCol = makeWave36Colony(360109, 61, 14);
    autoCol.colonyId = `wave36_struct_temp_save_${Date.now()}`;
    createdSlotIds.push(autoCol.colonyId);
    autoCol.research.unlocked.electricity = true;
    autoCol.research.unlocked.stonecutting = true;
    startHandsFree(autoCol);
    activateAutopilot(autoCol);

    stepLiveRuntimeBridge(autoCol, 1 / 30);
    const autoCooler = buildLiveStructureTempItem(autoCol, 'passive_cooler', 4, 4, {
      roomId: 'barracks',
    });
    const autoVent = buildLiveStructureTempItem(autoCol, 'vent', 5, 4, {
      roomId: 'freezer',
      linkedRoomId: 'barracks',
    });
    buildLiveStructureTempItem(autoCol, 'double_bed', 10, 10, { roomId: 'barracks' });
    buildLiveStructureTempItem(autoCol, 'dresser', 12, 10, { roomId: 'barracks' });
    buildLiveStructureTempItem(autoCol, 'chess_table', 20, 20, { roomId: 'rec_hall' });
    toggleLiveVent(autoCol, autoVent.placed!.uid, false);

    for (let i = 0; i < 20; i++) {
      stepSimulation(autoCol, 0.25);
    }
    stopAutopilot(autoCol);

    const structBytes = measureStructuresTempSaveBytes(getLiveStructuresTempState(autoCol));
    check(
      structBytes < 4096,
      `Compact StructuresTemp payload must stay strictly < 4 KB (got ${structBytes} B)`
    );

    const preSavePlacements = getLiveStructuresTempState(autoCol).placements.length;
    const saveRes = saveGame(autoCol);
    check(saveRes.ok, `Day 61 Autopilot saveGame must succeed (${saveRes.error ?? ''})`);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      (saveRes.bytes ?? 0) < 116 * 1024,
      `Full Day 61 Autopilot save with Live StructuresTemp must stay strictly < 116 KB (got ${saveKb.toFixed(1)} KB)`
    );

    const reloaded = loadSaveSlot(autoCol.colonyId);
    check(reloaded !== null, 'loadSaveSlot must restore Day 61 Wave 36 colony');
    if (reloaded) {
      const rSt = getLiveStructuresTempState(reloaded);
      const rVent = rSt.placements.find((p) => p.uid === autoVent.placed!.uid);
      const rCooler = rSt.placements.find((p) => p.uid === autoCooler.placed!.uid);
      check(
        rSt.placements.length === preSavePlacements && preSavePlacements >= 5 && rVent?.isOpen === false && rCooler !== undefined,
        `Reloaded save must losslessly preserve all ${preSavePlacements} placements (>= 5), vent closed state, and passive cooler (got ${rSt.placements.length} placements)`
      );
      const rComfort = getLiveRoomComfortSummary(reloaded);
      check(
        rComfort.totalBeds === 1 && rComfort.chessTableCount === 1,
        'Reloaded save must preserve room comfort and recreation summaries'
      );
    }

    // 8. 30Hz === 60Hz Deterministic Parity crossing Day 8 -> Day 9
    const runParity = (hz: 30 | 60) => {
      const pCol = makeWave36Colony(360999, 8, 22);
      stepLiveRuntimeBridge(pCol, 1 / hz);
      buildLiveStructureTempItem(pCol, 'passive_cooler', 4, 4, { roomId: 'barracks' });
      buildLiveStructureTempItem(pCol, 'vent', 5, 4, {
        roomId: 'freezer',
        linkedRoomId: 'barracks',
      });
      buildLiveStructureTempItem(pCol, 'double_bed', 10, 10, { roomId: 'barracks' });

      const dt = 1 / hz;
      const totalSeconds = 20; // crosses 22:00 -> 02:00 next day (Day 8 -> Day 9)
      const ticks = totalSeconds * hz;
      for (let i = 0; i < ticks; i++) {
        stepSimulation(pCol, dt);
      }
      return {
        day: pCol.day,
        wood: pCol.resources.wood,
        steel: pCol.resources.steel,
        st: getLiveStructuresTempState(pCol),
        cold: getLiveColdChainFoodFactor(pCol),
        comfort: getLiveRoomComfortSummary(pCol),
      };
    };

    const r30 = runParity(30);
    const r60 = runParity(60);
    check(
      r30.day === r60.day && r30.wood === r60.wood && r30.steel === r60.steel,
      '30Hz vs 60Hz core day/resources must match bit-for-bit'
    );
    check(
      JSON.stringify(r30.st) === JSON.stringify(r60.st) &&
        JSON.stringify(r30.cold) === JSON.stringify(r60.cold) &&
        JSON.stringify(r30.comfort) === JSON.stringify(r60.comfort),
      '30Hz vs 60Hz Wave 36 Live StructuresTemp states, cold-chain, and comfort must match bit-for-bit'
    );

    return {
      assertions,
      detail: `Wave 36 live Structures & Temp bridge verified (Day 1-7 untouched, Day 8+ lazy-init, real debits/zero freebies, passive cooler daily wood burn + refuel, vent toggle, cold-chain frozen/refrigerated, room comfort/recreation/autodoor blackout, payload=${structBytes}B, full Day-61 save=${saveKb.toFixed(1)}KB < 116KB, 30Hz===60Hz parity, 0 Math.random()).`,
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

if (process.argv[1]?.includes('wave36LiveStructTempBridge.test')) {
  const res = runWave36LiveStructTempBridgeTests();
  console.log(`PASS wave36LiveStructTempBridge (${res.assertions} assertions) — ${res.detail}`);
}
