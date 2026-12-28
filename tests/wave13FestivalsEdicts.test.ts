import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  FESTIVAL_COOLDOWN_DAYS,
  adjustPatronSilver,
  advanceCalendarLifeStages,
  canHoldColonyFestival,
  computeColonyReserveFloor,
  deserializeCivicPolitics16,
  getCivicPolitics16State,
  getCraftResearchSpeedMultiplier,
  getEffectiveFestivalWorkMultiplier,
  getPatronSilver,
  isColonyFestivalDay,
  openPrivateEnterprise,
  produceEnterpriseStock,
  restockEnterpriseFromSurplus,
  serveEnterprisePatron,
  stepOrganicEnterprisesAndFestivals,
  triggerColonyFestival,
} from '../src/game/social/civicPolitics16';
import {
  applyPawnStress,
  getPawnPsychology,
  getRelation,
} from '../src/game/social/social';
import {
  COLONY_EDICT_CATALOG,
  MAX_ACTIVE_COLONY_EDICTS,
  applyDailyColonyEdictEffects,
  deserializeSocietyLegacy16,
  enactColonyEdict,
  getActiveColonyEdicts,
  getActiveEdictModifiers,
  getSocietyLegacy16State,
  registerHousehold,
  repealColonyEdict,
  type ColonyEdictId,
} from '../src/game/social/societyLegacy16';
import {
  deleteSaveSlot,
  exportSaveJson,
  importSaveJson,
  loadSaveSlot,
  saveNewColony,
} from '../src/game/storage';
import type { GameState, Pawn, StructureType } from '../src/game/types';

function makeColony(seed = 13012026): GameState {
  return runWithClock({ rng: seed, sequence: 91000, remainder: 0 }, () =>
    createInitialGameState(
      'Lanternwatch',
      'temperate',
      'chill',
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
}

function addColonist(
  s: GameState,
  id: string,
  name: string,
  opts: {
    age?: number;
    cooking?: number;
    trait?: string;
    faction?: Pawn['faction'];
    x?: number;
    y?: number;
  } = {}
): Pawn {
  const used = new Set(s.pawns.map((p) => p.name));
  const pawn = createColonist(opts.x ?? 25, opts.y ?? 25, s.pawns.length, 'pistol', used);
  pawn.id = id;
  pawn.name = name;
  pawn.faction = opts.faction ?? 'colony';
  pawn.age = opts.age ?? 28;
  pawn.isYouth = pawn.age < 18;
  pawn.trait = opts.trait ?? 'Social';
  pawn.traitDesc = 'Frontier settler.';
  pawn.mood = 72;
  pawn.joy = 55;
  pawn.social = 60;
  pawn.food = 85;
  pawn.rest = 85;
  pawn.bleeding = 0;
  pawn.downed = false;
  pawn.skills = {
    shooting: 5,
    melee: 5,
    construction: 6,
    mining: 5,
    growing: 5,
    cooking: opts.cooking ?? 5,
    medical: 5,
    intellectual: 5,
  };
  s.pawns.push(pawn);
  return pawn;
}

function placeStructure(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const maxHp = STRUCTURES[type].maxHp;
  s.tiles[y][x].terrain = 'grass';
  s.tiles[y][x].natural = 'none';
  s.tiles[y][x].structure = { type, hp: maxHp, maxHp };
  s.tiles[y][x].blueprint = null;
  s.tiles[y][x].fire = 0;
  markGridDirty(s);
}

function computeTotalSystemSilver(s: GameState, pawnIds: string[]): number {
  const store = getCivicPolitics16State(s);
  const treasury = Math.floor(s.resources.silver ?? 0);
  let patronTotal = 0;
  for (const id of pawnIds) {
    patronTotal += getPatronSilver(s, id);
  }
  let enterpriseTotal = 0;
  for (const ent of store.enterprises) {
    enterpriseTotal += ent.privateSilver;
  }
  return treasury + patronTotal + enterpriseTotal;
}

export function runWave13FestivalsEdictsTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`[wave13FestivalsEdicts] ${msg}`);
    assertions += 1;
  };

  localStorage.clear();

  // =========================================================================
  // 1. Organic Private Tavern & Hearth Cafe Enterprises + Strict Silver Conservation
  // =========================================================================
  {
    const s = makeColony(130101);
    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    check(crew.length >= 3, 'Expected at least 3 starting colonists');

    // Give distinct names & cooking skills so proprietor selection is deterministic & verifiable
    crew[0].name = 'Lina Vance';
    crew[0].skills.cooking = 11;
    crew[0].trait = 'Social';
    crew[0].roles.cook = true;
    crew[0].age = 31;
    crew[0].isYouth = false;

    crew[1].name = 'Dax Mercer';
    crew[1].skills.cooking = 9;
    crew[1].trait = 'Kind';
    crew[1].age = 29;
    crew[1].isYouth = false;

    crew[2].name = 'Sora Patel';
    crew[2].skills.cooking = 4;
    crew[2].age = 26;
    crew[2].isYouth = false;

    const visitor = addColonist(s, 'vis_trader_1', 'Corin Vale', {
      faction: 'visitor',
      age: 34,
      cooking: 3,
      x: 24,
      y: 24,
    });
    const allPawnIds = [...crew.map((p) => p.id), visitor.id];

    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    placeStructure(s, cx, cy, 'tavern_bar');
    placeStructure(s, cx + 2, cy, 'hearth_cafe');

    // Negative 1: Day < 4 guard (must NOT open enterprises on Day 3)
    s.day = 3;
    s.resources.meal = 40;
    s.resources.raw_food = 40;
    s.resources.wood = 80;
    s.resources.silver = 100;
    const earlyStep = stepOrganicEnterprisesAndFestivals(s);
    check(earlyStep.skipped && earlyStep.reason === 'early_days_guard', 'Must not open enterprises before Day 4');
    check(
      (s as GameState & { civicPolitics16?: unknown }).civicPolitics16 === undefined,
      'Must not allocate civicPolitics16 before Day 4'
    );

    // Negative 2: Tight food buffer (< pop * 3 meals) prevents organic opening on Day 4
    s.day = 4;
    s.resources.meal = crew.length * 3 - 1;
    const tightFoodStep = stepOrganicEnterprisesAndFestivals(s, { allowAutoFestival: false });
    check(tightFoodStep.openedEnterprises.length === 0, 'Must refuse organic enterprise opening when meals < pop * 3');

    // Negative 3: Zero silver anywhere (neither purse nor treasury surplus above 20Ag) -> NO free silver minting!
    s.day = 5;
    s.resources.meal = crew.length * 4;
    s.resources.silver = 15; // Below 20Ag treasury floor
    const brokeStep = stepOrganicEnterprisesAndFestivals(s, { allowAutoFestival: false });
    check(brokeStep.openedEnterprises.length === 0, 'Must not mint free startup silver when purses & treasury surplus are empty');

    // Positive: Fund real private purses & surplus treasury, advance to Day 6 -> organic opening + service!
    s.day = 6;
    s.resources.silver = 90;
    s.resources.meal = crew.length * 5;
    s.resources.raw_food = 45;
    s.resources.wood = 80;
    adjustPatronSilver(s, crew[0].id, 24);
    adjustPatronSilver(s, crew[1].id, 22);
    adjustPatronSilver(s, crew[2].id, 30);
    adjustPatronSilver(s, visitor.id, 25);

    const silverBeforeOpen = computeTotalSystemSilver(s, allPawnIds);
    const openStep = stepOrganicEnterprisesAndFestivals(s, { allowAutoFestival: false });
    const silverAfterOpen = computeTotalSystemSilver(s, allPawnIds);

    check(!openStep.skipped, 'Day 6 organic enterprise step should run');
    check(openStep.openedEnterprises.length === 2, `Expected 2 organic enterprises (tavern + cafe), got ${openStep.openedEnterprises.length}`);
    const tavern = openStep.openedEnterprises.find((e) => e.venueType === 'tavern_bar');
    const cafe = openStep.openedEnterprises.find((e) => e.venueType === 'hearth_cafe');
    check(Boolean(tavern && tavern.name === "Lina's Lantern Tavern"), `Expected Lina's Lantern Tavern, got ${tavern?.name}`);
    check(Boolean(cafe && cafe.name === "Dax's Hearth Bakery"), `Expected Dax's Hearth Bakery, got ${cafe?.name}`);
    check(tavern!.proprietorId === crew[0].id, 'Highest cooking/social colonist should own Lantern Tavern');
    check(cafe!.proprietorId === crew[1].id, 'Second highest cooking/social colonist should own Hearth Bakery');
    check(openStep.restockedCount >= 2, 'Organic enterprises should restock from colony surplus');
    check(openStep.craftedUnits >= 2, 'Organic enterprises should craft real stock from purchased ingredients');
    check(openStep.patronsServed >= 2, 'Organic enterprises should serve paying patrons (colonists/visitors)');
    check(openStep.silverTransferred > 0, 'Organic operations should transfer real silver');
    check(
      silverAfterOpen === silverBeforeOpen,
      `STRICT SILVER CONSERVATION VIOLATED on open+serve: before=${silverBeforeOpen}, after=${silverAfterOpen}`
    );

    // Idempotent day-guard: calling again on Day 6 must skip & never spawn duplicates
    const dupStep = stepOrganicEnterprisesAndFestivals(s, { allowAutoFestival: false });
    check(dupStep.skipped && dupStep.reason === 'already_stepped_today', 'Same-day repeat must be idempotently skipped');
    check(getCivicPolitics16State(s).enterprises.length === 2, 'Repeat step must never duplicate enterprises');
    check(computeTotalSystemSilver(s, allPawnIds) === silverBeforeOpen, 'Repeat step must preserve exact total silver');

    // Advance to Day 7 via daily lifecycle (advanceCalendarLifeStages without daysElapsed) -> continues operating cleanly
    s.day = 7;
    const beforeDay7Silver = computeTotalSystemSilver(s, allPawnIds);
    advanceCalendarLifeStages(s);
    const afterDay7Silver = computeTotalSystemSilver(s, allPawnIds);
    check(getCivicPolitics16State(s).enterprises.length === 2, 'Day 7 daily tick must not duplicate existing tavern/cafe');
    check(
      afterDay7Silver === beforeDay7Silver,
      `STRICT SILVER CONSERVATION VIOLATED on Day 7 daily tick: before=${beforeDay7Silver}, after=${afterDay7Silver}`
    );
  }

  // =========================================================================
  // 2. Scheduled Frontier Festivals & Victory / Harvest Feasts
  // =========================================================================
  {
    const s = makeColony(130202);
    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const extra = addColonist(s, 'fest_extra_1', 'Maren Holt', { age: 30, cooking: 6 });
    const allColony = [...crew, extra];
    const pop = allColony.length; // 4 colonists -> base cost = floor(4*0.75) = 3, reserve = 8

    // Register two distinct households to verify inter-household contact
    const hA = registerHousehold(s, {
      householdId: 'house_north',
      name: 'North Hearth',
      origin: 'founders',
      memberIds: [allColony[0].id, allColony[1].id],
    });
    const hB = registerHousehold(s, {
      householdId: 'house_river',
      name: 'River Kin',
      origin: 'riverfolk',
      memberIds: [allColony[2].id, allColony[3].id],
    });
    check(hA.ok && hB.ok, 'Households should register cleanly');

    s.day = 6;
    const expectedCost = Math.max(2, Math.floor(pop * 0.75));
    const expectedReserve = pop * 2;

    // Negative 1: Refuses when food buffer is tight (meals - cost < pop * 2)
    s.resources.meal = expectedCost + expectedReserve - 1;
    const tightElig = canHoldColonyFestival(s, 'harvest_feast');
    check(!tightElig.allowed && tightElig.reason.startsWith('insufficient_meal_surplus'), 'Must refuse festival when food buffer is tight');
    const tightRes = triggerColonyFestival(s, 'harvest_feast');
    check(!tightRes.ok && s.resources.meal === expectedCost + expectedReserve - 1, 'Failed festival must not consume meals');

    // Negative 2: Refuses during active raid
    s.resources.meal = expectedCost + expectedReserve + 12;
    const raider = addColonist(s, 'raider_test_1', 'Ironjaw', { faction: 'raider', x: 10, y: 10 });
    const raidElig = canHoldColonyFestival(s, 'victory_toast');
    check(!raidElig.allowed && raidElig.emergencyBlockers.includes('active_raid'), 'Must refuse festival during active raid');
    raider.dead = true;

    // Negative 3: Refuses during active fire
    s.tiles[12][12].fire = 0.7;
    const fireElig = canHoldColonyFestival(s, 'winter_hearth');
    check(!fireElig.allowed && fireElig.emergencyBlockers.includes('active_fire'), 'Must refuse festival during active fire');
    s.tiles[12][12].fire = 0;

    // Negative 4: Refuses during medical emergency (downed/bleeding)
    allColony[0].bleeding = 0.6;
    const medElig = canHoldColonyFestival(s, 'founding_day');
    check(!medElig.allowed && medElig.emergencyBlockers.includes('medical_emergency'), 'Must refuse festival during bleeding emergency');
    allColony[0].bleeding = 0;

    // Positive: Trigger Harvest Feast under safe surplus conditions
    for (const p of allColony) {
      p.mood = 62;
      applyPawnStress(s, p, 45, 'Pre-festival frontier fatigue');
    }
    const mealsBefore = s.resources.meal;
    const stressBefore = getPawnPsychology(allColony[0]).stress;
    const integrationBefore = getSocietyLegacy16State(s).localCulture.integrationEvents;
    const newsBefore = s.campNews?.entries?.length ?? 0;

    const feast = triggerColonyFestival(s, 'harvest_feast');
    check(feast.ok && Boolean(feast.festival), `Harvest Feast should succeed: ${feast.reason}`);
    check(feast.festival!.mealsSpent === expectedCost, `Expected meal cost ${expectedCost}, got ${feast.festival!.mealsSpent}`);
    check(s.resources.meal === mealsBefore - expectedCost, 'Festival must deduct exact real meals from colony stock');
    check(isColonyFestivalDay(s), 'Current day should be flagged as festival day');

    for (const p of allColony) {
      const thought = p.thoughts.find((t) => t.id === 'colony_festival');
      check(Boolean(thought && thought.moodDelta === 10), `Expected +10 colony_festival mood thought on ${p.name}`);
      check(
        p.speechBubble?.text === '🥂 To the frontier!',
        `Expected festive speech bubble on ${p.name}, got ${p.speechBubble?.text}`
      );
      check(p.memories?.some((m) => m.kind === 'feast'), `Expected lasting feast memory on ${p.name}`);
    }

    const stressAfter = getPawnPsychology(allColony[0]).stress;
    check(stressBefore - stressAfter === 22, `Expected CK3 stress reduction of 22, got ${stressBefore - stressAfter}`);

    const society = getSocietyLegacy16State(s);
    check(
      feast.festival!.contactsRecorded >= 1 && society.localCulture.integrationEvents > integrationBefore,
      'Festival must record inter-household contact via recordInterHouseholdContact'
    );
    check(
      society.households.house_north.interminglingCount >= 1 &&
        society.households.house_river.interminglingCount >= 1,
      'Both participating households must record festival intermingling'
    );
    check(
      (s.campNews?.entries?.length ?? 0) > newsBefore &&
        s.campNews!.entries[0].title.includes('Harvest Feast'),
      'Festival must log a crisp announce camp news beat'
    );

    // Cooldown enforcement (< 5 days blocked, >= 5 days allowed)
    s.day = 6 + FESTIVAL_COOLDOWN_DAYS - 1; // Day 10 (4 days later)
    const coolElig = canHoldColonyFestival(s, 'victory_toast');
    check(!coolElig.allowed && coolElig.cooldownRemainingDays === 1, 'Must enforce 5-day festival cooldown');
    const coolFail = triggerColonyFestival(s, 'victory_toast');
    check(!coolFail.ok, 'Festival during 5-day cooldown must be rejected');

    // Day 11 (5 days later) -> Victory Toast succeeds!
    s.day = 6 + FESTIVAL_COOLDOWN_DAYS;
    const toast = triggerColonyFestival(s, 'victory_toast');
    check(toast.ok && toast.festival?.kind === 'victory_toast', 'Victory Toast should succeed after 5-day cooldown');

    // Auto-scheduled festival via stepOrganicEnterprisesAndFestivals on victory milestone
    s.day += FESTIVAL_COOLDOWN_DAYS;
    s.resources.meal = 40;
    s.stats.raidersDefeated = 3;
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    placeStructure(s, cx, cy, 'tavern_bar');
    const autoStep = stepOrganicEnterprisesAndFestivals(s);
    check(
      autoStep.festivalTriggered?.kind === 'victory_toast',
      'stepOrganicEnterprisesAndFestivals should organically celebrate Victory Toast after defeating raiders'
    );
  }

  // =========================================================================
  // 3. Colony Edicts With Genuine Tradeoffs, Max-2 Cap & Save/Reload < 120 KB
  // =========================================================================
  {
    const s = makeColony(130303);
    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const extra = addColonist(s, 'edict_p4', 'Taro Lin', { age: 27, cooking: 7 });
    const allColony = [...crew, extra];
    const pop = allColony.length;
    s.day = 8;
    s.resources.meal = 50;
    s.resources.raw_food = 50;
    s.resources.wood = 90;
    s.resources.silver = 120;

    // Baseline: zero edicts -> neutral modifiers & zero allocation of societyLegacy16
    const baseMods = getActiveEdictModifiers(s);
    check(baseMods.activeEdicts.length === 0, 'Baseline must have 0 active edicts');
    check(
      baseMods.innAttractionMult === 1.0 &&
        baseMods.tavernJoyBonus === 0 &&
        baseMods.extraMealReservePerColonist === 0 &&
        baseMods.combatReadinessMult === 1.0 &&
        baseMods.raidSurpriseReduction === 0 &&
        baseMods.dailyStressDelta === 0 &&
        baseMods.dailyMoodDelta === 0 &&
        baseMods.craftQualityBonus === 0 &&
        baseMods.craftSpeedMult === 1.0 &&
        baseMods.festivalCostMult === 1.0 &&
        baseMods.festivalDayWorkOutputMult === 1.0,
      'Baseline edict modifiers must all be neutral'
    );
    check(
      (s as GameState & { societyLegacy16?: unknown }).societyLegacy16 === undefined,
      'Reading neutral edict modifiers must not allocate societyLegacy16'
    );
    check(Object.keys(COLONY_EDICT_CATALOG).length === 4, 'Catalog must define all 4 Colony Edicts');

    // Edict 1: open_hearth_hospitality (+25% inn attraction, +4 tavern joy, BUT +1 meal reserve/colonist)
    const baseMealFloor = computeColonyReserveFloor(s).meal;
    const baseFestReserve = canHoldColonyFestival(s).requiredMealReserve;
    const e1 = enactColonyEdict(s, 'open_hearth_hospitality');
    check(e1.ok && e1.activeEdicts.length === 1, 'Enacting open_hearth_hospitality must succeed');
    check(
      e1.modifiers.innAttractionMult === 1.25 &&
        e1.modifiers.tavernJoyBonus === 4 &&
        e1.modifiers.extraMealReservePerColonist === 1,
      'open_hearth_hospitality modifiers must reflect both upside and downside'
    );
    check(
      computeColonyReserveFloor(s).meal === baseMealFloor + pop,
      'open_hearth_hospitality must raise colony meal reserve floor by +1 per colonist'
    );
    check(
      canHoldColonyFestival(s).requiredMealReserve === baseFestReserve + pop,
      'open_hearth_hospitality must raise festival meal reserve requirement by +1 per colonist'
    );

    // Verify +4 tavern joy bonus in real serveEnterprisePatron
    const opened = openPrivateEnterprise(s, {
      proprietorId: allColony[0].id,
      name: "Bram's Hearth Bar",
      kind: 'tavern',
      venueType: 'tavern_bar',
      location: { x: 20, y: 20 },
      startingSilver: 30,
    });
    check(opened.ok && Boolean(opened.enterprise), 'Test tavern open should succeed');
    restockEnterpriseFromSurplus(s, opened.enterprise!.id, { raw_food: 2, wood: 2 });
    produceEnterpriseStock(s, opened.enterprise!.id, 'spiced_brew', 2);
    adjustPatronSilver(s, allColony[1].id, 20);
    allColony[1].joy = 50;
    const serveWithEdict = serveEnterprisePatron(s, opened.enterprise!.id, allColony[1].id, 'spiced_brew');
    check(serveWithEdict.ok, 'Serving patron with edict active should succeed');
    // spiced_brew base joyGain=18 + open_hearth_hospitality tavernJoyBonus=4 => +22 joy (50 -> 72)
    check(allColony[1].joy === 72, `Expected joy 72 (50+18+4), got ${allColony[1].joy}`);

    // Duplicate enact rejected
    const dupEnact = enactColonyEdict(s, 'open_hearth_hospitality');
    check(!dupEnact.ok && dupEnact.reason === 'already_active', 'Duplicate edict enact must be rejected');

    // Edict 2: double_watch_shifts (+15% combat readiness, -10% raid surprise, BUT +8 daily stress & -4 mood)
    const e2 = enactColonyEdict(s, 'double_watch_shifts');
    check(e2.ok && e2.activeEdicts.length === MAX_ACTIVE_COLONY_EDICTS, 'Second edict should succeed up to max 2');
    check(
      e2.modifiers.combatReadinessMult === 1.15 &&
        e2.modifiers.raidSurpriseReduction === 0.1 &&
        e2.modifiers.dailyStressDelta === 8 &&
        e2.modifiers.dailyMoodDelta === -4,
      'double_watch_shifts modifiers must reflect genuine upside & downside'
    );

    // Max-2 cap enforced: enacting a 3rd edict must fail
    const e3Blocked = enactColonyEdict(s, 'guild_craft_standards');
    check(
      !e3Blocked.ok && e3Blocked.reason === 'max_edicts_reached' && e3Blocked.activeEdicts.length === 2,
      'Must strictly enforce max 2 simultaneous active edicts'
    );

    // Apply daily double_watch_shifts tradeoff: +8 stress & -4 mood, idempotent per day!
    const preWatchStress = getPawnPsychology(allColony[0]).stress;
    const preWatchMood = allColony[0].mood;
    const daily1 = applyDailyColonyEdictEffects(s);
    check(daily1.applied && daily1.affectedCount === pop, 'Daily edict effects should apply to all living adults');
    check(
      getPawnPsychology(allColony[0]).stress === preWatchStress + 8,
      `double_watch_shifts must inflict +8 daily stress (got ${getPawnPsychology(allColony[0]).stress - preWatchStress})`
    );
    check(
      allColony[0].mood === preWatchMood - 4 &&
        allColony[0].thoughts.some((t) => t.id === 'edict_double_watch' && t.moodDelta === -4),
      'double_watch_shifts must apply -4 mood & thought'
    );
    const dailyRepeat = applyDailyColonyEdictEffects(s);
    check(!dailyRepeat.applied, 'Daily edict effects must be idempotent within the same day');
    check(
      getPawnPsychology(allColony[0]).stress === preWatchStress + 8,
      'Same-day repeat must NOT double-apply stress penalty'
    );

    // Repeal both, verify inactive repeal fails, then test Edict 3 (guild_craft_standards) & Edict 4 (festival_charter)
    const r1 = repealColonyEdict(s, 'open_hearth_hospitality');
    const r2 = repealColonyEdict(s, 'double_watch_shifts');
    check(r1.ok && r2.ok && getActiveColonyEdicts(s).length === 0, 'Repealing active edicts must succeed');
    const rMissing = repealColonyEdict(s, 'double_watch_shifts');
    check(!rMissing.ok && rMissing.reason === 'not_active', 'Repealing an inactive edict must return not_active');

    // Edict 3: guild_craft_standards (+10% quality, BUT -12% craft speed)
    const baseSpeed = getCraftResearchSpeedMultiplier(s, 'construction');
    const e3 = enactColonyEdict(s, 'guild_craft_standards');
    check(
      e3.ok && e3.modifiers.craftQualityBonus === 0.1 && e3.modifiers.craftSpeedMult === 0.88,
      'guild_craft_standards must grant +10% craft quality & -12% craft speed'
    );
    const guildSpeed = getCraftResearchSpeedMultiplier(s, 'construction');
    check(
      Math.abs(guildSpeed - Number((baseSpeed * 0.88).toFixed(4))) < 0.001,
      `getCraftResearchSpeedMultiplier should reflect -12% craft speed (${baseSpeed} -> ${guildSpeed})`
    );

    // Edict 4: festival_charter (cheaper/stronger festivals & +5 bond gain, BUT -8% work output on festival days)
    const e4 = enactColonyEdict(s, 'festival_charter');
    check(
      e4.ok &&
        e4.modifiers.festivalCostMult === 0.75 &&
        e4.modifiers.festivalMoodBonus === 3 &&
        e4.modifiers.festivalStressReliefBonus === 6 &&
        e4.modifiers.festivalBondGainBonus === 5 &&
        e4.modifiers.festivalDayWorkOutputMult === 0.92,
      'festival_charter must expose cheaper/stronger festival upsides & -8% festival-day work downside'
    );
    check(getEffectiveFestivalWorkMultiplier(s) === 1.0, 'Non-festival day work multiplier must be 1.0');

    // Trigger festival with festival_charter active -> cheaper meals, +13 mood, -28 stress, +9 relation, 0.92 work mult
    s.day = 10;
    s.resources.meal = 40;
    applyPawnStress(s, allColony[0], 50, 'Workshop deadline');
    const relBefore = getRelation(s, allColony[0].id, allColony[1].id).opinion;
    const stressPreCharter = getPawnPsychology(allColony[0]).stress;
    const charterFest = triggerColonyFestival(s, 'founding_day');
    check(charterFest.ok && Boolean(charterFest.festival), 'Festival under festival_charter must succeed');
    // For pop=4: baseCost=3, floor(3*0.75)=2 (vs 3 without charter)
    check(charterFest.festival!.mealsSpent === 2, `Expected discounted cost 2 meals under festival_charter, got ${charterFest.festival!.mealsSpent}`);
    check(charterFest.festival!.moodBonusApplied === 13, `Expected +13 mood bonus under festival_charter, got ${charterFest.festival!.moodBonusApplied}`);
    check(
      stressPreCharter - getPawnPsychology(allColony[0]).stress === 28,
      'Expected -28 stress relief under festival_charter'
    );
    check(
      getRelation(s, allColony[0].id, allColony[1].id).opinion - relBefore >= 9,
      'Expected +9 bond gain (4 base + 5 charter) under festival_charter'
    );
    check(
      getEffectiveFestivalWorkMultiplier(s) === 0.92,
      'Festival day work multiplier must drop to 0.92 (-8%) when festival_charter is active'
    );
    s.day = 11;
    check(
      getEffectiveFestivalWorkMultiplier(s) === 1.0,
      'Work multiplier must return to 1.0 the day after the festival'
    );

    // =========================================================================
    // 4. Save / Reload Round-Trip & Strict < 120 KB Save Budget + Corrupt Payload Safety
    // =========================================================================
    const saved = saveNewColony(s);
    check(saved.ok && Boolean(s.colonyId), `saveNewColony should succeed: ${saved.error ?? ''}`);
    const exported = exportSaveJson(s.colonyId!);
    check(Boolean(exported), 'exportSaveJson should return serialized save');
    const saveBytes = new TextEncoder().encode(exported!).length;
    const saveKb = saveBytes / 1024;
    check(saveKb < 120, `Save payload exceeded 120 KB budget: ${saveKb.toFixed(1)} KB`);

    deleteSaveSlot(s.colonyId!);
    const imported = importSaveJson(exported!);
    check(imported.ok && Boolean(imported.colonyId), `importSaveJson should succeed: ${imported.error ?? ''}`);
    const loaded = loadSaveSlot(imported.colonyId!);
    check(Boolean(loaded), 'loadSaveSlot should restore colony');

    const loadedEdicts = getActiveColonyEdicts(loaded!).map((e) => e.id);
    check(
      loadedEdicts.length === 2 &&
        loadedEdicts.includes('guild_craft_standards') &&
        loadedEdicts.includes('festival_charter'),
      `Active edicts must survive save/reload (got ${loadedEdicts.join(',')})`
    );
    const loadedMods = getActiveEdictModifiers(loaded!);
    check(
      loadedMods.craftSpeedMult === 0.88 && loadedMods.festivalCostMult === 0.75,
      'Edict modifiers must be intact after reload'
    );
    const loadedCivic = getCivicPolitics16State(loaded!);
    check(loadedCivic.enterprises.length === 1 && loadedCivic.enterprises[0].venueType === 'tavern_bar', 'Enterprise must survive save/reload');
    check(loadedCivic.lastFestivalDay === 10 && (loadedCivic.festivalHistory?.length ?? 0) === 1, 'Festival history & cooldown must survive save/reload');

    // Corrupt payload sanitization (oversized/duplicate/invalid edicts capped to 2 valid)
    const sanitizedSoc = deserializeSocietyLegacy16({
      version: 1,
      serial: 5,
      colonyEdicts: [
        { id: 'not_real_edict', enactedDay: 2 },
        { id: 'double_watch_shifts', enactedDay: 3 },
        { id: 'double_watch_shifts', enactedDay: 4 },
        { id: 'guild_craft_standards', enactedDay: 5 },
        { id: 'festival_charter', enactedDay: 6 },
      ],
    });
    const cleanEdictIds: ColonyEdictId[] = (sanitizedSoc.colonyEdicts ?? []).map((e) => e.id);
    check(
      cleanEdictIds.length === 2 &&
        cleanEdictIds[0] === 'double_watch_shifts' &&
        cleanEdictIds[1] === 'guild_craft_standards',
      `Corrupt edict list must sanitize to max 2 unique valid edicts, got ${cleanEdictIds.join(',')}`
    );

    const sanitizedCiv = deserializeCivicPolitics16({
      version: 1,
      serial: 9,
      lastFestivalDay: 14,
      festivalHistory: [
        { id: 'bad', kind: 'fake_party', day: 2 },
        { id: 'fest_1', kind: 'winter_hearth', day: 14, mealsSpent: 3, participantIds: ['p1'] },
      ],
    });
    check(
      sanitizedCiv.lastFestivalDay === 14 && sanitizedCiv.festivalHistory?.length === 1,
      'Corrupt festivalHistory entries must be filtered safely on deserialize'
    );

    if (imported.colonyId) deleteSaveSlot(imported.colonyId);

    return {
      assertions,
      detail: `organic tavern/cafe conservation, 4 festivals + cooldown/emergency guards, 4 colony edicts (max 2), save ${saveKb.toFixed(1)} KB`,
    };
  }
}
