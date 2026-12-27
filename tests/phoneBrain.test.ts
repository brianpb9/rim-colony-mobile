import {
  PHONE_SESSION_LIMIT,
  phoneLink,
  setPhoneModel,
  startPhoneAPI,
  stopPhone,
  tickPhone,
} from '../src/components/PhoneBrain';
import {
  acceptLiveAdvice,
  acceptLiveAdviceResult,
  adoptFocusResult,
  adviceLabel,
  briefFor,
  focusLabel,
  planningBrief,
} from '../src/game/ai/adviser';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { testPhoneOpenAI } from '../src/game/ai/phoneOpenAI';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { markGridDirty } from '../src/game/colonyIndex';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import type { GameState } from '../src/game/types';

function makeColony() {
  const s = createInitialGameState(
    'Phone Brain Test',
    'temperate',
    'chill',
    'crashlanded',
    generateStartingCrew('crashlanded', true),
    [],
    false,
    false,
    true,
    false,
    1760
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 1);
  s.groundItems = [];
  s.crashPods = [];
  s.nextEventAt = 1e6;
  s.gameTime = 156;
  s.day = 2;
  s.hour = 9;
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  Object.assign(s.resources, { meal: 6, raw_food: 10, steel: 45, wood: 110 });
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
  Object.assign(s.tiles[20][33], {
    zone: 'grow',
    natural: 'crop_rice',
    cropGrowth: 1,
    naturalHp: 30,
  });
  const p = s.pawns[0];
  Object.assign(p, {
    name: 'Quiet Finch',
    x: 31.5,
    y: 20.5,
    rest: 95,
    food: 95,
    joy: 95,
    social: 95,
    hp: p.maxHp,
    bleeding: 0,
    job: { type: 'idle', label: 'Idle' },
    path: [],
    mentalBreakUntil: 0,
  });
  p.roles = {
    doctor: false,
    builder: false,
    hauler: false,
    researcher: false,
    grower: true,
    cook: true,
    miner: false,
  };
  p.priorities = {
    doctor: 0,
    builder: 0,
    hauler: 0,
    researcher: 0,
    grower: 2,
    cook: 2,
    miner: 0,
  };
  p.skills.cooking = 4;
  p.skills.growing = 4;
  delete p.aim;
  markGridDirty(s);
  return s;
}

function withPeers(s: GameState) {
  const peer = structuredClone(s.pawns[0]);
  peer.id = 'peer-worker';
  peer.name = 'Second Peer';
  peer.y = 21.5;
  peer.skills.cooking = 3;
  peer.rest = 98;
  peer.food = 90;
  s.pawns.push(peer);
  Object.assign(s.tiles[21][33], {
    zone: 'grow',
    natural: 'crop_rice',
    cropGrowth: 1,
    naturalHp: 30,
  });
  markGridDirty(s);
  return s;
}

function flush() {
  return new Promise((resolve) => setTimeout(resolve, 15));
}

async function waitUntilSettled(s: GameState, maxSteps = 30) {
  for (let i = 0; i < maxSteps && phoneLink(s)?.pending; i++) {
    await flush();
  }
}

export async function runPhoneBrainTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw new Error('PhoneBrain · ' + msg);
    assertions++;
  };

  const mockKey = 'sk-' + 'MockPhoneKey'.repeat(3);
  const models = [
    { slug: 'gpt-6.2-sol', display_name: 'gpt-6.2-sol' },
    { slug: 'gpt-6-luna', display_name: 'gpt-6-luna' },
  ];
  const origFetch = globalThis.fetch;
  const origRandom = Math.random;
  let rng = 42197;
  Math.random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296);

  type RecordedCall = { url: string; method: string; body?: any; signal?: AbortSignal | null };
  const calls: RecordedCall[] = [];
  const queue: Array<(req: RecordedCall) => Promise<Response> | Response> = [];

  const replyJson = (value: unknown, status = 200) =>
    queue.push(() => Response.json(value, { status }));
  const replyVote = (choice: number, reason: string) =>
    replyJson({
      status: 'completed',
      output: [
        { type: 'reasoning' },
        {
          type: 'message',
          role: 'assistant',
          status: 'completed',
          content: [{ type: 'output_text', text: JSON.stringify({ choice, reason }) }],
        },
      ],
    });

  const makeFresh = (peers = false) => {
    const s = makeColony();
    if (peers) withPeers(s);
    startHandsFree(s);
    s.autonomy!.nextCheck = 1e6;
    return s;
  };
  const adviserEvents = (s: GameState) => s.living?.events.filter((e) => e.action === 'adviser') ?? [];

  globalThis.fetch = async (url, req = {}) => {
    const entry: RecordedCall = {
      url: String(url),
      method: req.method ?? 'GET',
      body: req.body ? JSON.parse(String(req.body)) : undefined,
      signal: req.signal,
    };
    calls.push(entry);
    const handler = queue.shift();
    if (!handler) throw new Error('Unexpected fetch call: ' + entry.url);
    return await handler(entry);
  };

  try {
    // 1. Pre-activation: Check key only lists models; zero inference calls before Enable API adviser.
    {
      const s = makeColony();
      replyJson({ object: 'list', data: [{ id: 'gpt-6.2-sol' }, { id: 'gpt-6-luna' }, { id: 'gpt-image-1' }] });
      const listed = await testPhoneOpenAI(mockKey);
      check(listed.length === 2 && calls.length === 1 && calls[0].method === 'GET' && calls[0].url.endsWith('/models'),
        'Check key only lists models without inference');
      check(!tickPhone(s) && !phoneLink(s), 'tickPhone stays inactive before explicit activation');
      check(!startPhoneAPI(s, { key: mockKey, models, leader: 'gpt-6.2-sol', crew: 'local' }),
        'activation blocked when Autopilot is off');
      startHandsFree(s);
      check(!startPhoneAPI(s, { key: mockKey, models, leader: '', crew: 'local' }),
        'activation blocked without leader model');
      check(!startPhoneAPI(s, { key: mockKey, models, leader: 'gpt-6.2-sol', crew: '' }),
        'activation blocked without crew selection');
      check(!startPhoneAPI(s, { key: mockKey, models, leader: 'gpt-image-1', crew: 'local' }),
        'activation blocked for unlisted/incompatible model');
      check(calls.length === 1, 'zero inference calls fired before valid Enable API adviser');
      stopPhone(s);
    }

    // 2. Direct two-role (Leader + Crew) selection -> traceable effect + meal cooked.
    {
      const s = makeFresh(true);
      const beforeSave = exportCurrentProgress(s);
      // Direct brief options are ['cook', 'harvest'] (index 0 = cook), two peers for cook.
      replyVote(0, 'Cook meals while ingredients are fresh.');
      replyVote(1, 'Second peer is well rested.');
      const started = startPhoneAPI(s, {
        key: mockKey,
        models,
        leader: 'gpt-6.2-sol',
        crew: 'gpt-6-luna',
        interval: 60000,
      });
      check(started, 'two-role API session started');
      await waitUntilSettled(s);
      const link = phoneLink(s)!;
      check(link.used === 2, 'two-role direct decision used exactly 2 calls');
      check(calls.slice(-2).every((c) => c.method === 'POST' && c.url.endsWith('/responses')),
        'both calls used responses endpoint');
      check(link.result === 'Leader · gpt-6.2-sol chose cook. Crew · gpt-6-luna · Second Peer.',
        'receipt names leader model, job, crew model and chosen worker');
      check(
        link.trace?.accepted === true &&
          link.trace.mode === 'direct' &&
          link.trace.job === 'cook' &&
          link.trace.actor === 'Second Peer' &&
          link.trace.actorId === 'peer-worker' &&
          Boolean(link.trace.plan),
        'trace captures mode, job, actor, actorId and target plan'
      );
      check(!exportCurrentProgress(s).includes(mockKey) && exportCurrentProgress(s) === beforeSave,
        'no key or unexecuted advice written into colony save');
      runWithClock(s.simulation!, () => {
        chooseUtilityJob(s, s.pawns[0], 20, false);
        chooseUtilityJob(s, s.pawns[1], 20, false);
      });
      check(s.pawns[1].job.type === 'cook' && s.pawns[0].job.type === 'harvest',
        'chosen worker switched to cook while peer harvested');
      for (let i = 0; i < 360 && !s.pawns[1].lifeStats?.mealsCooked; i++) {
        stepSimulation(s, 1 / 30);
      }
      const events = adviserEvents(s);
      check(
        s.resources.meal === 7 &&
          s.pawns[1].lifeStats?.mealsCooked === 1 &&
          !s.pawns[0].lifeStats?.mealsCooked &&
          events.length === 2 &&
          events[0].plan === link.trace!.plan &&
          events[1].plan === link.trace!.plan &&
          events[1].decision === events[0].id &&
          events[1].actor === 'peer-worker',
        'direct API directive produced linked decision, effect and meal on the chosen worker'
      );
      stopPhone(s);
    }

    // 3. Busy-crew standing priority adoption (planningBrief -> adoptFocus -> weighFocus against sow & harvest).
    {
      const s = makeFresh(false);
      // Make crew busy sowing & remove ripe crop so direct brief has <2 options (busy crew case).
      s.tiles[20][33].natural = 'none';
      s.tiles[20][33].cropGrowth = 0;
      s.pawns[0].job = { type: 'sow', targetX: 33, targetY: 20, label: 'Sowing Rice' };
      markGridDirty(s);
      check(briefFor(s).options.length < 2, 'busy crew has fewer than 2 direct options');
      // planningBrief has ['cook', 'harvest', 'chop'] -> choose 'cook' (index 0).
      replyVote(0, 'Prioritize kitchen output for next shifts.');
      check(
        startPhoneAPI(s, {
          key: mockKey,
          models,
          leader: 'gpt-6.2-sol',
          crew: 'local',
          interval: 60000,
        }),
        'busy-crew API session started'
      );
      await waitUntilSettled(s);
      const link = phoneLink(s)!;
      const lastBody = calls[calls.length - 1].body;
      const sentBrief = JSON.parse(lastBody.input);
      check(sentBrief.planning === true && link.used === 1, 'busy crew used planning brief with 1 call');
      check(
        link.trace?.accepted === true &&
          link.trace.mode === 'priority' &&
          link.trace.job === 'cook' &&
          link.trace.actor === 'Quiet Finch' &&
          Boolean(link.trace.plan?.startsWith('priority-')),
        'busy-crew standing priority recorded actor and priority plan'
      );
      check(focusLabel(s).includes('Cooking') && focusLabel(s).includes('Standing priority'),
        'focusLabel reflects active standing priority');
      // Now Quiet Finch finishes current job and becomes idle with sow (empty grow tile) vs cook!
      // Make sow score slightly higher than cook locally by giving higher growing skill & distance advantage.
      s.pawns[0].job = { type: 'idle', label: 'Idle' };
      s.pawns[0].skills.growing = 8;
      s.pawns[0].skills.cooking = 2;
      s.pawns[0].x = 32.5;
      runWithClock(s.simulation!, () => chooseUtilityJob(s, s.pawns[0], 20, false));
      check(s.pawns[0].job.type === 'cook', 'standing priority swayed sow -> cook when busy worker freed up');
      check(focusLabel(s).includes('1 assignments changed'), 'focusLabel tracks changed assignment count');
      const events = adviserEvents(s);
      check(
        events.length === 2 &&
          events[0].kind === 'decision' &&
          events[1].kind === 'effect' &&
          events[1].decision === events[0].id &&
          events[1].plan === link.trace!.plan &&
          events[1].before === 'Sowing',
        'standing priority emitted linked decision and effect when displacing sow'
      );
      for (let i = 0; i < 360 && !s.pawns[0].lifeStats?.mealsCooked; i++) {
        stepSimulation(s, 1 / 30);
      }
      check(s.resources.meal === 7 && s.resources.raw_food === 8, 'standing priority actually cooked meal');
      stopPhone(s);
    }

    // 4. Priority-1 routine ties, newly added unrelated sites, stat clamping & emergency guardrails.
    {
      // 4a. Priority-1 tie (harvest score ~82 vs cook score ~80) must work for direct advice.
      const s = makeFresh(false);
      const p = s.pawns[0];
      p.priorities!.grower = 1;
      p.priorities!.cook = 1;
      p.skills.growing = 5;
      p.skills.cooking = 4;
      const b = briefFor(s);
      const cookIdx = b.options.findIndex((o) => o.job === 'cook');
      const outcome = acceptLiveAdviceResult(s, b, cookIdx, 'Keep meals stocked at priority 1.');
      check(outcome.ok && outcome.job === 'cook', 'priority-1 direct advice accepted');
      // Add an unrelated new ripe crop before weighAdvice runs (tests exact-site fix!).
      Object.assign(s.tiles[21][33], {
        zone: 'grow',
        natural: 'crop_rice',
        cropGrowth: 1,
        naturalHp: 30,
      });
      markGridDirty(s);
      runWithClock(s.simulation!, () => chooseUtilityJob(s, p, 20, false));
      check(p.job.type === 'cook', 'priority-1 tie & newly added unrelated site still applied cook advice');

      // 4b. Priority-1 tie with standing priority (adoptFocus -> weighFocus).
      const s2 = makeFresh(false);
      const p2 = s2.pawns[0];
      p2.priorities!.grower = 1;
      p2.priorities!.cook = 1;
      p2.skills.growing = 5;
      p2.skills.cooking = 4;
      const pb = planningBrief(s2);
      const pCook = pb.brief.options.findIndex((o) => o.job === 'cook');
      const fOut = adoptFocusResult(s2, pb.brief, pCook, 'Priority 1 kitchen focus.');
      check(fOut.ok, 'priority-1 standing focus adopted');
      runWithClock(s2.simulation!, () => chooseUtilityJob(s2, p2, 20, false));
      check(p2.job.type === 'cook', 'priority-1 standing priority won over priority-1 harvest');

      // 4c. Emergency (fire) still overrides priority-1 standing focus.
      const s3 = makeFresh(false);
      s3.pawns[0].priorities!.grower = 1;
      s3.pawns[0].priorities!.cook = 1;
      const pb3 = planningBrief(s3);
      check(adoptFocusResult(s3, pb3.brief, pb3.brief.options.findIndex((o) => o.job === 'cook'), 'Cook').ok,
        'focus setup for fire override test');
      s3.tiles[20][31].fire = 1;
      markGridDirty(s3);
      runWithClock(s3.simulation!, () => chooseUtilityJob(s3, s3.pawns[0], 20, false));
      check(s3.pawns[0].job.type === 'firefight', 'fire emergency still overrides standing priority');

      // 4d. Out-of-range pawn stats clamped before sending to phoneOpenAI (no 422 crash).
      const s4 = makeFresh(false);
      s4.pawns[0].food = 105;
      s4.pawns[0].rest = 108;
      s4.pawns[0].skills.cooking = 25;
      replyVote(0, 'Cook despite clamped stats.');
      check(startPhoneAPI(s4, { key: mockKey, models, leader: 'gpt-6.2-sol', crew: 'local' }),
        'clamped stats session started');
      await waitUntilSettled(s4);
      check(phoneLink(s4)?.trace?.accepted === true, 'clamped stats passed phoneOpenAI snapshot validation');
      stopPhone(s4);
    }

    // 5. Mid-session model switching retains budget/grant and applies on next decision.
    {
      const s = makeFresh(true);
      replyVote(0, 'Round 1 cook.');
      check(startPhoneAPI(s, { key: mockKey, models, leader: 'gpt-6.2-sol', crew: 'local', interval: 60000 }),
        'round 1 started');
      await waitUntilSettled(s);
      const link = phoneLink(s)!;
      const callsAfter1 = calls.length;
      const msgBefore = link.message;
      check(!setPhoneModel(s, 'leader', 'gpt-image-1'), 'rejects unlisted leader model switch');
      check(setPhoneModel(s, 'leader', 'gpt-6-luna') && setPhoneModel(s, 'crew', 'gpt-6.2-sol'),
        'accepts listed mid-session model switch');
      check(link.used === 1 && calls.length === callsAfter1 && link.message === msgBefore,
        'model switch retains budget, keeps message and sends no immediate call');
      replyVote(0, 'Round 2 cook with switched models.');
      replyVote(1, 'Switched crew model picks peer.');
      link.next = 0;
      tickPhone(s);
      await waitUntilSettled(s);
      check(
        link.used === 3 &&
          calls[calls.length - 2].body.model === 'gpt-6-luna' &&
          calls[calls.length - 1].body.model === 'gpt-6.2-sol' &&
          link.result === 'Leader · gpt-6-luna chose cook. Crew · gpt-6.2-sol · Second Peer.',
        'switched leader and crew models applied on next decision'
      );
      stopPhone(s);
    }

    // 6. Hazard hold and single/no eligible role fire ZERO paid API calls.
    {
      const s = makeFresh(false);
      const beforeCalls = calls.length;
      s.tiles[20][31].fire = 1;
      markGridDirty(s);
      check(startPhoneAPI(s, { key: mockKey, models, leader: 'gpt-6.2-sol', crew: 'local' }),
        'session can attach during fire hold');
      check(
        calls.length === beforeCalls &&
          phoneLink(s)!.used === 0 &&
          phoneLink(s)!.message.includes('Fire in camp'),
        'fire hold blocks paid calls and explains emergency'
      );
      s.tiles[20][31].fire = 0;
      s.pawns[0].roles.grower = false; // only cook left -> <2 options even in planningBrief
      markGridDirty(s);
      phoneLink(s)!.next = 0;
      tickPhone(s);
      check(
        calls.length === beforeCalls &&
          phoneLink(s)!.used === 0 &&
          phoneLink(s)!.message.includes('No choice between work roles'),
        'single role burns zero calls and explains blocker'
      );
      stopPhone(s);
    }

    // 7. Stale-advice rejection produces explicit blocker reasons and keeps Local AI in control.
    {
      // 7a. Fire erupts while direct API reply is in flight.
      const s = makeFresh(false);
      let releaseFire!: () => void;
      queue.push(
        () =>
          new Promise<Response>((resolve) => {
            releaseFire = () =>
              resolve(
                Response.json({
                  status: 'completed',
                  output: [
                    {
                      type: 'message',
                      role: 'assistant',
                      status: 'completed',
                      content: [{ type: 'output_text', text: JSON.stringify({ choice: 0, reason: 'Cook now.' }) }],
                    },
                  ],
                })
              );
          })
      );
      startPhoneAPI(s, { key: mockKey, models, leader: 'gpt-6.2-sol', crew: 'local' });
      check(Boolean(phoneLink(s)?.pending), 'request is in flight');
      s.tiles[20][31].fire = 1;
      markGridDirty(s);
      releaseFire();
      await waitUntilSettled(s);
      check(
        phoneLink(s)!.trace?.accepted === false &&
          Boolean(phoneLink(s)!.trace?.blocker?.includes('Fire in camp')) &&
          !adviceLabel(s),
        'stale reply rejected with fire blocker'
      );
      stopPhone(s);

      // 7b. Direct reply arrives too late (expired > 50 sim seconds).
      const sExp = makeFresh(false);
      let releaseExp!: () => void;
      queue.push(
        () =>
          new Promise<Response>((resolve) => {
            releaseExp = () =>
              resolve(
                Response.json({
                  status: 'completed',
                  output: [
                    {
                      type: 'message',
                      role: 'assistant',
                      status: 'completed',
                      content: [{ type: 'output_text', text: JSON.stringify({ choice: 0, reason: 'Cook late.' }) }],
                    },
                  ],
                })
              );
          })
      );
      startPhoneAPI(sExp, { key: mockKey, models, leader: 'gpt-6.2-sol', crew: 'local' });
      sExp.gameTime += 55;
      releaseExp();
      await waitUntilSettled(sExp);
      check(
        phoneLink(sExp)!.trace?.accepted === false &&
          Boolean(phoneLink(sExp)!.trace?.blocker?.toLowerCase().includes('expired')) &&
          !adviceLabel(sExp),
        'expired direct reply rejected with expiration blocker'
      );
      stopPhone(sExp);

      // 7c. Direct reply rejected when campfire claimed / worker busy while waiting.
      const sClaim = makeFresh(false);
      let releaseClaim!: () => void;
      queue.push(
        () =>
          new Promise<Response>((resolve) => {
            releaseClaim = () =>
              resolve(
                Response.json({
                  status: 'completed',
                  output: [
                    {
                      type: 'message',
                      role: 'assistant',
                      status: 'completed',
                      content: [{ type: 'output_text', text: JSON.stringify({ choice: 0, reason: 'Cook claimed.' }) }],
                    },
                  ],
                })
              );
          })
      );
      startPhoneAPI(sClaim, { key: mockKey, models, leader: 'gpt-6.2-sol', crew: 'local' });
      sClaim.pawns[0].job = { type: 'cook', targetX: 29, targetY: 20, label: 'Cooking' };
      releaseClaim();
      await waitUntilSettled(sClaim);
      check(
        phoneLink(sClaim)!.trace?.accepted === false &&
          Boolean(phoneLink(sClaim)!.trace?.blocker?.includes('claimed')) &&
          !adviceLabel(sClaim),
        'claimed-site reply rejected with claimed/busy blocker'
      );
      stopPhone(sClaim);

      // 7d. Reserves drop while direct reply is in flight.
      const sRes = makeFresh(false);
      const bRes = briefFor(sRes);
      sRes.resources.meal = 0;
      const resOut = acceptLiveAdviceResult(sRes, bRes, 0, 'Cook during shortage.');
      check(!resOut.ok && resOut.blocker.includes('reserves'), 'reserves drop returns reserves blocker');

      // 7e. Busy-crew planning reply rejected when worker role disabled while waiting.
      const sRole = makeFresh(false);
      const pbRole = planningBrief(sRole);
      sRole.pawns[0].roles.cook = false;
      const roleOut = adoptFocusResult(sRole, pbRole.brief, pbRole.brief.options.findIndex((o) => o.job === 'cook'), 'Cook');
      check(!roleOut.ok && roleOut.blocker.includes('role'), 'role change returns role blocker');
      check(!acceptLiveAdvice(sRes, bRes, 0, 'Replay'), 'replayed proposal stays rejected');
    }

    // 8. Abort/disconnect, network error, and Autopilot off fallback cleanly to Local AI.
    {
      // 8a. Disconnect aborts in-flight fetch and ignores late reply.
      const s = makeFresh(false);
      let observedSignal: AbortSignal | null | undefined;
      let releaseLate!: () => void;
      queue.push(
        (req) =>
          new Promise<Response>((resolve, reject) => {
            observedSignal = req.signal;
            req.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
            releaseLate = () =>
              resolve(
                Response.json({
                  status: 'completed',
                  output: [
                    {
                      type: 'message',
                      role: 'assistant',
                      status: 'completed',
                      content: [{ type: 'output_text', text: JSON.stringify({ choice: 0, reason: 'Late reply.' }) }],
                    },
                  ],
                })
              );
          })
      );
      startPhoneAPI(s, { key: mockKey, models, leader: 'gpt-6.2-sol', crew: 'local' });
      check(Boolean(phoneLink(s)?.pending), 'abort test has pending request');
      stopPhone(s);
      check(observedSignal?.aborted === true && !phoneLink(s) && !adviceLabel(s) && !focusLabel(s),
        'disconnect aborts fetch and clears session/advice immediately');
      releaseLate();
      await flush();
      runWithClock(s.simulation!, () => chooseUtilityJob(s, s.pawns[0], 20, false));
      check(s.pawns[0].job.type === 'harvest' && adviserEvents(s).length === 0,
        'local AI resumes control cleanly after disconnect');

      // 8b. Network error / 429 purges key, halts retries, leaks no secret, Local AI continues.
      const sErr = makeFresh(false);
      replyJson({ error: { message: 'secret ' + mockKey } }, 429);
      startPhoneAPI(sErr, { key: mockKey, models, leader: 'gpt-6.2-sol', crew: 'local' });
      await waitUntilSettled(sErr);
      const errLink = phoneLink(sErr)!;
      const callsAtErr = calls.length;
      check(
        errLink.key === '' &&
          !Number.isFinite(errLink.next) &&
          errLink.trace?.accepted === false &&
          !errLink.message.includes(mockKey) &&
          /limit reached|rate limit/i.test(errLink.message),
        '429 error wipes key, halts retries and sanitizes message'
      );
      tickPhone(sErr);
      check(calls.length === callsAtErr, 'no retries after fatal API error');
      runWithClock(sErr.simulation!, () => chooseUtilityJob(sErr, sErr.pawns[0], 20, false));
      check(sErr.pawns[0].job.type === 'harvest', 'local AI continues after API failure');
      stopPhone(sErr);

      // 8c. Turning Autopilot off stops the phone session cleanly.
      const sOff = makeFresh(false);
      replyVote(0, 'Cook before manual takeover.');
      startPhoneAPI(sOff, { key: mockKey, models, leader: 'gpt-6.2-sol', crew: 'local' });
      await waitUntilSettled(sOff);
      endHandsFree(sOff);
      check(!tickPhone(sOff) && !phoneLink(sOff) && !adviceLabel(sOff),
        'ending Autopilot disconnects phone adviser and clears advice');
    }

    // 9. Strict 6-call session cap (including 5 -> 6 boundary with Leader + Crew models).
    {
      const s = makeFresh(true);
      const startCalls = calls.length;
      // Round 1: Leader + Crew = 2 calls (used = 2)
      replyVote(0, 'Cap round 1.');
      replyVote(1, 'Peer round 1.');
      startPhoneAPI(s, { key: mockKey, models, leader: 'gpt-6.2-sol', crew: 'gpt-6-luna', interval: 60000 });
      await waitUntilSettled(s);
      const link = phoneLink(s)!;
      check(link.used === 2, 'cap round 1 used 2 calls');

      // Round 2: Leader + Crew = 2 calls (used = 4)
      replyVote(0, 'Cap round 2.');
      replyVote(0, 'First worker round 2.');
      link.next = 0;
      tickPhone(s);
      await waitUntilSettled(s);
      check(link.used === 4, 'cap round 2 used 4 calls');

      // Round 3: Switch crew to local -> Leader only = 1 call (used = 5)
      check(setPhoneModel(s, 'crew', 'local'), 'switch crew to local before call 5');
      replyVote(0, 'Cap round 3 leader only.');
      link.next = 0;
      tickPhone(s);
      await waitUntilSettled(s);
      check(link.used === 5, 'cap round 3 reached 5 calls');

      // Round 4: Switch crew back to model -> only 1 slot left! Leader uses call #6, crew MUST be blocked!
      check(setPhoneModel(s, 'crew', 'gpt-6-luna'), 'switch crew back to model at 5/6');
      replyVote(0, 'Cap round 4 final leader call.');
      link.next = 0;
      tickPhone(s);
      await waitUntilSettled(s);
      check(
        link.used === PHONE_SESSION_LIMIT &&
          calls.length - startCalls === PHONE_SESSION_LIMIT &&
          link.key === '' &&
          link.trace?.accepted === true &&
          link.trace.crewModel === 'Local AI' &&
          link.message.includes('Local AI chose the worker.'),
        'strict 6-call cap blocks 7th crew call, falls back to Local AI worker, and wipes key'
      );
      check(!setPhoneModel(s, 'leader', 'gpt-6-luna'), 'model switch disabled after 6-call cap');
      link.next = 0;
      tickPhone(s);
      await flush();
      check(calls.length - startCalls === PHONE_SESSION_LIMIT, 'zero extra calls allowed after 6-call cap');
      stopPhone(s);
    }

    check(queue.length === 0, 'all mocked fetch responses consumed');
    return {
      assertions,
      detail:
        'Pre-activation guard, two-role selection, busy-crew standing priority, Priority-1 & exact-site fixes, mid-session model switch, stale rejection blockers, abort/disconnect fallback, and strict 6-call cap',
    };
  } finally {
    globalThis.fetch = origFetch;
    Math.random = origRandom;
  }
}
