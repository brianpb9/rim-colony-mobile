import { invalidateColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState } from '../src/game/mapGen';
import type { BiomeType, GameState, StructureType } from '../src/game/types';
import {
  advancePrerequisiteSubJob,
  applyStartConstraintMatrixToState,
  auditClimateGridReadiness,
  buildStartConstraintMatrix,
  compareClimatePreservationStrategies,
  decodeChallengeCode,
  deserializeSettlementContinuity14,
  encodeChallengeCode,
  evaluateSubsequentPlanWithExperience,
  executeOutagePivot,
  executePracticeIdea,
  getDistantCityOverview,
  getSettlementContinuity14State,
  recordPostAttemptReview,
  recordPracticeExperience,
  recordSettlementExchange,
  registerDistantSettlement,
  registerSettlementFromActiveState,
  resetSettlementContinuity14State,
  resolveSettlementPromise,
  restoreGridAfterOutage,
  restoreSettlementContinuity14,
  serializeSettlementContinuity14,
  stepDistantSettlementsOnSharedCalendar,
  summarizeSettlementToLod,
  validateStartMatrixInput,
  visitSettlementAndRestoreDetail,
  type StartConstraintId,
} from '../src/game/world/settlementContinuity14';
import { advanceWorldDay, getWorldDay } from '../src/game/world/worldCalendar';

function makeColonyState(
  name = 'Frontier Alpha',
  biome: BiomeType = 'temperate',
  seed = 14094,
  colonistCount = 3
): GameState {
  invalidateColonyIndex();
  const origRandom = Math.random;
  let prng = (seed >>> 0) || 14094;
  Math.random = () => {
    prng = (prng + 0x6d2b79f5) | 0;
    let t = Math.imul(prng ^ (prng >>> 15), 1 | prng);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let s: GameState;
  try {
    s = createInitialGameState(
      name,
      biome,
      'classic',
      'crashlanded',
      undefined,
      [],
      false,
      false,
      true,
      false,
      seed
    );
  } finally {
    Math.random = origRandom;
  }

  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  const template = s.pawns[0];
  while (s.pawns.length < colonistCount) {
    const idx = s.pawns.length;
    s.pawns.push({
      ...structuredClone(template),
      id: `alpha_col_${idx + 1}`,
      name: `Alpha Settler ${idx + 1}`,
      x: 20 + idx,
      y: 20,
    });
  }
  s.pawns.length = colonistCount;
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.bleeding = 0;
    p.hp = p.maxHp;
    p.food = 88;
    p.rest = 88;
    p.mood = 76;
    p.x = 20 + i;
    p.y = 20;
    p.awayOnExpeditionId = null;
  }

  s.day = 3;
  s.hour = 12;
  s.season = 'spring';
  s.gameTime = 300;
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.batteryCharge = 0;
  s.shipLaunch.active = false;
  s.activeEdict = 'balanced';
  s.mayorId = s.pawns[0].id;
  s.pawns[0].isMayor = true;
  s.resources = {
    wood: 140,
    steel: 120,
    stone: 90,
    raw_food: 20,
    meal: 24,
    medicine: 8,
    silver: 180,
  };

  for (let y = 12; y <= 34; y++) {
    for (let x = 12; x <= 38; x++) {
      const tile = s.tiles[y]?.[x];
      if (!tile) continue;
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.structure = null;
      tile.blueprint = null;
      tile.fire = 0;
      tile.filth = 0;
    }
  }
  markGridDirty(s);
  resetSettlementContinuity14State(s);
  return s;
}

function placeStructure(s: GameState, x: number, y: number, type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>) {
  const def = STRUCTURES[type];
  s.tiles[y][x].structure = {
    type,
    hp: def.maxHp,
    maxHp: def.maxHp,
  };
  markGridDirty(s);
}

export function runSettlementContinuity14Tests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`SettlementContinuity14 test failed: ${msg}`);
    assertions += 1;
  };

  // ==========================================================================
  // 1. RF-094: Distant City Simulation LOD & Shared Calendar
  // ==========================================================================
  {
    const s = makeColonyState('Riverwatch', 'temperate', 14094, 3);
    placeStructure(s, 18, 18, 'wood_wall');
    placeStructure(s, 19, 18, 'bed');
    placeStructure(s, 20, 18, 'campfire');

    const regAlpha = registerSettlementFromActiveState(s, 'riverwatch');
    check(regAlpha.ok && regAlpha.record?.summary.lodMode === 'active_detailed', 'RF-094: registers active colony in active_detailed LOD');
    check(regAlpha.record?.summary.population === 3, 'RF-094: captures exact active population');

    const regBeta = registerDistantSettlement(s, {
      settlementId: 'frosthaven',
      name: 'Frosthaven',
      biome: 'tundra',
      mapSeed: 24094,
      policy: 'overtime',
      residents: [
        { id: 'fh_1', name: 'Maren', role: 'builder', skills: { construction: 9, intellectual: 7 }, isLeader: true, mood: 74 },
        { id: 'fh_2', name: 'Kael', role: 'cook', skills: { cooking: 8, mining: 5 }, mood: 70 },
        { id: 'fh_3', name: 'Tova', role: 'doctor', skills: { medical: 8 }, mood: 72 },
      ],
      structures: [
        { type: 'stone_wall', count: 16, totalHp: 5440 },
        { type: 'turret', count: 2, totalHp: 320 },
      ],
      stockpile: { wood: 80, steel: 40, stone: 60, raw_food: 15, meal: 18, medicine: 6, silver: 95 },
      morale: 72,
    });
    check(regBeta.ok && regBeta.record?.summary.lodMode === 'distant_summarized', 'RF-094: registers distant settlement in distant_summarized LOD');
    check(regBeta.record?.summary.activeLeaderName === 'Maren', 'RF-094: preserves distant active leader');
    check((regBeta.record?.summary.defenseRating ?? 0) > 50, 'RF-094: computes distant defense rating from structures & population');

    // Negative registration edge cases
    check(!registerDistantSettlement(s, {
      settlementId: 'frosthaven',
      name: 'Duplicate',
      biome: 'tundra',
      mapSeed: 1,
      residents: [{ id: 'x', name: 'X' }],
    }).ok, 'RF-094 negative: rejects duplicate settlementId');
    check(!registerDistantSettlement(s, {
      settlementId: 'empty_town',
      name: 'Empty',
      biome: 'desert',
      mapSeed: 2,
      residents: [],
    }).ok, 'RF-094 negative: rejects distant settlement with zero residents');
    check(!registerDistantSettlement(s, {
      settlementId: 'dup_res_town',
      name: 'DupRes',
      biome: 'desert',
      mapSeed: 3,
      residents: [{ id: 'r1', name: 'A' }, { id: 'r1', name: 'B' }],
    }).ok, 'RF-094 negative: rejects duplicate resident IDs on registration');

    // Advance shared world calendar & step distant LOD
    const startWorldDay = getWorldDay(s);
    advanceWorldDay(s, 4);
    const step1 = stepDistantSettlementsOnSharedCalendar(s);
    check(step1.worldDay === startWorldDay + 4, 'RF-094: shared calendar advances cleanly');
    check(step1.simulatedSettlementIds.includes('frosthaven') && !step1.simulatedSettlementIds.includes('riverwatch'),
      'RF-094: steps only distant_summarized settlements');
    check(step1.eventsGenerated >= 1, 'RF-094: generates deterministic off-screen settlement events');

    // Idempotency check on same World Day
    const stepRepeat = stepDistantSettlementsOnSharedCalendar(s);
    check(stepRepeat.simulatedSettlementIds.length === 0 && stepRepeat.eventsGenerated === 0,
      'RF-094: stepping twice on same World Day is strictly idempotent');

    // Real trade exchange with resource conservation
    const overviewPre = getDistantCityOverview(s);
    const alphaSteelBefore = overviewPre.summaries.find((x) => x.settlementId === 'riverwatch')!.stockpile.steel;
    const betaSteelBefore = overviewPre.summaries.find((x) => x.settlementId === 'frosthaven')!.stockpile.steel;

    const tradeOk = recordSettlementExchange(s, {
      kind: 'trade',
      fromSettlementId: 'riverwatch',
      toSettlementId: 'frosthaven',
      goods: { steel: 30, meal: 4 },
    });
    check(tradeOk.ok && tradeOk.entry.status === 'settled', 'RF-094: settles valid inter-settlement trade');
    const overviewPostTrade = getDistantCityOverview(s);
    const alphaSteelAfter = overviewPostTrade.summaries.find((x) => x.settlementId === 'riverwatch')!.stockpile.steel;
    const betaSteelAfter = overviewPostTrade.summaries.find((x) => x.settlementId === 'frosthaven')!.stockpile.steel;
    check(alphaSteelAfter === alphaSteelBefore - 30 && betaSteelAfter === betaSteelBefore + 30 && s.resources.steel === alphaSteelAfter,
      'RF-094: trade conserves exact stock across active GameState and distant settlement');

    // Negative trade & exchange checks
    const overTrade = recordSettlementExchange(s, {
      kind: 'trade',
      fromSettlementId: 'riverwatch',
      toSettlementId: 'frosthaven',
      goods: { steel: 9999 },
    });
    check(!overTrade.ok && overTrade.entry.status === 'rejected', 'RF-094 negative: rejects trade exceeding sender stockpile');
    check(!recordSettlementExchange(s, {
      kind: 'news',
      fromSettlementId: 'riverwatch',
      toSettlementId: 'riverwatch',
      newsHeadline: 'Self echo',
    }).ok, 'RF-094 negative: rejects self-exchange');
    check(!recordSettlementExchange(s, {
      kind: 'news',
      fromSettlementId: 'riverwatch',
      toSettlementId: 'frosthaven',
      newsHeadline: '   ',
    }).ok, 'RF-094 negative: rejects blank news headline');

    // Envoy, news, resident transfer & promise ledger
    const envoyRes = recordSettlementExchange(s, {
      kind: 'envoy',
      fromSettlementId: 'riverwatch',
      toSettlementId: 'frosthaven',
      newsHeadline: 'Winter trade corridor opened between Riverwatch and Frosthaven.',
    });
    check(envoyRes.ok, 'RF-094: records envoy exchange in shared ledger');

    const movedPawnId = s.pawns[2].id;
    const transferRes = recordSettlementExchange(s, {
      kind: 'resident_transfer',
      fromSettlementId: 'riverwatch',
      toSettlementId: 'frosthaven',
      residentId: movedPawnId,
    });
    check(transferRes.ok && transferRes.entry.residentId === movedPawnId, 'RF-094: transfers resident atomically between settlements');
    check(!s.pawns.some((p) => p.id === movedPawnId), 'RF-094: transferred resident removed from active settlement without duplication');

    // Negative: transferring same resident again from sender fails
    check(!recordSettlementExchange(s, {
      kind: 'resident_transfer',
      fromSettlementId: 'riverwatch',
      toSettlementId: 'frosthaven',
      residentId: movedPawnId,
    }).ok, 'RF-094 negative: cannot double-transfer already relocated resident');

    const promiseRes = recordSettlementExchange(s, {
      kind: 'promise',
      fromSettlementId: 'frosthaven',
      toSettlementId: 'riverwatch',
      promiseKind: 'aid',
      promiseDescription: 'Deliver winter medicine crates',
      promiseDueInDays: 2,
    });
    check(promiseRes.ok && !!promiseRes.promise, 'RF-094: records cross-settlement promise on shared calendar');

    const promiseKept = recordSettlementExchange(s, {
      kind: 'promise',
      fromSettlementId: 'riverwatch',
      toSettlementId: 'frosthaven',
      promiseKind: 'trade',
      promiseDescription: 'Send steel shipment',
      promiseDueInDays: 5,
    });
    check(promiseKept.ok && !!promiseKept.promise, 'RF-094: records second promise');
    const resolveOk = resolveSettlementPromise(s, promiseKept.promise!.id, 'kept');
    check(resolveOk.ok && resolveOk.promise?.status === 'kept', 'RF-094: resolves promise cleanly as kept');
    check(!resolveSettlementPromise(s, promiseKept.promise!.id, 'broken').ok, 'RF-094 negative: rejects re-resolving settled promise');

    // Advance past first promise deadline -> automatically breaks overdue promise on shared calendar
    advanceWorldDay(s, 3);
    const overdueStep = stepDistantSettlementsOnSharedCalendar(s);
    check(overdueStep.overduePromisesBroken === 1, 'RF-094: shared calendar detects and breaks overdue promise');

    // Visit Frosthaven -> restore full interactive detail cleanly without drift/duplication
    const visitBeta = visitSettlementAndRestoreDetail(s, 'frosthaven');
    check(visitBeta.ok && !visitBeta.driftDetected && visitBeta.duplicateResidentIds.length === 0,
      'RF-094: visit restores distant settlement with zero drift and zero duplicate residents');
    check(s.colonyName === 'Frosthaven' && s.biome === 'tundra' && s.activeEdict === 'overtime',
      'RF-094: active GameState reflects visited settlement identity, biome, and policy');
    check(s.pawns.filter((p) => p.faction === 'colony').length === 4,
      'RF-094: Frosthaven has 3 original residents + 1 transferred resident (4 total, exact conservation)');
    check(visitBeta.previousSummarized?.settlementId === 'riverwatch' && visitBeta.previousSummarized?.population === 2,
      'RF-094: previous active settlement cleanly summarized with 2 remaining residents');

    // Negative visit checks
    check(!visitSettlementAndRestoreDetail(s, 'frosthaven').ok, 'RF-094 negative: rejects visiting already-active settlement');
    check(!visitSettlementAndRestoreDetail(s, 'nonexistent_city').ok, 'RF-094 negative: rejects visiting unknown settlement');

    // Round-trip back to Riverwatch after another day -> verify zero drift & zero duplication
    advanceWorldDay(s, 2);
    const visitAlphaBack = visitSettlementAndRestoreDetail(s, 'riverwatch');
    check(visitAlphaBack.ok && !visitAlphaBack.driftDetected && visitAlphaBack.duplicateResidentIds.length === 0,
      'RF-094: returning to origin settlement restores exact detail without drift or duplication');
    check(s.colonyName === 'Riverwatch' && s.pawns.filter((p) => p.faction === 'colony').length === 2,
      'RF-094: origin settlement retains exact 2 residents (transferred resident not duplicated back)');
    check(summarizeSettlementToLod(s, 'unknown_id').ok === false, 'RF-094 negative: summarize rejects unknown settlement');
  }

  // ==========================================================================
  // 2. RF-132: Pre-Cooler Grid Audit, Outage Pivot & Fuel Comparison
  // ==========================================================================
  {
    const s = makeColonyState('GridAudit Camp', 'desert', 14132, 3);
    s.season = 'summer';
    s.hour = 14;
    s.weather = { type: 'heatwave', endsAt: 1e6 };
    s.research.unlocked.electricity = false;
    s.resources.meal = 20;
    s.resources.steel = 200;
    s.resources.wood = 120;
    s.resources.stone = 90;

    // Pre-cooler audit before Electricity unlocked -> blocked_missing_tech
    const auditNoTech = auditClimateGridReadiness(s, {
      targetStructure: 'cooler',
      count: 1,
      protectedMeals: 20,
      enclosedRoom: false,
      roomWalls: 'none',
    });
    check(auditNoTech.verdict === 'blocked_missing_tech' && !auditNoTech.electricityUnlocked,
      'RF-132: pre-cooler audit blocks when Electricity is not unlocked');
    check(auditNoTech.prerequisites.some((p) => p.includes('Enclose')),
      'RF-132: pre-cooler audit flags unenclosed room waste');

    // Unlock electricity with insufficient grid (1 solar, 0 batteries) -> expand_grid_first
    s.research.unlocked.electricity = true;
    placeStructure(s, 15, 15, 'solar_panel');
    placeStructure(s, 16, 15, 'stove');
    placeStructure(s, 17, 15, 'lamp');
    const auditUnderpowered = auditClimateGridReadiness(s, {
      targetStructure: 'cooler',
      count: 1,
      protectedMeals: 20,
      enclosedRoom: true,
      roomWalls: 'stone_wall',
    });
    check(auditUnderpowered.verdict === 'expand_grid_first' && !auditUnderpowered.nightStorageOk,
      'RF-132: pre-cooler audit flags insufficient battery storage for overnight coverage');
    check(auditUnderpowered.recommendedAdditionalBatteries >= 1 && auditUnderpowered.nightShortfallWh > 0,
      'RF-132: audit calculates exact additional batteries and night Wh shortfall');

    // Low steel forces use_passive_or_fuel_first verdict
    s.resources.steel = 10;
    const auditLowSteel = auditClimateGridReadiness(s, { targetStructure: 'cooler', count: 1, enclosedRoom: true });
    check(auditLowSteel.verdict === 'use_passive_or_fuel_first',
      'RF-132: audit recommends passive/fuel first when colony lacks steel for grid expansion');
    s.resources.steel = 200;

    // Expand grid adequately: 2 solar + 7 batteries (for 290W total * 11h = 3190 Wh)
    placeStructure(s, 15, 16, 'solar_panel');
    for (let i = 0; i < 6; i++) {
      placeStructure(s, 15 + i, 17, 'battery');
    }
    s.batteryCharge = 3400;
    const auditApproved = auditClimateGridReadiness(s, {
      targetStructure: 'cooler',
      count: 1,
      protectedMeals: 20,
      enclosedRoom: true,
      roomWalls: 'stone_wall',
    });
    check(auditApproved.verdict === 'approved' && auditApproved.daytimeSurplusOk && auditApproved.nightStorageOk && auditApproved.nightDischargeOk,
      'RF-132: pre-cooler audit approves once generation, discharge cap, and night Wh are sufficient');

    // Place cooler + research_bench + turret + extra lamp to test deterministic priority load shedding on partial outage
    placeStructure(s, 18, 15, 'cooler');
    placeStructure(s, 19, 15, 'research_bench');
    placeStructure(s, 20, 15, 'turret');

    // Healthy grid -> no outage pivot needed
    const healthyCheck = executeOutagePivot(s);
    check(healthyCheck.ok && !healthyCheck.outageDetected, 'RF-132: healthy grid does not trigger false outage pivot');

    // Simulate night partial capacity: 1 battery only (320W discharge) vs 520W total load (cooler 110 + turret 150 + stove 140 + lamp 40 + research 80 = 520W)
    for (let i = 1; i < 6; i++) s.tiles[17][15 + i].structure = null;
    markGridDirty(s);
    s.hour = 22;
    s.batteryCharge = 400;

    const partialPivot = executeOutagePivot(s);
    check(partialPivot.ok && partialPivot.outageDetected && !!partialPivot.plan,
      'RF-132: detects night overload and generates OutagePivotPlan');
    const plan = partialPivot.plan!;
    check(plan.linkedAuditId === auditApproved.id,
      'RF-132: outage pivot links back to the original pre-cooler grid audit proposal');
    check(plan.remainingDemandW <= plan.availableSupplyW,
      'RF-132: shed loads bring remaining demand within available supply');
    // In desert summer heatwave, cooler is Priority 1, turret Priority 2, stove Priority 3, lamp Priority 4, research_bench Priority 5
    check(plan.shedLoads[0]?.structureType === 'research_bench',
      'RF-132: sheds Priority 5 research_bench FIRST');
    check(plan.shedLoads[1]?.structureType === 'lamp',
      'RF-132: sheds Priority 4 lamp SECOND');
    check(plan.keptLoads.some((l) => l.structureType === 'cooler') && plan.keptLoads.some((l) => l.structureType === 'turret'),
      'RF-132: preserves Priority 1 critical heatwave cooler and Priority 2 defense turret');

    // Verify original audit record is now marked revisedByOutagePivotId
    const linkedAuditRecord = getSettlementContinuity14State(s).gridAudits.find((a) => a.id === auditApproved.id);
    check(linkedAuditRecord?.revisedByOutagePivotId === plan.id,
      'RF-132: original pre-cooler proposal is explicitly linked to the outage revision');

    // Solar flare full blackout -> sheds all loads, blocks premature restore, recommends flare-immune strategy
    s.weather = { type: 'solar_flare', endsAt: 1e6 };
    const flarePivot = executeOutagePivot(s);
    check(flarePivot.ok && flarePivot.outageDetected && flarePivot.plan!.availableSupplyW === 0 && flarePivot.plan!.remainingDemandW === 0,
      'RF-132: solar flare sheds all electric loads deterministically');
    check(flarePivot.plan!.fallbackActions.includes('move_meals_to_insulated_cellar') &&
      flarePivot.plan!.fallbackActions.includes('switch_cooking_to_campfire'),
      'RF-132: flare pivot adds concrete cellar and campfire fallback actions');

    // Negative: cannot restore while solar flare is active
    check(!restoreGridAfterOutage(s, flarePivot.plan!.id).ok,
      'RF-132 negative: refuses to restore electric grid while solar flare is active');
    check(!restoreGridAfterOutage(s, 'missing_pivot').ok,
      'RF-132 negative: refuses to restore unknown pivot ID');

    // Strategy comparison during flare -> battery_solar is NOT viable, passive/wood-fuel recommended
    const compFlare = compareClimatePreservationStrategies(s, { horizonDays: 4, mealsAtRisk: 24 });
    const electricDuringFlare = compFlare.strategies.find((x) => x.strategy === 'battery_solar')!;
    const passiveDuringFlare = compFlare.strategies.find((x) => x.strategy === 'passive_insulation')!;
    const woodDuringFlare = compFlare.strategies.find((x) => x.strategy === 'wood_fuel')!;
    check(compFlare.strategies.length === 3, 'RF-132: compares all 3 strategies (wood_fuel, battery_solar, passive_insulation)');
    check(!electricDuringFlare.viableNow && !electricDuringFlare.flareImmune,
      'RF-132: marks battery_solar non-viable and flare-vulnerable during solar flare');
    check(passiveDuringFlare.flareImmune && woodDuringFlare.flareImmune,
      'RF-132: passive_insulation and wood_fuel are flare-immune');
    check(compFlare.recommendedStrategy !== 'battery_solar',
      'RF-132: recommends non-electric resilient option during solar flare');
    check(compFlare.materialsSavedVsElectric.steelSavedByPassive > 0 && compFlare.materialsSavedVsElectric.woodSavedByPassiveVsFuel > 0,
      'RF-132: quantifies concrete steel saved vs battery-solar and wood saved vs wood-fuel');

    // Clear flare & restore daytime solar -> grid restoration succeeds cleanly
    s.weather = { type: 'heatwave', endsAt: 1e6 };
    s.hour = 12;
    s.batteryCharge = 500;
    const restored = restoreGridAfterOutage(s, flarePivot.plan!.id);
    check(restored.ok && restored.plan?.status === 'restored', 'RF-132: restores grid cleanly once power returns');
    check(!restoreGridAfterOutage(s, flarePivot.plan!.id).ok, 'RF-132 negative: rejects double restoration of same pivot');

    // Strategy comparison under clear heatwave with Electricity & steel
    const compClear = compareClimatePreservationStrategies(s, { horizonDays: 4, mealsAtRisk: 24 });
    const electricClear = compClear.strategies.find((x) => x.strategy === 'battery_solar')!;
    check(electricClear.viableNow && electricClear.spoilagePreventionPct === 100 && electricClear.dailyWoodBurn === 0,
      'RF-132: battery_solar is viable with 100% spoilage prevention and 0 wood burn under clear skies');
  }

  // ==========================================================================
  // 3. RF-266: Experience-Driven Idea & Prerequisite Loop
  // ==========================================================================
  {
    const s = makeColonyState('Practice Loop', 'temperate', 14266, 3);
    const builder = s.pawns[0];
    const cook = s.pawns[1];
    const reviewer = s.pawns[2];
    s.resources.stone = 5; // Insufficient for 30-stone quarry prerequisite

    // Negative validation checks
    check(!recordPracticeExperience(s, {
      actorId: 'ghost_pawn',
      domain: 'build',
      taskLabel: 'Build wall',
      outcome: 'failure',
      cause: 'lack_of_stone',
    }).ok, 'RF-266 negative: rejects unknown actor');
    check(!recordPracticeExperience(s, {
      actorId: builder.id,
      domain: 'build',
      taskLabel: '   ',
      outcome: 'failure',
      cause: 'lack_of_stone',
    }).ok, 'RF-266 negative: rejects blank taskLabel');
    check(!recordPracticeExperience(s, {
      actorId: builder.id,
      domain: 'build',
      taskLabel: 'Build wall',
      outcome: 'failure',
      cause: 'none',
    }).ok, 'RF-266 negative: rejects failure experience without concrete cause');

    // Record real build failure (lack of stone) -> surfaces quarry prep idea
    const exp1 = recordPracticeExperience(s, {
      actorId: builder.id,
      domain: 'build',
      taskLabel: 'Build defensive stone perimeter',
      outcome: 'failure',
      cause: 'lack_of_stone',
      contextMetrics: { missingStone: 25 },
    });
    check(exp1.ok && !!exp1.surfacedIdea, 'RF-266: lack_of_stone failure surfaces concrete follow-up idea');
    const stoneIdea = exp1.surfacedIdea!;
    check(stoneIdea.prerequisites.length === 1 && stoneIdea.prerequisites[0].kind === 'quarry_prep',
      'RF-266: lack_of_stone generates quarry_prep prerequisite sub-job');

    // Second failure for same (domain, cause) attaches to existing active idea without duplicating
    const exp1b = recordPracticeExperience(s, {
      actorId: builder.id,
      domain: 'build',
      taskLabel: 'Extend stone bastion',
      outcome: 'failure',
      cause: 'lack_of_stone',
    });
    check(exp1b.ok && exp1b.surfacedIdea?.id === stoneIdea.id && exp1b.surfacedIdea?.sourceExperienceIds.length === 2,
      'RF-266: deduplicates active ideas for same domain+cause while tracking all experience evidence');

    // Record real spoiled_food failure -> surfaces cellar/cooling prep
    const expFood = recordPracticeExperience(s, {
      actorId: cook.id,
      domain: 'cooking',
      taskLabel: 'Preserve summer stew batch',
      outcome: 'failure',
      cause: 'spoiled_food',
      contextMetrics: { spoiledMeals: 6 },
    });
    check(expFood.ok && expFood.surfacedIdea?.prerequisites[0]?.kind === 'cellar_cooling_prep',
      'RF-266: spoiled_food failure surfaces cellar_cooling_prep prerequisite');

    // Strict anti-shortcut checks
    check(!executePracticeIdea(s, stoneIdea.id).ok,
      'RF-266 anti-shortcut: cannot execute idea before prerequisites are completed');
    check(!advancePrerequisiteSubJob(s, stoneIdea.id, stoneIdea.prerequisites[0].id, 0).ok,
      'RF-266 anti-shortcut: rejects non-positive workDelta');

    // Completing work without required stone (5 < 30) blocks sub-job instead of conjuring free stone
    const blockedSub = advancePrerequisiteSubJob(s, stoneIdea.id, stoneIdea.prerequisites[0].id, 10);
    check(!blockedSub.ok && blockedSub.subJob?.status === 'blocked' && s.resources.stone === 5,
      'RF-266 anti-shortcut: blocks prerequisite when real colony stone is insufficient (no free resources)');

    // Cannot review unexecuted idea
    check(!recordPostAttemptReview(s, {
      ideaId: stoneIdea.id,
      reviewerId: reviewer.id,
      attemptOutcome: 'success',
      beforeMetric: 0,
      afterMetric: 1,
      lessonSummary: 'Premature review',
    }).ok, 'RF-266 negative: refuses post-attempt review before idea is executed');

    // Now supply genuine stone reserve and complete prerequisite -> execute -> review
    s.resources.stone = 35;
    const completedSub = advancePrerequisiteSubJob(s, stoneIdea.id, stoneIdea.prerequisites[0].id, 1);
    check(completedSub.ok && completedSub.subJob?.status === 'completed' && completedSub.idea?.status === 'ready_to_execute',
      'RF-266: prerequisite completes once work AND real stone reserve are satisfied');

    const executed = executePracticeIdea(s, stoneIdea.id);
    check(executed.ok && executed.idea?.status === 'executed', 'RF-266: executes idea once prerequisites complete');

    const reviewed = recordPostAttemptReview(s, {
      ideaId: stoneIdea.id,
      reviewerId: reviewer.id,
      attemptOutcome: 'success',
      beforeMetric: 0,
      afterMetric: 1,
      lessonSummary: 'Quarrying 30 stone upfront eliminated masonry stalls.',
    });
    check(reviewed.ok && reviewed.review?.verdict === 'adopted_into_plan' && reviewed.idea?.status === 'reviewed',
      'RF-266: positive post-attempt review adopts concrete planning adaptation');

    // Prove subsequent planning genuinely changes:
    // Case A: stone drops to 10 (< 30 guard) -> injects quarry prep ahead of stone masonry and defers blocked masonry
    s.resources.stone = 10;
    const planLowStone = evaluateSubsequentPlanWithExperience(s, [
      { id: 'task_masonry', domain: 'build', label: 'Build stone hall', baseScore: 60, causeTag: 'lack_of_stone' },
      { id: 'task_crops', domain: 'farming', label: 'Sow rice field', baseScore: 55 },
    ]);
    check(planLowStone[0].injectedPrerequisite && planLowStone[0].appliedReviewIds.includes(reviewed.review!.id),
      'RF-266: adopted review injects prerequisite quarry_prep ahead of masonry when stone is below threshold');
    const deferredMasonry = planLowStone.find((t) => t.id === 'task_masonry')!;
    check(!!deferredMasonry.blockedUntilPrerequisiteId && deferredMasonry.adjustedScore < deferredMasonry.baseScore,
      'RF-266: masonry task is genuinely deferred until prerequisite reserve is met');

    // Case B: stone is stocked (40 >= 30) -> masonry receives priority boost from review without blocking
    s.resources.stone = 40;
    const planHighStone = evaluateSubsequentPlanWithExperience(s, [
      { id: 'task_masonry', domain: 'build', label: 'Build stone hall', baseScore: 60, causeTag: 'lack_of_stone' },
      { id: 'task_crops', domain: 'farming', label: 'Sow rice field', baseScore: 65 },
    ]);
    check(planHighStone[0].id === 'task_masonry' && planHighStone[0].adjustedScore > 65 && !planHighStone[0].blockedUntilPrerequisiteId,
      'RF-266: with stone reserve met, adopted review boosts subsequent masonry planning priority');

    // Failed post-attempt review on food idea -> needs_revision & adds corrective sub-job (not blindly adopted)
    const foodIdea = expFood.surfacedIdea!;
    s.resources.stone = 25;
    check(advancePrerequisiteSubJob(s, foodIdea.id, foodIdea.prerequisites[0].id, 10).ok, 'RF-266: completes food cellar prereq');
    check(executePracticeIdea(s, foodIdea.id).ok, 'RF-266: executes food cellar idea');
    const failedReview = recordPostAttemptReview(s, {
      ideaId: foodIdea.id,
      reviewerId: reviewer.id,
      attemptOutcome: 'failure',
      beforeMetric: 6,
      afterMetric: 5,
      lessonSummary: 'Door was left propped open; needs follow-up airflow check.',
    });
    check(failedReview.ok && failedReview.review?.verdict === 'needs_revision' && failedReview.idea?.status === 'prerequisites_pending',
      'RF-266: failed post-attempt review sets needs_revision and re-opens prerequisite loop');
    check((failedReview.idea?.prerequisites.length ?? 0) === 2,
      'RF-266: failed review appends concrete follow-up corrective sub-job');

    // Repeated real successes (>= 2) surface workflow codification idea with real drill prerequisite
    const succ1 = recordPracticeExperience(s, {
      actorId: cook.id,
      domain: 'farming',
      taskLabel: 'Irrigated spring harvest #1',
      outcome: 'success',
    });
    check(succ1.ok && succ1.surfacedIdea === null, 'RF-266: single success does not spam workflow codification');
    const succ2 = recordPracticeExperience(s, {
      actorId: cook.id,
      domain: 'farming',
      taskLabel: 'Irrigated spring harvest #2',
      outcome: 'success',
    });
    check(succ2.ok && !!succ2.surfacedIdea && succ2.surfacedIdea.prerequisites[0]?.kind === 'practice_drill',
      'RF-266: repeated successes surface workflow standardization idea with real practice_drill prerequisite');
  }

  // ==========================================================================
  // 4. RF-310: Replayable Start Constraint Matrix & Portable Challenge Code
  // ==========================================================================
  {
    const baseInput = {
      biome: 'tundra' as const,
      mapSeed: 77414,
      crewArchetype: 'master_builders' as const,
      scenario: 'crashlanded' as const,
      directorId: 'kestrel' as const,
      constraints: ['strict_morale_oath', 'harsh_winter_start', 'sparse_steel', 'silent_comms'] as StartConstraintId[],
    };

    const builtA = buildStartConstraintMatrix(baseInput);
    const builtB = buildStartConstraintMatrix({
      ...baseInput,
      // Reversed order must normalize to exact same canonical descriptor & hash
      constraints: ['silent_comms', 'sparse_steel', 'harsh_winter_start', 'strict_morale_oath'],
    });
    check(builtA.ok && builtB.ok, 'RF-310: builds valid campaign setup descriptor');
    if (builtA.ok && builtB.ok) {
      check(builtA.descriptor.deterministicHash === builtB.descriptor.deterministicHash,
        'RF-310: canonical constraint ordering produces identical deterministicHash');
      check(builtA.descriptor.challengeCode === builtB.descriptor.challengeCode,
        'RF-310: produces identical portable challengeCode regardless of constraint order');
      check(builtA.descriptor.startingSeason === 'winter',
        'RF-310: harsh_winter_start sets startingSeason to winter');
      check(builtA.descriptor.startingResources.steel === 32,
        'RF-310: sparse_steel reduces crashlanded 80 steel by 60% to 32');
      check(builtA.descriptor.startingResources.stone === 100,
        'RF-310: master_builders (+25) + sparse_steel (+30) adds onto crashlanded 45 stone -> 100');
      check(builtA.descriptor.rules.traderBlockedUntilWorldDay === 7 && builtA.descriptor.rules.learningRateMultiplier === 1.15,
        'RF-310: applies concrete mechanical rules for silent_comms and strict_morale_oath');
      check(builtA.descriptor.earlyGameTradeoffs.length === 5,
        'RF-310: exposes concrete early-game tradeoffs for archetype + every active constraint');

      // Portable challengeCode round-trip decode
      const encoded = encodeChallengeCode(baseInput);
      check(encoded.ok && encoded.code === builtA.descriptor.challengeCode, 'RF-310: encodeChallengeCode matches descriptor');
      const decoded = decodeChallengeCode(builtA.descriptor.challengeCode);
      check(decoded.ok && decoded.descriptor.deterministicHash === builtA.descriptor.deterministicHash,
        'RF-310: decodeChallengeCode replays byte-identical CampaignSetupDescriptor');

      // Replayability on two fresh GameStates
      const run1 = makeColonyState('Replay 1', 'temperate', 1, 3);
      const run2 = makeColonyState('Replay 2', 'temperate', 1, 3);
      const apply1 = applyStartConstraintMatrixToState(run1, builtA.descriptor);
      const apply2 = applyStartConstraintMatrixToState(run2, decoded.ok ? decoded.descriptor : builtA.descriptor);
      check(apply1.ok && apply2.ok, 'RF-310: applies validated setup descriptor to fresh GameStates');
      check(
        run1.biome === 'tundra' &&
          run1.season === 'winter' &&
          run1.mapSeed === 77414 &&
          run1.resources.steel === run2.resources.steel &&
          run1.resources.stone === run2.resources.stone &&
          run1.trader.available === false &&
          run1.pawns[0].skills.construction === run2.pawns[0].skills.construction,
        'RF-310: replaying the same challengeCode yields identical starting world state'
      );

      // Tampered descriptor hash rejected (zero silent fallback!)
      const tampered = { ...builtA.descriptor, deterministicHash: 'DEADBEEF' };
      const applyTampered = applyStartConstraintMatrixToState(run1, tampered);
      check(!applyTampered.ok && applyTampered.errors.some((e) => e.code === 'INVALID_CODE_CHECKSUM'),
        'RF-310 negative: rejects tampered descriptor deterministicHash without silent fallback');
    }

    // Strict zero-silent-fallback validation checks
    const badBiome = validateStartMatrixInput({ ...baseInput, biome: 'volcano' as unknown as BiomeType });
    check(!badBiome.ok && badBiome.errors.some((e) => e.code === 'INVALID_BIOME'),
      'RF-310 negative: rejects invalid biome (no silent fallback to temperate)');

    const badSeed = validateStartMatrixInput({ ...baseInput, mapSeed: -5 });
    check(!badSeed.ok && badSeed.errors.some((e) => e.code === 'INVALID_SEED'),
      'RF-310 negative: rejects negative mapSeed');

    const badArch = validateStartMatrixInput({ ...baseInput, crewArchetype: 'space_wizards' as never });
    check(!badArch.ok && badArch.errors.some((e) => e.code === 'INVALID_CREW_ARCHETYPE'),
      'RF-310 negative: rejects invalid crewArchetype');

    const dupConstraint = validateStartMatrixInput({
      ...baseInput,
      constraints: ['silent_comms', 'silent_comms'],
    });
    check(!dupConstraint.ok && dupConstraint.errors.some((e) => e.code === 'DUPLICATE_CONSTRAINT'),
      'RF-310 negative: rejects duplicate constraints explicitly');

    const desertWinter = buildStartConstraintMatrix({
      ...baseInput,
      biome: 'desert',
      constraints: ['harsh_winter_start'],
    });
    check(!desertWinter.ok && desertWinter.errors.some((e) => e.code === 'INCOMPATIBLE_BIOME_CONSTRAINT'),
      'RF-310 negative: rejects incoherent desert + harsh_winter_start combination');

    const vacuousNaked = buildStartConstraintMatrix({
      biome: 'temperate',
      mapSeed: 999,
      crewArchetype: 'frontier_scouts',
      scenario: 'naked_brutality',
      directorId: 'zero_signal',
      constraints: ['sparse_steel'],
    });
    check(!vacuousNaked.ok && vacuousNaked.errors.some((e) => e.code === 'VACUOUS_SCENARIO_CONSTRAINT'),
      'RF-310 negative: rejects vacuous sparse_steel on naked_brutality');

    const vacuousTribe = buildStartConstraintMatrix({
      biome: 'temperate',
      mapSeed: 999,
      crewArchetype: 'frontier_scouts',
      scenario: 'lost_tribe',
      directorId: 'vera',
      constraints: ['sparse_steel'],
    });
    check(!vacuousTribe.ok && vacuousTribe.errors.some((e) => e.code === 'VACUOUS_SCENARIO_CONSTRAINT'),
      'RF-310 negative: rejects vacuous sparse_steel on lost_tribe (0 starting steel)');

    // Tampered / malformed challengeCode checks
    check(!decodeChallengeCode('NOT-A-VALID-CODE').ok, 'RF-310 negative: rejects malformed challengeCode');
    if (builtA.ok) {
      const badCheckCode = builtA.descriptor.challengeCode.slice(0, -4) + '0000';
      const decBad = decodeChallengeCode(badCheckCode);
      check(!decBad.ok && decBad.errors.some((e) => e.code === 'INVALID_CODE_CHECKSUM'),
        'RF-310 negative: rejects challengeCode with tampered checksum');
    }
  }

  // ==========================================================================
  // 5. Full Save / Reload Round-Trip & Corrupt-JSON Safe Fallback
  // ==========================================================================
  {
    const s = makeColonyState('Continuity Vault', 'temperate', 14999, 3);
    s.research.unlocked.electricity = true;
    placeStructure(s, 15, 15, 'solar_panel');
    placeStructure(s, 16, 15, 'cooler');

    // Populate all 4 systems before saving
    registerSettlementFromActiveState(s, 'vault_alpha');
    registerDistantSettlement(s, {
      settlementId: 'vault_beta',
      name: 'Highridge',
      biome: 'desert',
      mapSeed: 55112,
      residents: [{ id: 'hr_1', name: 'Sora', isLeader: true }],
      stockpile: { wood: 40, steel: 25, stone: 30, meal: 10, medicine: 2, silver: 50 },
    });
    recordSettlementExchange(s, {
      kind: 'news',
      fromSettlementId: 'vault_alpha',
      toSettlementId: 'vault_beta',
      newsHeadline: 'Vault save checkpoint dispatched.',
    });
    auditClimateGridReadiness(s, { targetStructure: 'cooler', count: 1, enclosedRoom: true });
    s.weather = { type: 'solar_flare', endsAt: 1e6 };
    executeOutagePivot(s);
    const exp = recordPracticeExperience(s, {
      actorId: s.pawns[0].id,
      domain: 'build',
      taskLabel: 'Fortify gate',
      outcome: 'failure',
      cause: 'lack_of_stone',
    });
    const idea = exp.surfacedIdea!;
    advancePrerequisiteSubJob(s, idea.id, idea.prerequisites[0].id, 10);
    executePracticeIdea(s, idea.id);
    recordPostAttemptReview(s, {
      ideaId: idea.id,
      reviewerId: s.pawns[1].id,
      attemptOutcome: 'success',
      beforeMetric: 0,
      afterMetric: 1,
      lessonSummary: 'Stone staging worked across reload.',
    });
    const setupRes = buildStartConstraintMatrix({
      biome: 'temperate',
      mapSeed: 14999,
      crewArchetype: 'scholars_guild',
      scenario: 'crashlanded',
      directorId: 'vera',
      constraints: ['no_starting_electricity', 'fragile_grid'],
    });
    check(setupRes.ok, 'Save/Reload prep: built valid setup descriptor');
    if (setupRes.ok) {
      applyStartConstraintMatrixToState(s, setupRes.descriptor);
    }

    const json1 = serializeSettlementContinuity14(s);
    const json2 = serializeSettlementContinuity14(s);
    check(json1 === json2, 'Save/Reload: serialization is strictly deterministic across repeated calls');

    const reloaded = JSON.parse(JSON.stringify(s)) as GameState;
    restoreSettlementContinuity14(reloaded, json1);

    const restoredState = getSettlementContinuity14State(reloaded);
    check(Object.keys(restoredState.settlements).length === 2 && restoredState.activeSettlementId === 'vault_alpha',
      'Save/Reload: settlements and activeSettlementId survive round-trip');
    check(restoredState.exchangeLedger.length === 1,
      'Save/Reload: exchange ledger survives round-trip');
    check(restoredState.gridAudits.length === 1 && restoredState.outagePivots.length === 1,
      'Save/Reload: grid audits and outage pivots survive round-trip');
    check(restoredState.experiences.length === 1 && restoredState.reviewLogs.length === 1 && restoredState.planningAdaptations.length === 1,
      'Save/Reload: experience records, review logs, and planning adaptations survive round-trip');
    check(restoredState.campaignSetup?.challengeCode === (setupRes.ok ? setupRes.descriptor.challengeCode : ''),
      'Save/Reload: validated campaignSetup descriptor survives round-trip');

    // Verify restored distant settlement can still be visited with zero drift after reload
    const visitAfterReload = visitSettlementAndRestoreDetail(reloaded, 'vault_beta');
    check(visitAfterReload.ok && !visitAfterReload.driftDetected && reloaded.colonyName === 'Highridge',
      'Save/Reload: distant settlement visits cleanly with zero drift after full reload');

    // Corrupt-JSON & malformed payload safety checks (must never throw)
    check(deserializeSettlementContinuity14('{bad-json').version === 1,
      'Corrupt-JSON fallback: recovers safely from malformed JSON string');
    check(deserializeSettlementContinuity14(null).version === 1 && deserializeSettlementContinuity14(undefined).version === 1,
      'Corrupt-JSON fallback: recovers safely from null and undefined');
    check(deserializeSettlementContinuity14([1, 2, 3]).version === 1 && deserializeSettlementContinuity14(42).version === 1,
      'Corrupt-JSON fallback: recovers safely from non-object JSON values');

    // Corrupt campaignSetup hash inside otherwise valid JSON is rejected to null (no silent fallback!)
    const parsed = JSON.parse(json1);
    parsed.campaignSetup.deterministicHash = 'BADHASH1';
    const sanitized = deserializeSettlementContinuity14(parsed);
    check(sanitized.campaignSetup === null,
      'Corrupt-JSON fallback: rejects tampered campaignSetup hash safely to null');
  }

  return {
    assertions,
    detail:
      'v1.4.0 Settlement Continuity · RF-094 distant city LOD summary/restore without drift or duplication on shared world calendar with trade/news/envoy/resident/promise ledger, RF-132 pre-cooler grid audit + deterministic priority load-shedding outage pivot + wood-fuel/battery-solar/passive-insulation comparison, RF-266 experience-driven idea/prerequisite/post-attempt review loop without free shortcuts, RF-310 replayable start constraint matrix & portable challenge codes with zero silent fallbacks, plus WeakMap save/reload and corrupt-JSON resilience.',
  };
}
