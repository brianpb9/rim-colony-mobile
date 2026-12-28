import {
  ALLOWED_LEADER_VOTE_KEYS,
  LEADER_BOOK_TRANSCRIBE_SILVER_COST,
  LEADER_BOOK_TRANSCRIBE_WOOD_COST,
  LEADER_STABILIZE_REGIME_MEAL_COST,
  LEADER_STABILIZE_REGIME_SILVER_COST,
  acceptLiveAdviceResult,
  adviserContext,
  applyCivDirectives,
  attachWave31AdviserState,
  briefFor,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCivDirectives,
  getCouncilFeed,
  parseLeaderDirectives,
  peekWave31AdviserState,
  requestCouncilAdvice,
} from '../src/game/ai/adviser';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import {
  HORSE_TAME_RAW_FOOD_COST,
  TRANSPORT_CATALOG,
  countTamedHorses,
  spawnWildHorses,
} from '../src/game/systems/frontierTransport';
import { createInitialGovernmentState } from '../src/game/systems/governmentCivilWar';
import {
  MAX_COMPANION_PETS,
  PET_ADOPTION_RAW_FOOD_COST,
  adoptCompanionPet,
  createMayorPetsCivState,
} from '../src/game/systems/mayorPetsAndCivDrive';
import {
  createInitialNorlandCourtCombatState,
  type KnowledgeBook,
} from '../src/game/systems/norlandCourtCombat';
import type { GameState, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import { awardFrontierRelic, generateArtisanContract, stepRegionalMarketCycle } from '../src/game/world/livingWorld';

function makeWave31Colony(
  seed = 310401,
  opts?: {
    day?: number;
    withRiver?: boolean;
    withTechs?: boolean;
  },
): GameState {
  const s = runWithClock({ rng: seed, sequence: 112000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 31 Colony ${seed}`,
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
  );

  const crew = s.pawns.filter(p => p.faction === 'colony' && !p.dead).slice(0, 4);
  while (crew.length < 4) {
    const used = new Set(crew.map(p => p.name));
    crew.push(createColonist(30 + crew.length, 21, crew.length, 'rifle', used));
  }
  s.pawns = crew;
  const { x, y } = s.landing!;

  Object.assign(s, {
    day: opts?.day ?? 12,
    hour: 12,
    season: 'spring',
    gameTime: (opts?.day ?? 12) * 120,
    speed: 1,
    groundItems: [],
    crashPods: [],
    projectiles: [],
    nextEventAt: 1e6,
    pendingEvent: null,
    pendingRaidNegotiation: null,
    postRaidProposal: null,
    defense: undefined,
    weather: { type: 'clear', endsAt: 1e6 },
    raidsDefeated: 2,
    batteryCharge: 400,
    alerts: [],
    eventHistory: [],
    campNews: undefined,
  });

  Object.assign(s.resources, {
    wood: 260,
    stone: 160,
    steel: 280,
    raw_food: 48,
    meal: 36,
    medicine: 14,
    silver: 260,
    component: 12,
    chemfuel: 20,
  });

  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        naturalHp: 0,
        cropGrowth: 0,
        crop: undefined,
        cropPlan: undefined,
        zone: 'none',
        zonePolicy: undefined,
        designation: 'none',
        structure: null,
        blueprint: null,
        fire: 0,
        filth: 0,
      });
    }
  }

  if (opts?.withRiver) {
    for (let dx = -6; dx <= 6; dx++) {
      const tile = s.tiles[y + 8]?.[x + dx];
      if (tile) tile.terrain = 'water';
    }
  }

  const place = (dx: number, dy: number, type: Structure['type']) => {
    const hp = STRUCTURES[type].maxHp;
    s.tiles[y + dy][x + dx].structure = { type, hp, maxHp: hp };
  };
  place(0, 0, 'campfire');
  place(2, 1, 'table');
  place(-2, 1, 'research_bench');
  place(-4, 0, 'stove');
  place(-6, 0, 'forge');
  s.tiles[y + 3][x - 1].zone = 'stockpile';
  for (let i = 0; i < 4; i++) {
    s.tiles[y + 3][x + 2 + i].zone = 'grow';
  }
  // Ensure >= 2 safe routine job options (harvest + build) for briefFor(s) / requestCouncilAdvice
  s.tiles[y + 3][x + 2].natural = 'crop_rice';
  s.tiles[y + 3][x + 2].cropGrowth = 1;
  s.tiles[y + 3][x + 2].naturalHp = 30;
  s.tiles[y - 3][x + 3].blueprint = { structure: 'bed', progress: 0, workRequired: 2.5 };

  if (opts?.withTechs) {
    s.research = {
      unlocked: {
        smithing: true,
        stonecutting: true,
        electricity: true,
        starship: true,
      },
      activeTech: null,
      progress: {},
    };
  }

  markGridDirty(s);
  return s;
}

export async function runWave31LiveTransportCourtLlmTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`Wave 31 Track 4 Test FAILED: ${msg}`);
  };

  // ==========================================================================
  // 1. Read-Only Telemetry, Zero Mutation (Suite 108) & <=1600 / <=1650 Brief
  // ==========================================================================
  {
    // 1A. Early Day 3 colony: Wave 31 snapshots omitted, <= 1600 chars, zero mutation
    const early = makeWave31Colony(310401, { day: 3, withRiver: false, withTechs: false });
    const beforeResources = JSON.stringify(early.resources);
    const earlyBrief = buildColonyBrief(early);
    const earlyJson = JSON.stringify(earlyBrief);

    check(
      earlyBrief.civ.frontierTransport === undefined &&
        earlyBrief.civ.norlandCourt === undefined &&
        earlyBrief.civ.regime === undefined &&
        earlyBrief.civ.petsAndDrive === undefined,
      'Early Day 3 colony omits inactive Wave 31 telemetry blocks',
    );
    check(
      earlyJson.length <= 1600,
      `Early Day 3 buildColonyBrief stays strictly <= 1600 chars (${earlyJson.length} chars)`,
    );
    check(
      peekWave31AdviserState(early) === undefined && JSON.stringify(early.resources) === beforeResources,
      'Suite 108: buildColonyBrief performs zero unexecuted state allocation or resource mutation',
    );
    for (const p of early.pawns) {
      check(!earlyJson.includes(p.name), `Zero colonist PII in early brief (${p.name})`);
    }

    // 1B. Rich Wave 31 colony: all 4 read-only telemetry blocks populated, zero PII, zero mutation
    const rich = makeWave31Colony(310402, { day: 18, withRiver: true, withTechs: true });
    const wildHorses = spawnWildHorses(310402, 3);
    wildHorses[0].tamed = true;
    wildHorses[0].tameProgress = 100;

    const norland = createInitialNorlandCourtCombatState();
    const book: KnowledgeBook = {
      id: 'book-metallurgy-1',
      title: 'Treatise of High Smelting',
      doctrineId: 'high_smelting',
      source: 'vault',
      copies: 2,
      masteredByPawnIds: [rich.pawns[0].id],
      studyProgressByPawnId: {},
      acquiredDay: 10,
    };
    norland.books.push(book);
    norland.nobles.push({
      nobleId: 'noble-schemer-1',
      name: 'Lord Vexley SecretName',
      loyalty: 20,
      ambition: 80,
      companionId: null,
      daysWithoutCompanion: 0,
      activeBribeCount: 0,
      bribedTargets: [],
      coupPlotExposed: false,
      lastCoupChallengeDay: 0,
      lastStewardMandateDay: 0,
    });

    const gov = createInitialGovernmentState({
      regime: 'frontier_republic',
      publicLegitimacy: 58,
      dictatorshipDrift: 34,
      rulerPawnId: rich.pawns[0].id,
      rulerName: rich.pawns[0].name,
      lastStepDay: 18,
    });

    const mayorPets = createMayorPetsCivState();
    const adopted = adoptCompanionPet(mayorPets.pets, {
      name: 'BramblePrivatePet',
      species: 'tracker_dog',
      bondedMasterId: rich.pawns[0].id,
      bondedMasterName: rich.pawns[0].name,
      day: 12,
      seed: 310402,
    });
    mayorPets.pets = adopted.pets;

    attachWave31AdviserState(rich, {
      horses: wildHorses,
      norland,
      government: gov,
      mayorPets,
    });

    const richResBefore = JSON.stringify(rich.resources);
    const ctx = adviserContext(rich);
    check(
      ctx.frontierTransport?.tamedHorses === 1 && ctx.frontierTransport?.wildHorses === 2,
      `adviserContext reports frontierTransport accurately (${JSON.stringify(ctx.frontierTransport)})`,
    );
    check(
      ctx.norlandCourt?.books === 2 && ctx.norlandCourt?.schemers === 1,
      `adviserContext reports norlandCourt accurately (${JSON.stringify(ctx.norlandCourt)})`,
    );
    check(
      ctx.regime?.type === 'frontier_republic' &&
        ctx.regime?.legitimacy === 58 &&
        ctx.regime?.drift === 34,
      `adviserContext reports regime accurately (${JSON.stringify(ctx.regime)})`,
    );
    check(
      ctx.petsAndDrive?.pets === 1,
      `adviserContext reports petsAndDrive accurately (${JSON.stringify(ctx.petsAndDrive)})`,
    );
    check(JSON.stringify(rich.resources) === richResBefore, 'Suite 108: adviserContext mutates zero resources');

    const ctxJson = JSON.stringify(ctx);
    check(
      !ctxJson.includes('Lord Vexley') &&
        !ctxJson.includes('BramblePrivatePet') &&
        !ctxJson.includes(wildHorses[0].name),
      'Zero PII / character / pet / horse names leaked into Wave 31 telemetry',
    );

    // 1C. MAX-STRESS brief (3 Echo cities + market + contracts + relic + starship + all 4 Wave 31 blocks) <= 1650 chars
    for (let i = 1; i <= 3; i++) {
      registerAutonomousCity(rich, {
        cityId: `echo_w31_city_${i}`,
        cityName: `Grand Frontier Citadel ${i}`,
        factionId: 'traders',
        leader: {
          id: `off_w31_${i}`,
          name: `Mayor Sol ${i}`,
          title: 'mayor',
          trait: 'mercantile',
          approval: 80,
          tenureDays: 10,
        },
        council: [],
        policy: 'open_trade',
        isEchoOrigin: true,
        population: 14 + i,
        reserves: { meals: 90, steel: 140, wood: 160, silver: 260 },
        officialRelations: { colony_home: 50 },
        treaties: ['mutual_trade_pact'],
      });
    }
    stepRegionalMarketCycle(rich);
    generateArtisanContract(rich, { force: true });
    awardFrontierRelic(rich, 'archon_solar_lens');
    const stressBrief = buildColonyBrief(rich);
    const stressJson = JSON.stringify(stressBrief);
    check(
      stressJson.length <= 1650,
      `MAX-STRESS buildColonyBrief with all 4 Wave 31 blocks stays strictly <= 1650 chars (${stressJson.length} chars)`,
    );
  }

  // ==========================================================================
  // 2. Strict Directive Parsing, Secret Blocking & Suite 149 Crew Isolation
  // ==========================================================================
  {
    const newKeys = [
      'tame_horse',
      'build_transport',
      'commission_innovation',
      'adopt_pet',
      'launch_proactive_initiative',
      'enact_regime_decree',
    ] as const;

    for (const k of newKeys) {
      check(ALLOWED_LEADER_VOTE_KEYS.has(k), `ALLOWED_LEADER_VOTE_KEYS includes ${k}`);
    }

    const secret = 'sk-wave31-secret-token-987654321';
    const parsedValid = parseLeaderDirectives(
      {
        tame_horse: { coat: 'palomino' },
        build_transport: 'river_skiff',
        commission_innovation: { action: 'transcribe_book', bookId: 'book-metallurgy-1' },
        adopt_pet: { species: 'guard_mastiff', name: 'Ironjaw' },
        launch_proactive_initiative: 'proactive_trade',
        enact_regime_decree: { action: 'hold_council', topic: 'civil_order' },
      },
      secret,
    );
    check(
      parsedValid !== undefined &&
        (parsedValid.tame_horse as { coat?: string })?.coat === 'palomino' &&
        parsedValid.build_transport === 'river_skiff' &&
        (parsedValid.commission_innovation as { action?: string })?.action === 'transcribe_book' &&
        (parsedValid.adopt_pet as { species?: string })?.species === 'guard_mastiff' &&
        parsedValid.launch_proactive_initiative === 'proactive_trade' &&
        (parsedValid.enact_regime_decree as { action?: string })?.action === 'hold_council',
      'parseLeaderDirectives parses all 6 Wave 31 directives cleanly',
    );

    // Invalid enums, secret leaks, extra fields safely ignored without throwing
    const parsedBad = parseLeaderDirectives(
      {
        tame_horse: { coat: 'unicorn_invalid', extra: 1 },
        build_transport: 'teleport_freebie',
        commission_innovation: { action: 'transcribe_book', bookId: secret },
        adopt_pet: { species: 'tracker_dog', name: `Dog ${secret}` },
        launch_proactive_initiative: 'nuke_map',
        enact_regime_decree: { action: 'free_resources' },
      },
      secret,
    );
    check(
      parsedBad === undefined,
      'parseLeaderDirectives safely ignores invalid enums, extra keys, and secret-bearing fields without throwing',
    );

    // Suite 149 Crew Isolation + Suite 137 Hybrid LLM Council
    const s = makeWave31Colony(310403, { day: 14, withRiver: true, withTechs: true });
    startHandsFree(s);
    const b = briefFor(s);
    const crewProfiles = crewFor(s, b);
    const validCrewProfiles = crewProfiles.map(row =>
      row.length >= 2
        ? row
        : [
            { skill: 8, priority: 1, rest: 80, food: 80 },
            { skill: 6, priority: 2, rest: 75, food: 75 },
          ],
    );

    for (const key of newKeys) {
      const res = await requestCouncilAdvice(
        {
          provider: 'openai',
          leaderModel: 'gpt-5.4-mini',
          crewModel: 'gpt-4o-mini',
          civContext: adviserContext(s),
          secretToBlock: secret,
        },
        b,
        validCrewProfiles,
        async req => {
          if (req.role === 'leader') {
            return JSON.stringify({
              choice: 0,
              reason: 'Coordinate frontier work.',
              adopt_pet: 'hearth_cat',
            });
          }
          // Crew illegally attempts to emit a Wave 31 Leader directive!
          return JSON.stringify({
            choice: 0,
            reason: 'I will execute a Leader directive.',
            [key]: true,
          });
        },
      );
      check(
        res.memberFailed === true && res.worker === undefined,
        `Suite 149 Crew isolation strictly blocks Crew from emitting ${key}`,
      );
    }

    // Valid Hybrid LLM Council call (Leader emits Wave 31 directives, Crew chooses worker cleanly)
    let capturedLeaderPrompt = '';
    const hybrid = await requestCouncilAdvice(
      {
        provider: 'openai',
        leaderModel: 'gpt-5.4-mini',
        crewModel: 'gpt-4o-mini',
        civContext: adviserContext(s),
        secretToBlock: secret,
      },
      b,
      validCrewProfiles,
      async req => {
        if (req.role === 'leader') {
          capturedLeaderPrompt = req.prompt + req.instructions;
          return JSON.stringify({
            choice: 0,
            reason: 'Expand frontier herd and council order.',
            tame_horse: true,
            enact_regime_decree: 'hold_council',
          });
        }
        return JSON.stringify({
          choice: 1,
          reason: 'Best rested worker for shift.',
          crew_speech: 'Heading out to the yard right now.',
        });
      },
    );
    check(
      hybrid.used === 2 &&
        hybrid.memberFailed !== true &&
        hybrid.worker === 1 &&
        hybrid.directives?.tame_horse === true &&
        hybrid.directives?.enact_regime_decree === 'hold_council' &&
        !capturedLeaderPrompt.includes(secret),
      'Suite 137 Hybrid LLM Council accepts Leader Wave 31 directives + Crew tactical pick with zero secret leaks',
    );
  }

  // ==========================================================================
  // 3. Executable Leader Directives (Real Costs, Zero Freebies, Safety Gates)
  // ==========================================================================
  {
    const s = makeWave31Colony(310404, { day: 15, withRiver: true, withTechs: true });
    startHandsFree(s);

    // 3A. tame_horse: exact real Raw Food debit + zero-freebie rejection when starving
    const rawBeforeTame = s.resources.raw_food;
    const tameOk = applyCivDirectives(s, { tame_horse: true });
    check(
      tameOk.ok &&
        Boolean(tameOk.horseTamed) &&
        s.resources.raw_food === rawBeforeTame - HORSE_TAME_RAW_FOOD_COST,
      `tame_horse debits exact ${HORSE_TAME_RAW_FOOD_COST} Raw Food (before=${rawBeforeTame}, after=${s.resources.raw_food})`,
    );

    const savedRaw = s.resources.raw_food;
    s.resources.raw_food = 1;
    const tameFail = applyCivDirectives(s, { tame_horse: true });
    check(
      !tameFail.horseTamed && tameFail.rejected.length > 0 && s.resources.raw_food === 1,
      'tame_horse rejects cleanly with zero freebies when Raw Food < 4',
    );
    s.resources.raw_food = savedRaw;

    // 3B. build_transport: exact real Wood/Steel debit for river_skiff + horse gate for horse_wagon
    const skiffCost = TRANSPORT_CATALOG.river_skiff.buildCost;
    const woodBeforeBoat = s.resources.wood;
    const steelBeforeBoat = s.resources.steel;
    const boatOk = applyCivDirectives(s, { build_transport: 'river_skiff' });
    check(
      boatOk.ok &&
        Boolean(boatOk.transportBuilt) &&
        s.resources.wood === woodBeforeBoat - (skiffCost.wood ?? 0) &&
        s.resources.steel === steelBeforeBoat - (skiffCost.steel ?? 0) &&
        (peekWave31AdviserState(s)?.fleet.vehicles.length ?? 0) === 1,
      `build_transport('river_skiff') debits real Wood/Steel and adds vehicle to fleet`,
    );

    // horse_wagon requires >= 1 tamed horse (currently 0 tamed since 1 session only partially trained)
    const w31 = peekWave31AdviserState(s)!;
    for (const h of w31.horses) {
      h.tamed = false;
      h.tameProgress = 20;
    }
    const wagonBlocked = applyCivDirectives(s, { build_transport: 'horse_wagon' });
    check(
      !wagonBlocked.transportBuilt && wagonBlocked.rejected.length > 0,
      'build_transport(horse_wagon) rejects cleanly when colony has 0 tamed horses',
    );
    // Now tame a horse and build horse_wagon
    w31.horses[0].tamed = true;
    w31.horses[0].tameProgress = 100;
    check(countTamedHorses(w31.horses) === 1, 'Colony has 1 tamed horse');
    const wagonOk = applyCivDirectives(s, { build_transport: { mode: 'horse_wagon' } });
    check(
      wagonOk.ok && Boolean(wagonOk.transportBuilt) && w31.fleet.vehicles.length === 2,
      'build_transport(horse_wagon) succeeds once tamed horse is available',
    );

    // 3C. commission_innovation: AI Innovation Lab experiment + Knowledge Book transcription
    const expResBefore = { wood: s.resources.wood, steel: s.resources.steel, silver: s.resources.silver };
    const expOk = applyCivDirectives(s, { commission_innovation: 'experiment' });
    const spentAnyExp =
      s.resources.wood < expResBefore.wood ||
      s.resources.steel < expResBefore.steel ||
      s.resources.silver < expResBefore.silver;
    check(
      expOk.ok &&
        Boolean(expOk.innovationCommissioned) &&
        spentAnyExp &&
        w31.norland.activeExperiments.length === 1,
      'commission_innovation(experiment) funds real-cost Innovation Lab experiment',
    );

    // Knowledge Book transcription (12 Wood + 10 Silver)
    w31.norland.books.push({
      id: 'book-ledger-1',
      title: 'Frontier Logistics Codex',
      doctrineId: 'frontier_logistics',
      source: 'caravan',
      copies: 1,
      masteredByPawnIds: [s.pawns[0].id],
      studyProgressByPawnId: {},
      acquiredDay: 14,
    });
    const woodBeforeBook = s.resources.wood;
    const silverBeforeBook = s.resources.silver;
    const bookOk = applyCivDirectives(s, {
      commission_innovation: { action: 'transcribe_book', bookId: 'book-ledger-1' },
    });
    check(
      bookOk.ok &&
        Boolean(bookOk.innovationCommissioned) &&
        s.resources.wood === woodBeforeBook - LEADER_BOOK_TRANSCRIBE_WOOD_COST &&
        s.resources.silver === silverBeforeBook - LEADER_BOOK_TRANSCRIBE_SILVER_COST &&
        w31.norland.books[0].copies === 2,
      `commission_innovation(transcribe_book) debits ${LEADER_BOOK_TRANSCRIBE_WOOD_COST} Wood & ${LEADER_BOOK_TRANSCRIBE_SILVER_COST} Silver and increments copies`,
    );

    // 3D. adopt_pet: all 4 species supported with real Raw Food cost & cap enforcement
    const speciesList = ['tracker_dog', 'hauling_husky', 'guard_mastiff', 'hearth_cat'] as const;
    for (const sp of speciesList) {
      const rfBefore = s.resources.raw_food;
      const petRes = applyCivDirectives(s, { adopt_pet: sp });
      check(
        petRes.ok &&
          Boolean(petRes.petAdopted) &&
          s.resources.raw_food === rfBefore - PET_ADOPTION_RAW_FOOD_COST,
        `adopt_pet(${sp}) debits exact ${PET_ADOPTION_RAW_FOOD_COST} Raw Food`,
      );
    }
    check(w31.mayorPets.pets.length === 4, 'All 4 companion pet species adopted into mayorPets');

    // Fill to MAX_COMPANION_PETS (8) and confirm 9th is rejected
    for (let i = 0; i < MAX_COMPANION_PETS - 4; i++) {
      applyCivDirectives(s, { adopt_pet: 'hearth_cat' });
    }
    const petCapFail = applyCivDirectives(s, { adopt_pet: 'tracker_dog' });
    check(
      !petCapFail.petAdopted && petCapFail.rejected.length > 0,
      `adopt_pet enforces strict cap of ${MAX_COMPANION_PETS} living pets`,
    );

    // 3E. launch_proactive_initiative: real-cost launch + safety gate blocking unsafe raids
    s.resources.steel = 260;
    s.resources.silver = 220;
    s.resources.medicine = 2; // triggers proactive_trade shortage demand
    if (!s.factions || s.factions.length === 0) {
      s.factions = [
        {
          id: 'guild-traders',
          name: 'River Guild',
          kind: 'civil',
          goodwill: 45,
          strength: 40,
          traits: ['mercantile'],
        } as unknown as GameState['factions'][number],
      ];
    } else {
      s.factions[0].goodwill = 45;
      s.factions[0].kind = 'civil';
    }
    const proOk = applyCivDirectives(s, { launch_proactive_initiative: 'auto' });
    check(
      proOk.ok && Boolean(proOk.proactiveLaunched),
      `launch_proactive_initiative('auto') executes safe eligible initiative (${proOk.proactiveLaunched ?? proOk.rejected.join('; ')})`,
    );

    // Safety gate: offensive raid MUST be blocked when colony lacks 4 armed guards / 6 medicine
    const raidBlocked = applyCivDirectives(s, { launch_proactive_initiative: 'proactive_raid' });
    check(
      !raidBlocked.proactiveLaunched && raidBlocked.rejected.length > 0,
      'launch_proactive_initiative(proactive_raid) safely blocks under-equipped suicide raid',
    );

    // 3F. enact_regime_decree: hold_council, stabilize_regime (real cost), emergency_powers & revoke_emergency
    w31.government.publicLegitimacy = 50;
    w31.government.dictatorshipDrift = 40;
    const councilOk = applyCivDirectives(s, {
      enact_regime_decree: { action: 'hold_council', topic: 'civil_order' },
    });
    check(
      councilOk.ok &&
        Boolean(councilOk.regimeDecreeEnacted) &&
        w31.government.publicLegitimacy > 50 &&
        w31.government.dictatorshipDrift < 40,
      `enact_regime_decree(hold_council) raises legitimacy (${w31.government.publicLegitimacy}) & lowers drift (${w31.government.dictatorshipDrift})`,
    );

    const silverBeforeStab = s.resources.silver;
    const mealBeforeStab = s.resources.meal;
    const legBeforeStab = w31.government.publicLegitimacy;
    const stabOk = applyCivDirectives(s, { enact_regime_decree: 'stabilize_regime' });
    check(
      stabOk.ok &&
        Boolean(stabOk.regimeDecreeEnacted) &&
        s.resources.silver === silverBeforeStab - LEADER_STABILIZE_REGIME_SILVER_COST &&
        s.resources.meal === mealBeforeStab - LEADER_STABILIZE_REGIME_MEAL_COST &&
        w31.government.publicLegitimacy > legBeforeStab,
      `enact_regime_decree(stabilize_regime) debits ${LEADER_STABILIZE_REGIME_SILVER_COST} Silver & ${LEADER_STABILIZE_REGIME_MEAL_COST} Meals and boosts legitimacy`,
    );

    const emOn = applyCivDirectives(s, { enact_regime_decree: 'emergency_powers' });
    check(
      emOn.ok && w31.government.emergencyPowersActive === true,
      'enact_regime_decree(emergency_powers) activates emergency powers via stepPoliticalRegime',
    );
    const emOff = applyCivDirectives(s, { enact_regime_decree: 'revoke_emergency' });
    check(
      emOff.ok && w31.government.emergencyPowersActive === false,
      'enact_regime_decree(revoke_emergency) revokes emergency powers via stepPoliticalRegime',
    );

    // Verify getCivDirectives surfaces Wave 31 outcomes
    const view = getCivDirectives(s);
    check(
      Boolean(view?.lastHorseTameOutcome) &&
        Boolean(view?.lastTransportOutcome) &&
        Boolean(view?.lastInnovationOutcome) &&
        Boolean(view?.lastPetOutcome) &&
        Boolean(view?.lastProactiveOutcome) &&
        Boolean(view?.lastRegimeDecreeOutcome),
      'getCivDirectives exposes all 6 Wave 31 directive outcome labels',
    );

    // 3G. End-to-end acceptLiveAdviceResult + zero secret leaks + < 120 KB save budget
    const secret = 'sk-wave31-e2e-secret-55555555';
    const liveBrief = briefFor(s);
    const liveRes = acceptLiveAdviceResult(s, liveBrief, 0, 'Hold civic council to steady frontier order.', 0, {
      provider: 'openai',
      leaderModel: 'gpt-5.4-mini',
      crewModel: 'gpt-4o-mini',
      crewFallback: true,
      directives: { enact_regime_decree: 'hold_council' },
      secrets: [secret],
    });
    check(liveRes.ok, 'acceptLiveAdviceResult executes Wave 31 directive cleanly');

    const feedJson = JSON.stringify(getCouncilFeed(s));
    const saveJson = exportCurrentProgress(s);
    const saveBytes = new TextEncoder().encode(saveJson).length;
    check(!feedJson.includes(secret) && !saveJson.includes(secret), 'Zero secret leaks in feed or save');
    check(saveBytes < 120 * 1024, `Colony save stays strictly < 120 KB (${(saveBytes / 1024).toFixed(1)} KB)`);

    clearAdvice(s);
    clearCouncilFeed(s);
  }

  return {
    passed: true,
    assertions,
    summary:
      'Wave 31 Track 4 Live Transport, Norland Court/Books, Regimes/Civil War, Pets & Proactive Civ Drive in Leader LLM: pure read-only telemetry within <=1600 early / <=1650 max-stress brief budget, zero PII/mutation (Suite 108), strict non-throwing directive parsing & Suite 149 Crew isolation, Hybrid LLM Council (Suite 137), all 6 paid zero-freebie Leader directives (tame_horse, build_transport, commission_innovation, adopt_pet, launch_proactive_initiative, enact_regime_decree), zero secret leaks, and <120 KB save budget',
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave31LiveTransportCourtLlm')) {
  runWave31LiveTransportCourtLlmTests().then(res => {
    console.log(`PASS [wave31LiveTransportCourtLlm]: ${res.assertions} assertions — ${res.summary}`);
  });
}
