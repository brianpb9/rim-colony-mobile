import { DAYS_PER_SEASON } from '../src/game/constants';
import { addAlert, startEchoWorldMigration } from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveCopy } from '../src/game/storage';
import type { EchoColonyRecord, GameState } from '../src/game/types';
import {
  attemptSiteDiscovery,
  calculateExpeditionProvisionPlan,
  ensureWorldLogistics,
  evaluateDebtForgiveness,
  executeSiteOperation,
  getFactionDiplomaticStanding,
  getSiteDiscoveryPaths,
  getSitePersistence,
  recordLeaderDebt,
  resolveLeaderDebt,
  stepWorldSiteEvolution,
} from '../src/game/world/expeditionLogistics';
import {
  launchExpedition,
  resolveExpeditionChoice,
  stepExpeditions,
  stepLivingWorldDay,
} from '../src/game/world/livingWorld';
import {
  buildCampaignEpilogue,
  completeStayAndProsperEnding,
  createFinalWaveBoardingDilemma,
  createPowerSplitDilemma,
  ensureSettlementEndings,
  evaluateOldCityPowerAid,
  evaluateStayAndProsperReadiness,
  resolveFinalWaveBoardingChoice,
  resolvePowerSplitChoice,
  resolveStayAndProsperDilemma,
  startStayAndProsperPath,
} from '../src/game/world/settlementEndings';
import {
  advanceWorldDay,
  carryWorldCalendarAcrossMigration,
  computeEchoReserveFloor,
  ensureWorldCalendar,
  evaluateEchoAidRequest,
  executeEchoAidTransfer,
  getEchoAidCooldownStatus,
  getEligibleEchoVeterans,
  getLocalColonyDay,
  getWorldDay,
  validateEchoVeteranSelection,
} from '../src/game/world/worldCalendar';

function makeSeededState(name: string, seed = 17001, extraColonists = 1): GameState {
  const s = runWithClock({ rng: seed, sequence: 100, remainder: 0 }, () =>
    createInitialGameState(
      name,
      'temperate',
      'classic',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  const usedNames = new Set(s.pawns.map((p) => p.name));
  for (let i = 0; i < extraColonists; i++) {
    const col = createColonist(24.5 + i, 18.5, 5, 'pistol', usedNames);
    usedNames.add(col.name);
    s.pawns.push(col);
  }
  for (const p of s.pawns) {
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.awayOnExpeditionId = null;
    p.mood = 76;
    p.food = 85;
    p.rest = 85;
  }
  s.nextEventAt = 1e6;
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.resources = {
    wood: 180,
    steel: 140,
    stone: 90,
    raw_food: 24,
    meal: 36,
    medicine: 8,
    silver: 260,
  };
  return s;
}

function roundTripSave(state: GameState): GameState {
  const saved = saveCopy(state);
  if (!saved.result.ok) {
    throw new Error(`Save failed: ${saved.result.error ?? 'unknown'}`);
  }
  try {
    const loaded = loadSaveSlot(saved.copy.colonyId!);
    if (!loaded) throw new Error('Loaded state was null');
    return loaded;
  } finally {
    deleteSaveSlot(saved.copy.colonyId!);
  }
}

function makeFixedRng(values: number[]): () => number {
  let idx = 0;
  return () => {
    const v = values[idx % values.length] ?? 0.5;
    idx += 1;
    return v;
  };
}

export async function runWorldDiplomacy17Tests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`WorldDiplomacy17 · ${msg}`);
    assertions += 1;
  };
  const checkEq = <T>(actual: T, expected: T, msg: string) => {
    if (actual !== expected) {
      throw new Error(`WorldDiplomacy17 · ${msg} (expected ${String(expected)}, got ${String(actual)})`);
    }
    assertions += 1;
  };

  // =========================================================================
  // 1. Persistent World Day Across Echo Migrations + World-Day Cooldown (RF-026)
  // =========================================================================
  {
    const col1 = makeSeededState('First Haven', 17101, 1);
    checkEq(getLocalColonyDay(col1), 1, 'Colony 1 starts on local Day 1');
    checkEq(getWorldDay(col1), 1, 'Colony 1 starts on World Day 1');

    advanceWorldDay(col1, 11);
    checkEq(getLocalColonyDay(col1), 12, 'Colony 1 advanced to local Day 12');
    checkEq(getWorldDay(col1), 12, 'Colony 1 advanced to World Day 12');

    const migrant1 = col1.pawns[0];
    const col2 = startEchoWorldMigration(col1, 'Second Ridge', [migrant1.id], 'tundra');
    carryWorldCalendarAcrossMigration(col1, col2);

    checkEq(getLocalColonyDay(col2), 1, 'Colony 2 resets local Colony Day to 1');
    checkEq(getWorldDay(col2), 13, 'Colony 2 continues persistent World Day at 13');
    checkEq(ensureWorldCalendar(col2).migrationCount, 1, 'Migration count incremented to 1');
    checkEq(ensureWorldCalendar(col2).history.length, 1, 'World calendar archived Colony 1 era');

    // Also verify auto-derivation without explicit carryWorldCalendarAcrossMigration
    const col2Auto = startEchoWorldMigration(col1, 'Second Ridge Auto', [migrant1.id], 'desert');
    checkEq(getLocalColonyDay(col2Auto), 1, 'Auto-derived Colony 2 local day is 1');
    checkEq(
      getWorldDay(col2Auto),
      13,
      'Auto-derived Colony 2 derives World Day 13 from archived Echo worldDayArchived=12'
    );

    // Advance Colony 2 by 4 days -> local Day 5, World Day 17
    for (let i = 0; i < 4; i++) {
      col2.day += 1;
      stepLivingWorldDay(col2, () => {});
    }
    checkEq(getLocalColonyDay(col2), 5, 'Colony 2 local day is 5');
    checkEq(getWorldDay(col2), 17, 'Colony 2 World Day is 17');

    // Request aid from Echo 1 on World Day 17 -> clear any Day-3 automatic supply pod cooldown first
    const echo1 = col2.echoColonies![0];
    echo1.status = 'thriving';
    echo1.goodwill = 70;
    echo1.lastAidDay = undefined;
    echo1.stockpile = { wood: 100, steel: 100, stone: 40, meal: 30, medicine: 6, silver: 150 };
    const aid1 = executeEchoAidTransfer(col2, echo1, undefined, { creditImmediately: true });
    check(aid1.approved && aid1.applied, 'Echo 1 aid approved on World Day 17');
    check(getEchoAidCooldownStatus(col2, echo1).onCooldown, 'Echo 1 immediately on cooldown');

    // Now migrate Colony 2 -> Colony 3! Local day resets to 1, World Day becomes 18.
    // Cooldown MUST STILL hold across the migration (18 - 17 = 1 < 4)!
    // Ensure col2 has at least 2 colonists so col3 works cleanly
    const extra2 = createColonist(26.5, 18.5, 5, 'pistol', new Set(col2.pawns.map((p) => p.name)));
    col2.pawns.push(extra2);
    const col3 = startEchoWorldMigration(col2, 'Third Valley', [col2.pawns[0].id], 'desert');
    carryWorldCalendarAcrossMigration(col2, col3);

    checkEq(getLocalColonyDay(col3), 1, 'Colony 3 local day resets to 1');
    checkEq(getWorldDay(col3), 18, 'Colony 3 World Day continues at 18');

    const echo1InCol3 = col3.echoColonies!.find((e) => e.name === 'First Haven')!;
    const cdCross = getEchoAidCooldownStatus(col3, echo1InCol3);
    check(cdCross.onCooldown, 'Echo 1 aid cooldown persists across migration to Colony 3');
    checkEq(cdCross.daysRemaining, 3, '3 World Days remaining on Echo 1 aid cooldown');

    const earlyAid = evaluateEchoAidRequest(col3, echo1InCol3);
    check(!earlyAid.approved && earlyAid.refusalReason === 'cooldown', 'Early aid on Colony 3 refused by World Day cooldown');

    // Advance 3 more days -> local Day 4, World Day 21 (21 - 17 = 4 >= 4) -> cooldown expires!
    advanceWorldDay(col3, 3);
    checkEq(getWorldDay(col3), 21, 'Colony 3 reaches World Day 21');
    const afterCd = evaluateEchoAidRequest(col3, echo1InCol3);
    check(afterCd.approved, 'Echo 1 aid becomes eligible again once 4 World Days elapse');

    // Save/reload round-trip preserves World Calendar cleanly
    const reloaded = roundTripSave(col3);
    checkEq(getWorldDay(reloaded), 21, 'World Day 21 survives save/reload round-trip');
    checkEq(ensureWorldCalendar(reloaded).migrationCount, 2, 'Migration count 2 survives save/reload');
  }

  // =========================================================================
  // 2. Strict 1-3 Echo Veteran Selection Validation (RF-025)
  // =========================================================================
  {
    const s = makeSeededState('Veteran Filter', 17201, 2); // 5 colonists
    const [p0, p1, p2, p3, p4] = s.pawns;

    // Empty & >3 & duplicate & missing
    check(!validateEchoVeteranSelection(s, []).valid, 'Empty selection rejected');
    checkEq(validateEchoVeteranSelection(s, []).blockingReason, 'empty_selection', 'Empty reason matches');
    check(!validateEchoVeteranSelection(s, [p0.id, p1.id, p2.id, p3.id]).valid, '4 veterans rejected (>3)');
    check(!validateEchoVeteranSelection(s, [p0.id, p0.id]).valid, 'Duplicate veteran ID rejected');
    check(
      validateEchoVeteranSelection(s, [p0.id, p0.id]).rejected.some((r) => r.reason === 'duplicate_id'),
      'Duplicate rejection reason recorded'
    );
    check(!validateEchoVeteranSelection(s, ['nonexistent']).valid, 'Missing pawn ID rejected');

    // Non-colonist, dead, downed, away, critical
    const raider = createColonist(10, 10, 4, 'club', new Set(s.pawns.map((p) => p.name)));
    raider.faction = 'raider';
    s.pawns.push(raider);
    check(
      validateEchoVeteranSelection(s, [raider.id]).rejected[0]?.reason === 'not_colonist',
      'Non-colonist rejected'
    );

    p1.dead = true;
    check(validateEchoVeteranSelection(s, [p1.id]).rejected[0]?.reason === 'dead', 'Dead colonist rejected');
    p1.dead = false;

    p2.downed = true;
    check(validateEchoVeteranSelection(s, [p2.id]).rejected[0]?.reason === 'downed', 'Downed colonist rejected');
    p2.downed = false;

    p3.awayOnExpeditionId = 'exp_away_test';
    check(
      validateEchoVeteranSelection(s, [p3.id]).rejected[0]?.reason === 'away_on_expedition',
      'Away colonist rejected'
    );
    p3.awayOnExpeditionId = null;

    p4.hp = 6;
    check(
      validateEchoVeteranSelection(s, [p4.id]).rejected[0]?.reason === 'critical_condition',
      'Critical HP colonist rejected'
    );
    p4.hp = p4.maxHp;

    // Eligible list & valid 1..3 selections
    const eligible = getEligibleEchoVeterans(s);
    checkEq(eligible.length, 5, 'All 5 healthy present colonists are eligible');
    check(validateEchoVeteranSelection(s, [p0.id]).valid, '1 eligible veteran accepted');
    check(validateEchoVeteranSelection(s, [p0.id, p1.id, p2.id]).valid, '3 eligible veterans accepted');

    // Colony-level blockers
    s.shipLaunch.active = true;
    checkEq(
      validateEchoVeteranSelection(s, [p0.id]).blockingReason,
      'launch_in_progress',
      'Active reactor launch blocks migration selection'
    );
    s.shipLaunch.active = false;
  }

  // =========================================================================
  // 3. Honest Old-Colony Reserve & Refusal Rules (RF-041)
  // =========================================================================
  {
    const s = makeSeededState('Reserve Audit', 17301, 0);
    const makeEcho = (overrides: Partial<EchoColonyRecord>): EchoColonyRecord => ({
      id: 'echo_reserve_test',
      name: 'Old Bastion',
      biome: 'temperate',
      dayFounded: 1,
      dayArchived: 8,
      population: 4,
      wealth: 900,
      goodwill: 65,
      legacyBonus: 'Ally',
      status: 'thriving',
      leaderName: 'Maren',
      stockpile: { wood: 80, steel: 100, stone: 40, meal: 30, medicine: 5, silver: 140 },
      edicts: [],
      ...overrides,
    });

    // Abandoned refusal
    const ab = makeEcho({ status: 'abandoned', population: 0 });
    checkEq(evaluateEchoAidRequest(s, ab).refusalReason, 'abandoned', 'Abandoned echo refuses aid');

    // Distrust refusal
    const lowGw = makeEcho({ goodwill: 12 });
    checkEq(evaluateEchoAidRequest(s, lowGw).refusalReason, 'distrust', 'Low goodwill echo refuses aid');

    // Martial law requires 40+ goodwill
    const martial = makeEcho({ goodwill: 32, edicts: ['martial_law'] });
    checkEq(
      evaluateEchoAidRequest(s, martial).refusalReason,
      'martial_law_trust',
      'Martial law echo refuses aid below 40 goodwill'
    );

    // Struggling refusal
    const struggling = makeEcho({ status: 'struggling' });
    checkEq(evaluateEchoAidRequest(s, struggling).refusalReason, 'struggling', 'Struggling echo refuses aid');

    // Honest reserve floor refusal: thriving echo sitting right at minimum reserve
    const floor = computeEchoReserveFloor(makeEcho({ population: 4 }));
    const atReserve = makeEcho({
      population: 4,
      stockpile: {
        wood: 20,
        steel: floor.steel,
        stone: 10,
        meal: floor.meal,
        medicine: floor.medicine,
        silver: floor.silver,
      },
    });
    const atReserveEval = evaluateEchoAidRequest(s, atReserve);
    check(
      !atReserveEval.approved && atReserveEval.refusalReason === 'insufficient_reserve',
      'Echo at exact survival reserve refuses to starve itself'
    );

    // Genuine surplus transfer strictly respects reserve floor
    const rich = makeEcho({
      population: 4,
      stockpile: {
        wood: 90,
        steel: floor.steel + 8,
        stone: 40,
        meal: floor.meal + 3,
        medicine: floor.medicine + 2,
        silver: floor.silver + 10,
      },
    });
    const exec = executeEchoAidTransfer(s, rich);
    check(exec.approved && exec.applied, 'Rich Echo transfers only above-reserve surplus');
    check(exec.remainingStockpile.steel >= floor.steel, 'Echo steel never drops below reserve floor');
    check(exec.remainingStockpile.meal >= floor.meal, 'Echo meals never drop below reserve floor');
    check(exec.remainingStockpile.silver >= floor.silver, 'Echo silver never drops below reserve floor');
  }

  // =========================================================================
  // 4. Expedition Ration Debit vs Unprovisioned Risk (RF-036)
  // =========================================================================
  {
    const s = makeSeededState('Ration Logistics', 17401, 0);
    const scout = s.pawns[0];
    s.resources.meal = 10;
    s.resources.medicine = 3;

    const plan = calculateExpeditionProvisionPlan(s, 'node_signal_404', [scout.id]);
    check(plan.canFullyProvision && plan.mealsRequired === 2, '1-day solo expedition requires 2 travel meals');

    // Provisioned departure debits meals & optional medkit upfront
    const launched = launchExpedition(s, 'node_signal_404', [scout.id], addAlert, {
      enforceRations: true,
      packMedkit: true,
    });
    check(launched, 'Provisioned expedition launches cleanly');
    checkEq(s.resources.meal, 8, 'Upfront travel rations debited immediately (10 -> 8)');
    checkEq(s.resources.medicine, 2, 'Packed field medkit debited upfront (3 -> 2)');
    checkEq(scout.food, 85, 'Fully provisioned scout suffers zero departure hunger penalty');

    // Complete expedition unharmed -> unused medkit returned to colony stores!
    const exp = s.activeExpeditions![0];
    s.gameTime = exp.arrivesAt + 0.1;
    stepExpeditions(s, addAlert);
    resolveExpeditionChoice(s, exp.id, 'strip');
    s.gameTime = exp.returnsAt + 0.1;
    stepExpeditions(s, addAlert);
    checkEq(s.resources.medicine, 3, 'Unused field medkit returned to colony medicine stores');

    // Now drain meals to 1 (short of 4 needed for 2-day pirate_camp)
    s.resources.meal = 1;
    const shortPlan = calculateExpeditionProvisionPlan(s, 'node_pirate_camp', [scout.id]);
    check(!shortPlan.canFullyProvision && shortPlan.shortfallMeals === 3, 'Shortfall of 3 meals detected');

    // Blocked when allowUnprovisioned is false
    const blocked = launchExpedition(s, 'node_pirate_camp', [scout.id], addAlert, {
      enforceRations: true,
      allowUnprovisioned: false,
    });
    check(!blocked, 'Unprovisioned launch blocked when allowUnprovisioned=false');
    checkEq(s.resources.meal, 1, 'Blocked launch debits 0 meals');
    checkEq(scout.awayOnExpeditionId, null, 'Blocked launch detaches 0 pawns');

    // Allowed when allowUnprovisioned is true -> explicit hunger & morale penalty applied!
    const foodBefore = scout.food;
    const moodBefore = scout.mood;
    const forced = launchExpedition(s, 'node_pirate_camp', [scout.id], addAlert, {
      enforceRations: true,
      allowUnprovisioned: true,
    });
    check(forced, 'Unprovisioned launch permitted with allowUnprovisioned=true');
    checkEq(s.resources.meal, 0, 'All available meals consumed on unprovisioned departure');
    check(scout.food < foodBefore, 'Unprovisioned scout suffers explicit food/hunger drop');
    check(scout.mood < moodBefore, 'Unprovisioned scout suffers explicit morale penalty');
    check(
      scout.thoughts.some((t) => t.id === 'expedition_unprovisioned'),
      'Unprovisioned thought recorded on departing scout'
    );

    // Return march adds exhaustion/starved-march feedback
    const exp2 = s.activeExpeditions![0];
    s.gameTime = exp2.arrivesAt + 0.1;
    stepExpeditions(s, addAlert);
    resolveExpeditionChoice(s, exp2.id, 'sneak');
    s.gameTime = exp2.returnsAt + 0.1;
    stepExpeditions(s, addAlert);
    check(
      scout.thoughts.some((t) => t.id === 'expedition_starved_march'),
      'Unprovisioned return applies hungry return-march thought'
    );
  }

  // =========================================================================
  // 5. >= 2 Distinct Discovery Paths Per Site & Valid Evidence (RF-019, RF-021)
  // =========================================================================
  {
    const s = makeSeededState('Discovery Paths', 17501, 0);
    const scout = s.pawns[0];
    scout.skills.intellectual = 6;
    scout.skills.shooting = 6;

    // Every world site has >= 2 distinct discovery paths
    for (const node of s.worldNodes ?? []) {
      const paths = getSiteDiscoveryPaths(node.id);
      const uniqueMethods = new Set(paths.map((p) => p.id));
      check(paths.length >= 2 && uniqueMethods.size >= 2, `${node.id} exposes >= 2 distinct discovery paths`);
    }

    // Bunker D7 starts undiscovered; verify invalid attempts are rejected!
    const bunker = s.worldNodes!.find((n) => n.id === 'node_bunker_d7')!;
    check(!bunker.discovered, 'Bunker D7 starts undiscovered');

    // Path 1 (site_chain_clue): rejected when Signal 404 is NOT resolved
    const badChain = attemptSiteDiscovery(s, 'node_bunker_d7', 'bunker_signal_chain', {
      sourceNodeId: 'node_signal_404',
    });
    check(!badChain.ok && badChain.reason === 'missing_prerequisite_clue', 'Unresolved prerequisite clue rejected');

    // Path 2 (radio_intercept): rejected without Research Bench
    const noBench = attemptSiteDiscovery(s, 'node_bunker_d7', 'bunker_radio_intercept', {
      scoutPawnId: scout.id,
      hasSignalIntercept: true,
    });
    check(!noBench.ok && noBench.reason === 'missing_research_bench', 'Radio intercept without bench rejected');

    // Build bench, but try with DEAD scout -> rejected!
    s.tiles[15][15].structure = { type: 'research_bench', hp: 100, maxHp: 100 };
    scout.dead = true;
    const deadScout = attemptSiteDiscovery(s, 'node_bunker_d7', 'bunker_radio_intercept', {
      scoutPawnId: scout.id,
      hasSignalIntercept: true,
    });
    check(!deadScout.ok && deadScout.reason === 'invalid_operator', 'Dead scholar rejected for radio intercept');
    scout.dead = false;

    // Valid radio_intercept discovers Bunker D7!
    const okRadio = attemptSiteDiscovery(s, 'node_bunker_d7', 'bunker_radio_intercept', {
      scoutPawnId: scout.id,
      hasSignalIntercept: true,
    });
    check(okRadio.ok && bunker.discovered, 'Valid Research Bench radio intercept discovers Bunker D7');
    checkEq(
      getSitePersistence(s, 'node_bunker_d7').discoveredViaPath,
      'bunker_radio_intercept',
      'Discovery path persisted in worldLogistics'
    );

    // Test alternative path (caravan_rumor) on a fresh state -> debits 30 Silver & discovers Bunker D7!
    const sAlt = makeSeededState('Discovery Alt Path', 17502, 0);
    sAlt.resources.silver = 100;
    const guild = sAlt.factions!.find((f) => f.id === 'starfarer_guild')!;
    guild.goodwill = 10; // below 20
    const lowGwChart = attemptSiteDiscovery(sAlt, 'node_bunker_d7', 'bunker_guild_chart', {
      factionId: 'starfarer_guild',
      paySilver: true,
    });
    check(!lowGwChart.ok && lowGwChart.reason === 'insufficient_goodwill', 'Guild chart rejected under min goodwill');

    guild.goodwill = 25;
    const okChart = attemptSiteDiscovery(sAlt, 'node_bunker_d7', 'bunker_guild_chart', {
      factionId: 'starfarer_guild',
      paySilver: true,
    });
    check(okChart.ok && sAlt.worldNodes!.find((n) => n.id === 'node_bunker_d7')!.discovered, 'Guild survey chart discovers Bunker D7');
    checkEq(sAlt.resources.silver, 70, 'Guild survey chart debited 30 Silver');
  }

  // =========================================================================
  // 6. Raid vs Sabotage vs Stealth-Steal Persistence & Quiet-Season Evolution (RF-035, RF-038)
  // =========================================================================
  {
    const rngHigh = makeFixedRng([0.9, 0.9, 0.9]); // guarantees skill check pass

    // 6a. Direct Raid
    const sRaid = makeSeededState('Op Raid', 17601, 0);
    sRaid.pawns[0].skills.shooting = 8;
    const raidRes = executeSiteOperation(sRaid, 'node_pirate_camp', 'raid', [sRaid.pawns[0].id], rngHigh);
    check(raidRes.ok && raidRes.passed, 'Direct raid succeeds');
    checkEq(raidRes.siteStatus, 'raided_cleared', 'Raid leaves site raided_cleared');
    checkEq(raidRes.raidDelayDays, 6, 'Raid delays hostile raids by 6 days');
    check((raidRes.weaponLoot?.rifle ?? 0) === 1, 'Successful raid recovers Bolt Rifle');
    check((raidRes.goodwillChanges.bloodclaw_pirates ?? 0) < 0, 'Raid spikes Bloodclaw hostility');
    check((raidRes.goodwillChanges.outlander_union ?? 0) > 0, 'Raid boosts Outlander Union goodwill');

    // 6b. Sabotage
    const sSab = makeSeededState('Op Sabotage', 17602, 0);
    sSab.pawns[0].skills.construction = 8;
    const pirateStrengthBefore = sSab.factions!.find((f) => f.id === 'bloodclaw_pirates')!.strength;
    const sabRes = executeSiteOperation(sSab, 'node_pirate_camp', 'sabotage', [sSab.pawns[0].id], rngHigh);
    check(sabRes.ok && sabRes.passed, 'Sabotage succeeds');
    checkEq(sabRes.siteStatus, 'sabotaged', 'Sabotage leaves site sabotaged');
    checkEq(sabRes.raidDelayDays, 9, 'Sabotage provides longest raid delay (9d)');
    checkEq(sabRes.enemyStrengthModifier, -2, 'Sabotage applies persistent -2 enemy strength modifier');
    check(
      sSab.factions!.find((f) => f.id === 'bloodclaw_pirates')!.strength < pirateStrengthBefore,
      'Sabotage reduces Bloodclaw pirate faction strength'
    );

    // 6c. Stealth-Steal
    const sStealth = makeSeededState('Op Stealth', 17603, 0);
    sStealth.pawns[0].skills.intellectual = 8;
    const stealthRes = executeSiteOperation(sStealth, 'node_pirate_camp', 'stealth_steal', [sStealth.pawns[0].id], rngHigh);
    check(stealthRes.ok && stealthRes.passed && !stealthRes.detected, 'Stealth heist succeeds undetected');
    checkEq(stealthRes.siteStatus, 'pilfered', 'Stealth leaves site pilfered');
    checkEq(stealthRes.totalDamageTaken, 0, 'Clean stealth heist takes zero combat wounds');
    checkEq(stealthRes.raidDelayDays, 0, 'Stealth leaves garrison intact (0 raid delay)');
    checkEq(stealthRes.alertLevel, 1, 'Stealth raises site security alertLevel to 1');
    check(
      Math.abs(stealthRes.goodwillChanges.bloodclaw_pirates ?? 0) <
        Math.abs(raidRes.goodwillChanges.bloodclaw_pirates ?? 0),
      'Stealth causes smaller hostility shift than direct raid'
    );

    // Persistence survives save/reload!
    const reloadedSab = roundTripSave(sSab);
    checkEq(
      getSitePersistence(reloadedSab, 'node_pirate_camp').status,
      'sabotaged',
      'Sabotaged site state survives save/reload'
    );
    checkEq(
      getSitePersistence(reloadedSab, 'node_pirate_camp').enemyStrengthModifier,
      -2,
      'Enemy strength modifier survives save/reload'
    );

    // 6d. Quiet-season site re-occupation (RF-038)
    // High Outlander goodwill + raided_cleared -> claimed by Outlander Rangers after DAYS_PER_SEASON
    sRaid.factions!.find((f) => f.id === 'outlander_union')!.goodwill = 55;
    advanceWorldDay(sRaid, DAYS_PER_SEASON - 1); // 5 days (< 6) -> must NOT evolve yet
    const tooEarly = stepWorldSiteEvolution(sRaid);
    checkEq(tooEarly.length, 0, 'Cleared site does not re-occupy before a full quiet season');

    advanceWorldDay(sRaid, 1); // 6 days === DAYS_PER_SEASON -> evolves!
    const evolvedFriendly = stepWorldSiteEvolution(sRaid);
    const campEv = evolvedFriendly.find((e) => e.nodeId === 'node_pirate_camp');
    check(Boolean(campEv), 'Raided pirate camp evolves after quiet season');
    checkEq(campEv!.newStatus, 'reoccupied_friendly', 'High Outlander goodwill turns cleared camp friendly');
    checkEq(campEv!.occupant, 'outlander_rangers', 'Outlander Rangers claim cleared camp');
    check(!sRaid.worldNodes!.find((n) => n.id === 'node_pirate_camp')!.resolved, 'Evolved site re-opens for new seasonal visit');

    // Sabotaged site takes +4 extra days to recover!
    advanceWorldDay(sSab, DAYS_PER_SEASON + 1); // 7 days (< 10) -> still crippled!
    const sabEarly = stepWorldSiteEvolution(sSab).filter((e) => e.nodeId === 'node_pirate_camp');
    checkEq(sabEarly.length, 0, 'Sabotaged site stays crippled longer than raided site');

    advanceWorldDay(sSab, 3); // 10 days -> scavengers re-occupy
    const sabLater = stepWorldSiteEvolution(sSab).find((e) => e.nodeId === 'node_pirate_camp');
    check(Boolean(sabLater) && sabLater!.occupant === 'makeshift_scavengers', 'Sabotaged site re-opens as makeshift scavengers after extended quiet');
  }

  // =========================================================================
  // 7. Personal Leader Debt & Diplomacy Forgiveness Across Neighbors (RF-081)
  // =========================================================================
  {
    const s = makeSeededState('Leader Diplomacy', 17701, 0);
    const envoy = s.pawns[0];
    envoy.skills.intellectual = 7;

    const unionBefore = s.factions!.find((f) => f.id === 'outlander_union')!.goodwill;
    const guildBefore = s.factions!.find((f) => f.id === 'starfarer_guild')!.goodwill;

    // 7a. Debt forgiveness via mutual_aid lifts creditor AND neighbor!
    const debt1 = recordLeaderDebt(s, {
      debtorFactionId: 'colony',
      creditorFactionId: 'outlander_union',
      debtorLeaderName: envoy.name,
      creditorLeaderName: 'Warden Kael',
      kind: 'shelter_owed',
      magnitude: 30,
      dueInDays: 8,
    });
    const evalAid = evaluateDebtForgiveness(s, debt1.id, 'mutual_aid', envoy.id);
    check(evalAid.eligible && evalAid.mealCost > 0 && evalAid.medicineCost > 0, 'Mutual aid forgiveness eligible with real costs');

    const mealsBefore = s.resources.meal;
    const medsBefore = s.resources.medicine;
    const forgiveRes = resolveLeaderDebt(s, debt1.id, 'forgive', {
      method: 'mutual_aid',
      envoyPawnId: envoy.id,
    });
    check(forgiveRes.ok && debt1.status === 'forgiven', 'Mutual aid debt forgiven cleanly');
    checkEq(s.resources.meal, mealsBefore - evalAid.mealCost, 'Mutual aid debited real Meals');
    checkEq(s.resources.medicine, medsBefore - evalAid.medicineCost, 'Mutual aid debited real Medicine');
    check(
      s.factions!.find((f) => f.id === 'outlander_union')!.goodwill > unionBefore,
      'Creditor Outlander Union goodwill rose after forgiveness'
    );
    check(
      s.factions!.find((f) => f.id === 'starfarer_guild')!.goodwill > guildBefore,
      'Neighboring Starfarer Guild goodwill also rose via regional spillover'
    );

    // 7b. Echo Mediation forgiveness requires a thriving allied Echo Colony!
    const debt2 = recordLeaderDebt(s, {
      debtorFactionId: 'colony',
      creditorFactionId: 'starfarer_guild',
      debtorLeaderName: envoy.name,
      creditorLeaderName: 'Factor Orin',
      kind: 'supply_credit',
      magnitude: 40,
    });
    check(
      !evaluateDebtForgiveness(s, debt2.id, 'echo_mediation').eligible,
      'Echo mediation rejected when no thriving allied Echo Colony exists'
    );

    s.echoColonies = [
      {
        id: 'echo_mediator',
        name: 'Cedar Watch',
        biome: 'temperate',
        dayFounded: 1,
        dayArchived: 10,
        population: 4,
        wealth: 1200,
        goodwill: 68,
        legacyBonus: 'Ally',
        status: 'thriving',
        leaderName: 'Elder Tova',
        stockpile: { wood: 90, steel: 90, stone: 50, meal: 30, medicine: 5, silver: 150 },
        chronicle: [],
      },
    ];
    const medRes = resolveLeaderDebt(s, debt2.id, 'forgive', { method: 'echo_mediation' });
    check(medRes.ok && debt2.status === 'forgiven' && debt2.mediatorEchoId === 'echo_mediator', 'Echo mediation forgave debt');
    check(
      s.echoColonies[0].chronicle!.some((line) => line.includes('mediated forgiveness')),
      'Echo mediator chronicle recorded diplomacy'
    );

    // 7c. Defaulting harms both creditor and neighbors
    const debt3 = recordLeaderDebt(s, {
      debtorFactionId: 'colony',
      creditorFactionId: 'outlander_union',
      debtorLeaderName: envoy.name,
      creditorLeaderName: 'Warden Kael',
      kind: 'border_truce',
      magnitude: 35,
    });
    const guildPreDefault = s.factions!.find((f) => f.id === 'starfarer_guild')!.goodwill;
    const defRes = resolveLeaderDebt(s, debt3.id, 'default');
    check(defRes.ok && debt3.status === 'defaulted', 'Default recorded');
    check((defRes.goodwillDeltas.outlander_union ?? 0) < 0, 'Default reduced creditor goodwill');
    check(
      s.factions!.find((f) => f.id === 'starfarer_guild')!.goodwill < guildPreDefault,
      'Default spilled distrust to neighboring faction'
    );

    const standing = getFactionDiplomaticStanding(s, 'outlander_union');
    checkEq(standing.forgivenDebtCount, 1, 'Standing tracks forgiven debt count');
    checkEq(standing.defaultedDebtCount, 1, 'Standing tracks defaulted debt count');
  }

  // =========================================================================
  // 8. Independent "Stay & Prosper" Settlement Ending Path (RF-040)
  // =========================================================================
  {
    const s = makeSeededState('Hearth Home', 17801, 0); // 3 colonists
    // Initially lacks beds/civic structures -> not ready
    for (const row of s.tiles) {
      for (const t of row) {
        t.structure = null;
      }
    }
    const notReady = evaluateStayAndProsperReadiness(s);
    check(!notReady.ready && notReady.unmetRequirements.length > 0, 'Unbuilt camp fails Stay & Prosper readiness');

    // Build shelter + civic base (ZERO ship_reactor needed!)
    s.tiles[15][20].structure = { type: 'bed', hp: 100, maxHp: 100 };
    s.tiles[15][21].structure = { type: 'bed', hp: 100, maxHp: 100 };
    s.tiles[15][22].structure = { type: 'bed', hp: 100, maxHp: 100 };
    s.tiles[16][20].structure = { type: 'stove', hp: 100, maxHp: 100 };
    s.tiles[16][21].structure = { type: 'table', hp: 100, maxHp: 100 };
    s.tiles[16][22].structure = { type: 'med_bed', hp: 100, maxHp: 100 };
    s.resources.wood = 200;
    s.resources.steel = 120;
    s.resources.meal = 60;
    s.resources.medicine = 8;
    s.resources.silver = 150;

    const ready = evaluateStayAndProsperReadiness(s);
    check(ready.ready && ready.score === 100, 'Built settlement passes Stay & Prosper readiness without ship_reactor');

    const started = startStayAndProsperPath(s);
    check(started.ok && started.dilemmas.length === 3, 'Stay & Prosper path provides 3 capstone dilemmas');

    // Completing before resolving any dilemma is blocked
    check(
      !completeStayAndProsperEnding(s).ok,
      'Cannot complete Stay & Prosper before resolving a capstone dilemma'
    );

    const woodBefore = s.resources.wood;
    const d1 = resolveStayAndProsperDilemma(s, 'refugee_shelter', 'open_gates');
    check(d1.ok && s.resources.wood === woodBefore - 45, 'Refugee shelter open_gates debits 45 Wood');

    const d2 = resolveStayAndProsperDilemma(s, 'winter_reserve', 'full_granary');
    check(d2.ok && d2.charterTag === 'full_granary', 'Winter reserve full_granary resolved');

    const d3 = resolveStayAndProsperDilemma(s, 'neighbor_relief', 'dispatch_convoy');
    check(d3.ok && d3.charterTag === 'regional_beacon', 'Neighbor relief dispatch_convoy resolved');

    // Idempotency check on already-resolved dilemma
    check(
      !resolveStayAndProsperDilemma(s, 'refugee_shelter', 'fortify_inner').ok,
      'Resolved Stay & Prosper dilemma cannot be re-resolved'
    );

    const completed = completeStayAndProsperEnding(s);
    check(completed.ok && s.victory && s.speed === 0 && s.pauseReason === 'victory', 'Stay & Prosper triggers victory cleanly');
    checkEq(completed.epilogue?.endingKind, 'stay_and_prosper', 'Dedicated Stay & Prosper epilogue generated');
    check(
      completed.epilogue!.legacyTags.includes('sanctuary_hearth') &&
        completed.epilogue!.legacyTags.includes('regional_beacon'),
      'Epilogue records resolved Stay & Prosper charter tags'
    );
    check(!completeStayAndProsperEnding(s).ok, 'Stay & Prosper ending is idempotent');
  }

  // =========================================================================
  // 9. Costly Boarding / Evacuation Choices During Final Waves (RF-042)
  // =========================================================================
  {
    // 9a. wait_for_patient
    const sWait = makeSeededState('Board Wait', 17901, 0);
    sWait.shipLaunch = { active: true, progress: 82, nextWaveAt: 500, wavesSpawned: 3 };
    const patientW = sWait.pawns[0];
    patientW.downed = true;
    patientW.bleeding = 0.3;
    patientW.hp = 22;
    const medsW = sWait.resources.medicine;
    const dWait = createFinalWaveBoardingDilemma(sWait, { patientPawnId: patientW.id, waveNumber: 3 })!;
    const rWait = resolveFinalWaveBoardingChoice(sWait, dWait.id, 'wait_for_patient');
    check(rWait.ok && rWait.patientBoarded && !rWait.patientLeftBehind, 'wait_for_patient boards wounded patient');
    checkEq(sWait.shipLaunch.progress, 70, 'wait_for_patient delays reactor by -12%');
    checkEq(sWait.resources.medicine, medsW - 1, 'wait_for_patient consumes 1 Medicine');
    check(!patientW.downed && patientW.bleeding === 0, 'wait_for_patient stabilizes patient');

    // 9b. send_pickup_team
    const sPick = makeSeededState('Board Pickup', 17902, 0);
    sPick.shipLaunch = { active: true, progress: 82, nextWaveAt: 500, wavesSpawned: 3 };
    const patientP = sPick.pawns[0];
    const vol1 = sPick.pawns[1];
    patientP.downed = true;
    patientP.hp = 20;
    const volHpBefore = vol1.hp;
    const dPick = createFinalWaveBoardingDilemma(sPick, { patientPawnId: patientP.id, waveNumber: 3 })!;
    const rPick = resolveFinalWaveBoardingChoice(sPick, dPick.id, 'send_pickup_team', {
      pickupPawnIds: [vol1.id],
    });
    check(rPick.ok && rPick.patientBoarded && rPick.pickupPawnIds.includes(vol1.id), 'send_pickup_team extracts patient');
    checkEq(sPick.shipLaunch.progress, 78, 'send_pickup_team delays reactor by -4%');
    check(vol1.hp < volHpBefore, 'Pickup volunteer takes real combat scrape during extraction');

    // 9c. hold_perimeter
    const sHold = makeSeededState('Board Hold', 17903, 0);
    sHold.shipLaunch = { active: true, progress: 82, nextWaveAt: 500, wavesSpawned: 3 };
    const patientH = sHold.pawns[0];
    patientH.downed = true;
    const dHold = createFinalWaveBoardingDilemma(sHold, { patientPawnId: patientH.id, waveNumber: 3 })!;
    const rHold = resolveFinalWaveBoardingChoice(sHold, dHold.id, 'hold_perimeter');
    check(rHold.ok && rHold.patientLeftBehind && !rHold.patientBoarded, 'hold_perimeter leaves stranded patient behind');
    checkEq(sHold.shipLaunch.progress, 86, 'hold_perimeter gains +4% reactor progress');
    check(
      sHold.pawns[1].thoughts.some((t) => t.id === 'boarding_left_behind'),
      'Leaving patient behind inflicts real survivor-guilt thought on crew'
    );
    const holdEpilogue = buildCampaignEpilogue(sHold);
    check(
      holdEpilogue.leftBehindNames.includes(patientH.name),
      'Epilogue records exact name of colonist left behind'
    );
  }

  // =========================================================================
  // 10. Split Clinic vs Ship Power Dilemma + Conditional Old-City Aid -> 3-Branch Epilogue (RF-043)
  // =========================================================================
  {
    // Branch 1: prioritize_ship -> cold_ascent
    const sB1 = makeSeededState('Power Cold', 17911, 0);
    sB1.shipLaunch = { active: true, progress: 80, nextWaveAt: 500, wavesSpawned: 3 };
    sB1.pawns[0].hp = 55;
    sB1.pawns[0].bleeding = 0.1;
    const dB1 = createPowerSplitDilemma(sB1);
    check(!dB1.oldCityAidAvailable, 'Old-city aid unavailable when no Echo Colony exists');
    const badAid = resolvePowerSplitChoice(sB1, 'coordinate_old_city_aid');
    check(!badAid.ok && badAid.reason === 'no_qualifying_echo_aid', 'Old-city aid strictly refused without qualifying Echo');

    const resB1 = resolvePowerSplitChoice(sB1, 'prioritize_ship');
    check(resB1.ok && resB1.branch === 'cold_ascent', 'prioritize_ship resolves to cold_ascent branch');
    checkEq(sB1.shipLaunch.progress, 94, 'prioritize_ship boosts reactor +14%');
    check(resB1.patientsHarmedIds.includes(sB1.pawns[0].id), 'Clinic brownout worsens patient condition');
    const epB1 = buildCampaignEpilogue(sB1);
    checkEq(epB1.endingKind, 'cold_ascent', 'Branch 1 epilogue is cold_ascent');

    // Branch 2: prioritize_clinic -> mercy_before_orbit
    const sB2 = makeSeededState('Power Mercy', 17912, 0);
    sB2.shipLaunch = { active: true, progress: 80, nextWaveAt: 500, wavesSpawned: 3 };
    sB2.pawns[0].hp = 45;
    sB2.pawns[0].downed = true;
    sB2.pawns[0].bleeding = 0.25;
    createPowerSplitDilemma(sB2);
    const resB2 = resolvePowerSplitChoice(sB2, 'prioritize_clinic');
    check(resB2.ok && resB2.branch === 'mercy_before_orbit', 'prioritize_clinic resolves to mercy_before_orbit');
    checkEq(sB2.shipLaunch.progress, 65, 'prioritize_clinic browns out reactor by -15%');
    check(!sB2.pawns[0].downed && sB2.pawns[0].hp === 65 && sB2.pawns[0].bleeding === 0, 'Clinic power stabilizes and heals patient');
    const epB2 = buildCampaignEpilogue(sB2);
    checkEq(epB2.endingKind, 'mercy_before_orbit', 'Branch 2 epilogue is mercy_before_orbit');

    // Branch 3: coordinate_old_city_aid -> shared_horizon (strictly conditional on real thriving allied Echo!)
    const sB3 = makeSeededState('Power Shared', 17913, 0);
    sB3.shipLaunch = { active: true, progress: 80, nextWaveAt: 500, wavesSpawned: 3 };
    sB3.pawns[0].hp = 50;
    sB3.pawns[0].bleeding = 0.2;

    // Abandoned Echo must NOT qualify
    sB3.echoColonies = [
      {
        id: 'echo_ghost',
        name: 'Ghost Hollow',
        biome: 'tundra',
        dayFounded: 1,
        dayArchived: 6,
        population: 0,
        wealth: 300,
        goodwill: 0,
        legacyBonus: 'Abandoned',
        status: 'abandoned',
        leaderName: null,
        stockpile: { wood: 10, steel: 40, stone: 10, meal: 0, medicine: 0, silver: 100 },
      },
    ];
    check(!evaluateOldCityPowerAid(sB3).available, 'Abandoned Echo cannot supply Old-City power aid');

    // Add real thriving allied Echo with real surplus
    sB3.echoColonies.push({
      id: 'echo_ally_power',
      name: 'Sunspire Legacy',
      biome: 'temperate',
      dayFounded: 1,
      dayArchived: 12,
      population: 4,
      wealth: 1400,
      goodwill: 72,
      legacyBonus: 'Ally',
      status: 'thriving',
      leaderName: 'Chief Nadia',
      stockpile: { wood: 90, steel: 90, stone: 40, meal: 30, medicine: 4, silver: 120 },
      chronicle: [],
    });

    const dB3 = createPowerSplitDilemma(sB3);
    check(dB3.oldCityAidAvailable && dB3.oldCityCandidate?.echoName === 'Sunspire Legacy', 'Qualifying Echo enables Old-City relay option');

    const resB3 = resolvePowerSplitChoice(sB3, 'coordinate_old_city_aid');
    check(resB3.ok && resB3.branch === 'shared_horizon', 'Old-City aid resolves to shared_horizon branch');
    checkEq(sB3.shipLaunch.progress, 88, 'Old-City aid advances reactor +8%');
    check(resB3.patientsStabilizedIds.includes(sB3.pawns[0].id), 'Old-City aid stabilizes clinic patients too');
    checkEq(sB3.echoColonies[1].stockpile!.steel, 65, 'Echo stockpile strictly deducted 25 Steel');
    checkEq(sB3.echoColonies[1].stockpile!.silver, 100, 'Echo stockpile strictly deducted 20 Silver');
    check(
      sB3.echoColonies[1].chronicle!.some((c) => c.includes('emergency power relay')),
      'Echo chronicle logs emergency power relay dispatch'
    );

    const epB3 = buildCampaignEpilogue(sB3);
    checkEq(epB3.endingKind, 'shared_horizon', 'Branch 3 epilogue is shared_horizon');
    checkEq(epB3.oldCityAllyName, 'Sunspire Legacy', 'Shared Horizon epilogue cites real Echo colony');
    checkEq(epB3.oldCityLeaderName, 'Chief Nadia', 'Shared Horizon epilogue cites real Echo leader');

    // Verify all 3 power-split branches produce distinct epilogues & survive save/reload
    const distinctBranches = new Set([epB1.endingKind, epB2.endingKind, epB3.endingKind]);
    checkEq(distinctBranches.size, 3, 'All 3 clinic-vs-ship power branches yield distinct epilogues');

    const reloadedB3 = roundTripSave(sB3);
    checkEq(ensureSettlementEndings(reloadedB3).powerBranch, 'shared_horizon', 'Power split branch survives save/reload');
    checkEq(ensureWorldLogistics(reloadedB3).version, 1, 'World logistics structure initializes cleanly post-reload');
  }

  return {
    assertions,
    detail:
      'World Day persistence & cross-migration cooldowns, 1-3 strict veteran filter, honest Echo reserves, ration debit vs unprovisioned risk, 2-path verified site discovery, raid/sabotage/stealth persistence & quiet-season evolution, leader debt forgiveness, Stay & Prosper, final-wave boarding & 3-branch power epilogues',
  };
}
