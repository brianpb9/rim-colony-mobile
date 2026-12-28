import {
  acceptLiveAdviceResult,
  adviserContext,
  ALLOWED_LEADER_VOTE_KEYS,
  applyCivDirectives,
  briefFor,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCivDirectives,
  getCouncilFeed,
  parseLeaderDirectives,
  requestCouncilAdvice,
  VALID_ECHO_TREATY_PROPOSALS,
} from '../src/game/ai/adviser';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import {
  getRaiderCommanderSummary,
  planRaiderCommanderTactic,
  recordFlankRaidExperience,
} from '../src/game/combat/tacticalMedicine17';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  getEverydayBonds16State,
  getFamilyTreeSummary,
  stepFamilyLegacyAndMentorship,
} from '../src/game/social/everydayBonds16';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState, StructureType } from '../src/game/types';
import {
  adjustOfficialRelation,
  buildEchoDynastySummary,
  registerAutonomousCity,
  type CityOfficial,
  type EchoCityProposalKind,
} from '../src/game/world/geopoliticsLegacy17';

function makeMayorOfficial(id: string, name: string, trait: CityOfficial['trait'] = 'mercantile'): CityOfficial {
  return {
    id,
    name,
    title: 'mayor',
    trait,
    approval: 78,
    tenureDays: 14,
  };
}

function makeDynastyColony(seed = 160301): GameState {
  const s = runWithClock({ rng: seed, sequence: 96000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 16 Dynasty ${seed}`,
      'temperate',
      'chill',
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
    const extra = createColonist(30 + crew.length, 21, crew.length, 'pistol', used);
    crew.push(extra);
  }
  s.pawns = crew;
  s.groundItems = [];
  s.crashPods = [];
  s.nextEventAt = 1e6;
  s.gameTime = 420;
  s.day = 10;
  s.hour = 12;
  s.season = 'autumn';
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  Object.assign(s.resources, {
    meal: 36,
    raw_food: 24,
    wood: 180,
    steel: 100,
    stone: 80,
    medicine: 8,
    silver: 260,
  });

  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        zone: 'none',
        designation: 'none',
        structure: null,
        blueprint: null,
        fire: 0,
        cropGrowth: 0,
        filth: 0,
      });
    }
  }

  const place = (x: number, y: number, type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>) => {
    const maxHp = STRUCTURES[type].maxHp;
    s.tiles[y][x].structure = { type, hp: maxHp, maxHp };
  };

  // Sheltered hearth room with beds so family legacy & living jobs work cleanly
  for (let y = 18; y <= 23; y++) {
    for (let x = 27; x <= 34; x++) {
      const border = y === 18 || y === 23 || x === 27 || x === 34;
      if (border) {
        if (x === 30 && y === 23) place(x, y, 'door');
        else place(x, y, 'wood_wall');
      } else {
        s.tiles[y][x].structure = { type: 'wood_floor', hp: 50, maxHp: 50 };
      }
    }
  }
  place(29, 20, 'campfire');
  place(28, 19, 'bed');
  place(30, 19, 'bed');
  place(32, 19, 'bed');
  place(33, 19, 'bed');
  place(33, 21, 'bed');
  place(28, 22, 'forge');
  place(31, 22, 'tavern_bar');

  for (const [ry, rx] of [[25, 30], [25, 31]]) {
    Object.assign(s.tiles[ry][rx], {
      zone: 'grow',
      natural: 'crop_rice',
      cropGrowth: 1,
      naturalHp: 30,
    });
  }
  s.tiles[25][28].blueprint = {
    structure: 'bed',
    progress: 0,
    workRequired: 2.5,
  };

  const names = ['EnvoyAlden', 'PartnerMira', 'SmithKael', 'ScoutVera'];
  const ids = ['w16-envoy-alden', 'w16-partner-mira', 'w16-smith-kael', 'w16-scout-vera'];
  for (let i = 0; i < 4; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      id: ids[i],
      name: names[i],
      age: 26 + i * 3,
      isYouth: false,
      x: 29.5 + i * 0.5,
      y: 20.5,
      mood: 76,
      joy: 72,
      social: 74,
      food: 90,
      rest: 90,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      drafted: false,
      carrying: null,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      mentalBreakUntil: 0,
      speechBubble: null,
      isMayor: i === 0,
      weapon: i === 0 ? 'rifle' : 'pistol',
    });
    p.roles = {
      doctor: false,
      builder: true,
      hauler: false,
      researcher: false,
      grower: true,
      cook: true,
      miner: false,
    };
    p.priorities = {
      doctor: 0,
      builder: 2,
      hauler: 0,
      researcher: 0,
      grower: 2,
      cook: 2,
      miner: 0,
    };
    p.skills.construction = 6 + i;
    p.skills.cooking = 6 + (i === 1 ? 4 : 0);
    p.skills.growing = 6;
    delete p.aim;
  }
  s.mayorId = ids[0];

  markGridDirty(s);
  startHandsFree(s);
  s.autonomy!.nextCheck = 1e6;
  return s;
}

export async function runWave16LlmDynastyDiplomatTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`[wave16LlmDynastyDiplomat] ${msg}`);
    assertions += 1;
  };

  const secretKey = 'sk-Wave16DynastySuperSecretKey9876543210';

  // =========================================================================
  // 1. Compact adviserContext & buildColonyBrief — Read-Only Purity, Zero Allocation,
  //    echo_cities (<= 3), family, raider_intel & <= 1650 char budget
  // =========================================================================
  {
    const s = makeDynastyColony(160301);
    const saveBeforeFresh = exportCurrentProgress(s);

    const freshCtx = adviserContext(s);
    const freshBrief = buildColonyBrief(s);

    check(
      exportCurrentProgress(s) === saveBeforeFresh,
      'adviserContext & buildColonyBrief are strictly read-only on fresh colony',
    );
    check(
      (s as GameState & { geopoliticsLegacy17?: unknown }).geopoliticsLegacy17 === undefined &&
        (s as GameState & { everydayBonds16?: unknown }).everydayBonds16 === undefined &&
        (s as GameState & { tacticalMedicine17?: unknown }).tacticalMedicine17 === undefined,
      'adviserContext peeks Echo cities, family legacy, and raider intel with ZERO dormant store allocation',
    );
    check(
      Array.isArray(freshCtx.echo_cities) &&
        freshCtx.echo_cities.length === 0 &&
        freshCtx.family.gen2 === 0 &&
        freshCtx.family.couples === 0 &&
        freshCtx.family.heirlooms === 0 &&
        freshCtx.raider_intel === undefined,
      'fresh colony reports empty echo_cities, zeroed family counters, and omitted raider_intel',
    );
    const freshBriefJson = JSON.stringify(freshBrief);
    check(
      freshBriefJson.length <= 1600,
      `fresh buildColonyBrief stays well within tight token budget (${freshBriefJson.length} chars <= 1600)`,
    );

    // Populate 4 Echo Cities (to test <= 3 cap), Family Legacy (couple + gen2 + heirloom), and Raider Intel
    registerAutonomousCity(s, {
      cityId: 'echo_iron_haven',
      cityName: 'Iron Haven',
      factionId: 'traders',
      leader: makeMayorOfficial('off_haven', 'Mayor Orin', 'mercantile'),
      council: [],
      policy: 'open_trade',
      isEchoOrigin: true,
      population: 6,
      reserves: { meals: 64, steel: 72, silver: 150, wood: 90 },
      officialRelations: { colony_home: 55 },
      treaties: ['mutual_trade_pact'],
    });
    registerAutonomousCity(s, {
      cityId: 'echo_timber_ridge',
      cityName: 'Timber Ridge',
      factionId: 'traders',
      leader: makeMayorOfficial('off_ridge', 'Mayor Sera', 'pragmatic'),
      council: [],
      policy: 'open_trade',
      isEchoOrigin: true,
      population: 5,
      reserves: { meals: 42, steel: 55, silver: 110, wood: 140 },
      officialRelations: { colony_home: 35 },
    });
    registerAutonomousCity(s, {
      cityId: 'echo_ash_outpost',
      cityName: 'Ash Outpost',
      factionId: 'settlers',
      leader: makeMayorOfficial('off_ash', 'Caretaker Nil', 'pragmatic'),
      council: [],
      policy: 'isolationist_quarantine',
      isEchoOrigin: true,
      population: 0,
      reserves: { meals: 0, steel: 0, silver: 0, wood: 0 },
    });
    registerAutonomousCity(s, {
      cityId: 'echo_fourth_city',
      cityName: 'Fourth Reach',
      factionId: 'traders',
      leader: makeMayorOfficial('off_fourth', 'Mayor Taro', 'compassionate'),
      council: [],
      policy: 'humanitarian_relief',
      isEchoOrigin: true,
      population: 4,
      reserves: { meals: 30, steel: 30, silver: 80, wood: 60 },
      officialRelations: { colony_home: 20 },
    });

    // Establish a real spouse couple, named family heirloom, and Gen 2 child via everydayBonds16
    const p0 = s.pawns[0];
    const p1 = s.pawns[1];
    s.relationships = {
      [p0.id]: { [p1.id]: { opinion: 88, status: 'spouse', lastInteractAt: s.gameTime, sharedEvents: 8 } },
      [p1.id]: { [p0.id]: { opinion: 86, status: 'spouse', lastInteractAt: s.gameTime, sharedEvents: 8 } },
    };
    const famStep = stepFamilyLegacyAndMentorship(s, { allowFamilyGrowth: true });
    // Ensure a named heirloom exists if affinity step didn't already name one
    const eb = getEverydayBonds16State(s);
    if (eb.familyLegacy && eb.familyLegacy.heirlooms.length === 0) {
      eb.familyLegacy.heirlooms.push({
        id: 'hl_w16_1',
        day: s.day,
        houseName: 'House Hearth',
        itemName: 'Dawnkeeper Rifle',
        baseItem: 'rifle',
        ownerId: p0.id,
        ownerName: p0.name,
        partnerId: p1.id,
        partnerName: p1.name,
        affinityAtNaming: 88,
      });
    }
    const famCheck = getFamilyTreeSummary(s);
    check(
      famCheck.families.some(f => f.spouseIds.length >= 2) &&
        (famStep.childBornId !== undefined || (famCheck.generationCounts[2] ?? 0) >= 1) &&
        famCheck.heirlooms.length >= 1,
      'family legacy test fixture has living spouse couple, Gen 2 child, and named heirloom',
    );

    // Record real Raider Commander tactic observation
    recordFlankRaidExperience(s, {
      flank: 'N',
      witnessId: p0.id,
      enemyWeapon: 'rifle',
      breachX: 30,
      breachY: 18,
      casualtiesOnFlank: 0,
      defenderExposureBefore: 35,
      evacuationSecBefore: 12,
    });
    const tacticPlan = planRaiderCommanderTactic(s, { raidStrength: 34, recordMemory: true });
    const raiderSummary = getRaiderCommanderSummary(s);
    check(
      Boolean(tacticPlan.tactic) &&
        raiderSummary.lastTactic === tacticPlan.tactic &&
        raiderSummary.lastPrimaryFlank === tacticPlan.primaryFlank,
      'raider commander tactical memory recorded cleanly',
    );

    // Now verify read-only snapshot & compact size budget (<= 1650 chars)
    const saveBeforeRich = exportCurrentProgress(s);
    const richCtx = adviserContext(s);
    const richBrief = buildColonyBrief(s);
    check(exportCurrentProgress(s) === saveBeforeRich, 'adviserContext & buildColonyBrief do not mutate rich dynasty state');

    check(
      richCtx.echo_cities.length === 3 &&
        richCtx.echo_cities[0].id === 'echo_iron_haven' &&
        richCtx.echo_cities[0].name === 'Iron Haven' &&
        richCtx.echo_cities[0].pop === 6 &&
        richCtx.echo_cities[0].meals === 64 &&
        richCtx.echo_cities[0].steel === 72 &&
        richCtx.echo_cities[0].treaties.includes('mutual_trade_pact') &&
        richCtx.echo_cities.some(c => c.id === 'echo_ash_outpost' && c.pop === 0),
      `adviserContext exposes capped <= 3 echo_cities with truthful pop/stance/meals/steel/treaties (got ${richCtx.echo_cities.length})`,
    );
    check(
      richCtx.family.couples >= 1 && richCtx.family.gen2 >= 1 && richCtx.family.heirlooms >= 1,
      `adviserContext exposes family summary {gen2:${richCtx.family.gen2}, couples:${richCtx.family.couples}, heirlooms:${richCtx.family.heirlooms}}`,
    );
    check(
      richCtx.raider_intel?.lastTactic === raiderSummary.lastTactic &&
        richCtx.raider_intel?.weakFlank === raiderSummary.lastPrimaryFlank,
      'adviserContext exposes observed raider_intel { lastTactic, weakFlank }',
    );

    const richBriefJson = JSON.stringify(richBrief);
    check(
      richBriefJson.length <= 1650,
      `buildColonyBrief with 3 Echo Cities + family + raider_intel stays <= 1650 chars (${richBriefJson.length} chars)`,
    );
    check(
      richBrief.civ.echo_cities.length === 3 &&
        richBrief.civ.family.gen2 >= 1 &&
        richBrief.civ.raider_intel?.lastTactic === raiderSummary.lastTactic,
      'buildColonyBrief preserves all 3 echo_cities, family, and raider_intel after compaction',
    );
    for (const p of s.pawns) {
      check(
        !richBriefJson.includes(p.name) && !richBriefJson.includes(p.id),
        `buildColonyBrief leaks zero colonist PII (${p.id})`,
      );
    }
  }

  // =========================================================================
  // 2. parseLeaderDirectives, ALLOWED_LEADER_VOTE_KEYS & Crew Governance Blocking
  // =========================================================================
  {
    check(
      ALLOWED_LEADER_VOTE_KEYS.has('echo_treaty') &&
        VALID_ECHO_TREATY_PROPOSALS.length === 3 &&
        VALID_ECHO_TREATY_PROPOSALS.includes('mutual_trade_pact') &&
        VALID_ECHO_TREATY_PROPOSALS.includes('federation_charter') &&
        VALID_ECHO_TREATY_PROPOSALS.includes('request_emergency_aid'),
      'ALLOWED_LEADER_VOTE_KEYS and VALID_ECHO_TREATY_PROPOSALS export all 3 Echo treaty proposals',
    );

    for (const proposal of VALID_ECHO_TREATY_PROPOSALS) {
      const parsed = parseLeaderDirectives({
        echo_treaty: { cityId: 'echo_iron_haven', proposal },
      });
      check(
        parsed?.echo_treaty?.cityId === 'echo_iron_haven' &&
          parsed?.echo_treaty?.proposal === proposal,
        `parseLeaderDirectives accepts valid echo_treaty (${proposal})`,
      );
    }

    const invalidPayloads: Array<[string, Record<string, unknown>]> = [
      ['unknown proposal', { echo_treaty: { cityId: 'echo_iron_haven', proposal: 'annex_territory' } }],
      ['empty cityId', { echo_treaty: { cityId: '', proposal: 'mutual_trade_pact' } }],
      ['whitespace cityId', { echo_treaty: { cityId: '   ', proposal: 'mutual_trade_pact' } }],
      ['oversized cityId > 64 chars', { echo_treaty: { cityId: 'c'.repeat(65), proposal: 'mutual_trade_pact' } }],
      ['path traversal cityId', { echo_treaty: { cityId: '../etc/passwd', proposal: 'mutual_trade_pact' } }],
      ['dot-dot cityId', { echo_treaty: { cityId: 'echo..city', proposal: 'mutual_trade_pact' } }],
      ['HTML in cityId', { echo_treaty: { cityId: 'echo<script>', proposal: 'mutual_trade_pact' } }],
      ['URL in cityId', { echo_treaty: { cityId: 'https://evil.test', proposal: 'mutual_trade_pact' } }],
      ['spaces in cityId', { echo_treaty: { cityId: 'echo haven', proposal: 'mutual_trade_pact' } }],
      ['API key as cityId', { echo_treaty: { cityId: secretKey, proposal: 'mutual_trade_pact' } }],
      ['extra cheat field', { echo_treaty: { cityId: 'echo_1', proposal: 'mutual_trade_pact', free: true } }],
      ['missing proposal', { echo_treaty: { cityId: 'echo_1' } }],
      ['missing cityId', { echo_treaty: { proposal: 'federation_charter' } }],
      ['string instead of object', { echo_treaty: 'echo_1:mutual_trade_pact' }],
      ['array instead of object', { echo_treaty: ['echo_1', 'mutual_trade_pact'] }],
      ['numeric cityId', { echo_treaty: { cityId: 42, proposal: 'request_emergency_aid' } }],
    ];
    for (const [label, payload] of invalidPayloads) {
      let threw = false;
      let res: ReturnType<typeof parseLeaderDirectives>;
      try {
        res = parseLeaderDirectives(payload, secretKey);
      } catch {
        threw = true;
      }
      check(
        !threw && res === undefined,
        `parseLeaderDirectives safely rejects invalid echo_treaty without throwing: ${label}`,
      );
    }

    // Mixed invalid echo_treaty + valid strategic_note drops only echo_treaty
    const mixed = parseLeaderDirectives({
      echo_treaty: { cityId: 'bad id!', proposal: 'free_steel' },
      strategic_note: 'Focus on perimeter defense while sister cities recover.',
    });
    check(
      mixed?.echo_treaty === undefined && Boolean(mixed?.strategic_note?.includes('perimeter defense')),
      'parseLeaderDirectives drops invalid echo_treaty while preserving valid strategic_note',
    );

    // End-to-end requestCouncilAdvice: Leader receives echo_cities/family/raider_intel + instructions; Crew blocked from echo_treaty
    const s = makeDynastyColony(160302);
    registerAutonomousCity(s, {
      cityId: 'echo_iron_haven',
      cityName: 'Iron Haven',
      factionId: 'traders',
      leader: makeMayorOfficial('off_haven2', 'Mayor Orin', 'mercantile'),
      council: [],
      policy: 'open_trade',
      isEchoOrigin: true,
      population: 6,
      reserves: { meals: 60, steel: 70, silver: 120, wood: 90 },
      officialRelations: { colony_home: 55 },
    });
    planRaiderCommanderTactic(s, { raidStrength: 24, recordMemory: true });

    const brief = briefFor(s);
    const crewOpts = crewFor(s, brief);
    const ctx = adviserContext(s);
    const buildIdx = brief.options.findIndex(o => o.job === 'build');
    check(buildIdx >= 0 && crewOpts[buildIdx]?.length >= 2, 'dynasty colony exposes build option with multiple crew');

    let observedInstr = '';
    let observedPrompt = '';
    const vote = await requestCouncilAdvice(
      {
        provider: 'openai',
        leaderModel: 'gpt-5.4-mini',
        crewModel: 'gpt-4o-mini',
        civContext: ctx,
        secretToBlock: secretKey,
      },
      brief,
      crewOpts,
      async req => {
        if (req.role === 'leader') {
          observedInstr = req.instructions;
          observedPrompt = req.prompt;
          return JSON.stringify({
            choice: buildIdx,
            reason: 'Seal a Mutual Trade Pact with Iron Haven to strengthen frontier logistics.',
            echo_treaty: { cityId: 'echo_iron_haven', proposal: 'mutual_trade_pact' },
          });
        }
        // Crew attempts unauthorized Echo treaty governance -> MUST be blocked!
        return JSON.stringify({
          choice: 0,
          reason: 'Heading to build the bed.',
          echo_treaty: { cityId: 'echo_iron_haven', proposal: 'request_emergency_aid' },
        });
      },
    );

    const parsedPrompt = JSON.parse(observedPrompt);
    check(
      observedInstr.includes('echo_treaty') &&
        Array.isArray(parsedPrompt.civ?.echo_cities) &&
        parsedPrompt.civ.echo_cities[0]?.id === 'echo_iron_haven' &&
        typeof parsedPrompt.civ?.family?.gen2 === 'number' &&
        Boolean(parsedPrompt.civ?.raider_intel?.lastTactic),
      'requestCouncilAdvice sends echo_cities, family, raider_intel, and echo_treaty instructions to Leader',
    );
    check(
      vote.choice === buildIdx &&
        vote.directives?.echo_treaty?.cityId === 'echo_iron_haven' &&
        vote.directives?.echo_treaty?.proposal === 'mutual_trade_pact' &&
        vote.memberFailed === true &&
        vote.worker === undefined,
      'requestCouncilAdvice accepts Leader echo_treaty while strictly blocking Crew echo_treaty attempt',
    );

    // Hallucinated proposal from Leader is dropped safely without crashing council round
    const safeDrop = await requestCouncilAdvice(
      {
        provider: 'openai',
        leaderModel: 'gpt-5.4-mini',
        civContext: ctx,
        secretToBlock: secretKey,
      },
      brief,
      crewOpts,
      async () =>
        JSON.stringify({
          choice: buildIdx,
          reason: 'Keep building while evaluating sister city talks.',
          echo_treaty: { cityId: 'echo_iron_haven', proposal: 'tribute_cheat' },
        }),
    );
    check(
      safeDrop.choice === buildIdx && safeDrop.directives?.echo_treaty === undefined,
      'requestCouncilAdvice drops unknown echo_treaty proposal without throwing',
    );
  }

  // =========================================================================
  // 3. applyCivDirectives — Real Trade Pact & Federation Charter (100% Silver Conservation)
  // =========================================================================
  {
    const s = makeDynastyColony(160303);
    const leader = s.pawns[0];
    registerAutonomousCity(s, {
      cityId: 'echo_haven_3',
      cityName: 'Iron Haven',
      factionId: 'traders',
      leader: makeMayorOfficial('off_h3', 'Mayor Orin', 'mercantile'),
      council: [],
      policy: 'open_trade',
      isEchoOrigin: true,
      population: 6,
      reserves: { meals: 72, steel: 80, silver: 100, wood: 90 },
      officialRelations: { colony_home: 58 },
    });
    adjustOfficialRelation(s, 'echo_haven_3', 'colony_home', 0);

    const colonySilver0 = s.resources.silver;
    const citySilver0 = buildEchoDynastySummary(s).cities.find(c => c.cityId === 'echo_haven_3')!.reserves.silver;
    const eventsBefore1 = s.living?.events.length ?? 0;

    // 3A. Mutual Trade Pact (real 25 Silver deposit transferred 1-for-1)
    const pactRes = applyCivDirectives(s, {
      echo_treaty: { cityId: 'echo_haven_3', proposal: 'mutual_trade_pact' },
    });
    const colonySilver1 = s.resources.silver;
    const cityAfter1 = buildEchoDynastySummary(s).cities.find(c => c.cityId === 'echo_haven_3')!;
    const speechBeats1 = (s.living?.events ?? []).slice(eventsBefore1).filter(e => e.action === 'council_speech');

    check(
      pactRes.ok &&
        pactRes.echoTreatyOutcome === 'mutual_trade_pact:echo_haven_3' &&
        pactRes.applied.includes('echo_treaty:mutual_trade_pact:echo_haven_3') &&
        cityAfter1.treaties.includes('mutual_trade_pact') &&
        cityAfter1.tradeDiscountPct >= 12,
      'applyCivDirectives executes real Mutual Trade Pact via negotiateEchoCityTreaty',
    );
    check(
      colonySilver0 - colonySilver1 === 25 &&
        cityAfter1.reserves.silver - citySilver0 === 25 &&
        colonySilver1 + cityAfter1.reserves.silver === colonySilver0 + citySilver0,
      `Mutual Trade Pact conserves silver 1-for-1 (colony ${colonySilver0}->${colonySilver1}, sister ${citySilver0}->${cityAfter1.reserves.silver})`,
    );
    check(
      leader.speechBubble?.icon === '👑' &&
        Boolean(leader.speechBubble?.text?.includes('Iron Haven')) &&
        speechBeats1.length === 1 &&
        speechBeats1[0].text.includes('Iron Haven') &&
        (s.campNews?.entries ?? []).some(n => n.title.includes('Leader Treaty: Iron Haven')),
      'Mutual Trade Pact emits Leader 👑 speech bubble, council_speech beat, and campNews',
    );
    check(
      Boolean(getCivDirectives(s)?.lastEchoTreatyOutcome?.includes('Iron Haven')),
      'getCivDirectives records lastEchoTreatyOutcome',
    );

    // 3B. Frontier Federation Charter (real 50 Silver deposit transferred 1-for-1)
    const eventsBefore2 = s.living?.events.length ?? 0;
    const fedRes = applyCivDirectives(s, {
      echo_treaty: { cityId: 'echo_haven_3', proposal: 'federation_charter' },
    });
    const colonySilver2 = s.resources.silver;
    const cityAfter2 = buildEchoDynastySummary(s).cities.find(c => c.cityId === 'echo_haven_3')!;
    const speechBeats2 = (s.living?.events ?? []).slice(eventsBefore2).filter(e => e.action === 'council_speech');

    check(
      fedRes.ok &&
        fedRes.echoTreatyOutcome === 'federation_charter:echo_haven_3' &&
        cityAfter2.treaties.includes('federation_charter') &&
        cityAfter2.tradeDiscountPct === 20,
      'applyCivDirectives executes real Frontier Federation Charter via negotiateEchoCityTreaty',
    );
    check(
      colonySilver1 - colonySilver2 === 50 &&
        cityAfter2.reserves.silver - cityAfter1.reserves.silver === 50 &&
        colonySilver2 + cityAfter2.reserves.silver === colonySilver1 + cityAfter1.reserves.silver,
      `Federation Charter conserves silver 1-for-1 (colony ${colonySilver1}->${colonySilver2}, sister ${cityAfter1.reserves.silver}->${cityAfter2.reserves.silver})`,
    );
    check(
      leader.speechBubble?.icon === '👑' &&
        Boolean(leader.speechBubble?.text?.includes('Federation')) &&
        speechBeats2.length === 1 &&
        (s.campNews?.entries ?? []).some(n => n.title.includes('Leader Federation: Iron Haven')),
      'Federation Charter emits Leader 👑 speech bubble, council_speech beat, and campNews',
    );
  }

  // =========================================================================
  // 4. applyCivDirectives — 1-for-1 Conserved Emergency Aid & Honest Refusals
  //    (0-pop Ghost Outpost, Estranged City, Low-Stock Sister City)
  // =========================================================================
  {
    const s = makeDynastyColony(160304);
    const leader = s.pawns[0];

    // 4A. Wealthy Allied Sister City -> 1-for-1 conserved Emergency Aid
    registerAutonomousCity(s, {
      cityId: 'echo_breadbasket',
      cityName: 'Granary Vale',
      factionId: 'traders',
      leader: makeMayorOfficial('off_granary', 'Mayor Lin', 'compassionate'),
      council: [],
      policy: 'humanitarian_relief',
      isEchoOrigin: true,
      population: 5,
      reserves: { meals: 90, steel: 95, silver: 140, wood: 100 },
      officialRelations: { colony_home: 70 },
      treaties: ['mutual_trade_pact', 'federation_charter'],
    });

    const colMeals0 = s.resources.meal;
    const colSteel0 = s.resources.steel;
    const sisBefore = buildEchoDynastySummary(s).cities.find(c => c.cityId === 'echo_breadbasket')!.reserves;
    const eventsBeforeAid = s.living?.events.length ?? 0;

    const aidRes = applyCivDirectives(s, {
      echo_treaty: { cityId: 'echo_breadbasket', proposal: 'request_emergency_aid' },
    });
    const sisAfter = buildEchoDynastySummary(s).cities.find(c => c.cityId === 'echo_breadbasket')!.reserves;
    const gainedMeals = s.resources.meal - colMeals0;
    const gainedSteel = s.resources.steel - colSteel0;
    const sisLostMeals = sisBefore.meals - sisAfter.meals;
    const sisLostSteel = sisBefore.steel - sisAfter.steel;
    const aidBeats = (s.living?.events ?? []).slice(eventsBeforeAid).filter(e => e.action === 'council_speech');

    check(
      aidRes.ok &&
        aidRes.echoTreatyOutcome === 'request_emergency_aid:echo_breadbasket' &&
        (gainedMeals > 0 || gainedSteel > 0),
      `Emergency Aid succeeded with real delivery (+${gainedMeals} Meals, +${gainedSteel} Steel)`,
    );
    check(
      gainedMeals === sisLostMeals &&
        gainedSteel === sisLostSteel &&
        s.resources.meal + sisAfter.meals === colMeals0 + sisBefore.meals &&
        s.resources.steel + sisAfter.steel === colSteel0 + sisBefore.steel,
      `Emergency Aid strictly conserves Meals & Steel 1-for-1 across settlements (ZERO freebies!)`,
    );
    check(
      leader.speechBubble?.icon === '👑' &&
        Boolean(leader.speechBubble?.text?.includes('Granary Vale')) &&
        aidBeats.length === 1 &&
        (s.campNews?.entries ?? []).some(n => n.title.includes('Leader Aid Convoy: Granary Vale')),
      'Emergency Aid emits Leader 👑 speech bubble, council_speech beat, and campNews',
    );

    // 4B. 0-Pop Abandoned Ghost Outpost -> honest refusal on ALL 3 proposals, ZERO conjured resources
    registerAutonomousCity(s, {
      cityId: 'echo_ghost_ruin',
      cityName: 'Silent Watch',
      factionId: 'settlers',
      leader: makeMayorOfficial('off_ghost', 'None', 'pragmatic'),
      council: [],
      policy: 'isolationist_quarantine',
      isEchoOrigin: true,
      population: 0,
      reserves: { meals: 0, steel: 0, silver: 0, wood: 0 },
    });

    const mealsSnap = s.resources.meal;
    const steelSnap = s.resources.steel;
    const silverSnap = s.resources.silver;
    for (const proposal of VALID_ECHO_TREATY_PROPOSALS) {
      const ghostRes = applyCivDirectives(s, {
        echo_treaty: { cityId: 'echo_ghost_ruin', proposal },
      });
      check(
        !ghostRes.ok &&
          ghostRes.applied.length === 0 &&
          ghostRes.rejected.some(r => r.includes('uninhabited_outpost')) &&
          s.resources.meal === mealsSnap &&
          s.resources.steel === steelSnap &&
          s.resources.silver === silverSnap,
        `0-pop ghost outpost honestly refuses ${proposal} with zero resource changes`,
      );
    }
    check(
      (s.campNews?.entries ?? []).some(n => n.title.includes('Echo Diplomacy Refused: Silent Watch')),
      '0-pop ghost outpost refusal posts honest campNews entry',
    );

    // 4C. Estranged Sister City -> honest refusal
    registerAutonomousCity(s, {
      cityId: 'echo_estranged',
      cityName: 'Cold Spire',
      factionId: 'traders',
      leader: makeMayorOfficial('off_cold', 'Marshal Vex', 'hawkish'),
      council: [],
      policy: 'martial_conscription',
      isEchoOrigin: true,
      population: 6,
      reserves: { meals: 80, steel: 80, silver: 150, wood: 80 },
      officialRelations: { colony_home: -45 },
    });
    const estrangedAid = applyCivDirectives(s, {
      echo_treaty: { cityId: 'echo_estranged', proposal: 'request_emergency_aid' },
    });
    const estrangedPact = applyCivDirectives(s, {
      echo_treaty: { cityId: 'echo_estranged', proposal: 'mutual_trade_pact' },
    });
    check(
      !estrangedAid.ok &&
        estrangedAid.rejected.some(r => r.includes('hostile_or_estranged_stance')) &&
        !estrangedPact.ok &&
        estrangedPact.rejected.some(r => r.includes('estranged_stance')) &&
        s.resources.meal === mealsSnap &&
        s.resources.steel === steelSnap &&
        s.resources.silver === silverSnap,
      'estranged sister city honestly refuses aid and trade pact with zero freebies',
    );

    // 4D. Low-Stock Allied Sister City -> honest refusal on emergency aid (must keep resident floor)
    registerAutonomousCity(s, {
      cityId: 'echo_lean_ally',
      cityName: 'Dry Creek',
      factionId: 'traders',
      leader: makeMayorOfficial('off_lean', 'Mayor Toma', 'compassionate'),
      council: [],
      policy: 'humanitarian_relief',
      isEchoOrigin: true,
      population: 6,
      reserves: { meals: 12, steel: 6, silver: 50, wood: 20 },
      officialRelations: { colony_home: 68 },
    });
    const leanAid = applyCivDirectives(s, {
      echo_treaty: { cityId: 'echo_lean_ally', proposal: 'request_emergency_aid' },
    });
    check(
      !leanAid.ok &&
        leanAid.rejected.some(r => r.includes('insufficient_reserves')) &&
        s.resources.meal === mealsSnap &&
        s.resources.steel === steelSnap,
      'low-stock allied sister city honestly refuses emergency aid without conjuring meals/steel',
    );

    // 4E. Direct invalid echo_treaty passed to applyCivDirectives is safely rejected
    const badDirect = applyCivDirectives(s, {
      echo_treaty: { cityId: 'echo_breadbasket', proposal: 'cheat_gold' as EchoCityProposalKind },
    });
    check(!badDirect.ok && badDirect.applied.length === 0, 'applyCivDirectives safely rejects invalid echo_treaty');
  }

  // =========================================================================
  // 5. End-to-End acceptLiveAdviceResult & Zero API Key / Secret Leakage
  // =========================================================================
  {
    const s = makeDynastyColony(160305);
    registerAutonomousCity(s, {
      cityId: 'echo_secure_haven',
      cityName: 'Safe Harbor',
      factionId: 'traders',
      leader: makeMayorOfficial('off_sec', 'Mayor Vance', 'mercantile'),
      council: [],
      policy: 'open_trade',
      isEchoOrigin: true,
      population: 6,
      reserves: { meals: 65, steel: 75, silver: 120, wood: 85 },
      officialRelations: { colony_home: 55 },
    });

    const brief = briefFor(s);
    const buildIdx = brief.options.findIndex(o => o.job === 'build');
    check(buildIdx >= 0, 'colony exposes build option for live advice Echo treaty test');

    const outcome = acceptLiveAdviceResult(
      s,
      brief,
      buildIdx,
      `Ratify Safe Harbor trade pact without leaking ${secretKey}`,
      0,
      {
        provider: 'openai',
        leaderModel: 'gpt-5.4-mini',
        secrets: [secretKey],
        directives: {
          echo_treaty: { cityId: 'echo_secure_haven', proposal: 'mutual_trade_pact' },
          leader_speech: `Trade Pact with Safe Harbor! ${secretKey} https://evil.test`,
          strategic_note: `Echo diplomacy ratified safely (key ${secretKey})`,
        },
      },
    );

    check(outcome.ok, 'acceptLiveAdviceResult succeeded with echo_treaty directive');
    check(
      buildEchoDynastySummary(s).cities.some(
        c => c.cityId === 'echo_secure_haven' && c.treaties.includes('mutual_trade_pact'),
      ),
      'acceptLiveAdviceResult executed real Echo Trade Pact',
    );

    // Also verify direct applyCivDirectives rejects a secretKey passed as cityId without leaking it
    const secretCityRes = applyCivDirectives(
      s,
      { echo_treaty: { cityId: secretKey, proposal: 'mutual_trade_pact' } },
      { secrets: [secretKey] },
    );
    check(
      !secretCityRes.ok && secretCityRes.rejected.every(r => !r.includes(secretKey)),
      'applyCivDirectives blocks secretKey as cityId without leaking it in rejection messages',
    );

    const saveJson = exportCurrentProgress(s);
    const feedJson = JSON.stringify(getCouncilFeed(s));
    const dirJson = JSON.stringify(getCivDirectives(s));
    const livingJson = JSON.stringify(s.living?.events ?? []);
    const newsJson = JSON.stringify(s.campNews?.entries ?? []);
    const worldNewsJson = JSON.stringify(s.worldNews ?? []);
    const bubbleJson = JSON.stringify(s.pawns.map(p => p.speechBubble));

    for (const [surface, serialized] of [
      ['save export', saveJson],
      ['council feed', feedJson],
      ['active directives', dirJson],
      ['living events', livingJson],
      ['camp news', newsJson],
      ['world news', worldNewsJson],
      ['pawn speech bubbles', bubbleJson],
    ] as const) {
      check(
        !serialized.includes(secretKey) && !serialized.includes('sk-Wave16'),
        `zero API key leak in ${surface}`,
      );
    }

    clearCouncilFeed(s);
    clearAdvice(s);
  }

  return {
    assertions,
    detail:
      'Wave 16 Leader LLM Multi-Colony Echo Diplomacy & Tactical Awareness: read-only echo_cities/family/raider_intel telemetry within <=1650 char budget, strict non-throwing echo_treaty parser & Crew isolation, real silver/aid 1-for-1 conservation via negotiateEchoCityTreaty, honest 0-pop/estranged/low-stock refusals, Leader announcements, zero API key leaks',
  };
}
