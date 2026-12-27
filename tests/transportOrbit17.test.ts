import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveCopy } from '../src/game/storage';
import { skipFirstLightStory } from '../src/game/story/firstLight';
import type { EchoColonyRecord, GameState } from '../src/game/types';
import {
  advanceAircraftManufacturing,
  advanceOrbitalPrototype,
  authorizeOrbitalLaunch,
  buildAirfield,
  buildCoastalShipyard,
  buildVessel,
  certifyOrbitalCrew,
  classifyWorldSiteArchetype,
  completeOrbitalFlightProduction,
  deserializeTransportOrbit17State,
  dispatchCargoAirlift,
  dispatchEvacuationFlight,
  dispatchIslandVoyage,
  ensureDifferentiatedWorldNodes,
  ensurePostFirstLightWorldAccess,
  ensureTransportOrbit17,
  evaluateFlightWeatherWindow,
  evaluateSiteEncounter,
  getSiteArchetypeProfile,
  hasCoastalWaterfront,
  ingestExistingColonyEvidence,
  recordCausalEvidence,
  recordDownstreamCausalEncounter,
  refineAviationFuel,
  repairOrbitalStaticTestStand,
  repairVessel,
  resolveDifferentiatedSiteEncounter,
  restoreTransportOrbit17State,
  runOrbitalStaticTest,
  runVoyageQuarantineCheck,
  serializeTransportOrbit17State,
  skipFirstLightAndUnlockWorld,
  startAircraftProject,
  stepAirOperations,
  stepIslandVoyages,
  stepOrbitalProgram,
  trainPilot,
  verifyCausalStoryChain,
  verifyPostFirstLightWorldAccessInvariant,
} from '../src/game/world/transportAndOrbit17';
import { advanceWorldDay } from '../src/game/world/worldCalendar';

function makeSeededState(
  name: string,
  seed = 17901,
  options?: {
    useFirstLight?: boolean;
    echoColonies?: EchoColonyRecord[];
    extraColonists?: number;
    addWaterfront?: boolean;
  }
): GameState {
  const useFirstLight = options?.useFirstLight ?? false;
  const echoColonies = options?.echoColonies ?? [];
  const extraColonists = options?.extraColonists ?? 2;
  const addWaterfront = options?.addWaterfront ?? true;

  const s = runWithClock({ rng: seed, sequence: 100, remainder: 0 }, () =>
    createInitialGameState(
      name,
      'temperate',
      'classic',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      echoColonies,
      useFirstLight,
      false,
      !useFirstLight,
      false,
      seed
    )
  );

  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  const usedNames = new Set(s.pawns.map((p) => p.name));
  for (let i = 0; i < extraColonists; i++) {
    const col = createColonist(22.5 + i, 18.5, 6, 'rifle', usedNames);
    usedNames.add(col.name);
    s.pawns.push(col);
  }

  for (const p of s.pawns) {
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.awayOnExpeditionId = null;
    p.mood = 80;
    p.food = 90;
    p.rest = 95;
    p.skills.construction = Math.max(p.skills.construction ?? 0, 8);
    p.skills.intellectual = Math.max(p.skills.intellectual ?? 0, 8);
    p.skills.medical = Math.max(p.skills.medical ?? 0, 7);
    p.skills.cooking = Math.max(p.skills.cooking ?? 0, 7);
    p.skills.shooting = Math.max(p.skills.shooting ?? 0, 7);
    p.weapon = 'rifle';
  }

  // Ensure deterministic waterfront when requested (or strip water when testing no_waterfront)
  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      if (!addWaterfront && s.tiles[y][x].terrain === 'water') {
        s.tiles[y][x].terrain = 'grass';
      }
    }
  }
  if (addWaterfront) {
    for (let x = 2; x <= 7; x++) {
      if (s.tiles[2]?.[x]) {
        s.tiles[2][x].terrain = 'water';
        s.tiles[2][x].natural = 'none';
      }
    }
  }

  s.nextEventAt = 1e6;
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.season = 'spring';
  s.resources = {
    wood: 450,
    steel: 500,
    stone: 250,
    raw_food: 160,
    meal: 120,
    medicine: 24,
    silver: 700,
  };
  s.wardrobe = {
    version: 1,
    fiber: 20,
    cloth: 60,
    serial: 0,
    shelf: [],
  };
  return s;
}

function makeFixedRng(values: number[]): () => number {
  let idx = 0;
  return () => {
    const v = values[idx % values.length] ?? 0.5;
    idx += 1;
    return v;
  };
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

export async function runTransportOrbit17Tests(): Promise<{
  assertions: number;
  detail: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`transportOrbit17 assertion failed: ${msg}`);
    }
  };
  const checkEq = <T>(actual: T, expected: T, msg: string) => {
    assertions += 1;
    if (actual !== expected) {
      throw new Error(
        `transportOrbit17 assertion failed: ${msg} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`
      );
    }
  };

  // ==========================================================================
  // 1. RF-090: Coastal Shipyard & Island Voyages
  // ==========================================================================
  {
    // Negative: inland map with no water tiles rejects coastal shipyard
    const inland = makeSeededState('InlandMesa', 17902, { addWaterfront: false });
    check(!hasCoastalWaterfront(inland).available, 'Inland map has no coastal waterfront');
    const noWaterRes = buildCoastalShipyard(inland, inland.pawns[0].id);
    check(!noWaterRes.ok && noWaterRes.reason === 'no_waterfront', 'Shipyard requires navigable waterfront');

    // Negative: boat cannot be built before shipyard
    const preYardBoat = buildVessel(inland, 'coastal_skiff', inland.pawns[0].id);
    check(!preYardBoat.ok && preYardBoat.reason === 'shipyard_required', 'Cannot build boat without shipyard');

    // Positive: coastal shipyard & boat with real timber/cloth/steel costs
    const s = makeSeededState('SaltHarbor', 17903, { addWaterfront: true });
    const builder = s.pawns[0];
    const sailor1 = s.pawns[1];
    const sailor2 = s.pawns[2];
    const medic = s.pawns[3];

    const woodBefore = s.resources.wood;
    const steelBefore = s.resources.steel;
    const stoneBefore = s.resources.stone;
    const yard = buildCoastalShipyard(s, builder.id);
    check(yard.ok && Boolean(yard.shipyard), 'Coastal shipyard builds on waterfront');
    checkEq(s.resources.wood, woodBefore - 45, 'Shipyard deducts real Wood');
    checkEq(s.resources.steel, steelBefore - 20, 'Shipyard deducts real Steel');
    checkEq(s.resources.stone, stoneBefore - 15, 'Shipyard deducts real Stone');

    // Negative: insufficient sailcloth rejects atomically without spending wood/steel
    s.wardrobe!.cloth = 3;
    const woodPreFail = s.resources.wood;
    const steelPreFail = s.resources.steel;
    const clothFail = buildVessel(s, 'cargo_sloop', builder.id, 'SS Shortfall');
    check(!clothFail.ok && clothFail.reason === 'insufficient_cloth', 'Rejects vessel when sailcloth is short');
    checkEq(s.resources.wood, woodPreFail, 'Failed boat build spends zero Wood');
    checkEq(s.resources.steel, steelPreFail, 'Failed boat build spends zero Steel');

    // Build real Cargo Sloop with timber/cloth/steel
    s.wardrobe!.cloth = 40;
    const sloopRes = buildVessel(s, 'cargo_sloop', builder.id, 'SS Dawnbreaker');
    check(sloopRes.ok && Boolean(sloopRes.vessel), 'Cargo sloop constructed');
    checkEq(sloopRes.clothSpent, 12, 'Cargo sloop deducts 12 Cloth');
    checkEq(s.wardrobe!.cloth, 28, 'Wardrobe cloth updated accurately');
    checkEq(s.resources.wood, woodPreFail - 55, 'Cargo sloop deducts 55 Wood');
    checkEq(s.resources.steel, steelPreFail - 18, 'Cargo sloop deducts 18 Steel');
    const sloop = sloopRes.vessel!;

    // Negative: storm warning blocks dispatch in winter rain unless overridden
    const skiffRes = buildVessel(s, 'coastal_skiff', builder.id, 'Skiff Alpha');
    check(skiffRes.ok && Boolean(skiffRes.vessel), 'Coastal skiff built');
    const skiff = skiffRes.vessel!;
    s.season = 'winter';
    s.weather = { type: 'rain', endsAt: 1e6 };
    const blockedStorm = dispatchIslandVoyage(s, {
      vesselId: skiff.id,
      destinationId: 'basalt_archipelago',
      crewPawnIds: [sailor1.id],
    });
    check(
      !blockedStorm.ok && blockedStorm.reason === 'storm_warning_abort',
      'High storm risk blocks reckless departure by default'
    );

    // Override into storm -> deterministic storm abort during stepIslandVoyages
    const steelPreStorm = s.resources.steel;
    const riskyDispatch = dispatchIslandVoyage(s, {
      vesselId: skiff.id,
      destinationId: 'basalt_archipelago',
      crewPawnIds: [sailor1.id],
      outboundCargo: { steel: 20 },
      allowHighStormRisk: true,
    });
    check(riskyDispatch.ok && Boolean(riskyDispatch.voyage), 'Overridden storm dispatch launches');
    checkEq(sailor1.awayOnExpeditionId, riskyDispatch.voyage!.id, 'Crew marked away while sailing');
    checkEq(s.resources.steel, steelPreStorm - 20, 'Outbound cargo deducted at departure');

    advanceWorldDay(s, 4);
    // rng = 0.05 < stormRisk * 0.55 triggers severe storm abort
    const stormResolutions = stepIslandVoyages(s, undefined, makeFixedRng([0.05]));
    checkEq(stormResolutions.length, 1, 'Storm voyage resolved on return day');
    checkEq(stormResolutions[0].status, 'storm_aborted', 'Severe squall forces storm abort');
    check(stormResolutions[0].hullDamageTaken > 0, 'Storm abort damages vessel hull');
    checkEq(sailor1.awayOnExpeditionId, null, 'Storm-aborted crew returned safely to camp');
    checkEq(s.resources.steel, steelPreStorm - 10, 'Half outbound cargo jettisoned, half salvaged');
    checkEq(Object.keys(ensureTransportOrbit17(s).maritime.seedVault).length, 0, 'Aborted voyage delivers no island seeds');

    // Repair skiff hull cleanly
    const repairRes = repairVessel(s, skiff.id, builder.id);
    check(repairRes.ok && repairRes.repairedHp > 0 && skiff.hullHp === skiff.maxHullHp, 'Vessel hull repairs cleanly');

    // Positive: Clear weather voyage carrying cargo, seeds & news -> quarantine -> real delivery
    s.season = 'spring';
    s.weather = { type: 'clear', endsAt: 1e6 };
    ensureTransportOrbit17(s).maritime.seedVault.rice = 4;
    const dispatchGood = dispatchIslandVoyage(s, {
      vesselId: sloop.id,
      destinationId: 'reed_atoll',
      crewPawnIds: [sailor1.id, sailor2.id],
      outboundCargo: { wood: 20 },
      outboundSeeds: { rice: 2 },
      outboundNews: 'Hearthlight beacon online along the northern coast.',
    });
    check(dispatchGood.ok && Boolean(dispatchGood.voyage), 'Island voyage to Reed Atoll dispatched');
    checkEq(ensureTransportOrbit17(s).maritime.seedVault.rice, 2, 'Outbound seeds deducted from seed vault');

    advanceWorldDay(s, 2);
    // rng [0.95, 0.95]: no storm, clean contagion check
    const rawFoodBeforeDelivery = s.resources.raw_food;
    const arriveClean = stepIslandVoyages(s, undefined, makeFixedRng([0.95, 0.95]));
    checkEq(arriveClean.length, 1, 'Reed Atoll voyage arrived');
    checkEq(arriveClean[0].status, 'quarantine_pending', 'Returned voyage holds at quarantine buoy first');
    checkEq(sloop.status, 'quarantined', 'Vessel status is quarantined pending inspection');
    checkEq(s.resources.raw_food, rawFoodBeforeDelivery, 'Cargo NOT dumped into stockpile prior to quarantine clearance');
    checkEq(ensureTransportOrbit17(s).maritime.seedVault.sweetpotato ?? 0, 0, 'Seeds held in quarantine prior to clearance');

    const quarClean = runVoyageQuarantineCheck(s, dispatchGood.voyage!.id, {
      inspectorPawnId: medic.id,
      action: 'inspect_and_treat',
    });
    check(quarClean.ok && quarClean.record?.outcome === 'cleared', 'Clean voyage clears quarantine');
    check(!quarClean.outbreakTriggered, 'Clean voyage triggers no outbreak');
    check(s.resources.raw_food > rawFoodBeforeDelivery, 'Real cargo delivered after quarantine clearance');
    checkEq(ensureTransportOrbit17(s).maritime.seedVault.sweetpotato, 6, 'Real island sweetpotato seeds delivered');
    checkEq(ensureTransportOrbit17(s).maritime.seedVault.aloe, 4, 'Real island aloe seeds delivered');
    check(
      ensureTransportOrbit17(s).maritime.islandNewsLog.some((n) => n.headline.includes('Hearthlight beacon')),
      'Island news log records outbound/inbound dispatch exchange'
    );

    // Contaminated voyage -> reject without medicine -> treat & decontaminate safely
    const dispatchSalt = dispatchIslandVoyage(s, {
      vesselId: sloop.id,
      destinationId: 'saltwind_haven',
      crewPawnIds: [sailor1.id],
    });
    check(dispatchSalt.ok && Boolean(dispatchSalt.voyage), 'Voyage to Saltwind Haven dispatched');
    advanceWorldDay(s, 3);
    // rng [0.95, 0.05]: calm sea, contagion detected!
    const arriveInfected = stepIslandVoyages(s, undefined, makeFixedRng([0.95, 0.05]));
    check(arriveInfected[0].contagionExposure, 'Contagion exposure detected on Saltwind Haven return');

    const savedMeds = s.resources.medicine;
    s.resources.medicine = 0;
    const noMedQuar = runVoyageQuarantineCheck(s, dispatchSalt.voyage!.id, {
      inspectorPawnId: medic.id,
      action: 'inspect_and_treat',
    });
    check(!noMedQuar.ok && noMedQuar.reason === 'insufficient_medicine', 'Quarantine decontamination requires real medicine');

    s.resources.medicine = savedMeds;
    const treatedQuar = runVoyageQuarantineCheck(s, dispatchSalt.voyage!.id, {
      inspectorPawnId: medic.id,
      action: 'inspect_and_treat',
    });
    check(treatedQuar.ok && treatedQuar.record?.outcome === 'decontaminated', 'Medic decontaminates exposed vessel');
    check(!treatedQuar.outbreakTriggered && treatedQuar.record!.medicineSpent > 0, 'Decontamination spends medicine and prevents outbreak');
    checkEq(ensureTransportOrbit17(s).maritime.seedVault.wheat, 8, 'Decontaminated wheat seeds delivered safely');

    // Contaminated voyage -> bypass quarantine triggers real outbreak breach
    const dispatchBreach = dispatchIslandVoyage(s, {
      vesselId: sloop.id,
      destinationId: 'saltwind_haven',
      crewPawnIds: [sailor2.id],
    });
    check(dispatchBreach.ok, 'Second Saltwind voyage dispatched');
    advanceWorldDay(s, 3);
    stepIslandVoyages(s, undefined, makeFixedRng([0.95, 0.02]));
    const hpBeforeBreach = sailor2.hp;
    const moodBeforeBreach = sailor2.mood;
    const breachRes = runVoyageQuarantineCheck(s, dispatchBreach.voyage!.id, {
      action: 'bypass_quarantine',
    });
    check(breachRes.ok && breachRes.outbreakTriggered && breachRes.record?.outcome === 'breach', 'Bypassing quarantine on contaminated boat triggers outbreak breach');
    check(sailor2.hp < hpBeforeBreach && sailor2.mood < moodBeforeBreach, 'Quarantine breach applies real HP & mood penalties');

    // Contaminated voyage -> purge_contaminated destroys biologicals, salvages sterile silver/steel, zero illness
    const dispatchPurge = dispatchIslandVoyage(s, {
      vesselId: sloop.id,
      destinationId: 'basalt_archipelago',
      crewPawnIds: [sailor1.id],
    });
    check(dispatchPurge.ok, 'Basalt Archipelago voyage dispatched for purge test');
    advanceWorldDay(s, 4);
    stepIslandVoyages(s, undefined, makeFixedRng([0.95, 0.01]));
    const steelPrePurge = s.resources.steel;
    const yarrowPrePurge = ensureTransportOrbit17(s).maritime.seedVault.yarrow ?? 0;
    const hpPrePurge = sailor1.hp;
    const purgeRes = runVoyageQuarantineCheck(s, dispatchPurge.voyage!.id, {
      inspectorPawnId: medic.id,
      action: 'purge_contaminated',
    });
    check(purgeRes.ok && purgeRes.record?.outcome === 'purged' && !purgeRes.outbreakTriggered, 'Purging contaminated cargo prevents illness');
    check(s.resources.steel > steelPrePurge, 'Purge still salvages sterile inorganic steel');
    checkEq(ensureTransportOrbit17(s).maritime.seedVault.yarrow ?? 0, yarrowPrePurge, 'Purge destroys contaminated organic seeds');
    checkEq(sailor1.hp, hpPrePurge, 'Purged quarantine causes zero crew HP loss');
  }

  // ==========================================================================
  // 2. RF-091: Air Transport & Evacuation Industry
  // ==========================================================================
  {
    const echoAlly: EchoColonyRecord = {
      id: 'echo_north_ridge',
      name: 'Northridge Citadel',
      biome: 'tundra',
      dayFounded: 1,
      dayArchived: 10,
      population: 6,
      wealth: 1800,
      goodwill: 55,
      legacyBonus: 'Airfield Relay',
      status: 'thriving',
      leaderName: 'Captain Mara',
      stockpile: { wood: 50, steel: 40, stone: 30, meal: 20, medicine: 3, silver: 120 },
      chronicle: [],
    };
    const s = makeSeededState('Skyport', 17904, { echoColonies: [echoAlly] });
    const engineer = s.pawns[0];
    const pilot = s.pawns[1];
    const medic = s.pawns[2];
    const patient = s.pawns[3];

    // Negative: cannot start aircraft without airfield
    const noField = startAircraftProject(s, 'cargo_lifter', engineer.id, 'Sky-01');
    check(!noField.ok && noField.reason === 'airfield_required', 'Airfield required before aircraft manufacturing');

    const fieldRes = buildAirfield(s, engineer.id);
    check(fieldRes.ok && Boolean(fieldRes.airfield), 'Airfield constructed');

    // Staged aircraft manufacturing: blueprint -> airframe -> avionics_and_engine -> flight_ready
    const startRes = startAircraftProject(s, 'cargo_lifter', engineer.id, 'Lifter-1');
    check(startRes.ok && startRes.aircraft?.stage === 'blueprint', 'Aircraft starts at blueprint stage');
    const lifter = startRes.aircraft!;

    // Refine fuel & certify pilot
    const fuelRes = refineAviationFuel(s, 6, 'biofuel', engineer.id);
    check(fuelRes.ok && fuelRes.fuelProduced === 72, 'Biofuel refining produces real aviation fuel (6 * 12 with skilled refiner)');

    // Negative: cannot fly unfinished aircraft
    const preReadyFlight = dispatchCargoAirlift(s, {
      aircraftId: lifter.id,
      pilotPawnId: pilot.id,
      targetEchoId: echoAlly.id,
      outboundCargo: { meal: 10 },
    });
    check(!preReadyFlight.ok && preReadyFlight.reason === 'aircraft_not_ready', 'Unfinished aircraft rejected for dispatch');

    // Advance all manufacturing stages
    const st1 = advanceAircraftManufacturing(s, lifter.id, engineer.id);
    check(st1.ok && lifter.stage === 'airframe', 'Aircraft advances to airframe');
    const st2 = advanceAircraftManufacturing(s, lifter.id, engineer.id);
    check(st2.ok && lifter.stage === 'avionics_and_engine', 'Aircraft advances to avionics_and_engine');
    const st3 = advanceAircraftManufacturing(s, lifter.id, engineer.id);
    check(st3.ok && lifter.stage === 'flight_ready', 'Aircraft advances to flight_ready');

    // Negative: untrained pilot rejected!
    const untrainedFlight = dispatchCargoAirlift(s, {
      aircraftId: lifter.id,
      pilotPawnId: pilot.id,
      targetEchoId: echoAlly.id,
      outboundCargo: { meal: 10 },
    });
    check(!untrainedFlight.ok && untrainedFlight.reason === 'pilot_untrained', 'Untrained pilot strictly rejected');

    // Train pilot to certified (1 session = 6h)
    const train1 = trainPilot(s, pilot.id, 1);
    check(train1.ok && train1.certification?.rating === 'certified', '1 training session certifies pilot (6h)');
    checkEq(train1.fuelSpent, 4, 'Pilot training burns real aviation fuel');

    // Weather-window checks: rain blocks certified pilot, solar_flare blocks all
    s.weather = { type: 'rain', endsAt: 1e6 };
    const rainBlocked = dispatchCargoAirlift(s, {
      aircraftId: lifter.id,
      pilotPawnId: pilot.id,
      targetEchoId: echoAlly.id,
      outboundCargo: { meal: 10 },
    });
    check(!rainBlocked.ok && rainBlocked.reason === 'weather_window_closed', 'Rain closes window for non-instrument-rated pilot');

    // Upgrade pilot to instrument_rated (+2 sessions = 18h total)
    const train2 = trainPilot(s, pilot.id, 2);
    check(train2.ok && train2.certification?.rating === 'instrument_rated', '18h flight training grants instrument_rated');
    check(evaluateFlightWeatherWindow(s, 'instrument_rated').open, 'Instrument-rated pilot can operate in rain');

    s.weather = { type: 'solar_flare', endsAt: 1e6 };
    check(!evaluateFlightWeatherWindow(s, 'instrument_rated', { emergencyOverride: true }).open, 'Solar flare closes flight window even with emergency override');

    // Negative: insufficient fuel rejected without deducting cargo!
    s.weather = { type: 'clear', endsAt: 1e6 };
    const savedFuel = ensureTransportOrbit17(s).aviation.fuelStock;
    ensureTransportOrbit17(s).aviation.fuelStock = 5;
    const mealPreFail = s.resources.meal;
    const lowFuelRes = dispatchCargoAirlift(s, {
      aircraftId: lifter.id,
      pilotPawnId: pilot.id,
      targetEchoId: echoAlly.id,
      distanceDays: 2,
      outboundCargo: { meal: 15, medicine: 2 },
    });
    check(!lowFuelRes.ok && lowFuelRes.reason === 'insufficient_fuel', 'Low fuel blocks cargo airlift');
    checkEq(s.resources.meal, mealPreFail, 'Failed airlift deducts zero cargo');

    // Positive: Inter-city cargo airlift to Echo colony
    ensureTransportOrbit17(s).aviation.fuelStock = savedFuel;
    const echoMealsBefore = echoAlly.stockpile!.meal;
    const airliftRes = dispatchCargoAirlift(s, {
      aircraftId: lifter.id,
      pilotPawnId: pilot.id,
      targetEchoId: echoAlly.id,
      distanceDays: 2,
      outboundCargo: { meal: 15, medicine: 2 },
      expectedReturnCargo: { silver: 60 },
    });
    check(airliftRes.ok && Boolean(airliftRes.mission), 'Cargo airlift dispatched to Northridge Citadel');
    checkEq(airliftRes.fuelRequired, 28, 'Airlift fuel scales with distanceDays * fuelPerDay');
    checkEq(pilot.awayOnExpeditionId, airliftRes.mission!.id, 'Pilot marked away while in flight');

    advanceWorldDay(s, 2);
    const silverBeforeReturn = s.resources.silver;
    const completedAir = stepAirOperations(s);
    checkEq(completedAir.length, 1, 'Cargo airlift completed on return day');
    checkEq(echoAlly.stockpile!.meal, echoMealsBefore + 15, 'Echo colony stockpile received airlifted meals');
    checkEq(s.resources.silver, silverBeforeReturn + 60, 'Colony received return trade silver');
    checkEq(pilot.awayOnExpeditionId, null, 'Pilot returned to airfield');

    // Emergency Evacuation Flight: seat capacity limit + cold_snap emergency override + medic stabilization
    s.weather = { type: 'cold_snap', endsAt: 1e6 };
    const overCapEvac = dispatchEvacuationFlight(s, {
      aircraftId: lifter.id,
      pilotPawnId: pilot.id,
      destinationLabel: 'Glacier Outpost',
      distanceDays: 1,
      passengerIds: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'],
      emergencyOverride: true,
    });
    check(!overCapEvac.ok && overCapEvac.reason === 'over_passenger_capacity', 'Evacuation enforces aircraft seat capacity');

    // Routine cold_snap evacuation without override fails; with instrument_rated + emergencyOverride succeeds
    const noOverrideEvac = dispatchEvacuationFlight(s, {
      aircraftId: lifter.id,
      pilotPawnId: pilot.id,
      medicPawnId: medic.id,
      destinationLabel: 'Glacier Outpost',
      distanceDays: 1,
      passengerIds: [patient.id],
      emergencyOverride: false,
    });
    check(!noOverrideEvac.ok && noOverrideEvac.reason === 'weather_window_closed', 'Cold snap blocks evacuation without override');

    // Refine extra fuel so evacuation reserve is covered
    refineAviationFuel(s, 3, 'synthetic', engineer.id);
    patient.hp = 42;
    patient.bleeding = 12;
    patient.downed = true;
    const evacRes = dispatchEvacuationFlight(s, {
      aircraftId: lifter.id,
      pilotPawnId: pilot.id,
      medicPawnId: medic.id,
      destinationLabel: 'Glacier Outpost',
      distanceDays: 1,
      passengerIds: [patient.id],
      emergencyOverride: true,
    });
    check(evacRes.ok && Boolean(evacRes.mission) && evacRes.mission!.emergencyOverride, 'Emergency evacuation launched under instrument-rated override');

    advanceWorldDay(s, 1);
    const evacDone = stepAirOperations(s);
    checkEq(evacDone.length, 1, 'Evacuation flight completed');
    checkEq(evacDone[0].evacuatedCount, 1, 'Evacuee counted');
    checkEq(evacDone[0].stabilizedCount, 1, 'Flight medic stabilized wounded evacuee in flight');
    checkEq(patient.bleeding, 0, 'Evacuated patient bleeding stopped');
    check(!patient.downed && patient.hp > 42, 'Evacuated patient stabilized and recovered HP');
  }

  // ==========================================================================
  // 3. RF-092: Staged Orbital Technology Program & Player Launch Authority
  // ==========================================================================
  {
    const s = makeSeededState('OrbitalPad', 17905);
    const lead = s.pawns[0];
    const crewA = s.pawns[1];
    const crewB = s.pawns[2];
    refineAviationFuel(s, 12, 'synthetic', lead.id);

    // Negative: cannot skip directly to static_test or flight_production
    const skipStatic = runOrbitalStaticTest(s, lead.id);
    check(!skipStatic.ok && skipStatic.reason === 'stage_prerequisite_unmet', 'Cannot run static test before prototype');
    const skipProd = completeOrbitalFlightProduction(s, lead.id);
    check(!skipProd.ok && skipProd.reason === 'static_test_not_nominal', 'Cannot run flight production before nominal static test');

    // Stage 1: Prototype
    const p1 = advanceOrbitalPrototype(s, lead.id);
    check(p1.ok && p1.currentStage === 'static_test', 'Stage 1 Prototype completes and advances to static_test');

    // Stage 2: Static Test scrub -> blocks flight production & blocks immediate re-test until repaired
    const scrub = runOrbitalStaticTest(s, lead.id, { forceOutcome: 'aborted_scrub' });
    check(scrub.ok && scrub.testRecord?.outcome === 'aborted_scrub', 'Static test scrub recorded with telemetry');
    checkEq(ensureTransportOrbit17(s).orbital.currentStage, 'static_test', 'Scrubbed test does NOT advance stage');

    const blockedAfterScrub = completeOrbitalFlightProduction(s, lead.id);
    check(!blockedAfterScrub.ok && blockedAfterScrub.reason === 'static_test_not_nominal', 'Scrubbed test blocks flight production');

    const refireBeforeRepair = runOrbitalStaticTest(s, lead.id, { forceOutcome: 'nominal' });
    check(!refireBeforeRepair.ok && refireBeforeRepair.reason === 'stage_prerequisite_unmet', 'Must repair damaged test stand before re-firing');

    const repairStand = repairOrbitalStaticTestStand(s, lead.id);
    check(repairStand.ok, 'Static test stand repaired with real steel & silver');

    const nominalTest = runOrbitalStaticTest(s, lead.id, { forceOutcome: 'nominal' });
    check(nominalTest.ok && nominalTest.testRecord?.outcome === 'nominal', 'Re-test passes nominal');
    checkEq(ensureTransportOrbit17(s).orbital.currentStage, 'flight_production', 'Nominal static test unlocks flight_production');

    // Stage 3: Flight Production
    const p3 = completeOrbitalFlightProduction(s, lead.id);
    check(p3.ok && p3.currentStage === 'crew_training' && p3.clothSpent === 10, 'Stage 3 Flight Production consumes real resources + cloth');

    // Stage 4: Crew Training (rejects wounded/bleeding candidate first)
    crewB.bleeding = 5;
    const badCrew = certifyOrbitalCrew(s, [crewA.id, crewB.id]);
    check(!badCrew.ok && badCrew.rejectedPawnIds.includes(crewB.id), 'Crew training rejects bleeding candidate');

    crewB.bleeding = 0;
    const p4 = certifyOrbitalCrew(s, [crewA.id, crewB.id]);
    check(p4.ok && p4.currentStage === 'player_launch_decision', 'Stage 4 Crew Training advances to player_launch_decision');
    checkEq(ensureTransportOrbit17(s).orbital.launchReadiness, 'awaiting_player_authorization', 'Orbital pad awaits explicit player authorization');

    // Invariant: stepping orbital program NEVER auto-launches!
    const step1 = stepOrbitalProgram(s);
    const step2 = stepOrbitalProgram(s);
    check(!step1.autoLaunched && !step2.autoLaunched, 'stepOrbitalProgram never auto-launches');
    check(!s.shipLaunch.active, 'shipLaunch remains inactive without player decision');
    checkEq(ensureTransportOrbit17(s).orbital.autoLaunchBlockedCount, 2, 'Auto-launch guard counter tracks standby ticks');

    // Negative: unconfirmed launch attempt rejected
    const unconfirmed = authorizeOrbitalLaunch(s, {
      action: 'launch_now',
      authorizedByPlayer: true,
      playerConfirmed: false,
    });
    check(!unconfirmed.ok && unconfirmed.reason === 'player_authority_required', 'Launch requires explicit playerConfirmed=true');

    // Player hold keeps vehicle safely on pad
    const holdRes = authorizeOrbitalLaunch(s, {
      action: 'hold_launch',
      authorizedByPlayer: true,
      playerConfirmed: true,
      reason: 'Waiting for winter trade convoy',
    });
    check(holdRes.ok && !holdRes.launched && holdRes.launchReadiness === 'held_by_player', 'Player can hold orbital launch safely');

    // Weather check during solar flare blocks launch
    s.weather = { type: 'solar_flare', endsAt: 1e6 };
    const flareBlock = authorizeOrbitalLaunch(s, {
      action: 'launch_now',
      authorizedByPlayer: true,
      playerConfirmed: true,
    });
    check(!flareBlock.ok && flareBlock.reason === 'weather_window_closed', 'Solar flare blocks orbital launch');

    // Player authorizes launch in clear weather
    s.weather = { type: 'clear', endsAt: 1e6 };
    const launchRes = authorizeOrbitalLaunch(s, {
      action: 'launch_now',
      authorizedByPlayer: true,
      playerConfirmed: true,
      reason: 'All colonists aboard — liftoff authorized.',
    });
    check(launchRes.ok && launchRes.launched && launchRes.currentStage === 'launched', 'Player-authorized orbital launch succeeds');
    checkEq(launchRes.propellantBurned, 40, 'Launch burns 40 propellant fuel');
    check(s.shipLaunch.active && s.shipLaunch.progress === 100, 'Synced with GameState shipLaunch');

    // Separate colony verifying scrub_and_stay option
    const sStay = makeSeededState('StayForever', 17906);
    refineAviationFuel(sStay, 10, 'synthetic', sStay.pawns[0].id);
    advanceOrbitalPrototype(sStay, sStay.pawns[0].id);
    runOrbitalStaticTest(sStay, sStay.pawns[0].id, { forceOutcome: 'nominal' });
    completeOrbitalFlightProduction(sStay, sStay.pawns[0].id);
    certifyOrbitalCrew(sStay, [sStay.pawns[0].id]);
    const scrubStay = authorizeOrbitalLaunch(sStay, {
      action: 'scrub_and_stay',
      authorizedByPlayer: true,
      playerConfirmed: true,
      reason: 'This valley is home.',
    });
    check(scrubStay.ok && !scrubStay.launched && scrubStay.currentStage === 'scrubbed_stay', 'Player can scrub orbital launch and choose to stay');
    check(!sStay.shipLaunch.active, 'Scrub-and-stay never activates shipLaunch');
  }

  // ==========================================================================
  // 4. RF-022 Site Differentiation & RF-020 Post-First-Light World Access Guard
  // ==========================================================================
  {
    const s = makeSeededState('RiverWatch', 17907, { useFirstLight: true });

    // RF-020: While First Light is active in early stage, world remains curated/gated
    const activeAudit = ensurePostFirstLightWorldAccess(s);
    check(activeAudit.gatedByFirstLight, 'Active early First Light preserves curated world gating');
    checkEq(activeAudit.totalDiscovered, 1, 'Only Signal 404 is discovered during active early First Light');

    // Simulate a scout on first_light_scout + call skipFirstLightStory(s) directly
    s.pawns[0].awayOnExpeditionId = 'first_light_scout';
    skipFirstLightStory(s);
    // Before running guard, skipFirstLightStory alone left standard nodes locked!
    const preGuardCheck = verifyPostFirstLightWorldAccessInvariant(s);
    check(!preGuardCheck.valid, 'Direct skipFirstLightStory leaves standard nodes locked before guard runs');

    // Now run RF-020 Post-First-Light World Access Guard
    const postSkipReport = ensurePostFirstLightWorldAccess(s);
    check(!postSkipReport.gatedByFirstLight, 'Post-skip world is no longer gated by First Light');
    check(postSkipReport.unlockedNodeIds.length >= 4, 'Guard unlocks all standard overworld nodes after skipFirstLightStory');
    check(postSkipReport.invariantPassed, 'Post-First-Light world access invariant passes');
    checkEq(s.pawns[0].awayOnExpeditionId, null, 'No scout left stranded on first_light_scout');
    check(verifyPostFirstLightWorldAccessInvariant(s).valid, 'Invariant verifier confirms clean world access');

    // Also verify skipFirstLightAndUnlockWorld wrapper & aftermath_open completion path
    const s2 = makeSeededState('FirstLightComplete', 17908, { useFirstLight: true });
    s2.firstLight!.stage = 'aftermath_open';
    const completeReport = ensurePostFirstLightWorldAccess(s2);
    check(!completeReport.gatedByFirstLight && completeReport.invariantPassed, 'Completing First Light (aftermath_open) unlocks all standard world nodes');

    const s3 = makeSeededState('FirstLightQuickSkip', 17909, { useFirstLight: true });
    const quickSkipReport = skipFirstLightAndUnlockWorld(s3);
    check(!quickSkipReport.gatedByFirstLight && quickSkipReport.invariantPassed, 'skipFirstLightAndUnlockWorld unlocks world in one call');

    // RF-022: River Wreckage vs Riverside Camp vs Fortified Stronghold Differentiation
    const nodeSetup = ensureDifferentiatedWorldNodes(s);
    check(nodeSetup.archetypes.river_wreckage.includes('river_hull_wreckage'), 'River wreckage classified as river_wreckage');
    check(nodeSetup.archetypes.riverside_camp.includes('river_traveler_camp'), 'Traveler camp classified as riverside_camp');
    check(nodeSetup.archetypes.fortified_stronghold.includes('node_pirate_camp'), 'Pirate camp classified as fortified_stronghold');

    const wreckNode = s.worldNodes!.find((n) => n.id === 'river_hull_wreckage')!;
    const campNode = s.worldNodes!.find((n) => n.id === 'river_traveler_camp')!;
    const fortNode = s.worldNodes!.find((n) => n.id === 'node_pirate_camp')!;
    const wreckProfile = getSiteArchetypeProfile(classifyWorldSiteArchetype(wreckNode));
    const campProfile = getSiteArchetypeProfile(classifyWorldSiteArchetype(campNode));
    const fortProfile = getSiteArchetypeProfile(classifyWorldSiteArchetype(fortNode));

    check(
      wreckProfile.fortificationLevel === 0 &&
        wreckProfile.retaliationRisk === 0 &&
        !wreckProfile.diplomacySensitive,
      'River wreckage has zero fortification, zero retaliation, no diplomacy sensitivity'
    );
    check(
      campProfile.diplomacySensitive &&
        campProfile.fortificationLevel < fortProfile.fortificationLevel &&
        !campProfile.requiresTacticalPrep,
      'Riverside camp is diplomacy-sensitive and lightly defended'
    );
    check(
      fortProfile.requiresTacticalPrep &&
        fortProfile.fortificationLevel >= 4 &&
        fortProfile.retaliationRisk > 0.5,
      'Fortified stronghold requires tactical prep with high fortification & retaliation risk'
    );

    // Unprepared melee solo pawn at fortified stronghold fails tactical prep check
    const soloPawn = s.pawns[0];
    soloPawn.weapon = 'club';
    const unpreparedEval = evaluateSiteEncounter(s, fortNode.id, [soloPawn.id], 'assault');
    check(unpreparedEval.ok && !unpreparedEval.tacticalPrepMet, 'Unprepared melee solo fails stronghold tactical prep');
    check(unpreparedEval.estimatedCasualtyRisk > 0.6, 'Unprepared stronghold assault carries severe casualty risk');

    // Resolve differentiated encounters across all 3 archetypes
    soloPawn.weapon = 'rifle';
    s.pawns[1].weapon = 'rifle';
    s.research.activeTech = 'electricity';
    const rpBefore = s.research.progress.electricity ?? 0;

    const wreckRes = resolveDifferentiatedSiteEncounter(
      s,
      wreckNode.id,
      [soloPawn.id],
      'salvage',
      makeFixedRng([0.1, 0.95, 0.95])
    );
    check(wreckRes.ok && wreckRes.record?.passed && !wreckRes.record.retaliationTriggered, 'River wreckage salvage succeeds with zero retaliation');
    check((wreckRes.record?.techRpGained ?? 0) > 0 && s.research.progress.electricity > rpBefore, 'River wreckage awards orbital/tech RP & steel salvage');

    const unionBefore = s.factions!.find((f) => f.id === 'outlander_union')!.goodwill;
    const campRes = resolveDifferentiatedSiteEncounter(
      s,
      campNode.id,
      [soloPawn.id],
      'parley',
      makeFixedRng([0.1, 0.95, 0.95])
    );
    check(campRes.ok && campRes.record?.passed && (campRes.record.goodwillDelta ?? 0) > 0, 'Riverside camp parley yields supplies & positive goodwill');
    check(
      s.factions!.find((f) => f.id === 'outlander_union')!.goodwill > unionBefore,
      'Outlander goodwill increased from riverside camp parley'
    );

    const riflesBefore = s.weaponStash?.rifle ?? 0;
    const fortRes = resolveDifferentiatedSiteEncounter(
      s,
      fortNode.id,
      [soloPawn.id, s.pawns[1].id],
      'assault',
      makeFixedRng([0.1, 0.95, 0.95])
    );
    check(fortRes.ok && fortRes.record?.passed && fortRes.record.raidPressureReduced, 'Prepared stronghold assault succeeds and reduces raid pressure');
    checkEq(s.weaponStash?.rifle, riflesBefore + 1, 'Stronghold victory captures military Bolt Rifle');
  }

  // ==========================================================================
  // 5. RF-037: Cross-System Causal Story Ledger + Save/Reload Round-Trip
  // ==========================================================================
  {
    const s = makeSeededState('LedgerKeep', 17910);
    const pA = s.pawns[0];
    const pB = s.pawns[1];
    const pC = s.pawns[2];

    // Seed prototype/raid objects to verify auto-ingestion
    s.storyPrototypes = {
      enabled: true,
      seed: 17910,
      bedJacket: {
        eventId: 'bj_101',
        stage: 'resolved',
        explorerId: pA.id,
        explorerName: pA.name,
        placedById: pB.id,
        placedByName: pB.name,
        clothColor: 'ochre',
        bedX: 12,
        bedY: 14,
        occupantId: pC.id,
        occupantName: pC.name,
        decision: 'yield_to_victim',
        createdDay: 1,
        deadlineTime: 200,
      },
      offBeatSignal: {
        eventId: 'obs_202',
        stage: 'resolved',
        source: 'lost_traveler',
        sourceX: 6,
        sourceY: 20,
        recognizedById: pA.id,
        recognizedByName: pA.name,
        scoutId: pB.id,
        createdDay: 1,
        deadlineTime: 300,
        pulseAt: 120,
      },
    };
    s.pendingRaidNegotiation = {
      id: 'raid_303',
      factionId: 'bloodclaw_pirates',
      factionName: 'Bloodclaw Pirates',
      leaderName: 'Vex Ironjaw',
      demandSilver: 75,
      raiderCount: 4,
      tacticHint: 'Demanded silver at the south gate.',
    };

    const ingested = ingestExistingColonyEvidence(s);
    checkEq(ingested.length, 3, 'Ingested bed_loan, river_signal, and tribute_receipt from live colony state');

    const bedEv = ingested.find((e) => e.kind === 'bed_loan')!;
    const riverEv = ingested.find((e) => e.kind === 'river_signal')!;
    const tributeEv = ingested.find((e) => e.kind === 'tribute_receipt')!;

    // Negative: dangling parent evidence ID rejected
    const badParent = recordCausalEvidence(s, {
      kind: 'family_code',
      actorIds: [pA.id],
      parentEvidenceIds: ['nonexistent_ev_999'],
      summary: 'Broken parent link',
    });
    check(!badParent.ok && badParent.reason === 'missing_parent_evidence', 'Dangling parent evidence ID rejected');

    advanceWorldDay(s, 1);

    // Record family_code linked to river_signal & bed_loan
    const famRes = recordCausalEvidence(s, {
      kind: 'family_code',
      actorIds: [pA.id, pC.id],
      parentEvidenceIds: [riverEv.id, bedEv.id],
      codeOrReceipt: 'CADENCE-1-2-PAUSE',
      summary: `${pC.name} matched the ochre bed cloth and the one-beat-late river cadence as the Starbridge family code.`,
    });
    check(famRes.ok && Boolean(famRes.record), 'family_code evidence chained to river_signal and bed_loan');
    const famEv = famRes.record!;

    // Record eyewitness testimony corroborating family_code and tribute_receipt
    const eyeRes = recordCausalEvidence(s, {
      kind: 'eyewitness',
      actorIds: [pB.id],
      parentEvidenceIds: [famEv.id, tributeEv.id],
      summary: `${pB.name} witnessed Vex Ironjaw sign the tribute receipt and confirmed ${pC.name}'s family code.`,
    });
    check(eyeRes.ok && Boolean(eyeRes.record), 'eyewitness evidence chained to family_code and tribute_receipt');
    const eyeEv = eyeRes.record!;

    // Negative: downstream encounter referencing unknown upstream ID rejected
    const badEncounter = recordDownstreamCausalEncounter(s, {
      kind: 'faction_parley',
      title: 'Unverified Claim',
      factionId: 'outlander_union',
      actorIds: [pA.id],
      referencedEvidenceIds: ['ev_fake_123'],
    });
    check(!badEncounter.ok && badEncounter.reason === 'missing_upstream_evidence', 'Downstream encounter rejects unknown upstream IDs');

    // Positive: downstream encounter referencing exact upstream IDs
    const goodwillBefore = s.factions!.find((f) => f.id === 'outlander_union')!.goodwill;
    const encRes = recordDownstreamCausalEncounter(s, {
      kind: 'tribunal_testimony',
      title: 'Riverford Council Parley',
      nodeId: 'river_traveler_camp',
      factionId: 'outlander_union',
      actorIds: [pA.id, pB.id],
      referencedEvidenceIds: [eyeEv.id, bedEv.id, tributeEv.id],
    });
    check(encRes.ok && Boolean(encRes.encounter), 'Downstream causal encounter recorded');
    const enc = encRes.encounter!;
    checkEq(enc.coveredKinds.length, 5, 'Downstream encounter transitively covers all 5 causal evidence kinds');
    check(enc.survivingEyewitnessIds.includes(pB.id), 'Living eyewitness credited in downstream encounter');
    check(enc.leverageScore >= 85, 'Full 5-pillar causal chain yields high diplomatic leverage');
    check(
      s.factions!.find((f) => f.id === 'outlander_union')!.goodwill > goodwillBefore,
      'Causal proof boosts regional faction goodwill'
    );
    check(
      enc.summary.includes(eyeEv.id) && enc.summary.includes(bedEv.id) && enc.summary.includes(tributeEv.id),
      'Downstream encounter summary cites exact upstream evidence IDs'
    );

    const verified = verifyCausalStoryChain(s, enc.id);
    check(verified.valid && !verified.cycleDetected, 'Causal story chain verification passes');
    checkEq(verified.coveredKinds.length, 5, 'Chain verification confirms all 5 evidence kinds');
    check(
      verified.chainIds.includes(bedEv.id) &&
        verified.chainIds.includes(riverEv.id) &&
        verified.chainIds.includes(tributeEv.id) &&
        verified.chainIds.includes(famEv.id) &&
        verified.chainIds.includes(eyeEv.id),
      'Chain verification traces every upstream ID'
    );

    // ========================================================================
    // 6. Save/Reload Serialization Verification (Standalone + Full GameState)
    // ========================================================================
    // Also populate maritime, aviation, and orbital on s before round-trip
    buildCoastalShipyard(s, pA.id);
    buildVessel(s, 'coastal_skiff', pA.id, 'SS Persistence');
    buildAirfield(s, pA.id);
    refineAviationFuel(s, 4, 'biofuel', pA.id);
    trainPilot(s, pB.id, 1);
    advanceOrbitalPrototype(s, pA.id);
    ensurePostFirstLightWorldAccess(s);

    const rawJson = serializeTransportOrbit17State(s);
    const parsedMod = deserializeTransportOrbit17State(rawJson);
    check(parsedMod !== null && parsedMod.version === 1, 'Standalone JSON serialize/deserialize succeeds');
    checkEq(deserializeTransportOrbit17State('not-json'), null, 'Malformed JSON safely returns null');

    // Full GameState storage.ts saveCopy -> loadSaveSlot round-trip
    const reloaded = roundTripSave(s);
    const modAfter = ensureTransportOrbit17(reloaded);
    checkEq(modAfter.maritime.vessels.length, 1, 'Vessel survives full save/reload');
    checkEq(modAfter.maritime.vessels[0].name, 'SS Persistence', 'Vessel name survives save/reload');
    check(modAfter.aviation.airfield !== null, 'Airfield survives save/reload');
    checkEq(modAfter.aviation.pilots[pB.id]?.rating, 'certified', 'Pilot certification survives save/reload');
    checkEq(modAfter.orbital.currentStage, 'static_test', 'Orbital stage survives save/reload');
    check(verifyCausalStoryChain(reloaded, enc.id).valid, 'Causal story chain remains valid after full save/reload');
    check(verifyPostFirstLightWorldAccessInvariant(reloaded).valid, 'Post-First-Light world access remains valid after save/reload');

    // Explicit restoreTransportOrbit17State onto a fresh colony state
    const targetState = makeSeededState('RestoreTarget', 17911);
    check(restoreTransportOrbit17State(targetState, rawJson), 'restoreTransportOrbit17State hydrates cleanly');
    checkEq(ensureTransportOrbit17(targetState).causalLedger.encounters.length, 1, 'Restored ledger preserves encounters');
  }

  return {
    assertions,
    detail:
      'Coastal shipyard/vessels/storm-abort/quarantine (RF-090), staged aircraft/fuel/pilot/weather/airlift/evac (RF-091), 5-stage orbital program with player launch authority (RF-092), river wreckage/camp/stronghold differentiation (RF-022), Post-First-Light world access guard (RF-020), cross-system causal story ledger (RF-037), and full save/reload serialization',
  };
}
