import {
  ALLOWED_LEADER_VOTE_KEYS,
  acceptLiveAdviceResult,
  adviserContext,
  applyCivDirectives,
  attachWave31AdviserState,
  attachWave33EmergentState,
  briefFor,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCivDirectives,
  getCouncilFeed,
  parseLeaderDirectives,
  peekWave33EmergentState,
  requestCouncilAdvice,
} from '../src/game/ai/adviser';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import {
  FORBIDDEN_INVENTION_CATALOG,
  ROGUE_SCHISM_PACIFY_COST,
  buildForbiddenInvention,
  createInitialEmergentSandboxState,
  registerExiledLeader,
  stepExiledNemeses,
} from '../src/game/systems/emergentSandboxEvents';
import { spawnWildHorses } from '../src/game/systems/frontierTransport';
import { createInitialGovernmentState } from '../src/game/systems/governmentCivilWar';
import { adoptCompanionPet, createMayorPetsCivState } from '../src/game/systems/mayorPetsAndCivDrive';
import { createInitialNorlandCourtCombatState, type KnowledgeBook } from '../src/game/systems/norlandCourtCombat';
import type { GameState, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import { awardFrontierRelic, generateArtisanContract, stepRegionalMarketCycle } from '../src/game/world/livingWorld';

function makeWave33Colony(
  seed = 330401,
  opts?: {
    day?: number;
    withTechs?: boolean;
    withResearchBench?: boolean;
  },
): GameState {
  const s = runWithClock({ rng: seed, sequence: 133000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 33 Colony ${seed}`,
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
  for (const p of crew) {
    p.weapon = 'rifle';
    p.skills.shooting = Math.max(p.skills.shooting ?? 0, 8);
    p.skills.intellectual = Math.max(p.skills.intellectual ?? 0, 7);
    p.hp = p.maxHp;
    p.joy = 75;
  }
  s.pawns = crew;
  const { x, y } = s.landing!;

  Object.assign(s, {
    day: opts?.day ?? 14,
    hour: 12,
    season: 'spring',
    gameTime: (opts?.day ?? 14) * 120,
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
    silver: 600,
    component: 14,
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

  const place = (dx: number, dy: number, type: Structure['type']) => {
    const hp = STRUCTURES[type].maxHp;
    s.tiles[y + dy][x + dx].structure = { type, hp, maxHp: hp };
  };
  place(0, 0, 'campfire');
  place(2, 1, 'table');
  if (opts?.withResearchBench !== false) {
    place(-2, 1, 'research_bench');
  }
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

export async function runWave33LlmEmergentArmorTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`Wave 33 Track 4 Test FAILED: ${msg}`);
  };

  // ==========================================================================
  // 1. Read-Only Telemetry, Zero Mutation (Suite 108) & <=1600 / <=1650 Brief
  // ==========================================================================
  {
    // 1A. Early Day 3 colony: Wave 33 telemetry omitted, <= 1600 chars, zero mutation
    const early = makeWave33Colony(330401, { day: 3, withTechs: false });
    const beforeResources = JSON.stringify(early.resources);
    const earlyBrief = buildColonyBrief(early);
    const earlyJson = JSON.stringify(earlyBrief);

    check(
      earlyBrief.civ.aiSchismStage === undefined &&
        earlyBrief.civ.forbiddenInventions === undefined &&
        earlyBrief.civ.activeNemesis === undefined &&
        earlyBrief.civ.blackMarketHeat === undefined,
      'Early Day 3 colony omits inactive Wave 33 emergent telemetry fields',
    );
    check(
      earlyJson.length <= 1600,
      `Early Day 3 buildColonyBrief stays strictly <= 1600 chars (${earlyJson.length} chars)`,
    );
    check(
      peekWave33EmergentState(early) === undefined && JSON.stringify(early.resources) === beforeResources,
      'Suite 108: buildColonyBrief performs zero unexecuted Wave 33 state allocation or resource mutation',
    );
    for (const p of early.pawns) {
      check(!earlyJson.includes(p.name), `Zero colonist PII in early brief (${p.name})`);
    }

    // 1B. Rich Wave 33 colony: all 4 read-only telemetry fields populated, zero PII, zero mutation
    const rich = makeWave33Colony(330402, { day: 20, withTechs: true });
    const emergent = createInitialEmergentSandboxState(330402);
    emergent.aiSchism.stage = 'civic_proposal';
    emergent.aiSchism.proposalSpokesperson = 'Unit-7 Chorus SecretSpokes';
    emergent.blackMarket.smugglingHeat = 24;

    const dummyBag = { wood: 200, steel: 200, silver: 200, component: 10 };
    buildForbiddenInvention(emergent, 'self_heating_moss_lantern', dummyBag, 100, 12);
    buildForbiddenInvention(emergent, 'singing_windmill', dummyBag, 100, 14);

    const reg = registerExiledLeader(emergent, {
      id: 'nem-malrik',
      name: 'Exile Malrik PrivateName',
      formerRole: 'Marshal',
      cause: 'coup_ousted',
      exileDay: 2,
      preferredArc: 'vendetta',
    });
    stepExiledNemeses(emergent, reg.returnDay);
    attachWave33EmergentState(rich, emergent);

    const richResBefore = JSON.stringify(rich.resources);
    const ctx = adviserContext(rich);
    check(
      ctx.aiSchismStage === 'civic_proposal',
      `adviserContext reports aiSchismStage accurately (${String(ctx.aiSchismStage)})`,
    );
    check(
      ctx.forbiddenInventions === 2,
      `adviserContext reports forbiddenInventions accurately (${String(ctx.forbiddenInventions)})`,
    );
    check(
      ctx.activeNemesis === 1,
      `adviserContext reports activeNemesis accurately (${String(ctx.activeNemesis)})`,
    );
    check(
      ctx.blackMarketHeat === 24,
      `adviserContext reports blackMarketHeat accurately (${String(ctx.blackMarketHeat)})`,
    );
    check(JSON.stringify(rich.resources) === richResBefore, 'Suite 108: adviserContext mutates zero resources');

    const ctxJson = JSON.stringify(ctx);
    check(
      !ctxJson.includes('Exile Malrik') &&
        !ctxJson.includes('PrivateName') &&
        !ctxJson.includes('SecretSpokes'),
      'Zero nemesis or spokesperson PII leaked into Wave 33 telemetry',
    );

    // 1C. MAX-STRESS brief (3 Echo cities + market + contracts + relic + starship + Wave 31 + all 4 Wave 33 fields) <= 1650 chars
    const wildHorses = spawnWildHorses(330402, 3);
    wildHorses[0].tamed = true;
    wildHorses[0].tameProgress = 100;
    const norland = createInitialNorlandCourtCombatState();
    const book: KnowledgeBook = {
      id: 'book-w33-1',
      title: 'Frontier Compendium',
      doctrineId: 'high_smelting',
      source: 'vault',
      copies: 2,
      masteredByPawnIds: [rich.pawns[0].id],
      studyProgressByPawnId: {},
      acquiredDay: 10,
    };
    norland.books.push(book);
    const gov = createInitialGovernmentState({
      regime: 'frontier_republic',
      publicLegitimacy: 58,
      dictatorshipDrift: 34,
      rulerPawnId: rich.pawns[0].id,
      rulerName: rich.pawns[0].name,
      lastStepDay: 20,
    });
    const mayorPets = createMayorPetsCivState();
    mayorPets.pets = adoptCompanionPet(mayorPets.pets, {
      name: 'BramblePet',
      species: 'tracker_dog',
      bondedMasterId: rich.pawns[0].id,
      bondedMasterName: rich.pawns[0].name,
      day: 12,
      seed: 330402,
    }).pets;
    attachWave31AdviserState(rich, { horses: wildHorses, norland, government: gov, mayorPets });

    for (let i = 1; i <= 3; i++) {
      registerAutonomousCity(rich, {
        cityId: `echo_w33_city_${i}`,
        cityName: `Grand Citadel ${i}`,
        factionId: 'traders',
        leader: {
          id: `off_w33_${i}`,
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
      `MAX-STRESS buildColonyBrief with Wave 31 + all 4 Wave 33 telemetry fields stays strictly <= 1650 chars (${stressJson.length} chars)`,
    );
  }

  // ==========================================================================
  // 2. Strict Directive Parsing, Secret Blocking, Suite 149 & Suite 137
  // ==========================================================================
  {
    const wave33Keys = ['trigger_lab_experiment', 'parley_nemesis', 'mediate_ai_schism'] as const;
    for (const k of wave33Keys) {
      check(ALLOWED_LEADER_VOTE_KEYS.has(k), `ALLOWED_LEADER_VOTE_KEYS includes ${k}`);
    }

    const secret = 'sk-wave33-secret-token-777777777';
    const parsedValid = parseLeaderDirectives(
      {
        trigger_lab_experiment: { inventionId: 'clockwork_scarecrow' },
        parley_nemesis: { action: 'pay_blood_price', nemesisId: 'nem-malrik' },
        mediate_ai_schism: { action: 'accept_cooperative_pact' },
      },
      secret,
    );
    check(
      parsedValid !== undefined &&
        (parsedValid.trigger_lab_experiment as { inventionId?: string })?.inventionId === 'clockwork_scarecrow' &&
        (parsedValid.parley_nemesis as { action?: string; nemesisId?: string })?.action === 'pay_blood_price' &&
        (parsedValid.parley_nemesis as { nemesisId?: string })?.nemesisId === 'nem-malrik' &&
        (parsedValid.mediate_ai_schism as { action?: string })?.action === 'accept_cooperative_pact',
      'parseLeaderDirectives parses all 3 Wave 33 directives cleanly (object forms)',
    );

    const parsedShort = parseLeaderDirectives(
      {
        trigger_lab_experiment: true,
        parley_nemesis: 'defy_in_combat',
        mediate_ai_schism: 'pacify_rogue_schism',
      },
      secret,
    );
    check(
      parsedShort !== undefined &&
        parsedShort.trigger_lab_experiment === true &&
        parsedShort.parley_nemesis === 'defy_in_combat' &&
        parsedShort.mediate_ai_schism === 'pacify_rogue_schism',
      'parseLeaderDirectives parses all 3 Wave 33 directives cleanly (shorthand forms)',
    );

    const parsedBad = parseLeaderDirectives(
      {
        trigger_lab_experiment: { inventionId: 'free_infinite_steel', extra: 1 },
        parley_nemesis: { action: 'pay_blood_price', nemesisId: secret },
        mediate_ai_schism: { action: 'spawn_free_robots', extra: true },
      },
      secret,
    );
    check(
      parsedBad === undefined,
      'parseLeaderDirectives safely ignores invalid enums, extra keys, and secret-bearing fields without throwing',
    );

    // Suite 149 Crew Isolation: Crew MUST be blocked from emitting any Wave 33 Leader directive
    const s = makeWave33Colony(330403, { day: 16, withTechs: true });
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

    for (const key of wave33Keys) {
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
              reason: 'Coordinate colony research and defense.',
              trigger_lab_experiment: true,
            });
          }
          // Crew illegally attempts to emit a Wave 33 Leader directive!
          return JSON.stringify({
            choice: 0,
            reason: 'Attempting unauthorized Leader directive.',
            [key]: true,
          });
        },
      );
      check(
        res.memberFailed === true && res.worker === undefined,
        `Suite 149 Crew isolation strictly blocks Crew from emitting ${key}`,
      );
    }

    // Suite 137 Hybrid LLM Council: Leader emits Wave 33 directives + Crew chooses worker cleanly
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
            reason: 'Fund lab prototype and mediate AI Schism.',
            trigger_lab_experiment: 'self_heating_moss_lantern',
            parley_nemesis: 'pay_blood_price',
            mediate_ai_schism: 'accept_cooperative_pact',
          });
        }
        return JSON.stringify({
          choice: 1,
          reason: 'Best rested colonist for the shift.',
          crew_speech: 'Heading to the workshop right away.',
        });
      },
    );
    check(
      hybrid.used === 2 &&
        hybrid.memberFailed !== true &&
        hybrid.worker === 1 &&
        hybrid.directives?.trigger_lab_experiment === 'self_heating_moss_lantern' &&
        hybrid.directives?.parley_nemesis === 'pay_blood_price' &&
        hybrid.directives?.mediate_ai_schism === 'accept_cooperative_pact' &&
        !capturedLeaderPrompt.includes(secret),
      'Suite 137 Hybrid LLM Council accepts Wave 33 Leader directives + Crew tactical pick with zero secret leaks',
    );
  }

  // ==========================================================================
  // 3. Executable Leader Directives (Real Costs, Zero Freebies, Safety Gates)
  // ==========================================================================
  {
    const s = makeWave33Colony(330404, { day: 18, withTechs: true });
    startHandsFree(s);

    // 3A. trigger_lab_experiment: exact real Steel/Component/Wood debit + zero-freebie rejections
    const lanternCost = FORBIDDEN_INVENTION_CATALOG.self_heating_moss_lantern.cost;
    const steelBeforeLab = s.resources.steel;
    const compBeforeLab = s.resources.component ?? 0;
    const woodBeforeLab = s.resources.wood;

    const labOk = applyCivDirectives(s, { trigger_lab_experiment: 'self_heating_moss_lantern' });
    check(
      labOk.ok &&
        Boolean(labOk.labExperimentTriggered) &&
        s.resources.steel === steelBeforeLab - lanternCost.steel &&
        (s.resources.component ?? 0) === compBeforeLab - lanternCost.component &&
        s.resources.wood === woodBeforeLab - (lanternCost.wood ?? 0) &&
        peekWave33EmergentState(s)?.forbiddenLab.built.length === 1,
      `trigger_lab_experiment debits exact real Steel (${lanternCost.steel}), Comp (${lanternCost.component}), Wood (${lanternCost.wood ?? 0})`,
    );

    // Duplicate build rejected cleanly with zero double-charge
    const steelBeforeDup = s.resources.steel;
    const dupLab = applyCivDirectives(s, { trigger_lab_experiment: 'self_heating_moss_lantern' });
    check(
      !dupLab.labExperimentTriggered && dupLab.rejected.length > 0 && s.resources.steel === steelBeforeDup,
      'trigger_lab_experiment rejects already-built invention with zero resource mutation',
    );

    // Insufficient Steel/Components rejected with zero freebies
    const savedSteel = s.resources.steel;
    const savedComp = s.resources.component;
    s.resources.steel = 5;
    s.resources.component = 0;
    const poorLab = applyCivDirectives(s, { trigger_lab_experiment: 'magnetic_ore_sifter' });
    check(
      !poorLab.labExperimentTriggered &&
        poorLab.rejected.length > 0 &&
        s.resources.steel === 5 &&
        s.resources.component === 0,
      'trigger_lab_experiment rejects cleanly with zero freebies when Steel/Components insufficient',
    );
    s.resources.steel = savedSteel;
    s.resources.component = savedComp;

    // Missing Research Bench rejected cleanly
    const noBenchColony = makeWave33Colony(330405, { day: 18, withTechs: true, withResearchBench: false });
    startHandsFree(noBenchColony);
    const noBenchRes = applyCivDirectives(noBenchColony, { trigger_lab_experiment: true });
    check(
      !noBenchRes.labExperimentTriggered && noBenchRes.rejected.length > 0,
      'trigger_lab_experiment requires a built Research Bench',
    );

    // 3B. parley_nemesis: Silver tribute, redemption, combat defiance, and zero-freebie gates
    const w33 = peekWave33EmergentState(s)!;
    // No active nemesis yet -> rejected cleanly
    const noNem = applyCivDirectives(s, { parley_nemesis: 'pay_blood_price' });
    check(
      !noNem.nemesisParleyed && noNem.rejected.length > 0,
      'parley_nemesis rejects cleanly when no active returning nemesis exists',
    );

    // Register & return a Redemption nemesis
    const nemRedeem = registerExiledLeader(w33, {
      id: 'nem-redeem-1',
      name: 'Warden Kael',
      formerRole: 'Warden',
      cause: 'ideological_banishment',
      exileDay: 2,
      preferredArc: 'redemption',
    });
    stepExiledNemeses(w33, nemRedeem.returnDay);
    const silverBeforeRedeem = s.resources.silver;
    const redeemRes = applyCivDirectives(s, {
      parley_nemesis: { action: 'parley_redemption', nemesisId: 'nem-redeem-1' },
    });
    check(
      redeemRes.ok &&
        Boolean(redeemRes.nemesisParleyed) &&
        s.resources.silver < silverBeforeRedeem &&
        nemRedeem.status === 'reconciled',
      `parley_nemesis(parley_redemption) spends real Silver and reconciles nemesis (status=${nemRedeem.status})`,
    );

    // Register & return a Vendetta nemesis: test insufficient Silver rejection, then pay_blood_price
    const nemVendetta = registerExiledLeader(w33, {
      id: 'nem-vendetta-1',
      name: 'Captain Vex',
      formerRole: 'Captain',
      cause: 'civil_war_defeat',
      exileDay: 3,
      preferredArc: 'vendetta',
    });
    stepExiledNemeses(w33, nemVendetta.returnDay);
    const savedSilver = s.resources.silver;
    s.resources.silver = 10;
    const brokeTribute = applyCivDirectives(s, {
      parley_nemesis: { action: 'pay_blood_price', nemesisId: 'nem-vendetta-1' },
    });
    check(
      !brokeTribute.nemesisParleyed &&
        brokeTribute.rejected.length > 0 &&
        s.resources.silver === 10 &&
        nemVendetta.status === 'returned_active',
      'parley_nemesis(pay_blood_price) rejects cleanly with zero freebies when Silver is insufficient',
    );
    s.resources.silver = savedSilver + 500;
    const tributeCost = nemVendetta.rivalryProfile!.activeBountySilver;
    const silverBeforeTribute = s.resources.silver;
    const paidTribute = applyCivDirectives(s, {
      parley_nemesis: { action: 'pay_blood_price', nemesisId: 'nem-vendetta-1' },
    });
    check(
      paidTribute.ok &&
        Boolean(paidTribute.nemesisParleyed) &&
        s.resources.silver === silverBeforeTribute - tributeCost &&
        nemVendetta.status === 'paid_off',
      `parley_nemesis(pay_blood_price) deducts exact ${tributeCost} Silver and sets status=paid_off`,
    );

    // Register & return a 3rd nemesis for defy_in_combat
    const nemCombat = registerExiledLeader(w33, {
      id: 'nem-combat-1',
      name: 'Raider Drax',
      formerRole: 'Scout',
      cause: 'tribunal_exile',
      exileDay: 4,
      preferredArc: 'vendetta',
    });
    stepExiledNemeses(w33, nemCombat.returnDay);
    // Boost colony defenders so they exceed threatPower honestly
    for (const p of s.pawns) {
      p.skills.shooting = 12;
      p.weapon = 'rifle';
    }
    const defyRes = applyCivDirectives(s, {
      parley_nemesis: { action: 'defy_in_combat', nemesisId: 'nem-combat-1' },
    });
    check(
      defyRes.ok && Boolean(defyRes.nemesisParleyed) && nemCombat.status === 'defeated',
      `parley_nemesis(defy_in_combat) defeats nemesis when colony defender power is sufficient (status=${nemCombat.status})`,
    );

    // 3C. mediate_ai_schism: Cooperative Pact, Rogue Schism suppression, and paid Pacification
    // From dormant -> rejected cleanly
    const dormantRes = applyCivDirectives(s, { mediate_ai_schism: 'accept_cooperative_pact' });
    check(
      !dormantRes.aiSchismMediated && dormantRes.rejected.length > 0,
      'mediate_ai_schism rejects cleanly when AI Schism is dormant',
    );

    // From civic_proposal -> accept_cooperative_pact
    w33.aiSchism.stage = 'civic_proposal';
    w33.aiSchism.proposalSpokesperson = 'Axiom-9';
    const pactRes = applyCivDirectives(s, { mediate_ai_schism: 'accept_cooperative_pact' });
    check(
      pactRes.ok &&
        Boolean(pactRes.aiSchismMediated) &&
        w33.aiSchism.stage === 'neo_machine_cooperative_pact',
      `mediate_ai_schism(accept_cooperative_pact) ratifies Neo-Machine Cooperative Pact (stage=${w33.aiSchism.stage})`,
    );

    // From civic_proposal -> reject_and_suppress -> rogue_machine_schism -> pacify_rogue_schism (real Steel + Comp cost)
    w33.aiSchism.stage = 'civic_proposal';
    const rejectRes = applyCivDirectives(s, { mediate_ai_schism: 'reject_and_suppress' });
    check(
      rejectRes.ok && w33.aiSchism.stage === 'rogue_machine_schism',
      'mediate_ai_schism(reject_and_suppress) transitions to rogue_machine_schism',
    );

    // Insufficient Steel/Comp for pacification -> rejected cleanly
    const savedSteelPac = s.resources.steel;
    s.resources.steel = 10;
    const poorPacify = applyCivDirectives(s, { mediate_ai_schism: 'pacify_rogue_schism' });
    check(
      !poorPacify.aiSchismMediated &&
        poorPacify.rejected.length > 0 &&
        w33.aiSchism.stage === 'rogue_machine_schism' &&
        s.resources.steel === 10,
      'mediate_ai_schism(pacify_rogue_schism) rejects cleanly with zero freebies when Steel < 35',
    );
    s.resources.steel = savedSteelPac;

    const steelBeforePac = s.resources.steel;
    const compBeforePac = s.resources.component ?? 0;
    const pacifyRes = applyCivDirectives(s, { mediate_ai_schism: 'pacify_rogue_schism' });
    check(
      pacifyRes.ok &&
        Boolean(pacifyRes.aiSchismMediated) &&
        w33.aiSchism.stage === 'pacified' &&
        s.resources.steel === steelBeforePac - ROGUE_SCHISM_PACIFY_COST.steel &&
        (s.resources.component ?? 0) === compBeforePac - ROGUE_SCHISM_PACIFY_COST.component,
      `mediate_ai_schism(pacify_rogue_schism) debits exact ${ROGUE_SCHISM_PACIFY_COST.steel} Steel & ${ROGUE_SCHISM_PACIFY_COST.component} Comp and sets stage=pacified`,
    );

    // 3D. Verify getCivDirectives surfaces all 3 Wave 33 outcomes
    const view = getCivDirectives(s);
    check(
      Boolean(view?.lastLabExperimentOutcome) &&
        Boolean(view?.lastNemesisParleyOutcome) &&
        Boolean(view?.lastAiSchismOutcome),
      'getCivDirectives exposes all 3 Wave 33 directive outcome labels',
    );

    // 3E. End-to-end acceptLiveAdviceResult + zero secret leaks + < 120 KB save budget
    const secret = 'sk-wave33-e2e-secret-99999999';
    w33.aiSchism.stage = 'civic_proposal';
    const liveBrief = briefFor(s);
    const liveRes = acceptLiveAdviceResult(
      s,
      liveBrief,
      0,
      'Ratify Neo-Machine Cooperative Pact for frontier research.',
      0,
      {
        provider: 'openai',
        leaderModel: 'gpt-5.4-mini',
        crewModel: 'gpt-4o-mini',
        crewFallback: true,
        directives: { mediate_ai_schism: 'accept_cooperative_pact' },
        secrets: [secret],
      },
    );
    check(
      liveRes.ok && w33.aiSchism.stage === 'neo_machine_cooperative_pact',
      'acceptLiveAdviceResult executes Wave 33 directive cleanly end-to-end',
    );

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
      'Wave 33 Track 4 Leader LLM Emergent Sandbox & Forbidden Lab Directives: compact read-only telemetry (aiSchismStage, forbiddenInventions, activeNemesis, blackMarketHeat) within <=1600 early / <=1650 max-stress brief budget, zero PII/mutation (Suite 108), strict non-throwing directive parsing & Suite 149 Crew isolation, Hybrid LLM Council (Suite 137), all 3 real-cost zero-freebie Leader directives (trigger_lab_experiment, parley_nemesis, mediate_ai_schism), zero secret leaks, and <120 KB save budget',
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave33LlmEmergentArmor')) {
  runWave33LlmEmergentArmorTests().then(res => {
    console.log(`PASS [wave33LlmEmergentArmor]: ${res.assertions} assertions — ${res.summary}`);
  });
}
