import fs from 'node:fs';
import path from 'node:path';
import {
  AGRI_TAMING_SAVE_MAX_BYTES,
  ANIMAL_SPECIES_CATALOG,
  ANIMAL_SPECIES_IDS,
  ANIMAL_TRAINING_CATALOG,
  ANIMAL_TRAINING_SKILLS,
  BASE_CARAVAN_TILES_PER_DAY,
  BONDED_ANIMAL_MOOD_BONUS,
  BONDED_GRIEF_DURATION_DAYS,
  BONDED_PET_GRIEF_MOOD_PENALTY,
  CARAVAN_STATUS_LABELS,
  CARAVAN_STATUSES,
  CLIMATE_HAZARD_CATALOG,
  CLIMATE_HAZARD_IDS,
  COLD_SNAP_TEMP_DELTA_C,
  COLONIST_CARRY_CAPACITY_KG,
  CROP_BLIGHT_DAILY_SPREAD_PCT,
  CROP_CATALOG,
  CROP_IDS,
  HEAT_WAVE_TEMP_DELTA_C,
  SOIL_TIER_CATALOG,
  SOIL_TIER_IDS,
  TOXIC_FALLOUT_OUTDOOR_BUILDUP_PER_DAY,
  TRADE_GOOD_CATALOG,
  TRADE_GOOD_IDS,
  VOLCANIC_WINTER_LIGHT_PENALTY_PCT,
  VOLCANIC_WINTER_TEMP_DELTA_C,
  WORLD_QUEST_CATALOG,
  WORLD_QUEST_STATUS_LABELS,
  WORLD_QUEST_STATUSES,
  WORLD_QUEST_TYPES,
  computeAgriTradeQuote,
  computeCaravanCarryCapacityKg,
  computeCropEffectiveFertility,
  computeZeroArbitrageTradeRequestPayout,
  createAgriTamingCaravanState,
  deserializeAgriTamingFromSave,
  dispatchWorldCaravan,
  getAgriTamingCaravanDigest,
  getAgriTamingSaveBytes,
  getColonistAnimalMoodDelta,
  quarantineCropBlight,
  recordAnimalLoss,
  registerCropPlot,
  resolveWorldQuest,
  sanitizePlainEnglishLabel,
  serializeAgriTamingForSave,
  spawnWorldQuest,
  stepAgriTamingCaravanDaily,
  tameWildAnimal,
  trainColonyAnimal,
  triggerClimateHazard,
  triggerCropBlight,
  type AgriTamingCaravanState,
} from '../src/game/systems/rimworldAgriTamingCaravans';

const SNAKE_CASE_REGEX = /\b[a-z]+_[a-z0-9_]+\b/;

export function runWave62RimworldAgriTamingTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const failures: string[] = [];
  let heavyBytes = 0;
  let maxCapBytes = 0;

  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) {
      failures.push(message);
    }
  };

  // Poison Math.random during the entire test run to guarantee 100% deterministic execution
  const originalRandom = Math.random;
  Math.random = () => {
    throw new Error('Forbidden Math.random() invoked in deterministic RimWorld Agri/Taming/Caravans core');
  };

  try {
    // ========================================================================
    // 1. Catalog & Constant Integrity
    // ========================================================================
    check(SOIL_TIER_IDS.length === 4, `Expected 4 soil tiers (3 soil + hydroponics), got ${SOIL_TIER_IDS.length}`);
    check(
      SOIL_TIER_CATALOG.stony_soil.fertilityPct === 70 &&
        SOIL_TIER_CATALOG.normal_soil.fertilityPct === 100 &&
        SOIL_TIER_CATALOG.rich_soil.fertilityPct === 140 &&
        SOIL_TIER_CATALOG.hydroponics_basin.fertilityPct === 280 &&
        SOIL_TIER_CATALOG.hydroponics_basin.indoorWeatherImmune,
      'Soil fertility tiers must be exact: Stony 70%, Normal 100%, Rich 140%, Hydroponics 280% weather-immune'
    );

    check(CROP_IDS.length === 5, `Expected 5 crops, got ${CROP_IDS.length}`);
    check(
      CROP_CATALOG.potato.fertilitySensitivity < CROP_CATALOG.rice.fertilitySensitivity &&
        CROP_CATALOG.potato.fertilitySensitivity < CROP_CATALOG.corn.fertilitySensitivity &&
        CROP_CATALOG.potato.fertilitySensitivity === 0.4,
      'Potato must have authentic low fertility sensitivity (0.40) for Stony Soil resilience'
    );
    check(
      CROP_CATALOG.devilstrand.growDays > CROP_CATALOG.corn.growDays &&
        CROP_CATALOG.devilstrand.growDays >= 20 &&
        CROP_CATALOG.devilstrand.yieldGood === 'devilstrand_cloth' &&
        CROP_CATALOG.devilstrand.armorSharpRating >= 1.2 &&
        CROP_CATALOG.devilstrand.armorHeatRating >= 2.5,
      'Devilstrand must have the longest grow cycle and elite sharp/heat armor cloth yield'
    );

    check(CLIMATE_HAZARD_IDS.length === 4, `Expected 4 climate hazards, got ${CLIMATE_HAZARD_IDS.length}`);
    check(
      CROP_BLIGHT_DAILY_SPREAD_PCT === 18 &&
        VOLCANIC_WINTER_TEMP_DELTA_C === -12 &&
        VOLCANIC_WINTER_LIGHT_PENALTY_PCT === 45 &&
        COLD_SNAP_TEMP_DELTA_C === -18 &&
        HEAT_WAVE_TEMP_DELTA_C === 16,
      'Blight spread (+18%/day) and weather deltas (-12C/-45% light, -18C, +16C) must be exact'
    );

    check(ANIMAL_SPECIES_IDS.length === 5, `Expected 5 animal species, got ${ANIMAL_SPECIES_IDS.length}`);
    const wildnessSet = new Set(ANIMAL_SPECIES_IDS.map((id) => ANIMAL_SPECIES_CATALOG[id].wildness));
    const carrySet = new Set(ANIMAL_SPECIES_IDS.map((id) => ANIMAL_SPECIES_CATALOG[id].packCarryKg));
    const combatSet = new Set(ANIMAL_SPECIES_IDS.map((id) => ANIMAL_SPECIES_CATALOG[id].combatPower));
    const bondSet = new Set(ANIMAL_SPECIES_IDS.map((id) => ANIMAL_SPECIES_CATALOG[id].bondChance));
    check(
      wildnessSet.size === 5 && carrySet.size === 5 && combatSet.size === 5 && bondSet.size === 5,
      'All 5 frontier animal species must have strictly distinct wildness, pack carry kg, combat power, and bond chance'
    );
    check(
      ANIMAL_SPECIES_CATALOG.muffalo.woolPerDay > 0 &&
        ANIMAL_SPECIES_CATALOG.muffalo.milkPerDay > 0 &&
        ANIMAL_SPECIES_CATALOG.thrumbo.woolPerDay > 0 &&
        ANIMAL_SPECIES_CATALOG.horse.caravanSpeedBonusPct > 0 &&
        ANIMAL_SPECIES_CATALOG.thrumbo.combatPower > ANIMAL_SPECIES_CATALOG.warg.combatPower,
      'Muffalo wool/milk, Thrumbofur/titan combat, Horse speed bonus, and Warg predator roles match RimWorld'
    );

    check(ANIMAL_TRAINING_SKILLS.length === 4, `Expected 4 training skills, got ${ANIMAL_TRAINING_SKILLS.length}`);
    check(
      ANIMAL_TRAINING_CATALOG.obedience.prerequisite === null &&
        ANIMAL_TRAINING_CATALOG.release_attack.prerequisite === 'obedience' &&
        ANIMAL_TRAINING_CATALOG.rescue.prerequisite === 'obedience' &&
        ANIMAL_TRAINING_CATALOG.haul.prerequisite === 'obedience',
      'Obedience must be prerequisite for Release Attack, Rescue, and Haul'
    );
    check(
      BONDED_ANIMAL_MOOD_BONUS === 5 && BONDED_PET_GRIEF_MOOD_PENALTY === -8,
      'Bonded animal morale (+5) and bonded-pet grief (-8) must be exact'
    );
    check(WORLD_QUEST_TYPES.length === 6, `Expected 6 world quest types, got ${WORLD_QUEST_TYPES.length}`);
    check(AGRI_TAMING_SAVE_MAX_BYTES === 2560, `Save max budget must be 2560 bytes (<2.5KB)`);

    // ========================================================================
    // 2. Soil Fertility, Potato Stony-Soil Resilience, Devilstrand & Hydroponics
    // ========================================================================
    const potStonyFert = computeCropEffectiveFertility('potato', 'stony_soil');
    const riceStonyFert = computeCropEffectiveFertility('rice', 'stony_soil');
    const cornStonyFert = computeCropEffectiveFertility('corn', 'stony_soil');
    check(
      potStonyFert === 0.88 && riceStonyFert === 0.7 && cornStonyFert === 0.7 && potStonyFert > riceStonyFert,
      `Potato on Stony Soil must retain 88% effective fertility vs 70% for Rice/Corn (got ${potStonyFert} vs ${riceStonyFert})`
    );
    check(
      computeCropEffectiveFertility('rice', 'rich_soil') === 1.4 &&
        computeCropEffectiveFertility('rice', 'hydroponics_basin') === 2.8,
      'Rice must scale to 140% on Rich Soil and 280% in Hydroponics Basin'
    );

    // Compare stony soil yield efficiency: Potato outperforms Rice over 12 days on Stony Soil
    const stonyRiceStart = createAgriTamingCaravanState({
      seed: 101,
      stockpile: { food: 0 },
      plots: [{ id: 'sr', name: 'Stony Rice Patch', cropId: 'rice', soilType: 'stony_soil', totalTiles: 10 }],
    });
    const stonyPotatoStart = createAgriTamingCaravanState({
      seed: 101,
      stockpile: { food: 0 },
      plots: [{ id: 'sp', name: 'Stony Potato Patch', cropId: 'potato', soilType: 'stony_soil', totalTiles: 10 }],
    });
    const stonyRice14 = stepAgriTamingCaravanDaily(stonyRiceStart, { days: 14 }).state;
    const stonyPotato14 = stepAgriTamingCaravanDaily(stonyPotatoStart, { days: 14 }).state;
    check(
      stonyPotato14.stockpile.food > stonyRice14.stockpile.food,
      `On Stony Soil over 14 days, Potato (${stonyPotato14.stockpile.food}) must out-yield Rice (${stonyRice14.stockpile.food})`
    );

    // Compare soil fertility progression: Stony < Normal < Rich < Hydroponics
    const fertTest = createAgriTamingCaravanState({
      seed: 102,
      plots: [
        { id: 'f-stony', name: 'Stony Field', cropId: 'corn', soilType: 'stony_soil', totalTiles: 10 },
        { id: 'f-norm', name: 'Normal Field', cropId: 'corn', soilType: 'normal_soil', totalTiles: 10 },
        { id: 'f-rich', name: 'Rich Field', cropId: 'corn', soilType: 'rich_soil', totalTiles: 10 },
        { id: 'f-hydro', name: 'Hydro Bay', cropId: 'rice', soilType: 'hydroponics_basin', totalTiles: 10 },
      ],
    });
    const fertDay2 = stepAgriTamingCaravanDaily(fertTest, { days: 2 }).state;
    const pStony = fertDay2.plots.find((p) => p.id === 'f-stony')!;
    const pNorm = fertDay2.plots.find((p) => p.id === 'f-norm')!;
    const pRich = fertDay2.plots.find((p) => p.id === 'f-rich')!;
    check(
      pStony.growthProgress < pNorm.growthProgress && pNorm.growthProgress < pRich.growthProgress,
      `Growth must rank Stony (${pStony.growthProgress}) < Normal (${pNorm.growthProgress}) < Rich (${pRich.growthProgress})`
    );
    check(
      fertDay2.totalHarvests >= 1 && fertDay2.stockpile.food > fertTest.stockpile.food,
      'Hydroponics Basin Rice (280% fertility) must complete a full harvest within 2 days'
    );
    // Input immutability check
    check(
      fertTest.day === 1 && fertTest.plots[0].growthProgress === 0,
      'stepAgriTamingCaravanDaily must not mutate input state'
    );

    // Devilstrand long grow cycle + elite armor cloth harvest & Healroot herbal medicine
    const specialCrops = createAgriTamingCaravanState({
      seed: 103,
      stockpile: { devilstrand_cloth: 0, herbal_medicine: 0 },
      plots: [
        { id: 'ds', name: 'Crimson Mushroom Bed', cropId: 'devilstrand', soilType: 'normal_soil', totalTiles: 10 },
        { id: 'hr', name: 'Herb Garden', cropId: 'healroot', soilType: 'normal_soil', totalTiles: 12 },
      ],
    });
    const day10Special = stepAgriTamingCaravanDaily(specialCrops, { days: 10 }).state;
    check(
      day10Special.stockpile.herbal_medicine === 12 && day10Special.stockpile.devilstrand_cloth === 0,
      `At Day 10, Healroot must have harvested 12 Herbal Medicine while Devilstrand is still maturing (got med=${day10Special.stockpile.herbal_medicine}, cloth=${day10Special.stockpile.devilstrand_cloth})`
    );
    const day24Special = stepAgriTamingCaravanDaily(day10Special, { days: 14 }).state;
    check(
      day24Special.stockpile.devilstrand_cloth === 60,
      `By Day 24, 10 tiles of Devilstrand must harvest 60 elite Devilstrand Cloth (got ${day24Special.stockpile.devilstrand_cloth})`
    );

    // Hydroponics zero-freebie power & Sun Lamp checks
    const hydroFailState = createAgriTamingCaravanState({
      seed: 104,
      plots: [
        {
          id: 'h-nopow',
          name: 'Blackout Basin',
          cropId: 'rice',
          soilType: 'hydroponics_basin',
          totalTiles: 8,
          growthProgress: 0.6,
          roofed: true,
          powered: false,
          sunLampActive: true,
        },
        {
          id: 'h-nolamp',
          name: 'Dark Basin',
          cropId: 'rice',
          soilType: 'hydroponics_basin',
          totalTiles: 8,
          growthProgress: 0.4,
          roofed: true,
          powered: true,
          sunLampActive: false,
        },
      ],
    });
    const hydroFailDay1 = stepAgriTamingCaravanDaily(hydroFailState, { days: 1 }).state;
    check(
      hydroFailDay1.plots[0].growthProgress < 0.6 && hydroFailDay1.plots[1].growthProgress === 0.4,
      'Unpowered hydroponics must wilt crops and unlit roofed basins must get zero growth (zero freebies)'
    );

    // ========================================================================
    // 3. Crop Blight Outbreak, +18%/day Spread & quarantineCropBlight
    // ========================================================================
    const blightBase = createAgriTamingCaravanState({
      seed: 201,
      stockpile: { food: 0 },
      plots: [
        { id: 'bl-corn', name: 'East Cornfield', cropId: 'corn', soilType: 'rich_soil', totalTiles: 20, growthProgress: 0.5 },
        { id: 'bl-ds', name: 'Devilstrand Patch', cropId: 'devilstrand', soilType: 'rich_soil', totalTiles: 10, growthProgress: 0.5 },
      ],
    });

    const dsResist = triggerCropBlight(blightBase, { plotId: 'bl-ds' });
    check(!dsResist.ok, 'Devilstrand must resist spontaneous crop blight unless explicitly forced');

    const blighted = triggerCropBlight(blightBase, { plotId: 'bl-corn', initialBlightedPct: 14 });
    check(
      blighted.ok && blighted.state.plots[0].blightedPct === 14 && blightBase.plots[0].blightedPct === 0,
      'triggerCropBlight must infect target plot immutably at 14%'
    );

    const spreadDay1 = stepAgriTamingCaravanDaily(blighted.state, { days: 1 });
    const spreadDay2 = stepAgriTamingCaravanDaily(spreadDay1.state, { days: 1 });
    check(
      spreadDay1.state.plots[0].blightedPct === 32 &&
        spreadDay2.state.plots[0].blightedPct === 50 &&
        spreadDay1.report.blightSpreadEvents === 1,
      `Unchecked blight must spread deterministically at exact +18%/day (14 -> 32 -> 50, got ${spreadDay1.state.plots[0].blightedPct} -> ${spreadDay2.state.plots[0].blightedPct})`
    );

    // Ignoring blight completely wipes out the entire crop with 0 harvest
    const wipedOut = stepAgriTamingCaravanDaily(spreadDay2.state, { days: 3 });
    check(
      wipedOut.state.plots[0].growthProgress === 0 &&
        wipedOut.state.stockpile.food === 0 &&
        wipedOut.report.cropsLostToWeatherOrBlight >= 20,
      'Unquarantined blight reaching 100% must destroy the entire crop with zero free harvest'
    );

    // Quarantine validation (zero freebies) & successful cut
    const zeroWorkerQ = quarantineCropBlight(spreadDay1.state, { plotId: 'bl-corn', workerCount: 0 });
    check(!zeroWorkerQ.result.ok, 'quarantineCropBlight with 0 workers must be rejected');

    const cleanPlotQ = quarantineCropBlight(blightBase, { plotId: 'bl-corn', workerCount: 1 });
    check(!cleanPlotQ.result.ok, 'quarantineCropBlight on an uninfected plot must be rejected');

    const quarantined = quarantineCropBlight(spreadDay1.state, {
      plotId: 'bl-corn',
      workerCount: 2,
      workerSkill: 10,
    });
    check(
      quarantined.result.ok &&
        quarantined.result.blightedPctCleared === 32 &&
        quarantined.result.tilesDestroyed >= 7 &&
        quarantined.result.remainingIntactRatio < 0.7 &&
        quarantined.state.plots[0].blightedPct === 0 &&
        quarantined.state.totalBlightQuarantines === 1,
      `quarantineCropBlight must clear 32% blight by cutting infected tiles without freebies (destroyed=${quarantined.result.tilesDestroyed}, intact=${quarantined.result.remainingIntactRatio})`
    );

    // After quarantine, blight stays 0 and surviving healthy tiles harvest reduced proportional yield
    const postQuarantine = stepAgriTamingCaravanDaily(quarantined.state, { days: 5 }).state;
    const fullCornHarvest = 20 * CROP_CATALOG.corn.harvestYieldPerTile; // 440
    check(
      postQuarantine.plots[0].blightedPct === 0 &&
        postQuarantine.stockpile.food > 0 &&
        postQuarantine.stockpile.food < fullCornHarvest,
      `Quarantined field must stay blight-free and yield reduced proportional harvest (${postQuarantine.stockpile.food} < full ${fullCornHarvest})`
    );

    // ========================================================================
    // 4. All 4 RimWorld Prolonged Climate Hazards
    // ========================================================================
    // 4A. Toxic Fallout: kills outdoor crops, poisons exposed outdoor settlers/animals,
    //     while indoor roofed Hydroponics + Sun Lamp keeps harvesting & sheltered settlers recover!
    const toxicStart = createAgriTamingCaravanState({
      seed: 301,
      stockpile: { food: 10 },
      plots: [
        { id: 'out-rice', name: 'Outdoor Rice', cropId: 'rice', soilType: 'rich_soil', totalTiles: 10, growthProgress: 0.7, roofed: false },
        { id: 'in-hydro', name: 'Bunker Hydroponics', cropId: 'rice', soilType: 'hydroponics_basin', totalTiles: 10, growthProgress: 0.2, roofed: true, powered: true, sunLampActive: true },
      ],
      colonistToxics: [
        { id: 'c-out', name: 'Vex', outdoorExposed: true },
        { id: 'c-in', name: 'Nora', outdoorExposed: false },
      ],
      animals: [
        { id: 'a-out', name: 'Ruff', speciesId: 'husky', bondedColonistId: 'c-in', bondedColonistName: 'Nora', outdoorExposed: true },
        { id: 'a-in', name: 'Bramble', speciesId: 'muffalo', outdoorExposed: false },
      ],
    });
    const toxicTriggered = triggerClimateHazard(toxicStart, { hazardId: 'toxic_fallout', durationDays: 7 });
    check(toxicTriggered.ok && toxicTriggered.state.activeHazards.length === 1, 'Toxic Fallout hazard must activate cleanly');

    const toxicDay2 = stepAgriTamingCaravanDaily(toxicTriggered.state, { days: 2 });
    check(
      toxicDay2.state.plots[0].growthProgress === 0 &&
        toxicDay2.state.totalHarvests >= 1 &&
        toxicDay2.state.stockpile.food > 10,
      'Toxic Fallout must kill outdoor crops while indoor roofed Hydroponics + Sun Lamp continues harvesting food'
    );
    check(
      toxicDay2.state.colonistToxics[0].toxicBuildupPct === TOXIC_FALLOUT_OUTDOOR_BUILDUP_PER_DAY * 2 &&
        toxicDay2.state.colonistToxics[1].toxicBuildupPct === 0,
      `Outdoor settler must accumulate +${TOXIC_FALLOUT_OUTDOOR_BUILDUP_PER_DAY}%/day toxic buildup (got ${toxicDay2.state.colonistToxics[0].toxicBuildupPct}%), sheltered settler 0%`
    );

    // Move exposed settler indoors -> recovers -12%/day; leave outdoor bonded dog exposed until toxic death -> triggers -8 grief!
    const toxicDay6 = stepAgriTamingCaravanDaily(toxicDay2.state, {
      days: 4,
      colonistExposure: [{ id: 'c-out', outdoorExposed: false }],
    });
    check(
      toxicDay6.state.colonistToxics[0].toxicBuildupPct === 0 &&
        toxicDay6.state.animals.some((a) => a.id === 'a-in') &&
        !toxicDay6.state.animals.some((a) => a.id === 'a-out') &&
        toxicDay6.report.toxicFatalities >= 1 &&
        toxicDay6.state.griefs.some((g) => g.colonistId === 'c-in' && g.moodPenalty === -8),
      'Sheltered settler must recover from toxic buildup while prolonged outdoor Toxic Fallout kills exposed bonded pet and inflicts -8 grief'
    );

    // 4B. Volcanic Winter (-12 C & -45% outdoor light)
    const vwBase = createAgriTamingCaravanState({
      seed: 302,
      baseOutdoorTempC: 21,
      plots: [
        { id: 'vw-out', name: 'Outdoor Corn', cropId: 'corn', soilType: 'normal_soil', totalTiles: 10 },
        { id: 'vw-in', name: 'Sun Lamp Basin', cropId: 'corn', soilType: 'hydroponics_basin', totalTiles: 10 },
      ],
    });
    const vwClearDay1 = stepAgriTamingCaravanDaily(vwBase, { days: 1 }).state;
    const vwActive = triggerClimateHazard(vwBase, { hazardId: 'volcanic_winter', durationDays: 5 }).state;
    const vwHazardDay1 = stepAgriTamingCaravanDaily(vwActive, { days: 1 });
    check(
      vwHazardDay1.report.effectiveOutdoorTempC === 9 &&
        vwHazardDay1.report.effectiveOutdoorLightPct === 55,
      `Volcanic Winter must apply exact -12C (21->9C) and -45% light (55%), got ${vwHazardDay1.report.effectiveOutdoorTempC}C and ${vwHazardDay1.report.effectiveOutdoorLightPct}%`
    );
    check(
      vwHazardDay1.state.plots[0].growthProgress < vwClearDay1.plots[0].growthProgress * 0.6 &&
        vwHazardDay1.state.plots[1].growthProgress === vwClearDay1.plots[1].growthProgress,
      'Volcanic Winter must severely slow outdoor crops while indoor Sun Lamp Hydroponics keeps 100% growth rate'
    );

    // 4C. Cold Snap (-18 C)
    const csBase = createAgriTamingCaravanState({
      seed: 303,
      baseOutdoorTempC: 6,
      plots: [
        { id: 'cs-out', name: 'Autumn Rice', cropId: 'rice', soilType: 'normal_soil', totalTiles: 12, growthProgress: 0.8 },
        { id: 'cs-in', name: 'Heated Hydro', cropId: 'rice', soilType: 'hydroponics_basin', totalTiles: 12, growthProgress: 0.5 },
      ],
    });
    const csActive = triggerClimateHazard(csBase, { hazardId: 'cold_snap', durationDays: 2 }).state;
    const csDay1 = stepAgriTamingCaravanDaily(csActive, { days: 1 });
    check(
      csDay1.report.effectiveOutdoorTempC === -12 &&
        csDay1.state.plots[0].growthProgress === 0 &&
        csDay1.report.cropsLostToWeatherOrBlight >= 12 &&
        csDay1.state.totalHarvests >= 1,
      `Cold Snap (-18C -> -12C) must freeze outdoor crops while heated indoor Hydroponics harvests cleanly`
    );
    const csDay2 = stepAgriTamingCaravanDaily(csDay1.state, { days: 1 });
    check(csDay2.state.activeHazards.length === 0, 'Cold Snap must expire cleanly after its 2-day duration');

    // 4D. Heat Wave (+16 C)
    const hwBase = createAgriTamingCaravanState({
      seed: 304,
      baseOutdoorTempC: 34,
      plots: [
        { id: 'hw-out', name: 'Desert Corn', cropId: 'corn', soilType: 'normal_soil', totalTiles: 10 },
        { id: 'hw-in', name: 'Cooled Hydro', cropId: 'corn', soilType: 'hydroponics_basin', totalTiles: 10 },
      ],
    });
    const hwClear1 = stepAgriTamingCaravanDaily(hwBase, { days: 1 }).state;
    const hwActive = triggerClimateHazard(hwBase, { hazardId: 'heat_wave', durationDays: 3 }).state;
    const hwDay1 = stepAgriTamingCaravanDaily(hwActive, { days: 1 });
    check(
      hwDay1.report.effectiveOutdoorTempC === 50 &&
        hwDay1.state.plots[0].growthProgress < hwClear1.plots[0].growthProgress &&
        hwDay1.state.plots[1].growthProgress === hwClear1.plots[1].growthProgress,
      `Heat Wave (+16C -> 50C) must stress outdoor crops while cooled indoor Hydroponics stays unaffected`
    );

    // ========================================================================
    // 5. Animal Taming, 5 Species, 4-Tier Training, Wildness Decay & Bonding/Grief
    // ========================================================================
    let herdState = createAgriTamingCaravanState({
      seed: 401,
      stockpile: { food: 240, muffalo_wool: 0, milk: 0, thrumbofur: 0 },
    });

    // Reject zero food / unskilled handler on taming (zero freebies)
    const poorTame = tameWildAnimal(herdState, {
      animalId: 'bad-thrumbo',
      speciesId: 'thrumbo',
      handlerId: 'h-novice',
      handlerName: 'Pip',
      handlerSkill: 3,
      foodAvailable: 20,
    });
    check(!poorTame.result.ok && !poorTame.result.tamed && poorTame.result.foodConsumed === 0, 'Unskilled handler cannot tame a Thrumbo');

    const hungryTame = tameWildAnimal(herdState, {
      animalId: 'bad-husky',
      speciesId: 'husky',
      handlerId: 'h-pro',
      handlerName: 'Tala',
      handlerSkill: 14,
      foodAvailable: 1,
    });
    check(!hungryTame.result.ok && hungryTame.result.foodConsumed === 0, 'Taming without sufficient food must be rejected (zero freebies)');

    // Tame all 5 frontier species cleanly with real food deduction
    const foodBeforeTames = herdState.stockpile.food;
    const tamedIds: Array<{ id: string; name: string; speciesId: (typeof ANIMAL_SPECIES_IDS)[number] }> = [
      { id: 'an-husky', name: 'Balto', speciesId: 'husky' },
      { id: 'an-muff', name: 'Bluebell', speciesId: 'muffalo' },
      { id: 'an-horse', name: 'Comet', speciesId: 'horse' },
      { id: 'an-warg', name: 'Fang', speciesId: 'warg' },
      { id: 'an-thrum', name: 'Ivory', speciesId: 'thrumbo' },
    ];
    for (const item of tamedIds) {
      let tries = 0;
      while (!herdState.animals.some((a) => a.id === item.id) && tries < 10) {
        const res = tameWildAnimal(herdState, {
          animalId: item.id,
          name: item.name,
          speciesId: item.speciesId,
          handlerId: 'h-tala',
          handlerName: 'Tala',
          handlerSkill: 16,
          inspiredTaming: item.speciesId === 'thrumbo',
        });
        herdState = res.state;
        tries += 1;
      }
    }
    check(
      herdState.animals.length === 5 && herdState.stockpile.food < foodBeforeTames,
      `All 5 frontier species must be tameable with real food consumed (tamed=${herdState.animals.length}, food ${foodBeforeTames}->${herdState.stockpile.food})`
    );

    // Verify daily Muffalo wool/milk and Thrumbofur production
    const ranchDay1 = stepAgriTamingCaravanDaily(herdState, { days: 1 });
    check(
      ranchDay1.report.animalWoolYielded === 6 &&
        ranchDay1.report.animalMilkYielded === 2 &&
        ranchDay1.report.animalThrumbofurYielded === 2 &&
        ranchDay1.state.stockpile.muffalo_wool === 6 &&
        ranchDay1.state.stockpile.milk === 2 &&
        ranchDay1.state.stockpile.thrumbofur === 2,
      'Healthy Muffalo must produce 6 Muffalo Wool + 2 Milk/day and Thrumbo 2 Thrumbofur/day'
    );
    herdState = ranchDay1.state;

    // Prerequisite & zero-freebie training checks
    const skipPrereq = trainColonyAnimal(herdState, {
      animalId: 'an-husky',
      skill: 'haul',
      handlerId: 'h-tala',
      handlerName: 'Tala',
      handlerSkill: 14,
    });
    check(!skipPrereq.result.ok, 'Training Haul before mastering Obedience must be rejected');

    const noFoodTrain = trainColonyAnimal(herdState, {
      animalId: 'an-husky',
      skill: 'obedience',
      handlerId: 'h-tala',
      handlerName: 'Tala',
      handlerSkill: 14,
      foodAvailable: 0,
    });
    check(!noFoodTrain.result.ok && noFoodTrain.result.foodConsumed === 0, 'Training with 0 food must be rejected (zero freebies)');

    const lowSkillWarg = trainColonyAnimal(herdState, {
      animalId: 'an-warg',
      skill: 'obedience',
      handlerId: 'h-nov',
      handlerName: 'Novice',
      handlerSkill: 2,
    });
    check(!lowSkillWarg.result.ok, 'Unskilled handler (< 8 Handling) cannot train a Warg');

    // Train Husky through all 4 RimWorld training tiers (Obedience -> Release Attack -> Rescue -> Haul) & form Bond
    let huskyFoodSpent = 0;
    for (const sk of ANIMAL_TRAINING_SKILLS) {
      const req = ANIMAL_TRAINING_CATALOG[sk].stepsRequired;
      let guard = 0;
      while (
        herdState.animals.find((a) => a.id === 'an-husky')!.training[sk] < req &&
        guard < 25
      ) {
        const tr = trainColonyAnimal(herdState, {
          animalId: 'an-husky',
          skill: sk,
          handlerId: 'h-tala',
          handlerName: 'Tala',
          handlerSkill: 16,
          foodAvailable: 50,
        });
        herdState = tr.state;
        huskyFoodSpent += tr.result.foodConsumed;
        guard += 1;
      }
    }
    const trainedHusky = herdState.animals.find((a) => a.id === 'an-husky')!;
    check(
      trainedHusky.training.obedience === 3 &&
        trainedHusky.training.release_attack === 4 &&
        trainedHusky.training.rescue === 5 &&
        trainedHusky.training.haul === 6 &&
        huskyFoodSpent >= 36,
      `Husky must master all 4 training tiers with real food spent (spent=${huskyFoodSpent})`
    );
    check(
      trainedHusky.bondedColonistId === 'h-tala',
      'Sustained training of low-wildness Husky must deterministically form a Bond with Tala'
    );

    // Bond morale bonus (+5)
    const bondMoodAlive = getColonistAnimalMoodDelta(herdState, 'h-tala');
    check(
      bondMoodAlive.bondedBonus === 5 && bondMoodAlive.griefPenalty === 0 && bondMoodAlive.moodDelta === 5,
      `Living bonded animal must grant exact +5 mood bonus (got ${bondMoodAlive.moodDelta})`
    );

    // Train Thrumbo (wildness 0.98) & Warg (wildness 0.80) in Obedience + Release Attack, then test wildness decay!
    for (const targetId of ['an-thrum', 'an-warg']) {
      for (const sk of ['obedience', 'release_attack'] as const) {
        const req = ANIMAL_TRAINING_CATALOG[sk].stepsRequired;
        let guard = 0;
        while (herdState.animals.find((a) => a.id === targetId)!.training[sk] < req && guard < 30) {
          const tr = trainColonyAnimal(herdState, {
            animalId: targetId,
            skill: sk,
            handlerId: 'h-tala',
            handlerName: 'Tala',
            handlerSkill: 18,
            foodAvailable: 50,
            inspiredTaming: true,
          });
          herdState = tr.state;
          guard += 1;
        }
      }
    }

    const thrumboBeforeDecay = herdState.animals.find((a) => a.id === 'an-thrum')!.training.release_attack;
    const wargBeforeDecay = herdState.animals.find((a) => a.id === 'an-warg')!.training.release_attack;
    const huskyBeforeDecay = herdState.animals.find((a) => a.id === 'an-husky')!.training.haul;

    // Leave all animals unmanaged for 6 days: high-wildness Thrumbo & Warg must regress, low-wildness Husky stays mastered!
    const decayRun = stepAgriTamingCaravanDaily(herdState, { days: 6 });
    const thrumboAfterDecay = decayRun.state.animals.find((a) => a.id === 'an-thrum')!;
    const wargAfterDecay = decayRun.state.animals.find((a) => a.id === 'an-warg')!;
    const huskyAfterDecay = decayRun.state.animals.find((a) => a.id === 'an-husky')!;
    check(
      thrumboAfterDecay.training.release_attack < thrumboBeforeDecay &&
        wargAfterDecay.training.release_attack < wargBeforeDecay &&
        huskyAfterDecay.training.haul === huskyBeforeDecay &&
        decayRun.report.trainingDecayStepsLost >= 3,
      `High-wildness Thrumbo (${thrumboBeforeDecay}->${thrumboAfterDecay.training.release_attack}) and Warg (${wargBeforeDecay}->${wargAfterDecay.training.release_attack}) must decay when unmanaged while low-wildness Husky stays mastered (${huskyAfterDecay.training.haul})`
    );

    // Re-training resets decay progress (maintained!)
    const maintained = trainColonyAnimal(decayRun.state, {
      animalId: 'an-thrum',
      skill: 'release_attack',
      handlerId: 'h-tala',
      handlerName: 'Tala',
      handlerSkill: 18,
      foodAvailable: 50,
      inspiredTaming: true,
    });
    check(
      maintained.result.trained && maintained.state.animals.find((a) => a.id === 'an-thrum')!.trainingDecayProgress === 0,
      'Successful training session must reset wildness decay accumulator to 0'
    );

    // Authentic Bonded-Pet Grief (-8 mood for 10 days) when bonded animal is lost
    const griefTestBase = createAgriTamingCaravanState({
      seed: 405,
      animals: [
        { id: 'pet-1', name: 'Shadow', speciesId: 'husky', bondedColonistId: 'c-maya', bondedColonistName: 'Maya' },
      ],
    });
    const beforeLoss = getColonistAnimalMoodDelta(griefTestBase, 'c-maya');
    const afterLoss = recordAnimalLoss(griefTestBase, { animalId: 'pet-1', cause: 'raider mortar' });
    const griefMood = getColonistAnimalMoodDelta(afterLoss.state, 'c-maya');
    check(
      beforeLoss.moodDelta === 5 &&
        afterLoss.result.ok &&
        afterLoss.result.wasBonded &&
        afterLoss.result.moodPenaltyApplied === -8 &&
        griefMood.bondedBonus === 0 &&
        griefMood.griefPenalty === -8 &&
        griefMood.moodDelta === -8,
      `Losing a bonded pet must shift master mood from +5 to exact -8 grief (got ${griefMood.moodDelta})`
    );
    const griefCleared = stepAgriTamingCaravanDaily(afterLoss.state, { days: BONDED_GRIEF_DURATION_DAYS }).state;
    check(
      getColonistAnimalMoodDelta(griefCleared, 'c-maya').moodDelta === 0 && griefCleared.griefs.length === 0,
      `Bonded-pet grief must fade cleanly after ${BONDED_GRIEF_DURATION_DAYS} days`
    );

    // ========================================================================
    // 6. Pack-Animal World Caravans, 6 Timed Quests, Zero Arbitrage & Zero Nerfs
    // ========================================================================
    // 6A. Mathematical Zero-Arbitrage Proof across ALL 6 trade goods & Social 0..20
    let allGoodsZeroArbitrage = true;
    for (const gid of TRADE_GOOD_IDS) {
      for (const social of [0, 6, 12, 20]) {
        const quote = computeAgriTradeQuote(gid, 50, social);
        if (!(quote.buyUnitPrice > quote.sellUnitPrice && quote.zeroArbitrageSafe)) {
          allGoodsZeroArbitrage = false;
        }
      }
      const reqPayout = computeZeroArbitrageTradeRequestPayout(gid, 60);
      const bestBuy = computeAgriTradeQuote(gid, 60, 20).buyTotal;
      const localSell = computeAgriTradeQuote(gid, 60, 6).sellTotal;
      if (!(reqPayout < bestBuy && reqPayout > localSell)) {
        allGoodsZeroArbitrage = false;
      }
    }
    check(
      allGoodsZeroArbitrage,
      'Strict zero-arbitrage invariant: buyPrice > sellPrice across all 6 goods & Social 0..20, and trade_request payout strictly < best market buy cost while > local sell'
    );

    // 6B. Pack-animal carry capacity, overweight rejection, mount speed & zero-freebie guards
    let carState = createAgriTamingCaravanState({
      seed: 501,
      stockpile: { food: 120, muffalo_wool: 80, silver: 100, components: 2 },
      animals: [
        { id: 'pk-muff', name: 'Tundra', speciesId: 'muffalo' },
        { id: 'pk-horse', name: 'Zephyr', speciesId: 'horse' },
        {
          id: 'pk-warg',
          name: 'Fenrir',
          speciesId: 'warg',
          training: { obedience: 3, release_attack: 4, rescue: 0, haul: 0 },
        },
        {
          id: 'pk-thrum',
          name: 'Glacier',
          speciesId: 'thrumbo',
          training: { obedience: 3, release_attack: 4, rescue: 0, haul: 0 },
        },
      ],
      quests: [
        { id: 'q-trade', questType: 'trade_request', distanceTiles: 4, expiryDays: 12, requiredGoodId: 'muffalo_wool', requiredGoodQty: 60 },
        { id: 'q-stash', questType: 'item_stash', distanceTiles: 4, expiryDays: 12, threatPower: 80, rewardSilver: 240, rewardComponents: 5 },
        { id: 'q-expire', questType: 'item_stash', distanceTiles: 5, expiryDays: 2 },
      ],
    });

    const expectedCap = computeCaravanCarryCapacityKg(2, [carState.animals[0], carState.animals[1]]);
    check(
      expectedCap === 2 * COLONIST_CARRY_CAPACITY_KG + 75 + 84,
      `Carry capacity of 2 settlers + Muffalo + Horse must equal 229 kg (got ${expectedCap})`
    );

    // Reject 0 colonists, 0 meals, and overweight cargo
    check(
      !dispatchWorldCaravan(carState, {
        id: 'bad-0col',
        questId: 'q-trade',
        colonistCount: 0,
        colonistCombatPower: 40,
        mealsPacked: 10,
      }).result.ok,
      'Caravan with 0 settlers must be rejected'
    );
    check(
      !dispatchWorldCaravan(carState, {
        id: 'bad-0meal',
        questId: 'q-trade',
        colonistCount: 2,
        colonistCombatPower: 60,
        mealsPacked: 0,
      }).result.ok,
      'Caravan with 0 trail meals must be rejected (zero freebies)'
    );
    const overweight = dispatchWorldCaravan(carState, {
      id: 'bad-heavy',
      questId: 'q-trade',
      colonistCount: 1,
      colonistCombatPower: 40,
      mealsPacked: 20, // 10 kg
      extraCargoKg: 40, // total 50 kg > 35 kg lone settler limit!
    });
    check(
      !overweight.result.ok && overweight.result.totalCargoKg === 50 && overweight.result.maxCarryCapacityKg === 35,
      'Overweight caravan without pack animals must be rejected'
    );

    // Dispatch Trade Request caravan with Muffalo + Horse -> real wool & meals deducted from colony stockpile
    const tradeDisp = dispatchWorldCaravan(carState, {
      id: 'cv-trade',
      name: 'Wool Express',
      questId: 'q-trade',
      colonistCount: 2,
      colonistCombatPower: 85,
      socialSkill: 8,
      plantsSkill: 6,
      animalIds: ['pk-muff', 'pk-horse'],
      mealsPacked: 24,
      cargoGoodId: 'muffalo_wool',
      cargoGoodQty: 60,
    });
    check(
      tradeDisp.result.ok &&
        tradeDisp.result.tilesPerDay > BASE_CARAVAN_TILES_PER_DAY &&
        tradeDisp.state.stockpile.muffalo_wool === 20 &&
        tradeDisp.state.stockpile.food === 96,
      `Dispatching Trade Request caravan with Horse must boost speed (${tradeDisp.result.tilesPerDay} > ${BASE_CARAVAN_TILES_PER_DAY}) and deduct real wool & meals`
    );
    carState = tradeDisp.state;

    // Cannot double-book Muffalo or train it while on caravan
    check(
      !dispatchWorldCaravan(carState, {
        id: 'cv-dup',
        questId: 'q-stash',
        colonistCount: 1,
        colonistCombatPower: 50,
        animalIds: ['pk-muff'],
        mealsPacked: 10,
      }).result.ok,
      'Cannot double-book an animal already on an active caravan'
    );
    check(
      !trainColonyAnimal(carState, {
        animalId: 'pk-muff',
        skill: 'obedience',
        handlerId: 'h1',
        handlerSkill: 10,
      }).result.ok,
      'Cannot train an animal while away on a world caravan'
    );

    // Cannot resolve quest before caravan arrives (zero instant teleport freebies!)
    const tooEarly = resolveWorldQuest(carState, { questId: 'q-trade', caravanId: 'cv-trade' });
    check(!tooEarly.result.ok, 'resolveWorldQuest must reject before caravan arrives at destination');

    // Step until caravan arrives at site (consumes real trail meals) & verify q-expire expires!
    let daysMarched = 0;
    let totalTrailMealsBurned = 0;
    while (
      carState.caravans.find((c) => c.id === 'cv-trade')?.status === 'outbound' &&
      daysMarched < 10
    ) {
      const step = stepAgriTamingCaravanDaily(carState, { days: 1 });
      carState = step.state;
      totalTrailMealsBurned += step.report.caravanMealsConsumed;
      daysMarched += 1;
    }
    check(
      carState.caravans.find((c) => c.id === 'cv-trade')?.status === 'at_site' &&
        totalTrailMealsBurned > 0,
      `Caravan must take multi-day outbound march consuming real trail meals (days=${daysMarched}, burned=${totalTrailMealsBurned})`
    );

    // Resolve Trade Request at site -> goods consumed, silver packed, NOT in colony stockpile yet until return trip!
    const silverBeforeReturn = carState.stockpile.silver;
    const tradeRes = resolveWorldQuest(carState, { questId: 'q-trade', caravanId: 'cv-trade' });
    check(
      tradeRes.result.ok &&
        tradeRes.result.success &&
        tradeRes.result.goodsDelivered === 60 &&
        tradeRes.result.rewardSilverLoaded > 0 &&
        tradeRes.result.rewardSilverLoaded < computeAgriTradeQuote('muffalo_wool', 60, 20).buyTotal &&
        tradeRes.state.stockpile.silver === silverBeforeReturn &&
        tradeRes.state.caravans.find((c) => c.id === 'cv-trade')?.status === 'returning',
      'Trade Request must consume 60 Muffalo Wool, pay zero-arbitrage silver onto caravan, and require return march home'
    );
    carState = tradeRes.state;

    // March caravan home -> silver credited, pack animals released, q-expire expired!
    const returnStep = stepAgriTamingCaravanDaily(carState, { days: 4 });
    carState = returnStep.state;
    check(
      carState.caravans.length === 0 &&
        carState.totalCaravansCompleted === 1 &&
        carState.stockpile.silver > silverBeforeReturn &&
        carState.animals.find((a) => a.id === 'pk-muff')!.onCaravanId === null &&
        carState.quests.find((q) => q.id === 'q-expire')!.status === 'expired',
      'Returning caravan must credit earned silver, release pack animals, and expired quests must transition cleanly'
    );
    check(
      !dispatchWorldCaravan(carState, {
        id: 'cv-late',
        questId: 'q-expire',
        colonistCount: 1,
        colonistCombatPower: 50,
        mealsPacked: 10,
      }).result.ok,
      'Dispatching a caravan to an expired quest must be rejected'
    );

    // 6C. Verify ALL remaining 5 World Quest Types + Zero Enemy Nerfs!
    // Helper to dispatch, march to site, resolve, and march home
    const runQuestMission = (
      s: AgriTamingCaravanState,
      questInput: Parameters<typeof spawnWorldQuest>[1],
      caravanInput: Omit<Parameters<typeof dispatchWorldCaravan>[1], 'questId'>
    ) => {
      const sp = spawnWorldQuest(s, questInput);
      const disp = dispatchWorldCaravan(sp.state, { ...caravanInput, questId: questInput.id });
      let cur = disp.state;
      let steps = 0;
      while (cur.caravans.find((c) => c.id === caravanInput.id)?.status === 'outbound' && steps < 12) {
        cur = stepAgriTamingCaravanDaily(cur, { days: 1 }).state;
        steps += 1;
      }
      const res = resolveWorldQuest(cur, { questId: questInput.id, caravanId: caravanInput.id });
      cur = res.state;
      let retSteps = 0;
      while (cur.caravans.some((c) => c.id === caravanInput.id) && retSteps < 12) {
        cur = stepAgriTamingCaravanDaily(cur, { days: 1 }).state;
        retSteps += 1;
      }
      return { state: cur, res: res.result, disp: disp.result };
    };

    // Quest #1: item_stash
    const stashBase = createAgriTamingCaravanState({
      seed: 601,
      stockpile: { food: 200, silver: 0, components: 0 },
      animals: [
        { id: 'st-muff', name: 'Bison', speciesId: 'muffalo' },
        { id: 'st-warg', name: 'Garm', speciesId: 'warg', training: { obedience: 3, release_attack: 4, rescue: 0, haul: 0 } },
      ],
    });
    const stashRun = runQuestMission(
      stashBase,
      { id: 'q-st1', questType: 'item_stash', distanceTiles: 4, threatPower: 85, rewardSilver: 260, rewardComponents: 6 },
      { id: 'cv-st1', colonistCount: 3, colonistCombatPower: 110, animalIds: ['st-muff', 'st-warg'], mealsPacked: 40 }
    );
    check(
      stashRun.res.success &&
        stashRun.state.stockpile.components === 6 &&
        stashRun.state.stockpile.silver >= 140, // May survive/lose small silver only if ambush defeated (here strong party wins)
      `Item Stash must award earned components (6) and silver upon clearing guards and returning home`
    );

    // Quest #2: prisoner_rescue
    const rescueRun = runQuestMission(
      stashRun.state,
      { id: 'q-pr1', questType: 'prisoner_rescue', distanceTiles: 4, threatPower: 95, rewardGoodwill: 12 },
      { id: 'cv-pr1', colonistCount: 3, colonistCombatPower: 120, animalIds: ['st-warg'], mealsPacked: 40 }
    );
    check(
      rescueRun.res.success &&
        rescueRun.res.prisonerRescued &&
        rescueRun.state.rescuedColonists === 1 &&
        rescueRun.res.rewardSilverLoaded === 0,
      'Prisoner Rescue must liberate a captive settler (+1 rescuedColonists on return) with zero free silver pile'
    );

    // Quest #3: peace_talks (unskilled envoy fails; skilled negotiator succeeds!)
    const peaceFail = runQuestMission(
      createAgriTamingCaravanState({ seed: 603, stockpile: { food: 100 } }),
      { id: 'q-pt-bad', questType: 'peace_talks', distanceTiles: 4, requiredSkill: 8 },
      { id: 'cv-pt-bad', colonistCount: 1, colonistCombatPower: 25, socialSkill: 2, mealsPacked: 24 }
    );
    const peaceWin = runQuestMission(
      createAgriTamingCaravanState({ seed: 603, stockpile: { food: 100 } }),
      { id: 'q-pt-ok', questType: 'peace_talks', distanceTiles: 4, requiredSkill: 6, rewardGoodwill: 24 },
      { id: 'cv-pt-ok', colonistCount: 2, colonistCombatPower: 75, socialSkill: 15, mealsPacked: 30 }
    );
    check(
      !peaceFail.res.success && peaceFail.res.goodwillDelta < 0,
      'Peace Talks with under-skilled envoy (Social 2 < 8) must fail with diplomatic penalty'
    );
    check(
      peaceWin.res.success && peaceWin.res.goodwillDelta >= 24 && peaceWin.state.factionGoodwill >= 24,
      `Peace Talks with skilled negotiator (Social 15) must succeed and earn faction goodwill (${peaceWin.res.goodwillDelta})`
    );

    // Quest #4: bandit_camp (ZERO enemy nerfs: weak squad repelled; strong squad + trained Thrumbo wins!)
    const banditWeak = runQuestMission(
      createAgriTamingCaravanState({ seed: 604, stockpile: { food: 100 } }),
      { id: 'q-bc-weak', questType: 'bandit_camp', distanceTiles: 4, threatPower: 150 },
      { id: 'cv-bc-weak', colonistCount: 1, colonistCombatPower: 40, mealsPacked: 24 }
    );
    check(
      !banditWeak.res.success && banditWeak.state.totalQuestsFailed === 1 && banditWeak.res.enemyThreatPower === 150,
      'Zero enemy nerfs: lone weak caravan (40 power) must be repelled by full-strength Bandit Camp (150 power)'
    );
    const banditStrong = runQuestMission(
      createAgriTamingCaravanState({
        seed: 604,
        stockpile: { food: 160, silver: 0, components: 0 },
        animals: [
          { id: 'bc-thrum', name: 'Titan', speciesId: 'thrumbo', training: { obedience: 3, release_attack: 4, rescue: 0, haul: 0 } },
        ],
      }),
      { id: 'q-bc-win', questType: 'bandit_camp', distanceTiles: 4, threatPower: 150, rewardSilver: 420, rewardComponents: 8 },
      { id: 'cv-bc-win', colonistCount: 3, colonistCombatPower: 130, animalIds: ['bc-thrum'], mealsPacked: 44 }
    );
    check(
      banditStrong.res.success &&
        banditStrong.res.caravanCombatPower >= 250 &&
        banditStrong.state.stockpile.components === 8 &&
        banditStrong.state.stockpile.silver >= 420,
      'Strong escort + Release-Attack Thrumbo must storm full-strength Bandit Camp and bring home earned bounty'
    );

    // Quest #5: ancient_vault (requires BOTH combat victory AND breachSkill >= 8!)
    const vaultNoTech = runQuestMission(
      createAgriTamingCaravanState({
        seed: 605,
        stockpile: { food: 160, components: 0 },
        animals: [{ id: 'av-thrum', name: 'Monolith', speciesId: 'thrumbo', training: { obedience: 3, release_attack: 4, rescue: 0, haul: 0 } }],
      }),
      { id: 'q-av-no', questType: 'ancient_vault', distanceTiles: 4, threatPower: 165, requiredSkill: 8 },
      { id: 'cv-av-no', colonistCount: 3, colonistCombatPower: 140, breachSkill: 3, animalIds: ['av-thrum'], mealsPacked: 44 }
    );
    check(
      !vaultNoTech.res.success && vaultNoTech.state.stockpile.components === 0,
      'Ancient Vault must fail if caravan clears guards but lacks required technical breach skill (3 < 8)'
    );
    const vaultWin = runQuestMission(
      createAgriTamingCaravanState({
        seed: 605,
        stockpile: { food: 160, components: 0, silver: 0 },
        animals: [{ id: 'av-thrum2', name: 'Monolith', speciesId: 'thrumbo', training: { obedience: 3, release_attack: 4, rescue: 0, haul: 0 } }],
      }),
      { id: 'q-av-yes', questType: 'ancient_vault', distanceTiles: 4, threatPower: 165, requiredSkill: 8, rewardSilver: 520, rewardComponents: 14 },
      { id: 'cv-av-yes', colonistCount: 3, colonistCombatPower: 140, breachSkill: 12, animalIds: ['av-thrum2'], mealsPacked: 44 }
    );
    check(
      vaultWin.res.success && vaultWin.state.stockpile.components === 14 && vaultWin.state.stockpile.silver >= 520,
      'Ancient Vault with strong firepower AND technical skill 12 must breach vault and deliver 14 components + 520 silver home'
    );

    // 6D. Road Ambush Risk & Starvation Attrition Verification
    let ambushesSeen = 0;
    let ambushesSurvived = 0;
    for (let s = 700; s < 712; s += 1) {
      const ambBase = createAgriTamingCaravanState({
        seed: s,
        stockpile: { food: 120 },
        animals: [{ id: 'am-warg', name: 'Razor', speciesId: 'warg', training: { obedience: 3, release_attack: 4, rescue: 0, haul: 0 } }],
        quests: [{ id: 'q-amb', questType: 'item_stash', distanceTiles: 16, expiryDays: 25 }],
      });
      const d = dispatchWorldCaravan(ambBase, {
        id: 'cv-amb',
        questId: 'q-amb',
        colonistCount: 2,
        colonistCombatPower: 100,
        animalIds: ['am-warg'],
        mealsPacked: 40,
      }).state;
      const walked = stepAgriTamingCaravanDaily(d, { days: 7 });
      ambushesSeen += walked.report.caravanAmbushes;
      ambushesSurvived += walked.state.totalAmbushesSurvived;
    }
    check(
      ambushesSeen > 0 && ambushesSurvived > 0,
      `Long-range caravans must encounter and resolve deterministic road ambushes (seen=${ambushesSeen}, survived=${ambushesSurvived})`
    );

    // Starvation check when packed with too few meals
    const starveBase = createAgriTamingCaravanState({
      seed: 750,
      stockpile: { food: 50 },
      quests: [{ id: 'q-st', questType: 'peace_talks', distanceTiles: 14, expiryDays: 25 }],
    });
    const starveDisp = dispatchWorldCaravan(starveBase, {
      id: 'cv-starve',
      questId: 'q-st',
      colonistCount: 2,
      colonistCombatPower: 70,
      mealsPacked: 3,
      biomeForageEfficiency: 0,
    }).state;
    const starvedDay3 = stepAgriTamingCaravanDaily(starveDisp, { days: 3 }).state;
    check(
      starvedDay3.caravans[0].mealsRemaining === 0 &&
        starvedDay3.caravans[0].daysStarved >= 2 &&
        starvedDay3.caravans[0].healthPct < 100,
      'Under-provisioned caravan must burn through meals and suffer real starvation attrition (zero free trail food)'
    );

    // Compare soil specialization inversion: Potato wins on Stony Soil, Rice wins on Rich Soil
    const richRiceStart = createAgriTamingCaravanState({
      seed: 101,
      stockpile: { food: 0 },
      plots: [{ id: 'rr', name: 'Rich Rice Patch', cropId: 'rice', soilType: 'rich_soil', totalTiles: 10 }],
    });
    const richPotatoStart = createAgriTamingCaravanState({
      seed: 101,
      stockpile: { food: 0 },
      plots: [{ id: 'rp', name: 'Rich Potato Patch', cropId: 'potato', soilType: 'rich_soil', totalTiles: 10 }],
    });
    const richRice14 = stepAgriTamingCaravanDaily(richRiceStart, { days: 14 }).state;
    const richPotato14 = stepAgriTamingCaravanDaily(richPotatoStart, { days: 14 }).state;
    check(
      richRice14.stockpile.food > richPotato14.stockpile.food,
      `On Rich Soil over 14 days, fertility-hungry Rice (${richRice14.stockpile.food}) must out-yield Potato (${richPotato14.stockpile.food})`
    );

    // Spontaneous blight opt-in hits susceptible crops deterministically while Devilstrand stays immune
    let spontBlightHit = false;
    let spontDevilstrandBlighted = false;
    for (let s = 120; s < 145; s += 1) {
      let sb = createAgriTamingCaravanState({
        seed: s,
        plots: [
          { id: 'sb-corn', name: 'Corn Field', cropId: 'corn', soilType: 'normal_soil', totalTiles: 12, growthProgress: 0.4 },
          { id: 'sb-ds', name: 'Devilstrand Field', cropId: 'devilstrand', soilType: 'normal_soil', totalTiles: 12, growthProgress: 0.4 },
        ],
      });
      sb = stepAgriTamingCaravanDaily(sb, { days: 4, allowSpontaneousBlight: true }).state;
      if (sb.plots[0].blightedPct > 0) spontBlightHit = true;
      if (sb.plots[1].blightedPct > 0) spontDevilstrandBlighted = true;
    }
    check(
      spontBlightHit && !spontDevilstrandBlighted,
      'allowSpontaneousBlight must deterministically trigger blight on susceptible Corn while Devilstrand stays immune'
    );

    // Spontaneous climate hazard opt-in triggers deterministically
    let spontHazardHit = false;
    for (let s = 150; s < 180; s += 1) {
      const sh = stepAgriTamingCaravanDaily(createAgriTamingCaravanState({ seed: s }), {
        days: 3,
        allowSpontaneousHazards: true,
      }).state;
      if (sh.activeHazards.length > 0) {
        spontHazardHit = true;
        break;
      }
    }
    check(spontHazardHit, 'allowSpontaneousHazards must deterministically spawn climate hazards');

    // Individual check of all 5 frontier species specs
    check(
      ANIMAL_SPECIES_CATALOG.husky.wildness === 0.1 &&
        ANIMAL_SPECIES_CATALOG.husky.packCarryKg === 15 &&
        ANIMAL_SPECIES_CATALOG.husky.combatPower === 20 &&
        ANIMAL_SPECIES_CATALOG.husky.bondChance === 0.06,
      'Husky species profile must match exact low-wildness sled/haul/bond stats'
    );
    check(
      ANIMAL_SPECIES_CATALOG.muffalo.wildness === 0.6 &&
        ANIMAL_SPECIES_CATALOG.muffalo.packCarryKg === 75 &&
        ANIMAL_SPECIES_CATALOG.muffalo.woolPerDay === 6 &&
        ANIMAL_SPECIES_CATALOG.muffalo.milkPerDay === 2,
      'Muffalo species profile must match exact pack/wool/milk stats'
    );
    check(
      ANIMAL_SPECIES_CATALOG.horse.wildness === 0.35 &&
        ANIMAL_SPECIES_CATALOG.horse.packCarryKg === 84 &&
        ANIMAL_SPECIES_CATALOG.horse.caravanSpeedBonusPct === 30,
      'Horse species profile must match exact pack/speed mount stats'
    );
    check(
      ANIMAL_SPECIES_CATALOG.warg.wildness === 0.8 &&
        ANIMAL_SPECIES_CATALOG.warg.packCarryKg === 25 &&
        ANIMAL_SPECIES_CATALOG.warg.combatPower === 68,
      'Warg species profile must match exact apex predator combat & wildness stats'
    );
    check(
      ANIMAL_SPECIES_CATALOG.thrumbo.wildness === 0.98 &&
        ANIMAL_SPECIES_CATALOG.thrumbo.packCarryKg === 120 &&
        ANIMAL_SPECIES_CATALOG.thrumbo.combatPower === 145 &&
        ANIMAL_SPECIES_CATALOG.thrumbo.woolPerDay === 2,
      'Thrumbo species profile must match exact titan combat, carry, Thrumbofur, and 98% wildness stats'
    );

    // Trained vs Untrained Warg combat contribution on caravans (zero freebies)
    const untrainedWargRun = runQuestMission(
      createAgriTamingCaravanState({
        seed: 610,
        stockpile: { food: 120 },
        animals: [{ id: 'uw', name: 'Pup', speciesId: 'warg' }],
      }),
      { id: 'q-uw', questType: 'item_stash', distanceTiles: 2, threatPower: 100 },
      { id: 'cv-uw', colonistCount: 2, colonistCombatPower: 60, animalIds: ['uw'], mealsPacked: 30 }
    );
    const trainedWargRun = runQuestMission(
      createAgriTamingCaravanState({
        seed: 610,
        stockpile: { food: 120 },
        animals: [
          { id: 'tw', name: 'Fang', speciesId: 'warg', training: { obedience: 3, release_attack: 4, rescue: 0, haul: 0 } },
        ],
      }),
      { id: 'q-tw', questType: 'item_stash', distanceTiles: 2, threatPower: 100 },
      { id: 'cv-tw', colonistCount: 2, colonistCombatPower: 60, animalIds: ['tw'], mealsPacked: 30 }
    );
    check(
      trainedWargRun.res.caravanCombatPower > untrainedWargRun.res.caravanCombatPower + 35 &&
        trainedWargRun.res.success &&
        !untrainedWargRun.res.success,
      `Release-Attack trained Warg (${trainedWargRun.res.caravanCombatPower} power) must drastically outperform untrained Warg (${untrainedWargRun.res.caravanCombatPower} power)`
    );

    // Harsh weather (Volcanic Winter / Toxic Fallout) cuts caravan foraging to 0 -> higher meal burn
    const clearForageBase = createAgriTamingCaravanState({
      seed: 612,
      stockpile: { food: 120 },
      quests: [{ id: 'q-fg', questType: 'peace_talks', distanceTiles: 14, expiryDays: 25 }],
    });
    const clearForageDisp = dispatchWorldCaravan(clearForageBase, {
      id: 'cv-fg',
      questId: 'q-fg',
      colonistCount: 2,
      colonistCombatPower: 90,
      plantsSkill: 14,
      mealsPacked: 40,
      biomeForageEfficiency: 0.9,
    }).state;
    const clearBurn = stepAgriTamingCaravanDaily(clearForageDisp, { days: 2 }).report.caravanMealsConsumed;
    const winterForageDisp = triggerClimateHazard(clearForageDisp, { hazardId: 'volcanic_winter', durationDays: 5 }).state;
    const winterBurn = stepAgriTamingCaravanDaily(winterForageDisp, { days: 2 }).report.caravanMealsConsumed;
    check(
      winterBurn > clearBurn,
      `Volcanic Winter must eliminate caravan trail foraging and increase meal burn (${winterBurn} > clear ${clearBurn})`
    );

    // Return-trip loot weight cap (zero free teleportation): overloaded lone settler cannot carry all components
    const tightCarryRun = runQuestMission(
      createAgriTamingCaravanState({ seed: 615, stockpile: { food: 100, components: 0 } }),
      { id: 'q-cap', questType: 'item_stash', distanceTiles: 2, threatPower: 50, rewardSilver: 260, rewardComponents: 6 },
      { id: 'cv-cap', colonistCount: 1, colonistCombatPower: 90, mealsPacked: 26, extraCargoKg: 20 }
    );
    check(
      tightCarryRun.res.success && tightCarryRun.res.rewardComponentsLoaded < 6,
      `Lone settler near 35 kg carry cap must leave excess loot behind (loaded ${tightCarryRun.res.rewardComponentsLoaded}/6 components)`
    );

    // Trade Request fails honestly if caravan lacks contracted goods (zero freebies)
    const badTradeRun = runQuestMission(
      createAgriTamingCaravanState({ seed: 616, stockpile: { food: 100, muffalo_wool: 5 } }),
      { id: 'q-tr-bad', questType: 'trade_request', distanceTiles: 2, requiredGoodId: 'muffalo_wool', requiredGoodQty: 60 },
      { id: 'cv-tr-bad', colonistCount: 2, colonistCombatPower: 80, mealsPacked: 24, cargoGoodId: 'muffalo_wool', cargoGoodQty: 5 }
    );
    check(
      !badTradeRun.res.success && badTradeRun.res.rewardSilverLoaded === 0 && badTradeRun.res.goodsDelivered === 0,
      'Trade Request without required goods must fail with 0 silver payout (zero freebies)'
    );

    // Weak lone caravan ambushed on road suffers real damage & losses (zero enemy nerfs)
    let weakAmbushDefeatSeen = false;
    for (let s = 760; s < 785; s += 1) {
      const wb = createAgriTamingCaravanState({
        seed: s,
        stockpile: { food: 100 },
        quests: [{ id: 'q-wa', questType: 'peace_talks', distanceTiles: 18, expiryDays: 30 }],
      });
      const wd = dispatchWorldCaravan(wb, {
        id: 'cv-wa',
        questId: 'q-wa',
        colonistCount: 1,
        colonistCombatPower: 18,
        mealsPacked: 36,
      }).state;
      const wStep = stepAgriTamingCaravanDaily(wd, { days: 6 });
      if (wStep.report.caravanAmbushes > 0 && wStep.state.caravans[0].healthPct <= 70) {
        weakAmbushDefeatSeen = true;
        break;
      }
    }
    check(
      weakAmbushDefeatSeen,
      'Zero enemy nerfs: weak unguarded caravan encountering road ambush must suffer severe health & supply losses'
    );

    // Required exports check
    check(
      typeof createAgriTamingCaravanState === 'function' &&
        typeof stepAgriTamingCaravanDaily === 'function' &&
        typeof quarantineCropBlight === 'function' &&
        typeof trainColonyAnimal === 'function' &&
        typeof dispatchWorldCaravan === 'function' &&
        typeof resolveWorldQuest === 'function' &&
        typeof getAgriTamingCaravanDigest === 'function' &&
        typeof serializeAgriTamingForSave === 'function' &&
        typeof deserializeAgriTamingFromSave === 'function',
      'All 9 required Wave 62 Track 4 public functions must be exported'
    );

    // ========================================================================
    // 7. Determinism, Compact Lossless Save (< 2.5 KB) & Max-Cap Stress Test
    // ========================================================================
    const runTwinSimulation = (): AgriTamingCaravanState => {
      let st = createAgriTamingCaravanState({
        seed: 9001,
        stockpile: { food: 180, muffalo_wool: 90, silver: 300, components: 6 },
        plots: [
          { id: 'p1', name: 'Stony Potato Bed', cropId: 'potato', soilType: 'stony_soil', totalTiles: 16 },
          { id: 'p2', name: 'Rich Corn Field', cropId: 'corn', soilType: 'rich_soil', totalTiles: 18 },
          { id: 'p3', name: 'Hydro Rice Bay', cropId: 'rice', soilType: 'hydroponics_basin', totalTiles: 12 },
          { id: 'p4', name: 'Devilstrand Plot', cropId: 'devilstrand', soilType: 'rich_soil', totalTiles: 10 },
        ],
        colonistToxics: [
          { id: 'c1', name: 'Elena', outdoorExposed: true },
          { id: 'c2', name: 'Doran', outdoorExposed: false },
        ],
        animals: [
          { id: 'a1', name: 'Frost', speciesId: 'husky', bondedColonistId: 'c1', bondedColonistName: 'Elena' },
          { id: 'a2', name: 'Woolly', speciesId: 'muffalo' },
          { id: 'a3', name: 'Arrow', speciesId: 'horse' },
          { id: 'a4', name: 'Bane', speciesId: 'warg', training: { obedience: 3, release_attack: 4, rescue: 0, haul: 0 } },
          { id: 'a5', name: 'Crown', speciesId: 'thrumbo', training: { obedience: 3, release_attack: 2, rescue: 0, haul: 0 } },
        ],
        quests: [
          { id: 'q1', questType: 'trade_request', distanceTiles: 6, requiredGoodId: 'muffalo_wool', requiredGoodQty: 50 },
          { id: 'q2', questType: 'item_stash', distanceTiles: 7 },
          { id: 'q3', questType: 'prisoner_rescue', distanceTiles: 8 },
          { id: 'q4', questType: 'peace_talks', distanceTiles: 5 },
          { id: 'q5', questType: 'bandit_camp', distanceTiles: 9 },
          { id: 'q6', questType: 'ancient_vault', distanceTiles: 10 },
        ],
      });
      st = triggerClimateHazard(st, { hazardId: 'volcanic_winter', durationDays: 6 }).state;
      st = triggerCropBlight(st, { plotId: 'p2', initialBlightedPct: 16 }).state;
      st = trainColonyAnimal(st, { animalId: 'a1', skill: 'obedience', handlerId: 'c1', handlerName: 'Elena', handlerSkill: 12 }).state;
      st = dispatchWorldCaravan(st, {
        id: 'cv1',
        name: 'Northern Express',
        questId: 'q1',
        colonistCount: 2,
        colonistCombatPower: 95,
        animalIds: ['a2', 'a3'],
        mealsPacked: 30,
        cargoGoodId: 'muffalo_wool',
        cargoGoodQty: 50,
      }).state;
      st = stepAgriTamingCaravanDaily(st, { days: 2 }).state;
      st = quarantineCropBlight(st, { plotId: 'p2', workerCount: 2, workerSkill: 8 }).state;
      st = recordAnimalLoss(st, { animalId: 'a1', cause: 'wolf pack' }).state;
      return st;
    };

    const twinA = runTwinSimulation();
    const twinB = runTwinSimulation();
    check(
      JSON.stringify(twinA) === JSON.stringify(twinB),
      'Determinism check: two independent runs with identical seed & actions must produce bit-identical state'
    );

    const serializedHeavy = serializeAgriTamingForSave(twinA);
    heavyBytes = getAgriTamingSaveBytes(twinA);
    check(
      heavyBytes < AGRI_TAMING_SAVE_MAX_BYTES,
      `Heavy multi-system save must be strictly < 2560 B (< 2.5 KB), got ${heavyBytes} B`
    );
    check(!/\bNaN\b|\bInfinity\b/.test(serializedHeavy), 'Serialized save must contain 0 NaN/Infinity');

    const restoredStr = deserializeAgriTamingFromSave(serializedHeavy);
    check(
      JSON.stringify(restoredStr) === JSON.stringify(twinA),
      'deserializeAgriTamingFromSave(serializeAgriTamingForSave(state)) must be 100% lossless'
    );

    const restoredObj = deserializeAgriTamingFromSave(JSON.parse(serializedHeavy));
    check(
      JSON.stringify(restoredObj) === JSON.stringify(twinA),
      'deserializeAgriTamingFromSave must also losslessly restore a parsed JSON object'
    );

    const corruptRecovery = deserializeAgriTamingFromSave('{corrupt json');
    check(
      corruptRecovery.version === 1 && corruptRecovery.day === 1 && corruptRecovery.plots.length === 0,
      'Corrupted save payload must gracefully recover to clean default state'
    );

    // Max-capacity stress test: 8 plots, 4 hazards, 8 toxics, 10 animals, 3 caravans, 6 quests, 6 chronicles
    let maxCap = twinA;
    for (let i = 5; i <= 8; i += 1) {
      maxCap = registerCropPlot(maxCap, {
        id: `pm${i}`,
        name: `Field ${i}`,
        cropId: CROP_IDS[i % CROP_IDS.length],
        soilType: SOIL_TIER_IDS[i % SOIL_TIER_IDS.length],
        totalTiles: 16,
      }).state;
    }
    maxCap = triggerClimateHazard(maxCap, { hazardId: 'toxic_fallout', durationDays: 5 }).state;
    maxCap = triggerClimateHazard(maxCap, { hazardId: 'cold_snap', durationDays: 3 }).state;
    maxCap = triggerClimateHazard(maxCap, { hazardId: 'heat_wave', durationDays: 3 }).state;
    for (let i = 6; i <= 11; i += 1) {
      maxCap = tameWildAnimal(maxCap, {
        animalId: `am${i}`,
        name: `Beast ${i}`,
        speciesId: ANIMAL_SPECIES_IDS[i % ANIMAL_SPECIES_IDS.length],
        handlerId: 'c2',
        handlerName: 'Doran',
        handlerSkill: 18,
        foodAvailable: 50,
        inspiredTaming: true,
      }).state;
    }
    maxCap = dispatchWorldCaravan(maxCap, {
      id: 'cv2',
      name: 'South Raid',
      questId: 'q2',
      colonistCount: 2,
      colonistCombatPower: 90,
      mealsPacked: 20,
      useColonyStockpile: false,
    }).state;
    maxCap = dispatchWorldCaravan(maxCap, {
      id: 'cv3',
      name: 'West Summit',
      questId: 'q4',
      colonistCount: 2,
      colonistCombatPower: 75,
      mealsPacked: 20,
      useColonyStockpile: false,
    }).state;
    maxCapBytes = getAgriTamingSaveBytes(maxCap);
    check(
      maxCapBytes < AGRI_TAMING_SAVE_MAX_BYTES,
      `Max-capacity stress save must stay strictly < 2560 B (< 2.5 KB), got ${maxCapBytes} B`
    );

    // ========================================================================
    // 8. Plain-English Telemetry Digest & Zero Raw snake_case Audit
    // ========================================================================
    const digest = getAgriTamingCaravanDigest(twinA);
    check(
      digest.headline.includes('Frontier Agriculture, Herd & Caravans') &&
        digest.climateSummary.includes('Volcanic Winter') &&
        digest.hydroponicsPlotCount === 1 &&
        digest.activeGriefCount === 1 &&
        digest.activeCaravanCount === 1 &&
        digest.alerts.some((a) => a.includes('Volcanic Winter')) &&
        digest.alerts.some((a) => a.includes('Elena') && a.includes('-8 mood')),
      'Plain-English telemetry digest must accurately surface climate, hydroponics, griefs, caravans, and alerts'
    );

    const userFacingStrings: string[] = [
      digest.headline,
      digest.climateSummary,
      digest.agricultureSummary,
      digest.livestockSummary,
      digest.caravanQuestSummary,
      ...digest.alerts,
      ...digest.plotLines,
      ...digest.animalLines,
      ...digest.caravanLines,
      ...digest.questLines,
      ...digest.recentChronicle,
      ...SOIL_TIER_IDS.flatMap((id) => [SOIL_TIER_CATALOG[id].label, SOIL_TIER_CATALOG[id].description]),
      ...CROP_IDS.flatMap((id) => [
        CROP_CATALOG[id].label,
        CROP_CATALOG[id].yieldLabel,
        CROP_CATALOG[id].description,
      ]),
      ...CLIMATE_HAZARD_IDS.flatMap((id) => [
        CLIMATE_HAZARD_CATALOG[id].label,
        CLIMATE_HAZARD_CATALOG[id].description,
      ]),
      ...ANIMAL_SPECIES_IDS.flatMap((id) => [
        ANIMAL_SPECIES_CATALOG[id].label,
        ANIMAL_SPECIES_CATALOG[id].woolLabel,
        ANIMAL_SPECIES_CATALOG[id].description,
      ]),
      ...ANIMAL_TRAINING_SKILLS.flatMap((id) => [
        ANIMAL_TRAINING_CATALOG[id].label,
        ANIMAL_TRAINING_CATALOG[id].description,
      ]),
      ...WORLD_QUEST_TYPES.flatMap((id) => [
        WORLD_QUEST_CATALOG[id].label,
        WORLD_QUEST_CATALOG[id].defaultTitle,
        WORLD_QUEST_CATALOG[id].description,
      ]),
      ...TRADE_GOOD_IDS.flatMap((id) => [
        TRADE_GOOD_CATALOG[id].label,
        computeAgriTradeQuote(id, 10, 8).summary,
      ]),
      ...CARAVAN_STATUSES.map((s) => CARAVAN_STATUS_LABELS[s]),
      ...WORLD_QUEST_STATUSES.map((s) => WORLD_QUEST_STATUS_LABELS[s]),
      quarantined.result.summary,
      afterLoss.result.summary,
      tradeDisp.result.summary,
      tradeRes.result.summary,
      stashRun.res.summary,
      rescueRun.res.summary,
      peaceWin.res.summary,
      banditWeak.res.summary,
      banditStrong.res.summary,
      vaultNoTech.res.summary,
      vaultWin.res.summary,
    ];

    const snakeLeaks = userFacingStrings.filter((s) => SNAKE_CASE_REGEX.test(s));
    check(
      snakeLeaks.length === 0,
      `0 raw snake_case allowed in user-facing text & digest (leaked: ${snakeLeaks.slice(0, 3).join(' | ')})`
    );

    const sanitizedSample = sanitizePlainEnglishLabel('toxic_fallout_hydroponics_basin', 'Fallback');
    check(
      sanitizedSample === 'Toxic Fallout Hydroponics Basin' && !SNAKE_CASE_REGEX.test(sanitizedSample),
      `sanitizePlainEnglishLabel must cleanly convert raw snake_case (got "${sanitizedSample}")`
    );

    // ========================================================================
    // 9. Static Determinism & Purity Audit (0 Math.random(), 0 UI/Bridge imports)
    // ========================================================================
    const srcPath = path.resolve(process.cwd(), 'src/game/systems/rimworldAgriTamingCaravans.ts');
    const srcText = fs.readFileSync(srcPath, 'utf8');
    const forbiddenRng = ['Math', 'random'].join('.');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    check(!srcText.includes(forbiddenRng), 'Static audit: 0 Math.random() allowed in rimworldAgriTamingCaravans.ts');
    check(!srcText.includes(forbiddenBridge), 'Static audit: 0 runtime-bridge imports in standalone core');
    check(
      !srcText.includes("from 'react'") && !srcText.includes('from "react"'),
      'Static audit: 0 React/UI imports in standalone core'
    );
  } finally {
    Math.random = originalRandom;
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `${assertions} assertions passed (4 soil/hydroponics tiers 70/100/140/280%, 5 crops + Potato stony-soil resilience + Devilstrand armor cloth, +18%/d Blight spread vs quarantine, 4 hazards Toxic Fallout/Volcanic Winter/Cold Snap/Heat Wave, 5 animal species + 4 training tiers + wildness decay + +5 bond/-8 grief, 6 timed World Quests + pack-animal kg & meals + unnerfed ambushes + zero arbitrage, lossless save ${heavyBytes}B / max-cap ${maxCapBytes}B < 2.5KB, 0 Math.random, 0 raw snake_case)`
    : `${failures.length}/${assertions} assertions failed: ${failures.slice(0, 6).join(' | ')}`;

  return { passed, assertions, summary };
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave62RimworldAgriTaming'));

if (isDirectRun) {
  const res = runWave62RimworldAgriTamingTests();
  console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave62RimworldAgriTaming]: ${res.summary}`);
  if (!res.passed) {
    process.exit(1);
  }
}
