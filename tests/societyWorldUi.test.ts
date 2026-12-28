import fs from 'node:fs';
import path from 'node:path';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { markGridDirty } from '../src/game/colonyIndex';
import type { GameState } from '../src/game/types';
import { buildCivicDynastyViewModel } from '../src/components/CivicDynastyTab';
import { buildWorldGeopoliticsViewModel } from '../src/components/WorldModal';
import {
  cookWithTrackedBerries,
  discoverStoppedWatch,
  eatSharedProvenanceMeal,
  harvestDeerTrailBerries,
  initRexAttachment,
  observeDeerShelterBush,
  recordOwnerDepartureForRex,
  recordRejectedTraveler,
  recordRexCareAction,
  recordWatchWitnessMemory,
  recordWeatherObservation,
} from '../src/game/story/signatureStories16';
import {
  conferCivicTitle,
  recordTavernDebt,
  resolveBedContention,
  startSariStoryArc,
} from '../src/game/social/everydayBonds16';
import {
  createDelegatedCommitment,
  openPrivateEnterprise,
} from '../src/game/social/civicPolitics16';
import { attachFamilyLedger } from '../src/game/social/familyGenerations';
import {
  recordPermanentScar,
  retireColonist,
} from '../src/game/social/societyLegacy16';
import {
  advanceWorldDay,
  ensureWorldCalendar,
} from '../src/game/world/worldCalendar';
import {
  admitLodgingGuest,
  applyLeadershipTurnover,
  generatePreLandingWorldHistory,
  registerAutonomousCity,
  registerRegionalCorridor,
} from '../src/game/world/geopoliticsLegacy17';
import {
  advanceOrbitalPrototype,
  buildAirfield,
  buildCoastalShipyard,
  buildVessel,
  certifyOrbitalCrew,
  completeOrbitalFlightProduction,
  refineAviationFuel,
  runOrbitalStaticTest,
  startAircraftProject,
  trainPilot,
} from '../src/game/world/transportAndOrbit17';
import { startStayAndProsperPath } from '../src/game/world/settlementEndings';

function buildBaseColony(seed = 184001): GameState {
  const crew = generateStartingCrew('crashlanded', true);
  const state = createInitialGameState(
    'Dawnridge Frontier',
    'temperate',
    'chill',
    'crashlanded',
    crew,
    [],
    true,
    false,
    false,
    false,
    seed
  );
  state.day = 4;
  state.hour = 10;
  state.weather = { type: 'clear', endsAt: 1e6 };
  state.pawns = state.pawns.filter((p) => p.faction === 'colony');
  for (const p of state.pawns) {
    p.dead = false;
    p.downed = false;
    p.hp = p.maxHp;
    p.mood = 76;
    p.food = 85;
    p.rest = 85;
    p.bleeding = 0;
    p.awayOnExpeditionId = undefined;
    p.skills.construction = Math.max(p.skills.construction, 8);
    p.skills.intellectual = Math.max(p.skills.intellectual, 8);
    p.skills.cooking = Math.max(p.skills.cooking, 6);
    p.skills.medical = Math.max(p.skills.medical, 6);
  }
  Object.assign(state.resources, {
    wood: 500,
    steel: 600,
    stone: 350,
    meal: 80,
    raw_food: 120,
    medicine: 30,
    silver: 900,
  });
  state.wardrobe = { version: 1, fiber: 40, cloth: 60, serial: 0, shelf: [] };

  // Ensure a coastal strip exists on rows 2..3 for shipyard testing and clear build area
  for (let y = 2; y <= 4; y++) {
    for (let x = 2; x <= 6; x++) {
      if (state.tiles[y]?.[x]) {
        state.tiles[y][x].terrain = y === 2 ? 'water' : 'grass';
        state.tiles[y][x].natural = 'none';
        state.tiles[y][x].structure = null;
      }
    }
  }
  markGridDirty(state);
  return state;
}

export async function runSocietyWorldUiTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) throw new Error(`societyWorldUi failed: ${label}`);
    assertions++;
  };

  // =========================================================================
  // 1. Fresh Save — buildCivicDynastyViewModel (zero mutation, safe defaults)
  // =========================================================================
  {
    const fresh = buildBaseColony(184001);
    const beforeKeys = {
      civic: (fresh as GameState & { civicSystems14?: unknown }).civicSystems14,
      stories: (fresh as GameState & { signatureStories16?: unknown }).signatureStories16,
      bonds: (fresh as GameState & { everydayBonds16?: unknown }).everydayBonds16,
      politics: (fresh as GameState & { civicPolitics16?: unknown }).civicPolitics16,
      legacy: (fresh as GameState & { societyLegacy16?: unknown }).societyLegacy16,
      family: fresh.campLife?.familyLedger,
    };

    const vm = buildCivicDynastyViewModel(fresh);

    check(vm.colonyName === 'Dawnridge Frontier', 'fresh civic VM preserves colony name');
    check(vm.day === 4, 'fresh civic VM reports day');
    check(vm.settlement.phases.length === 4, 'settlement arc exposes 4 phases (Camp -> Homestead -> Town -> Frontier Power)');
    check(
      vm.settlement.phases.map((p) => p.label).join('|') === 'Camp|Homestead|Town|Frontier Power',
      'settlement phase labels match Camp -> Homestead -> Town -> Frontier Power'
    );
    check(vm.settlement.facilities.length === 5, 'all 5 civic institutions surfaced');
    check(vm.settlement.nextTierRequirements.length > 0, 'fresh settlement exposes honest next-tier requirements');
    check(vm.livingStories.stoppedWatch.status === 'unrecovered', 'stopped watch defaults cleanly when absent');
    check(vm.livingStories.deerBushSoup.namedRecipes.length === 0, 'deer-bush soup defaults cleanly when absent');
    check(vm.livingStories.rejectedTravelers.total === 0, 'rejected travelers defaults cleanly when absent');
    check(vm.livingStories.rexCaregiverBond.active === false, 'rex caregiver bond defaults cleanly when absent');
    check(vm.livingStories.sariHearthArc.active === false, 'sari hearth arc defaults cleanly when absent');
    check(vm.livingStories.bedYieldGratitude.totalYields === 0, 'bed-yield gratitude defaults cleanly when absent');
    check(vm.commitmentsAndEnterprise.commitments.length === 0, 'commitments default cleanly when absent');
    check(vm.commitmentsAndEnterprise.enterprises.length === 0, 'enterprises default cleanly when absent');
    check(vm.generationsAndLegacy.treeNodeCount === 0, 'family tree defaults cleanly when absent');

    // Purity invariant: view-model read must NOT attach uninitialized sub-states onto fresh save
    check(
      (fresh as GameState & { civicSystems14?: unknown }).civicSystems14 === beforeKeys.civic &&
        (fresh as GameState & { signatureStories16?: unknown }).signatureStories16 === beforeKeys.stories &&
        (fresh as GameState & { everydayBonds16?: unknown }).everydayBonds16 === beforeKeys.bonds &&
        (fresh as GameState & { civicPolitics16?: unknown }).civicPolitics16 === beforeKeys.politics &&
        (fresh as GameState & { societyLegacy16?: unknown }).societyLegacy16 === beforeKeys.legacy &&
        fresh.campLife?.familyLedger === beforeKeys.family,
      'buildCivicDynastyViewModel does not mutate uninitialized sub-states on fresh save'
    );
  }

  // =========================================================================
  // 2. Populated Wave 2–4 State — buildCivicDynastyViewModel
  // =========================================================================
  {
    const state = buildBaseColony(184002);
    const humans = state.pawns.filter((p) => !p.isPet);
    const [p1, p2, p3] = humans;
    check(Boolean(p1 && p2 && p3), 'populated civic test has 3 colonists');

    // Stopped Watch (corroborated weather + witness)
    recordWeatherObservation(state, { day: 2, hour: 14, weather: 'rain' });
    discoverStoppedWatch(state, {
      finderId: p1.id,
      stoppedDay: 2,
      stoppedHour: 14,
      foundAt: { x: 10, y: 10 },
      siteA: {
        name: 'Basalt Ridge Wreck',
        x: 12,
        y: 8,
        expectedWeatherAtImpact: 'rain',
        terrainNote: 'Mudslide gulch',
        clueDetail: 'Rain-washed fuselage hull',
      },
      siteB: {
        name: 'Dry Mesa Relay',
        x: 22,
        y: 15,
        expectedWeatherAtImpact: 'clear',
        terrainNote: 'Arid plateau',
        clueDetail: 'Sun-bleached antenna',
      },
    });
    recordWatchWitnessMemory(state, p2.id, 'rain');

    // Deer-Bush Soup provenance + named recipe
    state.tiles[14][14].terrain = 'grass';
    state.tiles[14][14].natural = 'berry_bush';
    state.tiles[14][14].structure = null;
    state.deerShelter = {
      stage: 'found',
      deerId: 'deer_test_1',
      petId: 'pet_rex',
      ownerId: p1.id,
      fireX: 10,
      fireY: 10,
      targetX: 14,
      targetY: 14,
      deadline: state.gameTime + 1000,
    };
    observeDeerShelterBush(state, p1.id, 14, 14);
    const harvested = harvestDeerTrailBerries(state, p1.id, 14, 14, 4);
    check(harvested.ok && harvested.deerTrailOrigin, 'harvested deer-trail berries');
    const cooked = cookWithTrackedBerries(state, p1.id, 'soup', 2);
    check(cooked.ok && Boolean(cooked.batch), 'cooked deer-trail provenance soup');
    if (cooked.batch) {
      eatSharedProvenanceMeal(state, cooked.batch.id, [p1.id, p2.id], 'Cedar Ridge Berry Soup');
    }

    // Rejected Traveler
    recordRejectedTraveler(state, {
      name: 'Maren Drifter',
      trait: 'Kind',
      rejectionReason: 'No spare bunks before winter',
      partialAid: 'bandage_and_directions',
    });

    // Rex Caregiver Bond (use existing pet or add one living pet)
    let petPawn = state.pawns.find((p) => p.faction === 'pet' && !p.dead);
    if (!petPawn) {
      petPawn = {
        ...p1,
        id: 'pet_rex',
        name: 'Rex',
        faction: 'pet',
        isPet: true,
        bondedPetId: p1.id,
        awayOnExpeditionId: undefined,
        dead: false,
        downed: false,
      };
      state.pawns.push(petPawn);
    }
    const rexInit = initRexAttachment(state, {
      petId: petPawn.id,
      originalOwnerId: p1.id,
      initialOwnerBond: 45,
    });
    check(Boolean(rexInit), 'Rex attachment initialized');
    recordOwnerDepartureForRex(state, p1.id);
    for (let i = 0; i < 4; i++) {
      const careRes = recordRexCareAction(state, p2.id, 'tend_paw', { daysAwayElapsed: 3 });
      check(careRes.ok, `Rex care action ${i + 1} succeeded (${careRes.reason})`);
    }

    // Sari Hearth / Tavern Arc + Debt
    const sariRes = startSariStoryArc(state, {
      protagonistId: p2.id,
      teacherId: p1.id,
      learnedTechnique: 'Slow-simmered broth',
    });
    check(sariRes.ok && Boolean(sariRes.arc), 'Sari hearth arc initialized');
    if (sariRes.arc) {
      sariRes.arc.tavernOpen = true;
      sariRes.arc.tavernName = 'Sari Hearth Tavern';
      const debtRes = recordTavernDebt(state, sariRes.arc.id, p3.id, 18, 'Warm stew tab');
      check(debtRes.ok, 'Sari tavern debt recorded');
    }

    // Bed-Yield Gratitude (place exactly 1 free bed)
    for (const row of state.tiles) {
      for (const t of row) {
        if (t.structure?.type === 'bed') t.structure = null;
      }
    }
    state.tiles[10][10].structure = { type: 'bed', hp: 100, maxHp: 100 };
    markGridDirty(state);
    p1.rest = 18;
    p2.rest = 35;
    resolveBedContention(state, p1.id, p2.id);

    // Delegated Commitment & Private Enterprise
    const commRes = createDelegatedCommitment(state, {
      title: 'Reinforce North Clinic Roof',
      kind: 'civic_project',
      proposerId: p1.id,
      ownerId: p2.id,
      backupWorkerId: p3.id,
      resourceBounds: { wood: 20 },
      subTasks: [
        { label: 'Cut beams', workRequired: 10 },
        { label: 'Seal roof planks', workRequired: 10 },
      ],
      deadlineDays: 6,
    });
    check(commRes.ok, 'delegated commitment created');

    const entRes = openPrivateEnterprise(state, {
      proprietorId: p2.id,
      name: 'Hearthlight Tavern',
      kind: 'tavern',
      location: { x: 11, y: 11 },
      startingSilver: 45,
    });
    check(entRes.ok, 'private enterprise opened');

    // Family Tree, Permanent Scar, Retirement & Civic Title
    attachFamilyLedger(state, {
      version: 1,
      serial: 2,
      pregnancies: [],
      children: [],
      tree: {
        [p1.id]: {
          id: p1.id,
          name: p1.name,
          generation: 1,
          bornDay: 1,
          alive: true,
          parentIds: [],
          spouseIds: [p2.id],
          childIds: ['child_gen2'],
          trait: p1.trait,
          inheritedFeatures: [],
          lifeMilestones: ['Founded camp'],
        },
        child_gen2: {
          id: 'child_gen2',
          name: 'Lina Dawnridge',
          generation: 2,
          bornDay: 3,
          alive: true,
          parentIds: [p1.id, p2.id],
          spouseIds: [],
          childIds: [],
          trait: 'Kind',
          inheritedFeatures: ['Warm eyes'],
          careerTitle: 'Apprentice Medic',
          lifeMilestones: ['Born at camp'],
        },
      },
      history: [],
    });
    recordPermanentScar(state, p1.id, {
      bodyPart: 'torso',
      label: 'Frostbite Ridge Scar',
      location: 'cheek',
      originStory: 'Held the eastern breach during a winter raid.',
      severity: 'minor',
    });
    retireColonist(state, p3.id, 'elder_counsel', 'Long frontier service');
    conferCivicTitle(state, {
      kind: 'hearth_warden',
      label: 'Hearth Warden',
      holderId: p2.id,
      crossTownObligations: ['Host seasonal travelers'],
      mentoringDutiesRequired: 2,
      culturalTenet: 'No traveler freezes at our gate',
    });

    const vm = buildCivicDynastyViewModel(state);

    check(vm.livingStories.stoppedWatch.status === 'active', 'stopped watch active in civic VM');
    check(vm.livingStories.stoppedWatch.confidence === 'high', 'stopped watch corroborated confidence is high');
    check(
      vm.livingStories.stoppedWatch.recommendedSiteName === 'Basalt Ridge Wreck',
      'stopped watch surfaces recommended site'
    );
    check(
      vm.livingStories.deerBushSoup.namedRecipes.some((r) => r.name === 'Cedar Ridge Berry Soup'),
      'deer-bush soup surfaces named shared recipe'
    );
    check(vm.livingStories.rejectedTravelers.total === 1, 'rejected traveler surfaced');
    check(
      vm.livingStories.rejectedTravelers.recent[0]?.aidLabel === 'Bandaged & guided',
      'rejected traveler partial aid label surfaced'
    );
    check(vm.livingStories.rexCaregiverBond.active === true, 'rex caregiver bond active');
    check(vm.livingStories.rexCaregiverBond.originalBondPreserved === true, 'rex original bond preserved');
    check(
      vm.livingStories.rexCaregiverBond.secondaryCaregiverName === p2.name,
      'rex secondary caregiver name surfaced'
    );
    check(vm.livingStories.sariHearthArc.active === true, 'sari hearth arc active');
    check(vm.livingStories.sariHearthArc.protagonistName === p2.name, 'sari protagonist surfaced');
    check(vm.livingStories.bedYieldGratitude.totalYields >= 1, 'bed-yield gratitude surfaced');
    check(vm.commitmentsAndEnterprise.activeCount === 1, 'delegated commitment active count surfaced');
    check(
      vm.commitmentsAndEnterprise.commitments[0]?.ownerName === p2.name &&
        vm.commitmentsAndEnterprise.commitments[0]?.backupWorkerName === p3.name,
      'delegated commitment exposes owner and backup worker'
    );
    check(
      vm.commitmentsAndEnterprise.enterprises.some((e) => e.name === 'Hearthlight Tavern'),
      'private enterprise surfaced'
    );
    check(vm.commitmentsAndEnterprise.openDebtSilverTotal >= 18, 'open tavern debt silver surfaced');
    check(vm.generationsAndLegacy.generations === 2, 'multi-generation family tree generation count surfaced');
    check(vm.generationsAndLegacy.treeNodeCount === 2, 'family tree member count surfaced');
    check(
      vm.generationsAndLegacy.permanentMarks.some((m) => m.label === 'Frostbite Ridge Scar'),
      'permanent scar surfaced in generations/legacy view-model'
    );
    check(vm.generationsAndLegacy.retiredColonists.length === 1, 'retired colonist surfaced');
    check(
      vm.generationsAndLegacy.civicTitles.some((t) => t.label === 'Hearth Warden'),
      'civic title surfaced'
    );
  }

  // =========================================================================
  // 3. Legacy / Empty Save Safety — both view-models
  // =========================================================================
  {
    const legacySparse = {
      colonyName: 'Legacy Camp',
      day: 1,
      pawns: [],
      tiles: [],
      width: 0,
      height: 0,
      resources: { wood: 0, steel: 0, stone: 0, raw_food: 0, meal: 0, medicine: 0, silver: 0 },
    } as unknown as GameState;

    const civicLegacyVm = buildCivicDynastyViewModel(legacySparse);
    check(civicLegacyVm.colonyName === 'Legacy Camp', 'legacy sparse save builds civic VM safely');
    check(civicLegacyVm.settlement.currentTier === 'camp', 'legacy sparse save defaults to camp tier');

    const worldLegacyVm = buildWorldGeopoliticsViewModel(legacySparse);
    check(worldLegacyVm.colonyName === 'Legacy Camp', 'legacy sparse save builds world geopolitics VM safely');
    check(worldLegacyVm.calendar.worldDay === 1, 'legacy sparse save defaults worldDay to 1');
    check(worldLegacyVm.endings.branches.length === 3, 'legacy sparse save still renders 3 ending branches');
    check(
      worldLegacyVm.transportAndOrbit.orbital.playerConfirmationRequired === true &&
        worldLegacyVm.transportAndOrbit.orbital.canConfirmLaunch === false,
      'legacy sparse save keeps orbital launch gate locked & manual'
    );
  }

  // =========================================================================
  // 4. Fresh Save — buildWorldGeopoliticsViewModel (zero mutation, safe defaults)
  // =========================================================================
  {
    const fresh = buildBaseColony(184003);
    const vm = buildWorldGeopoliticsViewModel(fresh);

    check(vm.calendar.worldDay === 4 && vm.calendar.localColonyDay === 4, 'fresh world calendar aligns with local day');
    check(vm.preLandingHistory.generated === false, 'fresh save marks pre-landing history as unsurveyed');
    check(vm.seasonalGuests.totalCount === 0, 'fresh save has 0 seasonal guests');
    check(vm.autonomousCities.length === 0, 'fresh save has 0 autonomous cities');
    check(vm.corridors.length === 0, 'fresh save has 0 corridors');
    check(vm.transportAndOrbit.maritime.hasWaterfront === true, 'fresh coastal save detects waterfront readiness');
    check(vm.transportAndOrbit.maritime.shipyardBuilt === false, 'fresh save shipyard not yet built');
    check(vm.transportAndOrbit.aviation.airfieldBuilt === false, 'fresh save airfield not yet built');
    check(vm.transportAndOrbit.orbital.stages.length === 5, 'orbital program exposes all 5 stages');
    check(vm.transportAndOrbit.orbital.playerConfirmationRequired === true, 'orbital launch always requires player confirmation');
    check(vm.transportAndOrbit.orbital.canConfirmLaunch === false, 'fresh orbital launch cannot confirm prematurely');
    check(
      vm.endings.branches.map((b) => b.id).join('|') === 'stay_and_prosper|migrate_frontier|leave_world',
      '3-branch endings preserve exact order: Stay & Prosper, Migrate Frontier, Leave World'
    );

    // Purity invariant
    const raw = fresh as GameState & {
      worldCalendar?: unknown;
      geopoliticsLegacy17?: unknown;
      transportOrbit17?: unknown;
      settlementEndings?: unknown;
    };
    check(
      raw.worldCalendar === undefined &&
        raw.geopoliticsLegacy17 === undefined &&
        raw.transportOrbit17 === undefined &&
        raw.settlementEndings === undefined,
      'buildWorldGeopoliticsViewModel does not mutate uninitialized sub-states on fresh save'
    );
  }

  // =========================================================================
  // 5. Populated Wave 2–4 World State — Geopolitics, Transport/Orbit, Endings
  // =========================================================================
  {
    const state = buildBaseColony(184004);
    const [p1, p2, p3] = state.pawns.filter((p) => !p.isPet);

    // Shared World Calendar & Pre-Landing Regional History
    ensureWorldCalendar(state);
    advanceWorldDay(state, 10);
    generatePreLandingWorldHistory(state, state.mapSeed ?? 184004);

    // Seasonal Guests, Autonomous Cities, Regional Corridors
    admitLodgingGuest(state, {
      name: 'Kaelen Tinker',
      originFactionId: 'guild',
      skill: 'construction',
      skillLevel: 7,
      dailyBedFeeSilver: 4,
      dailyMealFeeSilver: 3,
      seasonLengthDays: 5,
    });
    registerAutonomousCity(state, {
      cityId: 'city_cinderport',
      cityName: 'Cinderport',
      factionId: 'guild',
      leader: {
        id: 'off_mayor_1',
        name: 'Vespera Hale',
        title: 'mayor',
        trait: 'mercantile',
        approval: 74,
        tenureDays: 45,
      },
      council: [],
      policy: 'open_trade',
      prosperity: 78,
      unrest: 18,
    });
    registerRegionalCorridor(state, {
      corridorId: 'cor_north_salt',
      name: 'North Salt Road',
      controllingFactionId: 'outlander',
      safetyScore: 68,
      crimeIndex: 28,
      priceIndexMultiplier: 1.15,
    });
    applyLeadershipTurnover(state, 'cor_north_salt', 'outlander', 'Outlander sheriff council took patrol duties.');

    // Sea & Air Infrastructure
    const yard = buildCoastalShipyard(state, p1.id);
    check(yard.ok, 'coastal shipyard built');
    const ship = buildVessel(state, 'coastal_skiff', p1.id, 'Sea Lark');
    check(ship.ok, 'coastal vessel built');
    const field = buildAirfield(state, p1.id);
    check(field.ok, 'airfield built');
    const fuel = refineAviationFuel(state, 8, 'synthetic', p1.id);
    check(fuel.ok, 'aviation fuel refined');
    const pilot = trainPilot(state, p2.id, 2);
    check(pilot.ok, 'pilot trained');
    const plane = startAircraftProject(state, 'bush_plane', p1.id, 'DRIFT-01');
    check(plane.ok, 'aircraft project started');

    // 5-Stage Orbital Program up to Stage 5 Player Launch Gate (NEVER auto-launching!)
    const s1 = advanceOrbitalPrototype(state, p1.id);
    check(s1.ok, 'orbital stage 1 prototype completed');
    const s2 = runOrbitalStaticTest(state, p1.id, { forceOutcome: 'nominal' });
    check(s2.ok, 'orbital stage 2 static test nominal');
    const s3 = completeOrbitalFlightProduction(state, p1.id);
    check(s3.ok, 'orbital stage 3 flight production completed');
    const s4 = certifyOrbitalCrew(state, [p1.id, p2.id]);
    check(s4.ok, 'orbital stage 4 crew training completed');

    // Make colony ready for Stay & Prosper too (3 colonists, 3 beds, 3 civic structures, >= 12 meals, >= 55 mood)
    state.tiles[10][10].structure = { type: 'bed', hp: 100, maxHp: 100 };
    state.tiles[10][11].structure = { type: 'bed', hp: 100, maxHp: 100 };
    state.tiles[10][12].structure = { type: 'bed', hp: 100, maxHp: 100 };
    state.tiles[11][10].structure = { type: 'stove', hp: 100, maxHp: 100 };
    state.tiles[11][11].structure = { type: 'table', hp: 100, maxHp: 100 };
    state.tiles[11][12].structure = { type: 'research_bench', hp: 100, maxHp: 100 };
    markGridDirty(state);
    const stayStart = startStayAndProsperPath(state);
    check(stayStart.ok, 'Stay & Prosper path started cleanly');

    const vm = buildWorldGeopoliticsViewModel(state);

    check(vm.calendar.worldDay === 14, 'shared world calendar tracks advanced worldDay');
    check(vm.preLandingHistory.generated === true, 'pre-landing regional history surfaced');
    check(vm.preLandingHistory.figures.length > 0, 'pre-landing figures surfaced');
    check(vm.seasonalGuests.stayingCount === 1, 'seasonal lodging guest surfaced');
    check(
      vm.autonomousCities.length === 1 && vm.autonomousCities[0].policyLabel === 'Open Trade',
      'autonomous distant city leader & policy surfaced'
    );
    check(
      vm.corridors.length === 1 && vm.corridors[0].recentUpheavalSummary !== null,
      'regional corridor safety/price/upheaval surfaced'
    );
    check(
      vm.transportAndOrbit.maritime.shipyardBuilt && vm.transportAndOrbit.maritime.vessels.length === 1,
      'shipyard and vessel surfaced'
    );
    check(
      vm.transportAndOrbit.aviation.airfieldBuilt &&
        vm.transportAndOrbit.aviation.pilots.length === 1 &&
        vm.transportAndOrbit.aviation.aircraft.length === 1,
      'airfield, pilot, and aircraft surfaced'
    );
    check(vm.transportAndOrbit.orbital.completedWorkStages === 4, 'all 4 orbital work stages marked complete');
    check(
      vm.transportAndOrbit.orbital.currentStage === 'player_launch_decision' &&
        vm.transportAndOrbit.orbital.awaitingPlayerDecision === true &&
        vm.transportAndOrbit.orbital.playerConfirmationRequired === true &&
        vm.transportAndOrbit.orbital.canConfirmLaunch === true,
      'Stage 5 Player Launch Gate awaits explicit player confirmation (NEVER auto-launches!)'
    );
    check(state.victory === false, 'reading view-model NEVER auto-triggers victory or orbital launch');

    const [stayBranch, migrateBranch, leaveBranch] = vm.endings.branches;
    check(stayBranch.ready === true && stayBranch.active === true && stayBranch.progressPercent === 100, 'Stay & Prosper branch ready and active');
    check(migrateBranch.id === 'migrate_frontier' && migrateBranch.prerequisites.length >= 3, 'Migrate Frontier branch exposes honest prerequisites');
    check(leaveBranch.id === 'leave_world' && leaveBranch.ready === true, 'Leave World branch reports ready at Player Launch Gate');
    check(Boolean(p3), 'third colonist intact');
  }

  // =========================================================================
  // 6. Static UI Audits: English-Only Guard, >=44px Touch Targets & Preservation
  // =========================================================================
  {
    const root = process.cwd();
    const uiFiles = [
      'src/components/CivicDynastyTab.tsx',
      'src/components/SocietyModal.tsx',
      'src/components/WorldModal.tsx',
    ];
    const forbiddenNonEnglishUi =
      /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;
    const touchTargetRegex = /\b(?:min-h-\[(?:4[4-9]|[5-9]\d)px\]|min-h-1[1-4]\b)/g;

    for (const rel of uiFiles) {
      const src = fs.readFileSync(path.join(root, rel), 'utf8');
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      check(!forbiddenNonEnglishUi.test(stripped), `English-only UI guard passes for ${rel}`);
      const touchHits = src.match(touchTargetRegex) ?? [];
      check(touchHits.length > 0, `${rel} enforces >=44px touch targets (found ${touchHits.length})`);
    }

    const societySrc = fs.readFileSync(path.join(root, 'src/components/SocietyModal.tsx'), 'utf8');
    for (const token of ['Households', 'Economy', 'Beliefs', 'Infirmary', 'Briefing', 'CampStories', 'CivicDynastyTab']) {
      check(societySrc.includes(token), `SocietyModal.tsx preserves & wires ${token}`);
    }

    const worldSrc = fs.readFileSync(path.join(root, 'src/components/WorldModal.tsx'), 'utf8');
    for (const token of [
      'Sector Map',
      'Factions & Market',
      'Politics & Edicts',
      'Geopolitics & Legacy',
      'Echo & Time-Lapse',
      'startEchoWorldMigration',
      'authorizeOrbitalLaunch',
      'playerConfirmed: true',
      'Back to Colony',
    ]) {
      check(worldSrc.includes(token), `WorldModal.tsx preserves & wires ${token}`);
    }
  }

  return {
    assertions,
    detail: 'CivicDynastyTab & WorldModal Geopolitics/Legacy view-models verified across fresh, populated, and legacy saves; strict player orbital gate, English-only UI & >=44px touch targets passed',
  };
}

export const runAllTests = runSocietyWorldUiTests;
