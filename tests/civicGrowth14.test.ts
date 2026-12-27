import {
  addAnimalToColony,
  addFodderStock,
  deserializeAnimalHusbandry,
  evaluateWildlifePressure,
  getAnimalHusbandryState,
  registerAnimalPen,
  restoreAnimalHusbandry,
  serializeAnimalHusbandry,
  stepAnimalHusbandry,
  syncColonyPets,
  tendAnimal,
} from '../src/game/ai/animalHusbandry';
import {
  addUtilityNode,
  clearUtilityNetwork,
  connectUtilityNodes,
  damageUtilityConduit,
  deserializeCivicSystems14,
  designateCivicRoom,
  evaluateCivicFacilities,
  evaluateSettlementProgression,
  evaluateUtilityNetwork,
  getCivicSystems14State,
  inspectTechDiscoveries,
  markEchoMomentTriggered,
  recordTechDiscovery,
  repairUtilityConduit,
  restoreCivicSystems14,
  reviewLayeredGoals,
  runSchoolroomSession,
  serializeCivicSystems14,
  setCampaignAmbition,
  stepUtilityNetworks,
} from '../src/game/ai/civicSystems14';
import {
  analyzeStructuralSupport,
  applyRoofCollapse,
  computeReinforcementPillars,
  deserializeStructuralSupport,
  getStructuralSupportState,
  placeSupportPillar,
  previewWallDeconstruction,
  removeSupportPillar,
  restoreStructuralSupport,
  serializeStructuralSupport,
} from '../src/game/ai/structuralSupport';
import {
  computeWindChill,
  deserializeWeatherWardrobe,
  evaluateOutdoorTaskSafety,
  getPawnWeatherState,
  restoreWeatherWardrobe,
  serializeWeatherWardrobe,
  setWindSpeedOverride,
  stepWeatherWardrobe,
} from '../src/game/ai/weatherWardrobe';
import { getRoomAt, invalidateColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { BiomeType, GameState, Pawn, StructureType } from '../src/game/types';

function makeFlatColony(biome: BiomeType = 'temperate', colonistCount = 4, seed = 42014): GameState {
  invalidateColonyIndex();
  const s = createInitialGameState(
    `Civic14 ${biome}`,
    biome,
    'chill',
    'crashlanded',
    generateStartingCrew('crashlanded', true),
    [],
    false,
    false,
    true,
    false,
    seed
  );

  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  const template = s.pawns[0];
  while (s.pawns.length < colonistCount) {
    const idx = s.pawns.length;
    s.pawns.push({
      ...structuredClone(template),
      id: `col-${idx}`,
      name: `Colonist ${idx + 1}`,
      x: 20 + (idx % 4),
      y: 20 + Math.floor(idx / 4),
    });
  }
  s.pawns.length = colonistCount;
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.bleeding = 0;
    p.hp = p.maxHp;
    p.food = 85;
    p.rest = 85;
    p.mood = 75;
    p.x = 20 + (i % 4);
    p.y = 20 + Math.floor(i / 4);
    p.worn = undefined;
    p.isYouth = false;
    p.awayOnExpeditionId = null;
  }

  Object.assign(s, {
    day: 4,
    hour: 11,
    season: 'spring',
    gameTime: 400,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e6,
    weather: { type: 'clear', endsAt: 1e6 },
    landing: { x: 24, y: 24, landform: 'meadow' },
  });

  Object.assign(s.resources, {
    wood: 800,
    steel: 400,
    stone: 400,
    meal: 35,
    raw_food: 40,
    medicine: 15,
    silver: 250,
  });

  const baseTerrain = biome === 'desert' ? 'sand' : biome === 'tundra' ? 'dirt' : 'grass';
  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const t = s.tiles[y][x];
      t.terrain = baseTerrain;
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.zone = 'none';
      t.zonePolicy = undefined;
      t.designation = 'none';
      t.structure = null;
      t.blueprint = null;
      t.fire = 0;
      t.filth = 0;
    }
  }
  markGridDirty(s);
  return s;
}

function putStructure(
  state: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const def = STRUCTURES[type];
  state.tiles[y][x].structure = {
    type,
    hp: def.maxHp,
    maxHp: def.maxHp,
  };
  markGridDirty(state);
}

function buildEnclosedRoom(
  state: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  wallType: 'wood_wall' | 'stone_wall' = 'stone_wall',
  doorSide: 'south' | 'north' | 'east' | 'west' = 'south'
): number {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const isEdge = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1;
      if (isEdge) {
        putStructure(state, x, y, wallType);
      } else {
        state.tiles[y][x].terrain = 'wood_floor';
        state.tiles[y][x].structure = null;
      }
    }
  }
  const doorX =
    doorSide === 'west'
      ? x0
      : doorSide === 'east'
        ? x0 + w - 1
        : x0 + Math.floor(w / 2);
  const doorY =
    doorSide === 'north'
      ? y0
      : doorSide === 'south'
        ? y0 + h - 1
        : y0 + Math.floor(h / 2);
  putStructure(state, doorX, doorY, 'door');
  markGridDirty(state);
  const room = getRoomAt(state, x0 + 1, y0 + 1);
  return room?.id ?? 0;
}

function makeWildlifePawn(
  id: string,
  name: string,
  faction: 'wildlife' | 'animal' | 'pet',
  x: number,
  y: number
): Pawn {
  return {
    id,
    name,
    faction,
    x,
    y,
    hp: 60,
    maxHp: 60,
    bleeding: 0,
    downed: false,
    dead: false,
    skinColor: '#c56d3a',
    shirtColor: '#984931',
    hairColor: '#653635',
    food: 80,
    rest: 80,
    mood: 70,
    targetMood: 70,
    thoughts: [],
    mentalBreakUntil: 0,
    trait: 'Hardy',
    traitDesc: 'Wild frontier creature.',
    skills: {
      shooting: 0,
      melee: 4,
      construction: 0,
      mining: 0,
      growing: 0,
      cooking: 0,
      medical: 0,
      intellectual: 0,
    },
    roles: {
      builder: false,
      miner: false,
      grower: false,
      cook: false,
      doctor: false,
      hauler: false,
      researcher: false,
    },
    weapon: 'fists',
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Idle' },
    facing: 1,
    bobPhase: 0,
  };
}

export async function runCivicGrowth14Tests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) {
      throw new Error(`civicGrowth14 assertion failed (#${assertions}): ${msg}`);
    }
  };

  // ==========================================================================
  // 1. Structural Roof Support, Collapse Preview & Reinforcement Pillars (RF-268)
  // ==========================================================================
  {
    const s = makeFlatColony('temperate', 3, 1401);
    // Small 6x6 room (4x4 interior) -> max distance to wall = 2 <= 6 -> completely safe
    buildEnclosedRoom(s, 6, 6, 6, 6, 'stone_wall');
    const safeReport = analyzeStructuralSupport(s, { maxSpan: 6 });
    check(
      !safeReport.hasCollapseRisk && safeReport.totalUnsupportedTiles === 0 && safeReport.totalRoofedTiles === 16,
      `Small 6x6 room should be fully supported (got unsupported=${safeReport.totalUnsupportedTiles}, roofed=${safeReport.totalRoofedTiles})`
    );

    // Wide 17x17 hall (15x15 interior) -> center tile is distance 8 from perimeter walls > maxSpan 6!
    const wideRoomId = buildEnclosedRoom(s, 20, 10, 17, 17, 'stone_wall');
    check(wideRoomId > 0, 'Wide 17x17 hall registers as an enclosed room');
    const wideReport = analyzeStructuralSupport(s, { maxSpan: 6 });
    check(
      wideReport.hasCollapseRisk && wideReport.totalUnsupportedTiles === 9,
      `15x15 interior with maxSpan=6 should have 3x3=9 unsupported center tiles (got ${wideReport.totalUnsupportedTiles})`
    );

    // Compute safe reinforcement pillar placements
    const plan = computeReinforcementPillars(s, { maxSpan: 6, roomId: wideRoomId });
    check(
      plan.fullySupported && plan.recommendations.length === 1 && plan.remainingUnsupportedCount === 0,
      `Single central pillar should stabilize the 15x15 hall (recs=${plan.recommendations.length}, remaining=${plan.remainingUnsupportedCount})`
    );

    const rec = plan.recommendations[0];
    const placed = placeSupportPillar(s, rec.x, rec.y, 'stone');
    check(placed.ok, `Placing recommended pillar at (${rec.x},${rec.y}) succeeds`);

    const postPillarReport = analyzeStructuralSupport(s, { maxSpan: 6 });
    check(
      !postPillarReport.hasCollapseRisk && postPillarReport.totalUnsupportedTiles === 0,
      'Wide hall becomes 100% supported after placing reinforcement pillar'
    );

    // Place a colonist directly under the center roof area, then PREVIEW removing the load-bearing pillar
    const centerPawn = s.pawns[0];
    centerPawn.x = rec.x;
    centerPawn.y = rec.y;
    const prevHp = centerPawn.hp;
    const preview = previewWallDeconstruction(s, rec.x, rec.y, { maxSpan: 6 });
    check(
      preview.isLoadBearing &&
        preview.wouldCollapse &&
        preview.riskLevel === 'collapse_imminent' &&
        preview.newlyUnsupportedTiles.length === 9,
      `Previewing load-bearing pillar removal detects collapse risk BEFORE deconstruction (newlyUnsupported=${preview.newlyUnsupportedTiles.length})`
    );
    check(
      preview.atRiskPawns.some((p) => p.id === centerPawn.id),
      'Pre-deconstruction preview flags colonists standing beneath threatened roof tiles'
    );
    check(
      preview.recommendedReinforcements.length >= 1,
      'Pre-deconstruction preview proposes safe replacement reinforcement pillar(s)'
    );
    check(
      getStructuralSupportState(s).pillars.length === 1 && centerPawn.hp === prevHp,
      'Preview is purely non-destructive and does not mutate pillars or pawn HP'
    );

    // Exterior wall preview on small room flags room breach caution without collapse
    const extPreview = previewWallDeconstruction(s, 7, 6, { maxSpan: 6 });
    check(
      extPreview.wouldUnroofRoom && !extPreview.wouldCollapse && extPreview.riskLevel === 'caution',
      `Small-room exterior wall preview flags room-enclosure caution (risk=${extPreview.riskLevel})`
    );

    // Ignoring warning & triggering collapse damages pawn & adds debris cleanly
    removeSupportPillar(s, rec.x, rec.y);
    const collapse = applyRoofCollapse(
      s,
      preview.newlyUnsupportedTiles.map((t) => ({ x: t.x, y: t.y })),
      'Pillar removed without reinforcement'
    );
    check(
      collapse.collapsedTiles.length === 9 &&
        collapse.damagedPawns.some((d) => d.id === centerPawn.id) &&
        centerPawn.hp < prevHp &&
        (s.tiles[rec.y][rec.x].filth ?? 0) >= 0.5,
      'Applying roof collapse logs debris filth and injures pawns under unsupported tiles'
    );
  }

  // ==========================================================================
  // 2. Weather Wardrobe: Wet/Dry, Wind Chill, Campfire Drying & Task Safety (RF-290)
  // ==========================================================================
  {
    const s = makeFlatColony('tundra', 2, 1402);
    s.season = 'winter';
    s.hour = 6;
    s.weather = { type: 'rain', endsAt: 1e6 };
    setWindSpeedOverride(s, 42);

    const indoorRoomId = buildEnclosedRoom(s, 10, 10, 6, 6, 'wood_wall');
    check(indoorRoomId > 0, 'Tundra shelter room created');
    putStructure(s, 12, 12, 'campfire');

    const unclad = s.pawns[0];
    const parkaPawn = s.pawns[1];
    unclad.x = 24;
    unclad.y = 24;
    parkaPawn.x = 25;
    parkaPawn.y = 24;
    parkaPawn.worn = {
      id: 'coat-parka-1',
      maker: parkaPawn.name,
      madeFor: parkaPawn.id,
      tint: '#3b82f6',
      condition: 100,
      pattern: 'parka',
    };

    // Wind chill physics check
    const outdoorChill = computeWindChill(-10, 42, false);
    const indoorChill = computeWindChill(-10, 42, true);
    check(
      outdoorChill.windChillC < -8 && outdoorChill.windChillMultiplier > 1.5 && indoorChill.windChillC === 0 && indoorChill.windChillMultiplier === 1,
      `Outdoor wind chill penalizes exposure while indoors eliminates wind chill (out=${outdoorChill.windChillC}C x${outdoorChill.windChillMultiplier})`
    );

    // Expose both colonists to icy rain/snow for 35 seconds
    const summaryWet = stepWeatherWardrobe(s, 35);
    const stUnclad = getPawnWeatherState(s, unclad.id)!;
    const stParka = getPawnWeatherState(s, parkaPawn.id)!;

    check(
      stUnclad.clothingState === 'soaked' && stUnclad.wetness >= 75,
      `Unclad colonist exposed to freezing rain becomes soaked (wetness=${stUnclad.wetness}, state=${stUnclad.clothingState})`
    );
    check(
      stParka.wetness < stUnclad.wetness && stParka.effectiveWarmthC > stUnclad.effectiveWarmthC,
      `Quilted parka resists moisture better and retains more effective warmth (${stParka.wetness} < ${stUnclad.wetness})`
    );
    check(
      stUnclad.hypothermiaRisk > stParka.hypothermiaRisk && stUnclad.hypothermiaRisk >= 55 && summaryWet.hypothermiaRiskCount >= 1,
      `Unclad soaked pawn develops high hypothermia risk faster than parka-clad pawn (unclad=${stUnclad.hypothermiaRisk}, parka=${stParka.hypothermiaRisk})`
    );

    // Outdoor task safety check: soaked/hypothermic pawn is blocked from outdoor chop, but allowed indoor cook
    const chopSafety = evaluateOutdoorTaskSafety(s, unclad, 'chop', { x: 28, y: 24 });
    const cookSafety = evaluateOutdoorTaskSafety(s, unclad, 'cook', { x: 13, y: 12 });
    check(
      !chopSafety.allowed &&
        chopSafety.shouldSeekDrying &&
        chopSafety.recommendedSpot?.kind === 'campfire',
      `Outdoor chop is blocked for hypothermic soaked colonist and recommends campfire drying spot (spot=${chopSafety.recommendedSpot?.kind})`
    );
    check(
      cookSafety.allowed && !cookSafety.isOutdoorJob && cookSafety.scoreMultiplier >= 1,
      'Indoor tasks remain permitted while avoiding outdoor exposure'
    );

    // Move unclad pawn indoors next to the campfire -> drying timer engages and recovers both wetness & hypothermia
    unclad.x = 13;
    unclad.y = 12;
    stepWeatherWardrobe(s, 5);
    const dryingMid = getPawnWeatherState(s, unclad.id)!;
    check(
      dryingMid.isIndoors &&
        dryingMid.dryingSource === 'campfire' &&
        dryingMid.windChillMultiplier === 1 &&
        Number.isFinite(dryingMid.dryingTimerSeconds) &&
        dryingMid.dryingTimerSeconds > 0 &&
        dryingMid.wetness < stUnclad.wetness,
      `Indoors beside campfire activates finite drying timer and eliminates wind chill (source=${dryingMid.dryingSource}, timer=${dryingMid.dryingTimerSeconds}s)`
    );

    // Dry for 30 more seconds -> bone dry and safe for outdoor work again
    stepWeatherWardrobe(s, 30);
    const dried = getPawnWeatherState(s, unclad.id)!;
    check(
      dried.clothingState === 'dry' && dried.wetness <= 5 && dried.dryingTimerSeconds === 0 && dried.hypothermiaRisk < dryingMid.hypothermiaRisk,
      `Campfire drying restores dry clothing and lowers hypothermia risk (wetness=${dried.wetness}, risk=${dried.hypothermiaRisk})`
    );
  }

  // ==========================================================================
  // 3. Animal Husbandry: Feed, Shelter/Care, Breeding, Yields & Wildlife Pressure (RF-239)
  // ==========================================================================
  {
    const s = makeFlatColony('temperate', 3, 1403);
    s.day = 5;
    // Build a roofed/fenced barn pen and add a bonded camp pet
    registerAnimalPen(s, {
      id: 'barn-1',
      label: 'North Barn',
      x: 12,
      y: 12,
      width: 6,
      height: 6,
      roofed: true,
      fenced: true,
      capacity: 8,
    });
    const rex = makeWildlifePawn('rex-1', 'Rex', 'pet', 14, 14);
    s.pawns.push(rex);
    s.pawns[0].bondedPetId = rex.id;
    const syncedPets = syncColonyPets(s);
    check(syncedPets.length === 1 && syncedPets[0].bondedPawnId === s.pawns[0].id, 'Camp pet syncs into husbandry with owner bond');

    const goatF = addAnimalToColony(s, {
      id: 'goat-f',
      name: 'Clover',
      species: 'goat',
      sex: 'female',
      ageDays: 5,
      x: 13,
      y: 13,
      penId: 'barn-1',
    });
    const goatM = addAnimalToColony(s, {
      id: 'goat-m',
      name: 'Bramble',
      species: 'goat',
      sex: 'male',
      ageDays: 5,
      x: 14,
      y: 13,
      penId: 'barn-1',
    });
    addAnimalToColony(s, {
      id: 'sheep-f',
      name: 'Fleece',
      species: 'sheep',
      sex: 'female',
      ageDays: 5,
      x: 15,
      y: 13,
      penId: 'barn-1',
    });

    addFodderStock(s, 80);
    const tendRes = tendAnimal(s, goatF.id, s.pawns[0].id);
    check(tendRes.ok && goatF.care >= 90, 'Colonist tending boosts livestock care');

    const rawBefore = s.resources.raw_food;
    const fiberBefore = s.wardrobe?.fiber ?? 0;

    // Step 2 days -> should yield milk (raw_food) + wool (wardrobe.fiber), consume fodder, and start pregnancy!
    const step1 = stepAnimalHusbandry(s, 2);
    check(
      step1.feedUsedFromFodder > 0 && step1.harvestedMilk > 0 && step1.harvestedWool > 0,
      `Fed sheltered livestock consume fodder and yield milk & wool (milk=${step1.harvestedMilk}, wool=${step1.harvestedWool})`
    );
    check(
      s.resources.raw_food >= rawBefore + step1.harvestedMilk - 0.01 &&
        (s.wardrobe?.fiber ?? 0) >= fiberBefore + step1.harvestedWool,
      'Milk deposits into colony raw_food and wool deposits into wardrobe fiber'
    );
    check(
      goatF.pregnantUntilDay !== null && goatF.mateId === goatM.id,
      `Healthy adult goat pair initiates gestation (due day=${goatF.pregnantUntilDay})`
    );
    check(step1.petMoodBonus >= 5, 'Healthy camp pet grants morale aura bonus');

    // Advance day past gestation -> newborn goat born with parent lineage!
    s.day = Math.ceil(goatF.pregnantUntilDay ?? 10) + 1;
    const stepBirth = stepAnimalHusbandry(s, 1);
    const newborn = getAnimalHusbandryState(s).animals.find((a) => a.id === stepBirth.newbornIds[0]);
    check(
      stepBirth.newbornIds.length === 1 &&
        !!newborn &&
        newborn.species === 'goat' &&
        !newborn.isAdult &&
        newborn.parentIds?.[0] === goatF.id,
      `Gestation completes with newborn offspring carrying lineage (newborns=${stepBirth.newbornIds.length})`
    );

    // Starvation + exposure edge case: unsheltered chicken in winter cold_snap with zero feed
    const harshState = makeFlatColony('tundra', 2, 1404);
    harshState.season = 'winter';
    harshState.weather = { type: 'cold_snap', endsAt: 1e6 };
    harshState.resources.raw_food = 0;
    const coldHen = addAnimalToColony(harshState, {
      id: 'hen-1',
      name: 'Pip',
      species: 'chicken',
      sex: 'female',
      ageDays: 3,
      x: 30,
      y: 30,
      hunger: 20,
      health: 40,
    });
    const harshStep = stepAnimalHusbandry(harshState, 3);
    check(
      coldHen.dead && harshStep.deceasedIds.includes(coldHen.id) && !!coldHen.causeOfDeath,
      `Unsheltered starving chicken dies in winter cold snap (dead=${coldHen.dead}, cause=${coldHen.causeOfDeath})`
    );

    // Wildlife population pressure on exposed crops & unsheltered livestock
    const wildState = makeFlatColony('temperate', 3, 1405);
    // Create 12 exposed rice crop tiles + 4 enclosed indoor crop tiles
    for (let x = 30; x < 36; x++) {
      for (let y = 20; y < 22; y++) {
        wildState.tiles[y][x].zone = 'grow';
        wildState.tiles[y][x].natural = 'crop_rice';
        wildState.tiles[y][x].cropGrowth = 0.85;
      }
    }
    buildEnclosedRoom(wildState, 10, 10, 5, 5, 'wood_wall');
    wildState.tiles[12][12].zone = 'grow';
    wildState.tiles[12][12].natural = 'crop_rice';
    wildState.tiles[12][12].cropGrowth = 0.85;
    markGridDirty(wildState);

    // Add 6 wild grazers + 3 predators + 2 unsheltered sheep
    for (let i = 0; i < 6; i++) {
      wildState.pawns.push(makeWildlifePawn(`deer-${i}`, `Deer ${i}`, 'wildlife', 31 + i, 21));
    }
    for (let i = 0; i < 3; i++) {
      wildState.pawns.push(makeWildlifePawn(`wolf-${i}`, `Wolf ${i}`, 'animal', 35 + i, 25));
    }
    addAnimalToColony(wildState, { name: 'Stray Ewe', species: 'sheep', x: 35, y: 24 });
    addAnimalToColony(wildState, { name: 'Stray Ram', species: 'sheep', x: 36, y: 24 });

    const wildReport = evaluateWildlifePressure(wildState);
    check(
      (wildReport.pressureLevel === 'high' || wildReport.pressureLevel === 'critical') &&
        wildReport.exposedCropTiles === 12 &&
        wildReport.shelteredCropTiles === 1 &&
        wildReport.livestockPredationRisk > 0.3 &&
        wildReport.foodSecurityImpact !== 'stable',
      `High wildlife population threatens exposed crops & unsheltered livestock (level=${wildReport.pressureLevel}, risk=${wildReport.livestockPredationRisk})`
    );

    const stepWild = stepAnimalHusbandry(wildState, 1);
    check(
      stepWild.cropDamageEvents >= 1 &&
        wildState.tiles[20][30].cropGrowth < 0.85 &&
        wildState.tiles[12][12].cropGrowth === 0.85,
      'Grazers damage exposed outdoor crops while enclosed greenhouse crops remain untouched'
    );
  }

  // ==========================================================================
  // 4. Civic Systems 1.4.0: Progression Tiers, Civic Institutions, Utilities,
  //    Tech Discovery & Layered Goal Reviewer (RF-089, RF-093, RF-188, RF-241, RF-278, RF-307)
  // ==========================================================================
  {
    const s = makeFlatColony('temperate', 3, 1406);

    // 4a. Starts at 'camp'
    const tier0 = evaluateSettlementProgression(s);
    check(
      tier0.currentTier === 'camp' && tier0.nextTier === 'productive_village' && tier0.unlockedFacilities.length === 0,
      `Fresh colony starts at camp tier (got ${tier0.currentTier})`
    );

    // 4b. Water & Ventilation Supply Graph (RF-278): priority shortage degradation + severing + recovery
    clearUtilityNetwork(s, 'water');
    addUtilityNode(s, {
      id: 'well-main',
      network: 'water',
      role: 'source',
      label: 'Stone Well',
      x: 15,
      y: 15,
      priority: 1,
      capacity: 30,
      demand: 0,
      operational: true,
    });
    addUtilityNode(s, {
      id: 'cons-clinic',
      network: 'water',
      role: 'consumer',
      label: 'Clinic Tap',
      x: 18,
      y: 15,
      priority: 1,
      capacity: 0,
      demand: 12,
      operational: true,
      category: 'clinic',
    });
    addUtilityNode(s, {
      id: 'cons-kitchen',
      network: 'water',
      role: 'consumer',
      label: 'Kitchen Pump',
      x: 20,
      y: 15,
      priority: 2,
      capacity: 0,
      demand: 10,
      operational: true,
      category: 'kitchen',
    });
    addUtilityNode(s, {
      id: 'cons-crops',
      network: 'water',
      role: 'consumer',
      label: 'South Fields',
      x: 22,
      y: 15,
      priority: 4,
      capacity: 0,
      demand: 18,
      operational: true,
      category: 'crops',
    });
    connectUtilityNodes(s, { id: 'p1', network: 'water', fromId: 'well-main', toId: 'cons-clinic', kind: 'pipe', capacity: 40, operational: true });
    connectUtilityNodes(s, { id: 'p2', network: 'water', fromId: 'well-main', toId: 'cons-kitchen', kind: 'pipe', capacity: 40, operational: true });
    connectUtilityNodes(s, { id: 'p3', network: 'water', fromId: 'well-main', toId: 'cons-crops', kind: 'pipe', capacity: 40, operational: true });

    const waterShort = stepUtilityNetworks(s).water;
    const cClinic = waterShort.consumers.find((c) => c.nodeId === 'cons-clinic')!;
    const cKitchen = waterShort.consumers.find((c) => c.nodeId === 'cons-kitchen')!;
    const cCrops = waterShort.consumers.find((c) => c.nodeId === 'cons-crops')!;
    check(
      cClinic.status === 'supplied' &&
        cKitchen.status === 'supplied' &&
        (cCrops.status === 'starved' || cCrops.status === 'rationed') &&
        cCrops.supplied === 8 &&
        cCrops.degradation.cropGrowthMultiplier < 1,
      `Water priority graph feeds P1 clinic & P2 kitchen 100% while rationing P4 crops (crops=${cCrops.supplied}/${cCrops.demand})`
    );

    // Sever clinic pipe -> clinic disconnects explicitly
    damageUtilityConduit(s, 'p1', 'Raider sapper blast');
    const waterBroken = stepUtilityNetworks(s).water;
    const cClinicBroken = waterBroken.consumers.find((c) => c.nodeId === 'cons-clinic')!;
    check(
      cClinicBroken.status === 'disconnected' &&
        cClinicBroken.degradation.healthRisk >= 0.5 &&
        waterBroken.brokenConduitCount === 1 &&
        waterBroken.shortageActive,
      'Damaging pipe disconnects clinic with explicit health risk degradation'
    );

    // Repair pipe & add second cistern -> triggers explicit recovery transition!
    repairUtilityConduit(s, 'p1');
    addUtilityNode(s, {
      id: 'well-aux',
      network: 'water',
      role: 'source',
      label: 'Aux Cistern',
      x: 16,
      y: 16,
      priority: 1,
      capacity: 25,
      demand: 0,
      operational: true,
    });
    connectUtilityNodes(s, { id: 'p-tie', network: 'water', fromId: 'well-aux', toId: 'well-main', kind: 'pipe', capacity: 40, operational: true });
    const waterRecovered = stepUtilityNetworks(s).water;
    check(
      waterRecovered.status === 'recovering' &&
        waterRecovered.coverageRatio === 1 &&
        waterRecovered.recoveryCount === 1 &&
        waterRecovered.lastRecoveredAt === s.gameTime,
      `Repairing pipe + adding supply recovers water network cleanly (status=${waterRecovered.status}, recoveries=${waterRecovered.recoveryCount})`
    );

    // Ventilation graph shortage + recovery check
    clearUtilityNetwork(s, 'ventilation');
    addUtilityNode(s, {
      id: 'vent-in',
      network: 'ventilation',
      role: 'source',
      label: 'North Shaft',
      x: 12,
      y: 12,
      priority: 1,
      capacity: 40,
      demand: 0,
      operational: true,
    });
    addUtilityNode(s, {
      id: 'vent-dorm',
      network: 'ventilation',
      role: 'consumer',
      label: 'Dormitory Air',
      x: 14,
      y: 12,
      priority: 3,
      capacity: 0,
      demand: 18,
      operational: true,
      category: 'quarters',
    });
    connectUtilityNodes(s, { id: 'v1', network: 'ventilation', fromId: 'vent-in', toId: 'vent-dorm', kind: 'vent', capacity: 40, operational: false, blockedReason: 'Collapsed duct' });
    const ventBlocked = stepUtilityNetworks(s).ventilation;
    check(
      ventBlocked.consumers[0].degradation.airQuality === 'hazardous' && ventBlocked.shortageActive,
      'Blocked vent duct degrades room air quality to hazardous'
    );
    repairUtilityConduit(s, 'v1');
    const ventRecovered = stepUtilityNetworks(s).ventilation;
    check(
      ventRecovered.status === 'recovering' && ventRecovered.consumers[0].degradation.airQuality === 'fresh',
      'Repaired vent duct restores fresh air quality and logs recovery'
    );

    // 4c. Discovery-Driven Tech Inspiration (RF-241)
    const worker = s.pawns[0];
    worker.x = 20;
    worker.y = 20;
    const discOk = recordTechDiscovery(s, {
      workerId: worker.id,
      sourceKey: 'mine_steel_ore',
      site: { x: 24, y: 20 },
    });
    check(
      discOk.ok &&
        !!discOk.receipt &&
        discOk.receipt.workerId === worker.id &&
        discOk.receipt.route.length >= 2 &&
        discOk.receipt.discoveredAt === s.gameTime &&
        (s.research.progress.electricity ?? 0) >= 20 &&
        Boolean(s.discoveryFlags?.electricity),
      `Tech discovery awards verifiable insight with worker, route, and timestamp (pts=${discOk.receipt?.insightPoints})`
    );

    // Duplicate discovery rejected
    const discDup = recordTechDiscovery(s, {
      workerId: worker.id,
      sourceKey: 'mine_steel_ore',
      site: { x: 24, y: 20 },
    });
    check(!discDup.ok, 'Duplicate discovery source for same tech is rejected');

    // Unreachable walled-off site rejected
    buildEnclosedRoom(s, 36, 36, 4, 4, 'stone_wall');
    // Seal the door back into a solid wall so interior (37,37) is completely unreachable
    putStructure(s, 38, 39, 'stone_wall');
    const discBlocked = recordTechDiscovery(s, {
      workerId: worker.id,
      sourceKey: 'mine_stone',
      site: { x: 37, y: 37 },
    });
    check(!discBlocked.ok, 'Discovery at unreachable walled-off tile is rejected');

    // Dead / invalid worker rejected
    const discDead = recordTechDiscovery(s, {
      workerId: 'missing-pawn',
      sourceKey: 'harvest_crop',
      site: { x: 21, y: 20 },
    });
    check(!discDead.ok, 'Discovery requires an alive colony worker at camp');
    check(inspectTechDiscoveries(s).recorded.length === 1, 'inspectTechDiscoveries tracks recorded receipts');

    // 4d. Climb all 5 Settlement Progression Tiers + Civic Institutions (RF-089, RF-093, RF-188)
    // Add colonists up to 4 + 2 rooms + 6 grow tiles + 2 production benches -> productive_village
    const basePawn = s.pawns[0];
    const addCol = (id: string, name: string, isYouth = false) => {
      s.pawns.push({
        ...structuredClone(basePawn),
        id,
        name,
        isYouth,
        growthProgress: isYouth ? 20 : undefined,
        skills: {
          ...basePawn.skills,
          intellectual: isYouth ? 2 : 9,
          medical: isYouth ? 1 : 8,
          construction: 8,
        },
        x: 20,
        y: 22,
      });
    };
    addCol('col-v4', 'Nora');
    const rWork = buildEnclosedRoom(s, 4, 4, 6, 5, 'wood_wall');
    putStructure(s, 6, 6, 'stove');
    putStructure(s, 7, 6, 'sewing_table');
    putStructure(s, 5, 6, 'torch');
    const rClinic = buildEnclosedRoom(s, 12, 4, 6, 5, 'stone_wall');
    putStructure(s, 14, 6, 'med_bed');
    putStructure(s, 15, 6, 'lamp');
    for (let x = 25; x < 31; x++) {
      s.tiles[25][x].zone = 'grow';
    }
    markGridDirty(s);

    const tier1 = evaluateSettlementProgression(s);
    check(
      tier1.currentTier === 'productive_village' &&
        tier1.facilities.water_well.active &&
        tier1.facilities.clinic.active &&
        tier1.modifiers.cropGrowthBonus > 0 &&
        tier1.modifiers.healRateBonus > 0,
      `Colony advances to productive_village with water_well & clinic bonuses (tier=${tier1.currentTier}, rooms=${rWork},${rClinic})`
    );

    // Unlock electricity + solar + battery + 5th colonist -> powered_settlement
    addCol('col-v5', 'Kael');
    s.research.unlocked.electricity = true;
    putStructure(s, 5, 12, 'solar_panel');
    putStructure(s, 6, 12, 'battery');
    s.batteryCharge = 400;
    const tier2 = evaluateSettlementProgression(s);
    check(
      tier2.currentTier === 'powered_settlement',
      `Powered grid + 5 colonists + 2 civic facilities advances to powered_settlement (got ${tier2.currentTier})`
    );

    // Build Tavern, Library, and Physical Schoolroom + 7 colonists -> civic_town!
    addCol('col-v6', 'Sera');
    addCol('col-youth', 'Milo', true);
    const rTavern = buildEnclosedRoom(s, 20, 4, 6, 5, 'wood_wall');
    putStructure(s, 22, 6, 'table');
    putStructure(s, 23, 6, 'horseshoe_pin');
    putStructure(s, 24, 6, 'lamp');
    designateCivicRoom(s, rTavern, 'tavern');

    const rLibrary = buildEnclosedRoom(s, 28, 4, 6, 5, 'stone_wall');
    putStructure(s, 30, 6, 'research_bench');
    putStructure(s, 31, 6, 'shelf');
    putStructure(s, 32, 6, 'shelf');
    putStructure(s, 29, 6, 'lamp');
    designateCivicRoom(s, rLibrary, 'library');

    const rSchool = buildEnclosedRoom(s, 36, 4, 6, 5, 'wood_wall');
    putStructure(s, 38, 6, 'table');
    putStructure(s, 39, 6, 'shelf');
    putStructure(s, 40, 6, 'lamp');
    designateCivicRoom(s, rSchool, 'schoolroom');

    const facs = evaluateCivicFacilities(s);
    check(
      facs.water_well.active &&
        facs.clinic.active &&
        facs.tavern.active &&
        facs.library.active &&
        facs.schoolroom.active,
      'All 5 civic institutions (water_well, clinic, tavern, library, schoolroom) are measurably active'
    );

    // Run physical schoolroom session for youth Milo (RF-089, RF-093)
    const youthPawn = s.pawns.find((p) => p.id === 'col-youth')!;
    const prevInt = youthPawn.skills.intellectual;
    const prevGrowth = youthPawn.growthProgress ?? 0;
    const lesson = runSchoolroomSession(s, 'col-v4', 'col-youth', 'intellectual');
    check(
      lesson.ok &&
        youthPawn.skills.intellectual > prevInt &&
        (youthPawn.growthProgress ?? 0) > prevGrowth,
      `Physical schoolroom lesson raises student skill & youth growth (skill ${prevInt}->${youthPawn.skills.intellectual}, growth ${prevGrowth}->${youthPawn.growthProgress})`
    );

    const tier3 = evaluateSettlementProgression(s);
    check(
      tier3.currentTier === 'civic_town' &&
        tier3.modifiers.joyRecoveryBonus > 0 &&
        tier3.modifiers.learningRateBonus >= 0.5 &&
        tier3.modifiers.researchSpeedBonus > 0,
      `7 colonists + clinic + tavern + schoolroom + library + utilities reaches civic_town (got ${tier3.currentTier})`
    );

    // Advance to regional_network (9 colonists, 6 techs, regional ties)
    addCol('col-v8', 'Dara');
    addCol('col-v9', 'Orin');
    s.research.unlocked.stonecutting = true;
    s.research.unlocked.armory = true;
    s.research.unlocked.medicine_craft = true;
    s.research.unlocked.horticulture = true;
    s.research.unlocked.irrigation = true;
    s.factions = [
      { id: 'outlander_union', name: 'Outlanders', kind: 'outlander', color: '#38bdf8', goodwill: 65, strength: 5, description: 'Allies' },
      { id: 'starfarer_guild', name: 'Guild', kind: 'guild', color: '#a855f7', goodwill: 55, strength: 6, description: 'Traders' },
    ];
    s.worldNodes = [
      {
        id: 'node-1',
        name: 'Signal Relay',
        kind: 'signal',
        x: 30,
        y: 30,
        distanceDays: 2,
        risk: 'low',
        mysteryStage: 2,
        clueText: 'Cleared',
        discovered: true,
        resolved: true,
        rewardSummary: 'Telemetry',
      },
    ];
    const tier4 = evaluateSettlementProgression(s);
    check(
      tier4.currentTier === 'regional_network' &&
        tier4.nextTier === null &&
        tier4.nextTierProgress === 100 &&
        tier4.reachedTiers.productive_village != null &&
        tier4.reachedTiers.civic_town != null &&
        tier4.reachedTiers.regional_network != null,
      `Full colony reaches regional_network and records tier progression history (got ${tier4.currentTier})`
    );

    // 4e. Layered Goal Reviewer (RF-307)
    const review1 = reviewLayeredGoals(s);
    check(
      review1.isCoherent &&
        review1.shortTasks.length >= 1 &&
        review1.sessionAgenda.length >= 3 &&
        review1.campaignAmbition.progressPercent >= 75 &&
        review1.echoMoment.readiness === 'ready' &&
        review1.echoMoment.eligibleVeterans.length >= 1 &&
        !review1.echoMoment.eligibleVeterans.some((v) => v.id === 'col-youth') &&
        review1.links.some((l) => l.fromLayer === 'short_task' && l.toLayer === 'session_agenda') &&
        review1.links.some((l) => l.fromLayer === 'session_agenda' && l.toLayer === 'campaign_ambition') &&
        review1.links.some((l) => l.fromLayer === 'campaign_ambition' && l.toLayer === 'echo_moment'),
      `LayeredGoalReview connects all 4 horizons coherently and excludes youth from Echo veterans (readiness=${review1.echoMoment.readiness})`
    );

    // Switch campaign ambition & trigger Echo moment
    setCampaignAmbition(s, 'orbital_escape');
    markEchoMomentTriggered(s);
    const review2 = reviewLayeredGoals(s);
    check(
      review2.campaignAmbition.kind === 'orbital_escape' &&
        review2.echoMoment.readiness === 'triggered',
      'LayeredGoalReview reflects switched campaign ambition and triggered Echo state'
    );

    // ========================================================================
    // 5. Save / Reload Round-Trip & Corrupt Payload Resilience across ALL 4 modules
    // ========================================================================
    placeSupportPillar(s, 22, 22, 'steel');
    stepWeatherWardrobe(s, 10);
    addAnimalToColony(s, { id: 'goat-save', name: 'Pippin', species: 'goat', x: 20, y: 20 });
    addFodderStock(s, 42);

    const civicJson = serializeCivicSystems14(s);
    const weatherJson = serializeWeatherWardrobe(s);
    const husbandryJson = serializeAnimalHusbandry(s);
    const supportJson = serializeStructuralSupport(s);

    // Full GameState JSON clone (simulating save/reload)
    const reloaded = JSON.parse(JSON.stringify(s)) as GameState;
    restoreCivicSystems14(reloaded, civicJson);
    restoreWeatherWardrobe(reloaded, weatherJson);
    restoreAnimalHusbandry(reloaded, husbandryJson);
    restoreStructuralSupport(reloaded, supportJson);

    check(
      getCivicSystems14State(reloaded).discoveries.length === 1 &&
        getCivicSystems14State(reloaded).schoolSessions.length === 1 &&
        getCivicSystems14State(reloaded).campaignAmbition === 'orbital_escape' &&
        getCivicSystems14State(reloaded).utilityTrackers.water.recoveryCount === 1,
      'CivicSystems14 state survives save/reload round-trip losslessly'
    );
    check(
      Object.keys(reloaded.weatherWardrobe?.pawns ?? {}).length >= 1,
      'WeatherWardrobe state survives save/reload round-trip'
    );
    check(
      getAnimalHusbandryState(reloaded).fodderStock === 42 &&
        getAnimalHusbandryState(reloaded).animals.some((a) => a.id === 'goat-save'),
      'AnimalHusbandry herd and fodder stock survive save/reload round-trip'
    );
    check(
      getStructuralSupportState(reloaded).pillars.some((p) => p.x === 22 && p.y === 22 && p.material === 'steel'),
      'StructuralSupport pillars survive save/reload round-trip'
    );

    // Corrupt JSON payloads fall back safely without throwing
    check(
      deserializeCivicSystems14('{bad-json').version === 1 &&
        deserializeWeatherWardrobe(null).version === 1 &&
        deserializeAnimalHusbandry('corrupt').version === 1 &&
        deserializeStructuralSupport(undefined).version === 1,
      'All 4 deserializers safely recover from malformed or missing save data'
    );
  }

  return {
    assertions,
    detail:
      'v1.4.0 Civic Growth · 5 settlement tiers & 5 civic institutions (schoolroom/clinic/tavern/library/well), water & ventilation priority graphs with shortage/recovery, verifiable tech discovery receipts, 4-layer goal reviewer, wet/dry wind-chill wardrobe & campfire drying, livestock husbandry & wildlife crop pressure, roof span collapse previews & pillar planning, plus save/reload resilience.',
  };
}
