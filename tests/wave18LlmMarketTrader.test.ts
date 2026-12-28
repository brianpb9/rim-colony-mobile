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
} from '../src/game/ai/adviser';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState, StructureType } from '../src/game/types';
import { registerAutonomousCity, type CityOfficial } from '../src/game/world/geopoliticsLegacy17';
import {
  generateArtisanContract,
  getOpenArtisanContracts,
  stepRegionalMarketCycle,
} from '../src/game/world/livingWorld';

const RAW_CONTRACT_ID_RE = /\bartisan_d\d+_[a-z0-9_]+\b/i;

function makeMayorOfficial(id: string, name: string): CityOfficial {
  return {
    id,
    name,
    title: 'mayor',
    trait: 'mercantile',
    approval: 76,
    tenureDays: 10,
  };
}

function makeMarketColony(seed = 180201): GameState {
  const s = runWithClock({ rng: seed, sequence: 88000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 18 Market ${seed}`,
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
    crew.push(createColonist(30 + crew.length, 21, crew.length, 'pistol', used));
  }
  s.pawns = crew;
  s.groundItems = [];
  s.crashPods = [];
  s.nextEventAt = 1e6;
  s.gameTime = 460;
  s.day = 10;
  s.hour = 12;
  s.season = 'autumn';
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  Object.assign(s.resources, {
    meal: 36,
    raw_food: 24,
    wood: 180,
    steel: 110,
    stone: 85,
    medicine: 12,
    silver: 220,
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

  const names = ['MayorAlden', 'TraderMira', 'SmithKael', 'ScoutVera'];
  const ids = ['w18-mayor-alden', 'w18-trader-mira', 'w18-smith-kael', 'w18-scout-vera'];
  for (let i = 0; i < 4; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      id: ids[i],
      name: names[i],
      age: 25 + i * 3,
      isYouth: false,
      x: 29.5 + i * 0.5,
      y: 20.5,
      mood: 78,
      joy: 74,
      social: 76,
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

export async function runWave18LlmMarketTraderTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`[wave18LlmMarketTrader] ${msg}`);
    assertions += 1;
  };

  const secretKey = 'sk-Wave18MarketTraderSecretKey9876543210';

  // =========================================================================
  // 1. Read-Only adviserContext & <= 1650 char buildColonyBrief with Market/Contract Telemetry
  // =========================================================================
  {
    const s = makeMarketColony(180201);
    const saveBeforeFresh = exportCurrentProgress(s);

    const freshCtx = adviserContext(s);
    const freshBrief = buildColonyBrief(s);

    check(
      exportCurrentProgress(s) === saveBeforeFresh,
      'adviserContext & buildColonyBrief are strictly read-only on fresh colony',
    );
    check(
      s.regionalMarket === undefined && s.artisanContracts === undefined,
      'adviserContext peeks regional market & contracts with ZERO dormant store allocation',
    );
    check(
      typeof freshCtx.market?.headline === 'string' &&
        freshCtx.market.headline.length >= 6 &&
        Array.isArray(freshCtx.market.hotGoods) &&
        freshCtx.market.hotGoods.length <= 3 &&
        Array.isArray(freshCtx.market.readyContracts) &&
        freshCtx.market.readyContracts.length === 0,
      'fresh colony exposes compact market snapshot with empty readyContracts',
    );
    const freshJson = JSON.stringify(freshBrief);
    check(
      freshJson.length <= 1600,
      `fresh buildColonyBrief stays <= 1600 chars (${freshJson.length} chars)`,
    );

    // Activate regional market shift + 3 ready contracts + 1 unready contract + 3 Echo cities (stress budget!)
    stepRegionalMarketCycle(s, { eventId: 'iron_frontier_shortage' });
    s.productionQueue = { ...(s.productionQueue ?? { cloth: 0, medicine: 0, components: 0 }), tools: 8 };
    s.weaponStash = { ...(s.weaponStash ?? {}), bow: 0 };

    const mealContract = generateArtisanContract(s, {
      factionId: 'starfarer_guild',
      itemKey: 'meal',
      force: true,
    })!;
    const toolsContract = generateArtisanContract(s, {
      factionId: 'outlander_union',
      itemKey: 'tools',
      force: true,
    })!;
    const steelContract = generateArtisanContract(s, {
      factionId: 'starfarer_guild',
      itemKey: 'steel',
      force: true,
    })!;
    const unreadyBowContract = generateArtisanContract(s, {
      factionId: 'outlander_union',
      itemKey: 'bow',
      force: true,
    })!;

    check(
      Boolean(mealContract && toolsContract && steelContract && unreadyBowContract),
      'seeded 3 ready contracts (meal/tools/steel) and 1 unready contract (bow)',
    );

    for (let i = 1; i <= 3; i++) {
      registerAutonomousCity(s, {
        cityId: `echo_trade_city_${i}`,
        cityName: `Trade Haven ${i}`,
        factionId: 'traders',
        leader: makeMayorOfficial(`off_tc_${i}`, `Mayor Orin ${i}`),
        council: [],
        policy: 'open_trade',
        isEchoOrigin: true,
        population: 5,
        reserves: { meals: 60, steel: 70, silver: 120, wood: 80 },
        officialRelations: { colony_home: 50 },
        treaties: ['mutual_trade_pact'],
      });
    }

    const saveBeforeRich = exportCurrentProgress(s);
    const richCtx = adviserContext(s);
    const richBrief = buildColonyBrief(s);

    check(
      exportCurrentProgress(s) === saveBeforeRich,
      'adviserContext & buildColonyBrief do not mutate rich market/contract state',
    );
    check(
      richCtx.market.headline.includes('Iron Frontier Shortage') &&
        richCtx.market.headline.includes('Steel +30%'),
      `adviserContext surfaces live regional market headline ("${richCtx.market.headline}")`,
    );
    check(
      richCtx.market.hotGoods.length >= 1 &&
        richCtx.market.hotGoods.length <= 3 &&
        richCtx.market.hotGoods.some(g => g.startsWith('steel:+30%')),
      `adviserContext surfaces capped <= 3 hotGoods including steel:+30% (${richCtx.market.hotGoods.join(', ')})`,
    );
    check(
      richCtx.market.readyContracts.length === 2 &&
        richCtx.market.readyContracts[0].id === mealContract.id &&
        richCtx.market.readyContracts[0].item === 'meal' &&
        richCtx.market.readyContracts[0].qty === mealContract.quantityRequired &&
        richCtx.market.readyContracts[0].silver === mealContract.silverPayout &&
        richCtx.market.readyContracts[0].trust === mealContract.trustGain &&
        !richCtx.market.readyContracts.some(c => c.id === unreadyBowContract.id),
      'adviserContext caps readyContracts <= 2, sorts highest payout first, and excludes unready contracts',
    );

    const richJson = JSON.stringify(richBrief);
    check(
      richJson.length <= 1650,
      `rich buildColonyBrief with 3 Echo cities + market + readyContracts stays <= 1650 chars (${richJson.length} chars)`,
    );
    check(
      richBrief.civ.market.headline.length >= 6 &&
        richBrief.civ.market.readyContracts.length >= 1,
      'compacted buildColonyBrief preserves market headline and at least 1 ready contract',
    );
    for (const p of s.pawns) {
      check(
        !richJson.includes(p.name) && !richJson.includes(p.id),
        `buildColonyBrief leaks zero colonist PII (${p.id})`,
      );
    }
  }

  // =========================================================================
  // 2. Strict Non-Throwing fulfill_contract Parser, Secret Scrubbing & Crew Isolation
  // =========================================================================
  {
    check(
      ALLOWED_LEADER_VOTE_KEYS.has('fulfill_contract'),
      'ALLOWED_LEADER_VOTE_KEYS permits fulfill_contract for Leader LLM',
    );

    const validParsed = parseLeaderDirectives({
      fulfill_contract: 'artisan_d10_starfarer_guild_meal_1',
    });
    check(
      validParsed?.fulfill_contract === 'artisan_d10_starfarer_guild_meal_1',
      'parseLeaderDirectives accepts valid Artisan contract ID',
    );

    const invalidPayloads: Array<[string, Record<string, unknown>]> = [
      ['empty string', { fulfill_contract: '' }],
      ['whitespace only', { fulfill_contract: '   ' }],
      ['oversized > 64 chars', { fulfill_contract: 'c'.repeat(65) }],
      ['path traversal slash', { fulfill_contract: '../etc/passwd' }],
      ['dot-dot sequence', { fulfill_contract: 'artisan..1' }],
      ['HTML injection', { fulfill_contract: 'artisan<script>' }],
      ['URL injection', { fulfill_contract: 'https://evil.test/contract' }],
      ['spaces inside ID', { fulfill_contract: 'artisan contract 1' }],
      ['control character', { fulfill_contract: 'artisan_1\nmalicious' }],
      ['API key secret', { fulfill_contract: secretKey }],
      ['OpenAI key pattern', { fulfill_contract: 'sk-proj-LeakedSecretToken123456' }],
      ['Gemini key pattern', { fulfill_contract: 'AIzaSyFakeSecretKey1234567890' }],
      ['number payload', { fulfill_contract: 42 }],
      ['boolean payload', { fulfill_contract: true }],
      ['object payload', { fulfill_contract: { id: 'artisan_1', free: true } }],
      ['array payload', { fulfill_contract: ['artisan_1'] }],
    ];
    for (const [label, payload] of invalidPayloads) {
      let threw = false;
      let parsed: ReturnType<typeof parseLeaderDirectives>;
      try {
        parsed = parseLeaderDirectives(payload, secretKey);
      } catch {
        threw = true;
      }
      check(
        !threw && parsed === undefined,
        `parseLeaderDirectives safely rejects malformed fulfill_contract without throwing: ${label}`,
      );
    }

    const mixed = parseLeaderDirectives(
      {
        fulfill_contract: '../bad_contract',
        strategic_note: 'Prioritize workshop forge output during the steel boom.',
      },
      secretKey,
    );
    check(
      mixed?.fulfill_contract === undefined &&
        Boolean(mixed?.strategic_note?.includes('steel boom')),
      'parseLeaderDirectives drops invalid fulfill_contract while preserving valid strategic_note',
    );

    // End-to-end requestCouncilAdvice: Leader gets market telemetry + fulfill_contract guidance; Crew blocked from fulfill_contract
    const s = makeMarketColony(180202);
    stepRegionalMarketCycle(s, { eventId: 'outbreak_medicine_surge' });
    const medContract = generateArtisanContract(s, {
      factionId: 'starfarer_guild',
      itemKey: 'medicine',
      force: true,
    })!;

    const brief = briefFor(s);
    const crewOpts = crewFor(s, brief);
    const ctx = adviserContext(s);
    // Inject a hostile secret into a cloned ctx to prove sanitizeCivContextForPrompt blocks it from prompts!
    const poisonedCtx = structuredClone(ctx);
    poisonedCtx.market.headline = `Boom ${secretKey}`;
    poisonedCtx.market.hotGoods.push(secretKey);
    poisonedCtx.market.readyContracts.push({
      id: secretKey,
      item: 'meal',
      qty: 6,
      silver: 64,
      trust: 7,
    });

    const buildIdx = brief.options.findIndex(o => o.job === 'build');
    check(buildIdx >= 0 && crewOpts[buildIdx]?.length >= 2, 'market colony exposes build option with multiple crew');

    let observedLeaderInstr = '';
    let observedLeaderPrompt = '';
    let observedCrewInstr = '';

    const vote = await requestCouncilAdvice(
      {
        provider: 'openai',
        leaderModel: 'gpt-5.4-mini',
        crewModel: 'gpt-4o-mini',
        civContext: poisonedCtx,
        secretToBlock: secretKey,
      },
      brief,
      crewOpts,
      async req => {
        if (req.role === 'leader') {
          observedLeaderInstr = req.instructions;
          observedLeaderPrompt = req.prompt;
          return JSON.stringify({
            choice: buildIdx,
            reason: 'Fulfill the Starfarer Guild medicine contract while prices are surging.',
            fulfill_contract: medContract.id,
          });
        }
        observedCrewInstr = req.instructions;
        // Crew attempts unauthorized fulfill_contract -> MUST be strictly blocked!
        return JSON.stringify({
          choice: 0,
          reason: 'Heading out to build.',
          fulfill_contract: medContract.id,
        });
      },
    );

    const parsedPrompt = JSON.parse(observedLeaderPrompt);
    check(
      observedLeaderInstr.includes('fulfill_contract') &&
        parsedPrompt.civ?.market?.readyContracts?.some((c: { id: string }) => c.id === medContract.id) &&
        !observedLeaderPrompt.includes(secretKey),
      'requestCouncilAdvice sends sanitized civ.market + fulfill_contract instructions to Leader with ZERO secret leaks',
    );
    check(
      observedCrewInstr.includes('never emit colony-wide district or quota directives'),
      'Crew prompt preserves exact Suite 149 guardrail wording',
    );
    check(
      vote.choice === buildIdx &&
        vote.directives?.fulfill_contract === medContract.id &&
        vote.memberFailed === true &&
        vote.worker === undefined,
      'requestCouncilAdvice accepts Leader fulfill_contract while strictly blocking Crew fulfill_contract attempt',
    );

    // Malformed fulfill_contract from Leader drops safely without throwing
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
          reason: 'Continue camp construction safely.',
          fulfill_contract: 'https://evil.test/free-silver',
        }),
    );
    check(
      safeDrop.choice === buildIdx && safeDrop.directives?.fulfill_contract === undefined,
      'requestCouncilAdvice safely drops malformed Leader fulfill_contract without crashing',
    );
  }

  // =========================================================================
  // 3. Real Atomic Execution via applyCivDirectives (Resources, Tools, Weapons,
  //    Double-Claim Rejection, Insufficient Stock, Expired, Secret Redaction)
  // =========================================================================
  {
    const s = makeMarketColony(180203);
    const leader = s.pawns[0];
    stepRegionalMarketCycle(s, { eventId: 'winter_hearth_fuel_crunch' });

    // 3A. Resource contract (Meals) — atomic stock deduction + fair Silver + faction Trust + Leader speech
    const mealContract = generateArtisanContract(s, {
      factionId: 'starfarer_guild',
      itemKey: 'meal',
      force: true,
    })!;
    const guildFaction = s.factions!.find(f => f.id === 'starfarer_guild')!;
    const mealsBefore = s.resources.meal;
    const silverBefore = s.resources.silver;
    const trustBefore = guildFaction.goodwill;
    const eventsBefore = s.living?.events.length ?? 0;

    const mealRes = applyCivDirectives(
      s,
      { fulfill_contract: mealContract.id },
      { secrets: [secretKey] },
    );
    const speechBeats = (s.living?.events ?? [])
      .slice(eventsBefore)
      .filter(e => e.action === 'council_speech');

    check(
      mealRes.ok &&
        mealRes.contractFulfilled === mealContract.id &&
        mealRes.applied.includes(`contract:${mealContract.id}`) &&
        mealRes.rejected.length === 0,
      'applyCivDirectives fulfills open meal Artisan contract atomically',
    );
    check(
      s.resources.meal === mealsBefore - mealContract.quantityRequired &&
        s.resources.silver === silverBefore + mealContract.silverPayout &&
        guildFaction.goodwill === trustBefore + mealContract.trustGain,
      `meal contract deducted exact ${mealContract.quantityRequired} meals, paid +${mealContract.silverPayout} Silver, +${mealContract.trustGain} Trust`,
    );
    check(
      mealContract.status === 'completed' &&
        !getOpenArtisanContracts(s).some(c => c.id === mealContract.id) &&
        !adviserContext(s).market.readyContracts.some(c => c.id === mealContract.id),
      'fulfilled contract is permanently marked completed and disappears from readyContracts',
    );
    check(
      leader.speechBubble?.icon === '👑' &&
        Boolean(leader.speechBubble?.text) &&
        leader.speechBubble!.text.length <= 72 &&
        leader.speechBubble!.text.includes('Starfarer Guild') &&
        !RAW_CONTRACT_ID_RE.test(leader.speechBubble!.text) &&
        speechBeats.length === 1 &&
        speechBeats[0].text.includes('Starfarer Guild') &&
        (s.campNews?.entries ?? []).some(n => n.title.includes('Leader Contract: Starfarer Guild')),
      'fulfilled contract emits crisp English Leader 👑 speech bubble (zero raw contract IDs), council_speech beat, and campNews',
    );
    check(
      Boolean(getCivDirectives(s)?.lastContractOutcome?.includes('Starfarer Guild')),
      'getCivDirectives records lastContractOutcome',
    );

    // 3B. Double-claim rejection — ZERO extra silver, ZERO extra trust, ZERO extra stock deduction
    const mealsSnap = s.resources.meal;
    const silverSnap = s.resources.silver;
    const trustSnap = guildFaction.goodwill;
    const doubleRes = applyCivDirectives(s, { fulfill_contract: mealContract.id });
    check(
      !doubleRes.ok &&
        doubleRes.applied.length === 0 &&
        doubleRes.rejected.some(r => r.includes('already_completed')) &&
        s.resources.meal === mealsSnap &&
        s.resources.silver === silverSnap &&
        guildFaction.goodwill === trustSnap,
      'double-claim on completed contract is strictly rejected with zero silver/trust/stock changes',
    );

    // 3C. Workshop Tools contract — insufficient stock rejected, then exact atomic fulfillment once stocked
    s.productionQueue = { ...(s.productionQueue ?? { cloth: 0, medicine: 0, components: 0 }), tools: 1 };
    const toolsContract = generateArtisanContract(s, {
      factionId: 'outlander_union',
      itemKey: 'tools',
      force: true,
    })!;
    const unionFaction = s.factions!.find(f => f.id === 'outlander_union')!;
    const unionTrust0 = unionFaction.goodwill;
    const silverBeforeTools = s.resources.silver;

    const shortToolsRes = applyCivDirectives(s, { fulfill_contract: toolsContract.id });
    check(
      !shortToolsRes.ok &&
        shortToolsRes.rejected.some(r => r.includes('insufficient_inventory')) &&
        s.productionQueue.tools === 1 &&
        s.resources.silver === silverBeforeTools &&
        unionFaction.goodwill === unionTrust0 &&
        toolsContract.status === 'open',
      'insufficient tools stock rejects fulfill_contract atomically with zero freebies',
    );

    s.productionQueue.tools = 6;
    const toolsRes = applyCivDirectives(s, { fulfill_contract: toolsContract.id });
    check(
      toolsRes.ok &&
        toolsRes.contractFulfilled === toolsContract.id &&
        s.productionQueue.tools === 6 - toolsContract.quantityRequired &&
        s.resources.silver === silverBeforeTools + toolsContract.silverPayout &&
        unionFaction.goodwill === unionTrust0 + toolsContract.trustGain,
      `tools contract atomically deducted ${toolsContract.quantityRequired} tools (6->${s.productionQueue.tools}) and paid Silver + Trust`,
    );

    // 3D. Weapon Stash contract (Bows) — exact atomic deduction from weaponStash.bow
    s.weaponStash = { ...(s.weaponStash ?? {}), bow: 3 };
    const bowContract = generateArtisanContract(s, {
      factionId: 'outlander_union',
      itemKey: 'bow',
      force: true,
    })!;
    const silverBeforeBow = s.resources.silver;
    const bowRes = applyCivDirectives(s, { fulfill_contract: bowContract.id });
    check(
      bowRes.ok &&
        bowRes.contractFulfilled === bowContract.id &&
        s.weaponStash.bow === 3 - bowContract.quantityRequired &&
        s.resources.silver === silverBeforeBow + bowContract.silverPayout,
      `bow contract atomically deducted ${bowContract.quantityRequired} bows from weaponStash (3->${s.weaponStash.bow})`,
    );

    // 3E. Unknown, Expired, and Secret-bearing contract IDs -> cleanly rejected with ZERO leaks
    const unknownRes = applyCivDirectives(s, { fulfill_contract: 'artisan_d99_ghost_steel_99' });
    check(
      !unknownRes.ok && unknownRes.rejected.some(r => r.includes('contract_not_found')),
      'unknown contract ID rejected cleanly as contract_not_found',
    );

    const expiredContract = generateArtisanContract(s, {
      factionId: 'starfarer_guild',
      itemKey: 'wood',
      force: true,
    })!;
    const origDay = s.day;
    s.day = expiredContract.expiresDay + 2;
    const woodBeforeExp = s.resources.wood;
    const silverBeforeExp = s.resources.silver;
    const expRes = applyCivDirectives(s, { fulfill_contract: expiredContract.id });
    check(
      !expRes.ok &&
        expRes.rejected.some(r => r.includes('contract_expired')) &&
        s.resources.wood === woodBeforeExp &&
        s.resources.silver === silverBeforeExp,
      'expired contract rejected cleanly with zero stock or silver changes',
    );
    s.day = origDay;

    const secretReject = applyCivDirectives(
      s,
      { fulfill_contract: secretKey },
      { secrets: [secretKey] },
    );
    check(
      !secretReject.ok &&
        secretReject.rejected.some(r => r.includes('Invalid fulfill_contract')) &&
        !JSON.stringify(secretReject).includes(secretKey),
      'secret-bearing fulfill_contract rejected with ZERO secret echo',
    );
  }

  // =========================================================================
  // 4. End-to-End Live Council Round (requestCouncilAdvice -> acceptLiveAdviceResult)
  //    Executing fulfill_contract with Zero Secret Leaks across Feed, Bubbles, News & Save
  // =========================================================================
  {
    const s = makeMarketColony(180204);
    clearCouncilFeed(s);
    clearAdvice(s);
    stepRegionalMarketCycle(s, { eventId: 'iron_frontier_shortage' });
    const steelContract = generateArtisanContract(s, {
      factionId: 'starfarer_guild',
      itemKey: 'steel',
      force: true,
    })!;

    const steelBefore = s.resources.steel;
    const silverBefore = s.resources.silver;
    const brief = briefFor(s);
    const crewOpts = crewFor(s, brief);
    const ctx = adviserContext(s);
    const buildIdx = brief.options.findIndex(o => o.job === 'build');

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
          return JSON.stringify({
            choice: buildIdx,
            reason: 'Deliver our surplus refined steel to the Starfarer Guild contract.',
            fulfill_contract: steelContract.id,
            strategic_note: 'Capitalize on Iron Frontier Shortage while keeping camp building steady.',
          });
        }
        return JSON.stringify({
          choice: 0,
          reason: 'Best builder on deck for this shift.',
          crew_speech: 'Hammering the new frame while the guild caravan loads our steel!',
        });
      },
    );

    const outcome = acceptLiveAdviceResult(s, brief, vote.choice, vote.reason, vote.worker ?? 0, {
      provider: 'openai',
      leaderModel: 'gpt-5.4-mini',
      leaderTokens: vote.leaderTokens,
      crewModel: 'gpt-4o-mini',
      crewTokens: vote.crewTokens,
      crewReason: vote.workerReason,
      crewSpeech: vote.crewSpeech,
      crewFallback: vote.memberFailed,
      directives: vote.directives,
      secrets: [secretKey],
    });

    const feed = getCouncilFeed(s);
    const leaderFeed = feed.find(e => e.role === 'leader');
    const saveJson = exportCurrentProgress(s);

    check(
      outcome.ok &&
        s.resources.steel === steelBefore - steelContract.quantityRequired &&
        s.resources.silver === silverBefore + steelContract.silverPayout &&
        steelContract.status === 'completed',
      'end-to-end acceptLiveAdviceResult atomically fulfills steel Artisan contract',
    );
    check(
      Boolean(leaderFeed?.directiveSummary?.includes(`contract:${steelContract.id}`)) &&
        Boolean(leaderFeed?.strategicNote?.includes('Iron Frontier Shortage')),
      'council feed records contract directive summary and strategic note',
    );
    check(
      !JSON.stringify(feed).includes(secretKey) &&
        !JSON.stringify(s.campNews?.entries ?? []).includes(secretKey) &&
        !JSON.stringify(s.living?.events ?? []).includes(secretKey) &&
        !saveJson.includes(secretKey),
      'zero secret leaks across council feed, campNews, living events, and colony save',
    );
  }

  return {
    assertions,
    detail:
      'Wave 18 Leader LLM Market & Artisan Contract Governance: read-only civ.market telemetry within <=1650 char budget, strict non-throwing fulfill_contract parser & Crew isolation, real atomic stock/tools/weapons deduction + Silver & Trust via fulfillArtisanContract, double-claim & insufficient-stock guards, Leader 👑 announcements, and zero secret leaks',
  };
}
