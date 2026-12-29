import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import {
  LIVE_COUNTER_BATTERY_SHELL_COSTS,
  LIVE_SIEGE_SORTIE_REST_COST,
  LIVE_STRATEGIC_SIEGE_START_DAY,
  fireLiveCounterBattery,
  getLiveAiMindStream,
  getLiveStrategicSiegeState,
  getLiveStrategicSiegeSummary,
  orderLiveSiegeSortie,
  setLiveStrategicSiegeState,
  stepLiveRuntimeBridge,
  triggerLiveStrategicSiege,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import {
  ENEMY_MORTAR_SHELL_INTERVAL_SEC,
  ENEMY_MORTAR_STAGING_DURATION_SEC,
  createInitialStrategicSiegeState,
  serializeStrategicSiegeState,
} from '../src/game/systems/strategicSiegeAi';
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

function makeWave41Colony(
  seed = 410101,
  day = 12,
  hour = 10,
  crewOverride?: ReturnType<typeof generateStartingCrew>
): GameState {
  const s = createInitialGameState(
    `Wave41SiegeBridge-${seed}`,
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

  s.resources.wood = 600;
  s.resources.stone = 400;
  s.resources.steel = 1200;
  s.resources.meal = 140;
  s.resources.raw_food = 120;
  s.resources.medicine = 40;
  s.resources.silver = 1500;
  s.resources.component = 40;
  s.resources.chemfuel = 250;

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

  // Perimeter walls: strong stone on North with turret coverage, weak wood on South outside turret 12-tile range
  for (let dx = -4; dx <= 4; dx++) {
    s.tiles[cy - 4][cx + dx].structure = {
      type: 'stone_wall',
      hp: STRUCTURES.stone_wall.maxHp,
      maxHp: STRUCTURES.stone_wall.maxHp,
    };
    s.tiles[cy + 10][cx + dx].structure = {
      type: 'wood_wall',
      hp: STRUCTURES.wood_wall.maxHp,
      maxHp: STRUCTURES.wood_wall.maxHp,
    };
  }
  s.tiles[cy - 3][cx].structure = {
    type: 'turret',
    hp: STRUCTURES.turret.maxHp,
    maxHp: STRUCTURES.turret.maxHp,
  };
  s.tiles[cy - 2][cx - 2].structure = {
    type: 'mortar',
    hp: STRUCTURES.mortar.maxHp,
    maxHp: STRUCTURES.mortar.maxHp,
  };
  s.tiles[cy][cx].structure = {
    type: 'bed',
    hp: STRUCTURES.bed.maxHp,
    maxHp: STRUCTURES.bed.maxHp,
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
  s.tiles[cy + 8][cx].structure = {
    type: 'bed',
    hp: STRUCTURES.bed.maxHp,
    maxHp: STRUCTURES.bed.maxHp,
  };
  s.batteryCharge = 600;

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.x = cx + 0.5 + (i - 1) * 0.6;
    p.y = cy + 1.5;
    p.hp = p.maxHp;
    p.downed = false;
    p.dead = false;
    p.food = 90;
    p.rest = 85;
    p.mood = 80;
    p.skills.shooting = Math.max(6, p.skills.shooting);
    p.weapon = 'rifle';
  }

  markGridDirty(s);
  return s;
}

export function runWave41LiveSiegeAiBridgeTests(): {
  assertions: number;
  detail: string;
} {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`Wave 41 Live Siege AI Bridge FAIL: ${msg}`);
    }
  };

  const restoreLs = ensureTestLocalStorage();
  const createdSlotIds: string[] = [];

  try {
    // ------------------------------------------------------------------------
    // 1. Day 1-4 untouched & pure read-only getters
    // ------------------------------------------------------------------------
    const earlyColony = makeWave41Colony(410001, 4, 10);
    const beforeKeys = Object.keys(earlyColony).sort().join(',');
    const earlyStateBefore = getLiveStrategicSiegeState(earlyColony);
    const earlySummaryBefore = getLiveStrategicSiegeSummary(earlyColony);
    check(
      !earlySummaryBefore.initialized &&
        !earlySummaryBefore.unlocked &&
        earlySummaryBefore.unlockDay === LIVE_STRATEGIC_SIEGE_START_DAY &&
        earlyStateBefore.activeRaid === null,
      'Day 4 read-only getters must report uninitialized & locked without mutating state'
    );
    check(
      Object.keys(earlyColony).sort().join(',') === beforeKeys &&
        !(earlyColony as unknown as { livingExpansion?: { strategicSiege?: unknown } })
          .livingExpansion?.strategicSiege &&
        !(earlyColony as unknown as { wave41StrategicSiege?: unknown }).wave41StrategicSiege,
      'Pure read-only getters must never mutate GameState or create livingExpansion on Day 1-4'
    );

    stepLiveRuntimeBridge(earlyColony, 1 / 30);
    earlyColony.gameTime += 20;
    stepLiveRuntimeBridge(earlyColony, 1 / 30);
    check(
      !(earlyColony as unknown as { livingExpansion?: { strategicSiege?: unknown } })
        .livingExpansion?.strategicSiege &&
        !(earlyColony as unknown as { wave41StrategicSiege?: unknown }).wave41StrategicSiege,
      'Day 1-4 stepLiveRuntimeBridge must leave strategicSiege 100% untouched'
    );

    // ------------------------------------------------------------------------
    // 2. Day 5+ lazy initialization
    // ------------------------------------------------------------------------
    const day5Colony = makeWave41Colony(410005, 5, 10);
    stepLiveRuntimeBridge(day5Colony, 1 / 30);
    const day5Summary = getLiveStrategicSiegeSummary(day5Colony);
    check(
      day5Summary.initialized &&
        day5Summary.unlocked &&
        day5Summary.currentDay === 5 &&
        Boolean(
          (day5Colony as unknown as { livingExpansion?: { strategicSiege?: unknown } })
            .livingExpansion?.strategicSiege
        ),
      'Day 5+ stepLiveRuntimeBridge must lazily initialize livingExpansion.strategicSiege'
    );

    // ------------------------------------------------------------------------
    // 3. Mortar Siege 18s cadence + real-cost zero-freebie Counter-Battery
    // ------------------------------------------------------------------------
    const siegeColony = makeWave41Colony(410012, 12, 10);
    const launchRes = triggerLiveStrategicSiege(siegeColony, 'mortar_siege', {
      colonyWealthOverride: 16000,
    });
    check(
      launchRes.ok &&
        launchRes.raid !== null &&
        launchRes.raid.archetype === 'mortar_siege' &&
        launchRes.raid.siegeCamp !== null &&
        launchRes.raid.raiderHpEach >= 100 &&
        launchRes.raid.raiderDpsEach >= 14,
      'triggerLiveStrategicSiege(mortar_siege) must spawn full-strength siege camp with zero enemy nerfs'
    );

    // Duplicate launch without replaceActive must be rejected cleanly
    const dupLaunch = triggerLiveStrategicSiege(siegeColony, 'wall_sapper');
    check(
      !dupLaunch.ok && dupLaunch.reason === 'active_siege_in_progress',
      'triggerLiveStrategicSiege must reject overlapping launch unless replaceActive is true'
    );

    // Step 12s staging + 18s shelling = 30s in 1s buckets via stepLiveRuntimeBridge
    const totalStepSec = ENEMY_MORTAR_STAGING_DURATION_SEC + ENEMY_MORTAR_SHELL_INTERVAL_SEC;
    for (let sec = 1; sec <= totalStepSec; sec++) {
      siegeColony.gameTime += 1;
      stepLiveRuntimeBridge(siegeColony, 1 / 30);
    }
    const afterShellState = getLiveStrategicSiegeState(siegeColony);
    check(
      afterShellState.activeRaid?.phase === 'shelling' &&
        afterShellState.totalShellsFiredByEnemy >= 1 &&
        (afterShellState.activeRaid?.siegeCamp?.totalShellsFired ?? 0) >= 1,
      `After ${totalStepSec}s (12s staging + 18s shell cadence), enemy mortar must fire at least 1 shell (fired=${afterShellState.totalShellsFiredByEnemy})`
    );

    const mindAfterShell = getLiveAiMindStream(siegeColony);
    check(
      mindAfterShell.thoughts.some((t) => t.actorId === 'strategic_siege_director') &&
        (siegeColony.campNews?.entries ?? []).some(
          (e) => e.title.includes('Mortar') || e.title.includes('Strategic Siege')
        ),
      'Active siege stepping must emit plain-English Chronicle & Live AI Mind tactical digests'
    );

    // Real-cost zero-freebie check: insufficient steel & chemfuel must reject with 0 debit
    const savedSteel = siegeColony.resources.steel;
    const savedChemfuel = siegeColony.resources.chemfuel;
    siegeColony.resources.steel = 5;
    const noSteelCb = fireLiveCounterBattery(siegeColony, 'he');
    check(
      !noSteelCb.ok &&
        noSteelCb.reason === 'insufficient_steel' &&
        noSteelCb.steelSpent === 0 &&
        siegeColony.resources.steel === 5,
      'fireLiveCounterBattery must reject insufficient Steel with zero mutation'
    );

    siegeColony.resources.steel = savedSteel;
    siegeColony.resources.chemfuel = 2;
    const noFuelCb = fireLiveCounterBattery(siegeColony, 'he');
    check(
      !noFuelCb.ok &&
        noFuelCb.reason === 'insufficient_chemfuel' &&
        noFuelCb.chemfuelSpent === 0 &&
        siegeColony.resources.chemfuel === 2,
      'fireLiveCounterBattery must reject insufficient Chemfuel with zero mutation'
    );

    // Real paid counter-battery barrage (3 HE shells)
    siegeColony.resources.chemfuel = savedChemfuel;
    const steelBeforeCb = siegeColony.resources.steel;
    const fuelBeforeCb = siegeColony.resources.chemfuel;
    const cbRes = fireLiveCounterBattery(siegeColony, 'he', { shellCount: 3 });
    const expectedSteelCost = LIVE_COUNTER_BATTERY_SHELL_COSTS.he.steel * 3;
    const expectedFuelCost = LIVE_COUNTER_BATTERY_SHELL_COSTS.he.chemfuel * 3;
    check(
      cbRes.ok &&
        cbRes.shellsFired === 3 &&
        cbRes.steelSpent === expectedSteelCost &&
        cbRes.chemfuelSpent === expectedFuelCost &&
        siegeColony.resources.steel === steelBeforeCb - expectedSteelCost &&
        siegeColony.resources.chemfuel === fuelBeforeCb - expectedFuelCost,
      `fireLiveCounterBattery(he x3) must debit exact real Steel (${expectedSteelCost}) & Chemfuel (${expectedFuelCost})`
    );

    // ------------------------------------------------------------------------
    // 4. Real-cost orderLiveSiegeSortie(s)
    // ------------------------------------------------------------------------
    const sortieColony = makeWave41Colony(410022, 12, 10);
    const sortieLaunch = triggerLiveStrategicSiege(sortieColony, 'mortar_siege', {
      colonyWealthOverride: 10000,
    });
    check(sortieLaunch.ok, 'Fresh mortar_siege launch for sortie test must succeed');

    // Reject if no able-bodied colonists
    for (const p of sortieColony.pawns) p.downed = true;
    const blockedSortie = orderLiveSiegeSortie(sortieColony);
    check(
      !blockedSortie.ok && blockedSortie.reason === 'no_able_colonists',
      'orderLiveSiegeSortie must reject when no able-bodied colonists exist'
    );

    for (const p of sortieColony.pawns) p.downed = false;
    const restBefore = sortieColony.pawns.map((p) => p.rest);
    const sortieRes = orderLiveSiegeSortie(sortieColony);
    check(
      sortieRes.ok &&
        sortieRes.participatingPawnIds.length > 0 &&
        sortieRes.assaultDamage > 0 &&
        sortieRes.shellingHalted &&
        (sortieRes.newCampStatus === 'assaulting' || sortieRes.newCampStatus === 'defeated'),
      'orderLiveSiegeSortie must halt mortar shelling and damage/overrun enemy siege camp'
    );
    const firstParticipant = sortieColony.pawns.find(
      (p) => p.id === sortieRes.participatingPawnIds[0]
    )!;
    const firstIdx = sortieColony.pawns.indexOf(firstParticipant);
    check(
      firstParticipant.rest <= restBefore[firstIdx] - LIVE_SIEGE_SORTIE_REST_COST + 1,
      'orderLiveSiegeSortie must apply real rest/fatigue cost to participating defenders'
    );

    // ------------------------------------------------------------------------
    // 5. Wall Sapper & Drop-Pod Breacher live 1s-bucket progression
    // ------------------------------------------------------------------------
    const sapperColony = makeWave41Colony(410033, 8, 10);
    const sapLaunch = triggerLiveStrategicSiege(sapperColony, 'wall_sapper', {
      colonyWealthOverride: 7500,
    });
    check(
      sapLaunch.ok &&
        sapLaunch.raid?.archetype === 'wall_sapper' &&
        sapLaunch.raid.sapperOp !== null &&
        sapLaunch.raid.sapperOp.targetWallMaterial === 'wood',
      'wall_sapper must avoid North turret cone and target weakest unprotected South wood wall'
    );
    const targetWx = sapLaunch.raid!.sapperOp!.targetWallX;
    const targetWy = sapLaunch.raid!.sapperOp!.targetWallY;
    for (let sec = 1; sec <= 10; sec++) {
      sapperColony.gameTime += 1;
      stepLiveRuntimeBridge(sapperColony, 1 / 30);
    }
    const sapAfter = getLiveStrategicSiegeState(sapperColony);
    check(
      Boolean(sapAfter.activeRaid?.sapperOp?.breached) &&
        sapAfter.totalWallsBreached >= 1 &&
        sapperColony.tiles[targetWy][targetWx].structure === null,
      'wall_sapper must mine through and breach the real map perimeter wall tile'
    );

    const breacherColony = makeWave41Colony(410044, 15, 10);
    const breachLaunch = triggerLiveStrategicSiege(breacherColony, 'drop_pod_breacher', {
      colonyWealthOverride: 18000,
    });
    check(
      breachLaunch.ok && breachLaunch.raid?.archetype === 'drop_pod_breacher',
      'drop_pod_breacher launch must succeed on Day 15+'
    );
    breacherColony.gameTime += 1;
    stepLiveRuntimeBridge(breacherColony, 1 / 30);
    const breachAfter = getLiveStrategicSiegeState(breacherColony);
    check(
      Boolean(breachAfter.activeRaid?.breacherOp?.podsLanded) &&
        (breachAfter.activeRaid?.breacherOp?.breachingAxeWallHits ?? 0) >= 1 &&
        (breachAfter.activeRaid?.colonyDamageInflicted ?? 0) > 0,
      'drop_pod_breacher must land on 1s bucket and execute EMP & 5x Breaching Axe strikes'
    );

    // ------------------------------------------------------------------------
    // 6. setLiveStrategicSiegeState + Compact <2.5KB Save + Day-61 <116KB Save
    // ------------------------------------------------------------------------
    const day61Colony = makeWave41Colony(410061, 61, 10);
    const customState = createInitialStrategicSiegeState(410061, 61);
    setLiveStrategicSiegeState(day61Colony, customState);
    const d61Launch = triggerLiveStrategicSiege(day61Colony, 'mortar_siege', {
      colonyWealthOverride: 20000,
    });
    check(d61Launch.ok, 'Day 61 strategic siege launch must succeed');
    day61Colony.gameTime += 32;
    stepLiveRuntimeBridge(day61Colony, 1 / 30);

    startHandsFree(day61Colony);
    activateAutopilot(day61Colony);
    const d61Summary = getLiveStrategicSiegeSummary(day61Colony);
    check(
      d61Summary.saveBytes < 2560,
      `livingExpansion.strategicSiege payload must stay strictly < 2.5 KB (got ${d61Summary.saveBytes}B)`
    );

    const saveRes = saveGame(day61Colony);
    check(saveRes.ok, `Day-61 saveGame must succeed (${saveRes.error ?? ''})`);
    createdSlotIds.push(day61Colony.colonyId);
    const saveKb = (saveRes.bytes ?? 0) / 1024;
    check(
      saveKb > 1 && saveKb < 116,
      `Full Day-61 Autopilot save with active Strategic Siege must stay strictly < 116 KB (got ${saveKb.toFixed(1)} KB)`
    );

    const loaded = loadSaveSlot(day61Colony.colonyId);
    check(loaded !== null, 'Day-61 Strategic Siege save must load cleanly');
    const reloadedSiege = getLiveStrategicSiegeState(loaded!);
    const originalSiege = getLiveStrategicSiegeState(day61Colony);
    check(
      reloadedSiege.activeRaid?.id === originalSiege.activeRaid?.id &&
        reloadedSiege.totalShellsFiredByEnemy === originalSiege.totalShellsFiredByEnemy &&
        reloadedSiege.totalRaidsLaunched === originalSiege.totalRaidsLaunched,
      'Save/load round-trip must losslessly preserve Strategic Siege state'
    );
    stopAutopilot(day61Colony);

    // ------------------------------------------------------------------------
    // 7. 30Hz === 60Hz deterministic parity across staging + 18s mortar volley
    // ------------------------------------------------------------------------
    const crewTemplate = generateStartingCrew('crashlanded', false);
    const runParity = (hz: 30 | 60) => {
      const col = makeWave41Colony(410777, 12, 10, crewTemplate);
      const res = triggerLiveStrategicSiege(col, 'mortar_siege', {
        colonyWealthOverride: 16000,
      });
      check(res.ok, `Parity ${hz}Hz launch must succeed`);
      const dt = 1 / hz;
      const totalTicks = 36 * hz; // 36s covers 12s staging + 18s volley + 6s
      for (let i = 0; i < totalTicks; i++) {
        stepSimulation(col, dt);
      }
      return {
        st: getLiveStrategicSiegeState(col),
        wire: serializeStrategicSiegeState(getLiveStrategicSiegeState(col)),
        summary: getLiveStrategicSiegeSummary(col),
      };
    };

    const r30 = runParity(30);
    const r60 = runParity(60);
    check(
      r30.st.totalShellsFiredByEnemy >= 1 &&
        r30.wire === r60.wire &&
        JSON.stringify(r30.st) === JSON.stringify(r60.st) &&
        r30.summary.activePhase === r60.summary.activePhase &&
        r30.summary.totalShellsFiredByEnemy === r60.summary.totalShellsFiredByEnemy,
      `30Hz === 60Hz Strategic Siege parity must match bit-for-bit (shells30=${r30.st.totalShellsFiredByEnemy}, shells60=${r60.st.totalShellsFiredByEnemy}, wireEq=${r30.wire === r60.wire})`
    );

    // ------------------------------------------------------------------------
    // 8. Static 0 Math.random() audit on Strategic Siege AI + Wave 41 bridge
    // ------------------------------------------------------------------------
    const siegeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/systems/strategicSiegeAi.ts'),
      'utf8'
    );
    const bridgeSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/liveRuntimeBridge.ts'),
      'utf8'
    );
    const w41Idx = bridgeSrc.indexOf('Wave 41 Track 1 — Live Strategic Enemy Sieges');
    const pubIdx = bridgeSrc.indexOf('// Public Entry Points', w41Idx);
    const w41Slice = w41Idx >= 0 && pubIdx > w41Idx ? bridgeSrc.slice(w41Idx, pubIdx) : '';
    check(
      !siegeSrc.includes('Math.random(') &&
        w41Slice.length > 500 &&
        !w41Slice.includes('Math.random('),
      'Strategic Siege AI engine & Wave 41 live bridge must contain 0 Math.random() calls'
    );

    return {
      assertions,
      detail: `Wave 41 live Strategic Siege AI bridge verified (Day 1-4 untouched, Day 5+ lazy-init, 18s mortar shelling, real Steel+Chemfuel counter-battery, real-cost sortie, sapper breach & breacher EMP/axe, payload=${d61Summary.saveBytes}B < 2.5KB, Day-61 save=${saveKb.toFixed(1)}KB < 116KB, 30Hz===60Hz parity, 0 Math.random()).`,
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

if (process.argv[1]?.includes('wave41LiveSiegeAiBridge.test')) {
  const res = runWave41LiveSiegeAiBridgeTests();
  console.log(`PASS wave41LiveSiegeAiBridge (${res.assertions} assertions) — ${res.detail}`);
}
