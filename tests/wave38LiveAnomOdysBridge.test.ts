import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  awakenLiveVoidMonolith,
  buildLiveContainmentCell,
  buildLiveDarkStudyBench,
  captureLiveAnomaly,
  getLiveAiMindStream,
  getLiveAnomalyOdysseyState,
  getLiveAnomalyOdysseySummary,
  installLiveCellAttachment,
  launchLiveGravshipExpedition,
  refuelLiveGravship,
  repairLiveGravshipHull,
  setLiveAnomalyOdysseyState,
  stepLiveRuntimeBridge,
  upgradeLiveGravshipModule,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import {
  ANOMALY_ENTITY_CATALOG,
  GRAVSHIP_MEALS_PER_CREW_PER_DAY,
  GRAVSHIP_MODULE_CATALOG,
  MONOLITH_LEVEL_SPECS,
  ODYSSEY_LANDMARK_CATALOG,
  calculateExpeditionTripDays,
  calculateGravshipFuelCost,
} from '../src/game/systems/anomalyOdysseyFrontier';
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

function makeWave38Colony(
  seed = 380101,
  day = 12,
  hour = 10,
  crewOverride?: ReturnType<typeof generateStartingCrew>
): GameState {
  const s = createInitialGameState(
    `Wave38AnomOdys-${seed}`,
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
  s.resources.stone = 300;
  s.resources.steel = 1200;
  s.resources.meal = 120;
  s.resources.raw_food = 100;
  s.resources.medicine = 40;
  s.resources.silver = 2500;
  s.resources.component = 40;
  s.resources.chemfuel = 450;
  const extRes = s.resources as unknown as Record<string, number>;
  extRes.plasteel = 150;
  extRes.bioferrite = 30;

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
    storedWh: 600,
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
    p.skills.shooting = Math.max(p.skills.shooting ?? 0, 8);
    p.skills.intellectual = Math.max(p.skills.intellectual ?? 0, 9);
  }
  if (s.pawns[0]) {
    s.mayorId = s.pawns[0].id;
    s.pawns[0].isMayor = true;
    s.pawns[0].skills.intellectual = 12;
  }

  s.research.unlocked.electricity = true;
  markGridDirty(s);
  return s;
}

export function runWave38LiveAnomOdysBridgeTests(): { assertions: number; detail: string } {
  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];
  let assertions = 0;

  const check = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave38LiveAnomOdysBridge FAIL: ${msg}`);
    }
  };

  try {
    // 1. Static source guard: 0 Math.random() in liveRuntimeBridge.ts & anomalyOdysseyFrontier.ts
    const bridgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
      'utf8'
    );
    const coreSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/systems/anomalyOdysseyFrontier.ts'),
      'utf8'
    );
    const stripComments = (src: string) =>
      src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    check(
      !stripComments(bridgeSrc).includes('Math.random('),
      'liveRuntimeBridge.ts must contain 0 Math.random() calls'
    );
    check(
      !stripComments(coreSrc).includes('Math.random('),
      'anomalyOdysseyFrontier.ts must contain 0 Math.random() calls'
    );

    // 2. Day 1-11 strictly untouched + pure read-only getLiveAnomalyOdysseyState
    const earlyCol = makeWave38Colony(380111, 11, 10);
    stepLiveRuntimeBridge(earlyCol, 1 / 30);
    const earlyAug = earlyCol as unknown as {
      livingExpansion?: { anomalyOdyssey?: unknown };
      wave38AnomalyOdyssey?: unknown;
    };
    check(
      earlyAug.livingExpansion?.anomalyOdyssey === undefined &&
        earlyAug.wave38AnomalyOdyssey === undefined,
      'Day 11 colony must NOT lazy-initialize livingExpansion.anomalyOdyssey'
    );
    const beforeReadJson = JSON.stringify(earlyCol);
    const readOnlyState = getLiveAnomalyOdysseyState(earlyCol);
    const readOnlySummary = getLiveAnomalyOdysseySummary(earlyCol);
    const afterReadJson = JSON.stringify(earlyCol);
    check(
      readOnlyState.monolith.level === 0 && readOnlySummary.monolithLevel === 0,
      'Pure read-only accessor must synthesize dormant Level 0 Monolith on Day 11'
    );
    check(
      beforeReadJson === afterReadJson && earlyAug.livingExpansion?.anomalyOdyssey === undefined,
      'getLiveAnomalyOdysseyState & getLiveAnomalyOdysseySummary must be 100% pure read-only'
    );

    // 3. Day 12+ lazy-initialization + plain-English Chronicle & Live AI Mind
    const col = makeWave38Colony(380202, 12, 10);
    stepLiveRuntimeBridge(col, 1 / 30);
    const colAug = col as unknown as {
      livingExpansion?: { anomalyOdyssey?: unknown };
      wave38AnomalyOdyssey?: unknown;
    };
    check(
      colAug.livingExpansion?.anomalyOdyssey !== undefined,
      'Day 12+ stepLiveRuntimeBridge must lazy-initialize livingExpansion.anomalyOdyssey'
    );
    const initMind = getLiveAiMindStream(col);
    check(
      initMind.thoughts.some((t) => t.actorId === 'anomaly_odyssey_steward'),
      'Day 12 lazy-init must record a Live AI Mind thought'
    );
    check(
      (col.campNews?.entries ?? []).some((e) => e.title.includes('Void Monolith')),
      'Day 12 lazy-init must announce plain-English Chronicle entry'
    );

    // 4. awakenLiveVoidMonolith: real resource debits & zero-freebie rejection
    const poorCol = makeWave38Colony(380203, 12, 10);
    poorCol.resources.stone = 0;
    poorCol.resources.steel = 0;
    poorCol.resources.silver = 0;
    const poorAwaken = awakenLiveVoidMonolith(poorCol);
    check(
      !poorAwaken.ok && getLiveAnomalyOdysseyState(poorCol).monolith.level === 0,
      'awakenLiveVoidMonolith must reject when colony lacks required stone/steel/silver'
    );

    const lv1Cost = MONOLITH_LEVEL_SPECS[1].upgradeCost;
    const stoneBefore = col.resources.stone;
    const steelBefore = col.resources.steel;
    const silverBefore = col.resources.silver;
    const awakenRes = awakenLiveVoidMonolith(col);
    check(
      awakenRes.ok && awakenRes.state.monolith.level === 1,
      `awakenLiveVoidMonolith must awaken Monolith to Level 1 (${awakenRes.reason ?? ''})`
    );
    check(
      col.resources.stone === stoneBefore - (lv1Cost.stone ?? 0) &&
        col.resources.steel === steelBefore - (lv1Cost.steel ?? 0) &&
        col.resources.silver === silverBefore - (lv1Cost.silver ?? 0),
      'awakenLiveVoidMonolith must debit exact stone/steel/silver from live s.resources'
    );

    // 5. Containment Cell + Harvester + Inhibitor + Capture + Daily Bioferrite & Dark Research
    const cellRes = buildLiveContainmentCell(col, { x: 10, y: 10 });
    check(cellRes.ok && Boolean(cellRes.cellUid), `buildLiveContainmentCell failed: ${cellRes.reason ?? ''}`);
    const cellUid = cellRes.cellUid!;

    const harvRes = installLiveCellAttachment(col, {
      cellUid,
      attachment: 'bioferrite_harvester',
    });
    const inhibRes = installLiveCellAttachment(col, {
      cellUid,
      attachment: 'electric_inhibitor',
    });
    const benchRes = buildLiveDarkStudyBench(col);
    check(
      harvRes.ok && inhibRes.ok && benchRes.ok,
      'Installing Bioferrite Harvester, Electric Inhibitor & Dark Study Bench must succeed with real debits'
    );

    const capCost = ANOMALY_ENTITY_CATALOG.sightstealer.captureCost;
    const steelPreCap = col.resources.steel;
    const medPreCap = col.resources.medicine;
    const capRes = captureLiveAnomaly(col, { cellUid, entityId: 'sightstealer' });
    check(capRes.ok, `captureLiveAnomaly failed: ${capRes.reason ?? ''}`);
    check(
      col.resources.steel === steelPreCap - (capCost.steel ?? 0) &&
        col.resources.medicine === medPreCap - (capCost.medicine ?? 0),
      'captureLiveAnomaly must debit exact steel and medicine from live s.resources'
    );

    const poweredSummary = getLiveAnomalyOdysseySummary(col);
    check(
      poweredSummary.occupiedCellCount === 1 &&
        poweredSummary.expectedBioferritePerDay > 0 &&
        poweredSummary.peakDailyEscapeRiskPct < 10,
      `Powered inhibited cell must have low escape risk (${poweredSummary.peakDailyEscapeRiskPct}%) and positive Bioferrite/day (${poweredSummary.expectedBioferritePerDay})`
    );

    // Step Day 12 -> Day 13 powered: verify real Bioferrite & Dark Research gains
    const extRes = col.resources as unknown as Record<string, number>;
    const bioBeforeTick = extRes.bioferrite ?? 0;
    const darkBeforeTick = getLiveAnomalyOdysseyState(col).monolith.darkResearch;
    col.day = 13;
    col.gameTime = 13 * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(col, 1 / 30);
    const stAfterD13 = getLiveAnomalyOdysseyState(col);
    check(
      (extRes.bioferrite ?? 0) > bioBeforeTick &&
        stAfterD13.monolith.totalBioferriteHarvested > 0,
      `Daily bridge tick must harvest Bioferrite into live s.resources (before=${bioBeforeTick}, after=${extRes.bioferrite ?? 0})`
    );
    check(
      stAfterD13.monolith.darkResearch > darkBeforeTick &&
        stAfterD13.monolith.totalStudiesCompleted >= 1,
      `Daily bridge tick must advance Dark Research from occupied Containment Cell (dr=${stAfterD13.monolith.darkResearch}, studies=${stAfterD13.monolith.totalStudiesCompleted})`
    );

    // 6. Blackout-sensitive Escape Risk spike verification
    const blackoutCol = makeWave38Colony(380303, 12, 10);
    awakenLiveVoidMonolith(blackoutCol);
    const bCell = buildLiveContainmentCell(blackoutCol, { x: 9, y: 9 });
    installLiveCellAttachment(blackoutCol, { cellUid: bCell.cellUid!, attachment: 'bioferrite_harvester' });
    captureLiveAnomaly(blackoutCol, { cellUid: bCell.cellUid!, entityId: 'sightstealer' });
    const riskPowered = getLiveAnomalyOdysseySummary(blackoutCol).peakDailyEscapeRiskPct;
    // Cut power grid completely
    const bcx = Math.floor(blackoutCol.width / 2);
    const bcy = Math.floor(blackoutCol.height / 2);
    blackoutCol.tiles[bcy][bcx + 1].structure = null;
    blackoutCol.tiles[bcy][bcx + 2].structure = null;
    markGridDirty(blackoutCol);
    const summaryBlackout = getLiveAnomalyOdysseySummary(blackoutCol);
    check(
      !summaryBlackout.gridPowered &&
        summaryBlackout.peakDailyEscapeRiskPct >= riskPowered + 32,
      `Blackout must spike daily escape risk by >=32% (powered=${riskPowered}%, blackout=${summaryBlackout.peakDailyEscapeRiskPct}%)`
    );
    blackoutCol.day = 13;
    blackoutCol.gameTime = 13 * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(blackoutCol, 1 / 30);
    check(
      (blackoutCol.campNews?.entries ?? []).some(
        (e) =>
          e.title.includes('Power-Loss Warning') || e.title.includes('Containment Breach')
      ),
      'Blackout daily tick must emit Power-Loss Warning or Containment Breach in Chronicle'
    );

    // 7. Gravship Module Upgrades + Zero-Freebie Expedition Launch + Returning Settlement
    const gravMods = ['gravcore', 'thrusters', 'chemfuel_tank', 'crew_cabins'] as const;
    for (const modId of gravMods) {
      const steelPre = col.resources.steel;
      const cost = GRAVSHIP_MODULE_CATALOG[modId].tiers[0].cost;
      const upRes = upgradeLiveGravshipModule(col, modId);
      check(upRes.ok, `upgradeLiveGravshipModule(${modId}) failed: ${upRes.reason ?? ''}`);
      check(
        col.resources.steel === steelPre - (cost.steel ?? 0),
        `upgradeLiveGravshipModule(${modId}) must debit exact steel (${cost.steel ?? 0})`
      );
    }
    const readySummary = getLiveAnomalyOdysseySummary(col);
    check(
      readySummary.gravshipSpecs.launchReady && readySummary.gravshipHull === 100,
      'Gravship must be launch-ready with 100 hull once all 4 Tier-1 modules are installed'
    );

    // Zero-freebie atomic rollback test: set meals to 0, attempt launch -> zero Chemfuel or medicine debited
    const savedMeals = col.resources.meal;
    const chemPreFail = col.resources.chemfuel ?? 0;
    const medPreFail = col.resources.medicine;
    col.resources.meal = 0;
    const failLaunch = launchLiveGravshipExpedition(col, { landmarkId: 'sunken_mech_vault' });
    check(
      !failLaunch.ok &&
        (col.resources.chemfuel ?? 0) === chemPreFail &&
        col.resources.medicine === medPreFail &&
        getLiveAnomalyOdysseyState(col).gravship.activeExpedition === null &&
        getLiveAnomalyOdysseyState(col).gravship.fuelChemfuel === 0,
      'Failed launchLiveGravshipExpedition must atomically roll back Chemfuel, meals, and medicine (zero freebies)'
    );
    col.resources.meal = savedMeals;

    // Real launch to sunken_mech_vault (18 tiles, 3 days, 2 crew)
    const chemPreLaunch = col.resources.chemfuel ?? 0;
    const mealPreLaunch = col.resources.meal;
    const medPreLaunch = col.resources.medicine;
    const expectedFuel = calculateGravshipFuelCost(
      ODYSSEY_LANDMARK_CATALOG.sunken_mech_vault.distanceTiles,
      1
    );
    const expectedTripDays = calculateExpeditionTripDays('sunken_mech_vault', 1);
    const expectedMeals = 2 * expectedTripDays * GRAVSHIP_MEALS_PER_CREW_PER_DAY;
    const expectedMed = 1;

    const launchRes = launchLiveGravshipExpedition(col, {
      landmarkId: 'sunken_mech_vault',
      crewCount: 2,
    });
    check(
      launchRes.ok && launchRes.returnDay === 13 + expectedTripDays,
      `launchLiveGravshipExpedition failed: ${launchRes.reason ?? ''}`
    );
    check(
      (col.resources.chemfuel ?? 0) === Math.round((chemPreLaunch - expectedFuel) * 100) / 100 &&
        col.resources.meal === mealPreLaunch - expectedMeals &&
        col.resources.medicine === medPreLaunch - expectedMed,
      `launchLiveGravshipExpedition must debit exact Chemfuel (${expectedFuel}), meals (${expectedMeals}), and medicine (${expectedMed})`
    );

    // Advance to returnDay (Day 16) -> verify expedition settles, credits landmark salvage & hull wear
    const plasteelPreReturn = extRes.plasteel ?? 0;
    const silverPreReturn = col.resources.silver;
    col.day = launchRes.returnDay!;
    col.gameTime = col.day * SECONDS_PER_DAY + (10 / 24) * SECONDS_PER_DAY;
    stepLiveRuntimeBridge(col, 1 / 30);

    const stAfterReturn = getLiveAnomalyOdysseyState(col);
    check(
      stAfterReturn.gravship.activeExpedition === null &&
        stAfterReturn.gravship.totalHopsCompleted === 1 &&
        stAfterReturn.gravship.hull < stAfterReturn.gravship.maxHull,
      `Returning Gravship expedition must settle on Day ${col.day} with hull wear (hull=${stAfterReturn.gravship.hull}/${stAfterReturn.gravship.maxHull}, hops=${stAfterReturn.gravship.totalHopsCompleted})`
    );
    check(
      (extRes.plasteel ?? 0) > plasteelPreReturn && col.resources.silver > silverPreReturn,
      `Settled Gravship expedition must credit real landmark salvage to s.resources (plasteel ${plasteelPreReturn}->${extRes.plasteel ?? 0}, silver ${silverPreReturn}->${col.resources.silver})`
    );
    check(
      (col.campNews?.entries ?? []).some((e) => e.title.includes('Gravship Returned')),
      'Returning Gravship expedition must emit plain-English Chronicle entry'
    );

    // Repair hull & manual refuel smoke check
    const repairRes = repairLiveGravshipHull(col);
    const refuelRes = refuelLiveGravship(col, 40);
    check(
      repairRes.ok &&
        refuelRes.ok &&
        getLiveAnomalyOdysseyState(col).gravship.hull === 100 &&
        getLiveAnomalyOdysseyState(col).gravship.fuelChemfuel === 40,
      'repairLiveGravshipHull and refuelLiveGravship must restore hull and load Chemfuel'
    );

    // 8. Compact persistence (< 3 KB), Day-61 Autopilot save (< 116 KB) & lossless reload
    const autoCol = makeWave38Colony(380610, 61, 12);
    createdSlotIds.push(autoCol.colonyId);
    startHandsFree(autoCol);
    activateAutopilot(autoCol);
    stepLiveRuntimeBridge(autoCol, 1 / 30);
    awakenLiveVoidMonolith(autoCol);
    const aCell = buildLiveContainmentCell(autoCol, { x: 11, y: 11 });
    installLiveCellAttachment(autoCol, { cellUid: aCell.cellUid!, attachment: 'bioferrite_harvester' });
    installLiveCellAttachment(autoCol, { cellUid: aCell.cellUid!, attachment: 'electric_inhibitor' });
    captureLiveAnomaly(autoCol, { cellUid: aCell.cellUid!, entityId: 'sightstealer' });
    for (const modId of gravMods) {
      upgradeLiveGravshipModule(autoCol, modId);
    }
    launchLiveGravshipExpedition(autoCol, { landmarkId: 'sunken_mech_vault', crewCount: 2 });
    stopAutopilot(autoCol);

    const autoAug = autoCol as unknown as {
      livingExpansion?: { anomalyOdyssey?: unknown };
    };
    const payloadBytes = new TextEncoder().encode(
      JSON.stringify(autoAug.livingExpansion?.anomalyOdyssey ?? {})
    ).length;
    check(
      payloadBytes > 0 && payloadBytes < 3072,
      `Compact livingExpansion.anomalyOdyssey payload must stay strictly < 3 KB (got ${payloadBytes} B)`
    );

    const saveRes = saveGame(autoCol);
    check(saveRes.ok, `Day 61 Autopilot saveGame must succeed (${saveRes.error ?? ''})`);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      (saveRes.bytes ?? 0) < 116 * 1024,
      `Full Day 61 Autopilot save with Live AnomalyOdyssey must stay strictly < 116 KB (got ${saveKb.toFixed(1)} KB)`
    );

    const reloaded = loadSaveSlot(autoCol.colonyId);
    check(reloaded !== null, 'loadSaveSlot must restore Day 61 Wave 38 colony');
    if (reloaded) {
      const rSt = getLiveAnomalyOdysseyState(reloaded);
      check(
        rSt.monolith.level === 1 &&
          rSt.cells.length === 1 &&
          rSt.cells[0].entityId === 'sightstealer' &&
          rSt.gravship.activeExpedition !== null &&
          rSt.gravship.modules.gravcore === 1,
        `Reloaded save must losslessly preserve Monolith Lv ${rSt.monolith.level}, cell entity ${rSt.cells[0]?.entityId}, and in-flight Gravship expedition`
      );
    }

    // 9. 30Hz === 60Hz Deterministic Parity crossing Day 12 -> Day 13
    const parityCrew = generateStartingCrew('crashlanded', false);
    const runParity = (hz: 30 | 60) => {
      const pCol = makeWave38Colony(380999, 12, 22, parityCrew);
      stepLiveRuntimeBridge(pCol, 1 / hz);
      awakenLiveVoidMonolith(pCol);
      const pCell = buildLiveContainmentCell(pCol, { x: 10, y: 10 });
      installLiveCellAttachment(pCol, { cellUid: pCell.cellUid!, attachment: 'bioferrite_harvester' });
      installLiveCellAttachment(pCol, { cellUid: pCell.cellUid!, attachment: 'electric_inhibitor' });
      captureLiveAnomaly(pCol, { cellUid: pCell.cellUid!, entityId: 'sightstealer' });
      for (const modId of gravMods) {
        upgradeLiveGravshipModule(pCol, modId);
      }
      launchLiveGravshipExpedition(pCol, { landmarkId: 'sunken_mech_vault', crewCount: 2 });
      // Set returnDay to 13 so the Day 12 -> Day 13 midnight rollover exercises both Containment & Gravship settlement
      const pSt = getLiveAnomalyOdysseyState(pCol);
      if (pSt.gravship.activeExpedition) {
        setLiveAnomalyOdysseyState(pCol, {
          ...pSt,
          gravship: {
            ...pSt.gravship,
            activeExpedition: {
              ...pSt.gravship.activeExpedition,
              returnDay: 13,
            },
          },
        });
      }

      const dt = 1 / hz;
      const totalSeconds = 20; // crosses 22:00 -> 02:00 next day (Day 12 -> Day 13)
      const ticks = totalSeconds * hz;
      for (let i = 0; i < ticks; i++) {
        stepSimulation(pCol, dt);
      }
      const pExt = pCol.resources as unknown as Record<string, number>;
      return {
        day: pCol.day,
        silver: pCol.resources.silver,
        steel: pCol.resources.steel,
        chemfuel: pCol.resources.chemfuel,
        bioferrite: pExt.bioferrite ?? 0,
        plasteel: pExt.plasteel ?? 0,
        st: getLiveAnomalyOdysseyState(pCol),
        summary: getLiveAnomalyOdysseySummary(pCol),
      };
    };

    const r30 = runParity(30);
    const r60 = runParity(60);
    check(
      r30.day === r60.day &&
        r30.day >= 13 &&
        r30.silver === r60.silver &&
        r30.steel === r60.steel &&
        r30.chemfuel === r60.chemfuel &&
        r30.bioferrite === r60.bioferrite &&
        r30.plasteel === r60.plasteel,
      `30Hz vs 60Hz core day/resources must match bit-for-bit (d=${r30.day}/${r60.day}, Ag=${r30.silver}/${r60.silver}, St=${r30.steel}/${r60.steel}, Cf=${r30.chemfuel}/${r60.chemfuel}, Bio=${r30.bioferrite}/${r60.bioferrite}, Pl=${r30.plasteel}/${r60.plasteel})`
    );
    check(
      r30.st.gravship.totalHopsCompleted === 1 &&
        JSON.stringify(r30.st) === JSON.stringify(r60.st) &&
        JSON.stringify(r30.summary) === JSON.stringify(r60.summary),
      '30Hz vs 60Hz Wave 38 Live AnomalyOdyssey states and summaries must match bit-for-bit'
    );

    return {
      assertions,
      detail: `Wave 38 live Anomaly & Odyssey Frontier bridge verified (Day 1-11 untouched, Day 12+ lazy-init, Monolith/Containment/Bioferrite/DarkResearch/Blackout-spike, Gravship upgrades/real Chemfuel+meal+medicine debits/salvage+hull-wear settlement, payload=${payloadBytes}B < 3KB, full Day-61 save=${saveKb.toFixed(1)}KB < 116KB, 30Hz===60Hz parity, 0 Math.random()).`,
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

if (process.argv[1]?.includes('wave38LiveAnomOdysBridge.test')) {
  const res = runWave38LiveAnomOdysBridgeTests();
  console.log(`PASS wave38LiveAnomOdysBridge (${res.assertions} assertions) — ${res.detail}`);
}
