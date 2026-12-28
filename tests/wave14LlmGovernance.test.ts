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
  VALID_COLONY_EDICT_IDS,
  VALID_FESTIVAL_KINDS,
} from '../src/game/ai/adviser';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  canHoldColonyFestival,
  FESTIVAL_COOLDOWN_DAYS,
  isColonyFestivalDay,
  openPrivateEnterprise,
  type CivicPolitics16State,
  type ColonyFestivalKind,
} from '../src/game/social/civicPolitics16';
import { applyPawnStress, getPawnPsychology } from '../src/game/social/social';
import {
  COLONY_EDICT_IDS,
  getActiveColonyEdicts,
  getActiveEdictModifiers,
  MAX_ACTIVE_COLONY_EDICTS,
  type ColonyEdictId,
} from '../src/game/social/societyLegacy16';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState, StructureType } from '../src/game/types';

function makeGovernanceColony(seed = 140301): GameState {
  const s = runWithClock({ rng: seed, sequence: 94000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 14 Governance ${seed}`,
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
  s.gameTime = 360;
  s.day = 8;
  s.hour = 11;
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
    silver: 140,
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

  place(29, 20, 'campfire');
  place(28, 22, 'forge');
  place(30, 22, 'tavern_bar');
  place(32, 22, 'hearth_cafe');
  for (const [ry, rx] of [[20, 33], [21, 33]]) {
    Object.assign(s.tiles[ry][rx], {
      zone: 'grow',
      natural: 'crop_rice',
      cropGrowth: 1,
      naturalHp: 30,
    });
  }
  s.tiles[19][30].blueprint = {
    structure: 'bed',
    progress: 0,
    workRequired: 2.5,
  };

  const names = ['MayorAlden', 'BrewerNora', 'SmithKael', 'ScoutVera'];
  const ids = ['w14-mayor-alden', 'w14-brewer-nora', 'w14-smith-kael', 'w14-scout-vera'];
  for (let i = 0; i < 4; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      id: ids[i],
      name: names[i],
      age: 26 + i * 3,
      isYouth: false,
      x: 30.5 + i * 0.4,
      y: 20.5 + i * 0.3,
      mood: 68,
      joy: 60,
      social: 62,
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

export async function runWave14LlmGovernanceTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`[wave14LlmGovernance] ${msg}`);
    assertions += 1;
  };

  const secretKey = 'sk-Wave14GovSuperSecretKey9876543210';

  // =========================================================================
  // 1. adviserContext & buildColonyBrief — Compact Edict, Festival & Private Venue Telemetry
  // =========================================================================
  {
    const s = makeGovernanceColony(140301);
    const saveBefore = exportCurrentProgress(s);

    const ctx = adviserContext(s);
    const colBrief = buildColonyBrief(s);

    // Strictly read-only: must NOT mutate state or lazily allocate social stores
    check(exportCurrentProgress(s) === saveBefore, 'adviserContext & buildColonyBrief are strictly read-only');
    check(
      (s as GameState & { societyLegacy16?: unknown }).societyLegacy16 === undefined &&
        (s as GameState & { civicPolitics16?: unknown }).civicPolitics16 === undefined,
      'adviserContext peeks charter edicts and festivals without allocating dormant stores',
    );

    // Baseline charter_edicts
    check(
      ctx.charter_edicts.active.length === 0 &&
        ctx.charter_edicts.max === MAX_ACTIVE_COLONY_EDICTS &&
        ctx.charter_edicts.max === 2 &&
        ctx.charter_edicts.available.length === COLONY_EDICT_IDS.length &&
        COLONY_EDICT_IDS.every(id => ctx.charter_edicts.available.includes(id)),
      'adviserContext exposes baseline charter_edicts with max=2 and all 4 available edict IDs',
    );

    // Baseline festivals
    const expectedElig = canHoldColonyFestival(s);
    check(
      ctx.festivals.active === undefined &&
        ctx.festivals.cooldown === 0 &&
        ctx.festivals.mealCost === expectedElig.mealCost &&
        ctx.festivals.mealCost >= 2 &&
        ctx.festivals.eligible.length === VALID_FESTIVAL_KINDS.length &&
        VALID_FESTIVAL_KINDS.every(k => ctx.festivals.eligible.includes(k)),
      'adviserContext exposes baseline festivals with cooldown=0, real mealCost, and eligible kinds',
    );
    check(ctx.private_venues === 0, 'adviserContext reports private_venues=0 before citizen enterprises open');

    // Compact token budget & zero PII
    const briefJson = JSON.stringify(colBrief);
    check(
      briefJson.length <= 1600,
      `buildColonyBrief stays within compact bounded token budget (${briefJson.length} chars <= 1600)`,
    );
    for (const p of s.pawns) {
      check(
        !briefJson.includes(p.name) && !briefJson.includes(p.id),
        `buildColonyBrief leaks zero colonist PII (${p.id})`,
      );
    }

    // Open 2 citizen-run Tavern/Cafe enterprises + 1 non-venue workshop_shop -> private_venues === 2
    const openTavern = openPrivateEnterprise(s, {
      proprietorId: s.pawns[1].id,
      name: "Nora's Lantern Tavern",
      kind: 'tavern',
      venueType: 'tavern_bar',
      location: { x: 30, y: 22 },
      startingSilver: 20,
    });
    const openCafe = openPrivateEnterprise(s, {
      proprietorId: s.pawns[2].id,
      name: "Kael's Hearth Bakery",
      kind: 'tavern',
      venueType: 'hearth_cafe',
      location: { x: 32, y: 22 },
      startingSilver: 20,
    });
    const openWorkshop = openPrivateEnterprise(s, {
      proprietorId: s.pawns[3].id,
      name: "Vera's Tool Stall",
      kind: 'workshop_shop',
      location: { x: 28, y: 22 },
      startingSilver: 20,
    });
    check(openTavern.ok && openCafe.ok && openWorkshop.ok, 'opened 2 private venues and 1 workshop stall');

    // Enact festival_charter & trigger harvest_feast via applyCivDirectives, then re-read adviserContext
    const govRes = applyCivDirectives(s, {
      colony_edict: { id: 'festival_charter', action: 'enact' },
      hold_festival: 'harvest_feast',
    });
    check(govRes.ok && govRes.edictOutcome === 'enact:festival_charter' && govRes.festivalHeld === 'harvest_feast',
      'applyCivDirectives enacted festival_charter and held harvest_feast in order');

    const ctxAfter = adviserContext(s);
    check(
      ctxAfter.charter_edicts.active.length === 1 &&
        ctxAfter.charter_edicts.active[0] === 'festival_charter' &&
        ctxAfter.charter_edicts.available.length === 3 &&
        !ctxAfter.charter_edicts.available.includes('festival_charter'),
      'adviserContext updates active and available charter_edicts after enactment',
    );
    check(
      ctxAfter.festivals.active === 'harvest_feast' &&
        ctxAfter.festivals.cooldown === FESTIVAL_COOLDOWN_DAYS &&
        ctxAfter.festivals.eligible.length === 0,
      'adviserContext reports active festival, 5d cooldown, and empty eligible list right after hosting',
    );
    check(
      ctxAfter.private_venues === 2,
      `adviserContext counts exactly 2 citizen-run Tavern/Cafe private_venues (got ${ctxAfter.private_venues})`,
    );
    const afterBriefJson = JSON.stringify(buildColonyBrief(s));
    check(
      afterBriefJson.length <= 1600,
      `buildColonyBrief stays compact even with active edict & festival (${afterBriefJson.length} chars <= 1600)`,
    );
  }

  // =========================================================================
  // 2. parseLeaderDirectives, ALLOWED_LEADER_VOTE_KEYS & Council Round Validation
  // =========================================================================
  {
    check(
      ALLOWED_LEADER_VOTE_KEYS.has('colony_edict') && ALLOWED_LEADER_VOTE_KEYS.has('hold_festival'),
      'ALLOWED_LEADER_VOTE_KEYS permits colony_edict and hold_festival',
    );

    // Every valid edict ID with enact & repeal
    for (const id of VALID_COLONY_EDICT_IDS) {
      for (const action of ['enact', 'repeal'] as const) {
        const parsed = parseLeaderDirectives({ colony_edict: { id, action } });
        check(
          parsed?.colony_edict?.id === id && parsed?.colony_edict?.action === action,
          `parseLeaderDirectives accepts valid colony_edict ${action}:${id}`,
        );
      }
    }

    // Every valid festival kind
    for (const kind of VALID_FESTIVAL_KINDS) {
      const parsed = parseLeaderDirectives({ hold_festival: kind });
      check(
        parsed?.hold_festival === kind,
        `parseLeaderDirectives accepts valid hold_festival "${kind}"`,
      );
    }

    // Combined valid payload
    const combined = parseLeaderDirectives({
      colony_edict: { id: 'open_hearth_hospitality', action: 'enact' },
      hold_festival: 'founding_day',
      strategic_note: 'Welcome frontier travelers and celebrate Founding Day.',
    });
    check(
      combined?.colony_edict?.id === 'open_hearth_hospitality' &&
        combined?.colony_edict?.action === 'enact' &&
        combined?.hold_festival === 'founding_day' &&
        Boolean(combined?.strategic_note?.includes('Founding Day')),
      'parseLeaderDirectives parses combined edict + festival + strategic_note',
    );

    // Invalid payloads MUST be rejected safely WITHOUT throwing
    const invalidPayloads: Array<[string, Record<string, unknown>]> = [
      ['unknown edict id', { colony_edict: { id: 'infinite_silver', action: 'enact' } }],
      ['unknown edict action', { colony_edict: { id: 'festival_charter', action: 'abolish' } }],
      ['missing edict action', { colony_edict: { id: 'festival_charter' } }],
      ['missing edict id', { colony_edict: { action: 'enact' } }],
      ['extra cheat field on edict', { colony_edict: { id: 'festival_charter', action: 'enact', free: true } }],
      ['string instead of object edict', { colony_edict: 'festival_charter' }],
      ['array instead of object edict', { colony_edict: ['festival_charter', 'enact'] }],
      ['secret key as edict id', { colony_edict: { id: secretKey, action: 'enact' } }],
      ['unknown festival kind', { hold_festival: 'royal_gala' }],
      ['numeric festival kind', { hold_festival: 123 }],
      ['object festival kind', { hold_festival: { kind: 'harvest_feast' } }],
      ['secret key as festival kind', { hold_festival: secretKey }],
    ];
    for (const [label, payload] of invalidPayloads) {
      let threw = false;
      let result: ReturnType<typeof parseLeaderDirectives>;
      try {
        result = parseLeaderDirectives(payload, secretKey);
      } catch {
        threw = true;
      }
      check(
        !threw && result === undefined,
        `parseLeaderDirectives safely rejects invalid payload without throwing: ${label}`,
      );
    }

    // Mixed invalid edict + valid festival keeps valid festival and drops invalid edict without throwing
    const mixed = parseLeaderDirectives({
      colony_edict: { id: 'unknown_law', action: 'enact' },
      hold_festival: 'winter_hearth',
    });
    check(
      mixed?.colony_edict === undefined && mixed?.hold_festival === 'winter_hearth',
      'parseLeaderDirectives drops invalid colony_edict while preserving valid hold_festival',
    );

    // End-to-end requestCouncilAdvice: prompt includes governance telemetry & instructions, Crew cannot emit edicts/festivals
    const s = makeGovernanceColony(140302);
    const brief = briefFor(s);
    const crewOpts = crewFor(s, brief);
    const ctx = adviserContext(s);
    const buildIdx = brief.options.findIndex(o => o.job === 'build');
    check(buildIdx >= 0 && crewOpts[buildIdx]?.length >= 2, 'governance colony exposes build option with multiple builders');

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
            reason: 'Enact Guild Craft Standards and host Harvest Feast with surplus meals.',
            colony_edict: { id: 'guild_craft_standards', action: 'enact' },
            hold_festival: 'harvest_feast',
            leader_speech: 'Craft with pride and share the Harvest Feast!',
          });
        }
        // Crew tries to sneak a rogue hold_festival -> MUST be rejected by crew isolation
        return JSON.stringify({
          choice: 0,
          reason: 'Ready on the hammer.',
          hold_festival: 'victory_toast',
        });
      },
    );

    const parsedPrompt = JSON.parse(observedPrompt);
    check(
      observedInstr.includes('colony_edict') &&
        observedInstr.includes('hold_festival') &&
        parsedPrompt.civ?.charter_edicts?.max === 2 &&
        Array.isArray(parsedPrompt.civ?.festivals?.eligible) &&
        typeof parsedPrompt.civ?.private_venues === 'number',
      'requestCouncilAdvice sends charter_edicts, festivals, private_venues and governance instructions to Leader',
    );
    check(
      vote.choice === buildIdx &&
        vote.directives?.colony_edict?.id === 'guild_craft_standards' &&
        vote.directives?.colony_edict?.action === 'enact' &&
        vote.directives?.hold_festival === 'harvest_feast' &&
        vote.memberFailed === true &&
        vote.worker === undefined,
      'requestCouncilAdvice accepts Leader edict/festival directives while rejecting rogue Crew festival directive',
    );

    // Invalid edict/festival from Leader in requestCouncilAdvice is safely dropped without crashing the round
    const safeDropVote = await requestCouncilAdvice(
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
          reason: 'Keep building shelter beds.',
          colony_edict: { id: 'hallucinated_edict', action: 'enact' },
          hold_festival: 'hallucinated_party',
        }),
    );
    check(
      safeDropVote.choice === buildIdx &&
        safeDropVote.directives?.colony_edict === undefined &&
        safeDropVote.directives?.hold_festival === undefined,
      'requestCouncilAdvice safely drops hallucinated edict/festival without throwing',
    );
  }

  // =========================================================================
  // 3. applyCivDirectives — Real Edict Limits (Max 2), Repeal, Swap & Announcements
  // =========================================================================
  {
    const s = makeGovernanceColony(140303);
    const leader = s.pawns[0];
    const eventsBefore = s.living?.events.length ?? 0;

    // Enact 1st edict
    const r1 = applyCivDirectives(s, {
      colony_edict: { id: 'festival_charter', action: 'enact' },
    });
    check(
      r1.ok &&
        r1.edictOutcome === 'enact:festival_charter' &&
        r1.applied.includes('edict:enact:festival_charter') &&
        getActiveColonyEdicts(s).map(e => e.id).join(',') === 'festival_charter' &&
        getActiveEdictModifiers(s).festivalCostMult === 0.75,
      'applyCivDirectives enacts 1st real edict (festival_charter) with real modifiers',
    );

    // Leader on-map announcement: speechBubble, living council_speech beat, and campNews entry
    const speechBeats1 = (s.living?.events ?? []).slice(eventsBefore).filter(e => e.action === 'council_speech');
    const newsTitles1 = (s.campNews?.entries ?? []).map(n => n.title);
    check(
      leader.speechBubble?.icon === '👑' &&
        Boolean(leader.speechBubble?.text?.includes('Festival Charter')) &&
        speechBeats1.length === 1 &&
        speechBeats1[0].actor === leader.id &&
        speechBeats1[0].text.includes('Festival Charter') &&
        newsTitles1.some(t => t.includes('Leader Decree: Festival Charter')),
      'enacting edict emits Leader 👑 bubble, living council_speech beat, and campNews decree line',
    );

    // Duplicate enact rejected
    const dup = applyCivDirectives(s, {
      colony_edict: { id: 'festival_charter', action: 'enact' },
    });
    check(
      !dup.ok &&
        dup.rejected.some(m => m.includes('already_active')) &&
        getActiveColonyEdicts(s).length === 1,
      'duplicate edict enactment is strictly rejected (already_active)',
    );

    // Enact 2nd edict
    const r2 = applyCivDirectives(s, {
      colony_edict: { id: 'guild_craft_standards', action: 'enact' },
    });
    check(
      r2.ok &&
        getActiveColonyEdicts(s).length === 2 &&
        getActiveEdictModifiers(s).craftQualityBonus === 0.1 &&
        getActiveEdictModifiers(s).craftSpeedMult === 0.88,
      'applyCivDirectives enacts 2nd real edict (guild_craft_standards) with real quality/speed tradeoffs',
    );

    // 3rd edict MUST be blocked by MAX_ACTIVE_COLONY_EDICTS = 2
    const r3 = applyCivDirectives(s, {
      colony_edict: { id: 'double_watch_shifts', action: 'enact' },
    });
    check(
      !r3.ok &&
        r3.rejected.some(m => m.includes('max_edicts_reached')) &&
        getActiveColonyEdicts(s).length === 2 &&
        !getActiveColonyEdicts(s).some(e => e.id === 'double_watch_shifts'),
      'applyCivDirectives strictly enforces max 2 active charter edicts',
    );

    // Repealing non-active edict fails cleanly
    const badRepeal = applyCivDirectives(s, {
      colony_edict: { id: 'open_hearth_hospitality', action: 'repeal' },
    });
    check(
      !badRepeal.ok && badRepeal.rejected.some(m => m.includes('not_active')),
      'repealing non-active edict is strictly rejected (not_active)',
    );

    // Repeal 2nd edict -> frees slot and emits repeal decree -> now 3rd edict can be enacted
    const repealRes = applyCivDirectives(s, {
      colony_edict: { id: 'guild_craft_standards', action: 'repeal' },
    });
    check(
      repealRes.ok &&
        repealRes.edictOutcome === 'repeal:guild_craft_standards' &&
        getActiveColonyEdicts(s).length === 1 &&
        getActiveEdictModifiers(s).craftSpeedMult === 1.0 &&
        (s.campNews?.entries ?? []).some(n => n.title.includes('Leader Repeal: Guild Craft Standards')),
      'applyCivDirectives repeals real edict, restores modifiers, and posts Leader repeal news',
    );

    const swapRes = applyCivDirectives(s, {
      colony_edict: { id: 'double_watch_shifts', action: 'enact' },
    });
    check(
      swapRes.ok &&
        getActiveColonyEdicts(s).length === 2 &&
        getActiveEdictModifiers(s).combatReadinessMult === 1.15 &&
        getActiveEdictModifiers(s).dailyStressDelta === 8,
      'after repeal, Leader can enact replacement edict (double_watch_shifts) with real upside & stress cost',
    );

    // Direct invalid colony_edict passed to applyCivDirectives is rejected safely
    const badDirect = applyCivDirectives(s, {
      colony_edict: { id: 'fake_edict' as ColonyEdictId, action: 'enact' },
    });
    check(!badDirect.ok && badDirect.applied.length === 0, 'applyCivDirectives rejects invalid colony_edict safely');
  }

  // =========================================================================
  // 4. applyCivDirectives — Real Festival Meal Cost, Cooldown, Low Meals & Raid/Fire Guards
  // =========================================================================
  {
    const s = makeGovernanceColony(140304);
    const leader = s.pawns[0];
    // Give pawns real stress so we verify real stress relief
    for (const p of s.pawns) {
      applyPawnStress(s, p, 80, 'Long frontier shift');
      p.mentalBreakUntil = 0;
    }

    const stressBefore = getPawnPsychology(s.pawns[0]).stress;
    const eligBefore = canHoldColonyFestival(s, 'victory_toast');
    check(eligBefore.allowed && eligBefore.mealCost >= 2, 'colony is initially eligible for Victory Toast');

    const mealsBefore = s.resources.meal;
    const eventsBefore = s.living?.events.length ?? 0;

    const festRes = applyCivDirectives(s, {
      hold_festival: 'victory_toast',
    });
    const mealsAfter = s.resources.meal;
    const stressAfter = getPawnPsychology(s.pawns[0]).stress;
    const speechBeats = (s.living?.events ?? []).slice(eventsBefore).filter(e => e.action === 'council_speech');

    check(
      festRes.ok &&
        festRes.festivalHeld === 'victory_toast' &&
        festRes.applied.includes('festival:victory_toast') &&
        isColonyFestivalDay(s),
      'applyCivDirectives hosts real Victory Toast festival',
    );
    check(
      mealsBefore - mealsAfter === eligBefore.mealCost && eligBefore.mealCost > 0,
      `festival deducted exact real meal cost (${mealsBefore} -> ${mealsAfter}, cost=${eligBefore.mealCost}, ZERO free meals)`,
    );
    check(
      stressAfter < stressBefore,
      `festival relieved real colonist stress (${stressBefore} -> ${stressAfter})`,
    );
    check(
      leader.speechBubble?.icon === '👑' &&
        Boolean(leader.speechBubble?.text?.includes('Victory Toast')) &&
        speechBeats.length === 1 &&
        speechBeats[0].text.includes('Victory Toast') &&
        (s.campNews?.entries ?? []).some(n => n.title.includes('Leader Decree: Victory Toast')),
      'festival emits Leader 👑 bubble, living council_speech beat, and campNews decree line',
    );
    check(
      Boolean(getCivDirectives(s)?.lastFestivalOutcome?.includes('Victory Toast')),
      'getCivDirectives exposes lastFestivalOutcome',
    );

    // Cooldown guard: Day + 2 (< 5 days) MUST reject & spend 0 meals
    s.day += 2;
    const mealsOnCooldown = s.resources.meal;
    const cdRes = applyCivDirectives(s, { hold_festival: 'harvest_feast' });
    check(
      !cdRes.ok &&
        cdRes.rejected.some(m => m.includes('festival_cooldown_active')) &&
        s.resources.meal === mealsOnCooldown,
      'festival cooldown guard strictly blocks repeat festival within 5 days with 0 meals spent',
    );

    // Advance past cooldown (Day + 4 more => 6 days since last festival), test LOW MEALS guard
    s.day += 4;
    s.resources.meal = s.pawns.length * 2; // exactly at reserve floor -> cannot afford mealCost above reserve
    const lowMealCtx = adviserContext(s);
    check(
      lowMealCtx.festivals.cooldown === 0 && lowMealCtx.festivals.eligible.length === 0,
      'adviserContext reports eligible=[] when meal surplus is too low for festival',
    );
    const lowMealRes = applyCivDirectives(s, { hold_festival: 'winter_hearth' });
    check(
      !lowMealRes.ok &&
        lowMealRes.rejected.some(m => m.includes('insufficient_meal_surplus')) &&
        s.resources.meal === s.pawns.length * 2,
      'low meal reserve guard strictly blocks festival and deducts 0 meals',
    );

    // Restore plenty of meals, then test ACTIVE RAID EMERGENCY guard
    s.resources.meal = 40;
    const raider = createColonist(10, 10, 99, 'pistol', new Set(s.pawns.map(p => p.name)));
    raider.id = 'w14-raider-1';
    raider.faction = 'raider';
    raider.dead = false;
    raider.downed = false;
    raider.fleeing = false;
    s.pawns.push(raider);

    const raidCtx = adviserContext(s);
    check(raidCtx.festivals.eligible.length === 0, 'adviserContext reports eligible=[] during active raid');

    const raidRes = applyCivDirectives(s, {
      colony_edict: { id: 'open_hearth_hospitality', action: 'enact' },
      hold_festival: 'founding_day',
    });
    check(
      !raidRes.ok &&
        raidRes.applied.length === 0 &&
        s.resources.meal === 40 &&
        getActiveColonyEdicts(s).length === 0,
      'active raid emergency guard blocks both edict and festival directives with 0 meals spent',
    );

    // Remove raider, test FIRE EMERGENCY guard
    s.pawns = s.pawns.filter(p => p.id !== raider.id);
    s.tiles[20][25].fire = 1;
    markGridDirty(s);
    const fireRes = applyCivDirectives(s, { hold_festival: 'founding_day' });
    check(
      !fireRes.ok && fireRes.applied.length === 0 && s.resources.meal === 40,
      'active fire emergency guard blocks festival directive with 0 meals spent',
    );
    s.tiles[20][25].fire = 0;
    markGridDirty(s);

    // Invalid festival kind passed directly to applyCivDirectives is rejected safely
    const badFest = applyCivDirectives(s, {
      hold_festival: 'bogus_feast' as ColonyFestivalKind,
    });
    check(!badFest.ok && badFest.applied.length === 0 && s.resources.meal === 40,
      'applyCivDirectives rejects invalid festival kind safely');
  }

  // =========================================================================
  // 5. End-to-End acceptLiveAdviceResult & Zero API Key / Secret Leakage
  // =========================================================================
  {
    const s = makeGovernanceColony(140305);
    const brief = briefFor(s);
    const buildIdx = brief.options.findIndex(o => o.job === 'build');
    check(buildIdx >= 0, 'colony exposes build option for live advice test');

    const outcome = acceptLiveAdviceResult(
      s,
      brief,
      buildIdx,
      `Approve guild standards and festival without leaking ${secretKey}`,
      0,
      {
        provider: 'openai',
        leaderModel: 'gpt-5.4-mini',
        secrets: [secretKey],
        directives: {
          colony_edict: { id: 'festival_charter', action: 'enact' },
          hold_festival: 'founding_day',
          leader_speech: `Celebrate Founding Day! ${secretKey} https://evil.test`,
          strategic_note: `Charter enacted safely (key ${secretKey})`,
        },
      },
    );

    check(outcome.ok, 'acceptLiveAdviceResult succeeded with governance directives');
    check(
      getActiveColonyEdicts(s).some(e => e.id === 'festival_charter') && isColonyFestivalDay(s),
      'acceptLiveAdviceResult executed real edict + festival directives',
    );

    const civicState = (s as GameState & { civicPolitics16?: CivicPolitics16State }).civicPolitics16;
    check(
      Boolean(civicState?.festivalHistory?.some(f => f.kind === 'founding_day' && f.edictsApplied.includes('festival_charter'))),
      'festival record reflects festival_charter enacted in same council turn',
    );

    // Verify ZERO secret leakage across every surface
    const saveJson = exportCurrentProgress(s);
    const feedJson = JSON.stringify(getCouncilFeed(s));
    const dirJson = JSON.stringify(getCivDirectives(s));
    const livingJson = JSON.stringify(s.living?.events ?? []);
    const newsJson = JSON.stringify(s.campNews?.entries ?? []);
    const bubbleJson = JSON.stringify(s.pawns.map(p => p.speechBubble));

    for (const [surface, serialized] of [
      ['save export', saveJson],
      ['council feed', feedJson],
      ['active directives', dirJson],
      ['living events', livingJson],
      ['camp news', newsJson],
      ['pawn speech bubbles', bubbleJson],
    ] as const) {
      check(
        !serialized.includes(secretKey) && !serialized.includes('sk-Wave14'),
        `zero API key leak in ${surface}`,
      );
    }

    clearCouncilFeed(s);
    clearAdvice(s);
  }

  return {
    assertions,
    detail:
      'Wave 14 Leader LLM Civic Governance: compact charter_edicts/festivals/private_venues telemetry, strict non-throwing directive parsing, real edict max-2 & repeal/swap execution, real festival meal-cost/cooldown/reserve/raid/fire guards, Leader on-map announcements, zero API key leaks',
  };
}
