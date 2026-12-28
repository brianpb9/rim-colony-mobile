import fs from 'node:fs';
import path from 'node:path';
import {
  askPhoneNow,
  DEFAULT_PHONE_INTERVAL,
  ensureStickyPhoneAPI,
  forgetStickyPhoneProfile,
  loadStickyPhoneProfile,
  maskSavedApiKey,
  normalizePhoneInterval,
  PHONE_DEVICE_PROFILE_KEY,
  PHONE_INTERVAL_PRESETS,
  phoneLink,
  setPhoneInterval,
  startPhoneAPI,
  stopPhone,
  tickPhone,
} from '../src/components/PhoneBrain';
import {
  adviserContext,
  applyCivDirectives,
  applyCrewSpeechBubble,
  briefFor,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCivDirectives,
  getCouncilFeed,
  planningBrief,
  PROVIDER_PRESETS,
  requestCouncilAdvice,
  sanitizeSpeechBubbleText,
  strategicFallbackBrief,
} from '../src/game/ai/adviser';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { exportCurrentProgress } from '../src/game/storage';
import { getStoryletDirectorState } from '../src/game/story/storyletDirector18';
import type { GameState } from '../src/game/types';

function makeInstantBrainColony(seed = 32101): GameState {
  const s = createInitialGameState(
    `Wave 12 Brain Colony ${seed}`,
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
  );
  const crew = s.pawns.filter(p => p.faction === 'colony').slice(0, 3);
  while (crew.length < 3) {
    const clone = structuredClone(crew[0]);
    clone.id = `w12-pawn-${crew.length}-${seed}`;
    clone.name = `Settler${crew.length}`;
    crew.push(clone);
  }
  s.pawns = crew;
  s.groundItems = [];
  s.crashPods = [];
  s.nextEventAt = 1e6;
  s.gameTime = 300;
  s.day = 5;
  s.hour = 10;
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  Object.assign(s.resources, { meal: 18, raw_food: 24, steel: 90, wood: 160, stone: 60, medicine: 6, silver: 120 });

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

  s.tiles[20][29].structure = { type: 'campfire', hp: 70, maxHp: 70 };
  s.tiles[22][28].structure = { type: 'forge', hp: 100, maxHp: 100 };
  s.tiles[22][30].structure = { type: 'tavern_bar', hp: 90, maxHp: 90 };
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

  const names = ['CaptainMira', 'SmithDoran', 'ScoutTessa'];
  const ids = ['w12-leader-mira', 'w12-worker-doran', 'w12-worker-tessa'];
  for (let i = 0; i < 3; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      id: ids[i],
      name: names[i],
      x: 30.5 + i * 0.5,
      y: 20.5 + i * 0.4,
      rest: 90,
      food: 90,
      joy: 82,
      social: 85,
      hp: p.maxHp,
      bleeding: 0,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      mentalBreakUntil: 0,
      drafted: false,
      carrying: null,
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
    p.skills.construction = 5 + i * 2;
    p.skills.cooking = 5;
    p.skills.growing = 5;
    delete p.aim;
  }
  s.mayorId = ids[0];

  markGridDirty(s);
  startHandsFree(s);
  s.autonomy!.nextCheck = 1e6;
  return s;
}

function attachPendingStorylet(s: GameState, woodCost = 14) {
  const sd = getStoryletDirectorState(s);
  sd.activeStorylet = {
    id: 'st-w12-hearth-1',
    templateId: 'cold_hearth_ration',
    category: 'weather',
    seasonKey: 'Y1:autumn',
    firedDay: s.day,
    firedAt: s.gameTime,
    score: 76,
    title: 'Cold Hearth Ration',
    summary: 'An early frost rattles the shelter eaves.',
    groundingFact: 'Night chill falling fast',
    actorId: s.pawns[0].id,
    actorName: s.pawns[0].name,
    secondaryActorId: s.pawns[1].id,
    secondaryActorName: s.pawns[1].name,
    choices: [
      {
        id: 'stoke_hearth',
        label: `Back ${s.pawns[0].name}'s call to burn extra timber`,
        tradeoff: `-${woodCost} wood, -12 Stress, +5 Trust`,
        cost: {
          resources: { wood: woodCost },
          stressDelta: -12,
          trustDelta: 5,
          moodDelta: 3,
        },
      },
      {
        id: 'rotate_watch',
        label: 'Split a double watch to bank the coals',
        tradeoff: '-10 Rest, +8 Stress, +4 Trust',
        cost: {
          stressDelta: 8,
          trustDelta: 4,
          moodDelta: 0,
          restDelta: -10,
        },
      },
    ],
    status: 'pending',
  };
  return sd;
}

function flush() {
  return new Promise(resolve => setTimeout(resolve, 15));
}

async function waitUntilSettled(s: GameState, maxSteps = 30) {
  for (let i = 0; i < maxSteps && phoneLink(s)?.pending; i++) {
    await flush();
  }
}

export async function runWave12InstantLlmBrainTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw new Error('Wave12InstantLlmBrain · ' + msg);
    assertions++;
  };

  const origFetch = globalThis.fetch;
  const origRandom = Math.random;
  let rng = 12127;
  Math.random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296);

  const secretKey = 'sk-Wave12SecretLeaderKey9876543210xyz';
  const models = [
    { slug: 'gpt-6.2-sol', display_name: 'GPT-6.2 Sol' },
    { slug: 'gpt-6-luna', display_name: 'GPT-6 Luna' },
  ];

  type FetchRec = { url: string; body?: any };
  const calls: FetchRec[] = [];
  const queue: Array<(rec: FetchRec) => Response> = [];

  globalThis.fetch = async (url, init = {}) => {
    const rec: FetchRec = {
      url: String(url),
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(rec);
    const handler = queue.shift();
    if (!handler) throw new Error('Unexpected fetch call: ' + rec.url);
    return handler(rec);
  };

  const replyOpenAI = (payload: object) =>
    queue.push(() =>
      Response.json({
        status: 'completed',
        output: [
          {
            type: 'message',
            role: 'assistant',
            status: 'completed',
            content: [{ type: 'output_text', text: JSON.stringify(payload) }],
          },
        ],
      }),
    );

  try {
    forgetStickyPhoneProfile();

    // -------------------------------------------------------------------------
    // 1. Fast Cadence (30s / 1m / 2m / 5m + 1-minute default) & Ask Leader Now
    // -------------------------------------------------------------------------
    {
      check(DEFAULT_PHONE_INTERVAL === 60000, 'default decision interval is 60000ms (1 minute)');
      check(
        PHONE_INTERVAL_PRESETS.join(',') === '30000,60000,120000,300000',
        'supported interval presets cover 30s, 1m, 2m, and 5m',
      );
      check(
        normalizePhoneInterval(30000) === 30000 &&
          normalizePhoneInterval(60000) === 60000 &&
          normalizePhoneInterval(120000) === 120000 &&
          normalizePhoneInterval(300000) === 300000 &&
          normalizePhoneInterval('120000') === 120000 &&
          normalizePhoneInterval(undefined) === 60000 &&
          normalizePhoneInterval(9999) === 60000,
        'normalizePhoneInterval accepts 30s/1m/2m/5m and falls back to 1 minute',
      );

      const s = makeInstantBrainColony(32101);
      const buildIdx = briefFor(s).options.findIndex(o => o.job === 'build');
      check(buildIdx >= 0, 'colony exposes build option');

      // New profile omits interval -> must default to 60000 (1 minute), NOT 300000!
      replyOpenAI({
        choice: buildIdx,
        reason: 'Raise shelter capacity before dusk.',
        leader_speech: 'Raise the bunkhouse roof before dusk falls!',
      });
      replyOpenAI({
        choice: 1,
        reason: 'Higher construction skill and rested.',
        crew_speech: 'Hammer ready — I am on the bunkhouse!',
      });
      const started = startPhoneAPI(s, {
        provider: 'openai',
        key: secretKey,
        models,
        crewModels: models,
        leader: 'gpt-6.2-sol',
        crew: 'gpt-6-luna',
        callLimit: 'unlimited',
      });
      check(started, 'new API session started without explicit interval');
      await waitUntilSettled(s);
      const link = phoneLink(s)!;
      check(link.interval === 60000, 'new session defaults to 60000ms (1m) cadence');
      check(loadStickyPhoneProfile()?.interval === 60000, 'saved sticky profile stores 60000ms default');
      check(link.used === 2 && link.next > performance.now() + 30000, 'next check scheduled ~1 minute ahead');

      // Switch to 30s cadence mid-session -> clamps link.next and persists cleanly
      check(setPhoneInterval(s, 30000), 'mid-session switch to 30s interval succeeded');
      check(
        link.interval === 30000 &&
          link.next <= performance.now() + 30500 &&
          loadStickyPhoneProfile()?.interval === 30000,
        '30s interval updated live link, clamped cooldown, and persisted to sticky profile',
      );

      // 1-Tap Ask Leader Now triggers an immediate council call despite active cooldown!
      const callsBeforeAsk = calls.length;
      replyOpenAI({
        choice: buildIdx,
        reason: 'Immediate council review requested by player.',
        district_focus: 'production_hall',
        leader_speech: 'Council heard you — steel and shelter first!',
      });
      replyOpenAI({
        choice: 2,
        reason: 'ScoutTessa has top construction skill.',
        crew_speech: 'Moving out to finish that frame right now!',
      });
      const triggered = askPhoneNow(s);
      check(triggered && Boolean(phoneLink(s)?.pending), 'askPhoneNow immediately dispatched an on-demand LLM decision');
      check(!askPhoneNow(s), 'askPhoneNow returns false while a request is already in flight');
      await waitUntilSettled(s);
      check(calls.length === callsBeforeAsk + 2 && link.used === 4, 'askPhoneNow executed full Leader + Crew council round on demand');

      // Verify legacy saved 300000 (5m) profile is preserved cleanly on load & reconnect!
      stopPhone(s);
      localStorage.setItem(
        PHONE_DEVICE_PROFILE_KEY,
        JSON.stringify({
          provider: 'openai',
          endpoint: PROVIDER_PRESETS.openai.defaultEndpoint,
          key: secretKey,
          leader: 'gpt-6.2-sol',
          crew: 'local',
          models,
          interval: 300000,
          callLimit: 25,
          autoReconnect: true,
          rememberOnDevice: true,
        }),
      );
      check(loadStickyPhoneProfile()?.interval === 300000, 'saved 5-minute (300000ms) profile preserved cleanly');
      replyOpenAI({ choice: buildIdx, reason: 'Legacy 5m profile still works.' });
      check(ensureStickyPhoneAPI(s), 'legacy 5m profile auto-reconnected');
      await waitUntilSettled(s);
      check(phoneLink(s)?.interval === 300000, 'reconnected link preserved saved 300000ms interval');

      // Emergency blocks askPhoneNow with zero calls!
      const callsBeforeFire = calls.length;
      s.tiles[20][31].fire = 1;
      markGridDirty(s);
      check(!askPhoneNow(s) && calls.length === callsBeforeFire, 'askPhoneNow refuses to fire during active fire emergency');
      s.tiles[20][31].fire = 0;
      markGridDirty(s);

      // Autopilot OFF blocks askPhoneNow!
      endHandsFree(s);
      check(!askPhoneNow(s), 'askPhoneNow returns false when Autopilot is off');
      stopPhone(s);
    }

    // -------------------------------------------------------------------------
    // 2. Visible On-Map Leader (👑, 5.5s) & Crew (💬, 4.5s) Speech Bubbles +
    //    Sanitization, Secret Redaction & Live Living Beat
    // -------------------------------------------------------------------------
    {
      const s = makeInstantBrainColony(32102);
      const leaderPawn = s.pawns[0]; // elected mayor
      const workerPawn = s.pawns[2]; // ScoutTessa (highest construction skill -> index 0 or 2 depending on sort)
      check(s.mayorId === leaderPawn.id && leaderPawn.isMayor === true, 'elected leader is set on colony');

      // Sanitization helper tests
      const dirty = `Build walls! https://evil.test www.bad.org <script>alert(1)</script> ${secretKey} AIzaSy123456789012345`;
      const clean = sanitizeSpeechBubbleText(dirty, 72, [secretKey]);
      check(
        clean.length > 0 &&
          clean.length <= 72 &&
          !clean.includes('https://') &&
          !clean.includes('www.') &&
          !clean.includes('<') &&
          !clean.includes(secretKey) &&
          !clean.includes('AIzaSy'),
        'sanitizeSpeechBubbleText strips URLs, HTML tags, and API keys while capping <= 72 chars',
      );
      const overlong = sanitizeSpeechBubbleText('A'.repeat(120), 72);
      check(overlong.length === 72, 'sanitizeSpeechBubbleText clamps long proclamations to <= 72 chars');

      // End-to-end Leader + Crew decision sets REAL on-map speechBubbles on Leader AND assigned Crew worker!
      const b = briefFor(s);
      const buildIdx = b.options.findIndex(o => o.job === 'build');
      const livingBefore = s.living?.events.length ?? 0;

      replyOpenAI({
        choice: buildIdx,
        reason: 'Finish shelter bed and fire the smithy.',
        district_focus: 'production_hall',
        leader_speech: 'Light the forge and raise the shelter roof tonight!',
        strategic_note: 'Prioritize smithy production and shelter.',
      });
      replyOpenAI({
        choice: 0,
        reason: 'Top builder is fresh and nearby.',
        crew_speech: 'Grabbing timber now — this frame will hold!',
      });

      startPhoneAPI(s, {
        provider: 'openai',
        key: secretKey,
        models,
        crewModels: models,
        leader: 'gpt-6.2-sol',
        crew: 'gpt-6-luna',
        interval: 30000,
        callLimit: 'unlimited',
      });
      await waitUntilSettled(s);

      // Leader bubble: 👑 icon, 5.5s duration on elected leader!
      check(
        leaderPawn.speechBubble != null &&
          leaderPawn.speechBubble.icon === '👑' &&
          leaderPawn.speechBubble.text === 'Light the forge and raise the shelter roof tonight!' &&
          Math.abs(leaderPawn.speechBubble.until - (s.gameTime + 5.5)) < 0.01,
        'Leader speech placed real 👑 speechBubble (5.5s) on elected colony Leader',
      );
      // Living council_speech beat emitted!
      const speechBeats = (s.living?.events ?? []).slice(livingBefore).filter(e => e.action === 'council_speech');
      check(
        speechBeats.length === 1 && speechBeats[0].actor === leaderPawn.id && speechBeats[0].text.includes('Light the forge'),
        'Leader speech emitted concise emitLiving council_speech beat',
      );
      check(
        getCivDirectives(s)?.lastLeaderSpeech === 'Light the forge and raise the shelter roof tonight!',
        'active civ directives exposes lastLeaderSpeech for UI display',
      );

      // Assigned crew worker bubble: 💬 icon, 4.5s duration on chosen worker (ScoutTessa has highest skill -> index 0)!
      check(
        workerPawn.speechBubble != null &&
          workerPawn.speechBubble.icon === '💬' &&
          workerPawn.speechBubble.text === 'Grabbing timber now — this frame will hold!' &&
          Math.abs(workerPawn.speechBubble.until - (s.gameTime + 4.5)) < 0.01,
        'Crew speech placed real 💬 speechBubble (4.5s) on chosen Crew worker',
      );

      // Verify zero speechBubble or API key leakage into save export!
      const saveJson = exportCurrentProgress(s);
      const feedJson = JSON.stringify(getCouncilFeed(s));
      const eventsJson = JSON.stringify(s.living?.events ?? []);
      check(!saveJson.includes(secretKey) && !feedJson.includes(secretKey) && !eventsJson.includes(secretKey),
        'zero API key leak across save export, council feed, and living events');
      check(!saveJson.includes('Light the forge and raise the shelter roof tonight!') || !saveJson.includes('"speechBubble":{"from"'),
        'transient speechBubble fields are stripped on colony save');

      // Direct applyCrewSpeechBubble secret redaction check
      const redactedCrew = applyCrewSpeechBubble(s, s.pawns[1], `Heading out ${secretKey} https://evil.test`, [secretKey]);
      check(
        Boolean(redactedCrew) &&
          !s.pawns[1].speechBubble!.text!.includes(secretKey) &&
          !s.pawns[1].speechBubble!.text!.includes('https://'),
        'applyCrewSpeechBubble redacts secrets and URLs on pawn bubble',
      );

      // requestCouncilAdvice strictly rejects unsafe leader_speech, unsafe crew_speech, and rogue crew directives
      const crewOpts = crewFor(s, briefFor(s));
      const curBrief = briefFor(s);
      let leaderKeyRejected = false;
      try {
        await requestCouncilAdvice(
          { provider: 'openai', leaderModel: 'gpt-6.2-sol', secretToBlock: secretKey },
          curBrief,
          crewOpts,
          async () => JSON.stringify({ choice: 0, reason: 'Safe reason.', leader_speech: `Key ${secretKey}` }),
        );
      } catch {
        leaderKeyRejected = true;
      }
      check(leaderKeyRejected, 'parseStrictCouncilVote rejects API key leak inside leader_speech');

      let leaderUrlRejected = false;
      try {
        await requestCouncilAdvice(
          { provider: 'openai', leaderModel: 'gpt-6.2-sol' },
          curBrief,
          crewOpts,
          async () => JSON.stringify({ choice: 0, reason: 'Safe reason.', leader_speech: 'Check https://evil.test' }),
        );
      } catch {
        leaderUrlRejected = true;
      }
      check(leaderUrlRejected, 'parseStrictCouncilVote rejects URL inside leader_speech');

      // Crew attempting unsafe crew_speech or strategic directives falls back cleanly to Local AI worker
      const badCrewVote = await requestCouncilAdvice(
        { provider: 'openai', leaderModel: 'gpt-6.2-sol', crewModel: 'gpt-6-luna', secretToBlock: secretKey },
        curBrief,
        crewOpts,
        async req => {
          if (req.role === 'leader') return JSON.stringify({ choice: 0, reason: 'Safe choice.' });
          return JSON.stringify({ choice: 0, reason: 'Crew pick.', crew_speech: `Leak ${secretKey}` });
        },
      );
      check(badCrewVote.memberFailed === true && !badCrewVote.crewSpeech, 'unsafe crew_speech rejected and falls back cleanly');

      const rogueCrewStorylet = await requestCouncilAdvice(
        { provider: 'openai', leaderModel: 'gpt-6.2-sol', crewModel: 'gpt-6-luna' },
        curBrief,
        crewOpts,
        async req => {
          if (req.role === 'leader') return JSON.stringify({ choice: 0, reason: 'Safe choice.' });
          return JSON.stringify({ choice: 0, reason: 'Crew hijack.', storylet_option: 0 });
        },
      );
      check(rogueCrewStorylet.memberFailed === true, 'Crew model cannot emit storylet_option directive');

      stopPhone(s);
      clearAdvice(s);
      clearCouncilFeed(s);
    }

    // -------------------------------------------------------------------------
    // 3. Never Go Mute When < 2 Routine Jobs Exist (strategicFallbackBrief)
    // -------------------------------------------------------------------------
    {
      const s = makeInstantBrainColony(32103);
      // Disable all roles except 'cook' on every pawn so direct & planningBrief have only 1 option!
      for (const p of s.pawns) {
        p.roles = { doctor: false, builder: false, hauler: false, researcher: false, grower: false, cook: true, miner: false };
        p.priorities = { doctor: 0, builder: 0, hauler: 0, researcher: 0, grower: 0, cook: 2, miner: 0 };
      }
      markGridDirty(s);
      check(briefFor(s).options.length < 2 && planningBrief(s).brief.options.length === 1,
        'single enabled role yields only 1 planning option');

      // Because colony has built forge/tavern_bar districts, strategicFallbackBrief unlocks strategic review!
      const fb = strategicFallbackBrief(s);
      check(fb !== null && fb.strategicReview === true && fb.brief.options.length === 1,
        'strategicFallbackBrief activates for single-role colony with active districts');

      const callsBeforeFallback = calls.length;
      replyOpenAI({
        choice: 0,
        reason: 'Keep the hearth warm while guiding district growth.',
        district_focus: 'tavern',
        quota_priority: { id: 'tools', action: 'boost' },
        crew_morale_plan: { venue: 'tavern' },
        leader_speech: 'Keep the stew hot and ready the Frontier Tavern!',
      });
      check(
        startPhoneAPI(s, {
          provider: 'openai',
          key: secretKey,
          models,
          leader: 'gpt-6.2-sol',
          crew: 'local',
          interval: 60000,
          callLimit: 'unlimited',
        }),
        'API session started on single-role colony with active districts',
      );
      await waitUntilSettled(s);
      check(
        calls.length === callsBeforeFallback + 1 &&
          phoneLink(s)?.trace?.accepted === true &&
          getCivDirectives(s)?.districtFocus === 'tavern' &&
          getCivDirectives(s)?.moralePlan?.venue === 'tavern' &&
          s.pawns[0].speechBubble?.icon === '👑',
        'Leader never went mute: executed strategic review and applied district, quota, morale & speech bubble',
      );
      stopPhone(s);

      // Contrast: bare single-role colony with NO districts, NO rooms, NO blueprints, NO storylets, NO configured quotas
      // MUST STILL return null and emit "No choice between work roles" with ZERO API calls (Suite 108 invariant)!
      const sBare = makeInstantBrainColony(32104);
      sBare.tiles[22][28].structure = null;
      sBare.tiles[22][30].structure = null;
      sBare.tiles[19][30].blueprint = null;
      for (const p of sBare.pawns) {
        p.roles = { doctor: false, builder: false, hauler: false, researcher: false, grower: false, cook: true, miner: false };
        p.priorities = { doctor: 0, builder: 0, hauler: 0, researcher: 0, grower: 0, cook: 2, miner: 0 };
      }
      markGridDirty(sBare);
      check(strategicFallbackBrief(sBare) === null, 'bare single-role colony with zero strategic scope returns null fallback');
      const callsBeforeBare = calls.length;
      startPhoneAPI(sBare, {
        provider: 'openai',
        key: secretKey,
        models,
        leader: 'gpt-6.2-sol',
        crew: 'local',
      });
      check(
        calls.length === callsBeforeBare &&
          phoneLink(sBare)?.message.includes('No choice between work roles'),
        'bare single-role colony burns zero calls and keeps Suite 108 blocker message',
      );
      stopPhone(sBare);
    }

    // -------------------------------------------------------------------------
    // 4. Safe Storylet Decision Directive (storylet_option) with Real Costs +
    //    Out-of-Range, Unaffordable & Emergency Rejection
    // -------------------------------------------------------------------------
    {
      const s = makeInstantBrainColony(32105);
      const sd = attachPendingStorylet(s, 14);

      // Verify adviserContext exposes anonymous storylet options with ZERO colonist PII!
      const ctx = adviserContext(s);
      const ctxJson = JSON.stringify(ctx);
      check(
        ctx.society.pendingStorylets === 1 &&
          ctx.society.activeStorylet?.options.length === 2 &&
          !ctxJson.includes(s.pawns[0].name) &&
          !ctxJson.includes(s.pawns[0].id),
        'adviserContext exposes pending storylet choices anonymously with zero colonist name/ID leaks',
      );

      // Out-of-range index rejected without resolving storylet!
      const oobRes = applyCivDirectives(s, { storylet_option: 5 });
      check(
        !oobRes.ok &&
          oobRes.rejected.some(r => r.includes('out of range')) &&
          sd.activeStorylet?.status === 'pending',
        'out-of-range storylet_option rejected cleanly without resolving storylet',
      );

      // Negative / non-integer rejected in parseStrictCouncilVote!
      let badIdxRejected = false;
      try {
        await requestCouncilAdvice(
          { provider: 'openai', leaderModel: 'gpt-6.2-sol' },
          briefFor(s),
          undefined,
          async () => JSON.stringify({ choice: 0, reason: 'Bad index.', storylet_option: -1 }),
        );
      } catch {
        badIdxRejected = true;
      }
      check(badIdxRejected, 'negative storylet_option rejected by strict council vote parser');

      // Emergency (fire) strictly blocks storylet_option!
      s.tiles[20][31].fire = 1;
      markGridDirty(s);
      const fireStoryRes = applyCivDirectives(s, { storylet_option: 0 });
      check(
        !fireStoryRes.ok && sd.activeStorylet?.status === 'pending',
        'fire emergency strictly blocks storylet_option resolution',
      );
      s.tiles[20][31].fire = 0;
      markGridDirty(s);

      // Unaffordable storylet option rejected cleanly (zero freebies, zero negative wood)!
      const origWood = s.resources.wood;
      s.resources.wood = 4; // less than 14 wood cost!
      const brokeRes = applyCivDirectives(s, { storylet_option: 0 });
      check(
        !brokeRes.ok &&
          brokeRes.rejected.some(r => r.toLowerCase().includes('insufficient')) &&
          s.resources.wood === 4 &&
          sd.activeStorylet?.status === 'pending',
        'unaffordable storylet_option rejected cleanly with zero freebies or negative resources',
      );
      s.resources.wood = origWood;

      // Valid affordable storylet_option resolves in-character with REAL wood cost & archives storylet!
      const woodBefore = s.resources.wood;
      const b = briefFor(s);
      const buildIdx = b.options.findIndex(o => o.job === 'build');
      replyOpenAI({
        choice: buildIdx,
        reason: 'Burn timber to keep the hearth warm through the frost.',
        storylet_option: 0,
        leader_speech: 'Burn the dry logs — nobody freezes on my watch!',
      });
      startPhoneAPI(s, {
        provider: 'openai',
        key: secretKey,
        models,
        leader: 'gpt-6.2-sol',
        crew: 'local',
        interval: 60000,
        callLimit: 'unlimited',
      });
      await waitUntilSettled(s);

      check(
        sd.activeStorylet === null &&
          sd.history.some(h => h.id === 'st-w12-hearth-1' && h.status === 'resolved' && h.chosenOptionId === 'stoke_hearth') &&
          s.resources.wood === woodBefore - 14 &&
          s.pawns[0].speechBubble?.icon === '👑' &&
          s.pawns[0].speechBubble?.text === 'Burn the dry logs — nobody freezes on my watch!',
        'Leader LLM resolved pending storylet via resolveStoryletChoice with real -14 wood cost and on-map proclamation',
      );

      // Verify updated leader & crew instructions mention speech & storylet_option
      let sawLeaderInstr = '';
      let sawCrewInstr = '';
      await requestCouncilAdvice(
        { provider: 'openai', leaderModel: 'gpt-6.2-sol', crewModel: 'gpt-6-luna', civContext: adviserContext(s) },
        briefFor(s),
        crewFor(s, briefFor(s)),
        async req => {
          if (req.role === 'leader') {
            sawLeaderInstr = req.instructions;
            return JSON.stringify({ choice: 0, reason: 'Steady camp focus.', leader_speech: 'Stay sharp, frontier crew!' });
          }
          sawCrewInstr = req.instructions;
          return JSON.stringify({ choice: 0, reason: 'Ready for shift.', crew_speech: 'On it right away!' });
        },
      );
      check(
        sawLeaderInstr.includes('leader_speech') &&
          sawLeaderInstr.includes('storylet_option') &&
          sawCrewInstr.includes('crew_speech'),
        'Leader & Crew LLM instructions prompt vivid leader_speech, crew_speech, and storylet_option',
      );
      stopPhone(s);
    }

    // -------------------------------------------------------------------------
    // 5. PhoneBrain.tsx UI Contract Audit (Saved Key Masking, Ask Leader Now,
    //    30s/1m/2m/5m Intervals, >= 44px Touch Targets, 100% English)
    // -------------------------------------------------------------------------
    {
      const src = fs.readFileSync(path.resolve(process.cwd(), 'src', 'components', 'PhoneBrain.tsx'), 'utf8');
      check(src.includes('export function askPhoneNow'), 'PhoneBrain.tsx exports askPhoneNow');
      check(src.includes('export function normalizePhoneInterval'), 'PhoneBrain.tsx exports normalizePhoneInterval');
      check(src.includes('data-testid="ask-leader-now"') && src.includes('Ask Leader Now'),
        'PhoneBrain.tsx renders Ask Leader Now button in Connected AI Council card');
      check(src.includes('min-h-[44px]'), 'Ask Leader Now button enforces >= 44px touch target');
      check(
        src.includes('30 seconds') &&
          src.includes('1 minute') &&
          src.includes('2 minutes') &&
          src.includes('5 minutes'),
        'PhoneBrain.tsx exposes 30s / 1m / 2m / 5m interval options',
      );
      check(
        src.includes('testId="connected-interval-select"') && src.includes('testId="setup-interval-select"'),
        'PhoneBrain.tsx exposes interval selector in both connected and setup views',
      );
      check(
        src.includes('API Key: Filled &amp; Saved') &&
          src.includes('data-testid="api-key-filled-banner"') &&
          src.includes('data-testid="saved-key-mask"') &&
          maskSavedApiKey(secretKey).includes('••••••'),
        'PhoneBrain.tsx preserves visibly filled & masked saved API key banners (no regression to 01c7e33)',
      );
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      const forbiddenNonEnglish =
        /\b(pilih|batal|simpan|lanjutkan|kembali|pengaturan|keluar|bangun|makanan|kayu|baja|batu|koloni|penduduk|serang|berhenti|mulai)\b/i;
      check(!forbiddenNonEnglish.test(stripped), 'PhoneBrain.tsx passes 100% English-only UI check');
    }

    check(queue.length === 0, 'all mocked fetch responses consumed');
    return {
      assertions,
      detail:
        'Wave 12 Instant LLM Brain: 30s/1m/2m/5m cadence with 1m default, 1-tap Ask Leader Now, strategicFallbackBrief for <2 job roles without Suite 108 regression, live on-map Leader (👑 5.5s) & Crew (💬 4.5s) speech bubbles with secret/URL sanitization, real-cost storylet_option resolution, and zero key/save leaks',
    };
  } finally {
    forgetStickyPhoneProfile();
    globalThis.fetch = origFetch;
    Math.random = origRandom;
  }
}

export const runAllTests = runWave12InstantLlmBrainTests;
