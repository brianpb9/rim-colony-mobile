import fs from 'node:fs';
import path from 'node:path';
import {
  DAYS_PER_TOWN_SEASON,
  DAYS_PER_TOWN_YEAR,
  INVITED_NEIGHBOR_GOODWILL_BOOST,
  LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES,
  MAX_CHAPTERS_PER_MEMOIR,
  MAX_FESTIVAL_MORALE_BOOST,
  MAX_LIVING_MEMOIRS,
  MAX_MEMORIAL_EPITAPHS,
  MEMOIR_KIND_LABELS,
  MEMOIR_MILESTONE_KINDS,
  MILESTONE_CEREMONY_IDS,
  MIN_FESTIVAL_MORALE_BOOST,
  SEASONAL_FESTIVAL_IDS,
  TOWN_FESTIVAL_CATALOG,
  TOWN_FESTIVAL_IDS,
  TOWN_FESTIVAL_RESOURCE_KEYS,
  TOWN_SEASONS,
  TOWN_SEASON_LABELS,
  buildLivingTownAiMindDigest,
  canHostTownFestival,
  createLivingTownMemoirsState,
  createTownFestivalSupplyPool,
  deserializeLivingTownMemoirs,
  formatTownChronicleDigest,
  getColonistBiography,
  getFestivalCooldownRemaining,
  getLivingTownMemoirsSaveBytes,
  getLivingTownMemoirsSummary,
  getSeasonalFestivalForSeason,
  hostTownFestival,
  listLivingMemoirs,
  listMemorialHallEpitaphs,
  recordColonistMemoirMilestone,
  resolveTownSeason,
  serializeLivingTownMemoirs,
  stepTownFestivalsDaily,
  type LivingTownMemoirsState,
  type MemoirMilestoneKind,
  type TownFestivalId,
  type TownFestivalSupplyPool,
} from '../src/game/systems/livingTownMemoirs';

const SNAKE_CASE_REGEX = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;

function makeRichSupplies(): TownFestivalSupplyPool {
  return createTownFestivalSupplyPool({
    meal: 500,
    wood: 1000,
    silver: 2500,
  });
}

function poolSnap(pool: Readonly<TownFestivalSupplyPool>): string {
  return JSON.stringify(TOWN_FESTIVAL_RESOURCE_KEYS.map((k) => [k, Math.floor(pool[k] ?? 0)]));
}

function utf8Bytes(str: string): number {
  return new TextEncoder().encode(str).length;
}

export function runWave52LivingTownMemoirsTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const failures: string[] = [];

  const check = (cond: boolean, label: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(`FAIL: ${label}`);
    }
  };

  const originalMathRandom = Math.random;
  Math.random = () => {
    throw new Error('Non-seeded RNG call detected during Wave 52 Living Town Memoirs tests!');
  };

  try {
    // =========================================================================
    // 1. Catalog Integrity: 4 Seasonal Grand Festivals + 3 Milestone Ceremonies
    // =========================================================================
    check(SEASONAL_FESTIVAL_IDS.length === 4, 'Exactly 4 Seasonal Grand Festivals defined');
    check(MILESTONE_CEREMONY_IDS.length === 3, 'Exactly 3 Milestone Ceremonies defined');
    check(TOWN_FESTIVAL_IDS.length === 7, 'Exactly 7 total Town Festivals & Ceremonies defined');

    check(
      TOWN_FESTIVAL_CATALOG.spring_blossom_fair.name === 'Spring Blossom Fair' &&
        TOWN_FESTIVAL_CATALOG.spring_blossom_fair.season === 'spring',
      'Spring Blossom Fair bound to spring'
    );
    check(
      TOWN_FESTIVAL_CATALOG.midsummer_harvest_revel.name === 'Mid-Summer Harvest Revel' &&
        TOWN_FESTIVAL_CATALOG.midsummer_harvest_revel.season === 'summer',
      'Mid-Summer Harvest Revel bound to summer'
    );
    check(
      TOWN_FESTIVAL_CATALOG.autumn_lantern_parade.name === 'Autumn Lantern Parade' &&
        TOWN_FESTIVAL_CATALOG.autumn_lantern_parade.season === 'autumn',
      'Autumn Lantern Parade bound to autumn'
    );
    check(
      TOWN_FESTIVAL_CATALOG.winter_hearth_solstice.name === 'Winter Hearth Solstice' &&
        TOWN_FESTIVAL_CATALOG.winter_hearth_solstice.season === 'winter',
      'Winter Hearth Solstice bound to winter'
    );
    check(
      TOWN_FESTIVAL_CATALOG.grand_wedding_banquet.name === 'Grand Wedding Banquet' &&
        TOWN_FESTIVAL_CATALOG.grand_wedding_banquet.season === null,
      'Grand Wedding Banquet is an any-season milestone ceremony'
    );
    check(
      TOWN_FESTIVAL_CATALOG.schoolhouse_graduation_feast.name === 'Schoolhouse Graduation Feast' &&
        TOWN_FESTIVAL_CATALOG.schoolhouse_graduation_feast.season === null,
      'Schoolhouse Graduation Feast is an any-season milestone ceremony'
    );
    check(
      TOWN_FESTIVAL_CATALOG.alien_tech_exhibition.name === 'Alien Tech Exhibition' &&
        TOWN_FESTIVAL_CATALOG.alien_tech_exhibition.season === null,
      'Alien Tech Exhibition is an any-season milestone ceremony'
    );

    const visualThemes = new Set<string>();
    for (const id of TOWN_FESTIVAL_IDS) {
      const spec = TOWN_FESTIVAL_CATALOG[id];
      visualThemes.add(spec.visualTheme);
      check(
        spec.cost.meal > 0 && spec.cost.wood > 0 && spec.cost.silver > 0,
        `${spec.name} requires positive real meal, wood, and silver costs (zero freebies)`
      );
      check(
        spec.baseMoraleBoost >= MIN_FESTIVAL_MORALE_BOOST &&
          spec.baseMoraleBoost <= MAX_FESTIVAL_MORALE_BOOST,
        `${spec.name} base morale boost (${spec.baseMoraleBoost}) is within +6..+12`
      );
      check(
        spec.neighborGoodwillBoost === INVITED_NEIGHBOR_GOODWILL_BOOST &&
          INVITED_NEIGHBOR_GOODWILL_BOOST === 5,
        `${spec.name} grants +5 invited neighbor goodwill`
      );
      check(spec.cooldownDays >= 5, `${spec.name} enforces meaningful cooldown (${spec.cooldownDays}d)`);
      check(
        !SNAKE_CASE_REGEX.test(spec.name) &&
          !SNAKE_CASE_REGEX.test(spec.shortLabel) &&
          !SNAKE_CASE_REGEX.test(spec.spectacleBanner) &&
          !SNAKE_CASE_REGEX.test(spec.description),
        `${spec.name} catalog strings have zero raw snake_case leaks`
      );
    }
    check(visualThemes.size === 7, 'All 7 festivals expose distinct visual themes for renderer');

    for (const season of TOWN_SEASONS) {
      const mapped = getSeasonalFestivalForSeason(season);
      check(
        TOWN_FESTIVAL_CATALOG[mapped].season === season,
        `getSeasonalFestivalForSeason(${season}) maps back to ${season}`
      );
      check(
        !SNAKE_CASE_REGEX.test(TOWN_SEASON_LABELS[season]),
        `Season label for ${season} is plain English`
      );
    }

    // Calendar helper aligns with RimFront 3-day seasons / 12-day year
    check(DAYS_PER_TOWN_SEASON === 3 && DAYS_PER_TOWN_YEAR === 12, 'RimFront 3d season / 12d year');
    check(resolveTownSeason(1).season === 'spring' && resolveTownSeason(1).year === 1, 'Day 1 = Spring Y1');
    check(resolveTownSeason(4).season === 'summer' && resolveTownSeason(4).dayInSeason === 1, 'Day 4 = Summer Day 1');
    check(resolveTownSeason(7).season === 'autumn', 'Day 7 = Autumn');
    check(resolveTownSeason(10).season === 'winter', 'Day 10 = Winter');
    check(resolveTownSeason(13).season === 'spring' && resolveTownSeason(13).year === 2, 'Day 13 = Spring Y2');

    // =========================================================================
    // 2. Real Costs & Strict Atomic Shortfall Rejection (Zero Freebies)
    // =========================================================================
    const shortfallState = createLivingTownMemoirsState(5202, 1, 'spring');
    const beforeStateJson = serializeLivingTownMemoirs(shortfallState);

    // Short Meals only
    const shortMealPool = createTownFestivalSupplyPool({ meal: 5, wood: 500, silver: 500 });
    const shortMealSnap = poolSnap(shortMealPool);
    const shortMealRes = hostTownFestival(shortfallState, 'spring_blossom_fair', shortMealPool, {
      participants: ['Elena Vance', 'Marcus Hale'],
    });
    check(!shortMealRes.ok && shortMealRes.errorCode === 'insufficient_supplies', 'Short meals rejected');
    check(
      shortMealRes.shortfalls.length === 1 &&
        shortMealRes.shortfalls[0].resource === 'meal' &&
        shortMealRes.shortfalls[0].missing === 5,
      'Exact meal shortfall reported (missing 5 Meals)'
    );
    check(poolSnap(shortMealPool) === shortMealSnap, 'Zero partial supply debit on meal shortfall');
    check(
      serializeLivingTownMemoirs(shortfallState) === beforeStateJson,
      'Zero state mutation on meal shortfall'
    );

    // Short Wood only
    const shortWoodPool = createTownFestivalSupplyPool({ meal: 50, wood: 10, silver: 500 });
    const shortWoodSnap = poolSnap(shortWoodPool);
    const shortWoodRes = hostTownFestival(shortfallState, 'spring_blossom_fair', shortWoodPool, {
      participants: ['Elena Vance', 'Marcus Hale'],
    });
    check(!shortWoodRes.ok && shortWoodRes.errorCode === 'insufficient_supplies', 'Short wood rejected');
    check(
      shortWoodRes.shortfalls.length === 1 && shortWoodRes.shortfalls[0].resource === 'wood',
      'Exact wood shortfall reported'
    );
    check(poolSnap(shortWoodPool) === shortWoodSnap, 'Zero partial supply debit on wood shortfall');

    // Short Silver only
    const shortSilverPool = createTownFestivalSupplyPool({ meal: 50, wood: 100, silver: 20 });
    const shortSilverSnap = poolSnap(shortSilverPool);
    const shortSilverRes = hostTownFestival(shortfallState, 'spring_blossom_fair', shortSilverPool, {
      participants: ['Elena Vance', 'Marcus Hale'],
    });
    check(!shortSilverRes.ok && shortSilverRes.errorCode === 'insufficient_supplies', 'Short silver rejected');
    check(
      shortSilverRes.shortfalls.length === 1 && shortSilverRes.shortfalls[0].resource === 'silver',
      'Exact silver shortfall reported'
    );
    check(poolSnap(shortSilverPool) === shortSilverSnap, 'Zero partial supply debit on silver shortfall');

    // Negative / NaN supply values treated safely as 0
    const badPool: TownFestivalSupplyPool = { meal: Number.NaN, wood: -50, silver: 0 };
    const badPoolRes = hostTownFestival(shortfallState, 'grand_wedding_banquet', badPool, {
      participants: ['Elena Vance', 'Marcus Hale'],
    });
    check(
      !badPoolRes.ok &&
        badPoolRes.errorCode === 'insufficient_supplies' &&
        badPoolRes.shortfalls.length === 3,
      'NaN/negative/zero supplies fail safely with all 3 shortfalls'
    );

    // Empty participants / zero population rejected with zero debit
    const richGuardPool = makeRichSupplies();
    const richGuardSnap = poolSnap(richGuardPool);
    const emptyPartRes = hostTownFestival(shortfallState, 'spring_blossom_fair', richGuardPool, {
      participants: [],
    });
    check(!emptyPartRes.ok && emptyPartRes.errorCode === 'no_participants', 'Empty participant list rejected');
    check(poolSnap(richGuardPool) === richGuardSnap, 'Zero debit on empty participant rejection');

    const zeroPopRes = hostTownFestival(shortfallState, 'spring_blossom_fair', richGuardPool, {
      colonyPopulation: 0,
    });
    check(!zeroPopRes.ok && zeroPopRes.errorCode === 'no_participants', 'Zero population rejected');
    check(poolSnap(richGuardPool) === richGuardSnap, 'Zero debit on zero population rejection');

    // Unknown festival rejected cleanly
    const unknownRes = hostTownFestival(
      shortfallState,
      'nonexistent_carnival' as TownFestivalId,
      richGuardPool
    );
    check(!unknownRes.ok && unknownRes.errorCode === 'unknown_festival', 'Unknown festival ID rejected');
    check(poolSnap(richGuardPool) === richGuardSnap, 'Zero debit on unknown festival');

    // =========================================================================
    // 3. All 4 Seasonal Grand Festivals, Season Enforcement & Full Year Cadence
    // =========================================================================
    const town = createLivingTownMemoirsState(5202, 1, 'spring');
    const supplies = makeRichSupplies();
    const colonists = [
      { id: 'c-elena', name: 'Elena Vance', role: 'Mayor' },
      { id: 'c-marcus', name: 'Marcus Hale', role: 'Marshal' },
      { id: 'c-sera', name: 'Dr. Sera Lin', role: 'Researcher' },
      { id: 'c-toby', name: 'Toby Reed', role: 'Apprentice' },
      { id: 'c-nora', name: 'Nora Pike', role: 'Chef' },
      { id: 'c-gideon', name: 'Gideon Voss', role: 'Smith' },
    ];

    // Wrong season rejection (Winter Solstice during Spring)
    const wrongSeasonSnap = poolSnap(supplies);
    const wrongSeason = hostTownFestival(town, 'winter_hearth_solstice', supplies, {
      day: 1,
      participants: colonists,
    });
    check(!wrongSeason.ok && wrongSeason.errorCode === 'wrong_season', 'Winter festival rejected in Spring');
    check(poolSnap(supplies) === wrongSeasonSnap, 'Zero supply debit on wrong season');
    check(!SNAKE_CASE_REGEX.test(wrongSeason.reason), 'Wrong-season error reason has no snake_case');

    // Day 1 (Spring): Spring Blossom Fair
    const beforeSpring = { ...supplies };
    const springRes = hostTownFestival(town, 'spring_blossom_fair', supplies, {
      day: 1,
      participants: colonists,
      colonyPopulation: 6,
      invitedNeighborName: 'Emerald Covenant',
      colonyName: 'Oakhearth',
    });
    check(springRes.ok, 'Spring Blossom Fair hosted cleanly in Spring');
    check(
      supplies.meal === beforeSpring.meal - TOWN_FESTIVAL_CATALOG.spring_blossom_fair.cost.meal &&
        supplies.wood === beforeSpring.wood - TOWN_FESTIVAL_CATALOG.spring_blossom_fair.cost.wood &&
        supplies.silver === beforeSpring.silver - TOWN_FESTIVAL_CATALOG.spring_blossom_fair.cost.silver,
      'Spring Blossom Fair deducted exact meal, wood, and silver costs'
    );
    check(
      springRes.moraleBoost >= 6 && springRes.moraleBoost <= 12,
      `Spring Blossom Fair morale boost (${springRes.moraleBoost}) bounded +6..+12`
    );
    check(springRes.unityBoost >= 8 && springRes.socialBondPairsBoosted > 0, 'Spring unity & social bond boosts positive');
    check(
      springRes.neighborGoodwillDelta === 5 && springRes.invitedNeighborName === 'Emerald Covenant',
      'Spring Blossom Fair grants +5 goodwill to invited Emerald Covenant'
    );
    check(
      springRes.featuredColonists.some((n) => springRes.chronicleEntry.includes(n)) &&
        springRes.featuredColonists.some((n) => springRes.aiMindEntry.includes(n)),
      'Chronicle & AI Mind stories name real participating colonists'
    );
    check(
      !SNAKE_CASE_REGEX.test(springRes.chronicleEntry) &&
        !SNAKE_CASE_REGEX.test(springRes.aiMindEntry),
      'Spring Blossom Fair Chronicle & AI Mind entries contain zero snake_case leaks'
    );
    check(
      town.activeFestival !== null &&
        town.activeFestival.id === 'spring_blossom_fair' &&
        town.activeFestival.visualTheme === 'blossom_parade' &&
        town.activeFestival.startedDay === 1 &&
        town.activeFestival.endsOnDay === 1,
      'Active 1-day Spring Blossom Fair spectacle recorded for renderer'
    );

    // Double-host same-day guard
    const sameDaySnap = poolSnap(supplies);
    const sameDayDup = hostTownFestival(town, 'grand_wedding_banquet', supplies, {
      day: 1,
      participants: colonists,
    });
    check(
      !sameDayDup.ok && sameDayDup.errorCode === 'festival_already_active',
      'Cannot host second festival while active 1-day festival is underway'
    );
    check(poolSnap(supplies) === sameDaySnap, 'Zero supply debit on active-festival conflict');

    // Same-day stepTownFestivalsDaily is idempotent & updates live attendance cleanly
    const sameDayStep = stepTownFestivalsDaily(town, {
      day: 1,
      awakeColonistCount: 5,
      colonyPopulation: 6,
    });
    check(sameDayStep.advancedDays === 0, 'Same-day stepTownFestivalsDaily is idempotent (advancedDays = 0)');
    check(
      sameDayStep.activeFestival !== null &&
        sameDayStep.activeFestival.attendeeCount === 5 &&
        sameDayStep.activeFestival.attendanceRate === 83 &&
        sameDayStep.concludedFestival === null,
      'Same-day step keeps festival active and refreshes live attendance metrics'
    );

    // Day 2: Active 1-day festival concludes cleanly
    const day2Step = stepTownFestivalsDaily(town, { day: 2 });
    check(
      day2Step.advancedDays === 1 &&
        day2Step.activeFestival === null &&
        day2Step.concludedFestival !== null &&
        day2Step.concludedFestival.id === 'spring_blossom_fair',
      'Day 2 step concludes 1-day Spring Blossom Fair spectacle'
    );
    check(
      day2Step.aiMindNote !== null && !SNAKE_CASE_REGEX.test(day2Step.aiMindNote),
      'Concluded festival emits plain-English AI Mind note'
    );
    check(
      getFestivalCooldownRemaining(town, 'spring_blossom_fair', 2) === 5,
      'Spring Blossom Fair cooldown remaining on Day 2 is 5 days (1 + 6 - 2)'
    );

    // Cooldown rejection (even with attempted backdate!)
    const cdSnap = poolSnap(supplies);
    const cdReject = hostTownFestival(town, 'spring_blossom_fair', supplies, {
      day: 2,
      participants: colonists,
    });
    check(!cdReject.ok && cdReject.errorCode === 'on_cooldown', 'Re-hosting Spring Fair on cooldown rejected');
    check(poolSnap(supplies) === cdSnap, 'Zero supply debit on cooldown rejection');

    const backdateReject = hostTownFestival(town, 'spring_blossom_fair', supplies, {
      day: 1,
      participants: colonists,
    });
    check(!backdateReject.ok && backdateReject.errorCode === 'on_cooldown', 'Backdated call cannot bypass cooldown');

    // Day 4 (Summer): Mid-Summer Harvest Revel
    const day4Step = stepTownFestivalsDaily(town, { day: 4 });
    check(
      day4Step.season === 'summer' &&
        day4Step.seasonChanged &&
        day4Step.seasonalFestivalReady &&
        day4Step.recommendedSeasonalFestivalId === 'midsummer_harvest_revel',
      'Day 4 enters Summer and recommends Mid-Summer Harvest Revel'
    );
    const summerRes = hostTownFestival(town, 'midsummer_harvest_revel', supplies, {
      day: 4,
      participants: colonists,
      colonyPopulation: 6,
    });
    check(
      summerRes.ok &&
        summerRes.season === 'summer' &&
        summerRes.activeFestival?.visualTheme === 'harvest_bonfire' &&
        summerRes.moraleBoost >= 6 &&
        summerRes.moraleBoost <= 12 &&
        summerRes.neighborGoodwillDelta === 5,
      'Mid-Summer Harvest Revel hosted cleanly in Summer'
    );

    // Day 7 (Autumn): Autumn Lantern Parade
    const day7Step = stepTownFestivalsDaily(town, { day: 7 });
    check(
      day7Step.season === 'autumn' &&
        day7Step.recommendedSeasonalFestivalId === 'autumn_lantern_parade',
      'Day 7 enters Autumn and recommends Autumn Lantern Parade'
    );
    const autumnRes = hostTownFestival(town, 'autumn_lantern_parade', supplies, {
      day: 7,
      participants: colonists,
      colonyPopulation: 6,
      inviteNeighbors: false, // Verify opt-out private festival path
    });
    check(
      autumnRes.ok &&
        autumnRes.season === 'autumn' &&
        autumnRes.activeFestival?.visualTheme === 'lantern_procession' &&
        autumnRes.neighborGoodwillDelta === 0 &&
        autumnRes.invitedNeighborName === null,
      'Autumn Lantern Parade hosted cleanly with private opt-out (0 neighbor goodwill)'
    );

    // Day 10 (Winter): Winter Hearth Solstice
    const day10Step = stepTownFestivalsDaily(town, { day: 10 });
    check(
      day10Step.season === 'winter' &&
        day10Step.recommendedSeasonalFestivalId === 'winter_hearth_solstice',
      'Day 10 enters Winter and recommends Winter Hearth Solstice'
    );
    const winterRes = hostTownFestival(town, 'winter_hearth_solstice', supplies, {
      day: 10,
      participants: colonists,
      colonyPopulation: 6,
      invitedNeighborName: 'Ashen Freehold',
    });
    check(
      winterRes.ok &&
        winterRes.season === 'winter' &&
        winterRes.activeFestival?.visualTheme === 'solstice_hearth' &&
        winterRes.moraleBoost >= 6 &&
        winterRes.moraleBoost <= 12 &&
        winterRes.neighborGoodwillDelta === 5,
      'Winter Hearth Solstice hosted cleanly in Winter'
    );
    check(
      town.seasonalFestivalsHosted === 4 && town.seasonFestivalsHostedThisYear.length === 4,
      'All 4 Seasonal Grand Festivals hosted across Year 1'
    );

    // =========================================================================
    // 4. All 3 Milestone Ceremonies + Bounded Morale Cap (+12 Max Stack)
    // =========================================================================
    // Day 11 (still Winter): Grand Wedding Banquet right after Day 10 Winter Solstice tests mood cap!
    stepTownFestivalsDaily(town, { day: 11 });
    const priorCapBeforeWedding = town.activeMoraleCapBonus; // Decayed by 4 from Day 10's 11 -> 7
    const weddingRes = hostTownFestival(town, 'grand_wedding_banquet', supplies, {
      day: 11,
      participants: colonists,
      honorees: ['Elena Vance', 'Marcus Hale'],
      colonyPopulation: 6,
      invitedNeighborName: 'Emerald Covenant',
    });
    check(
      weddingRes.ok &&
        weddingRes.activeFestival?.visualTheme === 'wedding_banquet' &&
        weddingRes.honorees.includes('Elena Vance') &&
        weddingRes.honorees.includes('Marcus Hale'),
      'Grand Wedding Banquet hosted cleanly in Winter naming wedding honorees'
    );
    check(
      weddingRes.moraleBoost >= 6 && weddingRes.moraleBoost <= 12,
      `Grand Wedding Banquet morale (${weddingRes.moraleBoost}) bounded +6..+12`
    );
    check(
      town.activeMoraleCapBonus <= MAX_FESTIVAL_MORALE_BOOST &&
        weddingRes.effectiveMoraleApplied === MAX_FESTIVAL_MORALE_BOOST - priorCapBeforeWedding &&
        weddingRes.effectiveMoraleApplied < weddingRes.moraleBoost,
      'Consecutive-day ceremony strictly respects +12 colony morale cap (no infinite mood stacking)'
    );
    check(
      weddingRes.chronicleEntry.includes('Elena Vance') &&
        weddingRes.chronicleEntry.includes('Marcus Hale') &&
        weddingRes.activeFestival!.spectacleBanner.includes('Elena Vance'),
      'Wedding Banquet Chronicle & spectacle banner name real married colonists'
    );

    // Day 13 (Year 2 Spring): Year rollover resets annual seasonal checklist + Schoolhouse Graduation Feast
    const year2Step = stepTownFestivalsDaily(town, { day: 13 });
    check(
      year2Step.year === 2 &&
        year2Step.yearChanged &&
        year2Step.season === 'spring' &&
        year2Step.seasonalFestivalReady &&
        year2Step.recommendedSeasonalFestivalId === 'spring_blossom_fair',
      'Day 13 rolls cleanly into Year 2 Spring and re-enables Spring Blossom Fair'
    );

    const gradRes = hostTownFestival(town, 'schoolhouse_graduation_feast', supplies, {
      day: 13,
      participants: colonists,
      honorees: ['Toby Reed'],
      colonyPopulation: 6,
    });
    check(
      gradRes.ok &&
        gradRes.activeFestival?.visualTheme === 'graduation_feast' &&
        gradRes.chronicleEntry.includes('Toby Reed') &&
        gradRes.aiMindEntry.includes('Toby Reed') &&
        gradRes.neighborGoodwillDelta === 5,
      'Schoolhouse Graduation Feast hosted cleanly naming graduating scholar Toby Reed'
    );

    // Day 16 (Year 2 Summer): Alien Tech Exhibition
    stepTownFestivalsDaily(town, { day: 16 });
    const alienRes = hostTownFestival(town, 'alien_tech_exhibition', supplies, {
      day: 16,
      participants: colonists,
      honorees: ['Dr. Sera Lin'],
      colonyPopulation: 6,
      invitedNeighborName: 'Riverbend Caravan Guests',
    });
    check(
      alienRes.ok &&
        alienRes.activeFestival?.visualTheme === 'xeno_showcase' &&
        alienRes.chronicleEntry.includes('Dr. Sera Lin') &&
        alienRes.moraleBoost >= 6 &&
        alienRes.moraleBoost <= 12 &&
        alienRes.neighborGoodwillDelta === 5,
      'Alien Tech Exhibition hosted cleanly naming lead researcher Dr. Sera Lin'
    );
    check(
      town.milestoneCeremoniesHosted === 3 && town.totalFestivalsHosted === 7,
      'All 7 festivals & milestone ceremonies tracked accurately (4 seasonal + 3 milestone)'
    );

    // Cooldown expiry re-host check (Spring Blossom Fair cooldown ended Day 7, now Day 25 Year 3 Spring)
    stepTownFestivalsDaily(town, { day: 25 });
    check(
      getFestivalCooldownRemaining(town, 'spring_blossom_fair', 25) === 0 &&
        town.activeMoraleCapBonus === 0,
      'Cooldowns prune and morale aura decays to 0 over quiet days'
    );
    const rehostSpring = hostTownFestival(town, 'spring_blossom_fair', supplies, {
      day: 25,
      participants: colonists,
    });
    check(rehostSpring.ok, 'Spring Blossom Fair can be re-hosted cleanly once cooldown expires');

    // Verify explicit currentMoodBonus cap when already at +12
    stepTownFestivalsDaily(town, { day: 26 });
    const cappedExplicit = hostTownFestival(town, 'schoolhouse_graduation_feast', supplies, {
      day: 26,
      participants: colonists,
      currentMoodBonus: 12,
    });
    check(
      cappedExplicit.ok &&
        cappedExplicit.moraleBoost >= 6 &&
        cappedExplicit.moraleBoost <= 12 &&
        cappedExplicit.effectiveMoraleApplied === 0,
      'Explicit currentMoodBonus = 12 strictly caps effectiveMoraleApplied to 0'
    );

    // =========================================================================
    // 5. Colonist Life-Story Memoirs — All 9 Authentic Life Chapters
    // =========================================================================
    check(MEMOIR_MILESTONE_KINDS.length === 9, 'All 9 authentic memoir milestone kinds supported');
    for (const kind of MEMOIR_MILESTONE_KINDS) {
      check(
        Boolean(MEMOIR_KIND_LABELS[kind]) && !SNAKE_CASE_REGEX.test(MEMOIR_KIND_LABELS[kind]),
        `Memoir kind "${kind}" has plain-English label "${MEMOIR_KIND_LABELS[kind]}"`
      );
    }

    const memoirState = createLivingTownMemoirsState(5299, 1, 'spring');

    // Record all 8 living kinds across colonists
    const rArrival = recordColonistMemoirMilestone(
      memoirState,
      'c-elena',
      'Elena Vance',
      'arrival',
      'Landed in the first drop pod at dawn',
      1
    );
    const rBirth = recordColonistMemoirMilestone(
      memoirState,
      'c-toby',
      'Toby Reed',
      'birth',
      'Born in the warm cabin during spring rain',
      2
    );
    const rGrad = recordColonistMemoirMilestone(
      memoirState,
      'c-toby',
      'Toby Reed',
      'graduation',
      'Graduated top of the frontier schoolhouse',
      8
    );
    const rMarriage = recordColonistMemoirMilestone(
      memoirState,
      'c-elena',
      'Elena Vance',
      'marriage',
      'Married Marcus Hale beneath the blossom arch',
      11
    );
    const rCraft = recordColonistMemoirMilestone(
      memoirState,
      'c-elena',
      'Elena Vance',
      'masterwork_craft',
      'Forged a masterwork_rifle for the watchtower',
      14
    );
    const rValor = recordColonistMemoirMilestone(
      memoirState,
      'c-elena',
      'Elena Vance',
      'battle_valor',
      'Held the northern gate against iron raiders',
      18
    );
    const rAlien = recordColonistMemoirMilestone(
      memoirState,
      'c-elena',
      'Elena Vance',
      'alien_ascension',
      'Decoded the phase_gate harmonic resonance',
      24
    );
    const rOffworld = recordColonistMemoirMilestone(
      memoirState,
      'c-elena',
      'Elena Vance',
      'offworld_voyage',
      'Plotted starship course to Verdant Gaia-IV',
      30
    );

    check(
      rArrival.ok &&
        rBirth.ok &&
        rGrad.ok &&
        rMarriage.ok &&
        rCraft.ok &&
        rValor.ok &&
        rAlien.ok &&
        rOffworld.ok,
      'All 8 living memoir milestone kinds recorded cleanly'
    );

    // Check raw snake_case sanitization inside details
    const elenaBio = getColonistBiography(memoirState, 'c-elena');
    check(elenaBio !== null && elenaBio.status === 'living', 'Elena biography retrieved cleanly');
    check(
      elenaBio !== null && elenaBio.chapters.length === MAX_CHAPTERS_PER_MEMOIR,
      `Elena capped strictly at ${MAX_CHAPTERS_PER_MEMOIR} chapters despite 6 milestones`
    );
    check(
      elenaBio !== null && elenaBio.honorsCount === 6,
      'Elena lifetime honorsCount preserves full 6 earned milestones'
    );
    check(
      elenaBio !== null &&
        elenaBio.chapters[0].kind === 'arrival' &&
        elenaBio.chapters[elenaBio.chapters.length - 1].kind === 'offworld_voyage',
      'Chapter cap preserves origin arrival anchor + newest chapters'
    );
    check(
      elenaBio !== null && elenaBio.legacyTitle === 'Starbound Pioneer',
      'Elena legacy title evolves to Starbound Pioneer'
    );
    check(
      elenaBio !== null &&
        !SNAKE_CASE_REGEX.test(elenaBio.narrative) &&
        elenaBio.chapters.every(
          (ch) => !SNAKE_CASE_REGEX.test(ch.label) && !SNAKE_CASE_REGEX.test(ch.detail)
        ),
      'Sanitizer strips raw snake_case tokens (masterwork_rifle, phase_gate) from memoir chapters & narrative'
    );

    // Exact duplicate milestone guard
    const dupCheck = recordColonistMemoirMilestone(
      memoirState,
      'c-elena',
      'Elena Vance',
      'offworld_voyage',
      'Plotted starship course to Verdant Gaia-IV',
      30
    );
    check(
      dupCheck.ok && dupCheck.duplicate && dupCheck.recordedIn === 'duplicate_skipped',
      'Exact duplicate chapter skipped cleanly without inflating honorsCount'
    );
    check(
      getColonistBiography(memoirState, 'c-elena')?.honorsCount === 6,
      'honorsCount unchanged after skipped duplicate'
    );

    // Native-born colonist preserves 'birth' origin chapter even after 6 milestones
    recordColonistMemoirMilestone(memoirState, 'c-toby', 'Toby Reed', 'marriage', 'Married Nora Pike', 12);
    recordColonistMemoirMilestone(memoirState, 'c-toby', 'Toby Reed', 'masterwork_craft', 'Carved heirloom lute', 14);
    recordColonistMemoirMilestone(memoirState, 'c-toby', 'Toby Reed', 'battle_valor', 'Defended the schoolhouse', 16);
    recordColonistMemoirMilestone(memoirState, 'c-toby', 'Toby Reed', 'alien_ascension', 'Tuned xeno lab crystal', 19);
    const tobyBio = getColonistBiography(memoirState, 'c-toby');
    check(
      tobyBio !== null &&
        tobyBio.chapters.length === 5 &&
        tobyBio.chapters[0].kind === 'birth' &&
        tobyBio.honorsCount === 6,
      'Native-born colonist preserves birth origin chapter when capped at 5 chapters'
    );

    // Invalid inputs rejected cleanly
    const blankIdRes = recordColonistMemoirMilestone(
      memoirState,
      '   ',
      'Ghost',
      'arrival',
      'No id',
      1
    );
    const badKindRes = recordColonistMemoirMilestone(
      memoirState,
      'c-bad',
      'Ghost',
      'invalid_kind' as MemoirMilestoneKind,
      'Bad kind',
      1
    );
    check(!blankIdRes.ok && blankIdRes.recordedIn === 'rejected', 'Blank colonistId rejected');
    check(!badKindRes.ok && badKindRes.recordedIn === 'rejected', 'Invalid memoir kind rejected');
    check(getColonistBiography(memoirState, 'c-does-not-exist') === null, 'Unknown biography returns null');

    // =========================================================================
    // 6. Memorial Hall Archive & Bounded Diet (16 Living + 12 Memorials)
    // =========================================================================
    // Promote living hero Elena into Memorial Hall
    const livingBeforeFall = memoirState.livingMemoirs.length;
    const memorialRes = recordColonistMemoirMilestone(
      memoirState,
      'c-elena',
      'Elena Vance',
      'memorial_epitaph',
      'Shielded the starport until the final evacuees lifted off',
      35
    );
    check(
      memorialRes.ok &&
        memorialRes.recordedIn === 'memorial_hall' &&
        memoirState.livingMemoirs.length === livingBeforeFall - 1 &&
        memoirState.memorialHall.length === 1,
      'Memorial epitaph moves fallen colonist from living memoirs to Memorial Hall'
    );
    const elenaMemorialBio = getColonistBiography(memoirState, 'c-elena');
    check(
      elenaMemorialBio !== null &&
        elenaMemorialBio.status === 'memorialized' &&
        elenaMemorialBio.joinedDay === 1 &&
        elenaMemorialBio.honoredDay === 35 &&
        elenaMemorialBio.honorsCount === 7 &&
        elenaMemorialBio.notableHonorLabels.length === 3 &&
        elenaMemorialBio.epitaph !== null &&
        elenaMemorialBio.epitaph.includes('Shielded the starport') &&
        !SNAKE_CASE_REGEX.test(elenaMemorialBio.narrative),
      'Memorial Hall preserves joinedDay, legacy honors, dignified title, and plain-English epitaph'
    );

    // Prevent zombie resurrection into living memoirs after memorialization
    const zombieRes = recordColonistMemoirMilestone(
      memoirState,
      'c-elena',
      'Elena Vance',
      'masterwork_craft',
      'Impossible craft after passing',
      36
    );
    check(
      !zombieRes.ok && zombieRes.recordedIn === 'rejected',
      'Cannot add living memoir chapter to an already memorialized colonist'
    );

    // Cap living memoirs strictly at 16 when adding 20 distinct living colonists
    const dietState = createLivingTownMemoirsState(5216, 1, 'spring');
    for (let i = 1; i <= 20; i += 1) {
      recordColonistMemoirMilestone(
        dietState,
        `liv-${i}`,
        `Settler ${i}`,
        'arrival',
        `Joined frontier crew wave ${i}`,
        i
      );
    }
    check(
      dietState.livingMemoirs.length === MAX_LIVING_MEMOIRS && MAX_LIVING_MEMOIRS === 16,
      'Living colonist memoirs strictly bounded at 16'
    );
    check(
      getColonistBiography(dietState, 'liv-1') === null &&
        getColonistBiography(dietState, 'liv-20') !== null,
      'Oldest least-updated living memoir evicted deterministically while newest stays'
    );

    // Cap Memorial Hall epitaphs strictly at 12 when honoring 16 fallen colonists
    // Give hero-1 extra honors so hero-1 survives eviction over 1-honor fallen colonists!
    recordColonistMemoirMilestone(dietState, 'hero-1', 'Captain Aria', 'arrival', 'Founded outpost', 1);
    recordColonistMemoirMilestone(dietState, 'hero-1', 'Captain Aria', 'battle_valor', 'Held the gate', 5);
    recordColonistMemoirMilestone(dietState, 'hero-1', 'Captain Aria', 'alien_ascension', 'Sealed rift', 9);
    recordColonistMemoirMilestone(
      dietState,
      'hero-1',
      'Captain Aria',
      'memorial_epitaph',
      'Gave her life defending the western wall',
      10
    );
    for (let i = 1; i <= 15; i += 1) {
      recordColonistMemoirMilestone(
        dietState,
        `fall-${i}`,
        `Fallen Guard ${i}`,
        'memorial_epitaph',
        `Stood watch in skirmish ${i}`,
        10 + i
      );
    }
    check(
      dietState.memorialHall.length === MAX_MEMORIAL_EPITAPHS && MAX_MEMORIAL_EPITAPHS === 12,
      'Memorial Hall strictly bounded at 12 epitaphs'
    );
    check(
      getColonistBiography(dietState, 'hero-1') !== null,
      'Higher-honor fallen hero preserved in Memorial Hall over lower-honor older entries'
    );

    // =========================================================================
    // 7. Pure Read-Only Selectors & Zero-Mutation Guarantees
    // =========================================================================
    const preReadJson = serializeLivingTownMemoirs(town);
    const summary = getLivingTownMemoirsSummary(town);
    const aiDigest = buildLivingTownAiMindDigest(town);
    const chronDigest = formatTownChronicleDigest(town, 5);
    const preflight = canHostTownFestival(town, 'grand_wedding_banquet', supplies);
    const livingCopy = listLivingMemoirs(memoirState);
    const memorialCopy = listMemorialHallEpitaphs(memoirState);

    // Mutate returned copies defensively to confirm isolation
    if (summary.activeFestival) {
      summary.activeFestival.featuredColonistNames.push('MUTATED');
    }
    summary.recentChronicle.push('MUTATED');
    livingCopy.push({
      colonistId: 'fake',
      colonistName: 'Fake',
      status: 'living',
      legacyTitle: 'Fake',
      joinedDay: 1,
      lastUpdatedDay: 1,
      honoredDay: null,
      honorsCount: 1,
      chapters: [],
      notableHonorLabels: [],
      epitaph: null,
      narrative: 'Fake',
    });
    memorialCopy.splice(0, memorialCopy.length);

    check(
      serializeLivingTownMemoirs(town) === preReadJson,
      'getLivingTownMemoirsSummary & read helpers cause zero state mutation'
    );
    check(
      memoirState.memorialHall.length === 1 &&
        !town.activeFestival?.featuredColonistNames.includes('MUTATED'),
      'Mutating returned selector copies does not corrupt internal state'
    );
    check(
      !SNAKE_CASE_REGEX.test(aiDigest) &&
        !SNAKE_CASE_REGEX.test(chronDigest) &&
        !SNAKE_CASE_REGEX.test(preflight.reason) &&
        !SNAKE_CASE_REGEX.test(summary.aiMindDigest) &&
        summary.recentChronicle.every((line) => !SNAKE_CASE_REGEX.test(line)),
      'All summary, chronicle, preflight, and AI Mind digests are 100% plain English (0 snake_case)'
    );
    check(
      summary.maxLivingMemoirs === 16 &&
        summary.maxMemorialEpitaphs === 12 &&
        summary.estimatedSaveBytes < LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES,
      'Summary reports accurate limits and < 2.0 KB save size estimate'
    );

    // =========================================================================
    // 8. Lossless Compact Serialization (< 2.0 KB / < 2048 B)
    // =========================================================================
    // 8A: Rich colony exact deep-equal lossless round-trip
    const richState = createLivingTownMemoirsState(5252, 7, 'autumn');
    const richPool = makeRichSupplies();
    recordColonistMemoirMilestone(richState, 'p-1', 'Elena Vance', 'arrival', 'Founded colony', 1);
    recordColonistMemoirMilestone(richState, 'p-1', 'Elena Vance', 'marriage', 'Married Marcus', 4);
    recordColonistMemoirMilestone(richState, 'p-1', 'Elena Vance', 'battle_valor', 'Held eastern wall', 6);
    recordColonistMemoirMilestone(richState, 'p-2', 'Marcus Hale', 'arrival', 'Built forge', 1);
    recordColonistMemoirMilestone(richState, 'p-2', 'Marcus Hale', 'masterwork_craft', 'Forged sunblade', 5);
    recordColonistMemoirMilestone(richState, 'p-3', 'Toby Reed', 'birth', 'Born at dawn', 2);
    recordColonistMemoirMilestone(richState, 'p-3', 'Toby Reed', 'graduation', 'Top scholar', 7);
    recordColonistMemoirMilestone(richState, 'p-4', 'Dr. Sera Lin', 'alien_ascension', 'Decoded vault', 7);
    recordColonistMemoirMilestone(richState, 'p-5', 'Nora Pike', 'arrival', 'Built hearth kitchen', 1);
    recordColonistMemoirMilestone(richState, 'p-6', 'Gideon Voss', 'offworld_voyage', 'Starship helm', 7);

    // Add 3 Memorial Hall epitaphs
    recordColonistMemoirMilestone(richState, 'm-1', 'Old Bram', 'arrival', 'Cleared first timber', 1);
    recordColonistMemoirMilestone(richState, 'm-1', 'Old Bram', 'memorial_epitaph', 'Rested beside the river oaks', 5);
    recordColonistMemoirMilestone(richState, 'm-2', 'Kira Sol', 'battle_valor', 'Stopped raider sappers', 4);
    recordColonistMemoirMilestone(richState, 'm-2', 'Kira Sol', 'memorial_epitaph', 'Saved the granary from fire', 6);
    recordColonistMemoirMilestone(richState, 'm-3', 'Jude Lark', 'memorial_epitaph', 'Kept the lantern tower lit', 7);

    // Host active festival on Day 7 Autumn
    const richFest = hostTownFestival(richState, 'autumn_lantern_parade', richPool, {
      day: 7,
      participants: ['Elena Vance', 'Marcus Hale', 'Toby Reed', 'Dr. Sera Lin', 'Nora Pike'],
      colonyPopulation: 6,
      invitedNeighborName: 'Emerald Covenant',
    });
    check(richFest.ok, 'Rich state hosts active Autumn Lantern Parade');

    const richSerialized = serializeLivingTownMemoirs(richState);
    const richBytes = utf8Bytes(richSerialized);
    check(
      richBytes < LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES && richBytes === getLivingTownMemoirsSaveBytes(richState),
      `Rich colony save size (${richBytes} B) strictly < 2048 B (< 2.0 KB)`
    );

    const richRestored = deserializeLivingTownMemoirs(richSerialized);
    check(
      JSON.stringify(richRestored) === JSON.stringify(richState),
      'Rich colony save round-trip is 100% lossless deep-equal across all fields'
    );
    check(
      serializeLivingTownMemoirs(richRestored) === richSerialized,
      'Rich colony re-serialization is byte-for-byte identical'
    );

    // 8B: Maximum-saturation stress test (16 living x 5 chapters + 12 memorials + active festival + all 7 cooldowns)
    const maxState = createLivingTownMemoirsState(5299, 10, 'winter');
    const maxPool = makeRichSupplies();
    const livingKinds: Exclude<MemoirMilestoneKind, 'memorial_epitaph'>[] = [
      'arrival',
      'graduation',
      'marriage',
      'masterwork_craft',
      'battle_valor',
    ];
    for (let i = 1; i <= MAX_LIVING_MEMOIRS; i += 1) {
      for (let c = 0; c < MAX_CHAPTERS_PER_MEMOIR; c += 1) {
        recordColonistMemoirMilestone(
          maxState,
          `max-liv-${i}`,
          `Colonist Veteran ${i}`,
          livingKinds[c],
          `Detailed memorable frontier story chapter ${c + 1} for hero ${i}`,
          1 + c
        );
      }
    }
    for (let j = 1; j <= MAX_MEMORIAL_EPITAPHS; j += 1) {
      recordColonistMemoirMilestone(
        maxState,
        `max-mem-${j}`,
        `Fallen Guardian ${j}`,
        'battle_valor',
        `Defended bastion ${j}`,
        5
      );
      recordColonistMemoirMilestone(
        maxState,
        `max-mem-${j}`,
        `Fallen Guardian ${j}`,
        'memorial_epitaph',
        `Forever remembered by the settlement for selfless courage at post ${j}`,
        8
      );
    }
    // Set cooldowns on multiple festivals and active festival
    for (const id of TOWN_FESTIVAL_IDS) {
      maxState.festivalCooldownUntilDay[id] = 18;
    }
    delete maxState.festivalCooldownUntilDay.winter_hearth_solstice;
    const maxFest = hostTownFestival(maxState, 'winter_hearth_solstice', maxPool, {
      day: 10,
      honorees: ['Colonist Veteran 1', 'Colonist Veteran 2'],
      invitedNeighborName: 'Ashen Freehold Delegates',
    });
    check(maxFest.ok, 'Max-saturation state hosted active Winter Hearth Solstice');

    const maxJson = serializeLivingTownMemoirs(maxState);
    const maxBytes = utf8Bytes(maxJson);
    check(
      maxBytes < LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES,
      `Max-saturation 16x5 + 12 memorials + active festival save (${maxBytes} B) strictly < 2048 B`
    );
    const maxRestored = deserializeLivingTownMemoirs(maxJson);
    check(
      maxRestored.livingMemoirs.length <= MAX_LIVING_MEMOIRS &&
        maxRestored.memorialHall.length <= MAX_MEMORIAL_EPITAPHS &&
        maxRestored.activeFestival?.id === 'winter_hearth_solstice' &&
        maxRestored.livingMemoirs.length > 0 &&
        maxRestored.memorialHall.length > 0,
      'Max-saturation save deserializes cleanly preserving active festival, living memoirs, and memorials'
    );
    const maxSummary = getLivingTownMemoirsSummary(maxRestored);
    check(
      !SNAKE_CASE_REGEX.test(maxSummary.aiMindDigest) &&
        maxRestored.livingMemoirs.every((m) =>
          m.chapters.every((ch) => ch.detail.length > 0 && !SNAKE_CASE_REGEX.test(ch.detail))
        ) &&
        maxRestored.memorialHall.every((m) => m.epitaph.length > 0 && !SNAKE_CASE_REGEX.test(m.epitaph)),
      'Budget-trimmed max save reconstructs non-empty plain-English details/epitaphs with zero snake_case'
    );
    const maxReserialized = serializeLivingTownMemoirs(maxRestored);
    check(
      utf8Bytes(maxReserialized) < LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES,
      'Re-serialized max-saturation state stays strictly < 2048 B'
    );

    // 8C: Malformed / corrupted save resilience
    const corruptEmpty = deserializeLivingTownMemoirs('');
    const corruptGarbage = deserializeLivingTownMemoirs('{invalid-json');
    const corruptPartial = deserializeLivingTownMemoirs(
      JSON.stringify({ v: 1, s: 'bad', d: -5, lm: [['bad']], mh: [['bad']], af: [99, 99] })
    );
    check(
      corruptEmpty.day === 1 &&
        corruptGarbage.day === 1 &&
        corruptPartial.day === 1 &&
        corruptPartial.livingMemoirs.length === 0 &&
        corruptPartial.memorialHall.length === 0,
      'Corrupted/malformed save strings fall back safely without throwing'
    );

    // =========================================================================
    // 9. Deterministic Seed Parity & Static Hygiene Checks
    // =========================================================================
    const runDeterministicScenario = (seed: number): { json: string; stories: string[]; snap: string } => {
      const s: LivingTownMemoirsState = createLivingTownMemoirsState(seed, 1, 'spring');
      const p = makeRichSupplies();
      const stories: string[] = [];

      recordColonistMemoirMilestone(s, 'p-a', 'Elena Vance', 'arrival', 'Landed safely', 1);
      recordColonistMemoirMilestone(s, 'p-b', 'Marcus Hale', 'arrival', 'Set up tents', 1);
      recordColonistMemoirMilestone(s, 'p-c', 'Sera Lin', 'masterwork_craft', 'Built brass astrolabe', 2);

      const f1 = hostTownFestival(s, 'spring_blossom_fair', p, {
        day: 1,
        participants: ['Elena Vance', 'Marcus Hale', 'Sera Lin', 'Toby Reed'],
        colonyPopulation: 4,
      });
      stories.push(f1.chronicleEntry, f1.aiMindEntry, f1.invitedNeighborName ?? '');

      stepTownFestivalsDaily(s, { day: 4 });
      const f2 = hostTownFestival(s, 'grand_wedding_banquet', p, {
        day: 4,
        participants: ['Elena Vance', 'Marcus Hale', 'Sera Lin', 'Toby Reed'],
        honorees: ['Elena Vance', 'Marcus Hale'],
        colonyPopulation: 4,
      });
      stories.push(f2.chronicleEntry, f2.aiMindEntry, f2.invitedNeighborName ?? '');

      recordColonistMemoirMilestone(s, 'p-b', 'Marcus Hale', 'memorial_epitaph', 'Guarded the square', 5);
      stepTownFestivalsDaily(s, { day: 6 });

      return {
        json: serializeLivingTownMemoirs(s),
        stories,
        snap: poolSnap(p),
      };
    };

    const detA = runDeterministicScenario(520201);
    const detB = runDeterministicScenario(520201);
    const detC = runDeterministicScenario(520202);
    check(
      detA.json === detB.json &&
        detA.snap === detB.snap &&
        JSON.stringify(detA.stories) === JSON.stringify(detB.stories),
      'Identical seed produces 100% byte-identical state, stories, and supply balances'
    );
    check(
      detA.json !== detC.json,
      'Distinct seeds diverge deterministically'
    );

    // Static hygiene scan using path.resolve(process.cwd(), ...)
    const srcPath = path.resolve(process.cwd(), 'src/game/systems/livingTownMemoirs.ts');
    const srcText = fs.readFileSync(srcPath, 'utf8');
    const forbiddenRng = ['Math', '.random'].join('');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    const forbiddenReact = ["from 'react'", 'from "react"', '../components', './components'];
    check(!srcText.includes(forbiddenRng), 'Source contains ZERO non-seeded RNG calls');
    check(!srcText.includes(forbiddenBridge), 'Source contains ZERO runtime-bridge imports or mentions');
    check(
      forbiddenReact.every((pat) => !srcText.includes(pat)),
      'Source contains ZERO UI/React imports'
    );
  } finally {
    Math.random = originalMathRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `PASS: Wave 52 Track 2 Living Town Festivals & Colonist Memoirs Core (${assertions} assertions passed)`
    : `FAIL: Wave 52 Track 2 (${failures.length} failed out of ${assertions}):\n${failures.join('\n')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave52LivingTownMemoirs'));

if (isDirectRun) {
  const res = runWave52LivingTownMemoirsTests();
  console.log(res.summary);
  if (!res.passed) {
    process.exit(1);
  }
}
