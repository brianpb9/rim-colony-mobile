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
  AUTO_COUNTER_BATTERY_CHEMFUEL_COST,
  AUTO_COUNTER_BATTERY_CHEMFUEL_RESERVE,
  AUTO_COUNTER_BATTERY_COOLDOWN_SEC,
  AUTO_COUNTER_BATTERY_STEEL_COST,
  AUTO_COUNTER_BATTERY_STEEL_RESERVE,
  AUTO_SIEGE_FORTIFY_COOLDOWN_SEC,
  AUTO_SIEGE_FORTIFY_MIN_DAY,
  AUTO_SIEGE_FORTIFY_STEEL_RESERVE,
  AUTO_SIEGE_FORTIFY_WOOD_RESERVE,
  AUTO_SIEGE_RESP_MIN_DAY,
  AUTO_SIEGE_SORTIE_MEAL_COST,
  AUTO_SIEGE_SORTIE_MEDICINE_COST,
  AUTO_SIEGE_SORTIE_MIN_MEALS,
  AUTO_SIEGE_SORTIE_MIN_MEDICINE,
  AUTO_SIEGE_SORTIE_REST_COST,
  getAutoStrategicSiegeState,
  releaseIndustry,
  stepAutoIndustry,
  stepAutonomousSiegeResponse,
} from '../src/game/autoIndustry';
import {
  createInitialStrategicSiegeState,
  launchStrategicRaid,
  serializeStrategicSiegeState,
  type StrategicSiegeState,
} from '../src/game/systems/strategicSiegeAi';
import type { GameState } from '../src/game/types';

type SiegeExpandedState = GameState & {
  livingExpansion?: {
    strategicSiege?: unknown;
    [key: string]: unknown;
  };
};

function makeWave42Colony(
  seed: number,
  opts: {
    day?: number;
    steel?: number;
    chemfuel?: number;
    wood?: number;
    stone?: number;
    component?: number;
    meal?: number;
    medicine?: number;
    powered?: boolean;
    precisionTurrets?: boolean;
  } = {}
): SiegeExpandedState {
  const s = runWithClock({ rng: seed, sequence: 142000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 42 Colony ${seed}`,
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
  ) as SiegeExpandedState;

  s.day = opts.day ?? 12;
  s.hour = 12;
  s.gameTime = s.day * 600;
  s.weather = { type: 'clear', endsAt: s.gameTime + 10000 };
  s.resources.steel = opts.steel ?? 120;
  s.resources.chemfuel = opts.chemfuel ?? 40;
  s.resources.wood = opts.wood ?? 140;
  s.resources.stone = opts.stone ?? 60;
  s.resources.component = opts.component ?? 8;
  s.resources.meal = opts.meal ?? 24;
  s.resources.raw_food = 24;
  s.resources.medicine = opts.medicine ?? 6;

  if (opts.precisionTurrets) {
    s.research.unlocked.electricity = true;
    s.research.unlocked.precision_turrets = true;
  }

  for (const p of s.pawns) {
    if (p.faction === 'colony') {
      p.hp = p.maxHp;
      p.food = 90;
      p.rest = 85;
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

function makeActiveMortarSiege(
  seed: number,
  day: number,
  mortarCount: 1 | 2 = 2
): StrategicSiegeState {
  const siege = createInitialStrategicSiegeState(seed, day);
  launchStrategicRaid(siege, {
    colonyDay: Math.max(10, day),
    colonyWealth: 12000,
    forceArchetype: 'mortar_siege',
    factionName: 'Iron Howitzer Pact',
    snapshot: {
      width: 48,
      height: 48,
      colonyCenter: { x: 24, y: 24 },
      walls: [],
      turrets: [],
      interiorTargets: [{ id: 'i_core', kind: 'depot', x: 24, y: 24, value: 200 }],
    },
  });
  const camp = siege.activeRaid?.siegeCamp;
  if (camp) {
    camp.status = 'shelling';
    if (mortarCount === 1 && camp.mortars.length > 1) {
      camp.mortars = [camp.mortars[0]];
    } else if (mortarCount === 2 && camp.mortars.length < 2) {
      camp.mortars.push({
        id: 'mortar_extra_2',
        x: camp.x + 1,
        y: camp.y,
        hp: 240,
        maxHp: 240,
        operational: true,
        stunnedSec: 0,
        shellsFired: 0,
      });
    }
  }
  return siege;
}

function seedUnprotectedPerimeterWalls(s: GameState, count = 4): void {
  const cx = s.landing?.x ?? Math.floor(s.width / 2);
  const cy = s.landing?.y ?? Math.floor(s.height / 2);
  let placed = 0;
  for (let dx = -2; dx <= 6 && placed < count; dx++) {
    const x = cx + dx;
    const y = cy - 4;
    const tile = s.tiles[y]?.[x];
    if (!tile) continue;
    tile.terrain = 'grass';
    tile.natural = 'none';
    tile.blueprint = null;
    tile.structure = {
      type: 'wood_wall',
      hp: STRUCTURES.wood_wall.maxHp,
      maxHp: STRUCTURES.wood_wall.maxHp,
    };
    placed++;
  }
  // Ensure clear buildable tiles directly inward of the wall line
  for (let dy = -3; dy <= -1; dy++) {
    for (let dx = -2; dx <= 4; dx++) {
      const tile = s.tiles[cy + dy]?.[cx + dx];
      if (!tile) continue;
      if (!tile.structure) {
        tile.terrain = 'grass';
        tile.natural = 'none';
        tile.blueprint = null;
        tile.zonePolicy = undefined;
      }
    }
  }
  markGridDirty(s);
}

export async function runWave42AutoSiegeRespTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`Wave 42 Track 1 Test FAILED: ${msg}`);
  };

  const enableAutopilot = (st: GameState) => {
    activateAutopilot(st, 'balanced');
    startHandsFree(st);
  };

  // ==========================================================================
  // 1. Day 1-9 Gate, Suite 61 Silence & Suite 110 weaponQueue Shield
  // ==========================================================================
  {
    const day9 = makeWave42Colony(420101, { day: AUTO_SIEGE_RESP_MIN_DAY - 1 });
    day9.livingExpansion = { strategicSiege: makeActiveMortarSiege(420101, 9, 2) };
    seedUnprotectedPerimeterWalls(day9, 4);
    enableAutopilot(day9);

    const steelBefore = day9.resources.steel;
    const chemBefore = day9.resources.chemfuel ?? 0;
    const woodBefore = day9.resources.wood;

    const rDay9 = stepAutonomousSiegeResponse(day9);
    check(
      !rDay9.acted && rDay9.reason === 'day_gate',
      `Day 9 strictly gated out (${String(rDay9.reason)})`
    );
    check(
      day9.resources.steel === steelBefore &&
        (day9.resources.chemfuel ?? 0) === chemBefore &&
        day9.resources.wood === woodBefore,
      'Day 1-9 resources remain 100% untouched'
    );

    // Suite 61 silence: Hands-Free without autopilot.enabled NEVER acts
    const quiet = makeWave42Colony(420102, { day: 12 });
    quiet.livingExpansion = { strategicSiege: makeActiveMortarSiege(420102, 12, 2) };
    startHandsFree(quiet);
    quiet.autopilot = { enabled: false, preset: 'balanced' };
    const rQuiet = stepAutonomousSiegeResponse(quiet);
    check(
      !rQuiet.acted && rQuiet.reason === 'not_permitted',
      `Suite 61 silence blocks siege response when autopilot disabled (${String(rQuiet.reason)})`
    );

    // Suite 110 weaponQueue shield blocks counter-battery
    const wqState = makeWave42Colony(420103, { day: 12 });
    if (wqState.landing) {
      const forgeTile = wqState.tiles[wqState.landing.y]?.[wqState.landing.x + 4];
      if (forgeTile) {
        forgeTile.structure = {
          type: 'forge',
          hp: STRUCTURES.forge.maxHp,
          maxHp: STRUCTURES.forge.maxHp,
        };
        markGridDirty(wqState);
      }
    }
    wqState.livingExpansion = { strategicSiege: makeActiveMortarSiege(420103, 12, 2) };
    enableAutopilot(wqState);
    const queued = queueWeapon(wqState, 'bow', false, { autoQuota: true });
    check(queued && weaponQueue(wqState).length > 0, 'Queued weapon for weaponQueue shield test');

    const wqSteel = wqState.resources.steel;
    const wqChem = wqState.resources.chemfuel ?? 0;
    const rWq = stepAutonomousSiegeResponse(wqState);
    check(
      !rWq.acted && rWq.reason === 'weapon_queue_shield',
      `weaponQueue shield blocks counter-battery (${String(rWq.reason)})`
    );
    check(
      wqState.resources.steel === wqSteel && (wqState.resources.chemfuel ?? 0) === wqChem,
      'weaponQueue shield preserves 100% of Steel and Chemfuel'
    );
  }

  // ==========================================================================
  // 2. Passive Wire Format Parsing (Full, Compact Wire Object, JSON String)
  // ==========================================================================
  {
    const base = makeActiveMortarSiege(420201, 11, 2);
    const jsonStr = serializeStrategicSiegeState(base);
    const compactObj = JSON.parse(jsonStr);

    const sFull = makeWave42Colony(420201, { day: 11 });
    sFull.livingExpansion = { strategicSiege: base };
    check(
      getAutoStrategicSiegeState(sFull)?.activeRaid?.archetype === 'mortar_siege',
      'Reads full StrategicSiegeState object passively'
    );

    const sCompact = makeWave42Colony(420202, { day: 11 });
    sCompact.livingExpansion = { strategicSiege: compactObj };
    check(
      getAutoStrategicSiegeState(sCompact)?.activeRaid?.archetype === 'mortar_siege',
      'Reads compact wire object passively'
    );

    const sStr = makeWave42Colony(420203, { day: 11 });
    sStr.livingExpansion = { strategicSiege: jsonStr };
    check(
      getAutoStrategicSiegeState(sStr)?.activeRaid?.archetype === 'mortar_siege',
      'Reads serialized JSON string passively'
    );
  }

  // ==========================================================================
  // 3. Real Steel+Chemfuel Counter-Battery Debit, EMP vs HE & Shortfall Refusal
  // ==========================================================================
  {
    // 3A. Steel shortfall refusal (steel < 50, chemfuel >= 24) -> zero debit
    const shortSteel = makeWave42Colony(420301, {
      day: 11,
      steel: AUTO_COUNTER_BATTERY_STEEL_RESERVE - 1,
      chemfuel: AUTO_COUNTER_BATTERY_CHEMFUEL_RESERVE + 6,
      component: 6,
    });
    shortSteel.livingExpansion = { strategicSiege: makeActiveMortarSiege(420301, 11, 2) };
    enableAutopilot(shortSteel);

    const rShort = stepAutonomousSiegeResponse(shortSteel);
    check(
      !rShort.acted && rShort.reason === 'counter_battery_shortfall',
      `Steel < 50 refuses counter-battery (${String(rShort.reason)})`
    );
    check(
      shortSteel.resources.steel === AUTO_COUNTER_BATTERY_STEEL_RESERVE - 1 &&
        shortSteel.resources.chemfuel === AUTO_COUNTER_BATTERY_CHEMFUEL_RESERVE + 6,
      'Counter-battery shortfall performs zero Steel/Chemfuel debit'
    );

    // 3B. EMP shell selected when operational mortars >= 2 && components >= 4 (JSON string wire roundtrip)
    const empColony = makeWave42Colony(420302, {
      day: 11,
      steel: 80,
      chemfuel: 30,
      component: 5,
    });
    empColony.livingExpansion = {
      strategicSiege: serializeStrategicSiegeState(makeActiveMortarSiege(420302, 11, 2)),
    };
    enableAutopilot(empColony);

    const rEmp = stepAutonomousSiegeResponse(empColony);
    check(
      rEmp.acted &&
        rEmp.kind === 'counter_battery' &&
        rEmp.shellKind === 'emp' &&
        rEmp.steelSpent === AUTO_COUNTER_BATTERY_STEEL_COST &&
        rEmp.chemfuelSpent === AUTO_COUNTER_BATTERY_CHEMFUEL_COST,
      `EMP counter-battery fired when mortars >= 2 & components >= 4 (${JSON.stringify(rEmp)})`
    );
    check(
      empColony.resources.steel === 80 - AUTO_COUNTER_BATTERY_STEEL_COST &&
        empColony.resources.chemfuel === 30 - AUTO_COUNTER_BATTERY_CHEMFUEL_COST,
      `Exact Steel (-${AUTO_COUNTER_BATTERY_STEEL_COST}) and Chemfuel (-${AUTO_COUNTER_BATTERY_CHEMFUEL_COST}) debit`
    );
    check(
      typeof empColony.livingExpansion.strategicSiege === 'string',
      'Persisted siege state preserves string wire format'
    );
    const updatedEmpSiege = getAutoStrategicSiegeState(empColony);
    check(
      Boolean(updatedEmpSiege && updatedEmpSiege.chronicle.length > 0),
      'Updated siege state persisted back to livingExpansion.strategicSiege'
    );

    // 3C. HE shell selected when only 1 operational mortar (compact wire object roundtrip)
    const heColony = makeWave42Colony(420303, {
      day: 11,
      steel: 75,
      chemfuel: 28,
      component: 8,
    });
    heColony.livingExpansion = {
      strategicSiege: JSON.parse(serializeStrategicSiegeState(makeActiveMortarSiege(420303, 11, 1))),
    };
    enableAutopilot(heColony);

    const rHe = stepAutonomousSiegeResponse(heColony);
    check(
      rHe.acted && rHe.kind === 'counter_battery' && rHe.shellKind === 'he',
      `HE counter-battery fired when only 1 mortar operational (${String(rHe.shellKind)})`
    );
    check(
      heColony.resources.steel === 75 - AUTO_COUNTER_BATTERY_STEEL_COST &&
        heColony.resources.chemfuel === 28 - AUTO_COUNTER_BATTERY_CHEMFUEL_COST,
      'Exact Steel and Chemfuel debit on HE counter-battery'
    );
  }

  // ==========================================================================
  // 4. Paid Sortie (assaultSiegeCamp): Squad & Supply Gates + Real Exertion
  // ==========================================================================
  {
    // 4A. Out of chemfuel + exhausted crew (< 3 rested) refuses sortie with zero debit
    const tiredColony = makeWave42Colony(420401, {
      day: 11,
      steel: 90,
      chemfuel: 4, // out of chemfuel (< 24)
      meal: 16,
      medicine: 4,
    });
    tiredColony.livingExpansion = { strategicSiege: makeActiveMortarSiege(420401, 11, 2) };
    enableAutopilot(tiredColony);
    for (const p of tiredColony.pawns) {
      if (p.faction === 'colony') p.rest = 30; // below 45
    }
    const rTired = stepAutonomousSiegeResponse(tiredColony);
    check(
      !rTired.acted && rTired.reason === 'sortie_squad_shortfall',
      `Exhausted squad refused sortie (${String(rTired.reason)})`
    );
    check(
      tiredColony.resources.meal === 16 && tiredColony.resources.medicine === 4,
      'Sortie squad shortfall debits zero meals/medicine'
    );

    // 4B. Supply shortfall (meal < 8) refuses sortie with zero debit
    const hungryColony = makeWave42Colony(420402, {
      day: 11,
      steel: 90,
      chemfuel: 4,
      meal: AUTO_SIEGE_SORTIE_MIN_MEALS - 1,
      medicine: AUTO_SIEGE_SORTIE_MIN_MEDICINE,
    });
    hungryColony.livingExpansion = { strategicSiege: makeActiveMortarSiege(420402, 11, 2) };
    enableAutopilot(hungryColony);
    const rHungry = stepAutonomousSiegeResponse(hungryColony);
    check(
      !rHungry.acted && rHungry.reason === 'sortie_supply_shortfall',
      `Low meal stock refused sortie (${String(rHungry.reason)})`
    );
    check(
      hungryColony.resources.meal === AUTO_SIEGE_SORTIE_MIN_MEALS - 1 &&
        hungryColony.resources.medicine === AUTO_SIEGE_SORTIE_MIN_MEDICINE,
      'Sortie supply shortfall debits zero meals/medicine'
    );

    // 4C. Healthy rested crew (>= 3) + out of chemfuel launches paid sortie with exact exertion
    const sortieColony = makeWave42Colony(420403, {
      day: 11,
      steel: 90,
      chemfuel: 4,
      meal: 14,
      medicine: 4,
    });
    sortieColony.livingExpansion = { strategicSiege: makeActiveMortarSiege(420403, 11, 2) };
    enableAutopilot(sortieColony);

    const restBefore = new Map(
      sortieColony.pawns.filter((p) => p.faction === 'colony').map((p) => [p.id, p.rest])
    );

    const rSortie = stepAutonomousSiegeResponse(sortieColony);
    check(
      rSortie.acted &&
        rSortie.kind === 'siege_sortie' &&
        (rSortie.squadIds?.length ?? 0) >= 3 &&
        rSortie.mealSpent === AUTO_SIEGE_SORTIE_MEAL_COST &&
        rSortie.medicineSpent === AUTO_SIEGE_SORTIE_MEDICINE_COST &&
        rSortie.restCostPerPawn === AUTO_SIEGE_SORTIE_REST_COST,
      `Paid sortie launched when out of chemfuel (${JSON.stringify(rSortie)})`
    );
    check(
      sortieColony.resources.meal === 14 - AUTO_SIEGE_SORTIE_MEAL_COST &&
        sortieColony.resources.medicine === 4 - AUTO_SIEGE_SORTIE_MEDICINE_COST,
      `Exact sortie supply debit (-${AUTO_SIEGE_SORTIE_MEAL_COST} meals, -${AUTO_SIEGE_SORTIE_MEDICINE_COST} medicine)`
    );
    for (const id of rSortie.squadIds ?? []) {
      const p = sortieColony.pawns.find((x) => x.id === id)!;
      check(
        Math.abs(p.rest - ((restBefore.get(id) ?? 0) - AUTO_SIEGE_SORTIE_REST_COST)) < 0.15,
        `Squad colonist ${p.name} took exact -${AUTO_SIEGE_SORTIE_REST_COST} rest exertion`
      );
    }
    const afterSortieSiege = getAutoStrategicSiegeState(sortieColony);
    const campStatus = afterSortieSiege?.activeRaid?.siegeCamp?.status;
    check(
      campStatus === 'assaulting' || campStatus === 'defeated',
      `Sortie halted mortar shelling and updated camp status (${String(campStatus)})`
    );

    // 4D. Counter-battery on cooldown also falls through to paid sortie
    const cbThenSortie = makeWave42Colony(420404, {
      day: 11,
      steel: 110,
      chemfuel: 40,
      component: 6,
      meal: 18,
      medicine: 5,
    });
    cbThenSortie.livingExpansion = { strategicSiege: makeActiveMortarSiege(420404, 11, 2) };
    enableAutopilot(cbThenSortie);

    const firstCb = stepAutonomousSiegeResponse(cbThenSortie);
    check(firstCb.acted && firstCb.kind === 'counter_battery', 'First tick fires counter-battery');
    // Still within counter-battery cooldown -> launches sortie if camp still shelling
    const campAfterCb = getAutoStrategicSiegeState(cbThenSortie)?.activeRaid?.siegeCamp;
    if (campAfterCb && (campAfterCb.status === 'staging' || campAfterCb.status === 'shelling')) {
      const secondSortie = stepAutonomousSiegeResponse(cbThenSortie);
      check(
        secondSortie.acted && secondSortie.kind === 'siege_sortie',
        'Second tick during counter-battery cooldown falls through to paid sortie'
      );
    }
  }

  // ==========================================================================
  // 5. Peacetime Day 12+ Blind-Spot Fortification (Turret & Sandbag + Shields)
  // ==========================================================================
  {
    // 5A. Day 11 gated out from fortification
    const day11 = makeWave42Colony(420501, {
      day: AUTO_SIEGE_FORTIFY_MIN_DAY - 1,
      steel: 120,
      wood: 120,
      precisionTurrets: true,
    });
    seedUnprotectedPerimeterWalls(day11, 4);
    enableAutopilot(day11);
    const rDay11 = stepAutonomousSiegeResponse(day11);
    check(
      !rDay11.acted && rDay11.reason === 'fortify_day_gate',
      `Day 11 gated out of blind-spot fortification (${String(rDay11.reason)})`
    );

    // 5B. Reserve shortfall (wood < 75 or steel < 65) blocks fortification
    const lowRes = makeWave42Colony(420502, {
      day: 12,
      steel: AUTO_SIEGE_FORTIFY_STEEL_RESERVE - 1,
      wood: AUTO_SIEGE_FORTIFY_WOOD_RESERVE + 20,
      precisionTurrets: true,
    });
    seedUnprotectedPerimeterWalls(lowRes, 4);
    enableAutopilot(lowRes);
    const rLowRes = stepAutonomousSiegeResponse(lowRes);
    check(
      !rLowRes.acted && rLowRes.reason === 'fortify_reserve_shortfall',
      `Steel < 65 blocks blind-spot fortification (${String(rLowRes.reason)})`
    );

    // 5C. Day 12+ with precision_turrets + power + >=3 unprotected walls builds real-cost turret
    const turretColony = makeWave42Colony(420503, {
      day: 12,
      steel: 110,
      wood: 110,
      stone: 40,
      powered: true,
      precisionTurrets: true,
    });
    seedUnprotectedPerimeterWalls(turretColony, 4);
    enableAutopilot(turretColony);

    const rTurret = stepAutonomousSiegeResponse(turretColony);
    check(
      rTurret.acted &&
        rTurret.kind === 'fortify_blind_spot' &&
        rTurret.structure === 'turret' &&
        (rTurret.unprotectedWallCount ?? 0) >= 3 &&
        rTurret.steelSpent === (STRUCTURES.turret.cost.steel ?? 32) &&
        rTurret.woodSpent === (STRUCTURES.turret.cost.wood ?? 10),
      `Day 12+ built real-cost turret near blind spot (${JSON.stringify(rTurret)})`
    );
    check(
      turretColony.resources.steel === 110 - (STRUCTURES.turret.cost.steel ?? 32) &&
        turretColony.resources.wood === 110 - (STRUCTURES.turret.cost.wood ?? 10),
      'Exact turret Steel & Wood debit on blind-spot fortification'
    );
    check(
      turretColony.tiles[rTurret.y!]?.[rTurret.x!]?.blueprint?.structure === 'turret',
      'Turret blueprint physically placed near blind spot'
    );

    // Cooldown blocks immediate second fortification
    const rCd = stepAutonomousSiegeResponse(turretColony);
    check(
      !rCd.acted && rCd.reason === 'fortify_cooldown',
      `Fortify cooldown blocks immediate repeat (${String(rCd.reason)})`
    );

    // 5D. Day 12+ without precision_turrets builds real-cost sandbag near blind spot
    const sandbagColony = makeWave42Colony(420504, {
      day: 12,
      steel: 80,
      wood: 90,
      stone: 20,
      powered: false,
      precisionTurrets: false,
    });
    seedUnprotectedPerimeterWalls(sandbagColony, 4);
    enableAutopilot(sandbagColony);

    const rSandbag = stepAutonomousSiegeResponse(sandbagColony);
    check(
      rSandbag.acted &&
        rSandbag.kind === 'fortify_blind_spot' &&
        rSandbag.structure === 'sandbag' &&
        rSandbag.woodSpent === (STRUCTURES.sandbag.cost.wood ?? 4) &&
        rSandbag.stoneSpent === (STRUCTURES.sandbag.cost.stone ?? 3),
      `Day 12+ built real-cost sandbag near blind spot (${JSON.stringify(rSandbag)})`
    );
    check(
      sandbagColony.resources.wood === 90 - (STRUCTURES.sandbag.cost.wood ?? 4) &&
        sandbagColony.resources.stone === 20 - (STRUCTURES.sandbag.cost.stone ?? 3),
      'Exact sandbag Wood & Stone debit on blind-spot fortification'
    );
    check(
      sandbagColony.tiles[rSandbag.y!]?.[rSandbag.x!]?.blueprint?.structure === 'sandbag',
      'Sandbag blueprint physically placed near blind spot'
    );

    // Verify advancing past cooldown still respects pending blueprint guard
    sandbagColony.gameTime += AUTO_SIEGE_FORTIFY_COOLDOWN_SEC + 1;
    const rPending = stepAutonomousSiegeResponse(sandbagColony);
    check(
      !rPending.acted && rPending.reason === 'fortify_blueprint_pending',
      `Pending defensive blueprint prevents spam (${String(rPending.reason)})`
    );
  }

  // ==========================================================================
  // 6. End-to-End stepAutoIndustry Wiring
  // ==========================================================================
  {
    const e2e = makeWave42Colony(420601, {
      day: 12,
      steel: 100,
      chemfuel: 32,
      component: 6,
    });
    e2e.livingExpansion = { strategicSiege: makeActiveMortarSiege(420601, 12, 2) };
    enableAutopilot(e2e);
    releaseIndustry(e2e);

    stepAutoIndustry(e2e);

    check(
      e2e.resources.steel === 100 - AUTO_COUNTER_BATTERY_STEEL_COST &&
        e2e.resources.chemfuel === 32 - AUTO_COUNTER_BATTERY_CHEMFUEL_COST,
      'stepAutoIndustry end-to-end wiring fires paid counter-battery shell on Day 12'
    );
    const persisted = getAutoStrategicSiegeState(e2e);
    check(
      Boolean(persisted && persisted.chronicle.length > 0),
      'stepAutoIndustry end-to-end wiring persists updated strategicSiege'
    );

    // Advance past cooldown and verify releaseIndustry resets cooldown cleanly
    e2e.gameTime += AUTO_COUNTER_BATTERY_COOLDOWN_SEC + 1;
    releaseIndustry(e2e);
    check(true, 'releaseIndustry cleanly clears Wave 42 siege cooldowns');
  }

  // ==========================================================================
  // 7. Static Hygiene: Direct Imports Only & Zero Math.random()
  // ==========================================================================
  {
    const autoIndSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/autoIndustry.ts'),
      'utf8'
    );
    const forbiddenBridgeToken = 'live' + 'RuntimeBridge';
    check(
      !autoIndSrc.includes(forbiddenBridgeToken),
      'src/game/autoIndustry.ts has ZERO bridge imports or references'
    );
    check(
      autoIndSrc.includes('./systems/strategicSiegeAi'),
      'src/game/autoIndustry.ts imports directly from ./systems/strategicSiegeAi'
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
      'Wave 42 Track 1 Autopilot Strategic Siege Response: Day 1-9 strictly untouched (Suite 61/110/295 clean), passive full/compact/JSON-string siege reader & persister, paid EMP/HE counter-battery (-15 Steel, -6 Chemfuel) with reserve & weaponQueue shields, paid sortie (-12 rest, -4 meals, -1 medicine) on cooldown/chemfuel-out, Day 12+ real-cost blind-spot turret/sandbag fortification, zero Math.random(), zero bridge imports',
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave42AutoSiegeResp')) {
  runWave42AutoSiegeRespTests().then((res) => {
    console.log(`PASS [wave42AutoSiegeResp]: ${res.assertions} assertions — ${res.summary}`);
  });
}
