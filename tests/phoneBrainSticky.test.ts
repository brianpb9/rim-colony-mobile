import fs from 'node:fs';
import path from 'node:path';
import {
  disconnectPhone,
  ensureStickyPhoneAPI,
  forgetStickyPhoneProfile,
  loadStickyPhoneProfile,
  maskSavedApiKey,
  PHONE_DEVICE_PROFILE_KEY,
  phoneLink,
  saveStickyPhoneProfile,
  setPhoneCallLimit,
  setPhoneModel,
  startPhoneAPI,
  stopPhone,
  tickPhone,
} from '../src/components/PhoneBrain';
import { briefFor, getCouncilFeed, PROVIDER_PRESETS } from '../src/game/ai/adviser';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { deleteSaveSlot, exportCurrentProgress, exportSaveJson, saveNewColony } from '../src/game/storage';
import type { GameState } from '../src/game/types';

function makeStickyColony(seed = 19201): GameState {
  const s = createInitialGameState(
    `Sticky Key Colony ${seed}`,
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
  const crew = s.pawns.filter(p => p.faction === 'colony').slice(0, 2);
  while (crew.length < 2) {
    const clone = structuredClone(crew[0]);
    clone.id = `sticky-peer-${seed}`;
    clone.name = 'Sticky Peer';
    crew.push(clone);
  }
  s.pawns = crew;
  s.groundItems = [];
  s.crashPods = [];
  s.nextEventAt = 1e6;
  s.gameTime = 180;
  s.day = 3;
  s.hour = 9;
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  Object.assign(s.resources, { meal: 10, raw_food: 16, steel: 65, wood: 140 });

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

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      name: i === 0 ? 'Maya' : 'Orin',
      x: 31.5,
      y: 20.5 + i,
      rest: 92,
      food: 92,
      joy: 90,
      social: 90,
      hp: p.maxHp,
      bleeding: 0,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      mentalBreakUntil: 0,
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
    p.skills.cooking = 5;
    p.skills.growing = 5;
    delete p.aim;
  }

  markGridDirty(s);
  startHandsFree(s);
  s.autonomy!.nextCheck = 1e6;
  return s;
}

function flush() {
  return new Promise(resolve => setTimeout(resolve, 15));
}

async function waitUntilSettled(s: GameState, maxSteps = 30) {
  for (let i = 0; i < maxSteps && phoneLink(s)?.pending; i++) {
    await flush();
  }
}

export async function runPhoneBrainStickyTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw new Error('PhoneBrainSticky · ' + msg);
    assertions++;
  };

  const origFetch = globalThis.fetch;
  const origRandom = Math.random;
  let rng = 90821;
  Math.random = () => ((rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296);

  const createdColonyIds: string[] = [];
  const geminiKey = 'AIzaSyStickyDeviceSecretKey9988776655';
  const openaiKey = 'sk-StickyOpenAIDeviceKey1234567890abcd';

  type FetchRec = { url: string; headers: Headers; body?: any };
  const calls: FetchRec[] = [];
  const queue: Array<(rec: FetchRec) => Promise<Response> | Response> = [];

  globalThis.fetch = async (url, init = {}) => {
    const rec: FetchRec = {
      url: String(url),
      headers: new Headers(init.headers),
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(rec);
    const next = queue.shift();
    if (!next) throw new Error('Unexpected fetch call: ' + rec.url);
    return await next(rec);
  };

  const replyGemini = (choice: number, reason: string) =>
    queue.push(() =>
      Response.json({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ choice, reason }) }] } }],
      }),
    );

  const replyOpenAI = (choice: number, reason: string) =>
    queue.push(() =>
      Response.json({
        status: 'completed',
        output: [
          {
            type: 'message',
            role: 'assistant',
            status: 'completed',
            content: [{ type: 'output_text', text: JSON.stringify({ choice, reason }) }],
          },
        ],
      }),
    );

  try {
    forgetStickyPhoneProfile();
    check(PHONE_DEVICE_PROFILE_KEY === 'rimfront_device_ai_profile_v1', 'storage key matches rimfront_device_ai_profile_v1');
    check(loadStickyPhoneProfile() === null, 'starts with empty device profile');

    // -----------------------------------------------------------------------
    // 1. Connect API key -> persists sticky device profile -> Take Over ->
    //    Re-enable Autopilot -> seamlessly auto-resumes with updated grant!
    // -----------------------------------------------------------------------
    {
      const s = makeStickyColony(19201);
      const buildIdx = briefFor(s).options.findIndex(o => o.job === 'build');
      check(buildIdx >= 0, 'test colony exposes build job');

      replyGemini(buildIdx, 'Build shelter bed first.');
      replyGemini(1, 'Orin has higher construction skill.');
      const started = startPhoneAPI(s, {
        provider: 'gemini',
        key: geminiKey,
        models: PROVIDER_PRESETS.gemini.leaderModels,
        crewModels: PROVIDER_PRESETS.gemini.crewModels,
        leader: 'gemini-2.5-pro',
        crew: 'gemini-2.5-flash-lite',
        interval: 60000,
        callLimit: 'unlimited',
      });
      check(started, 'initial Gemini sticky session started');
      await waitUntilSettled(s);
      check(phoneLink(s)?.trace?.accepted === true && phoneLink(s)?.used === 2, 'initial decision succeeded');

      // Verify localStorage payload structure
      const rawStored = localStorage.getItem(PHONE_DEVICE_PROFILE_KEY);
      check(Boolean(rawStored), 'profile persisted to localStorage');
      const parsed = JSON.parse(rawStored!);
      check(
        parsed.provider === 'gemini' &&
          parsed.endpoint === PROVIDER_PRESETS.gemini.defaultEndpoint &&
          parsed.key === geminiKey &&
          parsed.leader === 'gemini-2.5-pro' &&
          parsed.crew === 'gemini-2.5-flash-lite' &&
          parsed.interval === 60000 &&
          parsed.callLimit === 'unlimited' &&
          parsed.autoReconnect === true &&
          parsed.rememberOnDevice === true,
        'stored profile contains provider, endpoint, key, models, interval, callLimit, autoReconnect, rememberOnDevice',
      );

      // Update model and custom callLimit mid-session -> must persist to device profile
      check(setPhoneModel(s, 'leader', 'gemini-2.5-flash'), 'mid-session leader switch succeeded');
      check(setPhoneCallLimit(s, 250), 'mid-session custom callLimit=250 succeeded');
      const updatedSaved = loadStickyPhoneProfile();
      check(
        updatedSaved?.leader === 'gemini-2.5-flash' && updatedSaved?.callLimit === 250,
        'mid-session model and callLimit updates persist in device profile',
      );

      // Player taps "Take over" (Autopilot OFF)
      const prevSessions = s.living!.sessions;
      endHandsFree(s);
      check(!tickPhone(s) && !phoneLink(s), 'Take Over pauses active in-memory link cleanly');

      // Saved device profile MUST remain intact with autoReconnect=true!
      const afterTakeOver = loadStickyPhoneProfile();
      check(
        afterTakeOver !== null &&
          afterTakeOver.key === geminiKey &&
          afterTakeOver.autoReconnect === true &&
          afterTakeOver.rememberOnDevice === true,
        'Take Over keeps saved device profile and autoReconnect intact',
      );

      // Player re-enables Autopilot (increments s.living.sessions!)
      startHandsFree(s);
      s.autonomy!.nextCheck = 1e6;
      check(s.living!.sessions > prevSessions, 're-enabling Autopilot incremented session grant');

      replyGemini(buildIdx, 'Resumed after Take Over.');
      replyGemini(0, 'Maya ready to build.');
      const reconnected = ensureStickyPhoneAPI(s);
      check(reconnected, 'ensureStickyPhoneAPI auto-reconnected after Take Over without re-entering key');
      await waitUntilSettled(s);
      const resumedLink = phoneLink(s)!;
      check(
        resumedLink.provider === 'gemini' &&
          resumedLink.key === geminiKey &&
          resumedLink.leader === 'gemini-2.5-flash' &&
          resumedLink.crew === 'gemini-2.5-flash-lite' &&
          resumedLink.callLimit === 250 &&
          resumedLink.grant === s.living!.sessions &&
          resumedLink.trace?.accepted === true,
        'resumed link restored provider, key, updated leader/crew/callLimit, new grant, and executed council decision',
      );

      // Fast session grant bump without intermediate tickPhone while off
      endHandsFree(s);
      startHandsFree(s);
      s.autonomy!.nextCheck = 1e6;
      const bumpedGrant = s.living!.sessions;
      check(resumedLink.grant !== bumpedGrant, 'grant differs before tickPhone refresh');
      replyGemini(buildIdx, 'Fast session grant bump survived.');
      replyGemini(1, 'Orin assigned on bumped grant.');
      check(tickPhone(s), 'tickPhone refreshed grant without wiping key');
      await waitUntilSettled(s);
      check(
        phoneLink(s)?.grant === bumpedGrant && phoneLink(s)?.key === geminiKey && phoneLink(s)?.trace?.accepted === true,
        'grant updated seamlessly without losing API key',
      );
      stopPhone(s);
    }

    // -----------------------------------------------------------------------
    // 2. Simulated Safari Page Reload (fresh GameState -> empty WeakMap)
    //    auto-reconnects via ensureStickyPhoneAPI AND tickPhone!
    // -----------------------------------------------------------------------
    {
      const reloaded = makeStickyColony(19202);
      check(!phoneLink(reloaded), 'brand-new reloaded GameState starts with no WeakMap link');
      const buildIdx = briefFor(reloaded).options.findIndex(o => o.job === 'build');

      // tickPhone alone (called by councilTick on every frame) auto-reconnects saved device profile!
      replyGemini(buildIdx, 'Auto-reconnected after Safari reload.');
      replyGemini(1, 'Orin builds after reload.');
      check(tickPhone(reloaded), 'tickPhone auto-reconnected saved profile on reloaded GameState');
      await waitUntilSettled(reloaded);
      const link = phoneLink(reloaded)!;
      check(
        link.provider === 'gemini' &&
          link.key === geminiKey &&
          link.leader === 'gemini-2.5-flash' &&
          link.callLimit === 250 &&
          link.grant === reloaded.living!.sessions &&
          link.trace?.accepted === true,
        'reloaded GameState restored full sticky profile and completed decision automatically',
      );

      // ---------------------------------------------------------------------
      // 3. Transient network hiccup (status 0 / 503) retries after cooldown
      //    WITHOUT wiping link.key or setting link.next = Infinity!
      // ---------------------------------------------------------------------
      queue.push(() => {
        throw new Error('Failed to fetch ' + geminiKey);
      });
      link.next = 0;
      tickPhone(reloaded);
      await waitUntilSettled(reloaded);
      check(
        link.key === geminiKey &&
          Number.isFinite(link.next) &&
          link.next > performance.now() &&
          !link.message.includes(geminiKey) &&
          /retry|cooldown|reach/i.test(link.message),
        'transient network failure keeps API key intact, sets finite retry cooldown, and redacts secret',
      );

      // Next retry after cooldown succeeds!
      replyGemini(buildIdx, 'Recovered after transient network hiccup.');
      replyGemini(0, 'Maya builds after recovery.');
      link.next = 0;
      tickPhone(reloaded);
      await waitUntilSettled(reloaded);
      check(
        link.trace?.accepted === true && link.key === geminiKey,
        'connection automatically recovered on next retry after transient network hiccup',
      );

      // ---------------------------------------------------------------------
      // 4. STRICT SECURITY INVARIANT: Zero key leakage into GameState,
      //    saveNewColony, exportSaveJson, exportCurrentProgress, chronicles,
      //    or getCouncilFeed!
      // ---------------------------------------------------------------------
      const savedRes = saveNewColony(reloaded);
      check(savedRes.ok && Boolean(reloaded.colonyId), 'saveNewColony succeeded');
      createdColonyIds.push(reloaded.colonyId!);
      const exportedSave = exportSaveJson(reloaded.colonyId!) ?? '';
      const exportedProgress = exportCurrentProgress(reloaded);
      const stateJson = JSON.stringify(reloaded);
      const feedJson = JSON.stringify(getCouncilFeed(reloaded));
      const chroniclesJson = JSON.stringify(reloaded.living?.events ?? []);

      check(exportedSave.length > 50, 'exportSaveJson produced non-empty save payload');
      check(!stateJson.includes(geminiKey), 'saved API key NEVER appears in GameState');
      check(!exportedSave.includes(geminiKey), 'saved API key NEVER appears in exportSaveJson');
      check(!exportedProgress.includes(geminiKey), 'saved API key NEVER appears in exportCurrentProgress');
      check(!feedJson.includes(geminiKey), 'saved API key NEVER appears in getCouncilFeed');
      check(!chroniclesJson.includes(geminiKey), 'saved API key NEVER appears in living chronicles');
      stopPhone(reloaded);
    }

    // -----------------------------------------------------------------------
    // 5. Explicit Disconnect pauses autoReconnect; Forget Key clears storage!
    // -----------------------------------------------------------------------
    {
      const s = makeStickyColony(19203);
      const buildIdx = briefFor(s).options.findIndex(o => o.job === 'build');

      replyOpenAI(buildIdx, 'OpenAI sticky session test.');
      const started = startPhoneAPI(s, {
        provider: 'openai',
        key: openaiKey,
        models: [
          { slug: 'gpt-6.2-sol', display_name: 'gpt-6.2-sol' },
          { slug: 'gpt-6-luna', display_name: 'gpt-6-luna' },
        ],
        leader: 'gpt-6.2-sol',
        crew: 'local',
        callLimit: 50,
      });
      check(started, 'OpenAI custom-listed model sticky session started');
      await waitUntilSettled(s);
      check(loadStickyPhoneProfile()?.provider === 'openai' && loadStickyPhoneProfile()?.leader === 'gpt-6.2-sol',
        'OpenAI sticky profile saved');

      // Explicit Disconnect pauses autoReconnect without deleting saved key
      disconnectPhone(s, false);
      check(!phoneLink(s), 'explicit disconnect closed active link');
      const pausedProfile = loadStickyPhoneProfile();
      check(
        pausedProfile !== null && pausedProfile.key === openaiKey && pausedProfile.autoReconnect === false,
        'explicit disconnect sets autoReconnect=false while preserving saved key for 1-tap reconnect',
      );
      check(!ensureStickyPhoneAPI(s) && !phoneLink(s), 'ensureStickyPhoneAPI respects autoReconnect=false after explicit Disconnect');
      check(!tickPhone(s) && !phoneLink(s), 'tickPhone respects autoReconnect=false after explicit Disconnect');

      // User re-enables autoReconnect (simulating 1-tap Reconnect saved API)
      saveStickyPhoneProfile({ ...pausedProfile!, autoReconnect: true });
      replyOpenAI(buildIdx, 'One-tap reconnected OpenAI.');
      check(ensureStickyPhoneAPI(s), '1-tap reconnect restored custom OpenAI model without retyping key');
      await waitUntilSettled(s);
      check(phoneLink(s)?.leader === 'gpt-6.2-sol' && phoneLink(s)?.trace?.accepted === true,
        '1-tap reconnected OpenAI session ran decision');

      // Forget saved key clears localStorage completely and disconnects
      disconnectPhone(s, true);
      check(!phoneLink(s), 'Forget saved key disconnected active link');
      check(localStorage.getItem(PHONE_DEVICE_PROFILE_KEY) === null, 'Forget saved key removed localStorage key completely');
      check(loadStickyPhoneProfile() === null, 'loadStickyPhoneProfile returns null after Forget');
      check(!ensureStickyPhoneAPI(s), 'ensureStickyPhoneAPI returns false after Forget');

      // rememberOnDevice: false must NOT persist key to localStorage
      replyOpenAI(buildIdx, 'Ephemeral session.');
      check(
        startPhoneAPI(s, {
          provider: 'openai',
          key: openaiKey,
          models: [{ slug: 'gpt-6.2-sol', display_name: 'gpt-6.2-sol' }],
          leader: 'gpt-6.2-sol',
          crew: 'local',
          rememberOnDevice: false,
        }),
        'ephemeral rememberOnDevice=false session started',
      );
      await waitUntilSettled(s);
      check(localStorage.getItem(PHONE_DEVICE_PROFILE_KEY) === null, 'rememberOnDevice=false never writes key to localStorage');
      stopPhone(s);
    }

    // -----------------------------------------------------------------------
    // 6. Corrupt / SSRF-tampered localStorage entries rejected safely
    // -----------------------------------------------------------------------
    {
      localStorage.setItem(PHONE_DEVICE_PROFILE_KEY, '{corrupt json');
      check(loadStickyPhoneProfile() === null, 'corrupt JSON safely returns null');

      localStorage.setItem(
        PHONE_DEVICE_PROFILE_KEY,
        JSON.stringify({
          provider: 'custom_bridge',
          endpoint: 'http://169.254.169.254/latest/meta-data/',
          key: '',
          leader: 'qwen2.5:14b',
          crew: 'local',
          interval: 300000,
          callLimit: 6,
          autoReconnect: true,
          rememberOnDevice: true,
        }),
      );
      check(loadStickyPhoneProfile() === null, 'SSRF-tampered endpoint in localStorage rejected');
      const sGuard = makeStickyColony(19204);
      check(!ensureStickyPhoneAPI(sGuard) && !phoneLink(sGuard), 'ensureStickyPhoneAPI rejects tampered profile');
      forgetStickyPhoneProfile();
    }

    // -----------------------------------------------------------------------
    // 7. PhoneBrain.tsx UI & Export Contract Verification
    // -----------------------------------------------------------------------
    {
      const src = fs.readFileSync(path.resolve(process.cwd(), 'src', 'components', 'PhoneBrain.tsx'), 'utf8');
      check(src.includes('rimfront_device_ai_profile_v1'), 'PhoneBrain.tsx uses rimfront_device_ai_profile_v1');
      check(src.includes('export function ensureStickyPhoneAPI'), 'PhoneBrain.tsx exports ensureStickyPhoneAPI');
      check(src.includes('Remember key on this device'), 'PhoneBrain.tsx renders Remember key on this device toggle');
      check(src.includes('Forget saved key'), 'PhoneBrain.tsx renders Forget saved key button');
      check(src.includes('data-testid="remember-key-toggle"') && src.includes('data-testid="forget-saved-key"'),
        'PhoneBrain.tsx exposes sticky key testids');
      check(src.includes('data-testid="api-key-filled-banner"') && src.includes('data-testid="saved-key-mask"'),
        'PhoneBrain.tsx shows filled/masked API key badges instead of blank input');
      check(src.includes('useState(()=>savedProfile?.key??\'\')'),
        'PhoneBrain.tsx initializes key state from savedProfile so saved key never starts blank');
      check(maskSavedApiKey('sk-proj-1234567890abcdef') === 'sk-p••••••cdef',
        'maskSavedApiKey masks middle of key while preserving prefix/suffix recognition');
      check(maskSavedApiKey('') === '', 'maskSavedApiKey returns empty string for blank key');
    }

    check(queue.length === 0, 'all mocked fetch responses consumed');
    return {
      assertions,
      detail:
        'Sticky localStorage profile persistence across Take-Over & reload, grant refresh, transient error retry without wiping key, explicit Disconnect vs Forget Key, zero leakage into saves/GameState/feed/chronicles',
    };
  } finally {
    forgetStickyPhoneProfile();
    for (const id of createdColonyIds) {
      try {
        deleteSaveSlot(id);
      } catch {
        /* ignore cleanup errors */
      }
    }
    globalThis.fetch = origFetch;
    Math.random = origRandom;
  }
}
