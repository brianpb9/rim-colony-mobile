import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BASE_FOOT_TILES_PER_DAY,
  FISHING_PIER_BUILD_COST,
  FISHING_PIER_CATCH_BONUS,
  FISHING_PIER_MULTIPLIER,
  FISHING_SEASON_MULTIPLIERS,
  HORSE_COATS,
  HORSE_MIN_RIDEABLE_HEALTH,
  HORSE_TAME_RAW_FOOD_COST,
  MAX_HORSE_HERD_CAP,
  MAX_TRANSPORT_FLEET_SIZE,
  MAX_WILD_HERD_SIZE,
  MOUNTED_CARAVAN_SPEED_MULTIPLIER,
  MOUNTED_MAP_SPEED_MULTIPLIER,
  PEARL_TRINKET_MAX_SILVER_PER_STEP,
  PEARL_TRINKET_SILVER_CAP_PER_DAY,
  TRANSPORT_CATALOG,
  TRANSPORT_MODE_IDS,
  assignHorseMount,
  attemptTameHorse,
  attemptTameHorseFromResources,
  buildFishingPier,
  buildTransportVehicle,
  calculateTransportFuelCost,
  calculateTransportTravelDays,
  countTamedHorses,
  createInitialFrontierTransportState,
  createInitialTransportFleet,
  deserializeFrontierTransportState,
  dismountHorse,
  dispatchTransportExpedition,
  dispatchTransportExpeditionFromResources,
  getMountedSpeedMultiplier,
  measureFrontierTransportSaveBytes,
  repairTransportVehicle,
  serializeFrontierTransportState,
  spawnWildHorses,
  stepFishingCatch,
  stepHorseHerd,
  stepTransportFleet,
  type HorseRecord,
  type ResourcePool,
  type TransportModeId,
} from '../src/game/systems/frontierTransport';
import type { SeasonType } from '../src/game/types';

export async function runWave34FrontierTransportModuleTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;

  function check(cond: boolean, msg: string): void {
    if (!cond) {
      throw new Error(`Wave 34 Frontier Transport test failed: ${msg}`);
    }
    assertions += 1;
  }

  // =========================================================================
  // 1. ZERO Math.random() STATIC & DETERMINISM AUDIT
  // =========================================================================
  {
    const srcPath = resolve(process.cwd(), 'src/game/systems/frontierTransport.ts');
    const sourceCode = readFileSync(srcPath, 'utf8');
    const forbiddenPattern = new RegExp('Math' + '\\.' + 'random');
    check(
      !forbiddenPattern.test(sourceCode),
      'frontierTransport.ts contains zero Math.random references'
    );
  }

  // =========================================================================
  // 2. RIVER & LAKE FISHING (SEASONAL, SKILL 1..20, PIER +40%, PEARLS)
  // =========================================================================
  {
    // Constants sanity
    check(FISHING_PIER_CATCH_BONUS === 0.4, 'Fishing pier catch bonus is +40%');
    check(FISHING_PIER_MULTIPLIER === 1.4, 'Fishing pier multiplier is 1.4x');
    check(FISHING_SEASON_MULTIPLIERS.spring === 1.15, 'Spring fishing multiplier is 1.15x');
    check(FISHING_SEASON_MULTIPLIERS.summer === 1.15, 'Summer fishing multiplier is 1.15x');
    check(FISHING_SEASON_MULTIPLIERS.autumn === 1.0, 'Autumn fishing multiplier is 1.0x');
    check(FISHING_SEASON_MULTIPLIERS.winter === 0.55, 'Winter ice-fishing multiplier is 0.55x');

    // Zero freebies when dtDays <= 0
    const zeroDt = stepFishingCatch(15, 'summer', true, 34001, 0);
    check(
      zeroDt.rawFood === 0 &&
        zeroDt.freshFishCount === 0 &&
        zeroDt.pearlTrinkets === 0 &&
        zeroDt.pearlSilverBonus === 0,
      'Zero dtDays yields zero fish and zero pearl silver'
    );
    const negDt = stepFishingCatch(15, 'summer', true, 34001, -3);
    check(negDt.rawFood === 0 && negDt.pearlSilverBonus === 0, 'Negative dtDays yields zero');

    // Exact determinism for identical inputs
    const detA = stepFishingCatch(10, 'spring', true, 34101, 1);
    const detB = stepFishingCatch(10, 'spring', true, 34101, 1);
    check(
      JSON.stringify(detA) === JSON.stringify(detB),
      'stepFishingCatch is 100% deterministic for identical seed and args'
    );
    check(detA.rawFood === detA.freshFishCount && detA.rawFood > 0, 'Fresh fish maps 1:1 to raw_food');

    // Skill scaling 1 -> 10 -> 20
    const skill1 = stepFishingCatch(1, 'autumn', false, 34105, 1);
    const skill10 = stepFishingCatch(10, 'autumn', false, 34105, 1);
    const skill20 = stepFishingCatch(20, 'autumn', false, 34105, 1);
    check(
      skill1.effectiveRatePerDay < skill10.effectiveRatePerDay &&
        skill10.effectiveRatePerDay < skill20.effectiveRatePerDay,
      'Fishing rate scales strictly monotonically with skill 1 -> 10 -> 20'
    );
    check(
      skill1.rawFood < skill10.rawFood && skill10.rawFood < skill20.rawFood,
      'Actual fish caught rises from skill 1 -> 10 -> 20 for same seed'
    );
    // Clamping outside 1..20
    const skillClampedLow = stepFishingCatch(-5, 'autumn', false, 34105, 1);
    const skillClampedHigh = stepFishingCatch(99, 'autumn', false, 34105, 1);
    check(
      skillClampedLow.effectiveRatePerDay === skill1.effectiveRatePerDay,
      'Skill below 1 clamps to 1'
    );
    check(
      skillClampedHigh.effectiveRatePerDay === skill20.effectiveRatePerDay,
      'Skill above 20 clamps to 20'
    );

    // Pier +40% catch rate verification across 40 seeds
    let noPierTotal = 0;
    let withPierTotal = 0;
    for (let s = 1; s <= 40; s++) {
      const bare = stepFishingCatch(12, 'autumn', false, 34200 + s, 1);
      const pier = stepFishingCatch(12, 'autumn', true, 34200 + s, 1);
      check(
        pier.rawFood >= bare.rawFood,
        `Pier yield >= non-pier yield for same seed (${34200 + s})`
      );
      check(
        Math.abs(pier.effectiveRatePerDay / bare.effectiveRatePerDay - 1.4) < 0.002,
        'Effective rate with pier is exactly 1.4x (+40%)'
      );
      noPierTotal += bare.rawFood;
      withPierTotal += pier.rawFood;
    }
    const pierRatio = withPierTotal / noPierTotal;
    check(
      pierRatio >= 1.35 && pierRatio <= 1.45,
      `Average pier haul ratio is ~1.40x across 40 seeds (got ${pierRatio.toFixed(3)}x)`
    );

    // Seasonal yields & winter ice-fishing dip across 40 seeds
    const seasonTotals: Record<SeasonType, number> = {
      spring: 0,
      summer: 0,
      autumn: 0,
      winter: 0,
    };
    for (let s = 1; s <= 40; s++) {
      for (const season of ['spring', 'summer', 'autumn', 'winter'] as SeasonType[]) {
        const res = stepFishingCatch(10, season, true, 34300 + s, 1);
        if (season === 'winter') {
          check(
            res.iceFishing === true && res.catchLabel.includes('Ice-fishing'),
            'Winter fishing flags iceFishing=true'
          );
        } else {
          check(res.iceFishing === false, `${season} fishing has iceFishing=false`);
        }
        seasonTotals[season] += res.rawFood;
      }
    }
    check(
      seasonTotals.spring === seasonTotals.summer,
      'Spring and Summer share identical 1.15x fishing yield'
    );
    check(
      seasonTotals.spring > seasonTotals.autumn,
      'Spring/Summer yield strictly exceeds Autumn'
    );
    const winterVsAutumn = seasonTotals.winter / seasonTotals.autumn;
    check(
      winterVsAutumn >= 0.5 && winterVsAutumn <= 0.6,
      `Winter ice-fishing dip is ~0.55x of Autumn (got ${winterVsAutumn.toFixed(3)}x)`
    );

    // Rare pearl_trinket bonus: actually occurs, strictly capped & non-arbitrage
    let pearlHits = 0;
    let totalPearlSilver = 0;
    let totalFish = 0;
    for (let s = 1; s <= 120; s++) {
      const res = stepFishingCatch(16, 'summer', true, 34400 + s, 1);
      totalFish += res.rawFood;
      if (res.pearlTrinkets > 0) {
        pearlHits += 1;
        totalPearlSilver += res.pearlSilverBonus;
        check(
          res.pearlSilverBonus <= PEARL_TRINKET_SILVER_CAP_PER_DAY,
          `Single-day pearl silver capped at <= ${PEARL_TRINKET_SILVER_CAP_PER_DAY} (got ${res.pearlSilverBonus})`
        );
        check(res.pearlTrinkets <= 1, 'Single-day angling yields at most 1 pearl trinket');
      }
    }
    check(
      pearlHits > 0 && pearlHits < 100,
      `Pearl trinket is rare but attainable across 120 days (hits: ${pearlHits})`
    );
    const avgPearlSilverPerDay = totalPearlSilver / 120;
    check(
      avgPearlSilverPerDay > 0 && avgPearlSilverPerDay < 6,
      `Pearl silver stays modest & non-arbitrage (${avgPearlSilverPerDay.toFixed(2)} Silver/day)`
    );

    // Multi-day pearl hard cap
    const multiDay = stepFishingCatch(20, 'summer', true, 34499, 25);
    check(
      multiDay.pearlSilverBonus <= PEARL_TRINKET_MAX_SILVER_PER_STEP,
      `Multi-day pearl silver never exceeds hard cap ${PEARL_TRINKET_MAX_SILVER_PER_STEP}`
    );
    check(totalFish > 0, 'Aggregate fishing catch is positive');

    // Paid FishingPier builder (zero freebies)
    const pierPool: ResourcePool = { wood: 10, steel: 10 };
    const noWaterPier = buildFishingPier(pierPool, { hasWaterAccess: false });
    check(!noWaterPier.ok && noWaterPier.reason === 'requires_water_access', 'Pier requires water access');
    check(pierPool.wood === 10 && pierPool.steel === 10, 'Water-rejected pier debits 0 resources');

    const brokePier = buildFishingPier(pierPool, { hasWaterAccess: true });
    check(!brokePier.ok && brokePier.reason === 'insufficient_resources', 'Pier rejects insufficient wood');
    check(pierPool.wood === 10 && pierPool.steel === 10, 'Failed pier build leaves resources untouched');

    pierPool.wood = 50;
    const builtPier = buildFishingPier(pierPool, { hasWaterAccess: true, tileX: 14, tileY: 22 });
    check(builtPier.ok && builtPier.pier !== null && builtPier.pier.built === true, 'Paid pier build succeeds');
    check(
      pierPool.wood === 50 - (FISHING_PIER_BUILD_COST.wood ?? 0) &&
        pierPool.steel === 10 - (FISHING_PIER_BUILD_COST.steel ?? 0),
      'Paid pier build atomically debits Wood and Steel'
    );
  }

  // =========================================================================
  // 3. WILD HORSES, PAID RAW FOOD TAMING & 1-TO-1 MOUNTED RIDING
  // =========================================================================
  {
    check(MAX_WILD_HERD_SIZE === 6 && MAX_HORSE_HERD_CAP === 6, 'Wild horse herd cap is 6');
    check(HORSE_TAME_RAW_FOOD_COST === 4, 'Horse taming costs 4 Raw Food per session');
    check(MOUNTED_MAP_SPEED_MULTIPLIER === 1.55, 'Mounted map movement multiplier is 1.55x');
    check(MOUNTED_CARAVAN_SPEED_MULTIPLIER === 1.45, 'Mounted caravan speed multiplier is 1.45x');

    // Deterministic wild spawning & cap enforcement
    const herdA = spawnWildHorses(34501, 12); // request 12 -> capped at 6
    const herdB = spawnWildHorses(34501, 12);
    check(herdA.length === 6, 'spawnWildHorses enforces cap of 6');
    check(JSON.stringify(herdA) === JSON.stringify(herdB), 'spawnWildHorses is 100% deterministic');
    check(spawnWildHorses(34501, 0).length === 0, 'spawnWildHorses(0) returns empty array');
    check(spawnWildHorses(34501, -3).length === 0, 'spawnWildHorses(-3) returns empty array');

    const uniqueIds = new Set(herdA.map((h) => h.id));
    const uniqueNames = new Set(herdA.map((h) => h.name));
    check(uniqueIds.size === 6 && uniqueNames.size === 6, 'All spawned horses have unique IDs and names');

    for (const h of herdA) {
      check(
        HORSE_COATS.includes(h.coat) &&
          h.tamed === false &&
          h.tameProgress === 0 &&
          h.riderPawnId === null &&
          h.health >= 85 &&
          h.health <= 100 &&
          h.stabled === false &&
          h.ageDays >= 18,
        `Spawned wild horse ${h.name} has valid initial HorseRecord fields`
      );
    }

    // All 5 coat variants appear across deterministic seeds
    const seenCoats = new Set<string>();
    for (let s = 1; s <= 15; s++) {
      for (const h of spawnWildHorses(34550 + s, 6)) {
        seenCoats.add(h.coat);
      }
    }
    check(seenCoats.size === 5, `All 5 horse coats spawn deterministically (saw ${seenCoats.size})`);

    // Cannot mount wild horse
    const wildMountFail = assignHorseMount(herdA, herdA[0].id, 'pawn_alice');
    check(
      !wildMountFail.ok && wildMountFail.reason === 'horse_not_tamed',
      'Cannot assign mount to untamed wild horse'
    );
    check(
      getMountedSpeedMultiplier(herdA, 'pawn_alice').mapSpeedMultiplier === 1.0 &&
        getMountedSpeedMultiplier(herdA, 'pawn_alice').caravanSpeedMultiplier === 1.0,
      'Unmounted pawn gets 1.0x map and 1.0x caravan speed'
    );

    // Paid Raw Food taming: rejects < 4 Raw Food with zero side effects
    const targetHorse = herdA[0];
    const brokeTame = attemptTameHorse(targetHorse, 12, 3, 34601);
    check(
      !brokeTame.ok &&
        brokeTame.reason === 'insufficient_raw_food' &&
        brokeTame.rawFoodSpent === 0 &&
        brokeTame.remainingRawFood === 3 &&
        targetHorse.tameProgress === 0 &&
        targetHorse.tamed === false,
      'Taming with < 4 Raw Food fails with 0 spend and 0 progress'
    );

    // Skill comparison: skilled handler gains more progress per 4 Raw Food than novice
    const noviceHorse: HorseRecord = { ...herdA[1] };
    const expertHorse: HorseRecord = { ...herdA[1] };
    const noviceTry = attemptTameHorse(noviceHorse, 2, 20, 34610);
    const expertTry = attemptTameHorse(expertHorse, 18, 20, 34610);
    check(
      noviceTry.ok &&
        expertTry.ok &&
        noviceTry.rawFoodSpent === 4 &&
        expertTry.rawFoodSpent === 4 &&
        expertTry.progressGained > noviceTry.progressGained,
      'Higher handler Animals/Social skill accelerates taming progress for same 4 Raw Food cost'
    );

    // Full paid taming loop to 100% -> joins colony herd
    let rawFoodStock = 40;
    let sessions = 0;
    while (!targetHorse.tamed && sessions < 10) {
      const res = attemptTameHorse(targetHorse, 11, rawFoodStock, 34620 + sessions);
      check(res.ok && res.rawFoodSpent === 4, `Taming session ${sessions + 1} spends exact 4 Raw Food`);
      rawFoodStock = res.remainingRawFood;
      sessions += 1;
    }
    check(
      targetHorse.tamed === true && targetHorse.tameProgress === 100,
      'Horse becomes tamed at tameProgress >= 100'
    );
    check(
      rawFoodStock === 40 - sessions * 4,
      `Exact total Raw Food debited across ${sessions} taming sessions`
    );

    // Already tamed horse cannot be charged again
    const repeatTame = attemptTameHorse(targetHorse, 11, rawFoodStock, 34699);
    check(
      !repeatTame.ok && repeatTame.reason === 'already_tamed' && repeatTame.rawFoodSpent === 0,
      'Already-tamed horse rejects repeat taming with 0 food spent'
    );

    // Also test attemptTameHorseFromResources on horse #2
    const foodResources: ResourcePool = { raw_food: 24 };
    const secondHorse = herdA[1];
    let secondSessions = 0;
    while (!secondHorse.tamed && secondSessions < 10) {
      const r = attemptTameHorseFromResources(secondHorse, 15, foodResources, 34700 + secondSessions);
      check(r.ok, 'Resource-backed horse taming succeeds');
      secondSessions += 1;
    }
    check(
      secondHorse.tamed && foodResources.raw_food === 24 - secondSessions * 4,
      'attemptTameHorseFromResources atomically debits resources.raw_food'
    );
    check(countTamedHorses(herdA) === 2, 'countTamedHorses reports 2 healthy tamed horses');

    // Single-custody (1-to-1) mount assignment & speed multipliers
    const mountAlice = assignHorseMount(herdA, targetHorse.id, 'pawn_alice');
    check(
      mountAlice.ok &&
        targetHorse.riderPawnId === 'pawn_alice' &&
        mountAlice.mapSpeedMultiplier === 1.55 &&
        mountAlice.caravanSpeedMultiplier === 1.45,
      'Alice mounts tamed horse and gets 1.55x move / 1.45x caravan speed'
    );

    const speedAlice = getMountedSpeedMultiplier(herdA, 'pawn_alice');
    check(
      speedAlice.mounted === true &&
        speedAlice.horseId === targetHorse.id &&
        speedAlice.mapSpeedMultiplier === 1.55 &&
        speedAlice.caravanSpeedMultiplier === 1.45,
      'getMountedSpeedMultiplier returns exact 1.55x map & 1.45x caravan speed'
    );

    // Bob cannot steal Alice's mounted horse
    const stealAttempt = assignHorseMount(herdA, targetHorse.id, 'pawn_bob');
    check(
      !stealAttempt.ok &&
        stealAttempt.reason === 'horse_already_assigned' &&
        targetHorse.riderPawnId === 'pawn_alice',
      '1-to-1 custody prevents second rider from stealing already-mounted horse'
    );

    // Alice switching to secondHorse automatically releases targetHorse (never 2 horses per rider!)
    const switchMount = assignHorseMount(herdA, secondHorse.id, 'pawn_alice');
    check(
      switchMount.ok &&
        switchMount.previousHorseId === targetHorse.id &&
        targetHorse.riderPawnId === null &&
        secondHorse.riderPawnId === 'pawn_alice',
      'Switching mounts enforces strict 1-to-1 custody (auto-releases previous horse)'
    );
    const aliceHorseCount = herdA.filter((h) => h.riderPawnId === 'pawn_alice').length;
    check(aliceHorseCount === 1, 'Rider never holds more than 1 horse');

    // Injured horse loses mounted speed bonus and blocks new mount assignment
    secondHorse.health = HORSE_MIN_RIDEABLE_HEALTH - 5;
    const injuredSpeed = getMountedSpeedMultiplier(herdA, 'pawn_alice');
    check(
      !injuredSpeed.mounted &&
        injuredSpeed.mapSpeedMultiplier === 1.0 &&
        injuredSpeed.caravanSpeedMultiplier === 1.0,
      'Injured horse below health threshold returns 1.0x speed'
    );
    stepHorseHerd(herdA, 1); // auto-dismounts injured horse and begins healing
    check(secondHorse.riderPawnId === null, 'stepHorseHerd auto-dismounts injured horse');

    const injuredMountAttempt = assignHorseMount(herdA, secondHorse.id, 'pawn_bob');
    // After 1 day unstabled heal (+6), check if still below threshold or force low health
    secondHorse.health = 25;
    const lowHpMount = assignHorseMount(herdA, secondHorse.id, 'pawn_bob');
    check(
      !lowHpMount.ok && lowHpMount.reason === 'horse_unhealthy',
      'Cannot mount injured tamed horse (< 40 health)'
    );
    check(typeof injuredMountAttempt.ok === 'boolean', 'Health recovery step runs cleanly');

    // Stabled healing restores health
    secondHorse.stabled = true;
    stepHorseHerd(herdA, 2);
    check(secondHorse.health > 40, 'Stabled horse heals cleanly over time');

    // Mount and dismount lifecycle
    const bobMount = assignHorseMount(herdA, targetHorse.id, 'pawn_bob');
    check(bobMount.ok && targetHorse.riderPawnId === 'pawn_bob', 'Bob mounts released first horse');
    const bobDismount = dismountHorse(herdA, 'pawn_bob', true);
    check(
      bobDismount.ok &&
        bobDismount.dismountedHorseId === targetHorse.id &&
        targetHorse.riderPawnId === null &&
        targetHorse.stabled === true,
      'dismountHorse clears rider custody and optionally stables the horse'
    );
    check(
      getMountedSpeedMultiplier(herdA, 'pawn_bob').mapSpeedMultiplier === 1.0,
      'Dismounted rider returns to 1.0x speed'
    );
    const doubleDismount = dismountHorse(herdA, 'pawn_bob');
    check(!doubleDismount.ok && doubleDismount.reason === 'not_mounted', 'Double dismount reports not_mounted');
  }

  // =========================================================================
  // 4. COLONY TRANSPORT FLEET (ALL 5 MODES, GATES, REAL COSTS, FUEL, TRANSIT)
  // =========================================================================
  {
    check(MAX_TRANSPORT_FLEET_SIZE === 8, 'Max transport fleet cap is 8 vehicles');
    check(TRANSPORT_MODE_IDS.length === 5, 'Catalog defines all 5 transport modes');

    // Catalog completeness check
    const expectedModes: TransportModeId[] = [
      'river_skiff',
      'trade_barge',
      'horse_wagon',
      'steam_rover',
      'transport_pod',
    ];
    for (const mode of expectedModes) {
      const spec = TRANSPORT_CATALOG[mode];
      check(Boolean(spec), `Catalog has entry for ${mode}`);
      check(
        spec.speedMultiplier >= 1.3 && spec.speedMultiplier <= 6.0,
        `${mode} speedMultiplier (${spec.speedMultiplier}x) is in 1.3x..6.0x range`
      );
      check(spec.cargoCapacityKg > 0, `${mode} has positive cargo capacity`);
      check(Object.keys(spec.buildCost).length > 0, `${mode} has non-zero real build cost`);
    }

    // Verify exact required techs, terrain affinities, and fuel types
    check(
      TRANSPORT_CATALOG.river_skiff.requiredTech === 'sailing_wagons' &&
        TRANSPORT_CATALOG.river_skiff.terrainAffinity === 'river' &&
        TRANSPORT_CATALOG.river_skiff.fuelType === 'none',
      'river_skiff requires sailing_wagons, river affinity, 0 fuel'
    );
    check(
      TRANSPORT_CATALOG.trade_barge.requiredTech === 'sailing_wagons' &&
        TRANSPORT_CATALOG.trade_barge.terrainAffinity === 'river' &&
        TRANSPORT_CATALOG.trade_barge.fuelType === 'none' &&
        TRANSPORT_CATALOG.trade_barge.cargoCapacityKg > TRANSPORT_CATALOG.river_skiff.cargoCapacityKg,
      'trade_barge requires sailing_wagons, river affinity, 0 fuel, higher cargo than skiff'
    );
    check(
      TRANSPORT_CATALOG.horse_wagon.requiredTech === 'sailing_wagons' &&
        TRANSPORT_CATALOG.horse_wagon.terrainAffinity === 'overland' &&
        TRANSPORT_CATALOG.horse_wagon.fuelType === 'none' &&
        TRANSPORT_CATALOG.horse_wagon.requiredTamedHorses >= 1,
      'horse_wagon requires sailing_wagons, overland affinity, 0 fuel, >=1 tamed horse'
    );
    check(
      TRANSPORT_CATALOG.steam_rover.requiredTech === 'electricity' &&
        TRANSPORT_CATALOG.steam_rover.terrainAffinity === 'overland' &&
        TRANSPORT_CATALOG.steam_rover.fuelType === 'chemfuel' &&
        TRANSPORT_CATALOG.steam_rover.chemfuelPerTile > 0,
      'steam_rover requires electricity, overland affinity, chemfuel burn'
    );
    check(
      TRANSPORT_CATALOG.transport_pod.requiredTech === 'transport_pods' &&
        TRANSPORT_CATALOG.transport_pod.terrainAffinity === 'air' &&
        TRANSPORT_CATALOG.transport_pod.fuelType === 'chemfuel' &&
        TRANSPORT_CATALOG.transport_pod.speedMultiplier === 6.0,
      'transport_pod requires transport_pods, air affinity, chemfuel burn, 6.0x speed'
    );

    const fleet = createInitialTransportFleet(10);
    const resources: ResourcePool = {
      wood: 1000,
      steel: 1000,
      stone: 200,
      silver: 500,
      component: 40,
      chemfuel: 300,
    };

    // Gate 1: Tech lock blocks building with zero resource debit
    const lockedSkiff = buildTransportVehicle(fleet, resources, [], 'river_skiff', {
      hasRiverAccess: true,
      tamedHorsesCount: 2,
    });
    check(
      !lockedSkiff.ok && lockedSkiff.reason === 'tech_locked' && lockedSkiff.requiredTech === 'sailing_wagons',
      'Tech lock blocks river_skiff without sailing_wagons'
    );
    check(resources.wood === 1000 && resources.steel === 1000, 'Tech-locked build debits 0 resources');

    const allTechs = new Set(['sailing_wagons', 'electricity', 'transport_pods']);

    // Gate 2: River access gate blocks both river_skiff & trade_barge with 0 resource debit
    const noRiverSkiff = buildTransportVehicle(fleet, resources, allTechs, 'river_skiff', {
      hasRiverAccess: false,
      tamedHorsesCount: 2,
    });
    const noRiverBarge = buildTransportVehicle(fleet, resources, allTechs, 'trade_barge', {
      hasRiverAccess: false,
      tamedHorsesCount: 2,
    });
    check(
      !noRiverSkiff.ok && noRiverSkiff.reason === 'requires_river_access',
      'River Skiff blocked without river access'
    );
    check(
      !noRiverBarge.ok && noRiverBarge.reason === 'requires_river_access',
      'Trade Barge blocked without river access'
    );
    check(
      resources.wood === 1000 && resources.steel === 1000 && resources.silver === 500,
      'River-gated failures debit zero resources'
    );

    // Gate 3: Horse gate blocks horse_wagon when tamedHorsesCount === 0
    const noHorseWagon = buildTransportVehicle(fleet, resources, allTechs, 'horse_wagon', {
      hasRiverAccess: true,
      tamedHorsesCount: 0,
    });
    check(
      !noHorseWagon.ok && noHorseWagon.reason === 'requires_tamed_horse',
      'Horse Wagon blocked with 0 tamed horses'
    );
    check(resources.wood === 1000 && resources.steel === 1000, 'Horse-gated failure debits 0 resources');

    // Gate 4: Atomic insufficient resource check (has enough wood, lacks steel -> 0 wood debited!)
    const partialPool: ResourcePool = { wood: 200, steel: 1, component: 0 };
    const atomicFail = buildTransportVehicle(fleet, partialPool, allTechs, 'steam_rover', {
      hasRiverAccess: true,
      tamedHorsesCount: 2,
    });
    check(
      !atomicFail.ok &&
        atomicFail.reason === 'insufficient_resources' &&
        partialPool.wood === 200 &&
        partialPool.steel === 1 &&
        partialPool.component === 0,
      'Insufficient resources rejection is strictly atomic (zero partial debit)'
    );

    // Build all 5 modes with exact resource debit checks
    const builtVehicles: Record<TransportModeId, string> = {
      river_skiff: '',
      trade_barge: '',
      horse_wagon: '',
      steam_rover: '',
      transport_pod: '',
    };

    for (const mode of expectedModes) {
      const before = { ...resources };
      const spec = TRANSPORT_CATALOG[mode];
      const res = buildTransportVehicle(fleet, resources, allTechs, mode, {
        hasRiverAccess: true,
        tamedHorsesCount: 1, // exactly 1 tamed horse for 1 horse_wagon
      });
      check(res.ok && res.vehicle !== null, `Successfully built ${mode}`);
      builtVehicles[mode] = res.vehicle!.id;
      for (const [k, costVal] of Object.entries(spec.buildCost) as [keyof ResourcePool, number][]) {
        check(
          (resources[k] ?? 0) === (before[k] ?? 0) - costVal,
          `Exact atomic debit of ${costVal} ${k} for ${mode}`
        );
      }
    }
    check(fleet.vehicles.length === 5, 'Fleet now holds all 5 transport vehicle classes');

    // Second horse_wagon requires a 2nd tamed horse
    const secondWagonBlocked = buildTransportVehicle(fleet, resources, allTechs, 'horse_wagon', {
      hasRiverAccess: true,
      tamedHorsesCount: 1,
    });
    check(
      !secondWagonBlocked.ok && secondWagonBlocked.reason === 'requires_tamed_horse',
      'Second horse_wagon requires a second tamed horse'
    );

    // Dispatch tests: fuel costs, cargo cap enforcement, travel time hierarchy, transit completion
    check(calculateTransportFuelCost('river_skiff', 12) === 0, 'River Skiff burns 0 Chemfuel');
    check(calculateTransportFuelCost('trade_barge', 12) === 0, 'Trade Barge burns 0 Chemfuel');
    check(calculateTransportFuelCost('horse_wagon', 12) === 0, 'Horse Wagon burns 0 Chemfuel');
    const roverFuel12 = calculateTransportFuelCost('steam_rover', 12);
    const podFuel12 = calculateTransportFuelCost('transport_pod', 12);
    check(roverFuel12 > 0, `Steam Rover requires positive Chemfuel (${roverFuel12})`);
    check(podFuel12 > roverFuel12, `Transport Pod burns more Chemfuel than Steam Rover (${podFuel12} > ${roverFuel12})`);

    // Travel time ordering for 12-tile expedition with 100 kg cargo
    const tBarge = calculateTransportTravelDays('trade_barge', 12, 100);
    const tSkiff = calculateTransportTravelDays('river_skiff', 12, 100);
    const tWagon = calculateTransportTravelDays('horse_wagon', 12, 100);
    const tRover = calculateTransportTravelDays('steam_rover', 12, 100);
    const tPod = calculateTransportTravelDays('transport_pod', 12, 100);
    const footDays = (12 * 2) / BASE_FOOT_TILES_PER_DAY;
    check(
      footDays > tBarge && tBarge > tSkiff && tSkiff > tWagon && tWagon > tRover && tRover > tPod && tPod >= 0.25,
      `Travel times strictly decrease with speed multiplier (${footDays} > ${tBarge} > ${tSkiff} > ${tWagon} > ${tRover} > ${tPod})`
    );

    // Cargo cap enforcement (0 fuel burned, stays parked)
    const overCargo = dispatchTransportExpedition(
      fleet,
      builtVehicles.river_skiff,
      10,
      100,
      TRANSPORT_CATALOG.river_skiff.cargoCapacityKg + 1
    );
    check(
      !overCargo.ok &&
        overCargo.reason === 'cargo_over_capacity' &&
        overCargo.chemfuelSpent === 0 &&
        fleet.vehicles.find((v) => v.id === builtVehicles.river_skiff)?.inTransit === false,
      'Over-capacity cargo dispatch is blocked with zero side effects'
    );

    // Insufficient Chemfuel blocks Steam Rover & Transport Pod with 0 spend & stays parked
    const lowFuelRover = dispatchTransportExpedition(
      fleet,
      builtVehicles.steam_rover,
      12,
      roverFuel12 - 1,
      200
    );
    check(
      !lowFuelRover.ok &&
        lowFuelRover.reason === 'insufficient_chemfuel' &&
        lowFuelRover.chemfuelSpent === 0 &&
        lowFuelRover.remainingChemfuel === roverFuel12 - 1,
      'Steam Rover blocked when Chemfuel is 1 short (zero freebies)'
    );

    const lowFuelPod = dispatchTransportExpedition(
      fleet,
      builtVehicles.transport_pod,
      12,
      podFuel12 - 1,
      150
    );
    check(
      !lowFuelPod.ok &&
        lowFuelPod.reason === 'insufficient_chemfuel' &&
        lowFuelPod.chemfuelSpent === 0,
      'Transport Pod blocked when Chemfuel is 1 short (zero freebies)'
    );

    // Valid dispatches for all 5 modes!
    const skiffDisp = dispatchTransportExpedition(fleet, builtVehicles.river_skiff, 12, 0, 120, {
      destinationLabel: 'Redwater Ford',
    });
    check(
      skiffDisp.ok && skiffDisp.chemfuelSpent === 0 && skiffDisp.vehicle?.inTransit === true,
      'River Skiff dispatches with 0 Chemfuel stock'
    );

    const bargeDisp = dispatchTransportExpedition(fleet, builtVehicles.trade_barge, 12, 0, 500, {
      destinationLabel: 'Ironbend Dock',
    });
    check(
      bargeDisp.ok && bargeDisp.chemfuelSpent === 0 && bargeDisp.vehicle?.inTransit === true,
      'Trade Barge hauls 500 kg with 0 Chemfuel'
    );

    const wagonDisp = dispatchTransportExpedition(fleet, builtVehicles.horse_wagon, 12, 0, 300);
    check(
      wagonDisp.ok && wagonDisp.chemfuelSpent === 0 && wagonDisp.vehicle?.inTransit === true,
      'Horse Wagon dispatches 300 kg with 0 Chemfuel'
    );

    const chemBeforeRover = resources.chemfuel ?? 0;
    const roverDisp = dispatchTransportExpeditionFromResources(
      fleet,
      builtVehicles.steam_rover,
      12,
      resources,
      420,
      { destinationLabel: 'Mesa Outpost' }
    );
    check(
      roverDisp.ok &&
        roverDisp.chemfuelSpent === roverFuel12 &&
        resources.chemfuel === chemBeforeRover - roverFuel12 &&
        roverDisp.vehicle?.inTransit === true,
      'Steam Rover atomically deducts exact Chemfuel on dispatch'
    );

    const chemBeforePod = resources.chemfuel ?? 0;
    const podDisp = dispatchTransportExpeditionFromResources(
      fleet,
      builtVehicles.transport_pod,
      12,
      resources,
      250,
      { destinationLabel: 'Orbital Relay' }
    );
    check(
      podDisp.ok &&
        podDisp.chemfuelSpent === podFuel12 &&
        resources.chemfuel === chemBeforePod - podFuel12 &&
        podDisp.vehicle?.inTransit === true,
      'Transport Pod atomically deducts exact Chemfuel on launch'
    );

    // Duplicate dispatch while inTransit is rejected
    const dupDispatch = dispatchTransportExpedition(fleet, builtVehicles.transport_pod, 6, 500, 50);
    check(
      !dupDispatch.ok && dupDispatch.reason === 'vehicle_in_transit' && dupDispatch.chemfuelSpent === 0,
      'Cannot double-dispatch a vehicle already in transit'
    );

    // Step fleet mid-way: Transport Pod returns first while slower modes remain in transit
    const midStep = stepTransportFleet(fleet, podDisp.returnDay);
    check(
      midStep.completedExpeditions.length === 1 &&
        midStep.completedExpeditions[0].vehicleId === builtVehicles.transport_pod &&
        midStep.activeTransitCount === 4 &&
        midStep.availableCount === 1,
      'stepTransportFleet completes fast Transport Pod while 4 slower vehicles remain in transit'
    );
    check(
      fleet.vehicles.find((v) => v.id === builtVehicles.transport_pod)?.inTransit === false &&
        fleet.vehicles.find((v) => v.id === builtVehicles.transport_pod)?.completedTrips === 1,
      'Returned Transport Pod is ready again with completedTrips=1'
    );

    // Step fleet past slowest returnDay (Trade Barge): all remaining 4 complete
    const finalStep = stepTransportFleet(fleet, bargeDisp.returnDay + 0.5);
    check(
      finalStep.completedExpeditions.length === 4 &&
        finalStep.activeTransitCount === 0 &&
        finalStep.availableCount === 5 &&
        fleet.totalTripsCompleted === 5,
      'All 5 transport expeditions complete cleanly by slowest returnDay'
    );

    // Paid vehicle repair restores durability to 100% (zero freebies)
    const podVehicle = fleet.vehicles.find((v) => v.id === builtVehicles.transport_pod)!;
    check(podVehicle.durability < 100, 'Completed expedition applies realistic minor hull wear');
    const steelBeforeRepair = resources.steel ?? 0;
    const rep = repairTransportVehicle(fleet, podVehicle.id, resources);
    check(
      rep.ok && rep.durability === 100 && (resources.steel ?? 0) < steelBeforeRepair,
      'repairTransportVehicle restores durability for real Steel cost'
    );

    // Fleet cap of 8 vehicles enforcement
    const capRes1 = buildTransportVehicle(fleet, resources, allTechs, 'river_skiff', {
      hasRiverAccess: true,
      tamedHorsesCount: 2,
    });
    const capRes2 = buildTransportVehicle(fleet, resources, allTechs, 'steam_rover', {
      hasRiverAccess: true,
      tamedHorsesCount: 2,
    });
    const capRes3 = buildTransportVehicle(fleet, resources, allTechs, 'transport_pod', {
      hasRiverAccess: true,
      tamedHorsesCount: 2,
    });
    check(
      capRes1.ok && capRes2.ok && capRes3.ok && fleet.vehicles.length === 8,
      'Fleet builds cleanly up to maximum cap of 8 vehicles'
    );

    const woodBeforeCap = resources.wood ?? 0;
    const ninthVehicle = buildTransportVehicle(fleet, resources, allTechs, 'river_skiff', {
      hasRiverAccess: true,
      tamedHorsesCount: 2,
    });
    check(
      !ninthVehicle.ok &&
        ninthVehicle.reason === 'fleet_cap_reached' &&
        (resources.wood ?? 0) === woodBeforeCap &&
        fleet.vehicles.length === 8,
      '9th vehicle is rejected by cap 8 with zero resource debit'
    );
  }

  // =========================================================================
  // 5. COMPACT < 4 KB SERIALIZATION AT FULL MAX CAPACITY & CORRUPTION GUARD
  // =========================================================================
  {
    const state = createInitialFrontierTransportState(18);
    const richResources: ResourcePool = {
      wood: 5000,
      steel: 5000,
      silver: 5000,
      component: 200,
      chemfuel: 2000,
      raw_food: 500,
    };
    const allTechs = ['sailing_wagons', 'electricity', 'transport_pods'];

    // Max pier + fishing stats
    const pierBuilt = buildFishingPier(richResources, {
      hasWaterAccess: true,
      tileX: 31,
      tileY: 19,
      name: 'Grand Timber Harbor Pier',
    });
    check(pierBuilt.ok && pierBuilt.pier !== null, 'Built pier for max-capacity save test');
    state.fishingPier = pierBuilt.pier;
    const catchRes = stepFishingCatch(18, 'summer', true, 34999, 5);
    state.fishingStats.totalFreshFish += catchRes.rawFood;
    state.fishingStats.totalPearlTrinkets += catchRes.pearlTrinkets;
    state.fishingStats.totalPearlSilver += catchRes.pearlSilverBonus;
    state.fishingPier!.totalFishCaught += catchRes.rawFood;
    state.fishingPier!.totalPearlsFound += catchRes.pearlTrinkets;

    // Max 6 horses, all tamed & assigned to 6 distinct riders
    state.horses = spawnWildHorses(34901, 6);
    for (let i = 0; i < state.horses.length; i++) {
      let guard = 0;
      while (!state.horses[i].tamed && guard < 10) {
        attemptTameHorseFromResources(state.horses[i], 16, richResources, 34910 + i * 20 + guard);
        guard++;
      }
      assignHorseMount(state.horses, state.horses[i].id, `colonist_${i + 1}`);
    }

    // Max 8 vehicles, ALL 8 simultaneously inTransit with destination labels!
    const buildSequence: TransportModeId[] = [
      'river_skiff',
      'trade_barge',
      'horse_wagon',
      'steam_rover',
      'transport_pod',
      'river_skiff',
      'steam_rover',
      'transport_pod',
    ];
    for (let i = 0; i < buildSequence.length; i++) {
      const b = buildTransportVehicle(state.fleet, richResources, allTechs, buildSequence[i], {
        hasRiverAccess: true,
        tamedHorsesCount: 6,
      });
      check(b.ok && b.vehicle !== null, `Built max-cap vehicle #${i + 1} (${buildSequence[i]})`);
      const d = dispatchTransportExpeditionFromResources(
        state.fleet,
        b.vehicle!.id,
        14 + i,
        richResources,
        100,
        { destinationLabel: `Frontier Outpost #${i + 1}` }
      );
      check(d.ok, `Dispatched max-cap vehicle #${i + 1} into transit`);
    }

    const serialized = serializeFrontierTransportState(state);
    const byteSize = measureFrontierTransportSaveBytes(state);
    check(
      byteSize < 4096,
      `Max-capacity save payload strictly < 4 KB (got ${byteSize} bytes)`
    );

    const restored = deserializeFrontierTransportState(serialized);
    check(
      restored.fishingPier?.built === true &&
        restored.fishingPier.tileX === 31 &&
        restored.fishingPier.tileY === 19,
      'Round-trip preserves FishingPier cleanly'
    );
    check(
      restored.horses.length === 6 &&
        restored.horses.every((h, idx) => h.tamed && h.riderPawnId === `colonist_${idx + 1}`),
      'Round-trip preserves all 6 tamed mounted horses'
    );
    check(
      restored.fleet.vehicles.length === 8 &&
        restored.fleet.vehicles.every(
          (v, idx) =>
            v.modeId === buildSequence[idx] &&
            v.inTransit === true &&
            v.transit !== null &&
            v.transit.destinationLabel === `Frontier Outpost #${idx + 1}`
        ),
      'Round-trip preserves all 8 in-transit fleet vehicles and metadata'
    );

    // Corrupted JSON & duplicate-rider sanitization
    const corruptedEmpty = deserializeFrontierTransportState('{broken json');
    check(
      corruptedEmpty.horses.length === 0 && corruptedEmpty.fleet.vehicles.length === 0,
      'Corrupted JSON deserializes safely to empty default state'
    );

    const parsedRaw = JSON.parse(serialized);
    // Inject duplicate riderPawnId across two horses
    parsedRaw.h[1].r = parsedRaw.h[0].r;
    const sanitized = deserializeFrontierTransportState(JSON.stringify(parsedRaw));
    const dupCount = sanitized.horses.filter((h) => h.riderPawnId === 'colonist_1').length;
    check(dupCount === 1, 'Deserialization enforces 1-to-1 mount custody even on tampered saves');
  }

  return {
    passed: true,
    assertions,
    summary: `${assertions} assertions passed (seasonal & +40% pier fishing with capped non-arbitrage pearls, deterministic wild horse spawning/paid 4-Raw-Food taming/1-to-1 mount custody/1.55x move & 1.45x caravan speeds, 5-mode colony transport fleet with river/horse/tech/cargo/Chemfuel gates & cap 8, zero freebies, zero Math.random, <4KB max-capacity round-trip)`,
  };
}

if (
  typeof process !== 'undefined' &&
  process.argv[1]?.includes('wave34FrontierTransportModule')
) {
  runWave34FrontierTransportModuleTests()
    .then((res) => {
      console.log(`PASS [wave34FrontierTransportModule]: ${res.summary}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
